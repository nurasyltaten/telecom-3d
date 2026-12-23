"""Synchronisation engine: one switch per channel and one journal of commands.

A command runs in the transaction that writes its journal row, and the row carries the
sender's id. A resend (lost answer, double tap) finds the row and gets the first result.
"""
import logging
from collections.abc import Awaitable, Callable

from pydantic import ValidationError
from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from .. import schemas as sc
from ..db import commit, emit, now
from ..errors import Conflict, DomainError, NotFound
from ..models import AuthSession, Channel, Command, ControlState, Donation, MusicRequest, OverlayScene
from . import analytics, channels, devices, donations, goals, leaderboard, music, overlays, signals, streams

log = logging.getLogger("nexora.control")
ALL = "admin overlay public"
Handler = Callable[[AsyncSession, Channel, object, str], Awaitable[None]]


async def _switch(db: AsyncSession, ch: Channel, paused: bool, who: str) -> None:
    st = await db.scalar(select(ControlState).where(ControlState.channel_id == ch.id).with_for_update())
    if st.paused == paused:
        return  # already there: PAUSE and RESUME are states, not toggles
    st.paused, st.revision, st.changed_at, st.changed_by = paused, st.revision + 1, now(), who
    # The switch goes first, so overlays are unlocked before the waiting alerts arrive.
    emit(db, ch.id, "control.changed", {"paused": paused, "revision": st.revision}, to="admin overlay")
    emit(db, ch.id, "music.changed", to=ALL)
    if not paused:
        await donations.release_paused(db, ch.id)


async def _pause(db, ch, a, who):
    await _switch(db, ch, True, who)


async def _resume(db, ch, a, who):
    await _switch(db, ch, False, who)


async def _stream_start(db, ch, a: sc.StreamStart, who):
    await streams.start(db, ch.id, a.title)


async def _stream_stop(db, ch, a, who):
    await streams.stop(db, ch.id)


async def update_settings(db, ch, section: str, **kw):
    # Lock the channel: two devices must not overwrite each other's settings.
    await db.refresh(ch, with_for_update=True)
    s = channels.settings_of(ch)
    for k, v in kw.items():
        setattr(getattr(s, section), k, v)
    channels.save_settings(db, ch, s)


async def _music_pause(db, ch, a: sc.PausedArg, who):
    await update_settings(db, ch, "music", paused=a.paused)
    music.changed(db, ch.id)


async def _music_volume(db, ch, a: sc.VolumeArg, who):
    await update_settings(db, ch, "music", volume=a.volume)
    music.changed(db, ch.id)


async def _alerts_volume(db, ch, a: sc.VolumeArg, who):
    await update_settings(db, ch, "alerts", volume=a.volume / 100)


async def _alerts_enabled(db, ch, a: sc.EnabledArg, who):
    await update_settings(db, ch, "alerts", enabled=a.enabled)


async def _alert_skip(db, ch, a, who):
    emit(db, ch.id, "alert.skip", to="overlay")


async def _music_next(db, ch, a, who):
    if not await music.finish(db, ch, None, "skipped", True) and not await music.play_next(db, ch.id):
        raise Conflict("queue_empty", "Очередь пуста")


async def _music_approve(db, ch, a: sc.IdArg, who):
    await music.approve(db, ch, await music.get(db, ch.id, a.id))


async def _music_reject(db, ch, a: sc.IdArg, who):
    await music.reject(db, await music.get(db, ch.id, a.id))


async def _music_remove(db, ch, a: sc.IdArg, who):
    await music.remove(db, await music.get(db, ch.id, a.id))


async def _overlay_enabled(db, ch, a: sc.OverlayArg, who):
    overlays.switch(db, await overlays.get(db, OverlayScene, ch.id, a.id), a.enabled)


async def _goal_save(db, ch, a: sc.GoalArg, who):
    body = sc.GoalIn(title=a.title, target_minor=a.target_minor, offset_minor=a.offset_minor)
    if a.id:
        g = await goals.get(db, ch.id, a.id)
        g.title, g.target_minor, g.offset_minor = a.title, a.target_minor, a.offset_minor
        emit(db, ch.id, "goal.changed", to=ALL)
    else:
        await goals.create(db, ch.id, body)


async def _goal_feature(db, ch, a: sc.IdArg, who):
    await goals.feature(db, await goals.get(db, ch.id, a.id))


async def _donation_confirm(db, ch, a: sc.DonationArg, who):
    await donations.confirm(db, await donations.get(db, ch.id, a.id), actor="streamer", provider=donations.MANUAL,
                            external_id=a.receipt, amount_minor=a.amount_minor)


async def _donation_add(db, ch, a: sc.ManualDonation, who):
    await donations.create_manual(db, ch, a)


async def _donation_reject(db, ch, a: sc.IdArg, who):
    await donations.reject(db, await donations.get(db, ch.id, a.id), "")


async def _signal_confirm(db, ch, a: sc.SignalConfirm, who):
    await signals.confirm(db, ch, a)


async def _signal_dismiss(db, ch, a: sc.IdArg, who):
    await signals.dismiss(db, await signals.get(db, ch.id, a.id))


COMMANDS: dict[str, tuple[type, Handler]] = {
    "pause": (sc.NoArgs, _pause), "resume": (sc.NoArgs, _resume),
    "stream_start": (sc.StreamStart, _stream_start), "stream_stop": (sc.NoArgs, _stream_stop),
    "alerts_volume": (sc.VolumeArg, _alerts_volume), "alerts_enabled": (sc.EnabledArg, _alerts_enabled),
    "alert_skip": (sc.NoArgs, _alert_skip),
    "music_next": (sc.NoArgs, _music_next), "music_pause": (sc.PausedArg, _music_pause),
    "music_volume": (sc.VolumeArg, _music_volume), "music_approve": (sc.IdArg, _music_approve),
    "music_reject": (sc.IdArg, _music_reject), "music_remove": (sc.IdArg, _music_remove),
    "overlay_enabled": (sc.OverlayArg, _overlay_enabled),
    "goal_save": (sc.GoalArg, _goal_save), "goal_feature": (sc.IdArg, _goal_feature),
    "donation_confirm": (sc.DonationArg, _donation_confirm), "donation_reject": (sc.IdArg, _donation_reject),
    "donation_add": (sc.ManualDonation, _donation_add),
    "signal_confirm": (sc.SignalConfirm, _signal_confirm), "signal_dismiss": (sc.IdArg, _signal_dismiss),
}


def view(c: Command) -> dict:
    ms = round((c.acked_at - c.created_at).total_seconds() * 1000) if c.acked_at else None
    return {"id": c.id, "client_id": c.client_id, "kind": c.kind, "args": c.args, "device_id": c.device_id,
            "device_name": c.device_name, "device_kind": c.device_kind, "ok": c.ok, "error": c.error,
            "created_at": sc.iso(c.created_at), "acked_by": c.acked_by, "ack_ms": max(0, ms) if ms is not None else None}


async def _find(db: AsyncSession, channel_id: str, client_id: str) -> Command | None:
    return await db.scalar(select(Command).where(Command.channel_id == channel_id, Command.client_id == client_id))


async def run(db: AsyncSession, ch: Channel, device: AuthSession, body: sc.CommandIn) -> dict:
    cid = ch.id
    if body.kind not in COMMANDS:
        raise DomainError("unknown_command", "Неизвестная команда. Обновите приложение.", 422)
    schema, handler = COMMANDS[body.kind]
    try:
        args = schema.model_validate(body.args)
    except ValidationError as e:
        msg = next((i["msg"].removeprefix("Value error, ") for i in e.errors() if i["type"] == "value_error"), None)
        raise DomainError("invalid", msg or "Проверьте данные команды", 422) from None
    row = dict(channel_id=cid, client_id=body.id, device_id=device.id, device_name=device.name, device_kind=device.kind,
               kind=body.kind, args=args.model_dump(mode="json", exclude_none=True))
    who = device.name
    cmd = Command(**row)
    db.add(cmd)
    try:
        await db.flush()
    except IntegrityError:
        # The same command again: report what happened the first time.
        await db.rollback()
        old = await _find(db, cid, body.id)
        if not old.ok:
            raise Conflict("command_failed", old.error or "Команда не выполнена") from None
        return view(old) | {"repeated": True}
    emit(db, cid, "command", view(cmd))
    try:
        await handler(db, ch, args, who)
        await commit(db)  # a no-op when the handler has already committed the money transaction
    except DomainError as e:
        db.info.pop("events", None)
        await db.rollback()
        db.add(failed := Command(**row, ok=False, error=e.message[:200]))
        emit(db, cid, "command", row | {"ok": False, "error": e.message})
        try:
            await commit(db)
        except IntegrityError:
            db.info.pop("events", None)
            await db.rollback()
        else:
            log.info("Command refused", extra={"ctx": {"kind": failed.kind, "code": e.code}})
        raise
    if body.kind == "goal_save":
        await goals.sync(db, cid)
    log.info("Command", extra={"ctx": {"kind": body.kind, "from": device.kind}})
    return view(await _find(db, cid, body.id))


async def ack(db: AsyncSession, ch: Channel, device: AuthSession, id_: str) -> None:
    """The computer reports that a command reached it."""
    c = await db.scalar(select(Command).where(Command.id == id_, Command.channel_id == ch.id))
    if not c:
        raise NotFound("Команда не найдена")
    if c.device_id == device.id:
        return
    r = await db.execute(update(Command).where(Command.id == id_, Command.acked_at.is_(None))
                         .values(acked_at=now(), acked_by=device.name))
    if r.rowcount:
        await db.refresh(c)
        emit(db, ch.id, "command.ack", view(c))


async def journal(db: AsyncSession, channel_id: str, limit: int, offset: int) -> dict:
    cond = Command.channel_id == channel_id
    rows = await db.scalars(select(Command).where(cond).order_by(Command.created_at.desc(), Command.id).limit(limit).offset(offset))
    return {"items": [view(c) for c in rows], "total": await db.scalar(select(func.count()).select_from(Command).where(cond))}


async def state(db: AsyncSession, ch: Channel, device: AuthSession) -> dict:
    """Everything the remote shows, read in one transaction. Clients refetch it after any event."""
    st = await db.get(ControlState, ch.id)
    live = await streams.current(db, ch.id)
    s = channels.settings_of(ch)
    period = "stream" if live else "all"
    all_ = [devices.view(d, device.id) for d in await devices.listing(db, ch.owner_id)]
    waiting = await db.scalar(select(func.count()).select_from(Donation).where(
        Donation.channel_id == ch.id, Donation.alert_paused.is_(True)))
    pending = await db.scalars(select(Donation).where(Donation.channel_id == ch.id, Donation.status == "pending")
                               .order_by(Donation.created_at.desc()).limit(20))
    snap = await music.snapshot(db, ch)
    snap["pending"] = [music.view(m) for m in await db.scalars(select(MusicRequest).where(
        MusicRequest.channel_id == ch.id, MusicRequest.status == "pending").order_by(MusicRequest.created_at))]
    return {
        "channel": {"name": ch.name, "slug": ch.slug, "timezone": s.timezone, "operator": bool(ch.operator_confirmed_at)},
        "device": devices.view(device, device.id),
        "control": {"paused": st.paused, "revision": st.revision, "changed_at": sc.iso(st.changed_at),
                    "changed_by": st.changed_by, "waiting_alerts": waiting},
        "live": {"id": live.id, "title": live.title, "started_at": sc.iso(live.started_at)} if live else None,
        "computers": [d for d in all_ if d["kind"] != "mobile" and d["online"]],
        "totals": await analytics.totals(db, ch.id),
        "stream_totals": await analytics.totals(db, ch.id, Donation.stream_id == live.id) if live else None,
        "today": await analytics.today(db, ch),
        "top": {"period": period, "items": await leaderboard.top(db, ch, period, 10)},
        "recent": await _recent(db, ch.id), "pending_donations": [donations.view(d) for d in pending],
        "signals": await signals.listing(db, ch.id, "unverified", 20),
        "music": snap, "goals": await goals.listing(db, ch.id),
        "alerts": {"enabled": s.alerts.enabled, "volume": round(s.alerts.volume * 100)},
        "overlays": [{"id": o.id, "name": o.name, "enabled": o.enabled} for o in await overlays.listing(db, OverlayScene, ch.id)],
    }


async def _recent(db: AsyncSession, channel_id: str) -> list[dict]:
    # Unlike overlays, the streamer also sees donations whose alert is still waiting.
    rows = await db.scalars(select(Donation).where(Donation.channel_id == channel_id, Donation.status == "confirmed")
                            .order_by(Donation.confirmed_at.desc()).limit(10))
    return [donations.alert_payload(d) for d in rows]

import csv
import io
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select

from ..db import Session, commit, emit
from ..integrations.music.resolver import resolver
from ..models import Goal, MusicRequest, OverlayPreset, OverlayScene, Stream
from ..db import now
from ..realtime.hub import hub
from ..realtime.limiter import rate_limit
from ..schemas import (AlertTest, ChannelUpdate, DonationConfirm, DonationEdit, EnabledArg, GoalIn, ManualDonation, MusicLink, Period,
                       PlayerControl, QueueOrder, Reason, SceneIn, StreamStart)
from ..services import analytics, channels, control, donations, goals, leaderboard, music, overlays, streams
from .deps import Admin, Db, EntityId, Member, Paging

router = APIRouter(prefix="/api", tags=["admin"])
OK = {"ok": True}


# --- overview, analytics, settings, streams ---------------------------------
@router.get("/overview")
async def overview(ctx: Admin, db: Db):
    return await analytics.overview(db, ctx.channel)


@router.get("/analytics")
async def report(ctx: Admin, db: Db, days: Annotated[int, Query(ge=1, le=90)] = 30):
    return await analytics.report(db, ctx.channel, days)


@router.put("/channel")
async def update_channel(body: ChannelUpdate, ctx: Admin, db: Db):
    await channels.update(db, ctx.channel, body)
    await commit(db)
    return OK


@router.get("/streams")
async def stream_history(ctx: Member, db: Db, p: Paging):
    total = await db.scalar(select(func.count()).select_from(Stream).where(Stream.channel_id == ctx.channel.id))
    return {"items": await streams.history(db, ctx.channel.id, *p), "total": total}


@router.post("/streams/start", status_code=201)
async def stream_start(body: StreamStart, ctx: Admin, db: Db):
    s = await streams.start(db, ctx.channel.id, body.title)
    await commit(db)
    return {"id": s.id}


@router.post("/streams/stop")
async def stream_stop(ctx: Admin, db: Db):
    await streams.stop(db, ctx.channel.id)
    await commit(db)
    return OK


# --- donations --------------------------------------------------------------
Status = Literal["pending", "confirmed", "rejected", "reversed", "expired", "held"]


@router.get("/donations")
async def list_donations(ctx: Member, db: Db, p: Paging, status: Status | None = None,
                         q: Annotated[str | None, Query(max_length=60)] = None):
    return await donations.listing(db, ctx.channel.id, status, q, *p)


def _cell(v) -> str:
    # Spreadsheets execute cells that start with these characters.
    v = "" if v is None else str(v)
    return "'" + v if v[:1] in ("=", "+", "-", "@", "\t", "\r") else v


@router.get("/donations/export.csv")
async def export(ctx: Admin, db: Db, status: Status | None = None, q: Annotated[str | None, Query(max_length=60)] = None):
    cid = ctx.channel.id
    await db.commit()  # the stream below opens its own session

    async def rows():
        buf = io.StringIO()
        w = csv.writer(buf, delimiter=";")
        buf.write("\ufeff")
        w.writerow(["Код", "Имя", "Сообщение", "Сумма, ₸", "Статус", "Способ", "Квитанция", "Создан", "Подтверждён"])
        async with Session() as db:
            stmt = donations.search_query(cid, status, q)
            async for d in await db.stream_scalars(stmt.order_by(donations.Donation.created_at)):
                w.writerow([d.code, _cell(d.donor_name), _cell(d.message), f"{d.amount_minor / 100:.2f}", d.status,
                            d.provider or "", _cell(d.external_id), d.created_at.isoformat(timespec="seconds"),
                            d.confirmed_at.isoformat(timespec="seconds") if d.confirmed_at else ""])
                yield buf.getvalue()
                buf.seek(0)
                buf.truncate()
        yield buf.getvalue()

    name = f"nexora-donations-{analytics.utc_stamp()}.csv"
    return StreamingResponse(rows(), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.post("/donations", status_code=201)
async def add_donation(body: ManualDonation, ctx: Admin, db: Db):
    return donations.view(await donations.create_manual(db, ctx.channel, body))


@router.get("/donations/{id}/history")
async def donation_history(id: EntityId, ctx: Admin, db: Db):
    return await donations.history(db, await donations.get(db, ctx.channel.id, id))


@router.patch("/donations/{id}")
async def edit_donation(id: EntityId, body: DonationEdit, ctx: Admin, db: Db):
    d = await donations.get(db, ctx.channel.id, id)
    await donations.edit(db, d, body.donor_name, body.message)
    await commit(db)
    return donations.view(d)


@router.post("/donations/{id}/confirm")
async def confirm_donation(id: EntityId, body: DonationConfirm, ctx: Admin, db: Db):
    d = await donations.get(db, ctx.channel.id, id)
    return donations.view(await donations.confirm(db, d, actor="streamer", provider=donations.MANUAL,
                                                  external_id=body.receipt, amount_minor=body.amount_minor))


@router.post("/donations/{id}/reject")
async def reject_donation(id: EntityId, body: Reason, ctx: Admin, db: Db):
    await donations.reject(db, await donations.get(db, ctx.channel.id, id), body.reason)
    return OK


@router.post("/donations/{id}/reverse")
async def reverse_donation(id: EntityId, body: Reason, ctx: Admin, db: Db):
    await donations.reverse(db, await donations.get(db, ctx.channel.id, id), body.reason)
    return OK


@router.post("/donations/{id}/alert")
async def show_alert(id: EntityId, ctx: Admin, db: Db):
    await donations.show_alert(db, await donations.get(db, ctx.channel.id, id))
    await commit(db)
    return OK


@router.post("/alerts/test")
async def test_alert(body: AlertTest, ctx: Admin, db: Db):
    """Shows an alert on connected overlays. Nothing is stored or counted."""
    emit(db, ctx.channel.id, "alert.test", body.model_dump(mode="json"), to="overlay")
    await commit(db)
    return OK


@router.post("/alerts/skip")
async def skip_alert(ctx: Admin, db: Db):
    emit(db, ctx.channel.id, "alert.skip", to="overlay")
    await commit(db)
    return OK


# --- leaderboard, goals -----------------------------------------------------
@router.get("/leaderboard")
async def board(ctx: Member, db: Db, period: Period = "stream", limit: Annotated[int, Query(ge=1, le=50)] = 10):
    return {"items": await leaderboard.top(db, ctx.channel, period, limit),
            "live": bool(await streams.current(db, ctx.channel.id))}


@router.get("/goals")
async def list_goals(ctx: Admin, db: Db, archived: bool = False):
    return await goals.listing(db, ctx.channel.id, archived)


@router.post("/goals", status_code=201)
async def add_goal(body: GoalIn, ctx: Admin, db: Db):
    g = await goals.create(db, ctx.channel.id, body)
    await commit(db)
    await goals.sync(db, ctx.channel.id)
    return {"id": g.id}


@router.put("/goals/{id}")
async def edit_goal(id: EntityId, body: GoalIn, ctx: Admin, db: Db):
    g = await goals.get(db, ctx.channel.id, id)
    g.title, g.target_minor, g.offset_minor = body.title, body.target_minor, body.offset_minor
    await commit(db)
    await goals.sync(db, ctx.channel.id)
    return OK


@router.post("/goals/{id}/feature")
async def feature_goal(id: EntityId, ctx: Admin, db: Db):
    await goals.feature(db, await goals.get(db, ctx.channel.id, id))
    await commit(db)
    return OK


@router.post("/goals/{id}/archive")
async def archive_goal(id: EntityId, ctx: Admin, db: Db):
    g = await goals.get(db, ctx.channel.id, id)
    g.archived_at, g.featured = g.archived_at or now(), False
    emit(db, ctx.channel.id, "goal.changed", to=goals.ALL)
    await commit(db)
    return OK


@router.delete("/goals/{id}")
async def delete_goal(id: EntityId, ctx: Admin, db: Db):
    g = await goals.get(db, ctx.channel.id, id)
    await db.execute(delete(Goal).where(Goal.id == g.id))
    emit(db, ctx.channel.id, "goal.changed", to=goals.ALL)
    await commit(db)
    return OK


# --- music ------------------------------------------------------------------
@router.get("/music")
async def music_state(ctx: Admin, db: Db):
    snap = await music.snapshot(db, ctx.channel)
    snap["pending"] = [music.view(m) for m in await music.by_status(db, ctx.channel.id, "pending")]
    return snap


@router.get("/music/history")
async def music_history(ctx: Member, db: Db, p: Paging):
    return await music.history(db, ctx.channel.id, *p)


@router.post("/music", status_code=201, dependencies=[Depends(rate_limit("music-admin", 60, 60))])
async def music_add(body: MusicLink, ctx: Admin, db: Db):
    await db.commit()  # do not hold a transaction while waiting for the network
    track = await resolver.resolve(body.url)
    m = await music.submit(db, ctx.channel, track, ctx.channel.name[:40], None)
    await commit(db)
    return music.view(m)


@router.post("/music/next")
async def music_next(ctx: Admin, db: Db):
    """Skip the current track and start the next; with silence, just start."""
    skipped = await music.finish(db, ctx.channel, None, "skipped", True)
    if not skipped and not await music.play_next(db, ctx.channel.id):
        raise music.Conflict("queue_empty", "Очередь пуста")
    await commit(db)
    return OK


@router.put("/music/order")
async def music_order(body: QueueOrder, ctx: Admin, db: Db):
    await music.reorder(db, ctx.channel.id, body.ids)
    await commit(db)
    return OK


@router.put("/music/player")
async def music_player(body: PlayerControl, ctx: Admin, db: Db):
    await control.update_settings(db, ctx.channel, "music", **body.model_dump(exclude_none=True))
    music.changed(db, ctx.channel.id)
    await commit(db)
    return OK


@router.post("/music/{id}/{action}")
async def music_action(id: EntityId, action: Literal["approve", "reject", "remove"], ctx: Admin, db: Db):
    m: MusicRequest = await music.get(db, ctx.channel.id, id)
    if action == "approve":
        await music.approve(db, ctx.channel, m)
    else:
        await getattr(music, action)(db, m)
    await commit(db)
    return OK


# --- overlays ---------------------------------------------------------------
@router.get("/overlays")
async def list_scenes(ctx: Admin, db: Db):
    counts = hub.scene_counts(ctx.channel.id)
    return {"scenes": [overlays.view(s) | {"connected": counts.get(s.id, 0)}
                       for s in await overlays.listing(db, OverlayScene, ctx.channel.id)],
            "presets": [overlays.view(p) for p in await overlays.listing(db, OverlayPreset, ctx.channel.id)]}


@router.post("/overlays", status_code=201)
async def add_scene(body: SceneIn, ctx: Admin, db: Db):
    s = await overlays.create(db, OverlayScene, ctx.channel.id, body)
    await commit(db)
    return overlays.view(s)


@router.put("/overlays/{id}")
async def save_scene(id: EntityId, body: SceneIn, ctx: Admin, db: Db):
    s = await overlays.get(db, OverlayScene, ctx.channel.id, id)
    overlays.save(db, s, body)
    await commit(db)
    return overlays.view(s)


@router.put("/overlays/{id}/enabled")
async def switch_scene(id: EntityId, body: EnabledArg, ctx: Admin, db: Db):
    overlays.switch(db, await overlays.get(db, OverlayScene, ctx.channel.id, id), body.enabled)
    await commit(db)
    return OK


@router.post("/channel/operator")
async def confirm_operator(ctx: Admin, db: Db):
    """The owner declares being an adult entitled to accept these payments."""
    ctx.channel.operator_confirmed_at = ctx.channel.operator_confirmed_at or now()
    emit(db, ctx.channel.id, "settings.changed", to="admin overlay public")
    await commit(db)
    return OK


@router.post("/overlays/{id}/rotate")
async def rotate_scene(id: EntityId, ctx: Admin, db: Db):
    s = await overlays.get(db, OverlayScene, ctx.channel.id, id)
    overlays.rotate(db, s)
    await commit(db)
    return overlays.view(s)


@router.delete("/overlays/{id}")
async def delete_scene(id: EntityId, ctx: Admin, db: Db):
    s = await overlays.get(db, OverlayScene, ctx.channel.id, id)
    await db.delete(s)
    emit(db, ctx.channel.id, "overlay.revoked", {"scene_id": id}, to="admin overlay")
    await commit(db)
    return OK


@router.post("/presets", status_code=201)
async def add_preset(body: SceneIn, ctx: Admin, db: Db):
    p = await overlays.create(db, OverlayPreset, ctx.channel.id, body)
    await commit(db)
    return overlays.view(p)


@router.delete("/presets/{id}")
async def delete_preset(id: EntityId, ctx: Admin, db: Db):
    await db.delete(await overlays.get(db, OverlayPreset, ctx.channel.id, id))
    await commit(db)
    return OK

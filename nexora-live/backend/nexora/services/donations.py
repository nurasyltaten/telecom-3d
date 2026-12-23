import re
import secrets
import unicodedata
from datetime import timedelta

from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import commit, emit, now
from ..integrations.music.resolver import split_link
from ..errors import Conflict, DomainError, NotFound
from ..models import Channel, ControlState, Donation, DonationEvent
from ..schemas import DonationIntent, ManualDonation, iso
from . import goals, streams
from .channels import settings_of

ANON = "Аноним"
MANUAL = "kaspi_manual"
ALL = "admin overlay public"


def donor_key(name: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", name).casefold().split())[:80]


def mask(text: str, words: list[str]) -> str:
    for w in sorted(words, key=len, reverse=True):
        text = re.sub(re.escape(w), lambda m: "*" * len(m.group()), text, flags=re.IGNORECASE)
    return text


def view(d: Donation) -> dict:
    return {"id": d.id, "code": d.code, "donor_name": d.donor_name, "anonymous": d.donor_key is None,
            "message": d.message, "music_url": d.music_url, "amount_minor": d.amount_minor, "status": d.status, "provider": d.provider,
            "external_id": d.external_id, "alert_held": d.alert_held, "alert_paused": d.alert_paused, "stream_id": d.stream_id,
            "created_at": iso(d.created_at), "confirmed_at": iso(d.confirmed_at)}


def alert_payload(d: Donation) -> dict:
    """Only what may be shown on air."""
    return {"id": d.id, "donor_name": d.donor_name, "message": d.message, "amount_minor": d.amount_minor,
            "confirmed_at": iso(d.confirmed_at), "aired_at": iso(d.aired_at)}


def require_operator(ch: Channel) -> None:
    if not ch.operator_confirmed_at:
        raise DomainError("operator_required", "Сначала подтвердите на компьютере, что вам есть 18 лет и вы вправе "
                                               "принимать эти платежи: Настройки → Донаты", 403)


async def is_paused(db: AsyncSession, channel_id: str) -> bool:
    """Shares a lock with PAUSE/RESUME: a donation lands entirely before or after the switch."""
    return bool(await db.scalar(select(ControlState.paused).where(ControlState.channel_id == channel_id)
                                .with_for_update(read=True)))


def _audit(db: AsyncSession, d: Donation, action: str, actor: str, detail: str = "") -> None:
    db.add(DonationEvent(donation_id=d.id, action=action, actor=actor, detail=detail[:300]))


def _changed(db: AsyncSession, channel_id: str) -> None:
    emit(db, channel_id, "donations.changed", to=ALL)


async def get(db: AsyncSession, channel_id: str, donation_id: str) -> Donation:
    d = await db.scalar(select(Donation).where(Donation.id == donation_id, Donation.channel_id == channel_id))
    if not d:
        raise NotFound("Донат не найден")
    return d


async def _insert(db: AsyncSession, **kw) -> Donation:
    for _ in range(8):
        d = Donation(code=str(secrets.randbelow(90_000_000) + 10_000_000), **kw)
        try:
            async with db.begin_nested():
                db.add(d)
            return d
        except IntegrityError as e:
            if "external_id" in str(e.orig):
                raise Conflict("receipt_used", "Этот платёж уже зачислен") from None
    raise DomainError("code_exhausted", "Не удалось создать код, попробуйте ещё раз", 503)


async def create_intent(db: AsyncSession, ch: Channel, body: DonationIntent, actor: str = "viewer") -> Donation:
    s = settings_of(ch).donations
    if actor == "viewer":
        if not s.enabled or not ch.operator_confirmed_at:
            raise Conflict("donations_off", "Донаты сейчас выключены")
        if body.amount_minor < s.min_amount_minor:
            raise DomainError("too_small", f"Минимальная сумма — {s.min_amount_minor // 100} ₸", 422)
    name = ANON if body.anonymous else mask(body.donor_name, s.blocked_words)
    message, song = split_link(body.message)
    d = await _insert(db, channel_id=ch.id, music_url=song, donor_name=name, donor_key=None if body.anonymous else donor_key(name),
                      message=mask(message, s.blocked_words), amount_minor=body.amount_minor)
    _audit(db, d, "created", actor)
    _changed(db, ch.id)
    return d


async def confirm(db: AsyncSession, d: Donation, *, actor: str, provider: str, external_id: str | None = None,
                  amount_minor: int | None = None, hold_alert: bool = False) -> Donation:
    """The single place where money becomes real. Commits."""
    from . import songs  # songs -> music -> donations

    require_operator(await db.get(Channel, d.channel_id))
    paused = await is_paused(db, d.channel_id)
    stream = await streams.current(db, d.channel_id)
    old, at = d.amount_minor, now()
    try:
        res = await db.execute(
            update(Donation).where(Donation.id == d.id, Donation.status.in_(("pending", "expired")))
            .values(status="confirmed", provider=provider, external_id=external_id, confirmed_at=at,
                    amount_minor=amount_minor or old, stream_id=stream.id if stream else None, alert_held=hold_alert,
                    alert_paused=paused and not hold_alert, aired_at=None if paused or hold_alert else at))
    except IntegrityError:
        await db.rollback()
        raise Conflict("receipt_used", "Этот платёж уже зачислен") from None
    if not res.rowcount:
        await db.rollback()
        raise Conflict("already_processed", "Донат уже обработан")
    await db.refresh(d)
    detail = f"квитанция {external_id}" if external_id else ""
    if d.amount_minor != old:
        detail = f"{detail} сумма {old / 100:.2f} → {d.amount_minor / 100:.2f} ₸".strip()
    _audit(db, d, "confirmed", actor, detail)
    _changed(db, d.channel_id)
    if not hold_alert:
        # Paused overlays stay silent; the streamer still sees that money arrived.
        emit(db, d.channel_id, "donation.confirmed", alert_payload(d), to="admin" if paused else "admin overlay")
    await commit(db)
    songs.order(d)
    await goals.sync(db, d.channel_id)
    return d


async def release_paused(db: AsyncSession, channel_id: str) -> int:
    """RESUME: everything confirmed during the pause goes on air in order."""
    rows = (await db.scalars(select(Donation).where(
        Donation.channel_id == channel_id, Donation.alert_paused.is_(True), Donation.status == "confirmed")
        .order_by(Donation.confirmed_at))).all()
    for d in rows:
        d.alert_paused, d.aired_at = False, now()
        emit(db, channel_id, "donation.confirmed", alert_payload(d), to="overlay")
    if rows:
        _changed(db, channel_id)
    return len(rows)


async def create_manual(db: AsyncSession, ch: Channel, body: ManualDonation) -> Donation:
    require_operator(ch)
    if not body.receipt and not body.allow_duplicate:
        key = None if body.anonymous else donor_key(body.donor_name)
        same = Donation.donor_key == key if key else Donation.donor_key.is_(None)
        if await db.scalar(select(Donation.id).where(
                Donation.channel_id == ch.id, Donation.status == "confirmed", same,
                Donation.amount_minor == body.amount_minor, Donation.confirmed_at >= now() - timedelta(minutes=10)).limit(1)):
            raise Conflict("possible_duplicate", "Такой же донат уже зачислен меньше 10 минут назад")
    d = await create_intent(db, ch, body, actor="streamer")
    return await confirm(db, d, actor="streamer", provider=MANUAL, external_id=body.receipt)


async def reject(db: AsyncSession, d: Donation, reason: str) -> None:
    await _move(db, d, ("pending", "expired"), "rejected", reason)


async def reverse(db: AsyncSession, d: Donation, reason: str) -> None:
    await _move(db, d, ("confirmed",), "reversed", reason)
    await goals.sync(db, d.channel_id)


async def _move(db: AsyncSession, d: Donation, source: tuple[str, ...], target: str, reason: str) -> None:
    r = await db.execute(update(Donation).where(Donation.id == d.id, Donation.status.in_(source))
                         .values(status=target, alert_held=False, alert_paused=False))
    if not r.rowcount:
        await db.rollback()
        raise Conflict("already_processed", "Донат уже обработан")
    _audit(db, d, target, "streamer", reason)
    _changed(db, d.channel_id)
    await commit(db)
    await db.refresh(d)


async def edit(db: AsyncSession, d: Donation, name: str, message: str) -> None:
    _audit(db, d, "edited", "streamer", f"{d.donor_name} → {name}" if d.donor_name != name else "сообщение")
    if d.donor_key is not None:
        d.donor_key = donor_key(name)
        d.donor_name = name
    d.message = message
    _changed(db, d.channel_id)


async def show_alert(db: AsyncSession, d: Donation) -> None:
    """Release a held alert, or replay one already shown."""
    if d.status != "confirmed":
        raise Conflict("not_confirmed", "Алерт доступен только для подтверждённого доната")
    if d.alert_paused:
        raise Conflict("paused", "Система на паузе: алерт выйдет сам после продолжения")
    if d.alert_held and await is_paused(db, d.channel_id):
        d.alert_held, d.alert_paused = False, True
        _changed(db, d.channel_id)
        return
    held, d.alert_held = d.alert_held, False
    if held:
        d.aired_at = now()
    _audit(db, d, "alert_released" if held else "alert_replayed", "streamer")
    emit(db, d.channel_id, "donation.confirmed" if held else "alert.replay", alert_payload(d), to="admin overlay")
    if held:
        _changed(db, d.channel_id)


async def expire_old(db: AsyncSession, ch: Channel) -> int:
    ttl = settings_of(ch).donations.intent_ttl_hours
    rows = (await db.scalars(select(Donation).where(
        Donation.channel_id == ch.id, Donation.status == "pending",
        Donation.created_at < now() - timedelta(hours=ttl)).limit(500))).all()
    n = 0
    for d in rows:
        r = await db.execute(update(Donation).where(Donation.id == d.id, Donation.status == "pending").values(status="expired"))
        if r.rowcount:
            n += 1
            _audit(db, d, "expired", "system")
    if n:
        _changed(db, ch.id)
    return n


def search_query(channel_id: str, status: str | None, q: str | None):
    stmt = select(Donation).where(Donation.channel_id == channel_id)
    if status == "held":
        stmt = stmt.where(Donation.alert_held.is_(True), Donation.status == "confirmed")
    elif status:
        stmt = stmt.where(Donation.status == status)
    if q:
        key = donor_key(q).replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        stmt = stmt.where(or_(Donation.donor_key.like(f"%{key}%", escape="\\"), Donation.code == q.strip(),
                              Donation.external_id == q.strip()))
    return stmt


async def listing(db: AsyncSession, channel_id: str, status: str | None, q: str | None, limit: int, offset: int) -> dict:
    stmt = search_query(channel_id, status, q)
    total = await db.scalar(select(func.count()).select_from(stmt.subquery()))
    rows = await db.scalars(stmt.order_by(Donation.created_at.desc(), Donation.id).limit(limit).offset(offset))
    return {"items": [view(d) for d in rows], "total": total}


async def recent(db: AsyncSession, channel_id: str, limit: int = 20) -> list[dict]:
    rows = await db.scalars(select(Donation).where(
        Donation.channel_id == channel_id, Donation.status == "confirmed", Donation.aired_at.is_not(None))
        .order_by(Donation.aired_at.desc(), Donation.confirmed_at.desc()).limit(limit))
    return [alert_payload(d) for d in rows]


async def history(db: AsyncSession, d: Donation) -> list[dict]:
    rows = await db.scalars(select(DonationEvent).where(DonationEvent.donation_id == d.id).order_by(DonationEvent.created_at))
    return [{"action": e.action, "actor": e.actor, "detail": e.detail, "at": iso(e.created_at)} for e in rows]

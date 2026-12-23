"""Kaspi Monitor events. They are hints: nothing here touches totals until a person,
having seen the money in the bank's own app, confirms it through `donations.confirm`."""
from datetime import timedelta

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import emit, now
from ..errors import Conflict, DomainError, NotFound
from ..integrations.music.resolver import split_link
from ..models import AuthSession, Channel, Donation, PaymentSignal
from ..schemas import DonationIntent, SignalConfirm, SignalIn, iso
from . import donations

SAME_EVENT = timedelta(minutes=2)


def view(s: PaymentSignal) -> dict:
    return {"id": s.id, "sender_name": s.sender_name, "amount_minor": s.amount_minor, "music_url": s.music_url, "posted_at": iso(s.posted_at),
            "device_name": s.device_name, "status": s.status, "donation_id": s.donation_id}


def _changed(db: AsyncSession, channel_id: str) -> None:
    emit(db, channel_id, "signals.changed")


async def receive(db: AsyncSession, ch: Channel, device: AuthSession | None, body: SignalIn,
                  source: str = "iPhone через Windows") -> bool:
    """Store one notification; no device means a notification of an iPhone, named by `source`. Returns False when it is already known."""
    if not now() - timedelta(days=2) < body.posted_at < now() + timedelta(minutes=10):
        raise DomainError("bad_time", "Проверьте дату и время на телефоне", 422)
    cid, did = ch.id, source
    if device:
        did, source = device.id, device.name
        device.monitor_seen_at, device.monitor_listening = now(), True
    known = select(PaymentSignal).where(PaymentSignal.channel_id == cid)
    if await db.scalar(known.where(PaymentSignal.fingerprint == body.fingerprint)):
        return False
    # Two phones signed in to the same Kaspi both see one transfer. Each phone claims an
    # event once, so two real transfers of the same sum still stay two events.
    for s in await db.scalars(known.where(
            PaymentSignal.amount_minor == body.amount_minor, PaymentSignal.sender_name == (body.sender_name or None),
            PaymentSignal.posted_at.between(body.posted_at - SAME_EVENT, body.posted_at + SAME_EVENT))
            .order_by(PaymentSignal.posted_at).with_for_update()):
        if did not in s.seen_by:
            s.seen_by = [*s.seen_by, did]
            return False
    s = PaymentSignal(channel_id=cid, fingerprint=body.fingerprint, sender_name=body.sender_name or None,
                      music_url=split_link(body.music_url or "")[1],
                      amount_minor=body.amount_minor, posted_at=body.posted_at, device_name=source, seen_by=[did])
    try:
        async with db.begin_nested():
            db.add(s)
    except IntegrityError:
        return False
    _changed(db, cid)
    emit(db, cid, "signal.received", view(s))
    return True


async def get(db: AsyncSession, channel_id: str, id_: str) -> PaymentSignal:
    s = await db.scalar(select(PaymentSignal).where(PaymentSignal.id == id_, PaymentSignal.channel_id == channel_id))
    if not s:
        raise NotFound("Событие не найдено")
    return s


async def _close(db: AsyncSession, s: PaymentSignal, status: str, **kw) -> None:
    r = await db.execute(update(PaymentSignal).where(PaymentSignal.id == s.id, PaymentSignal.status == "unverified")
                         .values(status=status, **kw))
    if not r.rowcount:
        raise Conflict("already_processed", "Событие уже обработано")
    _changed(db, s.channel_id)


async def confirm(db: AsyncSession, ch: Channel, body: SignalConfirm) -> Donation:
    donations.require_operator(ch)
    s = await get(db, ch.id, body.id)
    if body.donation_id:
        d = await donations.get(db, ch.id, body.donation_id)
    else:
        d = await donations.create_intent(db, ch, DonationIntent(
            donor_name=body.donor_name, anonymous=body.anonymous, amount_minor=body.amount_minor or s.amount_minor), actor="streamer")
    d.music_url = (d.music_url or s.music_url) if body.play_music else None
    # Same transaction as the donation: both change or neither does.
    await _close(db, s, "confirmed", donation_id=d.id)
    return await donations.confirm(db, d, actor="streamer", provider=donations.MANUAL, external_id=body.receipt,
                                   amount_minor=body.amount_minor or s.amount_minor)


async def dismiss(db: AsyncSession, s: PaymentSignal) -> None:
    await _close(db, s, "dismissed")


async def listing(db: AsyncSession, channel_id: str, status: str | None, limit: int, offset: int = 0) -> dict:
    cond = [PaymentSignal.channel_id == channel_id]
    if status:
        cond.append(PaymentSignal.status == status)
    rows = list(await db.scalars(select(PaymentSignal).where(*cond).order_by(PaymentSignal.posted_at.desc()).limit(limit).offset(offset)))
    # Suggest open requests with the same sum: usually it is the one the money belongs to.
    sums = {s.amount_minor for s in rows if s.status == "unverified"}
    open_ = list(await db.scalars(select(Donation).where(
        Donation.channel_id == channel_id, Donation.status == "pending", Donation.amount_minor.in_(sums))
        .order_by(Donation.created_at.desc()).limit(50))) if sums else []
    return {"total": await db.scalar(select(func.count()).select_from(PaymentSignal).where(*cond)),
            "items": [view(s) | {"matches": [
                {"id": d.id, "code": d.code, "donor_name": d.donor_name} for d in open_
                if s.status == "unverified" and d.amount_minor == s.amount_minor][:5]} for s in rows]}

"""Applies Kaspi partner requests to donations."""
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..errors import Conflict
from ..integrations.payments import kaspi_pay as k
from ..models import Channel, Donation
from . import donations
from .channels import settings_of


async def handle(db: AsyncSession, ch: Channel, r: k.KaspiRequest) -> dict:
    cid = ch.id  # a rollback below expires ORM objects
    d = await db.scalar(select(Donation).where(Donation.channel_id == cid, Donation.code == r.account))
    if r.command == "check":
        if not d or d.status != "pending":
            return k.reply(r.txn_id, k.NOT_FOUND, "Заявка не найдена или уже закрыта")
        return k.reply(r.txn_id, k.OK, amount_minor=d.amount_minor)

    if seen := await _seen(db, cid, r.txn_id):
        return seen
    if not d:
        return k.reply(r.txn_id, k.ERROR, "Заявка не найдена")
    if d.status not in ("pending", "expired"):
        # Real money arrived for a closed request: record it as a separate donation.
        # Text the streamer rejected must not come back on air.
        hide = d.status == "rejected"
        d = await donations._insert(
            db, channel_id=cid, donor_name=donations.ANON if hide else d.donor_name,
            donor_key=None if hide else d.donor_key, message="", amount_minor=r.amount_minor)
    try:
        d = await donations.confirm(db, d, actor=k.KIND, provider=k.KIND, external_id=r.txn_id,
                                    amount_minor=r.amount_minor, hold_alert=settings_of(ch).donations.hold_auto_alerts)
    except Conflict:
        # Lost a race: either the same txn_id (return its result) or a retry is needed.
        return await _seen(db, cid, r.txn_id) or k.reply(r.txn_id, k.ERROR, "Повторите запрос")
    return k.reply(r.txn_id, k.OK, "OK", d.amount_minor, d.code)


async def _seen(db: AsyncSession, channel_id: str, txn_id: str) -> dict | None:
    d = await db.scalar(select(Donation).where(
        Donation.channel_id == channel_id, Donation.provider == k.KIND, Donation.external_id == txn_id))
    return k.reply(txn_id, k.OK, "OK", d.amount_minor, d.code) if d else None

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import now
from ..models import Channel, Donation
from . import periods, streams
from .channels import settings_of

MOVE_WINDOW = timedelta(minutes=10)


async def period_filter(db: AsyncSession, ch: Channel, period: str) -> list | None:
    """SQL conditions for a period; None means the period has no data (no stream yet)."""
    tz = settings_of(ch).timezone
    if period == "day":
        return [Donation.confirmed_at >= periods.day_start(tz)]
    if period == "week":
        return [Donation.confirmed_at >= periods.week_start(tz)]
    if period == "stream":
        s = await streams.current(db, ch.id)
        return [Donation.stream_id == s.id] if s else None
    return []


async def _ranked(db: AsyncSession, ch: Channel, cond: list, limit: int):
    total = func.sum(Donation.amount_minor)
    # Ties go to whoever reached the sum first.
    return (await db.execute(
        select(Donation.donor_key, total, func.count(), func.max(Donation.confirmed_at))
        .where(Donation.channel_id == ch.id, Donation.status == "confirmed", Donation.donor_key.is_not(None), *cond)
        .group_by(Donation.donor_key)
        .order_by(total.desc(), func.max(Donation.confirmed_at), Donation.donor_key).limit(limit))).all()


async def top(db: AsyncSession, ch: Channel, period: str, limit: int = 10) -> list[dict]:
    cond = await period_filter(db, ch, period)
    if cond is None:
        return []
    rows = await _ranked(db, ch, cond, limit)
    if not rows:
        return []
    # Show the spelling the donor used most recently.
    names = dict((await db.execute(
        select(Donation.donor_key, Donation.donor_name)
        .where(Donation.channel_id == ch.id, Donation.status == "confirmed",
               Donation.donor_key.in_([r[0] for r in rows]))
        .order_by(Donation.confirmed_at))).all())
    # Movement is computed, not stored, so every screen shows the same arrow.
    old = await _ranked(db, ch, [*cond, Donation.confirmed_at < now() - MOVE_WINDOW], 500)
    if not old:  # a ranking younger than the window: compare with the moment before the latest donation
        old = await _ranked(db, ch, [*cond, Donation.confirmed_at < max(r[3] for r in rows)], 500)
    before = {r[0]: i for i, r in enumerate(old, 1)}
    return [{"change": before[k] - i if k in before else None, "rank": i, "key": k, "name": names[k], "total_minor": int(t), "count": n}
            for i, (k, t, n, _) in enumerate(rows, 1)]

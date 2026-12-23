from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import emit, now
from ..errors import Conflict
from ..models import Donation, Stream
from ..schemas import iso


async def current(db: AsyncSession, channel_id: str) -> Stream | None:
    return await db.scalar(select(Stream).where(Stream.channel_id == channel_id, Stream.ended_at.is_(None)))


async def start(db: AsyncSession, channel_id: str, title: str) -> Stream:
    s = Stream(channel_id=channel_id, title=title)
    db.add(s)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise Conflict("already_live", "Эфир уже идёт") from None
    emit(db, channel_id, "stream.changed", to="admin overlay public")
    return s


async def stop(db: AsyncSession, channel_id: str) -> None:
    s = await current(db, channel_id)
    if not s:
        raise Conflict("not_live", "Сейчас нет активного эфира")
    s.ended_at = now()
    emit(db, channel_id, "stream.changed", to="admin overlay public")


async def history(db: AsyncSession, channel_id: str, limit: int, offset: int = 0) -> list[dict]:
    rows = await db.execute(
        select(Stream, func.coalesce(func.sum(Donation.amount_minor), 0), func.count(Donation.id),
               func.count(func.distinct(func.coalesce(Donation.donor_key, Donation.id))))
        .outerjoin(Donation, (Donation.stream_id == Stream.id) & (Donation.status == "confirmed"))
        .where(Stream.channel_id == channel_id)
        .group_by(Stream.id).order_by(Stream.started_at.desc()).limit(limit).offset(offset))
    return [{"id": s.id, "title": s.title, "started_at": iso(s.started_at), "ended_at": iso(s.ended_at),
             "total_minor": int(t), "donations": n, "donors": d if n else 0} for s, t, n, d in rows]

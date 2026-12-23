from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import now
from ..models import Channel, Donation, MusicRequest
from ..schemas import iso
from . import donations, goals, leaderboard, music, periods, streams
from .channels import settings_of

DONORS = func.count(func.distinct(func.coalesce(Donation.donor_key, Donation.id)))


async def totals(db: AsyncSession, channel_id: str, *cond) -> dict:
    t, n, d = (await db.execute(select(func.coalesce(func.sum(Donation.amount_minor), 0), func.count(), DONORS)
               .where(Donation.channel_id == channel_id, Donation.status == "confirmed", *cond))).one()
    return {"total_minor": int(t), "donations": n, "donors": d}


async def today(db: AsyncSession, ch: Channel) -> dict:
    return await totals(db, ch.id, Donation.confirmed_at >= periods.day_start(settings_of(ch).timezone))


async def _rows(db: AsyncSession, channel_id: str, since: datetime):
    return (await db.execute(select(Donation.confirmed_at, Donation.amount_minor).where(
        Donation.channel_id == channel_id, Donation.status == "confirmed", Donation.confirmed_at >= since))).all()


async def overview(db: AsyncSession, ch: Channel) -> dict:
    live = await streams.current(db, ch.id)
    # Hourly activity for the last 24 hours.
    end = now().replace(minute=0, second=0, microsecond=0)
    hours = [end - timedelta(hours=i) for i in range(23, -1, -1)]
    acc = {h: [0, 0] for h in hours}
    for at, amount in await _rows(db, ch.id, hours[0]):
        b = acc.get(at.replace(minute=0, second=0, microsecond=0))
        if b:
            b[0] += amount
            b[1] += 1
    period = "stream" if live else "all"
    gl = await goals.listing(db, ch.id)
    snap = await music.snapshot(db, ch)
    pending_music = await db.scalar(select(func.count()).select_from(MusicRequest).where(
        MusicRequest.channel_id == ch.id, MusicRequest.status == "pending"))
    pending = await db.scalar(select(func.count()).select_from(Donation).where(
        Donation.channel_id == ch.id, Donation.status == "pending"))
    return {"all": await totals(db, ch.id),
            "stream": await totals(db, ch.id, Donation.stream_id == live.id) if live else None,
            "live": {"id": live.id, "title": live.title, "started_at": iso(live.started_at)} if live else None,
            "top": {"period": period, "items": await leaderboard.top(db, ch, period, 5)},
            "recent": await donations.recent(db, ch.id, 8), "pending_donations": pending,
            "goal": next((g for g in gl if g["featured"]), gl[0] if gl else None),
            "music": {"playing": snap["playing"], "queue": snap["queue"][:4], "queued": len(snap["queue"]),
                      "pending": pending_music, "paused": snap["paused"]},
            "activity": [{"at": iso(h), "total_minor": acc[h][0], "count": acc[h][1]} for h in hours],
            "streams": [s for s in await streams.history(db, ch.id, 6) if s["ended_at"]][:5]}


async def report(db: AsyncSession, ch: Channel, days: int) -> dict:
    tz = ZoneInfo(settings_of(ch).timezone)
    since = periods.day_start(tz.key, days - 1)
    prev = periods.day_start(tz.key, 2 * days - 1)
    first = since.astimezone(tz).date()
    daily: dict[date, list[int]] = {first + timedelta(days=i): [0, 0] for i in range(days)}
    by_hour = [0] * 24
    largest = 0
    for at, amount in await _rows(db, ch.id, since):
        local = at.astimezone(tz)
        b = daily.get(local.date())
        if b:
            b[0] += amount
            b[1] += 1
        by_hour[local.hour] += amount
        largest = max(largest, amount)
    cur = await totals(db, ch.id, Donation.confirmed_at >= since)
    return {"days": days, "totals": cur, "largest_minor": largest,
            "average_minor": cur["total_minor"] // cur["donations"] if cur["donations"] else 0,
            "previous": await totals(db, ch.id, Donation.confirmed_at >= prev, Donation.confirmed_at < since),
            "daily": [{"date": d.isoformat(), "total_minor": v[0], "count": v[1]} for d, v in daily.items()],
            "by_hour": by_hour, "streams": await streams.history(db, ch.id, 20)}


def utc_stamp() -> str:
    return datetime.now(UTC).strftime("%Y%m%d")

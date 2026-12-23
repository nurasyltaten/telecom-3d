from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import commit, emit, now
from ..errors import NotFound
from ..models import Donation, Goal
from ..schemas import GoalIn, iso

ALL = "admin overlay public"


async def progress(db: AsyncSession, g: Goal) -> int:
    cond = [Donation.channel_id == g.channel_id, Donation.status == "confirmed",
            Donation.confirmed_at >= g.started_at]
    if g.archived_at:
        cond.append(Donation.confirmed_at <= g.archived_at)
    return g.offset_minor + int(await db.scalar(select(func.coalesce(func.sum(Donation.amount_minor), 0)).where(*cond)))


async def view(db: AsyncSession, g: Goal) -> dict:
    cur = await progress(db, g)
    return {"id": g.id, "title": g.title, "target_minor": g.target_minor, "offset_minor": g.offset_minor,
            "current_minor": cur, "percent": round(cur * 100 / g.target_minor, 1), "featured": g.featured,
            "started_at": iso(g.started_at), "completed_at": iso(g.completed_at), "archived_at": iso(g.archived_at)}


async def listing(db: AsyncSession, channel_id: str, archived: bool = False) -> list[dict]:
    q = select(Goal).where(Goal.channel_id == channel_id).order_by(Goal.featured.desc(), Goal.created_at.desc())
    q = q.where(Goal.archived_at.is_not(None) if archived else Goal.archived_at.is_(None)).limit(100)
    return [await view(db, g) for g in (await db.scalars(q)).all()]


async def get(db: AsyncSession, channel_id: str, goal_id: str) -> Goal:
    g = await db.scalar(select(Goal).where(Goal.id == goal_id, Goal.channel_id == channel_id))
    if not g:
        raise NotFound("Цель не найдена")
    return g


async def create(db: AsyncSession, channel_id: str, body: GoalIn) -> Goal:
    first = not await db.scalar(select(func.count()).select_from(Goal).where(
        Goal.channel_id == channel_id, Goal.archived_at.is_(None)))
    g = Goal(channel_id=channel_id, featured=first, **body.model_dump())
    db.add(g)
    await db.flush()
    emit(db, channel_id, "goal.changed", to=ALL)
    return g


async def feature(db: AsyncSession, g: Goal) -> None:
    await db.execute(update(Goal).where(Goal.channel_id == g.channel_id).values(featured=False))
    g.featured = True
    db.add(g)
    await db.execute(update(Goal).where(Goal.id == g.id).values(featured=True))
    emit(db, g.channel_id, "goal.changed", to=ALL)


async def sync(db: AsyncSession, channel_id: str) -> None:
    """Re-evaluate completion. Runs in its own transaction after money has been committed,
    so concurrent confirmations are all visible and the celebration fires exactly once."""
    for g in (await db.scalars(select(Goal).where(Goal.channel_id == channel_id, Goal.archived_at.is_(None)))).all():
        cur = await progress(db, g)
        if cur >= g.target_minor:
            r = await db.execute(update(Goal).where(Goal.id == g.id, Goal.completed_at.is_(None)).values(completed_at=now()))
            if r.rowcount:
                emit(db, channel_id, "goal.completed", {"id": g.id, "title": g.title}, to="admin overlay")
        else:
            await db.execute(update(Goal).where(Goal.id == g.id, Goal.completed_at.is_not(None)).values(completed_at=None))
    emit(db, channel_id, "goal.changed", to=ALL)
    await commit(db)

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import emit, now
from ..errors import Conflict, NotFound
from ..integrations.music.resolver import Track
from ..models import Channel, ControlState, MusicRequest
from ..schemas import iso
from . import donations
from .channels import settings_of

ACTIVE = ("pending", "queued", "playing")
FINAL = ("played", "skipped", "failed")


def view(m: MusicRequest, mine: str | None = None) -> dict:
    return {"id": m.id, "source": m.source, "external_id": m.external_id, "url": m.url, "title": m.title,
            "artist": m.artist, "cover_url": m.cover_url, "requested_by": m.requested_by, "status": m.status,
            "created_at": iso(m.created_at), "started_at": iso(m.started_at), "ended_at": iso(m.ended_at),
            "mine": bool(mine and m.viewer_hash == mine)}


def changed(db: AsyncSession, channel_id: str) -> None:
    emit(db, channel_id, "music.changed", to="admin overlay public")


async def by_status(db: AsyncSession, channel_id: str, *status: str) -> list[MusicRequest]:
    return list(await db.scalars(select(MusicRequest).where(
        MusicRequest.channel_id == channel_id, MusicRequest.status.in_(status))
        .order_by(MusicRequest.position, MusicRequest.created_at)))


async def _count(db: AsyncSession, *cond) -> int:
    return await db.scalar(select(func.count()).select_from(MusicRequest).where(*cond))


async def check_limits(db: AsyncSession, ch: Channel, viewer: str | None) -> None:
    s = settings_of(ch).music
    if not s.enabled:
        raise Conflict("music_off", "Заказ музыки сейчас выключен")
    base = (MusicRequest.channel_id == ch.id, MusicRequest.status.in_(ACTIVE))
    if await _count(db, *base) >= s.max_queue:
        raise Conflict("queue_full", "Очередь заполнена, попробуйте позже")
    if viewer and await _count(db, *base, MusicRequest.viewer_hash == viewer) >= s.max_active_per_viewer:
        raise Conflict("viewer_limit", f"Лимит: {s.max_active_per_viewer} активных заказа. Дождитесь своих треков.")


async def submit(db: AsyncSession, ch: Channel, track: Track, by: str, viewer: str | None,
                 approved: bool | None = None) -> MusicRequest:
    s = settings_of(ch)
    if await _count(db, MusicRequest.channel_id == ch.id, MusicRequest.status.in_(ACTIVE),
                    MusicRequest.source == track.source, MusicRequest.external_id == track.external_id):
        raise Conflict("already_queued", "Этот трек уже в очереди")
    if approved is None:
        approved = viewer is None or s.music.auto_approve
    m = MusicRequest(channel_id=ch.id, source=track.source, external_id=track.external_id, url=track.url,
                     title=track.title, artist=track.artist, cover_url=track.cover_url,
                     requested_by=donations.mask(by, s.donations.blocked_words), viewer_hash=viewer,
                     status="queued" if approved else "pending", position=await _last(db, ch.id) + 1)
    db.add(m)
    await db.flush()
    changed(db, ch.id)
    if approved and s.music.auto_advance:
        await play_next(db, ch.id)
    return m


async def _last(db: AsyncSession, channel_id: str) -> int:
    return await db.scalar(select(func.coalesce(func.max(MusicRequest.position), 0)).where(
        MusicRequest.channel_id == channel_id, MusicRequest.status.in_(ACTIVE)))


async def get(db: AsyncSession, channel_id: str, request_id: str) -> MusicRequest:
    m = await db.scalar(select(MusicRequest).where(MusicRequest.id == request_id, MusicRequest.channel_id == channel_id))
    if not m:
        raise NotFound("Заказ не найден")
    return m


async def _move(db: AsyncSession, m: MusicRequest, source: tuple[str, ...], target: str, **kw) -> None:
    r = await db.execute(update(MusicRequest).where(MusicRequest.id == m.id, MusicRequest.status.in_(source))
                         .values(status=target, **kw))
    if not r.rowcount:
        raise Conflict("already_processed", "Статус заказа уже изменился")
    changed(db, m.channel_id)


async def approve(db: AsyncSession, ch: Channel, m: MusicRequest) -> None:
    await _move(db, m, ("pending",), "queued", position=await _last(db, ch.id) + 1)
    if settings_of(ch).music.auto_advance:
        await play_next(db, ch.id)


async def reject(db: AsyncSession, m: MusicRequest) -> None:
    await _move(db, m, ("pending",), "rejected", ended_at=now())


async def remove(db: AsyncSession, m: MusicRequest) -> None:
    await _move(db, m, ("pending", "queued"), "removed", ended_at=now())


async def play_next(db: AsyncSession, channel_id: str) -> bool:
    """Start the first queued track if nothing is playing. The partial unique index
    guarantees one playing track even if two requests race here."""
    if await _count(db, MusicRequest.channel_id == channel_id, MusicRequest.status == "playing"):
        return False
    q = await by_status(db, channel_id, "queued")
    if not q:
        return False
    try:
        async with db.begin_nested():
            r = await db.execute(update(MusicRequest).where(MusicRequest.id == q[0].id, MusicRequest.status == "queued")
                                 .values(status="playing", started_at=now()))
    except IntegrityError:
        return False
    changed(db, channel_id)
    return bool(r.rowcount)


async def finish(db: AsyncSession, ch: Channel, request_id: str | None, status: str, advance: bool) -> bool:
    """End the playing track. With `request_id` it is a no-op unless that very track is
    playing, so duplicate reports from several players are harmless."""
    cond = [MusicRequest.channel_id == ch.id, MusicRequest.status == "playing"]
    if request_id:
        cond.append(MusicRequest.id == request_id)
    r = await db.execute(update(MusicRequest).where(*cond).values(status=status, ended_at=now()))
    if not r.rowcount:
        return False
    changed(db, ch.id)
    if advance:
        await play_next(db, ch.id)
    return True


async def reorder(db: AsyncSession, channel_id: str, ids: list[str]) -> None:
    queue = {m.id: m for m in await by_status(db, channel_id, "queued")}
    # Tracks that appeared after the client loaded the list keep their place at the end.
    order = [i for i in dict.fromkeys(ids) if i in queue] + [i for i in queue if i not in ids]
    base = min((m.position for m in queue.values()), default=0)
    for n, i in enumerate(order):
        queue[i].position = base + n
    changed(db, channel_id)


async def system_paused(db: AsyncSession, channel_id: str) -> bool:
    return bool(await db.scalar(select(ControlState.paused).where(ControlState.channel_id == channel_id)))


async def snapshot(db: AsyncSession, ch: Channel, mine: str | None = None) -> dict:
    s = settings_of(ch).music
    playing = await by_status(db, ch.id, "playing")
    return {"playing": view(playing[0], mine) if playing else None,
            "queue": [view(m, mine) for m in await by_status(db, ch.id, "queued")],
            "enabled": s.enabled, "paused": s.paused, "system_paused": await system_paused(db, ch.id), "volume": s.volume, "max_track_seconds": s.max_track_seconds}


async def history(db: AsyncSession, channel_id: str, limit: int, offset: int) -> dict:
    cond = (MusicRequest.channel_id == channel_id, MusicRequest.status.in_(FINAL))
    rows = await db.scalars(select(MusicRequest).where(*cond).order_by(MusicRequest.ended_at.desc()).limit(limit).offset(offset))
    return {"items": [view(m) for m in rows], "total": await _count(db, *cond)}

"""Viewer pages and overlay sources: no account, minimal data."""
import secrets
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Request, Response
from sqlalchemy import select

from ..config import get_config
from ..db import commit
from ..errors import NotFound
from ..integrations.music.resolver import resolver
from ..models import Donation, MusicRequest
from ..realtime.limiter import rate_limit
from ..schemas import DonationIntent, MusicLink, MusicSubmit, PlayerEvent
from ..services import channels, donations, goals, leaderboard, music, overlays, streams
from ..services.auth import sha
from .deps import Db, EntityId

router = APIRouter(prefix="/api", tags=["public"])
Viewer = Annotated[str | None, Cookie(alias="nx_viewer", max_length=64)]


@router.get("/public/{slug}", dependencies=[Depends(rate_limit("public", 120, 60))])
async def channel(slug: str, db: Db, viewer: Viewer = None):
    ch = await channels.by_slug(db, slug)
    s = channels.settings_of(ch)
    live = await streams.current(db, ch.id)
    period = "stream" if live else "all"
    top = await leaderboard.top(db, ch, period, 10)
    mine = sha(viewer) if viewer else None
    my = []
    if mine:
        my = [music.view(m, mine) for m in await db.scalars(
            select(MusicRequest).where(MusicRequest.channel_id == ch.id, MusicRequest.viewer_hash == mine)
            .order_by(MusicRequest.created_at.desc()).limit(10))]
    d = s.donations
    return {"name": ch.name, "slug": ch.slug, "live": live.title if live else None,
            "donations": {"enabled": d.enabled and bool(ch.operator_confirmed_at), "min_amount_minor": d.min_amount_minor, "kaspi_link": d.kaspi_link,
                          "quick_amounts_minor": d.quick_amounts_minor, "instructions": d.instructions,
                          "ttl_hours": d.intent_ttl_hours},
            "leaderboard": {"period": period, "items": [{k: t[k] for k in ("rank", "name", "total_minor")} for t in top]},
            "goals": [{k: g[k] for k in ("id", "title", "target_minor", "current_minor", "percent")}
                      for g in await goals.listing(db, ch.id)],
            "music": await music.snapshot(db, ch, mine), "my_requests": my,
            "music_limit": s.music.max_active_per_viewer}


@router.post("/public/{slug}/donations", status_code=201, dependencies=[Depends(rate_limit("donate", 10, 600))])
async def donate(slug: str, body: DonationIntent, db: Db):
    ch = await channels.by_slug(db, slug)
    d = await donations.create_intent(db, ch, body)
    await commit(db)
    return _intent(d)


def _intent(d: Donation) -> dict:
    return {"id": d.id, "code": d.code, "amount_minor": d.amount_minor, "status": d.status, "donor_name": d.donor_name}


@router.get("/public/{slug}/donations/{id}", dependencies=[Depends(rate_limit("donate-status", 60, 60))])
async def donation_status(slug: str, id: EntityId, db: Db):
    ch = await channels.by_slug(db, slug)
    return _intent(await donations.get(db, ch.id, id))


@router.post("/public/{slug}/music/preview", dependencies=[Depends(rate_limit("music-preview", 20, 60))])
async def preview(slug: str, body: MusicLink, db: Db):
    await channels.by_slug(db, slug)
    await db.commit()
    t = await resolver.resolve(body.url)
    return {"source": t.source, "title": t.title, "artist": t.artist, "cover_url": t.cover_url, "url": t.url}


@router.post("/public/{slug}/music", status_code=201, dependencies=[Depends(rate_limit("music", 12, 600))])
async def request_music(slug: str, body: MusicSubmit, request: Request, res: Response, db: Db, viewer: Viewer = None):
    ch = await channels.by_slug(db, slug)
    if not viewer:
        viewer = secrets.token_urlsafe(24)
        res.set_cookie("nx_viewer", viewer, max_age=365 * 86400, httponly=True, samesite="lax",
                       secure=get_config().secure_cookies, path="/")
    await music.check_limits(db, ch, sha(viewer))
    await db.commit()
    track = await resolver.resolve(body.url)
    # Checked again: the queue may have changed while we were waiting for the network.
    await music.check_limits(db, ch, sha(viewer))
    m = await music.submit(db, ch, track, body.requested_by, sha(viewer))
    await commit(db)
    await db.refresh(m)
    return music.view(m, sha(viewer))


@router.get("/overlay/{token}", dependencies=[Depends(rate_limit("overlay", 600, 60))])
async def overlay(token: str, db: Db):
    scene, ch = await overlays.by_token(db, token)
    return await overlays.snapshot(db, ch, overlays.view(scene))


@router.post("/overlay/{token}/player", dependencies=[Depends(rate_limit("player", 60, 60))])
async def player_event(token: str, body: PlayerEvent, db: Db):
    scene, ch = await overlays.by_token(db, token)
    if not any(e["type"] == "music_player" for e in scene.elements):
        raise NotFound("В этой сцене нет плеера")
    s = channels.settings_of(ch).music
    done = await music.finish(db, ch, body.request_id, "played" if body.event == "ended" else "failed", s.auto_advance)
    await commit(db)
    return {"advanced": done}

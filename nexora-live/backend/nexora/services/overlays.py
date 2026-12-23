from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import emit, now
from ..errors import Conflict, NotFound
from ..models import Channel, OverlayPreset, OverlayScene, token
from ..schemas import Element, SceneIn, iso
from . import donations, goals, leaderboard, music, streams
from .channels import settings_of

DEFAULTS = [
    ("Donation Alerts", "alerts", 1080, 900, {}),
    ("TOP Donaters", "leaderboard", 640, 900, {"title": "ТОП донатеров", "period": "stream", "limit": 10}),
    ("Music Player", "music_player", 720, 560, {}),
    ("Music Queue", "music_queue", 640, 620, {"title": "Очередь", "limit": 5}),
    ("Stream Goal", "goal", 900, 220, {}),
    ("Recent Donator", "recent", 720, 180, {"title": "Последний донат"}),
]


def add_default_scenes(db: AsyncSession, channel_id: str) -> None:
    for name, kind, w, h, props in DEFAULTS:
        el = Element(id=kind, type=kind, x=20, y=20, w=w - 40, h=h - 40, props=props)
        db.add(OverlayScene(channel_id=channel_id, name=name, width=w, height=h, elements=[el.model_dump(mode="json")]))


def view(s: OverlayScene | OverlayPreset) -> dict:
    out = {"id": s.id, "name": s.name, "width": s.width, "height": s.height, "elements": s.elements,
           "created_at": iso(s.created_at)}
    if isinstance(s, OverlayScene):
        out["token"], out["enabled"] = s.token, s.enabled
    return out


async def listing(db: AsyncSession, model, channel_id: str) -> list:
    return list(await db.scalars(select(model).where(model.channel_id == channel_id).order_by(model.created_at, model.id)))


async def get(db: AsyncSession, model, channel_id: str, id_: str):
    s = await db.scalar(select(model).where(model.id == id_, model.channel_id == channel_id))
    if not s:
        raise NotFound("Сцена не найдена" if model is OverlayScene else "Пресет не найден")
    return s


async def create(db: AsyncSession, model, channel_id: str, body: SceneIn):
    if await db.scalar(select(func.count()).select_from(model).where(model.channel_id == channel_id)) >= 50:
        raise Conflict("limit", "Не больше 50 — удалите ненужные")
    s = model(channel_id=channel_id, **body.model_dump(mode="json"))
    db.add(s)
    await db.flush()
    return s


def save(db: AsyncSession, s: OverlayScene, body: SceneIn) -> None:
    for k, v in body.model_dump(mode="json").items():
        setattr(s, k, v)
    emit(db, s.channel_id, "overlay.changed", {"scene_id": s.id}, to="admin overlay")


def switch(db: AsyncSession, s: OverlayScene, enabled: bool) -> None:
    s.enabled = enabled
    emit(db, s.channel_id, "overlay.changed", {"scene_id": s.id}, to="admin overlay")


def rotate(db: AsyncSession, s: OverlayScene) -> None:
    s.token = token()
    emit(db, s.channel_id, "overlay.revoked", {"scene_id": s.id}, to="admin overlay")


async def by_token(db: AsyncSession, tok: str) -> tuple[OverlayScene, Channel]:
    row = (await db.execute(select(OverlayScene, Channel).join(Channel, Channel.id == OverlayScene.channel_id)
                            .where(OverlayScene.token == tok))).first()
    if not row:
        raise NotFound("Сцена не найдена: ссылка неверна или была заменена")
    return row[0], row[1]


async def snapshot(db: AsyncSession, ch: Channel, scene: dict) -> dict:
    """Everything a scene needs to draw itself; clients refetch it on every change event."""
    s = settings_of(ch)
    boards: dict[str, list] = {}
    types = {e["type"] for e in scene["elements"]}
    for e in scene["elements"]:
        if e["type"] == "leaderboard":
            boards[e["id"]] = await leaderboard.top(db, ch, e["props"]["period"], e["props"]["limit"])
    if not scene["enabled"]:
        scene = scene | {"elements": []}
    return {"scene": {k: scene[k] for k in ("id", "name", "width", "height", "elements")},
            "paused": await music.system_paused(db, ch.id),
            "server_time": iso(now()), "alerts": s.alerts.model_dump(mode="json"),
            "leaderboards": boards,
            "goals": await goals.listing(db, ch.id) if "goal" in types else [],
            "music": await music.snapshot(db, ch) if types & {"music_player", "music_queue"} else None,
            "recent": await donations.recent(db, ch.id) if types & {"alerts", "recent"} else [],
            "live": bool(await streams.current(db, ch.id))}

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import emit
from ..errors import Conflict, NotFound
from ..models import Channel
from ..schemas import ChannelSettings, ChannelUpdate


def settings_of(ch: Channel) -> ChannelSettings:
    return ChannelSettings.model_validate(ch.settings or {})


def save_settings(db: AsyncSession, ch: Channel, s: ChannelSettings) -> None:
    ch.settings = s.model_dump(mode="json")
    emit(db, ch.id, "settings.changed", to="admin overlay public")


async def by_slug(db: AsyncSession, slug: str) -> Channel:
    ch = await db.scalar(select(Channel).where(Channel.slug == slug.lower()))
    if not ch:
        raise NotFound("Канал не найден")
    return ch


async def update(db: AsyncSession, ch: Channel, body: ChannelUpdate) -> None:
    if body.slug != ch.slug and await db.scalar(select(Channel.id).where(Channel.slug == body.slug)):
        raise Conflict("slug_taken", "Этот адрес страницы уже занят")
    ch.slug, ch.name = body.slug, body.name
    save_settings(db, ch, body.settings)

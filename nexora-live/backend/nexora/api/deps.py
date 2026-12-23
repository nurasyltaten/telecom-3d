import re
from dataclasses import dataclass
from typing import Annotated
from urllib.parse import urlsplit

from fastapi import Depends, Path, Request
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import get_config
from ..db import get_db
from ..errors import DomainError
from ..models import Channel, User
from ..services import auth

COOKIE = "nx_session"
Db = Annotated[AsyncSession, Depends(get_db)]
EntityId = Annotated[str, Path(pattern=r"^[0-9a-f]{32}$")]


@dataclass
class Ctx:
    user: User
    channel: Channel
    token: str


async def _current(request: Request, db: Db) -> Ctx:
    raw = request.cookies.get(COOKIE)
    found = await auth.resolve(db, raw)
    if not found:
        raise DomainError("unauthorized", "Войдите в аккаунт", 401)
    return Ctx(*found, raw)


Admin = Annotated[Ctx, Depends(_current)]


def origin_ok(headers) -> bool:
    """Browsers always send Origin on cross-site writes and WebSocket handshakes."""
    origin = headers.get("origin")
    if origin is None:
        return True
    host = urlsplit(origin).netloc.lower()
    return bool(host) and host in (headers.get("host", "").lower(), urlsplit(get_config().public_url).netloc.lower())


def page(limit: int = 25, offset: int = 0) -> tuple[int, int]:
    return max(1, min(limit, 100)), max(0, offset)


Paging = Annotated[tuple[int, int], Depends(page)]
SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{2,31}$")

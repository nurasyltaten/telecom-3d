import asyncio
import hashlib
import secrets
from datetime import timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import get_config
from ..db import now
from ..errors import Conflict, DomainError
from ..models import AuthSession, Channel, ControlState, User
from ..schemas import ChannelSettings, DeviceInfo, Register
from . import overlays

_ph = PasswordHasher()
_DUMMY = _ph.hash("timing-equaliser")


def sha(v: str) -> str:
    return hashlib.sha256(v.encode()).hexdigest()


async def hash_password(p: str) -> str:
    return await asyncio.to_thread(_ph.hash, p)


async def _verify(h: str, p: str) -> bool:
    try:
        return await asyncio.to_thread(_ph.verify, h, p)
    except (VerifyMismatchError, InvalidHashError):
        return False


async def registration_open(db: AsyncSession) -> bool:
    return get_config().allow_registration or not await db.scalar(select(func.count()).select_from(User))


async def register(db: AsyncSession, body: Register) -> User:
    if not await registration_open(db):
        raise DomainError("registration_closed", "Регистрация закрыта администратором", 403)
    user = User(email=body.email, password_hash=await hash_password(body.password))
    db.add(user)
    try:
        await db.flush()
        ch = Channel(owner_id=user.id, slug=body.slug, name=body.channel_name,
                     settings=ChannelSettings().model_dump(mode="json"))
        db.add(ch)
        await db.flush()
    except IntegrityError:
        await db.rollback()
        raise Conflict("taken", "Email или адрес страницы уже заняты") from None
    overlays.add_default_scenes(db, ch.id)
    db.add(ControlState(channel_id=ch.id))
    return user


async def login(db: AsyncSession, email: str, password: str) -> User:
    user = await db.scalar(select(User).where(User.email == email.strip().lower()))
    ok = await _verify(user.password_hash if user else _DUMMY, password)
    if not (user and ok):
        raise DomainError("bad_credentials", "Неверный email или пароль", 401)
    return user


def _lifetime(kind: str) -> timedelta:
    # Apps stay signed in while they are used; a lost device is disconnected from the list.
    return timedelta(days=get_config().session_days if kind == "browser" else 60)


async def open_session(db: AsyncSession, user_id: str, device: DeviceInfo) -> str:
    raw = secrets.token_urlsafe(32)
    await db.execute(delete(AuthSession).where(AuthSession.expires_at < now()))
    db.add(AuthSession(user_id=user_id, token_hash=sha(raw), kind=device.kind, platform=device.platform, seen_at=now(),
                       name=device.name or "Без имени", expires_at=now() + _lifetime(device.kind)))
    return raw


async def resolve(db: AsyncSession, raw: str | None) -> tuple[User, Channel, AuthSession] | None:
    if not raw:
        return None
    row = (await db.execute(
        select(User, Channel, AuthSession).join(AuthSession, AuthSession.user_id == User.id)
        .join(Channel, Channel.owner_id == User.id)
        .where(AuthSession.token_hash == sha(raw), AuthSession.expires_at > now())
    )).first()
    return tuple(row) if row else None


async def change_password(db: AsyncSession, user: User, current: str, new: str, keep: str) -> list[str]:
    """Returns the other devices; the caller disconnects them."""
    if not await _verify(user.password_hash, current):
        raise DomainError("bad_credentials", "Текущий пароль неверный", 400)
    user.password_hash = await hash_password(new)
    return list(await db.scalars(select(AuthSession.id).where(
        AuthSession.user_id == user.id, AuthSession.token_hash != sha(keep))))

"""Signed-in devices: presence, pairing by QR code, remote disconnect."""
import secrets
from datetime import timedelta

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import emit, now
from ..errors import Conflict, DomainError, NotFound
from ..models import AuthSession, Channel, Pairing
from ..realtime.hub import hub
from ..schemas import DeviceInfo, PairClaim, iso
from .auth import _lifetime, open_session, sha

STALE = timedelta(seconds=80)  # clients ping every 25 s
PAIR_TTL = timedelta(minutes=3)


def from_user_agent(ua: str) -> DeviceInfo:
    systems = [("Windows", "windows"), ("Android", "android"), ("iPhone", "ios"), ("iPad", "ios"), ("Mac OS", "macos"), ("Linux", "linux")]
    platform = next((v for k, v in systems if k in ua), "other")
    browser = next((n for k, n in [("Edg/", "Edge"), ("OPR/", "Opera"), ("YaBrowser", "Яндекс Браузер"), ("Firefox", "Firefox"),
                                   ("Chrome", "Chrome"), ("Safari", "Safari")] if k in ua), "Браузер")
    label = {"windows": "Windows", "android": "Android", "ios": "iOS", "macos": "macOS", "linux": "Linux"}.get(platform)
    return DeviceInfo(kind="browser", platform=platform, name=f"{browser}, {label}" if label else browser)


def is_online(s: AuthSession) -> bool:
    return bool(s.online and s.seen_at and s.seen_at > now() - STALE)


def view(s: AuthSession, current: str) -> dict:
    return {"id": s.id, "kind": s.kind, "name": s.name, "platform": s.platform, "online": is_online(s),
            "seen_at": iso(s.seen_at), "created_at": iso(s.created_at), "current": s.id == current,
            "monitor": {"listening": s.monitor_listening, "seen_at": iso(s.monitor_seen_at)} if s.monitor_hash else None}


async def listing(db: AsyncSession, user_id: str) -> list[AuthSession]:
    return list(await db.scalars(select(AuthSession).where(AuthSession.user_id == user_id, AuthSession.expires_at > now())
                                 .order_by(AuthSession.created_at.desc())))


async def presence(db: AsyncSession, channel_id: str, session_id: str, online: bool) -> None:
    """Record that a device is (or stopped being) connected. Emits only on a change."""
    s = await db.get(AuthSession, session_id)
    if not s or (not online and hub.has_session(session_id)):
        return
    if is_online(s) != online:
        emit(db, channel_id, "devices.changed")
    s.online, s.seen_at = online, now()
    if online:
        s.expires_at = max(s.expires_at, now() + _lifetime(s.kind)) if s.kind != "browser" else s.expires_at


async def disconnect(db: AsyncSession, ch: Channel, ids: list[str]) -> int:
    """Deleting the session ends HTTP access; the event closes open sockets at once."""
    r = await db.execute(delete(AuthSession).where(AuthSession.user_id == ch.owner_id, AuthSession.id.in_(ids)))
    if r.rowcount:
        emit(db, ch.id, "device.revoked", {"ids": ids})
        emit(db, ch.id, "devices.changed")
    return r.rowcount


# --- pairing ----------------------------------------------------------------
async def pair_start(db: AsyncSession, user_id: str) -> tuple[Pairing, str]:
    await db.execute(delete(Pairing).where((Pairing.expires_at < now()) | (Pairing.user_id == user_id)))
    raw = secrets.token_urlsafe(24)
    p = Pairing(user_id=user_id, secret_hash=sha(raw), expires_at=now() + PAIR_TTL)
    db.add(p)
    await db.flush()
    return p, raw


async def pair_claim(db: AsyncSession, body: PairClaim) -> tuple[Pairing, str]:
    """A phone scanned the code. It gets nothing until the computer approves it."""
    claim, code = secrets.token_urlsafe(24), f"{secrets.randbelow(9000) + 1000}"
    r = await db.execute(update(Pairing).where(Pairing.secret_hash == sha(body.secret), Pairing.status == "open",
                                               Pairing.expires_at > now())
                         .values(status="claimed", claim_hash=sha(claim), match_code=code, name=body.name, platform=body.platform))
    if not r.rowcount:
        raise Conflict("pair_invalid", "QR-код устарел или уже использован. Покажите новый на компьютере.")
    p = await db.scalar(select(Pairing).where(Pairing.claim_hash == sha(claim)))
    await _notify(db, p)
    return p, claim


async def _notify(db: AsyncSession, p: Pairing) -> None:
    emit(db, await db.scalar(select(Channel.id).where(Channel.owner_id == p.user_id)), "pairing.changed", {"id": p.id})


async def pair_get(db: AsyncSession, user_id: str, id_: str) -> Pairing:
    p = await db.scalar(select(Pairing).where(Pairing.id == id_, Pairing.user_id == user_id, Pairing.expires_at > now()))
    if not p:
        raise NotFound("QR-код устарел")
    return p


async def pair_decide(db: AsyncSession, p: Pairing, approve: bool) -> None:
    r = await db.execute(update(Pairing).where(Pairing.id == p.id, Pairing.status == "claimed")
                         .values(status="approved" if approve else "denied"))
    if not r.rowcount:
        raise Conflict("already_processed", "Запрос уже обработан")


async def pair_poll(db: AsyncSession, claim: str) -> dict:
    p = await db.scalar(select(Pairing).where(Pairing.claim_hash == sha(claim), Pairing.expires_at > now()))
    if not p:
        raise DomainError("pair_expired", "Время вышло. Отсканируйте новый код.", 410)
    if p.status != "approved":
        return {"status": p.status}
    # One winner even if the phone polls twice at once.
    r = await db.execute(update(Pairing).where(Pairing.id == p.id, Pairing.status == "approved").values(status="done"))
    if not r.rowcount:
        return {"status": "done"}
    token = await open_session(db, p.user_id, DeviceInfo(kind="mobile", name=p.name, platform=p.platform))
    await _notify(db, p)
    return {"status": "approved", "token": token}



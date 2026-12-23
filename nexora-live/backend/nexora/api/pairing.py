"""QR pairing: the computer shows a code, a phone claims it, the computer approves."""
import socket
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, Request

from ..config import get_config
from ..db import commit
from ..realtime.limiter import rate_limit
from ..schemas import PairClaim, PairPoll, iso
from ..services import devices
from .deps import Admin, Db, EntityId

router = APIRouter(prefix="/api/pair", tags=["pairing"])


def _lan_address() -> str | None:
    """This machine's address in the local network. No packet is sent by a UDP connect."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("192.0.2.1", 9))
            return s.getsockname()[0]
        except OSError:
            return None


def phone_url(request: Request) -> tuple[str, bool]:
    """Address a phone can open, and whether it works only in the local network."""
    u = urlsplit(get_config().public_url)
    if u.hostname not in ("localhost", "127.0.0.1"):
        return get_config().public_url.rstrip("/"), False
    port = request.url.port or u.port or 80
    return f"http://{_lan_address() or '127.0.0.1'}:{port}", True


@router.post("", status_code=201, dependencies=[Depends(rate_limit("pair", 30, 600))])
async def start(request: Request, ctx: Admin, db: Db):
    p, raw = await devices.pair_start(db, ctx.user.id)
    await commit(db)
    base, local = phone_url(request)
    # The secret sits after '#', so it never reaches server or proxy logs.
    return {"id": p.id, "url": f"{base}/pair#{raw}", "local": local, "expires_at": iso(p.expires_at)}


@router.get("/{id}")
async def status(id: EntityId, ctx: Admin, db: Db):
    p = await devices.pair_get(db, ctx.user.id, id)
    return {"status": p.status, "name": p.name, "platform": p.platform, "match_code": p.match_code}


@router.post("/{id}/approve")
async def approve(id: EntityId, ctx: Admin, db: Db):
    await devices.pair_decide(db, await devices.pair_get(db, ctx.user.id, id), True)
    await commit(db)
    return {"ok": True}


@router.post("/{id}/deny")
async def deny(id: EntityId, ctx: Admin, db: Db):
    await devices.pair_decide(db, await devices.pair_get(db, ctx.user.id, id), False)
    await commit(db)
    return {"ok": True}


@router.post("/phone/claim", dependencies=[Depends(rate_limit("pair-claim", 20, 600))])
async def claim(body: PairClaim, db: Db):
    p, raw = await devices.pair_claim(db, body)
    await commit(db)
    return {"claim": raw, "match_code": p.match_code, "expires_at": iso(p.expires_at)}


@router.post("/phone/poll", dependencies=[Depends(rate_limit("pair-poll", 200, 300))])
async def poll(body: PairPoll, db: Db):
    out = await devices.pair_poll(db, body.claim)
    await commit(db)
    return out

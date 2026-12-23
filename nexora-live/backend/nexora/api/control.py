"""Remote control API used by the phone, the Windows app and the web panel."""
import secrets
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select

from ..db import commit, emit, now
from ..errors import DomainError, NotFound
from ..models import AuthSession, Channel
from ..realtime.limiter import rate_limit
from ..schemas import CommandIn, MonitorStatus, SignalIn
from ..services import control, devices, donations, signals
from ..services.auth import sha
from .deps import Admin, Db, EntityId, Member, Paging, raw_token

router = APIRouter(prefix="/api", tags=["control"])
OK = {"ok": True}


@router.get("/control/state")
async def state(ctx: Member, db: Db):
    return await control.state(db, ctx.channel, ctx.session)


@router.get("/control/commands")
async def journal(ctx: Member, db: Db, p: Paging):
    return await control.journal(db, ctx.channel.id, *p)


@router.post("/control/commands", dependencies=[Depends(rate_limit("commands", 240, 60))])
async def run(body: CommandIn, ctx: Member, db: Db):
    return await control.run(db, ctx.channel, ctx.session, body)


@router.post("/control/commands/{id}/ack")
async def ack(id: EntityId, ctx: Admin, db: Db):
    await control.ack(db, ctx.channel, ctx.session, id)
    await commit(db)
    return OK


@router.get("/devices")
async def list_devices(ctx: Member, db: Db):
    return [devices.view(d, ctx.session.id) for d in await devices.listing(db, ctx.user.id)]


@router.delete("/devices/{id}")
async def disconnect(id: EntityId, ctx: Admin, db: Db):
    if not await devices.disconnect(db, ctx.channel, [id]):
        raise NotFound("Устройство уже отключено")
    await commit(db)
    return OK


# --- Kaspi Monitor ----------------------------------------------------------
@router.get("/signals")
async def list_signals(ctx: Member, db: Db, p: Paging, status: Literal["unverified", "confirmed", "dismissed"] | None = None):
    return await signals.listing(db, ctx.channel.id, status, *p)


@router.post("/monitor/key")
async def monitor_key(ctx: Member, db: Db):
    """Key for the background service on this phone. It can report notifications and nothing else."""
    if ctx.session.kind != "mobile" or ctx.session.platform != "android":
        raise DomainError("android_only", "Kaspi Monitor работает только в приложении для Android", 403)
    donations.require_operator(ctx.channel)
    raw = "nxm_" + secrets.token_urlsafe(32)
    ctx.session.monitor_hash, ctx.session.monitor_listening = sha(raw), False
    emit(db, ctx.channel.id, "devices.changed")
    await commit(db)
    return {"key": raw}


@router.delete("/monitor/key")
async def monitor_off(ctx: Member, db: Db):
    ctx.session.monitor_hash, ctx.session.monitor_listening = None, False
    emit(db, ctx.channel.id, "devices.changed")
    await commit(db)
    return OK


async def _monitor(request: Request, db: Db) -> tuple[Channel, AuthSession]:
    row = (await db.execute(select(Channel, AuthSession).join(AuthSession, AuthSession.user_id == Channel.owner_id)
                            .where(AuthSession.monitor_hash == sha(raw_token(request) or ""), AuthSession.expires_at > now()))).first()
    if not row:
        raise DomainError("unauthorized", "Монитор отключён", 401)
    return row[0], row[1]


Monitor = Annotated[tuple[Channel, AuthSession], Depends(_monitor)]


@router.post("/monitor/status", dependencies=[Depends(rate_limit("monitor", 120, 60))])
async def monitor_status(body: MonitorStatus, who: Monitor, db: Db):
    ch, d = who
    if d.monitor_listening != body.listening:
        emit(db, ch.id, "devices.changed")
    d.monitor_listening, d.monitor_seen_at = body.listening, now()
    await commit(db)
    return OK


@router.post("/monitor/events", dependencies=[Depends(rate_limit("monitor", 120, 60))])
async def monitor_event(body: SignalIn, who: Monitor, db: Db):
    new = await signals.receive(db, *who, body)
    await commit(db)
    return {"status": "unverified" if new else "duplicate"}

import secrets
from datetime import timedelta

from fastapi import APIRouter, Request
from sqlalchemy import select

from ..db import commit, now
from ..errors import DomainError
from ..integrations.payments import kaspi_pay
from ..log import logging
from ..models import Channel, Integration
from ..realtime.hub import hub
from ..realtime.limiter import client_ip
from ..schemas import EnabledArg, KaspiPayIn, iso
from ..services import donations, kaspi, phone_link
from ..services.auth import sha
from .deps import Admin, Db

router = APIRouter(prefix="/api/integrations", tags=["integrations"])
log = logging.getLogger("nexora.kaspi")


async def _kaspi(db, channel_id: str) -> Integration | None:
    return await db.scalar(select(Integration).where(Integration.channel_id == channel_id, Integration.kind == kaspi_pay.KIND))


@router.get("")
async def status(ctx: Admin, db: Db):
    i = await _kaspi(db, ctx.channel.id)
    return {"kaspi_pay": {"enabled": bool(i and i.enabled), "has_key": bool(i and i.key_hash),
                          "allowed_ips": i.config["allowed_ips"] if i else KaspiPayIn(enabled=False).allowed_ips,
                          "last_seen_at": iso(i.last_seen_at) if i else None},
            "phone_link": await phone_link.view(db, ctx.channel),
            "overlays_connected": sum(hub.scene_counts(ctx.channel.id).values())}


@router.put("/phone-link")
async def switch_phone_link(body: EnabledArg, ctx: Admin, db: Db):
    """Kaspi notifications of an iPhone through Phone Link on this Windows computer."""
    if body.enabled:
        if not phone_link.available():
            raise DomainError("windows_only", "Работает, только когда NEXORA LIVE запущен на компьютере с Windows", 422)
        donations.require_operator(ctx.channel)
    await phone_link.switch(db, ctx.channel, body.enabled)
    await commit(db)
    if body.enabled:
        try:
            await phone_link.poll(ask=True)
        except Exception:
            log.exception("Phone Link reading failed")
            raise DomainError("phone_link_failed", "Windows не дал прочитать уведомления. Перезапустите NEXORA LIVE.", 502) from None
    return await phone_link.view(db, ctx.channel)


@router.put("/kaspi-pay")
async def configure(body: KaspiPayIn, ctx: Admin, db: Db):
    i = await _kaspi(db, ctx.channel.id)
    if not i:
        i = Integration(channel_id=ctx.channel.id, kind=kaspi_pay.KIND, config={})
        db.add(i)
    if body.enabled:
        donations.require_operator(ctx.channel)
    if body.enabled and not i.key_hash:
        raise DomainError("no_key", "Сначала создайте адрес для Kaspi", 422)
    if body.enabled and not body.allowed_ips:
        raise DomainError("no_ips", "Укажите хотя бы один IP-адрес Kaspi", 422)
    i.enabled, i.config = body.enabled, {"allowed_ips": body.allowed_ips}
    await commit(db)
    return {"ok": True}


@router.post("/kaspi-pay/key")
async def new_key(ctx: Admin, db: Db):
    """Create or replace the secret address. Returned once; only its hash is stored."""
    i = await _kaspi(db, ctx.channel.id)
    if not i:
        i = Integration(channel_id=ctx.channel.id, kind=kaspi_pay.KIND,
                        config={"allowed_ips": KaspiPayIn(enabled=False).allowed_ips})
        db.add(i)
    raw = secrets.token_urlsafe(24)
    i.key_hash = sha(raw)
    await commit(db)
    return {"path": f"/api/integrations/kaspi-pay/{raw}"}


@router.get("/kaspi-pay/{key}")
async def kaspi_endpoint(key: str, request: Request, db: Db):
    """Called by Kaspi servers."""
    row = (await db.execute(select(Integration, Channel).join(Channel, Channel.id == Integration.channel_id)
                            .where(Integration.key_hash == sha(key), Integration.kind == kaspi_pay.KIND,
                                   Integration.enabled.is_(True)))).first()
    ip = client_ip(request)
    if not row or not kaspi_pay.provider.authorize(ip, row[0].config):
        log.warning("Kaspi request refused", extra={"ctx": {"ip": ip, "known_key": bool(row)}})
        raise DomainError("forbidden", "Forbidden", 403)
    integration, channel = row
    if not integration.last_seen_at or integration.last_seen_at < now() - timedelta(minutes=1):
        integration.last_seen_at = now()
        await commit(db)
    q = dict(request.query_params)
    try:
        req = kaspi_pay.parse(q)
    except kaspi_pay.BadRequest as e:
        return kaspi_pay.reply(q.get("txn_id", "")[:20], kaspi_pay.ERROR, str(e))
    out = await kaspi.handle(db, channel, req)
    log.info("Kaspi request", extra={"ctx": {"command": req.command, "txn_id": req.txn_id, "result": out["result"]}})
    return out

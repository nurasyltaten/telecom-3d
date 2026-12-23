from fastapi import APIRouter, Depends, Request, Response

from ..config import get_config
from ..db import commit
from ..realtime.limiter import limiter, rate_limit
from ..errors import DomainError
from ..schemas import DeviceInfo, Login, PasswordChange, Register, iso
from ..services import auth, channels, devices
from .deps import COOKIE, Admin, Db, Member

router = APIRouter(prefix="/api/auth", tags=["auth"])


async def _sign_in(db, res: Response, request: Request, user_id: str, device: DeviceInfo | None) -> dict:
    device = device or DeviceInfo()
    if device.kind == "browser":
        device = devices.from_user_agent(request.headers.get("user-agent", ""))
    raw = await auth.open_session(db, user_id, device)
    await commit(db)
    if device.kind == "mobile":
        return {"ok": True, "token": raw}  # kept in the phone's secure storage; no cookie
    _cookie(res, raw, device.kind)
    return {"ok": True}


def _cookie(res: Response, raw: str, kind: str) -> None:
    c = get_config()
    # The server decides when a session ends; the app's cookie only has to outlive it.
    days = c.session_days if kind == "browser" else 400
    res.set_cookie(COOKIE, raw, max_age=days * 86400, httponly=True, samesite="lax", secure=c.secure_cookies, path="/")


@router.get("/status")
async def status(db: Db):
    return {"registration_open": await auth.registration_open(db)}


@router.post("/register", status_code=201, dependencies=[Depends(rate_limit("register", 10, 3600))])
async def register(body: Register, request: Request, res: Response, db: Db):
    user = await auth.register(db, body)
    return await _sign_in(db, res, request, user.id, body.device)


@router.post("/login", dependencies=[Depends(rate_limit("login", 10, 300))])
async def login(body: Login, request: Request, res: Response, db: Db):
    # Per-account limit as well: an attacker can rotate addresses.
    if not await limiter.hit(f"login-account:{auth.sha(body.email.strip().lower())}", 20, 900):
        raise DomainError("rate_limited", "Слишком много попыток входа. Подождите 15 минут.", 429)
    user = await auth.login(db, body.email, body.password)
    return await _sign_in(db, res, request, user.id, body.device)


@router.post("/logout")
async def logout(ctx: Member, res: Response, db: Db):
    await devices.disconnect(db, ctx.channel, [ctx.session.id])
    await commit(db)
    res.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.post("/password", dependencies=[Depends(rate_limit("password", 10, 900))])
async def password(body: PasswordChange, ctx: Admin, db: Db):
    others = await auth.change_password(db, ctx.user, body.current, body.new, ctx.token)
    await devices.disconnect(db, ctx.channel, others)
    await commit(db)
    return {"ok": True}


@router.get("/me")
async def me(ctx: Member):
    ch = ctx.channel
    return {"email": ctx.user.email, "operator_confirmed_at": iso(ch.operator_confirmed_at),
            "device": {"id": ctx.session.id, "kind": ctx.session.kind, "name": ctx.session.name}, "channel": {"id": ch.id, "slug": ch.slug, "name": ch.name,
            "settings": channels.settings_of(ch).model_dump(mode="json")}}

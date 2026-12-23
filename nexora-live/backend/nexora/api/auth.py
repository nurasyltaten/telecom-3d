from fastapi import APIRouter, Depends, Response
from sqlalchemy import delete

from ..config import get_config
from ..db import commit
from ..models import AuthSession
from ..realtime.limiter import limiter, rate_limit
from ..errors import DomainError
from ..schemas import Login, PasswordChange, Register
from ..services import auth, channels
from .deps import COOKIE, Admin, Db

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _cookie(res: Response, raw: str) -> None:
    c = get_config()
    res.set_cookie(COOKIE, raw, max_age=c.session_days * 86400, httponly=True, samesite="lax", secure=c.secure_cookies, path="/")


@router.get("/status")
async def status(db: Db):
    return {"registration_open": await auth.registration_open(db)}


@router.post("/register", status_code=201, dependencies=[Depends(rate_limit("register", 10, 3600))])
async def register(body: Register, res: Response, db: Db):
    user = await auth.register(db, body)
    raw = await auth.open_session(db, user)
    await commit(db)
    _cookie(res, raw)
    return {"ok": True}


@router.post("/login", dependencies=[Depends(rate_limit("login", 10, 300))])
async def login(body: Login, res: Response, db: Db):
    # Per-account limit as well: an attacker can rotate addresses.
    if not await limiter.hit(f"login-account:{auth.sha(body.email.strip().lower())}", 20, 900):
        raise DomainError("rate_limited", "Слишком много попыток входа. Подождите 15 минут.", 429)
    user = await auth.login(db, body.email, body.password)
    raw = await auth.open_session(db, user)
    await commit(db)
    _cookie(res, raw)
    return {"ok": True}


@router.post("/logout")
async def logout(ctx: Admin, res: Response, db: Db):
    await db.execute(delete(AuthSession).where(AuthSession.token_hash == auth.sha(ctx.token)))
    await commit(db)
    res.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.post("/password", dependencies=[Depends(rate_limit("password", 10, 900))])
async def password(body: PasswordChange, ctx: Admin, db: Db):
    await auth.change_password(db, ctx.user, body.current, body.new, ctx.token)
    await commit(db)
    return {"ok": True}


@router.get("/me")
async def me(ctx: Admin):
    ch = ctx.channel
    return {"email": ctx.user.email, "channel": {"id": ch.id, "slug": ch.slug, "name": ch.name,
            "settings": channels.settings_of(ch).model_dump(mode="json")}}

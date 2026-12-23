import asyncio
import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import select, text

from . import log as logsetup
from .api import admin, auth, control, integrations, pairing, public, ws
from .api.deps import origin_ok
from .config import get_config
from .db import Session, commit, engine
from .errors import DomainError
from .models import Channel
from .realtime.hub import hub
from .realtime.limiter import limiter
from .services import donations, phone_link

cfg = get_config()
logsetup.setup(cfg.log_level)
log = logging.getLogger("nexora")

CSP = "; ".join([
    "default-src 'self'", "script-src 'self' https://www.youtube.com https://w.soundcloud.com",
    "style-src 'self' 'unsafe-inline'", "img-src 'self' data: https://i.ytimg.com https://*.sndcdn.com",
    "font-src 'self'", "connect-src 'self' ws: wss:",
    "frame-src https://www.youtube.com https://www.youtube-nocookie.com https://w.soundcloud.com",
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
])


async def _housekeeping() -> None:
    while True:
        try:
            async with Session() as db:
                for ch in (await db.scalars(select(Channel))).all():
                    await donations.expire_old(db, ch)
                await commit(db)
        except Exception:
            log.exception("Housekeeping failed")
        await asyncio.sleep(300)


@asynccontextmanager
async def lifespan(_: FastAPI):
    redis = None
    if cfg.redis_url:
        from redis.asyncio import Redis
        redis = Redis.from_url(cfg.redis_url, decode_responses=True)
        await redis.ping()
    limiter.redis = redis
    await hub.start(redis)
    tasks = [asyncio.create_task(_housekeeping())]
    if phone_link.available():
        tasks.append(asyncio.create_task(phone_link.run()))
    log.info("Started", extra={"ctx": {"env": cfg.env, "redis": bool(redis)}})
    yield
    for t in tasks:
        t.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)
    await hub.stop()
    if redis:
        await redis.aclose()
    await engine.dispose()


prod = cfg.env == "production"
app = FastAPI(title="NEXORA LIVE", lifespan=lifespan, docs_url=None if prod else "/api/docs", redoc_url=None,
              openapi_url=None if prod else "/api/openapi.json")
for r in (auth, admin, control, pairing, integrations, public, ws):
    app.include_router(r.router)


def _error(status: int, code: str, message: str, **extra) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message, **extra}}, status)


@app.exception_handler(DomainError)
async def _domain(_: Request, e: DomainError):
    return _error(e.status, e.code, e.message)


@app.exception_handler(RequestValidationError)
async def _invalid(_: Request, e: RequestValidationError):
    fields = {".".join(str(x) for x in i["loc"][1:]): i["msg"].removeprefix("Value error, ") for i in e.errors()}
    custom = next((i["msg"].removeprefix("Value error, ") for i in e.errors() if i["type"] == "value_error"), None)
    return _error(422, "invalid", custom or "Проверьте заполнение полей", fields=fields)


@app.middleware("http")
async def _gate(request: Request, call_next):
    t = time.perf_counter()
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        if not origin_ok(request.headers):
            return _error(403, "bad_origin", "Запрос с чужого сайта отклонён")
        # Chunked bodies have no declared size; no client of ours sends them.
        size = request.headers.get("content-length")
        if size is None and "transfer-encoding" in request.headers:
            return _error(411, "length_required", "Нужен Content-Length")
        if size and (not size.isdigit() or int(size) > 262_144):
            return _error(413, "too_large", "Слишком большой запрос")
    try:
        res = await call_next(request)
    except Exception:
        log.exception("Unhandled error", extra={"ctx": {"path": _route(request)}})
        res = _error(500, "internal", "Внутренняя ошибка. Мы уже записали её в журнал.")
    path = _route(request)
    if path.startswith("/api"):
        res.headers["Cache-Control"] = "no-store"
        log.info("request", extra={"ctx": {"method": request.method, "route": path, "status": res.status_code,
                                           "ms": round((time.perf_counter() - t) * 1000)}})
    res.headers.setdefault("X-Content-Type-Options", "nosniff")
    # YouTube refuses to play embeds without a referrer; the origin alone never leaks overlay tokens.
    res.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if not path.startswith("/api/docs"):
        res.headers.setdefault("Content-Security-Policy", CSP)
    if cfg.secure_cookies:
        res.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
    return res


def _route(request: Request) -> str:
    route = request.scope.get("route")
    return getattr(route, "path", None) or ("/api/*" if request.url.path.startswith("/api") else "/*")


@app.get("/api/health", tags=["system"])
async def health():
    async with Session() as db:
        await db.execute(text("SELECT 1"))
    return {"status": "ok"}


dist = Path(cfg.frontend_dist).resolve()


@app.get("/{path:path}", include_in_schema=False)
async def spa(path: str):
    """Serves the built frontend; unknown paths get index.html for client-side routing."""
    if path.startswith(("api/", "ws/")):
        return _error(404, "not_found", "Не найдено")
    if path.strip("/") == "remote" and (dist / "remote/index.html").is_file():  # the phone remote for browsers
        return FileResponse(dist / "remote/index.html", headers={"Cache-Control": "no-cache"})
    file = (dist / path).resolve()
    if path and file.is_relative_to(dist) and file.is_file():
        headers = {"Cache-Control": "public, max-age=31536000, immutable"} if path.startswith(("assets/", "remote/_expo/", "remote/assets/")) else {}
        return FileResponse(file, headers=headers)
    if not (dist / "index.html").is_file():
        return _error(404, "no_frontend", "Интерфейс не собран: выполните npm run build в frontend")
    return FileResponse(dist / "index.html", headers={"Cache-Control": "no-cache"})

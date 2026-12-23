import asyncio
import json
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..db import Session, emit, commit
from ..errors import DomainError
from ..realtime.hub import Conn, hub
from ..realtime.limiter import client_ip, limiter
from ..services import auth, channels, devices, overlays
from .deps import COOKIE, origin_ok

router = APIRouter()
log = logging.getLogger("nexora.ws")
IDLE = 70  # clients ping every 25 s
DENIED = 4401


async def _serve(ws: WebSocket, conn: Conn, still_allowed) -> None:
    async def writer():
        while True:
            await ws.send_json(await conn.queue.get())

    hub.add(conn)
    task = asyncio.create_task(writer())
    try:
        await ws.send_json({"type": "ready", "data": {}})
        while True:
            msg = await asyncio.wait_for(ws.receive_text(), IDLE)
            if len(msg) > 1000:
                await ws.close(1009)
                return
            if msg == '{"type":"ping"}':
                if not await still_allowed():
                    await ws.close(DENIED)
                    return
                conn.queue.put_nowait({"type": "pong", "data": {}})
    except (WebSocketDisconnect, TimeoutError, asyncio.QueueFull, RuntimeError):
        pass
    finally:
        hub.remove(conn)
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


async def _presence(channel_id: str) -> None:
    async with Session() as db:
        emit(db, channel_id, "overlay.presence")
        await commit(db)


async def _accept(ws: WebSocket) -> bool:
    if not origin_ok(ws.headers) or not await limiter.hit(f"ws:{client_ip(ws)}", 120, 60):
        await ws.close(1008)
        return False
    await ws.accept()
    return True


async def _first_token(ws: WebSocket) -> str | None:
    # The token travels in the first message, not in the URL, to keep it out of proxy logs.
    try:
        token = json.loads(await asyncio.wait_for(ws.receive_text(), 10)).get("token")
        return token if isinstance(token, str) else None
    except (ValueError, AttributeError, TimeoutError, WebSocketDisconnect):
        return None


async def _device(ws: WebSocket, raw: str | None) -> None:
    async def check():
        async with Session() as db:
            found = await auth.resolve(db, raw)
            if found:
                await devices.presence(db, found[1].id, found[2].id, True)
                await commit(db)
            return found

    async with Session() as db:
        found = await auth.resolve(db, raw)
    if not found:
        try:
            await ws.close(DENIED)
        except RuntimeError:
            pass
        return
    cid, sid = found[1].id, found[2].id
    conn = Conn(ws, cid, "admin", session_id=sid)
    serve = asyncio.create_task(_serve(ws, conn, check))
    await asyncio.sleep(0)
    await check()
    try:
        await serve
    finally:
        async with Session() as db:
            await devices.presence(db, cid, sid, False)
            await commit(db)


@router.websocket("/ws/admin")
async def admin(ws: WebSocket):
    """Web panel and Windows app: signed in by cookie."""
    if await _accept(ws):
        await _device(ws, ws.cookies.get(COOKIE))


@router.websocket("/ws/device")
async def device(ws: WebSocket):
    """Phones: signed in by the token in the first message."""
    if await _accept(ws):
        await _device(ws, await _first_token(ws))


@router.websocket("/ws/overlay")
async def overlay(ws: WebSocket):
    if not await _accept(ws):
        return
    token = await _first_token(ws)

    async def check():
        async with Session() as db:
            try:
                return await overlays.by_token(db, token)
            except DomainError:
                return None

    found = await check() if token else None
    if not found:
        try:
            await ws.close(DENIED)
        except RuntimeError:
            pass
        return
    scene, ch = found
    conn = Conn(ws, ch.id, "overlay", scene.id)
    serve = asyncio.create_task(_serve(ws, conn, check))
    await asyncio.sleep(0)
    await _presence(ch.id)
    try:
        await serve
    finally:
        await _presence(ch.id)


@router.websocket("/ws/public/{slug}")
async def public(ws: WebSocket, slug: str):
    if not await _accept(ws):
        return
    async with Session() as db:
        try:
            ch = await channels.by_slug(db, slug)
        except DomainError:
            await ws.close(4404)
            return

    async def check():
        return True

    await _serve(ws, Conn(ws, ch.id, "public"), check)

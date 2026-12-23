import asyncio
import json
import logging

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from ..db import Session, emit, commit
from ..errors import DomainError
from ..realtime.hub import Conn, hub
from ..realtime.limiter import client_ip, limiter
from ..services import auth, channels, overlays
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


@router.websocket("/ws/admin")
async def admin(ws: WebSocket):
    if not await _accept(ws):
        return
    raw = ws.cookies.get(COOKIE)

    async def check():
        async with Session() as db:
            return await auth.resolve(db, raw)

    found = await check()
    if not found:
        await ws.close(DENIED)
        return
    await _serve(ws, Conn(ws, found[1].id, "admin"), check)


@router.websocket("/ws/overlay")
async def overlay(ws: WebSocket):
    if not await _accept(ws):
        return
    # The token travels in the first message, not in the URL, to keep it out of proxy logs.
    try:
        token = json.loads(await asyncio.wait_for(ws.receive_text(), 10)).get("token")
    except (ValueError, AttributeError, TimeoutError, WebSocketDisconnect):
        token = None

    async def check():
        async with Session() as db:
            try:
                return await overlays.by_token(db, token)
            except DomainError:
                return None

    found = await check() if isinstance(token, str) else None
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

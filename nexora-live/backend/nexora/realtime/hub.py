"""Fan-out of domain events to WebSocket clients.

Without Redis events stay inside this process. With Redis every process
publishes to one channel and delivers what it receives to its own sockets.
"""
import asyncio
import json
import logging
from collections import defaultdict
from dataclasses import dataclass, field

from fastapi import WebSocket

log = logging.getLogger("nexora.realtime")
TOPIC = "nexora:events"


@dataclass(eq=False)
class Conn:
    ws: WebSocket
    channel_id: str
    audience: str  # admin | overlay | public
    scene_id: str | None = None
    session_id: str | None = None
    queue: asyncio.Queue = field(default_factory=lambda: asyncio.Queue(maxsize=200))


class Hub:
    def __init__(self) -> None:
        self.conns: dict[str, set[Conn]] = defaultdict(set)
        self.redis = None
        self._task: asyncio.Task | None = None

    async def start(self, redis=None) -> None:
        self.redis = redis
        if redis:
            self._task = asyncio.create_task(self._listen())

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
        self._task = self.redis = None

    async def publish(self, channel_id: str, type_: str, data: dict, audience: frozenset[str]) -> None:
        msg = {"c": channel_id, "t": type_, "d": data, "a": sorted(audience)}
        if self.redis:
            try:
                await self.redis.publish(TOPIC, json.dumps(msg))
                return
            except Exception:
                log.exception("Redis publish failed, delivering locally only")
        self._deliver(msg)

    def _deliver(self, msg: dict) -> None:
        if msg["t"] == "device.revoked":
            for c in [c for c in self.conns.get(msg["c"], ()) if c.session_id in msg["d"]["ids"]]:
                self.remove(c)
                asyncio.create_task(self._close(c.ws, 4401))
        for c in list(self.conns.get(msg["c"], ())):
            if c.audience not in msg["a"]:
                continue
            # The public socket is a "something changed" signal and never carries data.
            data = {} if c.audience == "public" else msg["d"]
            try:
                c.queue.put_nowait({"type": msg["t"], "data": data})
            except asyncio.QueueFull:
                # A stuck client must not block others: drop it, it will reconnect and resync.
                self.remove(c)
                c.queue = asyncio.Queue()
                asyncio.create_task(self._close(c.ws))

    @staticmethod
    async def _close(ws: WebSocket, code: int = 1013) -> None:
        try:
            await ws.close(code)
        except Exception:
            pass

    async def _listen(self) -> None:
        while True:
            try:
                async with self.redis.pubsub() as ps:
                    await ps.subscribe(TOPIC)
                    async for m in ps.listen():
                        if m["type"] == "message":
                            self._deliver(json.loads(m["data"]))
            except asyncio.CancelledError:
                raise
            except Exception:
                log.exception("Redis subscription lost, retrying")
                await asyncio.sleep(2)

    def add(self, c: Conn) -> None:
        self.conns[c.channel_id].add(c)

    def remove(self, c: Conn) -> None:
        group = self.conns.get(c.channel_id)
        if group:
            group.discard(c)
            if not group:
                del self.conns[c.channel_id]

    def has_session(self, session_id: str) -> bool:
        return any(c.session_id == session_id for g in self.conns.values() for c in g)

    def scene_counts(self, channel_id: str) -> dict[str, int]:
        out: dict[str, int] = {}
        for c in self.conns.get(channel_id, ()):
            if c.scene_id:
                out[c.scene_id] = out.get(c.scene_id, 0) + 1
        return out


hub = Hub()

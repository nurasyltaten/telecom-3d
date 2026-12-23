"""Fixed-window rate limits, shared through Redis when it is configured."""
import logging
import time

from fastapi import Request

from ..errors import DomainError

log = logging.getLogger("nexora.limiter")


class Limiter:
    def __init__(self) -> None:
        self.redis = None
        self.enabled = True
        self._hits: dict[str, tuple[int, float]] = {}

    async def hit(self, key: str, limit: int, window: int) -> bool:
        if not self.enabled:
            return True
        if self.redis:
            try:
                k = f"nexora:rl:{key}:{int(time.time() // window)}"
                n = await self.redis.incr(k)
                if n == 1:
                    await self.redis.expire(k, window)
                return n <= limit
            except Exception:
                log.exception("Redis limiter failed, using local counters")
        t = time.monotonic()
        if len(self._hits) > 10_000:
            self._hits = {k: v for k, v in self._hits.items() if v[1] > t}
        n, until = self._hits.get(key, (0, 0.0))
        if until <= t:
            n, until = 0, t + window
        self._hits[key] = (n + 1, until)
        return n + 1 <= limit


limiter = Limiter()


def client_ip(conn) -> str:
    return conn.client.host if conn.client else "unknown"


def rate_limit(name: str, limit: int, window: int):
    async def dep(request: Request) -> None:
        if not await limiter.hit(f"{name}:{client_ip(request)}", limit, window):
            raise DomainError("rate_limited", "Слишком много запросов. Подождите немного.", 429)

    return dep

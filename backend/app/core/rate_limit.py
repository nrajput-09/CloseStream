from __future__ import annotations

import time
import uuid
from typing import Any

from redis.asyncio import Redis

from app.core.errors import RateLimitError

# Atomic sliding-window Lua script in Redis[Any]
_SLIDING_WINDOW_LUA = """
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now_ms - window_ms)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry_ms = window_ms
  if #oldest == 2 then
    retry_ms = math.max(1000, window_ms - (now_ms - tonumber(oldest[2])))
  end
  return {0, math.ceil(retry_ms / 1000)}
end
redis.call('ZADD', key, now_ms, member)
redis.call('PEXPIRE', key, window_ms + 1000)
return {1, 0}
"""


class SlidingWindowRateLimiter:
    def __init__(self, redis: Redis[Any]) -> None:  # type: ignore[type-arg]
        self._redis = redis

    async def check(self, key: str, limit: int, window_sec: int) -> tuple[bool, int]:
        now_ms = int(time.time() * 1000)
        window_ms = window_sec * 1000
        member = f"{now_ms}:{uuid.uuid4().hex[:8]}"
        res = await self._redis.eval(  # type: ignore[no-untyped-call]
            _SLIDING_WINDOW_LUA,
            1,
            f"rl:{key}",
            now_ms,
            window_ms,
            limit,
            member,
        )
        allowed = int(res[0]) == 1
        retry_after = int(res[1])
        return allowed, retry_after

    async def enforce(
        self,
        key: str,
        limit: int,
        window_sec: int,
        detail: str = "Rate limit exceeded. Please slow down.",
    ) -> None:
        allowed, retry_after = await self.check(key, limit, window_sec)
        if not allowed:
            raise RateLimitError(retry_after_sec=retry_after, detail=detail)


def check_memory_window(
    buckets: dict[str, list[float]],
    key: str,
    limit: int,
    window_sec: float,
    now: float | None = None,
) -> tuple[bool, int]:
    """Pure sliding-window helper used for unit tests and local WS burst checks."""
    ts = time.monotonic() if now is None else now
    cutoff = ts - window_sec
    entries = [t for t in buckets.get(key, []) if t > cutoff]
    if len(entries) >= limit:
        retry = max(1, int(window_sec - (ts - entries[0])) + 1)
        buckets[key] = entries
        return False, retry
    entries.append(ts)
    buckets[key] = entries
    return True, 0

from __future__ import annotations

from typing import Any

from redis.asyncio import Redis

PRESENCE_TTL_SEC = 75


async def mark_user_presence(
    redis: Redis[Any] | None, user_id: str, status: str = "online"
) -> None:
    if redis is None:
        return
    await redis.set(f"presence:{user_id}", status, ex=PRESENCE_TTL_SEC)


async def clear_user_presence(redis: Redis[Any] | None, user_id: str) -> None:
    if redis is None:
        return
    await redis.delete(f"presence:{user_id}")


async def get_user_presence(redis: Redis[Any] | None, user_id: str) -> str:
    if redis is None:
        return "offline"
    val = await redis.get(f"presence:{user_id}")
    return str(val) if val else "offline"


async def touch_presence_heartbeat(redis: Redis[Any] | None, user_id: str) -> None:
    if redis is None:
        return
    exists = await redis.expire(f"presence:{user_id}", PRESENCE_TTL_SEC)
    if not exists:
        await redis.set(f"presence:{user_id}", "online", ex=PRESENCE_TTL_SEC)

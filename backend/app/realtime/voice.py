from __future__ import annotations

import json
from typing import Any

from redis.asyncio import Redis

VOICE_TTL_SEC = 60 * 60 * 6


def _key(channel_id: str) -> str:
    return f"voice:room:{channel_id}"


async def set_voice_participant(
    redis: Redis[Any] | None, channel_id: str, participant: dict[str, Any]
) -> None:
    if redis is None:
        return
    user_id = str(participant.get("userId", ""))
    if not user_id:
        return
    await redis.hset(_key(channel_id), user_id, json.dumps(participant))
    await redis.expire(_key(channel_id), VOICE_TTL_SEC)


async def remove_voice_participant(redis: Redis[Any] | None, channel_id: str, user_id: str) -> None:
    if redis is None:
        return
    await redis.hdel(_key(channel_id), user_id)


async def list_voice_participants(
    redis: Redis[Any] | None, channel_id: str
) -> list[dict[str, Any]]:
    if redis is None:
        return []
    raw_map = await redis.hgetall(_key(channel_id))
    return [json.loads(v) for v in raw_map.values()]


async def remove_user_from_all_voice(
    redis: Redis[Any] | None, channel_id_candidates: list[str], user_id: str
) -> list[str]:
    if redis is None:
        return []
    removed_from: list[str] = []
    for cid in channel_id_candidates:
        deleted = await redis.hdel(_key(cid), user_id)
        if deleted:
            removed_from.append(cid)
    return removed_from

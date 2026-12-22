from __future__ import annotations

import json
import time
from typing import Any

from redis.asyncio import Redis

WATCH_TTL_SEC = 60 * 60 * 24


def _now_ms() -> int:
    return int(time.time() * 1000)


def _key(channel_id: str) -> str:
    return f"watch:{channel_id}"


def compute_current_position(state: dict[str, Any], now_ms: int | None = None) -> float:
    """Authoritative late-join position calculation."""
    pos = float(state.get("positionSec", 0.0))
    if not state.get("isPlaying", False):
        return max(0.0, pos)
    updated_ms = int(state.get("updatedAtMs", now_ms or _now_ms()))
    rate = float(state.get("playbackRate", 1.0) or 1.0)
    elapsed_sec = max(0.0, ((now_ms or _now_ms()) - updated_ms) / 1000.0)
    duration = float(state.get("durationSec", 0.0))
    computed = pos + elapsed_sec * rate
    if duration > 0:
        return min(duration, computed)
    return computed


def apply_watch_transition(
    state: dict[str, Any],
    action: str,
    position_sec: float | None = None,
    actor_user_id: str | None = None,
    now_ms: int | None = None,
) -> tuple[bool, dict[str, Any]]:
    """Pure state-machine transition enforcing host controls and monotonic seq."""
    if state.get("hostOnlyControls", True) and actor_user_id and actor_user_id != state.get("hostUserId"):
        return False, state

    ts = now_ms if now_ms is not None else _now_ms()
    next_state = dict(state)
    seq = int(next_state.get("seq", 0)) + 1

    if action == "play":
        next_state["isPlaying"] = True
        next_state["positionSec"] = (
            max(0.0, float(position_sec))
            if position_sec is not None
            else compute_current_position(state, ts)
        )
    elif action == "pause":
        next_state["isPlaying"] = False
        next_state["positionSec"] = (
            max(0.0, float(position_sec))
            if position_sec is not None
            else compute_current_position(state, ts)
        )
    elif action == "seek":
        if position_sec is None:
            return False, state
        duration = float(next_state.get("durationSec", 0.0))
        clamped = max(0.0, float(position_sec))
        if duration > 0:
            clamped = min(duration, clamped)
        next_state["positionSec"] = clamped
    else:
        return False, state

    next_state["seq"] = seq
    next_state["updatedAtMs"] = ts
    return True, next_state


def promote_next_host(state: dict[str, Any], leaving_user_id: str) -> dict[str, Any]:
    """Remove leaving viewer and promote the oldest remaining viewer if host leaves."""
    next_state = dict(state)
    viewers = [v for v in list(state.get("viewerIds", [])) if v != leaving_user_id]
    next_state["viewerIds"] = viewers
    if state.get("hostUserId") == leaving_user_id and viewers:
        next_state["hostUserId"] = viewers[0]
        next_state["seq"] = int(state.get("seq", 0)) + 1
        next_state["updatedAtMs"] = _now_ms()
    return next_state


async def get_watch_state(redis: Redis | None, channel_id: str) -> dict[str, Any] | None:
    if redis is None:
        return None
    raw = await redis.get(_key(channel_id))
    if not raw:
        return None
    state: dict[str, Any] = json.loads(raw)
    if state.get("isPlaying"):
        now = _now_ms()
        state["positionSec"] = compute_current_position(state, now)
        state["updatedAtMs"] = now
    return state


async def save_watch_state(
    redis: Redis | None, channel_id: str, state: dict[str, Any]
) -> None:
    if redis is None:
        return
    await redis.set(_key(channel_id), json.dumps(state, default=str), ex=WATCH_TTL_SEC)


async def delete_watch_state(redis: Redis | None, channel_id: str) -> None:
    if redis is None:
        return
    await redis.delete(_key(channel_id))

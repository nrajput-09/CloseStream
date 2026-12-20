from __future__ import annotations

import math

XP_COOLDOWN_SEC = 15
XP_DAILY_CAP = 1000
XP_MAX_PER_GRANT = 50


def calculate_level_from_xp(xp: int) -> tuple[int, int, int, int]:
    """Match frontend src/lib/xp.ts formula exactly.

    Returns (level, xp_into_level, next_level_span, progress_pct).
    """
    safe_xp = max(0, int(xp))
    level = int(math.sqrt(safe_xp / 50)) + 1
    current_threshold = (level - 1) * (level - 1) * 50
    next_threshold = level * level * 50
    span = max(50, next_threshold - current_threshold)
    into = safe_xp - current_threshold
    pct = min(100, max(0, round((into / span) * 100)))
    return level, into, span, pct


def evaluate_xp_award(
    current_xp: int,
    requested_amount: int,
    daily_earned: int,
    on_cooldown: bool,
    daily_cap: int = XP_DAILY_CAP,
) -> tuple[bool, int, bool, int]:
    """Return (awarded, next_xp, leveled_up, new_level)."""
    prev_level = calculate_level_from_xp(current_xp)[0]
    if on_cooldown or daily_earned >= daily_cap:
        return False, current_xp, False, prev_level
    clamped = max(0, min(requested_amount, XP_MAX_PER_GRANT, daily_cap - daily_earned))
    if clamped == 0:
        return False, current_xp, False, prev_level
    next_xp = current_xp + clamped
    new_level = calculate_level_from_xp(next_xp)[0]
    return True, next_xp, new_level > prev_level, new_level

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlparse

from redis.asyncio import Redis

from app.core.rate_limit import SlidingWindowRateLimiter
from app.db.models import AutomodConfig

_URL_RE = re.compile(r"https?://[^\s<>()]+", re.IGNORECASE)


@dataclass(frozen=True)
class AutomodDecision:
    allowed: bool
    action: str | None = None
    reason: str | None = None


def evaluate_automod_text(
    config: AutomodConfig | None,
    content: str,
    mention_count: int,
) -> AutomodDecision:
    if config is None or not config.enabled:
        return AutomodDecision(allowed=True)

    lowered = content.lower()
    for word in config.blocked_words or []:
        w = word.strip().lower()
        if w and re.search(rf"\b{re.escape(w)}\b", lowered):
            return AutomodDecision(
                allowed=False,
                action=config.action,
                reason="Blocked term detected by automod",
            )

    if config.allowed_domains:
        allowed_set = {d.strip().lower().lstrip(".") for d in config.allowed_domains if d.strip()}
        for match in _URL_RE.finditer(content):
            host = (urlparse(match.group(0)).hostname or "").lower()
            if not any(host == d or host.endswith(f".{d}") for d in allowed_set):
                return AutomodDecision(
                    allowed=False,
                    action=config.action,
                    reason=f"Domain '{host}' is not allowed in this server",
                )

    if mention_count > config.max_mentions:
        return AutomodDecision(
            allowed=False,
            action=config.action,
            reason=f"Too many mentions (max {config.max_mentions})",
        )

    return AutomodDecision(allowed=True)


async def check_automod_spam(
    redis: Redis[Any] | None,
    config: AutomodConfig | None,
    server_id: str,
    user_id: str,
) -> AutomodDecision:
    if config is None or not config.enabled or redis is None:
        return AutomodDecision(allowed=True)
    limiter = SlidingWindowRateLimiter(redis)
    allowed, _ = await limiter.check(
        key=f"automod:spam:{server_id}:{user_id}",
        limit=max(2, config.spam_max_msgs),
        window_sec=max(1, config.spam_window_sec),
    )
    if not allowed:
        return AutomodDecision(
            allowed=False,
            action=config.action,
            reason="Message rate exceeds automod spam limit",
        )
    return AutomodDecision(allowed=True)

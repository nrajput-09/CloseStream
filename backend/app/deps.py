from __future__ import annotations

from dataclasses import dataclass
from typing import Annotated, Any
from urllib.parse import urlparse

from fastapi import Depends, Request
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings, get_settings
from app.core.errors import ForbiddenError, RateLimitError, UnauthorizedError
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import decode_access_token
from app.db.models import Session, User
from app.db.session import get_db, get_redis

REFRESH_COOKIE_NAME = "cs_refresh"


@dataclass(frozen=True)
class AuthContext:
    user: User
    session_id: str


def client_ip(request: Request) -> str:
    settings = get_settings()
    if settings.trusted_proxy_hops > 0:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            parts = [p.strip() for p in forwarded.split(",") if p.strip()]
            idx = max(0, len(parts) - settings.trusted_proxy_hops)
            if parts:
                return parts[idx]
    return request.client.host if request.client else "unknown"


def verify_cookie_csrf(request: Request, settings: Settings) -> None:
    """Validate Origin/Referer against CORS_ORIGINS on cookie-authenticated mutations."""
    origin = request.headers.get("origin")
    referer = request.headers.get("referer")
    allowed = {o.rstrip("/") for o in settings.cors_origin_list}

    candidate: str | None = None
    if origin:
        candidate = origin.rstrip("/")
    elif referer:
        parsed = urlparse(referer)
        if parsed.scheme and parsed.netloc:
            candidate = f"{parsed.scheme}://{parsed.netloc}"

    if candidate is not None and candidate not in allowed:
        raise ForbiddenError("Cross-site request rejected")

    # Reject explicit missing origin only in production when cookies are attached
    if candidate is None and settings.is_production and REFRESH_COOKIE_NAME in request.cookies:
        raise ForbiddenError("Missing Origin header on cookie-authenticated request")


async def enforce_rate_limit(
    redis: Redis[Any] | None,
    key: str,
    limit: int,
    window_sec: int,
) -> None:
    if redis is None:
        return
    limiter = SlidingWindowRateLimiter(redis)
    allowed, retry_after = await limiter.check(key, limit=limit, window_sec=window_sec)
    if not allowed:
        raise RateLimitError(
            retry_after_sec=retry_after, detail="Too many requests. Please slow down."
        )


async def get_auth_context(
    request: Request,
    db: Annotated[AsyncSession, Depends(get_db)],
    redis: Annotated[Redis[Any] | None, Depends(get_redis)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthContext:
    # Strictly forbid tokens passed in query strings
    if "token" in request.query_params or "access_token" in request.query_params:
        raise UnauthorizedError("Tokens must be sent in the Authorization header")

    auth_header = request.headers.get("authorization", "")
    if not auth_header.startswith("Bearer "):
        raise UnauthorizedError("Missing bearer token")

    raw_token = auth_header[7:].strip()
    if not raw_token:
        raise UnauthorizedError("Empty bearer token")

    try:
        claims = decode_access_token(raw_token, settings)
    except Exception:
        raise UnauthorizedError("Invalid or expired access token") from None

    user_id = str(claims["sub"])
    session_id = str(claims["sid"])

    if redis is not None and await redis.exists(f"session:revoked:{session_id}"):
        raise UnauthorizedError("Session has been revoked")

    from app.db.base import utcnow

    sess = await db.get(Session, session_id)
    if not sess or sess.revoked_at is not None or sess.expires_at < utcnow():
        raise UnauthorizedError("Session has been revoked")

    user = await db.get(User, user_id)
    if not user or user.is_deleted:
        raise UnauthorizedError("Account unavailable")

    return AuthContext(user=user, session_id=session_id)


DbDep = Annotated[AsyncSession, Depends(get_db)]
RedisDep = Annotated[Redis[Any] | None, Depends(get_redis)]
SettingsDep = Annotated[Settings, Depends(get_settings)]
AuthDep = Annotated[AuthContext, Depends(get_auth_context)]

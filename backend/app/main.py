from __future__ import annotations

import re
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

import sentry_sdk
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from prometheus_client import Counter, Histogram

from app.api import (
    auth,
    channels,
    events_media,
    friends_dms,
    messages,
    moderation,
    productivity,
    roles,
    servers,
    users,
)
from app.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging, get_logger, request_id_ctx
from app.db.session import close_resources, get_redis
from app.realtime.bus import bus
from app.realtime.handlers import ws_router
from app.realtime.manager import manager

REQUEST_COUNT = Counter(
    "closestream_http_requests_total",
    "Total HTTP requests",
    ["method", "path", "status"],
)
_REQUEST_ID_RE = re.compile(r"^[a-zA-Z0-9._-]{1,64}$")
REQUEST_LATENCY = Histogram(
    "closestream_http_request_duration_seconds",
    "HTTP request latency in seconds",
    ["method", "path"],
)

logger = get_logger("app")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    configure_logging(settings.log_level)
    if settings.sentry_dsn:
        sentry_sdk.init(
            dsn=settings.sentry_dsn,
            environment=settings.env,
            traces_sample_rate=0.1,
            send_default_pii=False,
        )

    redis = await get_redis()
    if redis is not None:
        bus.attach(redis, manager.dispatch_envelope)
        await bus.start()

    logger.info("closestream_api_started", env=settings.env)
    try:
        yield
    finally:
        logger.info("closestream_api_shutting_down")
        await manager.close_all()
        await bus.stop()
        await close_resources()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="CloseStream API",
        version="1.0.0",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None if settings.is_production else "/redoc",
        openapi_url=None if settings.is_production else "/openapi.json",
        lifespan=lifespan,
    )

    register_exception_handlers(app)

    # Strict CORS allow-list (wildcard '*' rejected by Settings validator)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Request-Id"],
    )

    @app.middleware("http")
    async def security_and_observability_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        raw_req_id = request.headers.get("x-request-id", "")
        req_id = raw_req_id if _REQUEST_ID_RE.match(raw_req_id) else str(uuid.uuid4())
        request_id_ctx.set(req_id)

        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > settings.max_request_body_bytes:
                    return Response(
                        content='{"detail":"Request body too large"}',
                        media_type="application/json",
                        status_code=413,
                    )
            except ValueError:
                pass

        start = time.perf_counter()
        response = await call_next(request)
        duration = time.perf_counter() - start

        # Security headers
        response.headers["X-Request-Id"] = req_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        if settings.is_production:
            response.headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains"

        route = request.scope.get("route")
        route_path = getattr(route, "path", "__unmatched__")
        REQUEST_COUNT.labels(request.method, route_path, str(response.status_code)).inc()
        REQUEST_LATENCY.labels(request.method, route_path).observe(duration)
        return response

    app.include_router(productivity.router)
    app.include_router(auth.router)
    app.include_router(users.router)
    app.include_router(servers.router)
    app.include_router(channels.router)
    app.include_router(roles.router)
    app.include_router(messages.router)
    app.include_router(friends_dms.router)
    app.include_router(events_media.router)
    app.include_router(moderation.router)
    app.include_router(ws_router)
    return app


app = create_app()

from __future__ import annotations

import asyncio
import contextlib
import json
from collections.abc import Awaitable, Callable
from typing import Any

from redis.asyncio import Redis

from app.core.logging import get_logger

logger = get_logger("realtime.bus")

PUBSUB_CHANNEL = "closestream:events"


class RealtimeBus:
    """Redis[Any] pub/sub event bus for horizontal WebSocket fan-out."""

    def __init__(self) -> None:
        self._redis: Redis[Any] | None = None
        self._task: asyncio.Task[None] | None = None
        self._handler: Callable[[dict[str, Any]], Awaitable[None]] | None = None

    def attach(
        self,
        redis: Redis[Any],
        handler: Callable[[dict[str, Any]], Awaitable[None]],
    ) -> None:
        self._redis = redis
        self._handler = handler

    async def start(self) -> None:
        if self._redis is None or self._handler is None:
            return
        if self._task is not None and not self._task.done():
            return
        self._task = asyncio.create_task(self._listen_loop(), name="realtime-bus-listener")

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
            self._task = None

    async def publish_channel(
        self,
        channel_id: str,
        event_type: str,
        payload: dict[str, Any],
        exclude_user_id: str | None = None,
    ) -> None:
        await self._publish(
            {
                "scope": "channel",
                "target": channel_id,
                "type": event_type,
                "payload": payload,
                "excludeUserId": exclude_user_id,
            }
        )

    async def publish_server(
        self,
        server_id: str,
        event_type: str,
        payload: dict[str, Any],
    ) -> None:
        await self._publish(
            {
                "scope": "server",
                "target": server_id,
                "type": event_type,
                "payload": payload,
            }
        )

    async def publish_dm(
        self,
        conversation_id: str,
        event_type: str,
        payload: dict[str, Any],
    ) -> None:
        await self._publish(
            {
                "scope": "dm",
                "target": conversation_id,
                "type": event_type,
                "payload": payload,
            }
        )

    async def publish_user(
        self,
        user_id: str,
        event_type: str,
        payload: dict[str, Any],
    ) -> None:
        await self._publish(
            {
                "scope": "user",
                "target": user_id,
                "type": event_type,
                "payload": payload,
            }
        )

    async def _publish(self, envelope: dict[str, Any]) -> None:
        if self._redis is None:
            if self._handler is not None:
                await self._handler(envelope)
            return
        try:
            await self._redis.publish(PUBSUB_CHANNEL, json.dumps(envelope, default=str))
        except Exception as exc:
            logger.warning("bus_publish_failed", error=str(exc))

    async def _listen_loop(self) -> None:
        assert self._redis is not None and self._handler is not None
        while True:
            try:
                pubsub = self._redis.pubsub()
                await pubsub.subscribe(PUBSUB_CHANNEL)
                async for message in pubsub.listen():
                    if message.get("type") != "message":
                        continue
                    raw = message.get("data")
                    if not isinstance(raw, str):
                        continue
                    try:
                        envelope = json.loads(raw)
                        await self._handler(envelope)
                    except Exception as exc:
                        logger.warning("bus_message_error", error=str(exc))
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("bus_listener_reconnecting", error=str(exc))
                await asyncio.sleep(1.5)


bus = RealtimeBus()

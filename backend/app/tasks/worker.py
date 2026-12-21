from __future__ import annotations

import asyncio
import contextlib
import signal

from app.config import get_settings
from app.core.logging import configure_logging, get_logger
from app.db.session import close_resources, get_redis
from app.realtime.bus import bus
from app.tasks.scheduler import run_scheduler_tick

logger = get_logger("worker")


async def main() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)

    stop_event = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        with contextlib.suppress(NotImplementedError):
            loop.add_signal_handler(sig, stop_event.set)

    redis = await get_redis()
    if redis is not None:
        bus.attach(redis, lambda _env: asyncio.sleep(0))

    logger.info("worker_started", interval_sec=settings.scheduler_interval_sec)
    try:
        while not stop_event.is_set():
            try:
                await run_scheduler_tick()
            except Exception as exc:
                logger.error("worker_tick_failed", error=str(exc))
            try:
                await asyncio.wait_for(stop_event.wait(), timeout=settings.scheduler_interval_sec)
            except TimeoutError:
                continue
    finally:
        logger.info("worker_stopping")
        await close_resources()


if __name__ == "__main__":
    asyncio.run(main())

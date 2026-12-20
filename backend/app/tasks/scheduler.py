from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select, update

from app.config import get_settings
from app.core.logging import get_logger
from app.db.base import utcnow
from app.db.models import (
    Invite,
    MessageReminder,
    ScheduledMessage,
    ServerEvent,
    ServerMember,
    Thread,
)
from app.db.session import AsyncSessionLocal, get_redis
from app.realtime.bus import bus
from app.schemas.messaging import CreateMessageRequest
from app.services.message_service import create_message_record
from app.services.serializers import serialize_message

logger = get_logger("worker.scheduler")


async def run_scheduler_tick() -> dict[str, int]:
    """Execute one idempotent background maintenance cycle."""
    settings = get_settings()
    now = utcnow()
    redis = await get_redis()
    stats = {
        "scheduled_sent": 0,
        "reminders_fired": 0,
        "events_reminded": 0,
        "timeouts_cleared": 0,
        "invites_expired": 0,
        "threads_archived": 0,
    }

    async with AsyncSessionLocal() as db:
        # 1. Dispatch due scheduled messages (re-verify authorization at send time)
        from app.core.permissions import Permission
        from app.db.models import User
        from app.services.permissions import resolve_channel_or_dm_access

        due_scheduled = list(
            await db.scalars(
                select(ScheduledMessage).where(
                    ScheduledMessage.sent.is_(False),
                    ScheduledMessage.send_at <= now,
                )
            )
        )
        for item in due_scheduled:
            author = await db.get(User, item.author_id)
            if not author or author.is_deleted:
                item.sent = True
                continue
            try:
                _scope, server, channel, dm, perms = await resolve_channel_or_dm_access(
                    db, redis, item.channel_id, item.author_id, Permission.SEND_MESSAGES
                )
            except Exception:
                # Author lost access (kicked/banned/permission revoked) since scheduling
                item.sent = True
                continue
            member = (
                await db.get(ServerMember, (server.id, item.author_id))
                if server is not None
                else None
            )
            try:
                msg = await create_message_record(
                    db=db,
                    redis=redis,
                    channel_id=item.channel_id,
                    author_id=item.author_id,
                    body=CreateMessageRequest(content=item.content),
                    server=server,
                    channel=channel,
                    dm=dm,
                    member=member,
                    perms=perms,
                )
            except Exception:
                # Blocked by timeout, channel lock, or automod at send time
                item.sent = True
                continue
            item.sent = True
            await db.flush()
            out = await serialize_message(db, msg)
            await bus.publish_channel(
                item.channel_id,
                "message.create",
                {"channelId": item.channel_id, "message": out.model_dump(by_alias=True)},
            )
            stats["scheduled_sent"] += 1

        # 2. Fire due message reminders
        due_reminders = list(
            await db.scalars(
                select(MessageReminder).where(
                    MessageReminder.fired.is_(False),
                    MessageReminder.remind_at <= now,
                )
            )
        )
        for rem in due_reminders:
            rem.fired = True
            await bus.publish_user(
                rem.user_id,
                "presence.activity",
                {"userId": rem.user_id, "richPresence": f"Reminder: {rem.preview[:80]}"},
            )
            stats["reminders_fired"] += 1

        # 3. Upcoming event notifications (15 minutes prior)
        soon = now + timedelta(minutes=15)
        upcoming_events = list(
            await db.scalars(
                select(ServerEvent).where(
                    ServerEvent.reminder_sent.is_(False),
                    ServerEvent.start_at <= soon,
                    ServerEvent.start_at >= now - timedelta(minutes=5),
                )
            )
        )
        for ev in upcoming_events:
            ev.reminder_sent = True
            await bus.publish_server(ev.server_id, "event.sync", {"serverId": ev.server_id})
            stats["events_reminded"] += 1

        # 4. Clear expired member timeouts
        res_to = await db.execute(
            update(ServerMember)
            .where(ServerMember.timeout_until.is_not(None), ServerMember.timeout_until <= now)
            .values(timeout_until=None)
        )
        stats["timeouts_cleared"] = int(res_to.rowcount or 0)

        # 5. Revoke expired invites
        res_inv = await db.execute(
            update(Invite)
            .where(
                Invite.revoked.is_(False),
                Invite.expires_at.is_not(None),
                Invite.expires_at <= now,
            )
            .values(revoked=True)
        )
        stats["invites_expired"] = int(res_inv.rowcount or 0)

        # 6. Auto-archive inactive threads
        archive_cutoff = now - timedelta(hours=settings.thread_auto_archive_hours)
        res_thr = await db.execute(
            update(Thread)
            .where(Thread.archived.is_(False), Thread.last_activity_at <= archive_cutoff)
            .values(archived=True)
        )
        stats["threads_archived"] = int(res_thr.rowcount or 0)

        await db.commit()

    if any(v > 0 for v in stats.values()):
        logger.info("scheduler_tick_completed", **stats)
    return stats

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.base import utcnow
from app.db.models import (
    Channel,
    Message,
    ServerEvent,
    ServerMember,
    User,
    WatchSessionSummary,
)
from app.schemas.moderation import (
    DailyMessageCount,
    ServerAnalyticsSnapshotOut,
    TopChannelCount,
)


async def build_server_analytics(db: AsyncSession, server_id: str) -> ServerAnalyticsSnapshotOut:
    channels = list(await db.scalars(select(Channel).where(Channel.server_id == server_id)))
    channel_ids = [c.id for c in channels]
    channel_names = {c.id: c.name for c in channels}

    member_count = int(
        await db.scalar(
            select(func.count())
            .select_from(ServerMember)
            .where(ServerMember.server_id == server_id)
        )
        or 0
    )
    online_members = int(
        await db.scalar(
            select(func.count())
            .select_from(ServerMember)
            .join(User, User.id == ServerMember.user_id)
            .where(ServerMember.server_id == server_id, User.presence != "offline")
        )
        or 0
    )

    total_messages = 0
    messages_per_day: list[DailyMessageCount] = []
    activity_by_hour = [0] * 24
    top_channels: list[TopChannelCount] = []

    now = utcnow()
    seven_days_ago = now - timedelta(days=6)

    if channel_ids:
        total_messages = int(
            await db.scalar(
                select(func.count()).select_from(Message).where(Message.channel_id.in_(channel_ids))
            )
            or 0
        )

        # Daily counts for last 7 days
        day_rows = (
            await db.execute(
                select(func.date_trunc("day", Message.created_at).label("d"), func.count())
                .where(
                    Message.channel_id.in_(channel_ids),
                    Message.created_at
                    >= seven_days_ago.replace(hour=0, minute=0, second=0, microsecond=0),
                )
                .group_by("d")
            )
        ).all()
        day_map = {r[0].strftime("%Y-%m-%d"): int(r[1]) for r in day_rows}
        for i in range(6, -1, -1):
            dt = now - timedelta(days=i)
            key = dt.strftime("%Y-%m-%d")
            messages_per_day.append(
                DailyMessageCount(day=dt.strftime("%a"), count=day_map.get(key, 0))
            )

        # Hourly buckets
        hour_rows = (
            await db.execute(
                select(func.extract("hour", Message.created_at).label("h"), func.count())
                .where(Message.channel_id.in_(channel_ids))
                .group_by("h")
            )
        ).all()
        for h, cnt in hour_rows:
            idx = int(h) % 24
            activity_by_hour[idx] = int(cnt)

        # Top 5 channels
        top_rows = (
            await db.execute(
                select(Message.channel_id, func.count().label("c"))
                .where(Message.channel_id.in_(channel_ids))
                .group_by(Message.channel_id)
                .order_by(func.count().desc())
                .limit(5)
            )
        ).all()
        for cid, cnt in top_rows:
            top_channels.append(TopChannelCount(name=channel_names.get(cid, cid), count=int(cnt)))
    else:
        for i in range(6, -1, -1):
            dt = now - timedelta(days=i)
            messages_per_day.append(DailyMessageCount(day=dt.strftime("%a"), count=0))

    watch_party_count = int(
        await db.scalar(
            select(func.count())
            .select_from(WatchSessionSummary)
            .where(WatchSessionSummary.server_id == server_id)
        )
        or 0
    )
    watch_seconds = int(
        await db.scalar(
            select(func.coalesce(func.sum(WatchSessionSummary.duration_sec), 0)).where(
                WatchSessionSummary.server_id == server_id
            )
        )
        or 0
    )
    total_events = int(
        await db.scalar(
            select(func.count()).select_from(ServerEvent).where(ServerEvent.server_id == server_id)
        )
        or 0
    )

    return ServerAnalyticsSnapshotOut(
        server_id=server_id,
        total_messages=total_messages,
        messages_per_day=messages_per_day,
        activity_by_hour=activity_by_hour,
        top_channels=top_channels,
        member_count=member_count,
        online_members=online_members,
        estimated_voice_minutes=watch_seconds // 60,
        watch_party_count=watch_party_count,
        total_events=total_events,
    )

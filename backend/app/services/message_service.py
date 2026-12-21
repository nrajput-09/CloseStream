from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError, ForbiddenError, RateLimitError
from app.core.ids import new_id
from app.core.permissions import Permission, has_permission
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.sanitize import (
    extract_domain,
    extract_first_url,
    extract_mentions,
    sanitize_text,
    sanitize_url,
)
from app.db.base import utcnow
from app.db.models import (
    AutomodConfig,
    Channel,
    DMConversation,
    Message,
    Poll,
    PollOption,
    Server,
    ServerMember,
    Thread,
)
from app.schemas.messaging import CreateMessageRequest
from app.services.automod import check_automod_spam, evaluate_automod_text


async def enforce_channel_message_guards(
    db: AsyncSession,
    redis: Redis[Any] | None,
    server: Server | None,
    channel: Channel | None,
    member: ServerMember | None,
    perms: int,
    user_id: str,
    content: str,
    mentions: list[str],
) -> None:
    if channel is None or server is None:
        return

    # Timeout check
    if member and member.timeout_until and member.timeout_until > utcnow():
        raise ForbiddenError("You are temporarily timed out in this server")

    # Channel lock check
    if channel.locked and not has_permission(perms, Permission.MANAGE_MESSAGES):
        raise ForbiddenError("This channel is locked")

    # Slow mode check per user (moderators exempt)
    if (
        channel.slow_mode_sec > 0
        and redis is not None
        and not has_permission(perms, Permission.MANAGE_MESSAGES)
    ):
        limiter = SlidingWindowRateLimiter(redis)
        allowed, retry_after = await limiter.check(
            key=f"slowmode:{channel.id}:{user_id}",
            limit=1,
            window_sec=channel.slow_mode_sec,
        )
        if not allowed:
            raise RateLimitError(
                retry_after_sec=retry_after,
                detail=f"Slow mode is enabled. Wait {retry_after}s before sending another message.",
            )

    # Automod checks (moderators exempt)
    if not has_permission(perms, Permission.MANAGE_MESSAGES):
        cfg = await db.get(AutomodConfig, server.id)
        decision = evaluate_automod_text(cfg, content, len(mentions))
        if decision.allowed:
            decision = await check_automod_spam(redis, cfg, server.id, user_id)
        if not decision.allowed:
            if decision.action == "timeout" and member is not None:
                member.timeout_until = utcnow() + timedelta(minutes=10)
                await db.flush()
            raise BadRequestError(decision.reason or "Message blocked by server automod")


async def create_message_record(
    db: AsyncSession,
    redis: Redis[Any] | None,
    channel_id: str,
    author_id: str,
    body: CreateMessageRequest,
    server: Server | None = None,
    channel: Channel | None = None,
    dm: DMConversation | None = None,
    member: ServerMember | None = None,
    perms: int = 0,
    bot_name: str | None = None,
    bot_avatar_url: str | None = None,
) -> Message:
    clean_content = sanitize_text(body.content, max_len=4000)
    attachments_payload: list[dict[str, object]] = []
    if (
        body.attachments
        and channel is not None
        and not has_permission(perms, Permission.ATTACH_FILES)
    ):
        raise ForbiddenError("Missing ATTACH_FILES permission")
    for att in body.attachments or []:
        safe_url = sanitize_url(att.url)
        if not safe_url:
            raise BadRequestError("Attachment URL must use http, https, or a relative path")
        item = att.model_dump(by_alias=True)
        item["url"] = safe_url
        attachments_payload.append(item)

    if not clean_content and not attachments_payload and body.poll is None:
        raise BadRequestError("Message cannot be empty")

    # Verify cross-channel references stay within this channel
    if body.reply_to_id:
        ref = await db.get(Message, body.reply_to_id)
        if ref is None or ref.channel_id != channel_id:
            raise BadRequestError("Referenced reply message does not belong to this channel")
    if body.thread_id:
        thr = await db.get(Thread, body.thread_id)
        if thr is None or thr.channel_id != channel_id:
            raise BadRequestError("Thread does not belong to this channel")

    mentions = extract_mentions(clean_content)
    if (
        "everyone" in mentions
        and channel is not None
        and not has_permission(perms, Permission.MENTION_EVERYONE)
    ):
        mentions = [m for m in mentions if m != "everyone"]

    if bot_name is None:
        await enforce_channel_message_guards(
            db, redis, server, channel, member, perms, author_id, clean_content, mentions
        )

    first_url = extract_first_url(clean_content)
    link_preview: dict[str, str] | None = None
    if first_url:
        domain = extract_domain(first_url) or ""
        if domain:
            link_preview = {
                "url": first_url,
                "title": domain,
                "description": f"Shared link from {domain}",
                "domain": domain,
            }

    msg = Message(
        id=new_id("msg"),
        channel_id=channel_id,
        author_id=author_id,
        content=clean_content,
        reply_to_id=body.reply_to_id,
        thread_id=body.thread_id,
        watch_timestamp_sec=body.watch_timestamp_sec,
        forwarded_from=body.forwarded_from.model_dump(by_alias=True)
        if body.forwarded_from
        else None,
        attachments=attachments_payload,
        link_preview=link_preview,
        pinned=False,
        mentions=mentions,
        bot_name=sanitize_text(bot_name, max_len=80) if bot_name else None,
        bot_avatar_url=sanitize_url(bot_avatar_url),
        client_nonce=body.client_nonce,
    )
    db.add(msg)
    await db.flush()

    if body.poll is not None:
        closes_at: datetime | None = None
        if body.poll.closes_at:
            try:
                closes_at = datetime.fromisoformat(body.poll.closes_at.replace("Z", "+00:00"))
            except ValueError:
                closes_at = None
        poll = Poll(
            id=new_id("pol"),
            message_id=msg.id,
            question=sanitize_text(body.poll.question, max_len=300),
            allow_multiple=bool(body.poll.allow_multiple),
            anonymous=bool(body.poll.anonymous),
            closes_at=closes_at,
            closed=False,
        )
        db.add(poll)
        await db.flush()
        for idx, opt in enumerate(body.poll.options):
            db.add(
                PollOption(
                    id=new_id("opt"),
                    poll_id=poll.id,
                    label=sanitize_text(opt.label, max_len=160),
                    position=idx,
                )
            )

    if body.thread_id:
        thread = await db.get(Thread, body.thread_id)
        if thread and thread.channel_id == channel_id:
            thread.message_count += 1
            thread.last_activity_at = utcnow()
            thread.last_reply_preview = clean_content[:120]

    if dm is not None:
        dm.last_message_at = utcnow()

    await db.flush()
    return msg


async def resolve_mentions_to_ids(db: AsyncSession, channel_id: str, content: str) -> list[str]:
    names = extract_mentions(content)
    if not names:
        return []
    return names

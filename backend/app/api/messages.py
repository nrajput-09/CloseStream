from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Query, Response, status
from sqlalchemy import select

from app.core.errors import BadRequestError, ForbiddenError, NotFoundError
from app.core.ids import new_id
from app.core.pagination import build_message_page, clamp_limit
from app.core.permissions import Permission, has_permission
from app.core.sanitize import sanitize_text
from app.db.base import utcnow
from app.db.models import (
    Bookmark,
    Message,
    MessageReminder,
    Poll,
    PollOption,
    PollVote,
    Reaction,
    ScheduledMessage,
    ServerMember,
    Thread,
)
from app.deps import AuthDep, DbDep, RedisDep
from app.realtime.bus import bus
from app.schemas.messaging import (
    CreateMessageRequest,
    CreateReminderRequest,
    CreateScheduledMessageRequest,
    CreateThreadRequest,
    MessageOut,
    MessageReminderOut,
    PaginatedMessagesOut,
    PollVoteRequest,
    ScheduledMessageOut,
    ThreadOut,
    ToggleBookmarkResponse,
    UpdateMessageRequest,
    UpdateThreadRequest,
)
from app.services.message_service import create_message_record
from app.services.permissions import resolve_channel_or_dm_access
from app.services.serializers import (
    serialize_message,
    serialize_messages_bulk,
    serialize_reminder,
    serialize_scheduled,
    serialize_thread,
)

router = APIRouter(tags=["messages"])


def _parse_iso(value: str) -> datetime:
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise BadRequestError("Invalid ISO-8601 timestamp") from None


@router.get("/channels/{channel_id}/messages", response_model=PaginatedMessagesOut)
async def get_messages(
    channel_id: str,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
    before: str | None = None,
    limit: int = Query(default=50, ge=1, le=100),
) -> PaginatedMessagesOut:
    await resolve_channel_or_dm_access(db, redis, channel_id, auth.user.id, Permission.VIEW_CHANNEL)
    eff_limit = clamp_limit(limit)
    stmt = (
        select(Message)
        .where(Message.channel_id == channel_id, Message.thread_id.is_(None))
        .order_by(Message.id.desc())
        .limit(eff_limit + 1)
    )
    if before:
        stmt = stmt.where(Message.id < before)
    rows_desc = list(await db.scalars(stmt))
    page = build_message_page(rows_desc, eff_limit)
    serialized = await serialize_messages_bulk(db, page.items)
    return PaginatedMessagesOut(
        messages=serialized, next_cursor=page.next_cursor, has_more=page.has_more
    )


@router.post(
    "/channels/{channel_id}/messages",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
)
async def send_message(
    channel_id: str,
    body: CreateMessageRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> MessageOut:
    scope, server, channel, dm, perms = await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.SEND_MESSAGES
    )
    member = await db.get(ServerMember, (server.id, auth.user.id)) if server is not None else None
    msg = await create_message_record(
        db=db,
        redis=redis,
        channel_id=channel_id,
        author_id=auth.user.id,
        body=body,
        server=server,
        channel=channel,
        dm=dm,
        member=member,
        perms=perms,
    )
    await db.commit()
    out = await serialize_message(db, msg)
    payload = {"channelId": channel_id, "message": out.model_dump(by_alias=True)}
    if body.thread_id:
        await bus.publish_channel(
            channel_id,
            "thread.message",
            {
                "channelId": channel_id,
                "threadId": body.thread_id,
                "message": out.model_dump(by_alias=True),
            },
        )
    else:
        await bus.publish_channel(channel_id, "message.create", payload)
    if scope == "dm":
        await bus.publish_dm(channel_id, "dm.sync", {"conversationId": channel_id})
    return out


@router.patch("/messages/{message_id}", response_model=MessageOut)
async def update_message(
    message_id: str,
    body: UpdateMessageRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> MessageOut:
    msg = await db.get(Message, message_id)
    if not msg:
        raise NotFoundError("Message not found")
    scope, _, _, _, perms = await resolve_channel_or_dm_access(
        db, redis, msg.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    is_author = msg.author_id == auth.user.id
    can_manage = scope == "channel" and has_permission(perms, Permission.MANAGE_MESSAGES)

    if body.content is not None:
        if not is_author:
            raise ForbiddenError("Only the author can edit message content")
        clean = sanitize_text(body.content, max_len=4000)
        if not clean:
            raise BadRequestError("Message content cannot be empty")
        msg.content = clean
        msg.edited_at = utcnow()
    if body.pinned is not None:
        if not (is_author or can_manage or scope == "dm"):
            raise ForbiddenError("Missing permission to pin messages")
        msg.pinned = body.pinned

    await db.commit()
    out = await serialize_message(db, msg)
    await bus.publish_channel(
        msg.channel_id,
        "message.update",
        {"channelId": msg.channel_id, "message": out.model_dump(by_alias=True)},
    )
    return out


@router.delete("/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_message(message_id: str, auth: AuthDep, db: DbDep, redis: RedisDep) -> Response:
    msg = await db.get(Message, message_id)
    if not msg:
        raise NotFoundError("Message not found")
    scope, _, _, _, perms = await resolve_channel_or_dm_access(
        db, redis, msg.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    is_author = msg.author_id == auth.user.id
    can_manage = scope == "channel" and has_permission(perms, Permission.MANAGE_MESSAGES)
    if not (is_author or can_manage):
        raise ForbiddenError("Missing permission to delete this message")
    channel_id = msg.channel_id
    await db.delete(msg)
    await db.commit()
    await bus.publish_channel(
        channel_id, "message.delete", {"channelId": channel_id, "messageId": message_id}
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/messages/{message_id}/reactions/{emoji}", response_model=MessageOut)
async def add_reaction(
    message_id: str, emoji: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> MessageOut:
    msg = await db.get(Message, message_id)
    if not msg:
        raise NotFoundError("Message not found")
    await resolve_channel_or_dm_access(
        db, redis, msg.channel_id, auth.user.id, Permission.ADD_REACTIONS
    )
    clean_emoji = sanitize_text(emoji, max_len=64)
    existing = await db.scalar(
        select(Reaction).where(
            Reaction.message_id == message_id,
            Reaction.user_id == auth.user.id,
            Reaction.emoji == clean_emoji,
        )
    )
    if existing is None:
        from sqlalchemy.exc import IntegrityError

        db.add(
            Reaction(
                id=new_id("rx"), message_id=message_id, user_id=auth.user.id, emoji=clean_emoji
            )
        )
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
        else:
            await bus.publish_channel(
                msg.channel_id,
                "reaction.add",
                {
                    "channelId": msg.channel_id,
                    "messageId": message_id,
                    "emoji": clean_emoji,
                    "userId": auth.user.id,
                },
            )
    return await serialize_message(db, msg)


@router.delete("/messages/{message_id}/reactions/{emoji}", response_model=MessageOut)
async def remove_reaction(
    message_id: str, emoji: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> MessageOut:
    msg = await db.get(Message, message_id)
    if not msg:
        raise NotFoundError("Message not found")
    await resolve_channel_or_dm_access(
        db, redis, msg.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    clean_emoji = sanitize_text(emoji, max_len=64)
    existing = await db.scalar(
        select(Reaction).where(
            Reaction.message_id == message_id,
            Reaction.user_id == auth.user.id,
            Reaction.emoji == clean_emoji,
        )
    )
    if existing is not None:
        await db.delete(existing)
        await db.commit()
        await bus.publish_channel(
            msg.channel_id,
            "reaction.remove",
            {
                "channelId": msg.channel_id,
                "messageId": message_id,
                "emoji": clean_emoji,
                "userId": auth.user.id,
            },
        )
    return await serialize_message(db, msg)


@router.post("/messages/{message_id}/poll/vote", response_model=MessageOut)
async def vote_poll(
    message_id: str, body: PollVoteRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> MessageOut:
    msg = await db.get(Message, message_id)
    if not msg:
        raise NotFoundError("Message not found")
    await resolve_channel_or_dm_access(
        db, redis, msg.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    poll = await db.scalar(select(Poll).where(Poll.message_id == message_id).with_for_update())
    if not poll:
        raise NotFoundError("Poll not found on message")
    if poll.closed or (poll.closes_at and poll.closes_at < utcnow()):
        raise BadRequestError("Poll is closed")

    opt = await db.get(PollOption, body.option_id)
    if not opt or opt.poll_id != poll.id:
        raise BadRequestError("Invalid poll option")

    existing = await db.scalar(
        select(PollVote).where(
            PollVote.poll_id == poll.id,
            PollVote.option_id == opt.id,
            PollVote.user_id == auth.user.id,
        )
    )
    if existing:
        await db.delete(existing)
    else:
        if not poll.allow_multiple:
            prev_votes = list(
                await db.scalars(
                    select(PollVote).where(
                        PollVote.poll_id == poll.id, PollVote.user_id == auth.user.id
                    )
                )
            )
            for pv in prev_votes:
                await db.delete(pv)
        db.add(PollVote(id=new_id("pv"), poll_id=poll.id, option_id=opt.id, user_id=auth.user.id))

    await db.commit()
    out = await serialize_message(db, msg)
    await bus.publish_channel(
        msg.channel_id,
        "poll.vote",
        {"channelId": msg.channel_id, "message": out.model_dump(by_alias=True)},
    )
    return out


@router.post("/messages/{message_id}/poll/close", response_model=MessageOut)
async def close_poll(message_id: str, auth: AuthDep, db: DbDep, redis: RedisDep) -> MessageOut:
    msg = await db.get(Message, message_id)
    if not msg:
        raise NotFoundError("Message not found")
    scope, _, _, _, perms = await resolve_channel_or_dm_access(
        db, redis, msg.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    if msg.author_id != auth.user.id and not (
        scope == "channel" and has_permission(perms, Permission.MANAGE_MESSAGES)
    ):
        raise ForbiddenError("Only the poll creator or a moderator can close this poll")
    poll = await db.scalar(select(Poll).where(Poll.message_id == message_id))
    if not poll:
        raise NotFoundError("Poll not found")
    poll.closed = True
    await db.commit()
    out = await serialize_message(db, msg)
    await bus.publish_channel(
        msg.channel_id,
        "poll.close",
        {"channelId": msg.channel_id, "message": out.model_dump(by_alias=True)},
    )
    return out


@router.get("/channels/{channel_id}/threads", response_model=list[ThreadOut])
async def list_threads(
    channel_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> list[ThreadOut]:
    await resolve_channel_or_dm_access(db, redis, channel_id, auth.user.id, Permission.VIEW_CHANNEL)
    rows = list(
        await db.scalars(
            select(Thread)
            .where(Thread.channel_id == channel_id)
            .order_by(Thread.last_activity_at.desc())
        )
    )
    return [serialize_thread(t) for t in rows]


@router.post(
    "/channels/{channel_id}/threads", response_model=ThreadOut, status_code=status.HTTP_201_CREATED
)
async def create_thread(
    channel_id: str,
    body: CreateThreadRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> ThreadOut:
    scope, server, channel, _, _ = await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.SEND_MESSAGES
    )
    if scope != "channel" or server is None or channel is None:
        raise BadRequestError("Threads are only supported in server channels")
    parent_msg = await db.get(Message, body.parent_message_id)
    if not parent_msg or parent_msg.channel_id != channel.id:
        raise NotFoundError("Parent message not found in this channel")
    thread = Thread(
        id=new_id("thr"),
        server_id=server.id,
        channel_id=channel.id,
        parent_message_id=parent_msg.id,
        title=sanitize_text(body.title, max_len=140),
        created_by=auth.user.id,
        last_activity_at=utcnow(),
        archived=False,
        message_count=0,
    )
    db.add(thread)
    await db.commit()
    out = serialize_thread(thread)
    await bus.publish_channel(
        channel.id,
        "thread.create",
        {"channelId": channel.id, "thread": out.model_dump(by_alias=True)},
    )
    return out


@router.get("/threads/{thread_id}/messages", response_model=list[MessageOut])
async def get_thread_messages(
    thread_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> list[MessageOut]:
    thread = await db.get(Thread, thread_id)
    if not thread:
        raise NotFoundError("Thread not found")
    await resolve_channel_or_dm_access(
        db, redis, thread.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    rows = list(
        await db.scalars(
            select(Message).where(Message.thread_id == thread_id).order_by(Message.id.asc())
        )
    )
    return await serialize_messages_bulk(db, rows)


@router.patch("/threads/{thread_id}", response_model=ThreadOut)
async def update_thread(
    thread_id: str,
    body: UpdateThreadRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> ThreadOut:
    thread = await db.get(Thread, thread_id)
    if not thread:
        raise NotFoundError("Thread not found")
    _, _, _, _, perms = await resolve_channel_or_dm_access(
        db, redis, thread.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    if thread.created_by != auth.user.id and not has_permission(perms, Permission.MANAGE_MESSAGES):
        raise ForbiddenError("Only the thread starter or moderator can archive this thread")
    thread.archived = body.archived
    await db.commit()
    return serialize_thread(thread)


@router.get("/bookmarks", response_model=list[MessageOut])
async def list_bookmarks(auth: AuthDep, db: DbDep) -> list[MessageOut]:
    msg_ids = list(
        await db.scalars(select(Bookmark.message_id).where(Bookmark.user_id == auth.user.id))
    )
    if not msg_ids:
        return []
    msgs = list(await db.scalars(select(Message).where(Message.id.in_(msg_ids))))
    return await serialize_messages_bulk(db, msgs)


@router.post("/bookmarks/{message_id}", response_model=ToggleBookmarkResponse)
async def toggle_bookmark(
    message_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ToggleBookmarkResponse:
    msg = await db.get(Message, message_id)
    if not msg:
        raise NotFoundError("Message not found")
    await resolve_channel_or_dm_access(
        db, redis, msg.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    existing = await db.get(Bookmark, (auth.user.id, message_id))
    if existing:
        await db.delete(existing)
        bookmarked = False
    else:
        db.add(Bookmark(user_id=auth.user.id, message_id=message_id))
        bookmarked = True
    await db.commit()
    ids = list(
        await db.scalars(select(Bookmark.message_id).where(Bookmark.user_id == auth.user.id))
    )
    return ToggleBookmarkResponse(bookmarked=bookmarked, ids=ids)


@router.get("/scheduled-messages", response_model=list[ScheduledMessageOut])
async def list_scheduled(
    auth: AuthDep, db: DbDep, channel_id: str | None = Query(default=None, alias="channelId")
) -> list[ScheduledMessageOut]:
    stmt = select(ScheduledMessage).where(
        ScheduledMessage.author_id == auth.user.id, ScheduledMessage.sent.is_(False)
    )
    if channel_id:
        stmt = stmt.where(ScheduledMessage.channel_id == channel_id)
    rows = list(await db.scalars(stmt.order_by(ScheduledMessage.send_at.asc())))
    return [serialize_scheduled(r) for r in rows]


@router.post(
    "/scheduled-messages", response_model=ScheduledMessageOut, status_code=status.HTTP_201_CREATED
)
async def create_scheduled(
    body: CreateScheduledMessageRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ScheduledMessageOut:
    await resolve_channel_or_dm_access(
        db, redis, body.channel_id, auth.user.id, Permission.SEND_MESSAGES
    )
    row = ScheduledMessage(
        id=new_id("sch"),
        channel_id=body.channel_id,
        author_id=auth.user.id,
        content=sanitize_text(body.content, max_len=4000),
        send_at=_parse_iso(body.send_at),
        sent=False,
    )
    db.add(row)
    await db.commit()
    return serialize_scheduled(row)


@router.delete("/scheduled-messages/{scheduled_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_scheduled(scheduled_id: str, auth: AuthDep, db: DbDep) -> Response:
    row = await db.get(ScheduledMessage, scheduled_id)
    if not row or row.author_id != auth.user.id:
        raise NotFoundError("Scheduled message not found")
    await db.delete(row)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/reminders", response_model=list[MessageReminderOut])
async def list_reminders(auth: AuthDep, db: DbDep) -> list[MessageReminderOut]:
    rows = list(
        await db.scalars(
            select(MessageReminder)
            .where(MessageReminder.user_id == auth.user.id)
            .order_by(MessageReminder.remind_at.asc())
        )
    )
    return [serialize_reminder(r) for r in rows]


@router.post("/reminders", response_model=MessageReminderOut, status_code=status.HTTP_201_CREATED)
async def create_reminder(
    body: CreateReminderRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> MessageReminderOut:
    await resolve_channel_or_dm_access(
        db, redis, body.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    msg = await db.get(Message, body.message_id)
    if not msg or msg.channel_id != body.channel_id:
        raise NotFoundError("Message not found in this channel")
    row = MessageReminder(
        id=new_id("rem"),
        user_id=auth.user.id,
        channel_id=body.channel_id,
        message_id=msg.id,
        preview=sanitize_text(body.preview, max_len=240),
        remind_at=_parse_iso(body.remind_at),
        fired=False,
    )
    db.add(row)
    await db.commit()
    return serialize_reminder(row)

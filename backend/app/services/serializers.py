from __future__ import annotations

from collections import defaultdict
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import (
    Channel,
    ChannelNote,
    ChannelPermissionOverride,
    ChannelTodo,
    ChannelWebhook,
    CustomEmoji,
    DMConversation,
    DMParticipant,
    EventRsvp,
    Invite,
    MemberRole,
    Message,
    MessageReminder,
    ModerationReport,
    Poll,
    PollOption,
    PollVote,
    Reaction,
    Role,
    SavedRecording,
    ScheduledMessage,
    Server,
    ServerBan,
    ServerEvent,
    ServerMember,
    ServerXp,
    SharedFile,
    SoundboardClip,
    Thread,
    User,
    UserBadge,
    UserProfile,
)
from app.schemas.auth import BadgeId, NameColor, PresenceStatus, UserOut
from app.schemas.messaging import (
    AttachmentSchema,
    ForwardedFromSchema,
    LinkPreviewSchema,
    MessageOut,
    MessageReactionSchema,
    MessageReminderOut,
    PollDataSchema,
    PollOptionSchema,
    ScheduledMessageOut,
    ThreadOut,
)
from app.schemas.moderation import (
    ChannelNoteOut,
    ChannelTodoOut,
    ChannelWebhookOut,
    ModerationReportOut,
    ReportStatus,
)
from app.schemas.servers import (
    ChannelOut,
    ChannelPermissionOverrideSchema,
    ChannelType,
    CustomEmojiOut,
    InviteExpiry,
    InviteOut,
    RoleOut,
    ServerBanOut,
    ServerMemberOut,
    ServerOut,
    ServerWelcomeConfigSchema,
)
from app.schemas.social import (
    DMConversationOut,
    EventSourceType,
    RSVPStatus,
    SavedRecordingOut,
    ServerEventOut,
    SharedFileItemOut,
    SharedFileKind,
    SoundboardClipOut,
    SoundboardCueId,
)


def _iso(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt is not None else None


async def serialize_user(db: AsyncSession, user: User) -> UserOut:
    profile = await db.get(UserProfile, user.id)
    badges = list(
        await db.scalars(select(UserBadge.badge_id).where(UserBadge.user_id == user.id))
    )
    xp_rows = list(await db.scalars(select(ServerXp).where(ServerXp.user_id == user.id)))
    return UserOut(
        id=user.id,
        username=user.username,
        display_name=user.display_name,
        email=user.email,
        avatar_url=user.avatar_url,
        banner_url=profile.banner_url if profile else None,
        bio=profile.bio if profile else None,
        pronouns=profile.pronouns if profile else None,
        badges=badges,  # type: ignore[arg-type]
        rich_presence=user.rich_presence,
        xp_by_server={row.server_id: row.xp for row in xp_rows},
        presence=user.presence,  # type: ignore[arg-type]
        custom_status=user.custom_status,
        name_color=(profile.name_color if profile else "cream"),  # type: ignore[arg-type]
        created_at=user.created_at.isoformat(),
    )


async def serialize_users_bulk(
    db: AsyncSession,
    users: list[User],
    viewer_user_id: str | None = None,
) -> list[UserOut]:
    if not users:
        return []
    user_ids = [u.id for u in users]
    profiles = {
        p.user_id: p
        for p in await db.scalars(select(UserProfile).where(UserProfile.user_id.in_(user_ids)))
    }
    badge_map: dict[str, list[BadgeId]] = defaultdict(list)
    for b in await db.scalars(select(UserBadge).where(UserBadge.user_id.in_(user_ids))):
        badge_map[b.user_id].append(b.badge_id)  # type: ignore[arg-type]
    xp_map: dict[str, dict[str, int]] = defaultdict(dict)
    for row in await db.scalars(select(ServerXp).where(ServerXp.user_id.in_(user_ids))):
        xp_map[row.user_id][row.server_id] = row.xp

    out: list[UserOut] = []
    for user in users:
        prof = profiles.get(user.id)
        presence: PresenceStatus = user.presence  # type: ignore[assignment]
        color: NameColor = prof.name_color if prof else "cream"  # type: ignore[assignment]
        email_val = user.email if (viewer_user_id is None or user.id == viewer_user_id) else ""
        out.append(
            UserOut(
                id=user.id,
                username=user.username,
                display_name=user.display_name,
                email=email_val,
                avatar_url=user.avatar_url,
                banner_url=prof.banner_url if prof else None,
                bio=prof.bio if prof else None,
                pronouns=prof.pronouns if prof else None,
                badges=badge_map.get(user.id, []),
                rich_presence=user.rich_presence,
                xp_by_server=xp_map.get(user.id, {}),
                presence=presence,
                custom_status=user.custom_status,
                name_color=color,
                created_at=user.created_at.isoformat(),
            )
        )
    return out


def serialize_role(role: Role) -> RoleOut:
    return RoleOut(
        id=role.id,
        server_id=role.server_id,
        name=role.name,
        color=role.color,
        permissions=role.permissions,
        position=role.position,
        is_default=role.is_default or None,
        is_owner=role.is_owner or None,
    )


def serialize_channel(
    channel: Channel, overrides: list[ChannelPermissionOverride]
) -> ChannelOut:
    ctype: ChannelType = channel.type  # type: ignore[assignment]
    return ChannelOut(
        id=channel.id,
        server_id=channel.server_id,
        name=channel.name,
        type=ctype,
        category_id=channel.category_id,
        category_name=channel.category_name,
        topic=channel.topic,
        position=channel.position,
        unread_count=0,
        mention_count=0,
        slow_mode_sec=channel.slow_mode_sec,
        locked=channel.locked,
        overrides=[
            ChannelPermissionOverrideSchema(role_id=o.role_id, allow=o.allow, deny=o.deny)
            for o in overrides
        ],
    )


def serialize_invite(inv: Invite) -> InviteOut:
    label: InviteExpiry = inv.expires_label  # type: ignore[assignment]
    return InviteOut(
        code=inv.code,
        server_id=inv.server_id,
        created_by=inv.created_by or "",
        created_at=inv.created_at.isoformat(),
        expires_at=_iso(inv.expires_at),
        expires_label=label,
        max_uses=inv.max_uses,
        uses=inv.uses,
    )


def serialize_emoji(emoji: CustomEmoji) -> CustomEmojiOut:
    return CustomEmojiOut(
        id=emoji.id,
        server_id=emoji.server_id,
        name=emoji.name,
        image_url=emoji.image_url,
        uploaded_by=emoji.uploaded_by or "",
    )


async def serialize_server(db: AsyncSession, server: Server) -> ServerOut:
    roles = list(
        await db.scalars(
            select(Role).where(Role.server_id == server.id).order_by(Role.position.desc())
        )
    )
    channels = list(
        await db.scalars(
            select(Channel).where(Channel.server_id == server.id).order_by(Channel.position.asc())
        )
    )
    channel_ids = [c.id for c in channels]
    override_map: dict[str, list[ChannelPermissionOverride]] = defaultdict(list)
    if channel_ids:
        for ov in await db.scalars(
            select(ChannelPermissionOverride).where(
                ChannelPermissionOverride.channel_id.in_(channel_ids)
            )
        ):
            override_map[ov.channel_id].append(ov)

    members = list(
        await db.scalars(select(ServerMember).where(ServerMember.server_id == server.id))
    )
    member_roles_map: dict[str, list[str]] = defaultdict(list)
    for mr in await db.scalars(select(MemberRole).where(MemberRole.server_id == server.id)):
        member_roles_map[mr.user_id].append(mr.role_id)

    bans = list(await db.scalars(select(ServerBan).where(ServerBan.server_id == server.id)))
    invites = list(
        await db.scalars(
            select(Invite).where(Invite.server_id == server.id, Invite.revoked.is_(False))
        )
    )
    emojis = list(await db.scalars(select(CustomEmoji).where(CustomEmoji.server_id == server.id)))

    welcome = (
        ServerWelcomeConfigSchema.model_validate(server.welcome_config)
        if server.welcome_config
        else None
    )

    return ServerOut(
        id=server.id,
        name=server.name,
        initials=server.initials,
        icon_url=server.icon_url,
        banner_url=server.banner_url,
        description=server.description,
        category=server.category,
        tags=list(server.tags or []),
        is_public=server.is_public,
        owner_id=server.owner_id,
        roles=[serialize_role(r) for r in roles],
        channels=[serialize_channel(c, override_map.get(c.id, [])) for c in channels],
        members=[
            ServerMemberOut(
                user_id=m.user_id,
                server_id=m.server_id,
                role_ids=member_roles_map.get(m.user_id, []),
                joined_at=m.joined_at.isoformat(),
                nickname=m.nickname,
                timeout_until=_iso(m.timeout_until),
            )
            for m in members
        ],
        bans=[
            ServerBanOut(
                user_id=b.user_id,
                reason=b.reason,
                banned_by=b.banned_by or "",
                banned_at=b.banned_at.isoformat(),
            )
            for b in bans
        ],
        invites=[serialize_invite(i) for i in invites],
        collapsed_categories=list(server.collapsed_categories or []),
        custom_emojis=[serialize_emoji(e) for e in emojis],
        xp_enabled=server.xp_enabled,
        boost_count=server.boost_count,
        boosters=list(server.boosters or []),
        welcome_config=welcome,
        accepted_rules_user_ids=list(server.accepted_rules_user_ids or []),
    )


async def serialize_messages_bulk(db: AsyncSession, messages: list[Message]) -> list[MessageOut]:
    if not messages:
        return []
    msg_ids = [m.id for m in messages]

    reactions_by_msg: dict[str, dict[str, list[str]]] = defaultdict(lambda: defaultdict(list))
    for rx in await db.scalars(select(Reaction).where(Reaction.message_id.in_(msg_ids))):
        reactions_by_msg[rx.message_id][rx.emoji].append(rx.user_id)

    polls = list(await db.scalars(select(Poll).where(Poll.message_id.in_(msg_ids))))
    poll_by_msg: dict[str, Poll] = {p.message_id: p for p in polls}
    poll_ids = [p.id for p in polls]
    options_by_poll: dict[str, list[PollOption]] = defaultdict(list)
    votes_by_option: dict[str, list[str]] = defaultdict(list)
    if poll_ids:
        for opt in await db.scalars(
            select(PollOption).where(PollOption.poll_id.in_(poll_ids)).order_by(PollOption.position)
        ):
            options_by_poll[opt.poll_id].append(opt)
        for v in await db.scalars(select(PollVote).where(PollVote.poll_id.in_(poll_ids))):
            votes_by_option[v.option_id].append(v.user_id)

    out: list[MessageOut] = []
    for m in messages:
        poll_out: PollDataSchema | None = None
        if m.id in poll_by_msg:
            p = poll_by_msg[m.id]
            poll_out = PollDataSchema(
                id=p.id,
                question=p.question,
                allow_multiple=p.allow_multiple,
                anonymous=p.anonymous,
                closes_at=_iso(p.closes_at),
                closed=p.closed,
                options=[
                    PollOptionSchema(
                        id=o.id,
                        label=o.label,
                        voter_ids=[] if p.anonymous else votes_by_option.get(o.id, []),
                    )
                    for o in options_by_poll.get(p.id, [])
                ],
            )
        forwarded = (
            ForwardedFromSchema.model_validate(m.forwarded_from) if m.forwarded_from else None
        )
        preview = LinkPreviewSchema.model_validate(m.link_preview) if m.link_preview else None
        attachments = [AttachmentSchema.model_validate(a) for a in (m.attachments or [])]
        rx_list = [
            MessageReactionSchema(emoji=emoji, user_ids=uids)
            for emoji, uids in reactions_by_msg.get(m.id, {}).items()
        ]
        out.append(
            MessageOut(
                id=m.id,
                channel_id=m.channel_id,
                author_id=m.author_id,
                content=m.content,
                created_at=m.created_at.isoformat(),
                edited_at=_iso(m.edited_at),
                reply_to_id=m.reply_to_id,
                thread_id=m.thread_id,
                watch_timestamp_sec=m.watch_timestamp_sec,
                forwarded_from=forwarded,
                attachments=attachments,
                poll=poll_out,
                link_preview=preview,
                reactions=rx_list,
                pinned=m.pinned,
                mentions=list(m.mentions or []),
                bot_name=m.bot_name,
                bot_avatar_url=m.bot_avatar_url,
                client_nonce=m.client_nonce,
            )
        )
    return out


async def serialize_message(db: AsyncSession, message: Message) -> MessageOut:
    return (await serialize_messages_bulk(db, [message]))[0]


def serialize_thread(thread: Thread) -> ThreadOut:
    return ThreadOut(
        id=thread.id,
        server_id=thread.server_id,
        channel_id=thread.channel_id,
        parent_message_id=thread.parent_message_id,
        title=thread.title,
        created_by=thread.created_by or "",
        created_at=thread.created_at.isoformat(),
        last_activity_at=thread.last_activity_at.isoformat(),
        archived=thread.archived,
        message_count=thread.message_count,
        last_reply_preview=thread.last_reply_preview,
    )


def serialize_scheduled(row: ScheduledMessage) -> ScheduledMessageOut:
    return ScheduledMessageOut(
        id=row.id,
        channel_id=row.channel_id,
        author_id=row.author_id,
        content=row.content,
        send_at=row.send_at.isoformat(),
        created_at=row.created_at.isoformat(),
    )


def serialize_reminder(row: MessageReminder) -> MessageReminderOut:
    return MessageReminderOut(
        id=row.id,
        user_id=row.user_id,
        channel_id=row.channel_id,
        message_id=row.message_id,
        preview=row.preview,
        remind_at=row.remind_at.isoformat(),
        fired=row.fired,
    )


async def serialize_dm(db: AsyncSession, dm: DMConversation) -> DMConversationOut:
    parts = list(
        await db.scalars(select(DMParticipant).where(DMParticipant.conversation_id == dm.id))
    )
    read_by = {p.user_id: p.last_read_message_id for p in parts if p.last_read_message_id}
    return DMConversationOut(
        id=dm.id,
        participant_ids=[p.user_id for p in parts],
        last_message_at=dm.last_message_at.isoformat(),
        unread_count=0,
        is_group=dm.is_group or None,
        name=dm.name,
        icon_url=dm.icon_url,
        owner_id=dm.owner_id,
        read_by=read_by,
    )


async def serialize_events_bulk(db: AsyncSession, events: list[ServerEvent]) -> list[ServerEventOut]:
    if not events:
        return []
    event_ids = [e.id for e in events]
    rsvp_map: dict[str, dict[str, RSVPStatus]] = defaultdict(dict)
    for r in await db.scalars(select(EventRsvp).where(EventRsvp.event_id.in_(event_ids))):
        rsvp_map[r.event_id][r.user_id] = r.status  # type: ignore[assignment]
    return [
        ServerEventOut(
            id=e.id,
            server_id=e.server_id,
            title=e.title,
            description=e.description,
            video_url=e.video_url,
            source_type=e.source_type,  # type: ignore[arg-type]
            start_at=e.start_at.isoformat(),
            created_by=e.created_by or "",
            rsvps=rsvp_map.get(e.id, {}),
        )
        for e in events
    ]


def serialize_soundboard(clip: SoundboardClip) -> SoundboardClipOut:
    cue: SoundboardCueId | None = clip.cue_id  # type: ignore[assignment]
    return SoundboardClipOut(
        id=clip.id,
        server_id=clip.server_id,
        name=clip.name,
        emoji=clip.emoji,
        cue_id=cue,
        audio_data_url=clip.audio_data_url,
        uploaded_by=clip.uploaded_by or "",
    )


def serialize_shared_file(item: SharedFile) -> SharedFileItemOut:
    kind: SharedFileKind = item.kind  # type: ignore[assignment]
    return SharedFileItemOut(
        id=item.id,
        channel_id=item.channel_id,
        server_id=item.server_id,
        uploader_id=item.uploader_id or "",
        name=item.name,
        mime_type=item.mime_type,
        size_bytes=item.size_bytes,
        kind=kind,
        created_at=item.created_at.isoformat(),
        fallback_url=item.fallback_url,
    )


def serialize_recording(rec: SavedRecording) -> SavedRecordingOut:
    return SavedRecordingOut(
        id=rec.id,
        title=rec.title,
        channel_name=rec.channel_name,
        duration_sec=rec.duration_sec,
        size_bytes=rec.size_bytes,
        created_at=rec.created_at.isoformat(),
        vault_file_id=rec.vault_file_id,
    )


def serialize_report(report: ModerationReport) -> ModerationReportOut:
    status: ReportStatus = report.status  # type: ignore[assignment]
    return ModerationReportOut(
        id=report.id,
        server_id=report.server_id,
        channel_id=report.channel_id,
        message_id=report.message_id,
        message_preview=report.message_preview,
        target_user_id=report.target_user_id,
        reporter_id=report.reporter_id or "",
        reason=report.reason,
        status=status,
        created_at=report.created_at.isoformat(),
    )


def serialize_note(note: ChannelNote) -> ChannelNoteOut:
    return ChannelNoteOut(
        channel_id=note.channel_id,
        content=note.content,
        updated_by=note.updated_by or "",
        updated_at=note.updated_at.isoformat(),
    )


def serialize_todo(todo: ChannelTodo) -> ChannelTodoOut:
    return ChannelTodoOut(
        id=todo.id,
        channel_id=todo.channel_id,
        text=todo.text,
        done=todo.done,
        assignee_id=todo.assignee_id,
        created_by=todo.created_by or "",
        created_at=todo.created_at.isoformat(),
    )


def serialize_webhook(wh: ChannelWebhook, public_api_base: str = "") -> ChannelWebhookOut:
    url = f"{public_api_base.rstrip('/')}/webhooks/{wh.id}/{wh.token_preview}/trigger"
    return ChannelWebhookOut(
        id=wh.id,
        server_id=wh.server_id,
        channel_id=wh.channel_id,
        name=wh.name,
        token=wh.token_preview,
        url=url,
        created_by=wh.created_by or "",
        created_at=wh.created_at.isoformat(),
    )

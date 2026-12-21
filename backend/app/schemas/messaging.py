from __future__ import annotations

from pydantic import Field

from app.schemas.common import CamelModel


class VoiceMessageMetaSchema(CamelModel):
    duration_sec: float = Field(ge=0, le=3600)
    waveform: list[float] = Field(default_factory=list, max_length=200)


class AttachmentSchema(CamelModel):
    id: str
    name: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(min_length=1, max_length=128)
    size_bytes: int = Field(ge=0)
    url: str = Field(min_length=1, max_length=2048)
    vault_file_id: str | None = None
    voice_meta: VoiceMessageMetaSchema | None = None


class PollOptionSchema(CamelModel):
    id: str | None = None
    label: str = Field(min_length=1, max_length=160)
    voter_ids: list[str] = Field(default_factory=list)


class PollDataSchema(CamelModel):
    id: str | None = None
    question: str = Field(min_length=1, max_length=300)
    options: list[PollOptionSchema] = Field(min_length=2, max_length=12)
    allow_multiple: bool | None = False
    anonymous: bool | None = False
    closes_at: str | None = None
    closed: bool | None = False


class LinkPreviewSchema(CamelModel):
    url: str
    title: str
    description: str
    domain: str


class MessageReactionSchema(CamelModel):
    emoji: str
    user_ids: list[str]


class ForwardedFromSchema(CamelModel):
    author_name: str = Field(max_length=80)
    channel_name: str = Field(max_length=80)


class MessageOut(CamelModel):
    id: str
    channel_id: str
    author_id: str
    content: str
    created_at: str
    edited_at: str | None = None
    reply_to_id: str | None = None
    thread_id: str | None = None
    watch_timestamp_sec: float | None = None
    forwarded_from: ForwardedFromSchema | None = None
    attachments: list[AttachmentSchema] = Field(default_factory=list)
    poll: PollDataSchema | None = None
    link_preview: LinkPreviewSchema | None = None
    reactions: list[MessageReactionSchema] = Field(default_factory=list)
    pinned: bool = False
    mentions: list[str] = Field(default_factory=list)
    bot_name: str | None = None
    bot_avatar_url: str | None = None
    client_nonce: str | None = None


class PaginatedMessagesOut(CamelModel):
    messages: list[MessageOut]
    next_cursor: str | None = None
    has_more: bool


class CreateMessageRequest(CamelModel):
    content: str = Field(default="", max_length=4000)
    reply_to_id: str | None = None
    thread_id: str | None = None
    watch_timestamp_sec: float | None = Field(default=None, ge=0)
    forwarded_from: ForwardedFromSchema | None = None
    attachments: list[AttachmentSchema] | None = Field(default=None, max_length=10)
    poll: PollDataSchema | None = None
    client_nonce: str | None = Field(default=None, max_length=64)


class UpdateMessageRequest(CamelModel):
    content: str | None = Field(default=None, max_length=4000)
    pinned: bool | None = None


class PollVoteRequest(CamelModel):
    option_id: str = Field(min_length=1, max_length=48)


class ThreadOut(CamelModel):
    id: str
    server_id: str
    channel_id: str
    parent_message_id: str
    title: str
    created_by: str
    created_at: str
    last_activity_at: str
    archived: bool
    message_count: int
    last_reply_preview: str | None = None


class CreateThreadRequest(CamelModel):
    channel_id: str | None = None
    parent_message_id: str = Field(min_length=1, max_length=48)
    title: str = Field(min_length=1, max_length=140)


class UpdateThreadRequest(CamelModel):
    archived: bool


class ToggleBookmarkResponse(CamelModel):
    bookmarked: bool
    ids: list[str]


class ScheduledMessageOut(CamelModel):
    id: str
    channel_id: str
    author_id: str
    content: str
    send_at: str
    created_at: str


class CreateScheduledMessageRequest(CamelModel):
    channel_id: str = Field(min_length=1, max_length=48)
    content: str = Field(min_length=1, max_length=4000)
    send_at: str


class MessageReminderOut(CamelModel):
    id: str
    user_id: str
    channel_id: str
    message_id: str
    preview: str
    remind_at: str
    fired: bool | None = False


class CreateReminderRequest(CamelModel):
    channel_id: str = Field(min_length=1, max_length=48)
    message_id: str = Field(min_length=1, max_length=48)
    preview: str = Field(min_length=1, max_length=240)
    remind_at: str

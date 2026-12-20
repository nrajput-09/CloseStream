from __future__ import annotations

from typing import Literal

from pydantic import Field

from app.schemas.common import CamelModel

AutomodAction = Literal["delete", "warn", "timeout"]
ReportStatus = Literal["open", "resolved", "dismissed"]


class AuditLogEntryOut(CamelModel):
    id: str
    server_id: str
    actor_id: str
    target_id: str | None = None
    action: str
    details: str
    created_at: str


class AutomodConfigSchema(CamelModel):
    server_id: str
    enabled: bool = False
    blocked_words: list[str] = Field(default_factory=list, max_length=500)
    allowed_domains: list[str] = Field(default_factory=list, max_length=200)
    max_mentions: int = Field(default=5, ge=1, le=50)
    spam_window_sec: int = Field(default=5, ge=1, le=60)
    spam_max_msgs: int = Field(default=6, ge=2, le=50)
    action: AutomodAction = "delete"
    log_channel_id: str | None = None


class TimeoutMemberRequest(CamelModel):
    minutes: int = Field(ge=1, le=40320)
    reason: str = Field(default="", max_length=500)


class BanMemberRequest(CamelModel):
    reason: str = Field(default="", max_length=500)


class CreateReportRequest(CamelModel):
    server_id: str = Field(min_length=1, max_length=48)
    channel_id: str = Field(min_length=1, max_length=48)
    message_id: str = Field(min_length=1, max_length=48)
    reason: str = Field(min_length=1, max_length=500)


class ResolveReportRequest(CamelModel):
    status: Literal["resolved", "dismissed"]


class ModerationReportOut(CamelModel):
    id: str
    server_id: str
    channel_id: str
    message_id: str
    message_preview: str
    target_user_id: str
    reporter_id: str
    reason: str
    status: ReportStatus
    created_at: str


class DailyMessageCount(CamelModel):
    day: str
    count: int


class TopChannelCount(CamelModel):
    name: str
    count: int


class ServerAnalyticsSnapshotOut(CamelModel):
    server_id: str
    total_messages: int
    messages_per_day: list[DailyMessageCount]
    activity_by_hour: list[int]
    top_channels: list[TopChannelCount]
    member_count: int
    online_members: int
    estimated_voice_minutes: int
    watch_party_count: int
    total_events: int


class ChannelNoteOut(CamelModel):
    channel_id: str
    content: str
    updated_by: str
    updated_at: str


class SaveChannelNoteRequest(CamelModel):
    content: str = Field(default="", max_length=20000)


class ChannelTodoOut(CamelModel):
    id: str
    channel_id: str
    text: str
    done: bool
    assignee_id: str | None = None
    created_by: str
    created_at: str


class AddChannelTodoRequest(CamelModel):
    text: str = Field(min_length=1, max_length=240)


class ChannelWebhookOut(CamelModel):
    id: str
    server_id: str
    channel_id: str
    name: str
    token: str
    url: str
    created_by: str
    created_at: str


class CreateWebhookRequest(CamelModel):
    server_id: str = Field(min_length=1, max_length=48)
    channel_id: str = Field(min_length=1, max_length=48)
    name: str = Field(min_length=1, max_length=64)


class TriggerWebhookRequest(CamelModel):
    bot_name: str = Field(min_length=1, max_length=80)
    content: str = Field(min_length=1, max_length=4000)


class IceServerSchema(CamelModel):
    urls: list[str]
    username: str | None = None
    credential: str | None = None


class IceConfigResponse(CamelModel):
    ice_servers: list[IceServerSchema]
    livekit_enabled: bool
    livekit_url: str | None = None


class LiveKitTokenResponse(CamelModel):
    token: str
    url: str
    room: str

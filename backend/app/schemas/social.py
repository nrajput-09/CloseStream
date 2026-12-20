from __future__ import annotations

from typing import Literal

from pydantic import Field

from app.schemas.common import CamelModel

RSVPStatus = Literal["going", "maybe", "cant"]
EventSourceType = Literal["youtube", "direct", "featured"]
SharedFileKind = Literal["video", "audio", "image", "document"]
SoundboardCueId = Literal["popcorn", "applause", "rimshot", "airhorn", "suspense"]


class FriendRequestOut(CamelModel):
    id: str
    from_user_id: str
    to_user_id: str
    created_at: str


class FriendsSnapshotOut(CamelModel):
    friend_ids: list[str]
    requests: list[FriendRequestOut]
    blocked_ids: list[str]


class SendFriendRequestBody(CamelModel):
    username: str = Field(min_length=2, max_length=32)


class BlockUserBody(CamelModel):
    unblock: bool | None = None


class BlockUserResponse(CamelModel):
    blocked: bool


class DMConversationOut(CamelModel):
    id: str
    participant_ids: list[str]
    last_message_at: str
    unread_count: int = 0
    is_group: bool | None = None
    name: str | None = None
    icon_url: str | None = None
    owner_id: str | None = None
    read_by: dict[str, str] | None = None


class GetOrCreateDMRequest(CamelModel):
    recipient_id: str = Field(min_length=1, max_length=48)


class CreateGroupDMRequest(CamelModel):
    name: str = Field(min_length=1, max_length=80)
    participant_ids: list[str] = Field(min_length=1, max_length=9)
    icon_url: str | None = Field(default=None, max_length=2048)


class UpdateGroupDMRequest(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    add_user_id: str | None = None
    remove_user_id: str | None = None
    leave: bool | None = None


class MarkDMReadRequest(CamelModel):
    message_id: str = Field(min_length=1, max_length=48)


class ServerEventOut(CamelModel):
    id: str
    server_id: str
    title: str
    description: str
    video_url: str | None = None
    source_type: EventSourceType
    start_at: str
    created_by: str
    rsvps: dict[str, RSVPStatus] = Field(default_factory=dict)


class CreateEventRequest(CamelModel):
    server_id: str = Field(min_length=1, max_length=48)
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    video_url: str | None = Field(default=None, max_length=2048)
    source_type: EventSourceType = "featured"
    start_at: str


class RsvpEventRequest(CamelModel):
    status: RSVPStatus


class SoundboardClipOut(CamelModel):
    id: str
    server_id: str
    name: str
    emoji: str
    cue_id: SoundboardCueId | None = None
    audio_data_url: str | None = None
    uploaded_by: str


class CreateSoundboardClipRequest(CamelModel):
    name: str = Field(min_length=1, max_length=48)
    emoji: str = Field(min_length=1, max_length=16)
    audio_data_url: str | None = Field(default=None, max_length=2_000_000)


class SharedFileItemOut(CamelModel):
    id: str
    channel_id: str
    server_id: str | None = None
    uploader_id: str
    name: str
    mime_type: str
    size_bytes: int
    kind: SharedFileKind
    created_at: str
    fallback_url: str | None = None


class CreateSharedFileRequest(CamelModel):
    id: str = Field(min_length=1, max_length=48)
    channel_id: str = Field(min_length=1, max_length=48)
    server_id: str | None = None
    name: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(min_length=1, max_length=128)
    size_bytes: int = Field(ge=0)
    kind: SharedFileKind
    fallback_url: str | None = Field(default=None, max_length=2048)


class PresignUploadRequest(CamelModel):
    channel_id: str = Field(min_length=1, max_length=48)
    server_id: str | None = None
    filename: str = Field(min_length=1, max_length=255)
    mime_type: str = Field(min_length=1, max_length=128)
    size_bytes: int = Field(gt=0)
    kind: SharedFileKind


class PresignUploadResponse(CamelModel):
    file_id: str
    object_key: str
    upload_url: str
    public_url: str
    expires_in_sec: int


class CompleteUploadRequest(CamelModel):
    file_id: str = Field(min_length=1, max_length=48)


class SavedRecordingOut(CamelModel):
    id: str
    title: str
    channel_name: str
    duration_sec: int
    size_bytes: int
    created_at: str
    vault_file_id: str


class CreateRecordingRequest(CamelModel):
    title: str = Field(min_length=1, max_length=140)
    channel_name: str = Field(min_length=1, max_length=80)
    duration_sec: int = Field(ge=0, le=86400)
    size_bytes: int = Field(ge=0)
    vault_file_id: str = Field(min_length=1, max_length=48)

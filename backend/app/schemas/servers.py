from __future__ import annotations

from typing import Literal

from pydantic import Field

from app.schemas.common import CamelModel

ChannelType = Literal["text", "voice", "stage"]
InviteExpiry = Literal["1h", "24h", "7d", "never"]


class RoleOut(CamelModel):
    id: str
    server_id: str
    name: str
    color: str
    permissions: int
    position: int
    is_default: bool | None = None
    is_owner: bool | None = None


class ChannelPermissionOverrideSchema(CamelModel):
    role_id: str
    allow: int = Field(ge=0)
    deny: int = Field(ge=0)


class ChannelOut(CamelModel):
    id: str
    server_id: str
    name: str
    type: ChannelType
    category_id: str
    category_name: str
    topic: str
    position: int
    unread_count: int = 0
    mention_count: int = 0
    slow_mode_sec: int = 0
    locked: bool = False
    overrides: list[ChannelPermissionOverrideSchema] = Field(default_factory=list)


class ServerMemberOut(CamelModel):
    user_id: str
    server_id: str
    role_ids: list[str]
    joined_at: str
    nickname: str | None = None
    timeout_until: str | None = None


class ServerBanOut(CamelModel):
    user_id: str
    reason: str
    banned_by: str
    banned_at: str


class InviteOut(CamelModel):
    code: str
    server_id: str
    created_by: str
    created_at: str
    expires_at: str | None = None
    expires_label: InviteExpiry
    max_uses: int | None = None
    uses: int


class CustomEmojiOut(CamelModel):
    id: str
    server_id: str
    name: str
    image_url: str
    uploaded_by: str


class ServerWelcomeConfigSchema(CamelModel):
    enabled: bool = False
    rules_text: str = Field(default="", max_length=2000)
    pickable_role_ids: list[str] = Field(default_factory=list)
    welcome_channel_id: str | None = None


class ServerOut(CamelModel):
    id: str
    name: str
    initials: str
    icon_url: str | None = None
    banner_url: str | None = None
    description: str | None = None
    category: str | None = None
    tags: list[str] | None = None
    is_public: bool | None = None
    owner_id: str
    roles: list[RoleOut]
    channels: list[ChannelOut]
    members: list[ServerMemberOut]
    bans: list[ServerBanOut] | None = None
    invites: list[InviteOut]
    collapsed_categories: list[str]
    custom_emojis: list[CustomEmojiOut] | None = None
    xp_enabled: bool | None = None
    boost_count: int | None = None
    boosters: list[str] | None = None
    welcome_config: ServerWelcomeConfigSchema | None = None
    accepted_rules_user_ids: list[str] | None = None


class CreateServerRequest(CamelModel):
    name: str = Field(min_length=1, max_length=80)
    icon_url: str | None = Field(default=None, max_length=2048)
    description: str | None = Field(default=None, max_length=500)
    is_public: bool | None = False


class UpdateServerRequest(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    icon_url: str | None = Field(default=None, max_length=2048)
    banner_url: str | None = Field(default=None, max_length=2048)
    description: str | None = Field(default=None, max_length=500)
    is_public: bool | None = None
    xp_enabled: bool | None = None
    collapsed_categories: list[str] | None = None
    welcome_config: ServerWelcomeConfigSchema | None = None


class OnboardingRequest(CamelModel):
    role_ids: list[str] = Field(default_factory=list, max_length=20)


class CreateInviteRequest(CamelModel):
    expires_in: InviteExpiry = "7d"
    max_uses: int | None = Field(default=None, ge=1, le=10000)


class SetNicknameRequest(CamelModel):
    nickname: str = Field(default="", max_length=48)


class CreateEmojiRequest(CamelModel):
    name: str = Field(min_length=2, max_length=40, pattern=r"^[a-zA-Z0-9_-]+$")
    image_url: str = Field(min_length=1, max_length=2048)


class CreateChannelRequest(CamelModel):
    name: str = Field(min_length=1, max_length=64)
    type: ChannelType
    category_name: str | None = Field(default=None, max_length=64)
    topic: str | None = Field(default="", max_length=500)


class UpdateChannelRequest(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=64)
    topic: str | None = Field(default=None, max_length=500)
    position: int | None = Field(default=None, ge=0, le=1000)
    slow_mode_sec: int | None = Field(default=None, ge=0, le=21600)
    locked: bool | None = None


class ReorderChannelsRequest(CamelModel):
    ordered_ids: list[str] = Field(min_length=1, max_length=500)


class UpdateChannelOverridesRequest(CamelModel):
    overrides: list[ChannelPermissionOverrideSchema]


class CreateRoleRequest(CamelModel):
    name: str = Field(min_length=1, max_length=64)
    color: str = Field(min_length=3, max_length=24)
    permissions: int = Field(ge=0)


class UpdateRoleRequest(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=64)
    color: str | None = Field(default=None, min_length=3, max_length=24)
    permissions: int | None = Field(default=None, ge=0)


class AssignMemberRolesRequest(CamelModel):
    role_ids: list[str] = Field(max_length=50)

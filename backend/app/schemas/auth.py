from __future__ import annotations

from typing import Literal

from pydantic import EmailStr, Field

from app.schemas.common import CamelModel

PresenceStatus = Literal["online", "idle", "dnd", "offline"]
BadgeId = Literal[
    "first-watch-party",
    "night-owl",
    "century-chatter",
    "host-with-the-most",
    "reaction-king",
    "cinema-patron",
]
NameColor = Literal["amber", "coral", "magenta", "cream"]


class UserOut(CamelModel):
    id: str
    username: str
    display_name: str
    email: str
    avatar_url: str
    banner_url: str | None = None
    bio: str | None = None
    pronouns: str | None = None
    badges: list[BadgeId] = Field(default_factory=list)
    rich_presence: str | None = None
    xp_by_server: dict[str, int] = Field(default_factory=dict)
    presence: PresenceStatus
    custom_status: str
    name_color: NameColor
    created_at: str


class UpdateMeRequest(CamelModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=64)
    avatar_url: str | None = Field(default=None, max_length=2048)
    banner_url: str | None = Field(default=None, max_length=2048)
    bio: str | None = Field(default=None, max_length=400)
    pronouns: str | None = Field(default=None, max_length=48)
    presence: PresenceStatus | None = None
    custom_status: str | None = Field(default=None, max_length=160)
    rich_presence: str | None = Field(default=None, max_length=200)


class UnlockBadgeRequest(CamelModel):
    badge: BadgeId


class UnlockBadgeResponse(CamelModel):
    unlocked: bool
    badges: list[BadgeId]


class AwardXpRequest(CamelModel):
    amount: int = Field(ge=1, le=200)


class AwardXpResponse(CamelModel):
    awarded: bool
    xp: int
    leveled_up: bool
    new_level: int


class ChangePasswordRequest(CamelModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)


class DeleteAccountRequest(CamelModel):
    password: str = Field(min_length=1, max_length=128)


class RegisterRequest(CamelModel):
    username: str = Field(min_length=2, max_length=32, pattern=r"^[a-zA-Z0-9_.-]+$")
    display_name: str = Field(min_length=1, max_length=64)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    avatar_url: str | None = Field(default=None, max_length=2048)


class LoginRequest(CamelModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class AuthResponse(CamelModel):
    access_token: str
    user: UserOut
    requires_2fa: bool | None = Field(default=None, alias="requires2FA")
    pending_2fa_user_id: str | None = Field(default=None, alias="pending2FAUserId")
    pending_token: str | None = Field(default=None, alias="pendingToken")


class VerifyTwoFactorLoginRequest(CamelModel):
    user_id: str = Field(min_length=1, max_length=48)
    code: str = Field(min_length=6, max_length=32)
    pending_token: str = Field(min_length=10, max_length=1024)


class DisableTwoFactorRequest(CamelModel):
    password: str | None = Field(default=None, min_length=1, max_length=128)
    code: str | None = Field(default=None, min_length=6, max_length=32)


class TwoFactorStatusResponse(CamelModel):
    enabled: bool
    recovery_remaining: int


class TwoFactorSetupResponse(CamelModel):
    secret: str
    otpauth_uri: str
    recovery_codes: list[str]


class EnableTwoFactorRequest(CamelModel):
    code: str = Field(min_length=6, max_length=12)


class EnableTwoFactorResponse(CamelModel):
    enabled: bool
    recovery_codes: list[str]


class UserSessionOut(CamelModel):
    id: str
    user_id: str
    device: str
    browser: str
    location: str
    last_seen_at: str
    current: bool | None = None


class ForgotPasswordRequest(CamelModel):
    email: EmailStr


class ForgotPasswordResponse(CamelModel):
    detail: str
    preview_token: str | None = None


class ResetPasswordRequest(CamelModel):
    token: str = Field(min_length=10, max_length=256)
    new_password: str = Field(min_length=8, max_length=128)

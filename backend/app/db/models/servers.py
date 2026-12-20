from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, utcnow


class Server(Base, TimestampMixin):
    __tablename__ = "servers"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    initials: Mapped[str] = mapped_column(String(4), nullable=False)
    icon_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    banner_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    tags: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    is_public: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    owner_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    collapsed_categories: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    xp_enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    boost_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    boosters: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    welcome_config: Mapped[dict[str, object] | None] = mapped_column(JSONB, nullable=True)
    accepted_rules_user_ids: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)


class Role(Base, TimestampMixin):
    __tablename__ = "roles"
    __table_args__ = (Index("ix_roles_server_pos", "server_id", "position"),)

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    color: Mapped[str] = mapped_column(String(24), default="#B8A9C9", nullable=False)
    permissions: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    position: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_owner: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class ServerMember(Base):
    __tablename__ = "server_members"
    __table_args__ = (Index("ix_server_members_user", "user_id"),)

    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    nickname: Mapped[str | None] = mapped_column(String(48), nullable=True)
    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    timeout_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class MemberRole(Base):
    __tablename__ = "member_roles"

    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    role_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class Category(Base, TimestampMixin):
    __tablename__ = "categories"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class Channel(Base, TimestampMixin):
    __tablename__ = "channels"
    __table_args__ = (Index("ix_channels_server_pos", "server_id", "position"),)

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    category_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("categories.id", ondelete="CASCADE"), index=True, nullable=False
    )
    category_name: Mapped[str] = mapped_column(String(64), default="Channels", nullable=False)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    type: Mapped[str] = mapped_column(String(16), nullable=False)  # text | voice | stage
    topic: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    slow_mode_sec: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    locked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class ChannelPermissionOverride(Base):
    __tablename__ = "channel_permission_overrides"

    channel_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("channels.id", ondelete="CASCADE"), primary_key=True
    )
    role_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    allow: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    deny: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)


class Invite(Base, TimestampMixin):
    __tablename__ = "invites"

    code: Mapped[str] = mapped_column(String(24), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    created_by: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    expires_label: Mapped[str] = mapped_column(String(16), default="7d", nullable=False)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    max_uses: Mapped[int | None] = mapped_column(Integer, nullable=True)
    uses: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class ServerBan(Base):
    __tablename__ = "bans"

    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    reason: Mapped[str] = mapped_column(String(500), default="", nullable=False)
    banned_by: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    banned_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )


class ServerXp(Base):
    __tablename__ = "server_xp"
    __table_args__ = (UniqueConstraint("server_id", "user_id", name="uq_server_xp_pair"),)

    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    xp: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )

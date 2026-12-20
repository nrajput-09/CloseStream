from __future__ import annotations

from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, utcnow


class AuditLog(Base, TimestampMixin):
    __tablename__ = "audit_log"
    __table_args__ = (Index("ix_audit_log_server_created", "server_id", "created_at"),)

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), nullable=False
    )
    actor_id: Mapped[str | None] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    target_id: Mapped[str | None] = mapped_column(String(48), nullable=True)
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    details: Mapped[str] = mapped_column(String(500), default="", nullable=False)


class AutomodConfig(Base):
    __tablename__ = "automod_configs"

    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), primary_key=True
    )
    enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    blocked_words: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    allowed_domains: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    max_mentions: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    spam_window_sec: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    spam_max_msgs: Mapped[int] = mapped_column(Integer, default=6, nullable=False)
    action: Mapped[str] = mapped_column(String(16), default="delete", nullable=False)
    log_channel_id: Mapped[str | None] = mapped_column(String(48), nullable=True)


class ModerationReport(Base, TimestampMixin):
    __tablename__ = "reports"
    __table_args__ = (Index("ix_reports_server_status", "server_id", "status"),)

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), nullable=False
    )
    channel_id: Mapped[str] = mapped_column(String(48), nullable=False)
    message_id: Mapped[str] = mapped_column(String(48), nullable=False)
    message_preview: Mapped[str] = mapped_column(String(240), default="", nullable=False)
    target_user_id: Mapped[str] = mapped_column(String(48), nullable=False)
    reporter_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="open", nullable=False)


class ChannelNote(Base):
    __tablename__ = "channel_notes"

    channel_id: Mapped[str] = mapped_column(String(48), primary_key=True)
    content: Mapped[str] = mapped_column(Text, default="", nullable=False)
    updated_by: Mapped[str | None] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )


class ChannelTodo(Base, TimestampMixin):
    __tablename__ = "channel_todos"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    channel_id: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    text: Mapped[str] = mapped_column(String(240), nullable=False)
    done: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    assignee_id: Mapped[str | None] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_by: Mapped[str | None] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class ChannelWebhook(Base, TimestampMixin):
    __tablename__ = "webhooks"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    channel_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("channels.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    token_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    token_preview: Mapped[str] = mapped_column(String(16), nullable=False)
    created_by: Mapped[str | None] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

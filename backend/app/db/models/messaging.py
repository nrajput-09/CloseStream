from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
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


class Thread(Base, TimestampMixin):
    __tablename__ = "threads"
    __table_args__ = (Index("ix_threads_channel_activity", "channel_id", "last_activity_at"),)

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    channel_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("channels.id", ondelete="CASCADE"), index=True, nullable=False
    )
    parent_message_id: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    created_by: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    last_activity_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    archived: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    message_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_reply_preview: Mapped[str | None] = mapped_column(String(200), nullable=True)


class Message(Base, TimestampMixin):
    __tablename__ = "messages"
    __table_args__ = (
        Index("ix_messages_channel_id_desc", "channel_id", "id"),
        Index("ix_messages_thread_id", "thread_id", "id"),
    )

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    # channel_id may point to a server channel OR a DM conversation ID (checked at service layer)
    channel_id: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    author_id: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    content: Mapped[str] = mapped_column(Text, default="", nullable=False)
    edited_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    reply_to_id: Mapped[str | None] = mapped_column(String(48), nullable=True)
    thread_id: Mapped[str | None] = mapped_column(
        String(48), ForeignKey("threads.id", ondelete="SET NULL"), nullable=True
    )
    watch_timestamp_sec: Mapped[float | None] = mapped_column(Float, nullable=True)
    forwarded_from: Mapped[dict[str, str] | None] = mapped_column(JSONB, nullable=True)
    attachments: Mapped[list[dict[str, object]]] = mapped_column(
        JSONB, default=list, nullable=False
    )
    link_preview: Mapped[dict[str, str] | None] = mapped_column(JSONB, nullable=True)
    pinned: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    mentions: Mapped[list[str]] = mapped_column(JSONB, default=list, nullable=False)
    bot_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    bot_avatar_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    client_nonce: Mapped[str | None] = mapped_column(String(64), nullable=True)


class Reaction(Base):
    __tablename__ = "reactions"
    __table_args__ = (
        UniqueConstraint("message_id", "user_id", "emoji", name="uq_reaction_msg_user_emoji"),
    )

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    message_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("messages.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    emoji: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )


class Poll(Base):
    __tablename__ = "polls"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    message_id: Mapped[str] = mapped_column(
        String(48),
        ForeignKey("messages.id", ondelete="CASCADE"),
        unique=True,
        index=True,
        nullable=False,
    )
    question: Mapped[str] = mapped_column(String(300), nullable=False)
    allow_multiple: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    anonymous: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    closes_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    closed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class PollOption(Base):
    __tablename__ = "poll_options"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    poll_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("polls.id", ondelete="CASCADE"), index=True, nullable=False
    )
    label: Mapped[str] = mapped_column(String(160), nullable=False)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)


class PollVote(Base):
    __tablename__ = "poll_votes"
    __table_args__ = (
        UniqueConstraint("poll_id", "option_id", "user_id", name="uq_poll_vote_option_user"),
    )

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    poll_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("polls.id", ondelete="CASCADE"), index=True, nullable=False
    )
    option_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("poll_options.id", ondelete="CASCADE"), index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )


class Bookmark(Base, TimestampMixin):
    __tablename__ = "bookmarks"

    user_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    message_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("messages.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class ScheduledMessage(Base, TimestampMixin):
    __tablename__ = "scheduled_messages"
    __table_args__ = (Index("ix_scheduled_due", "sent", "send_at"),)

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    channel_id: Mapped[str] = mapped_column(String(48), index=True, nullable=False)
    author_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    content: Mapped[str] = mapped_column(Text, nullable=False)
    send_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    sent: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)


class MessageReminder(Base, TimestampMixin):
    __tablename__ = "reminders"
    __table_args__ = (Index("ix_reminders_due", "fired", "remind_at"),)

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    channel_id: Mapped[str] = mapped_column(String(48), nullable=False)
    message_id: Mapped[str] = mapped_column(String(48), nullable=False)
    preview: Mapped[str] = mapped_column(String(240), nullable=False)
    remind_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    fired: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

from __future__ import annotations

from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampMixin, utcnow


class CustomEmoji(Base, TimestampMixin):
    __tablename__ = "custom_emojis"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(40), nullable=False)
    image_url: Mapped[str] = mapped_column(String(2048), nullable=False)
    uploaded_by: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class SoundboardClip(Base, TimestampMixin):
    __tablename__ = "soundboard_clips"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), index=True, nullable=False
    )
    name: Mapped[str] = mapped_column(String(48), nullable=False)
    emoji: Mapped[str] = mapped_column(String(16), default="🔊", nullable=False)
    cue_id: Mapped[str | None] = mapped_column(String(32), nullable=True)
    audio_data_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    uploaded_by: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )


class SharedFile(Base, TimestampMixin):
    __tablename__ = "shared_files"
    __table_args__ = (
        Index("ix_shared_files_server", "server_id"),
        Index("ix_shared_files_channel", "channel_id"),
    )

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    channel_id: Mapped[str] = mapped_column(String(48), nullable=False)
    server_id: Mapped[str | None] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), nullable=True
    )
    uploader_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(128), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)  # video | audio | image | document
    object_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    fallback_url: Mapped[str | None] = mapped_column(String(2048), nullable=True)
    completed: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class SharedFileContent(Base):
    __tablename__ = "shared_file_contents"

    file_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("shared_files.id", ondelete="CASCADE"), primary_key=True
    )
    data: Mapped[bytes] = mapped_column(LargeBinary, nullable=False)


class SavedRecording(Base, TimestampMixin):
    __tablename__ = "recordings"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(140), nullable=False)
    channel_name: Mapped[str] = mapped_column(String(80), nullable=False)
    duration_sec: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    vault_file_id: Mapped[str] = mapped_column(String(48), nullable=False)


class WatchSessionSummary(Base):
    __tablename__ = "watch_sessions"
    __table_args__ = (Index("ix_watch_sessions_server_started", "server_id", "started_at"),)

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    server_id: Mapped[str] = mapped_column(
        String(48), ForeignKey("servers.id", ondelete="CASCADE"), nullable=False
    )
    channel_id: Mapped[str] = mapped_column(String(48), nullable=False)
    host_user_id: Mapped[str | None] = mapped_column(
        String(48), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    started_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, nullable=False
    )
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    duration_sec: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

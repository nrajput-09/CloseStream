"""Initial CloseStream database schema

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-19 00:00:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # --- Identity ---
    op.create_table(
        "users",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("username", sa.String(32), nullable=False),
        sa.Column("display_name", sa.String(64), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("avatar_url", sa.String(2048), nullable=False, server_default=""),
        sa.Column("presence", sa.String(16), nullable=False, server_default="offline"),
        sa.Column("custom_status", sa.String(160), nullable=False, server_default=""),
        sa.Column("rich_presence", sa.String(200), nullable=True),
        sa.Column("is_deleted", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
    )
    op.create_index("ix_users_username", "users", ["username"], unique=True)
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "user_profiles",
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("banner_url", sa.String(2048), nullable=True),
        sa.Column("bio", sa.Text(), nullable=True),
        sa.Column("pronouns", sa.String(48), nullable=True),
        sa.Column("name_color", sa.String(16), nullable=False, server_default="cream"),
        sa.Column("dm_read_receipts", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("allow_dms_from", sa.String(16), nullable=False, server_default="everyone"),
        sa.Column("allow_friend_requests_from", sa.String(16), nullable=False, server_default="everyone"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_user_profiles_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", name="pk_user_profiles"),
    )

    op.create_table(
        "user_badges",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("badge_id", sa.String(48), nullable=False),
        sa.Column("unlocked_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_user_badges_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_user_badges"),
        sa.UniqueConstraint("user_id", "badge_id", name="uq_user_badges_user_badge"),
    )
    op.create_index("ix_user_badges_user_id", "user_badges", ["user_id"])

    op.create_table(
        "sessions",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("family_id", sa.String(48), nullable=False),
        sa.Column("device", sa.String(120), nullable=False, server_default="Unknown device"),
        sa.Column("browser", sa.String(120), nullable=False, server_default="Unknown browser"),
        sa.Column("location", sa.String(120), nullable=False, server_default="Unknown"),
        sa.Column("ip_address", sa.String(64), nullable=True),
        sa.Column("user_agent", sa.String(512), nullable=True),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_sessions_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_sessions"),
    )
    op.create_index("ix_sessions_user_id", "sessions", ["user_id"])
    op.create_index("ix_sessions_family_id", "sessions", ["family_id"])
    op.create_index("ix_sessions_user_revoked", "sessions", ["user_id", "revoked_at"])

    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("session_id", sa.String(48), nullable=False),
        sa.Column("family_id", sa.String(48), nullable=False),
        sa.Column("token_hash", sa.String(128), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["session_id"], ["sessions.id"], name="fk_refresh_tokens_session_id_sessions", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_refresh_tokens"),
    )
    op.create_index("ix_refresh_tokens_session_id", "refresh_tokens", ["session_id"])
    op.create_index("ix_refresh_tokens_family", "refresh_tokens", ["family_id"])
    op.create_index("ix_refresh_tokens_token_hash", "refresh_tokens", ["token_hash"], unique=True)

    op.create_table(
        "totp_secrets",
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("encrypted_secret", sa.Text(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("enabled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_totp_secrets_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", name="pk_totp_secrets"),
    )

    op.create_table(
        "recovery_codes",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("code_hash", sa.String(128), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_recovery_codes_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_recovery_codes"),
    )
    op.create_index("ix_recovery_codes_user_id", "recovery_codes", ["user_id"])

    op.create_table(
        "password_reset_tokens",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("token_hash", sa.String(128), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_password_reset_tokens_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_password_reset_tokens"),
    )
    op.create_index("ix_password_reset_tokens_user_id", "password_reset_tokens", ["user_id"])
    op.create_index("ix_password_reset_tokens_token_hash", "password_reset_tokens", ["token_hash"], unique=True)

    # --- Servers ---
    op.create_table(
        "servers",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("initials", sa.String(4), nullable=False),
        sa.Column("icon_url", sa.String(2048), nullable=True),
        sa.Column("banner_url", sa.String(2048), nullable=True),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("category", sa.String(64), nullable=True),
        sa.Column("tags", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("is_public", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("owner_id", sa.String(48), nullable=False),
        sa.Column("collapsed_categories", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("xp_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("boost_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("boosters", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("welcome_config", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("accepted_rules_user_ids", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], name="fk_servers_owner_id_users", ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name="pk_servers"),
    )
    op.create_index("ix_servers_is_public", "servers", ["is_public"])
    op.create_index("ix_servers_owner_id", "servers", ["owner_id"])

    op.create_table(
        "roles",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("color", sa.String(24), nullable=False, server_default="#B8A9C9"),
        sa.Column("permissions", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("position", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("is_owner", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_roles_server_id_servers", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_roles"),
    )
    op.create_index("ix_roles_server_id", "roles", ["server_id"])
    op.create_index("ix_roles_server_pos", "roles", ["server_id", "position"])

    op.create_table(
        "server_members",
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("nickname", sa.String(48), nullable=True),
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("timeout_until", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_server_members_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_server_members_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("server_id", "user_id", name="pk_server_members"),
    )
    op.create_index("ix_server_members_user", "server_members", ["user_id"])

    op.create_table(
        "member_roles",
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("role_id", sa.String(48), nullable=False),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_member_roles_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_member_roles_user_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"], name="fk_member_roles_role_id_roles", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("server_id", "user_id", "role_id", name="pk_member_roles"),
    )
    op.create_index("ix_member_roles_role_id", "member_roles", ["role_id"])

    op.create_table(
        "categories",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_categories_server_id_servers", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_categories"),
    )
    op.create_index("ix_categories_server_id", "categories", ["server_id"])

    op.create_table(
        "channels",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("category_id", sa.String(48), nullable=False),
        sa.Column("category_name", sa.String(64), nullable=False, server_default="Channels"),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("type", sa.String(16), nullable=False),
        sa.Column("topic", sa.String(500), nullable=False, server_default=""),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("slow_mode_sec", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("locked", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_channels_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["category_id"], ["categories.id"], name="fk_channels_category_id_categories", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_channels"),
    )
    op.create_index("ix_channels_server_id", "channels", ["server_id"])
    op.create_index("ix_channels_category_id", "channels", ["category_id"])
    op.create_index("ix_channels_server_pos", "channels", ["server_id", "position"])

    op.create_table(
        "channel_permission_overrides",
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("role_id", sa.String(48), nullable=False),
        sa.Column("allow", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("deny", sa.BigInteger(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["channel_id"], ["channels.id"], name="fk_channel_permission_overrides_channel_id_channels", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"], name="fk_channel_permission_overrides_role_id_roles", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("channel_id", "role_id", name="pk_channel_permission_overrides"),
    )
    op.create_index("ix_channel_permission_overrides_role_id", "channel_permission_overrides", ["role_id"])

    op.create_table(
        "invites",
        sa.Column("code", sa.String(24), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("created_by", sa.String(48), nullable=True),
        sa.Column("expires_label", sa.String(16), nullable=False, server_default="7d"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("max_uses", sa.Integer(), nullable=True),
        sa.Column("uses", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("revoked", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_invites_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name="fk_invites_created_by_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("code", name="pk_invites"),
    )
    op.create_index("ix_invites_server_id", "invites", ["server_id"])

    op.create_table(
        "bans",
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False, server_default=""),
        sa.Column("banned_by", sa.String(48), nullable=True),
        sa.Column("banned_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_bans_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_bans_user_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["banned_by"], ["users.id"], name="fk_bans_banned_by_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("server_id", "user_id", name="pk_bans"),
    )
    op.create_index("ix_bans_user_id", "bans", ["user_id"])

    op.create_table(
        "server_xp",
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("xp", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_server_xp_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_server_xp_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("server_id", "user_id", name="pk_server_xp"),
        sa.UniqueConstraint("server_id", "user_id", name="uq_server_xp_pair"),
    )
    op.create_index("ix_server_xp_user_id", "server_xp", ["user_id"])

    # --- Messaging ---
    op.create_table(
        "threads",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("parent_message_id", sa.String(48), nullable=False),
        sa.Column("title", sa.String(140), nullable=False),
        sa.Column("created_by", sa.String(48), nullable=True),
        sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("message_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_reply_preview", sa.String(200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_threads_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["channel_id"], ["channels.id"], name="fk_threads_channel_id_channels", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name="fk_threads_created_by_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_threads"),
    )
    op.create_index("ix_threads_server_id", "threads", ["server_id"])
    op.create_index("ix_threads_channel_id", "threads", ["channel_id"])
    op.create_index("ix_threads_parent_message_id", "threads", ["parent_message_id"])
    op.create_index("ix_threads_channel_activity", "threads", ["channel_id", "last_activity_at"])

    op.create_table(
        "messages",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("author_id", sa.String(48), nullable=False),
        sa.Column("content", sa.Text(), nullable=False, server_default=""),
        sa.Column("edited_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reply_to_id", sa.String(48), nullable=True),
        sa.Column("thread_id", sa.String(48), nullable=True),
        sa.Column("watch_timestamp_sec", sa.Float(), nullable=True),
        sa.Column("forwarded_from", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("attachments", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("link_preview", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("pinned", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("mentions", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("bot_name", sa.String(80), nullable=True),
        sa.Column("bot_avatar_url", sa.String(2048), nullable=True),
        sa.Column("client_nonce", sa.String(64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["thread_id"], ["threads.id"], name="fk_messages_thread_id_threads", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_messages"),
    )
    op.create_index("ix_messages_channel_id", "messages", ["channel_id"])
    op.create_index("ix_messages_author_id", "messages", ["author_id"])
    op.create_index("ix_messages_channel_id_desc", "messages", ["channel_id", "id"])
    op.create_index("ix_messages_thread_id", "messages", ["thread_id", "id"])

    op.create_table(
        "reactions",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("message_id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("emoji", sa.String(64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], name="fk_reactions_message_id_messages", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_reactions_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_reactions"),
        sa.UniqueConstraint("message_id", "user_id", "emoji", name="uq_reaction_msg_user_emoji"),
    )
    op.create_index("ix_reactions_message_id", "reactions", ["message_id"])
    op.create_index("ix_reactions_user_id", "reactions", ["user_id"])

    op.create_table(
        "polls",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("message_id", sa.String(48), nullable=False),
        sa.Column("question", sa.String(300), nullable=False),
        sa.Column("allow_multiple", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("anonymous", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("closes_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("closed", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], name="fk_polls_message_id_messages", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_polls"),
        sa.UniqueConstraint("message_id", name="uq_polls_message_id"),
    )
    op.create_index("ix_polls_message_id", "polls", ["message_id"], unique=True)

    op.create_table(
        "poll_options",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("poll_id", sa.String(48), nullable=False),
        sa.Column("label", sa.String(160), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["poll_id"], ["polls.id"], name="fk_poll_options_poll_id_polls", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_poll_options"),
    )
    op.create_index("ix_poll_options_poll_id", "poll_options", ["poll_id"])

    op.create_table(
        "poll_votes",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("poll_id", sa.String(48), nullable=False),
        sa.Column("option_id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.ForeignKeyConstraint(["poll_id"], ["polls.id"], name="fk_poll_votes_poll_id_polls", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["option_id"], ["poll_options.id"], name="fk_poll_votes_option_id_poll_options", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_poll_votes_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_poll_votes"),
        sa.UniqueConstraint("poll_id", "option_id", "user_id", name="uq_poll_vote_option_user"),
    )
    op.create_index("ix_poll_votes_poll_id", "poll_votes", ["poll_id"])
    op.create_index("ix_poll_votes_option_id", "poll_votes", ["option_id"])
    op.create_index("ix_poll_votes_user_id", "poll_votes", ["user_id"])

    op.create_table(
        "bookmarks",
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("message_id", sa.String(48), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_bookmarks_user_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["message_id"], ["messages.id"], name="fk_bookmarks_message_id_messages", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "message_id", name="pk_bookmarks"),
    )
    op.create_index("ix_bookmarks_message_id", "bookmarks", ["message_id"])

    op.create_table(
        "scheduled_messages",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("author_id", sa.String(48), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("send_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sent", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["author_id"], ["users.id"], name="fk_scheduled_messages_author_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_scheduled_messages"),
    )
    op.create_index("ix_scheduled_messages_channel_id", "scheduled_messages", ["channel_id"])
    op.create_index("ix_scheduled_messages_author_id", "scheduled_messages", ["author_id"])
    op.create_index("ix_scheduled_due", "scheduled_messages", ["sent", "send_at"])

    op.create_table(
        "reminders",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("message_id", sa.String(48), nullable=False),
        sa.Column("preview", sa.String(240), nullable=False),
        sa.Column("remind_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("fired", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_reminders_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_reminders"),
    )
    op.create_index("ix_reminders_user_id", "reminders", ["user_id"])
    op.create_index("ix_reminders_due", "reminders", ["fired", "remind_at"])

    # --- Social ---
    op.create_table(
        "friendships",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("user_low_id", sa.String(48), nullable=False),
        sa.Column("user_high_id", sa.String(48), nullable=False),
        sa.Column("initiator_id", sa.String(48), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("user_low_id < user_high_id", name="ck_friendships_ordered_pair"),
        sa.ForeignKeyConstraint(["user_low_id"], ["users.id"], name="fk_friendships_user_low_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_high_id"], ["users.id"], name="fk_friendships_user_high_id_users", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["initiator_id"], ["users.id"], name="fk_friendships_initiator_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_friendships"),
        sa.UniqueConstraint("user_low_id", "user_high_id", name="uq_friendship_pair"),
    )
    op.create_index("ix_friendships_low_status", "friendships", ["user_low_id", "status"])
    op.create_index("ix_friendships_high_status", "friendships", ["user_high_id", "status"])

    op.create_table(
        "dm_conversations",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("is_group", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("name", sa.String(80), nullable=True),
        sa.Column("icon_url", sa.String(2048), nullable=True),
        sa.Column("owner_id", sa.String(48), nullable=True),
        sa.Column("direct_pair_key", sa.String(128), nullable=True),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["owner_id"], ["users.id"], name="fk_dm_conversations_owner_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_dm_conversations"),
    )
    op.create_index("ix_dm_conversations_direct_pair_key", "dm_conversations", ["direct_pair_key"], unique=True)
    op.create_index("ix_dm_conversations_last_message_at", "dm_conversations", ["last_message_at"])

    op.create_table(
        "dm_participants",
        sa.Column("conversation_id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("last_read_message_id", sa.String(48), nullable=True),
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["conversation_id"], ["dm_conversations.id"], name="fk_dm_participants_conversation_id_dm_conversations", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_dm_participants_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("conversation_id", "user_id", name="pk_dm_participants"),
    )
    op.create_index("ix_dm_participants_user_id", "dm_participants", ["user_id"])

    op.create_table(
        "events",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("video_url", sa.String(2048), nullable=True),
        sa.Column("source_type", sa.String(16), nullable=False, server_default="featured"),
        sa.Column("start_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by", sa.String(48), nullable=True),
        sa.Column("reminder_sent", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_events_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name="fk_events_created_by_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_events"),
    )
    op.create_index("ix_events_server_id", "events", ["server_id"])
    op.create_index("ix_events_server_start", "events", ["server_id", "start_at"])

    op.create_table(
        "event_rsvps",
        sa.Column("event_id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.ForeignKeyConstraint(["event_id"], ["events.id"], name="fk_event_rsvps_event_id_events", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_event_rsvps_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("event_id", "user_id", name="pk_event_rsvps"),
    )
    op.create_index("ix_event_rsvps_user_id", "event_rsvps", ["user_id"])

    # --- Media ---
    op.create_table(
        "custom_emojis",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("name", sa.String(40), nullable=False),
        sa.Column("image_url", sa.String(2048), nullable=False),
        sa.Column("uploaded_by", sa.String(48), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_custom_emojis_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploaded_by"], ["users.id"], name="fk_custom_emojis_uploaded_by_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_custom_emojis"),
    )
    op.create_index("ix_custom_emojis_server_id", "custom_emojis", ["server_id"])

    op.create_table(
        "soundboard_clips",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("name", sa.String(48), nullable=False),
        sa.Column("emoji", sa.String(16), nullable=False, server_default="🔊"),
        sa.Column("cue_id", sa.String(32), nullable=True),
        sa.Column("audio_data_url", sa.Text(), nullable=True),
        sa.Column("uploaded_by", sa.String(48), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_soundboard_clips_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploaded_by"], ["users.id"], name="fk_soundboard_clips_uploaded_by_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_soundboard_clips"),
    )
    op.create_index("ix_soundboard_clips_server_id", "soundboard_clips", ["server_id"])

    op.create_table(
        "shared_files",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=True),
        sa.Column("uploader_id", sa.String(48), nullable=True),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("mime_type", sa.String(128), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("object_key", sa.String(512), nullable=True),
        sa.Column("fallback_url", sa.String(2048), nullable=True),
        sa.Column("completed", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_shared_files_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["uploader_id"], ["users.id"], name="fk_shared_files_uploader_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_shared_files"),
    )
    op.create_index("ix_shared_files_server", "shared_files", ["server_id"])
    op.create_index("ix_shared_files_channel", "shared_files", ["channel_id"])
    op.create_index("ix_shared_files_uploader_id", "shared_files", ["uploader_id"])

    op.create_table(
        "recordings",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("user_id", sa.String(48), nullable=False),
        sa.Column("title", sa.String(140), nullable=False),
        sa.Column("channel_name", sa.String(80), nullable=False),
        sa.Column("duration_sec", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("vault_file_id", sa.String(48), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_recordings_user_id_users", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name="pk_recordings"),
    )
    op.create_index("ix_recordings_user_id", "recordings", ["user_id"])

    op.create_table(
        "watch_sessions",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("host_user_id", sa.String(48), nullable=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("duration_sec", sa.Integer(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_watch_sessions_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["host_user_id"], ["users.id"], name="fk_watch_sessions_host_user_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_watch_sessions"),
    )
    op.create_index("ix_watch_sessions_server_started", "watch_sessions", ["server_id", "started_at"])

    # --- Moderation & Productivity ---
    op.create_table(
        "audit_log",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("actor_id", sa.String(48), nullable=True),
        sa.Column("target_id", sa.String(48), nullable=True),
        sa.Column("action", sa.String(64), nullable=False),
        sa.Column("details", sa.String(500), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_audit_log_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], name="fk_audit_log_actor_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_audit_log"),
    )
    op.create_index("ix_audit_log_server_created", "audit_log", ["server_id", "created_at"])

    op.create_table(
        "automod_configs",
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("blocked_words", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("allowed_domains", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default="[]"),
        sa.Column("max_mentions", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("spam_window_sec", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("spam_max_msgs", sa.Integer(), nullable=False, server_default="6"),
        sa.Column("action", sa.String(16), nullable=False, server_default="delete"),
        sa.Column("log_channel_id", sa.String(48), nullable=True),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_automod_configs_server_id_servers", ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("server_id", name="pk_automod_configs"),
    )

    op.create_table(
        "reports",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("message_id", sa.String(48), nullable=False),
        sa.Column("message_preview", sa.String(240), nullable=False, server_default=""),
        sa.Column("target_user_id", sa.String(48), nullable=False),
        sa.Column("reporter_id", sa.String(48), nullable=True),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="open"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_reports_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["reporter_id"], ["users.id"], name="fk_reports_reporter_id_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_reports"),
    )
    op.create_index("ix_reports_server_status", "reports", ["server_id", "status"])

    op.create_table(
        "channel_notes",
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("content", sa.Text(), nullable=False, server_default=""),
        sa.Column("updated_by", sa.String(48), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"], name="fk_channel_notes_updated_by_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("channel_id", name="pk_channel_notes"),
    )

    op.create_table(
        "channel_todos",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("text", sa.String(240), nullable=False),
        sa.Column("done", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("assignee_id", sa.String(48), nullable=True),
        sa.Column("created_by", sa.String(48), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["assignee_id"], ["users.id"], name="fk_channel_todos_assignee_id_users", ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name="fk_channel_todos_created_by_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_channel_todos"),
    )
    op.create_index("ix_channel_todos_channel_id", "channel_todos", ["channel_id"])

    op.create_table(
        "webhooks",
        sa.Column("id", sa.String(48), nullable=False),
        sa.Column("server_id", sa.String(48), nullable=False),
        sa.Column("channel_id", sa.String(48), nullable=False),
        sa.Column("name", sa.String(64), nullable=False),
        sa.Column("token_hash", sa.String(128), nullable=False),
        sa.Column("token_preview", sa.String(16), nullable=False),
        sa.Column("created_by", sa.String(48), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.ForeignKeyConstraint(["server_id"], ["servers.id"], name="fk_webhooks_server_id_servers", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["channel_id"], ["channels.id"], name="fk_webhooks_channel_id_channels", ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"], name="fk_webhooks_created_by_users", ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name="pk_webhooks"),
    )
    op.create_index("ix_webhooks_server_id", "webhooks", ["server_id"])
    op.create_index("ix_webhooks_channel_id", "webhooks", ["channel_id"])


def downgrade() -> None:
    tables = [
        "webhooks",
        "channel_todos",
        "channel_notes",
        "reports",
        "automod_configs",
        "audit_log",
        "watch_sessions",
        "recordings",
        "shared_files",
        "soundboard_clips",
        "custom_emojis",
        "event_rsvps",
        "events",
        "dm_participants",
        "dm_conversations",
        "friendships",
        "reminders",
        "scheduled_messages",
        "bookmarks",
        "poll_votes",
        "poll_options",
        "polls",
        "reactions",
        "messages",
        "threads",
        "server_xp",
        "bans",
        "invites",
        "channel_permission_overrides",
        "channels",
        "categories",
        "member_roles",
        "server_members",
        "roles",
        "servers",
        "password_reset_tokens",
        "recovery_codes",
        "totp_secrets",
        "refresh_tokens",
        "sessions",
        "user_badges",
        "user_profiles",
        "users",
    ]
    for table in tables:
        op.drop_table(table)

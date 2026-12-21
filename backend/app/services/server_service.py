from __future__ import annotations

from datetime import timedelta
from typing import Any

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError, ForbiddenError, NotFoundError
from app.core.ids import new_id, new_invite_code
from app.core.permissions import DEFAULT_MEMBER_PERMISSIONS, Permission
from app.core.sanitize import make_initials, sanitize_text, sanitize_url
from app.db.base import utcnow
from app.db.models import (
    AutomodConfig,
    Category,
    Channel,
    Invite,
    MemberRole,
    Role,
    Server,
    ServerBan,
    ServerMember,
)
from app.services.permissions import invalidate_server_permissions

EXPIRY_MAP: dict[str, timedelta | None] = {
    "1h": timedelta(hours=1),
    "24h": timedelta(hours=24),
    "7d": timedelta(days=7),
    "never": None,
}


async def create_server_with_defaults(
    db: AsyncSession,
    owner_id: str,
    name: str,
    icon_url: str | None = None,
    description: str | None = None,
    is_public: bool = False,
) -> Server:
    clean_name = sanitize_text(name, max_len=80)
    if not clean_name:
        raise BadRequestError("Server name is required")

    server_id = new_id("srv")
    server = Server(
        id=server_id,
        name=clean_name,
        initials=make_initials(clean_name),
        icon_url=sanitize_url(icon_url),
        description=sanitize_text(description, max_len=500) if description else None,
        is_public=is_public,
        owner_id=owner_id,
        xp_enabled=True,
        boost_count=0,
        boosters=[],
        collapsed_categories=[],
        accepted_rules_user_ids=[owner_id],
    )
    db.add(server)
    await db.flush()

    everyone_role = Role(
        id=new_id("rol"),
        server_id=server_id,
        name="@everyone",
        color="#B8A9C9",
        permissions=int(DEFAULT_MEMBER_PERMISSIONS),
        position=0,
        is_default=True,
        is_owner=False,
    )
    owner_role = Role(
        id=new_id("rol"),
        server_id=server_id,
        name="Owner",
        color="#FFB347",
        permissions=int(Permission.ADMINISTRATOR),
        position=100,
        is_default=False,
        is_owner=True,
    )
    db.add_all([everyone_role, owner_role])

    text_cat = Category(id=new_id("cat"), server_id=server_id, name="Text Channels", position=0)
    voice_cat = Category(id=new_id("cat"), server_id=server_id, name="Voice Rooms", position=1)
    db.add_all([text_cat, voice_cat])
    await db.flush()

    general_ch = Channel(
        id=new_id("ch"),
        server_id=server_id,
        category_id=text_cat.id,
        category_name="Text Channels",
        name="general",
        type="text",
        topic=f"Welcome to {clean_name}!",
        position=0,
    )
    voice_ch = Channel(
        id=new_id("ch"),
        server_id=server_id,
        category_id=voice_cat.id,
        category_name="Voice Rooms",
        name="Voice Lounge",
        type="voice",
        topic="Hang out and watch together",
        position=1,
    )
    db.add_all([general_ch, voice_ch])

    db.add(ServerMember(server_id=server_id, user_id=owner_id))
    await db.flush()
    db.add(MemberRole(server_id=server_id, user_id=owner_id, role_id=everyone_role.id))
    db.add(MemberRole(server_id=server_id, user_id=owner_id, role_id=owner_role.id))
    db.add(AutomodConfig(server_id=server_id, enabled=False))

    await db.flush()
    return server


async def ensure_member_joined(
    db: AsyncSession,
    redis: Redis[Any] | None,
    server: Server,
    user_id: str,
) -> None:
    banned = await db.get(ServerBan, (server.id, user_id))
    if banned is not None:
        raise ForbiddenError("You are banned from this server")

    existing = await db.get(ServerMember, (server.id, user_id))
    if existing is not None:
        return

    everyone_role = await db.scalar(
        select(Role).where(Role.server_id == server.id, Role.is_default.is_(True))
    )
    db.add(ServerMember(server_id=server.id, user_id=user_id))
    if everyone_role:
        db.add(MemberRole(server_id=server.id, user_id=user_id, role_id=everyone_role.id))
    await db.flush()
    await invalidate_server_permissions(redis, server.id)


async def create_invite(
    db: AsyncSession,
    server_id: str,
    created_by: str,
    expires_in: str,
    max_uses: int | None,
) -> Invite:
    delta = EXPIRY_MAP.get(expires_in, timedelta(days=7))
    expires_at = utcnow() + delta if delta is not None else None
    code = new_invite_code()
    invite = Invite(
        code=code,
        server_id=server_id,
        created_by=created_by,
        expires_label=expires_in,
        expires_at=expires_at,
        max_uses=max_uses,
        uses=0,
        revoked=False,
    )
    db.add(invite)
    await db.flush()
    return invite


async def join_server_by_invite(
    db: AsyncSession, redis: Redis[Any] | None, code: str, user_id: str
) -> Server:
    invite = await db.scalar(select(Invite).where(Invite.code == code.strip()).with_for_update())
    if not invite or invite.revoked:
        raise NotFoundError("Invite code not found or revoked")
    if invite.expires_at is not None and invite.expires_at < utcnow():
        raise BadRequestError("Invite code has expired")
    if invite.max_uses is not None and invite.uses >= invite.max_uses:
        raise BadRequestError("Invite code has reached its usage limit")

    server = await db.get(Server, invite.server_id)
    if not server:
        raise NotFoundError("Server no longer exists")

    banned = await db.get(ServerBan, (server.id, user_id))
    if banned is not None:
        raise ForbiddenError("You are banned from this server")

    already_member = await db.get(ServerMember, (server.id, user_id))
    if already_member is None:
        await ensure_member_joined(db, redis, server, user_id)
        invite.uses += 1
        await db.flush()
    return server


async def get_or_create_category(db: AsyncSession, server_id: str, name: str) -> Category:
    clean = sanitize_text(name, max_len=64) or "Channels"
    existing = await db.scalar(
        select(Category).where(Category.server_id == server_id, Category.name == clean)
    )
    if existing:
        return existing
    count = len(list(await db.scalars(select(Category.id).where(Category.server_id == server_id))))
    cat = Category(id=new_id("cat"), server_id=server_id, name=clean, position=count)
    db.add(cat)
    await db.flush()
    return cat

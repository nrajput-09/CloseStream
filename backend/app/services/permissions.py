from __future__ import annotations

from typing import Any

from redis.asyncio import Redis
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError
from app.core.permissions import (
    OverrideSnap,
    Permission,
    RoleSnap,
    compute_base_permissions,
    compute_channel_permissions,
    has_permission,
    highest_role_position,
)
from app.db.models import (
    Channel,
    ChannelPermissionOverride,
    DMConversation,
    DMParticipant,
    MemberRole,
    Role,
    Server,
    ServerMember,
)

PERM_CACHE_TTL_SEC = 60


def _cache_key(server_id: str, user_id: str, channel_id: str | None = None) -> str:
    if channel_id:
        return f"perm:{server_id}:{user_id}:{channel_id}"
    return f"perm:{server_id}:{user_id}:base"


async def invalidate_server_permissions(redis: Redis[Any] | None, server_id: str) -> None:
    if redis is None:
        return
    pattern = f"perm:{server_id}:*"
    keys: list[str] = []
    async for key in redis.scan_iter(match=pattern, count=200):
        keys.append(key)
    if keys:
        await redis.delete(*keys)


async def get_server_or_404(db: AsyncSession, server_id: str) -> Server:
    server = await db.get(Server, server_id)
    if not server:
        raise NotFoundError("Server not found")
    return server


async def get_channel_or_404(db: AsyncSession, channel_id: str) -> Channel:
    channel = await db.get(Channel, channel_id)
    if not channel:
        raise NotFoundError("Channel not found")
    return channel


async def require_server_member(
    db: AsyncSession, server_id: str, user_id: str
) -> tuple[Server, ServerMember]:
    server = await get_server_or_404(db, server_id)
    member = await db.get(ServerMember, (server_id, user_id))
    if not member:
        raise ForbiddenError("You are not a member of this server")
    return server, member


async def get_member_role_ids(db: AsyncSession, server_id: str, user_id: str) -> list[str]:
    rows = await db.scalars(
        select(MemberRole.role_id).where(
            MemberRole.server_id == server_id,
            MemberRole.user_id == user_id,
        )
    )
    return list(rows)


def _to_role_snaps(roles: list[Role]) -> list[RoleSnap]:
    return [
        RoleSnap(
            id=r.id,
            permissions=int(r.permissions),
            position=int(r.position),
            is_default=bool(r.is_default),
            is_owner=bool(r.is_owner),
        )
        for r in roles
    ]


def _to_override_snaps(overrides: list[ChannelPermissionOverride]) -> list[OverrideSnap]:
    return [
        OverrideSnap(role_id=o.role_id, allow=int(o.allow), deny=int(o.deny)) for o in overrides
    ]


async def get_effective_server_permissions(
    db: AsyncSession,
    redis: Redis[Any] | None,
    server: Server,
    user_id: str,
) -> int:
    key = _cache_key(server.id, user_id)
    if redis is not None:
        cached = await redis.get(key)
        if cached is not None:
            return int(cached)

    roles = list(await db.scalars(select(Role).where(Role.server_id == server.id)))
    role_ids = await get_member_role_ids(db, server.id, user_id)
    perms = compute_base_permissions(user_id, server.owner_id, role_ids, _to_role_snaps(roles))
    if redis is not None:
        await redis.set(key, str(perms), ex=PERM_CACHE_TTL_SEC)
    return perms


async def get_effective_channel_permissions(
    db: AsyncSession,
    redis: Redis[Any] | None,
    server: Server,
    channel: Channel,
    user_id: str,
) -> int:
    key = _cache_key(server.id, user_id, channel.id)
    if redis is not None:
        cached = await redis.get(key)
        if cached is not None:
            return int(cached)

    roles = list(await db.scalars(select(Role).where(Role.server_id == server.id)))
    role_ids = await get_member_role_ids(db, server.id, user_id)
    overrides = list(
        await db.scalars(
            select(ChannelPermissionOverride).where(
                ChannelPermissionOverride.channel_id == channel.id
            )
        )
    )
    perms = compute_channel_permissions(
        user_id,
        server.owner_id,
        role_ids,
        _to_role_snaps(roles),
        _to_override_snaps(overrides),
    )
    if redis is not None:
        await redis.set(key, str(perms), ex=PERM_CACHE_TTL_SEC)
    return perms


async def require_server_permission(
    db: AsyncSession,
    redis: Redis[Any] | None,
    server_id: str,
    user_id: str,
    perm: Permission,
) -> tuple[Server, ServerMember, int]:
    server, member = await require_server_member(db, server_id, user_id)
    perms = await get_effective_server_permissions(db, redis, server, user_id)
    if not has_permission(perms, perm):
        raise ForbiddenError("Missing required permission")
    return server, member, perms


async def require_channel_permission(
    db: AsyncSession,
    redis: Redis[Any] | None,
    channel_id: str,
    user_id: str,
    perm: Permission,
) -> tuple[Server, Channel, ServerMember, int]:
    channel = await get_channel_or_404(db, channel_id)
    server, member = await require_server_member(db, channel.server_id, user_id)
    perms = await get_effective_channel_permissions(db, redis, server, channel, user_id)
    if not has_permission(perms, perm):
        raise ForbiddenError("Missing required channel permission")
    return server, channel, member, perms


async def get_actor_highest_position(db: AsyncSession, server: Server, user_id: str) -> int:
    roles = list(await db.scalars(select(Role).where(Role.server_id == server.id)))
    role_ids = await get_member_role_ids(db, server.id, user_id)
    return highest_role_position(user_id, server.owner_id, role_ids, _to_role_snaps(roles))


async def resolve_channel_or_dm_access(
    db: AsyncSession,
    redis: Redis[Any] | None,
    channel_id: str,
    user_id: str,
    perm: Permission,
) -> tuple[str, Server | None, Channel | None, DMConversation | None, int]:
    """Resolve access for a target ID that may be either a server Channel or a DMConversation."""
    channel = await db.get(Channel, channel_id)
    if channel is not None:
        server, _member = await require_server_member(db, channel.server_id, user_id)
        perms = await get_effective_channel_permissions(db, redis, server, channel, user_id)
        if not has_permission(perms, perm):
            raise ForbiddenError("Missing required channel permission")
        return "channel", server, channel, None, perms

    dm = await db.get(DMConversation, channel_id)
    if dm is not None:
        participant = await db.get(DMParticipant, (dm.id, user_id))
        if not participant:
            raise ForbiddenError("You are not a participant in this conversation")
        return "dm", None, None, dm, 0

    raise NotFoundError("Channel or conversation not found")


async def user_can_view_channel(
    db: AsyncSession, redis: Redis[Any] | None, channel_id: str, user_id: str
) -> bool:
    try:
        await resolve_channel_or_dm_access(db, redis, channel_id, user_id, Permission.VIEW_CHANNEL)
        return True
    except (ForbiddenError, NotFoundError):
        return False

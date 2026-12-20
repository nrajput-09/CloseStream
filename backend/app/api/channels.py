from __future__ import annotations

from fastapi import APIRouter, Response, status
from sqlalchemy import delete, select

from app.core.errors import BadRequestError, ForbiddenError
from app.core.ids import new_id
from app.core.permissions import Permission, can_grant_permissions
from app.core.sanitize import sanitize_text
from app.db.models import Channel, ChannelPermissionOverride, Role
from app.deps import AuthDep, DbDep, RedisDep
from app.realtime.bus import bus
from app.schemas.servers import (
    ChannelOut,
    CreateChannelRequest,
    ReorderChannelsRequest,
    UpdateChannelOverridesRequest,
    UpdateChannelRequest,
)
from app.services.audit import record_audit
from app.services.permissions import (
    get_channel_or_404,
    invalidate_server_permissions,
    require_server_permission,
)
from app.services.serializers import serialize_channel
from app.services.server_service import get_or_create_category

router = APIRouter(tags=["channels"])


@router.post("/servers/{server_id}/channels", response_model=ChannelOut, status_code=status.HTTP_201_CREATED)
async def create_channel(
    server_id: str, body: CreateChannelRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ChannelOut:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_CHANNELS
    )
    default_cat = "Text Channels" if body.type == "text" else "Voice Rooms"
    cat = await get_or_create_category(db, server.id, body.category_name or default_cat)
    existing_count = len(
        list(await db.scalars(select(Channel.id).where(Channel.server_id == server.id)))
    )
    ch = Channel(
        id=new_id("ch"),
        server_id=server.id,
        category_id=cat.id,
        category_name=cat.name,
        name=sanitize_text(body.name, max_len=64),
        type=body.type,
        topic=sanitize_text(body.topic or "", max_len=500),
        position=existing_count,
    )
    db.add(ch)
    await record_audit(db, server.id, auth.user.id, "channel.create", f"Created #{ch.name}")
    await db.commit()
    await invalidate_server_permissions(redis, server.id)
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return serialize_channel(ch, [])


@router.patch("/channels/{channel_id}", response_model=ChannelOut)
async def update_channel(
    channel_id: str, body: UpdateChannelRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ChannelOut:
    ch = await get_channel_or_404(db, channel_id)
    server, _, _ = await require_server_permission(
        db, redis, ch.server_id, auth.user.id, Permission.MANAGE_CHANNELS
    )
    if body.name is not None:
        ch.name = sanitize_text(body.name, max_len=64)
    if body.topic is not None:
        ch.topic = sanitize_text(body.topic, max_len=500)
    if body.position is not None:
        ch.position = body.position
    if body.slow_mode_sec is not None:
        ch.slow_mode_sec = body.slow_mode_sec
    if body.locked is not None:
        ch.locked = body.locked

    await record_audit(db, server.id, auth.user.id, "channel.update", f"Updated #{ch.name}")
    await db.commit()
    overrides = list(
        await db.scalars(
            select(ChannelPermissionOverride).where(
                ChannelPermissionOverride.channel_id == ch.id
            )
        )
    )
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return serialize_channel(ch, overrides)


@router.put("/servers/{server_id}/channels/reorder", response_model=list[ChannelOut])
async def reorder_channels(
    server_id: str, body: ReorderChannelsRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> list[ChannelOut]:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_CHANNELS
    )
    channels = list(await db.scalars(select(Channel).where(Channel.server_id == server.id)))
    by_id = {c.id: c for c in channels}
    for idx, cid in enumerate(body.ordered_ids):
        if cid in by_id:
            by_id[cid].position = idx
    await db.commit()
    ordered = sorted(channels, key=lambda c: c.position)
    out: list[ChannelOut] = []
    for c in ordered:
        ovs = list(
            await db.scalars(
                select(ChannelPermissionOverride).where(
                    ChannelPermissionOverride.channel_id == c.id
                )
            )
        )
        out.append(serialize_channel(c, ovs))
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return out


@router.delete("/channels/{channel_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_channel(
    channel_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> Response:
    ch = await get_channel_or_404(db, channel_id)
    server, _, _ = await require_server_permission(
        db, redis, ch.server_id, auth.user.id, Permission.MANAGE_CHANNELS
    )
    name = ch.name
    await db.delete(ch)
    await record_audit(db, server.id, auth.user.id, "channel.delete", f"Deleted #{name}")
    await db.commit()
    await invalidate_server_permissions(redis, server.id)
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/channels/{channel_id}/overrides", response_model=ChannelOut)
async def update_overrides(
    channel_id: str,
    body: UpdateChannelOverridesRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> ChannelOut:
    ch = await get_channel_or_404(db, channel_id)
    server, _, actor_perms = await require_server_permission(
        db, redis, ch.server_id, auth.user.id, Permission.MANAGE_ROLES
    )
    valid_role_ids = set(
        await db.scalars(select(Role.id).where(Role.server_id == server.id))
    )
    for ov in body.overrides:
        if ov.role_id not in valid_role_ids:
            raise BadRequestError(f"Role '{ov.role_id}' does not belong to this server")
        if server.owner_id != auth.user.id and not can_grant_permissions(actor_perms, ov.allow):
            raise ForbiddenError("Cannot grant channel permissions you do not hold")

    await db.execute(
        delete(ChannelPermissionOverride).where(ChannelPermissionOverride.channel_id == ch.id)
    )
    new_ovs: list[ChannelPermissionOverride] = []
    for ov in body.overrides:
        row = ChannelPermissionOverride(
            channel_id=ch.id, role_id=ov.role_id, allow=ov.allow, deny=ov.deny
        )
        db.add(row)
        new_ovs.append(row)

    await record_audit(
        db, server.id, auth.user.id, "channel.overrides", f"Updated overrides for #{ch.name}"
    )
    await db.commit()
    await invalidate_server_permissions(redis, server.id)
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return serialize_channel(ch, new_ovs)

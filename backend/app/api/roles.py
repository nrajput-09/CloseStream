from __future__ import annotations

from fastapi import APIRouter, Response, status
from sqlalchemy import delete, select

from app.core.errors import BadRequestError, ForbiddenError, NotFoundError
from app.core.ids import new_id
from app.core.permissions import Permission, can_grant_permissions
from app.core.sanitize import sanitize_text
from app.db.models import MemberRole, Role, ServerMember
from app.deps import AuthDep, DbDep, RedisDep
from app.realtime.bus import bus
from app.schemas.servers import (
    AssignMemberRolesRequest,
    CreateRoleRequest,
    RoleOut,
    ServerOut,
    UpdateRoleRequest,
)
from app.services.audit import record_audit
from app.services.permissions import (
    get_actor_highest_position,
    invalidate_server_permissions,
    require_server_permission,
)
from app.services.serializers import serialize_role, serialize_server

router = APIRouter(tags=["roles"])


@router.post(
    "/servers/{server_id}/roles", response_model=RoleOut, status_code=status.HTTP_201_CREATED
)
async def create_role(
    server_id: str, body: CreateRoleRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> RoleOut:
    server, _, actor_perms = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_ROLES
    )
    if not can_grant_permissions(actor_perms, body.permissions):
        raise ForbiddenError("Cannot grant permissions you do not hold")

    existing_roles = list(await db.scalars(select(Role).where(Role.server_id == server.id)))
    actor_pos = await get_actor_highest_position(db, server, auth.user.id)
    new_pos = (
        min(max(1, len(existing_roles)), max(1, actor_pos - 1))
        if server.owner_id != auth.user.id
        else max(1, len(existing_roles))
    )

    role = Role(
        id=new_id("rol"),
        server_id=server.id,
        name=sanitize_text(body.name, max_len=64),
        color=sanitize_text(body.color, max_len=24),
        permissions=body.permissions,
        position=new_pos,
        is_default=False,
        is_owner=False,
    )
    db.add(role)
    await record_audit(db, server.id, auth.user.id, "role.create", f"Created role '{role.name}'")
    await db.commit()
    await invalidate_server_permissions(redis, server.id)
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return serialize_role(role)


@router.patch("/roles/{role_id}", response_model=RoleOut)
async def update_role(
    role_id: str, body: UpdateRoleRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> RoleOut:
    role = await db.get(Role, role_id)
    if not role:
        raise NotFoundError("Role not found")
    server, _, actor_perms = await require_server_permission(
        db, redis, role.server_id, auth.user.id, Permission.MANAGE_ROLES
    )
    if role.is_owner and server.owner_id != auth.user.id:
        raise ForbiddenError("Cannot edit the Owner role")
    actor_pos = await get_actor_highest_position(db, server, auth.user.id)
    if server.owner_id != auth.user.id and role.position >= actor_pos:
        raise ForbiddenError("Cannot edit a role equal to or higher than your highest role")

    if body.permissions is not None:
        if not can_grant_permissions(actor_perms, body.permissions):
            raise ForbiddenError("Cannot grant permissions you do not hold")
        role.permissions = body.permissions
    if body.name is not None and not role.is_default:
        role.name = sanitize_text(body.name, max_len=64)
    if body.color is not None:
        role.color = sanitize_text(body.color, max_len=24)

    await record_audit(db, server.id, auth.user.id, "role.update", f"Updated role '{role.name}'")
    await db.commit()
    await invalidate_server_permissions(redis, server.id)
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return serialize_role(role)


@router.delete("/roles/{role_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_role(role_id: str, auth: AuthDep, db: DbDep, redis: RedisDep) -> Response:
    role = await db.get(Role, role_id)
    if not role:
        raise NotFoundError("Role not found")
    server, _, _ = await require_server_permission(
        db, redis, role.server_id, auth.user.id, Permission.MANAGE_ROLES
    )
    if role.is_default or role.is_owner:
        raise BadRequestError("Cannot delete built-in @everyone or Owner role")
    actor_pos = await get_actor_highest_position(db, server, auth.user.id)
    if server.owner_id != auth.user.id and role.position >= actor_pos:
        raise ForbiddenError("Cannot delete a role equal to or higher than your highest role")

    name = role.name
    await db.delete(role)
    await record_audit(db, server.id, auth.user.id, "role.delete", f"Deleted role '{name}'")
    await db.commit()
    await invalidate_server_permissions(redis, server.id)
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/servers/{server_id}/members/{user_id}/roles", response_model=ServerOut)
async def assign_member_roles(
    server_id: str,
    user_id: str,
    body: AssignMemberRolesRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> ServerOut:
    server, _, actor_perms = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_ROLES
    )
    member = await db.get(ServerMember, (server_id, user_id))
    if not member:
        raise NotFoundError("Member not found")

    all_roles = {r.id: r for r in await db.scalars(select(Role).where(Role.server_id == server_id))}
    actor_pos = await get_actor_highest_position(db, server, auth.user.id)
    target_pos = await get_actor_highest_position(db, server, user_id)
    if server.owner_id != auth.user.id and user_id != auth.user.id and actor_pos <= target_pos:
        raise ForbiddenError("Cannot modify roles for a member with equal or higher role")

    current_role_ids = set(
        await db.scalars(
            select(MemberRole.role_id).where(
                MemberRole.server_id == server_id, MemberRole.user_id == user_id
            )
        )
    )

    desired: set[str] = set()
    for r in all_roles.values():
        if r.is_default:
            desired.add(r.id)
    if user_id == server.owner_id:
        for r in all_roles.values():
            if r.is_owner:
                desired.add(r.id)

    for rid in body.role_ids:
        role = all_roles.get(rid)
        if not role:
            raise BadRequestError(f"Role '{rid}' not found in server")
        if role.is_owner and user_id != server.owner_id:
            raise ForbiddenError("Cannot assign the Owner role")
        if not role.is_default and server.owner_id != auth.user.id:
            if role.position >= actor_pos:
                raise ForbiddenError(
                    "Cannot assign a role equal to or higher than your highest role"
                )
            if not can_grant_permissions(actor_perms, role.permissions):
                raise ForbiddenError("Cannot assign a role with permissions you do not hold")
        desired.add(rid)

    # Prevent non-owner actors from stripping existing roles at/above their rank or permissions
    if server.owner_id != auth.user.id:
        for existing_rid in current_role_ids:
            if existing_rid not in desired:
                existing_role = all_roles.get(existing_rid)
                if (
                    existing_role
                    and not existing_role.is_default
                    and (
                        existing_role.position >= actor_pos
                        or not can_grant_permissions(actor_perms, existing_role.permissions)
                    )
                ):
                        raise ForbiddenError(
                            "Cannot remove a role equal to or higher than your highest role"
                        )

    await db.execute(
        delete(MemberRole).where(MemberRole.server_id == server_id, MemberRole.user_id == user_id)
    )
    for rid in desired:
        db.add(MemberRole(server_id=server_id, user_id=user_id, role_id=rid))

    await record_audit(
        db,
        server.id,
        auth.user.id,
        "member.roles",
        f"Updated roles for {user_id}",
        target_id=user_id,
    )
    await db.commit()
    await invalidate_server_permissions(redis, server_id)
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return await serialize_server(db, server)

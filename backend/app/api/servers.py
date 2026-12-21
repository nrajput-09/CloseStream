from __future__ import annotations

from fastapi import APIRouter, Response, status
from sqlalchemy import delete, select

from app.core.errors import BadRequestError, ForbiddenError, NotFoundError
from app.core.ids import new_id
from app.core.permissions import Permission
from app.core.sanitize import make_initials, sanitize_text, sanitize_url
from app.db.models import (
    CustomEmoji,
    Invite,
    MemberRole,
    Role,
    Server,
    ServerMember,
    UserBadge,
)
from app.deps import AuthDep, DbDep, RedisDep
from app.realtime.bus import bus
from app.schemas.servers import (
    CreateEmojiRequest,
    CreateInviteRequest,
    CreateServerRequest,
    CustomEmojiOut,
    InviteOut,
    OnboardingRequest,
    ServerOut,
    SetNicknameRequest,
    UpdateServerRequest,
)
from app.services import server_service
from app.services.audit import record_audit
from app.services.permissions import (
    get_actor_highest_position,
    get_server_or_404,
    invalidate_server_permissions,
    require_server_member,
    require_server_permission,
)
from app.services.serializers import serialize_emoji, serialize_invite, serialize_server

router = APIRouter(tags=["servers"])


@router.get("/servers", response_model=list[ServerOut])
async def list_servers(auth: AuthDep, db: DbDep) -> list[ServerOut]:
    server_ids = list(
        await db.scalars(select(ServerMember.server_id).where(ServerMember.user_id == auth.user.id))
    )
    if not server_ids:
        return []
    servers = list(await db.scalars(select(Server).where(Server.id.in_(server_ids))))
    return [await serialize_server(db, s) for s in servers]


@router.get("/servers/discover", response_model=list[ServerOut])
async def discover_servers(auth: AuthDep, db: DbDep) -> list[ServerOut]:
    servers = list(await db.scalars(select(Server).where(Server.is_public.is_(True))))
    return [await serialize_server(db, s) for s in servers]


@router.post("/servers/{server_id}/join-public", response_model=ServerOut)
async def join_public_server(
    server_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ServerOut:
    server = await get_server_or_404(db, server_id)
    if not server.is_public:
        raise ForbiddenError("This server is invite-only")
    await server_service.ensure_member_joined(db, redis, server, auth.user.id)
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return await serialize_server(db, server)


@router.post("/servers/{server_id}/onboarding", response_model=ServerOut)
async def accept_onboarding(
    server_id: str, body: OnboardingRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ServerOut:
    server, _ = await require_server_member(db, server_id, auth.user.id)
    accepted = list(server.accepted_rules_user_ids or [])
    if auth.user.id not in accepted:
        accepted.append(auth.user.id)
        server.accepted_rules_user_ids = accepted

    # Allow picking ONLY non-privileged roles marked pickable in welcome_config
    from app.core.permissions import has_permission

    welcome_cfg = server.welcome_config or {}
    raw_pickable = welcome_cfg.get("pickableRoleIds", [])
    pickable = set(raw_pickable) if isinstance(raw_pickable, list) else set()
    if body.role_ids:
        for rid in body.role_ids:
            if rid not in pickable:
                raise ForbiddenError("Cannot self-assign unapproved roles during onboarding")
            role = await db.get(Role, rid)
            if not role or role.server_id != server.id or role.is_owner:
                raise ForbiddenError("Cannot self-assign invalid or owner roles during onboarding")
            if (
                has_permission(role.permissions, Permission.ADMINISTRATOR)
                or has_permission(role.permissions, Permission.MANAGE_SERVER)
                or has_permission(role.permissions, Permission.MANAGE_ROLES)
                or has_permission(role.permissions, Permission.MODERATE_MEMBERS)
            ):
                raise ForbiddenError("Cannot self-assign privileged roles during onboarding")
            existing = await db.get(MemberRole, (server.id, auth.user.id, rid))
            if not existing:
                db.add(MemberRole(server_id=server.id, user_id=auth.user.id, role_id=rid))
        await invalidate_server_permissions(redis, server.id)

    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return await serialize_server(db, server)


@router.post("/servers/{server_id}/boost", response_model=ServerOut)
async def boost_server(server_id: str, auth: AuthDep, db: DbDep) -> ServerOut:
    server, _ = await require_server_member(db, server_id, auth.user.id)
    boosters = list(server.boosters or [])
    server.boost_count = int(server.boost_count or 0) + 1
    if auth.user.id not in boosters:
        boosters.append(auth.user.id)
        server.boosters = boosters
    existing_badge = await db.scalar(
        select(UserBadge).where(
            UserBadge.user_id == auth.user.id, UserBadge.badge_id == "cinema-patron"
        )
    )
    if existing_badge is None:
        db.add(UserBadge(id=new_id("bdg"), user_id=auth.user.id, badge_id="cinema-patron"))
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return await serialize_server(db, server)


@router.post("/servers", response_model=ServerOut, status_code=status.HTTP_201_CREATED)
async def create_server(body: CreateServerRequest, auth: AuthDep, db: DbDep) -> ServerOut:
    server = await server_service.create_server_with_defaults(
        db,
        owner_id=auth.user.id,
        name=body.name,
        icon_url=body.icon_url,
        description=body.description,
        is_public=bool(body.is_public),
    )
    await db.commit()
    return await serialize_server(db, server)


@router.patch("/servers/{server_id}", response_model=ServerOut)
async def update_server(
    server_id: str, body: UpdateServerRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ServerOut:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_SERVER
    )
    if body.name is not None:
        clean = sanitize_text(body.name, max_len=80)
        if not clean:
            raise BadRequestError("Server name cannot be empty")
        server.name = clean
        server.initials = make_initials(clean)
    if body.icon_url is not None:
        server.icon_url = sanitize_url(body.icon_url)
    if body.banner_url is not None:
        server.banner_url = sanitize_url(body.banner_url)
    if body.description is not None:
        server.description = sanitize_text(body.description, max_len=500)
    if body.is_public is not None:
        server.is_public = body.is_public
    if body.xp_enabled is not None:
        server.xp_enabled = body.xp_enabled
    if body.collapsed_categories is not None:
        server.collapsed_categories = list(body.collapsed_categories)
    if body.welcome_config is not None:
        server.welcome_config = body.welcome_config.model_dump(by_alias=True)

    entry = await record_audit(
        db, server.id, auth.user.id, "server.update", f"Updated server '{server.name}'"
    )
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    await bus.publish_server(
        server.id, "audit.create", {"serverId": server.id, "entry": entry.model_dump(by_alias=True)}
    )
    return await serialize_server(db, server)


@router.delete("/servers/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_server(server_id: str, auth: AuthDep, db: DbDep, redis: RedisDep) -> Response:
    server = await get_server_or_404(db, server_id)
    if server.owner_id != auth.user.id:
        raise ForbiddenError("Only the server owner can delete the server")
    await db.delete(server)
    await db.commit()
    await invalidate_server_permissions(redis, server_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/servers/{server_id}/invites", response_model=InviteOut, status_code=status.HTTP_201_CREATED
)
async def create_invite(
    server_id: str, body: CreateInviteRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> InviteOut:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_SERVER
    )
    inv = await server_service.create_invite(
        db, server.id, auth.user.id, body.expires_in, body.max_uses
    )
    await record_audit(db, server.id, auth.user.id, "invite.create", f"Created invite {inv.code}")
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return serialize_invite(inv)


@router.delete("/servers/{server_id}/invites/{code}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_invite(
    server_id: str, code: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> Response:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_SERVER
    )
    inv = await db.get(Invite, code)
    if not inv or inv.server_id != server.id:
        raise NotFoundError("Invite not found")
    inv.revoked = True
    await record_audit(db, server.id, auth.user.id, "invite.revoke", f"Revoked invite {code}")
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/servers/join/{code}", response_model=ServerOut)
async def join_by_code(code: str, auth: AuthDep, db: DbDep, redis: RedisDep) -> ServerOut:
    server = await server_service.join_server_by_invite(db, redis, code, auth.user.id)
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return await serialize_server(db, server)


@router.delete("/servers/{server_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_member(
    server_id: str, user_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> Response:
    server, _ = await require_server_member(db, server_id, auth.user.id)
    if user_id == server.owner_id:
        raise ForbiddenError(
            "The server owner cannot be removed or leave without transferring ownership"
        )

    if user_id != auth.user.id:
        # Must hold MODERATE_MEMBERS or MANAGE_SERVER and outrank target
        from app.core.permissions import has_permission
        from app.services.permissions import get_effective_server_permissions

        perms = await get_effective_server_permissions(db, redis, server, auth.user.id)
        if not (
            has_permission(perms, Permission.MODERATE_MEMBERS)
            or has_permission(perms, Permission.MANAGE_SERVER)
        ):
            raise ForbiddenError("Missing permission to kick members")
        actor_pos = await get_actor_highest_position(db, server, auth.user.id)
        target_pos = await get_actor_highest_position(db, server, user_id)
        if auth.user.id != server.owner_id and actor_pos <= target_pos:
            raise ForbiddenError("Cannot kick a member with equal or higher role")

    member = await db.get(ServerMember, (server_id, user_id))
    if not member:
        raise NotFoundError("Member not found")

    await db.execute(
        delete(MemberRole).where(MemberRole.server_id == server_id, MemberRole.user_id == user_id)
    )
    await db.delete(member)
    action = "member.leave" if user_id == auth.user.id else "member.kick"
    await record_audit(
        db, server.id, auth.user.id, action, f"{action}: {user_id}", target_id=user_id
    )
    await db.commit()
    await invalidate_server_permissions(redis, server_id)
    from app.db.models import Channel
    from app.realtime.manager import manager

    srv_channels = set(await db.scalars(select(Channel.id).where(Channel.server_id == server_id)))
    manager.evict_user_from_server(user_id, server_id, srv_channels)
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.put("/servers/{server_id}/members/me/nickname", response_model=ServerOut)
async def set_nickname(
    server_id: str, body: SetNicknameRequest, auth: AuthDep, db: DbDep
) -> ServerOut:
    server, member = await require_server_member(db, server_id, auth.user.id)
    member.nickname = sanitize_text(body.nickname, max_len=48) or None
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return await serialize_server(db, server)


@router.post(
    "/servers/{server_id}/emojis",
    response_model=CustomEmojiOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_emoji(
    server_id: str, body: CreateEmojiRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> CustomEmojiOut:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_EMOJIS
    )
    safe_url = sanitize_url(body.image_url)
    if not safe_url:
        raise BadRequestError("Invalid emoji image URL")
    emoji = CustomEmoji(
        id=new_id("emj"),
        server_id=server.id,
        name=sanitize_text(body.name, max_len=40),
        image_url=safe_url,
        uploaded_by=auth.user.id,
    )
    db.add(emoji)
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return serialize_emoji(emoji)


@router.delete("/servers/{server_id}/emojis/{emoji_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_emoji(
    server_id: str, emoji_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> Response:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_EMOJIS
    )
    emoji = await db.get(CustomEmoji, emoji_id)
    if not emoji or emoji.server_id != server.id:
        raise NotFoundError("Emoji not found")
    await db.delete(emoji)
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)

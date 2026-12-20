from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Response, status
from sqlalchemy import delete, select

from app.core.errors import ForbiddenError, NotFoundError
from app.core.ids import new_id
from app.core.permissions import Permission
from app.core.sanitize import sanitize_text
from app.db.base import utcnow
from app.db.models import (
    AuditLog,
    AutomodConfig,
    MemberRole,
    Message,
    ModerationReport,
    ServerBan,
    ServerMember,
)
from app.deps import AuthDep, DbDep, RedisDep
from app.realtime.bus import bus
from app.schemas.moderation import (
    AuditLogEntryOut,
    AutomodConfigSchema,
    BanMemberRequest,
    CreateReportRequest,
    ModerationReportOut,
    ResolveReportRequest,
    ServerAnalyticsSnapshotOut,
    TimeoutMemberRequest,
)
from app.services.analytics_service import build_server_analytics
from app.services.audit import record_audit, serialize_audit_entry
from app.services.permissions import (
    get_actor_highest_position,
    invalidate_server_permissions,
    require_server_member,
    require_server_permission,
)
from app.services.serializers import serialize_report

router = APIRouter(tags=["moderation", "analytics"])


@router.get("/servers/{server_id}/audit", response_model=list[AuditLogEntryOut])
async def get_audit_logs(
    server_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> list[AuditLogEntryOut]:
    await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.VIEW_AUDIT_LOG
    )
    rows = list(
        await db.scalars(
            select(AuditLog)
            .where(AuditLog.server_id == server_id)
            .order_by(AuditLog.created_at.desc())
            .limit(200)
        )
    )
    return [serialize_audit_entry(r) for r in rows]


@router.get("/servers/{server_id}/automod", response_model=AutomodConfigSchema)
async def get_automod(
    server_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> AutomodConfigSchema:
    from app.core.permissions import has_permission
    from app.services.permissions import get_effective_server_permissions

    server, _ = await require_server_member(db, server_id, auth.user.id)
    perms = await get_effective_server_permissions(db, redis, server, auth.user.id)
    if not (
        has_permission(perms, Permission.MODERATE_MEMBERS)
        or has_permission(perms, Permission.MANAGE_SERVER)
    ):
        raise ForbiddenError("Missing permission to view automod configuration")
    cfg = await db.get(AutomodConfig, server_id)
    if cfg is None:
        return AutomodConfigSchema(server_id=server_id)
    return AutomodConfigSchema(
        server_id=cfg.server_id,
        enabled=cfg.enabled,
        blocked_words=list(cfg.blocked_words or []),
        allowed_domains=list(cfg.allowed_domains or []),
        max_mentions=cfg.max_mentions,
        spam_window_sec=cfg.spam_window_sec,
        spam_max_msgs=cfg.spam_max_msgs,
        action=cfg.action,  # type: ignore[arg-type]
        log_channel_id=cfg.log_channel_id,
    )


@router.put("/servers/{server_id}/automod", response_model=AutomodConfigSchema)
async def update_automod(
    server_id: str,
    body: AutomodConfigSchema,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> AutomodConfigSchema:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_SERVER
    )
    cfg = await db.get(AutomodConfig, server.id)
    if cfg is None:
        cfg = AutomodConfig(server_id=server.id)
        db.add(cfg)
    cfg.enabled = body.enabled
    cfg.blocked_words = [sanitize_text(w, max_len=64) for w in body.blocked_words if w.strip()]
    cfg.allowed_domains = [sanitize_text(d, max_len=128) for d in body.allowed_domains if d.strip()]
    cfg.max_mentions = body.max_mentions
    cfg.spam_window_sec = body.spam_window_sec
    cfg.spam_max_msgs = body.spam_max_msgs
    cfg.action = body.action
    cfg.log_channel_id = body.log_channel_id

    await record_audit(db, server.id, auth.user.id, "automod.update", "Updated automod configuration")
    await db.commit()
    return body


@router.post("/servers/{server_id}/members/{user_id}/timeout", status_code=status.HTTP_204_NO_CONTENT)
async def timeout_member(
    server_id: str,
    user_id: str,
    body: TimeoutMemberRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> Response:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MODERATE_MEMBERS
    )
    if user_id == server.owner_id:
        raise ForbiddenError("Cannot time out the server owner")
    member = await db.get(ServerMember, (server_id, user_id))
    if not member:
        raise NotFoundError("Member not found")
    actor_pos = await get_actor_highest_position(db, server, auth.user.id)
    target_pos = await get_actor_highest_position(db, server, user_id)
    if auth.user.id != server.owner_id and actor_pos <= target_pos:
        raise ForbiddenError("Cannot moderate a member with equal or higher role")

    member.timeout_until = utcnow() + timedelta(minutes=body.minutes)
    await record_audit(
        db,
        server.id,
        auth.user.id,
        "member.timeout",
        f"Timed out {user_id} for {body.minutes}m: {sanitize_text(body.reason, 200)}",
        target_id=user_id,
    )
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/servers/{server_id}/bans/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def ban_member(
    server_id: str,
    user_id: str,
    body: BanMemberRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> Response:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MODERATE_MEMBERS
    )
    if user_id == server.owner_id:
        raise ForbiddenError("Cannot ban the server owner")
    actor_pos = await get_actor_highest_position(db, server, auth.user.id)
    target_pos = await get_actor_highest_position(db, server, user_id)
    if auth.user.id != server.owner_id and actor_pos <= target_pos:
        raise ForbiddenError("Cannot ban a member with equal or higher role")

    existing = await db.get(ServerBan, (server_id, user_id))
    if existing is None:
        db.add(
            ServerBan(
                server_id=server_id,
                user_id=user_id,
                reason=sanitize_text(body.reason, max_len=500),
                banned_by=auth.user.id,
            )
        )
    member = await db.get(ServerMember, (server_id, user_id))
    if member:
        await db.execute(
            delete(MemberRole).where(
                MemberRole.server_id == server_id, MemberRole.user_id == user_id
            )
        )
        await db.delete(member)

    await record_audit(
        db,
        server.id,
        auth.user.id,
        "member.ban",
        f"Banned {user_id}: {sanitize_text(body.reason, 200)}",
        target_id=user_id,
    )
    await db.commit()
    await invalidate_server_permissions(redis, server_id)
    from app.db.models import Channel
    from app.realtime.manager import manager

    srv_channels = set(
        await db.scalars(select(Channel.id).where(Channel.server_id == server_id))
    )
    manager.evict_user_from_server(user_id, server_id, srv_channels)
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/servers/{server_id}/bans/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def unban_member(
    server_id: str,
    user_id: str,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> Response:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MODERATE_MEMBERS
    )
    ban = await db.get(ServerBan, (server_id, user_id))
    if ban:
        await db.delete(ban)
        await record_audit(
            db, server.id, auth.user.id, "member.unban", f"Unbanned {user_id}", target_id=user_id
        )
        await db.commit()
        await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/reports", response_model=ModerationReportOut, status_code=status.HTTP_201_CREATED)
async def create_report(
    body: CreateReportRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ModerationReportOut:
    from app.db.models import Channel
    from app.services.permissions import require_channel_permission

    await require_server_member(db, body.server_id, auth.user.id)
    ch = await db.get(Channel, body.channel_id)
    if not ch or ch.server_id != body.server_id:
        raise NotFoundError("Channel not found in this server")
    await require_channel_permission(
        db, redis, ch.id, auth.user.id, Permission.VIEW_CHANNEL
    )
    msg = await db.get(Message, body.message_id)
    if not msg or msg.channel_id != ch.id:
        raise NotFoundError("Reported message not found in this channel")
    report = ModerationReport(
        id=new_id("rep"),
        server_id=body.server_id,
        channel_id=ch.id,
        message_id=msg.id,
        message_preview=(msg.content or "")[:240],
        target_user_id=msg.author_id,
        reporter_id=auth.user.id,
        reason=sanitize_text(body.reason, max_len=500),
        status="open",
    )
    db.add(report)
    await db.commit()
    return serialize_report(report)


@router.get("/servers/{server_id}/reports", response_model=list[ModerationReportOut])
async def list_reports(
    server_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> list[ModerationReportOut]:
    await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MODERATE_MEMBERS
    )
    rows = list(
        await db.scalars(
            select(ModerationReport)
            .where(ModerationReport.server_id == server_id)
            .order_by(ModerationReport.created_at.desc())
        )
    )
    return [serialize_report(r) for r in rows]


@router.patch("/reports/{report_id}", response_model=ModerationReportOut)
async def resolve_report(
    report_id: str,
    body: ResolveReportRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> ModerationReportOut:
    report = await db.get(ModerationReport, report_id)
    if not report:
        raise NotFoundError("Report not found")
    await require_server_permission(
        db, redis, report.server_id, auth.user.id, Permission.MODERATE_MEMBERS
    )
    report.status = body.status
    await record_audit(
        db, report.server_id, auth.user.id, f"report.{body.status}", f"Report {report.id}"
    )
    await db.commit()
    return serialize_report(report)


@router.get("/servers/{server_id}/analytics", response_model=ServerAnalyticsSnapshotOut)
async def get_server_analytics(
    server_id: str, auth: AuthDep, db: DbDep
) -> ServerAnalyticsSnapshotOut:
    await require_server_member(db, server_id, auth.user.id)
    return await build_server_analytics(db, server_id)

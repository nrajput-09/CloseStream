from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.ids import new_id
from app.db.models import AuditLog
from app.schemas.moderation import AuditLogEntryOut


def serialize_audit_entry(entry: AuditLog) -> AuditLogEntryOut:
    return AuditLogEntryOut(
        id=entry.id,
        server_id=entry.server_id,
        actor_id=entry.actor_id or "system",
        target_id=entry.target_id,
        action=entry.action,
        details=entry.details,
        created_at=entry.created_at.isoformat(),
    )


async def record_audit(
    db: AsyncSession,
    server_id: str,
    actor_id: str | None,
    action: str,
    details: str,
    target_id: str | None = None,
) -> AuditLogEntryOut:
    entry = AuditLog(
        id=new_id("aud"),
        server_id=server_id,
        actor_id=actor_id,
        target_id=target_id,
        action=action[:64],
        details=details[:500],
    )
    db.add(entry)
    await db.flush()
    return serialize_audit_entry(entry)

from __future__ import annotations

from typing import Any

from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.xp import XP_COOLDOWN_SEC, calculate_level_from_xp, evaluate_xp_award
from app.db.base import utcnow
from app.db.models import Server, ServerXp
from app.schemas.auth import AwardXpResponse


async def award_server_xp(
    db: AsyncSession,
    redis: Redis[Any] | None,
    server: Server,
    user_id: str,
    requested_amount: int,
) -> AwardXpResponse:
    row = await db.get(ServerXp, (server.id, user_id))
    current_xp = row.xp if row else 0

    if not server.xp_enabled:
        return AwardXpResponse(
            awarded=False,
            xp=current_xp,
            leveled_up=False,
            new_level=calculate_level_from_xp(current_xp)[0],
        )

    on_cooldown = False
    daily_earned = 0
    if redis is not None:
        cd_key = f"xp:cd:{server.id}:{user_id}"
        daily_key = f"xp:day:{server.id}:{user_id}:{utcnow().strftime('%Y%m%d')}"
        acquired = await redis.set(cd_key, "1", ex=XP_COOLDOWN_SEC, nx=True)
        on_cooldown = not bool(acquired)
        daily_val = await redis.get(daily_key)
        daily_earned = int(daily_val) if daily_val else 0

    awarded, new_xp, leveled_up, new_level = evaluate_xp_award(
        current_xp=current_xp,
        requested_amount=requested_amount,
        daily_earned=daily_earned,
        on_cooldown=on_cooldown,
    )
    if not awarded:
        return AwardXpResponse(
            awarded=False,
            xp=current_xp,
            leveled_up=False,
            new_level=new_level,
        )

    if row is None:
        row = ServerXp(server_id=server.id, user_id=user_id, xp=new_xp, updated_at=utcnow())
        db.add(row)
    else:
        row.xp = new_xp
        row.updated_at = utcnow()
    await db.flush()

    if redis is not None:
        daily_key = f"xp:day:{server.id}:{user_id}:{utcnow().strftime('%Y%m%d')}"
        delta = new_xp - current_xp
        new_daily = await redis.incrby(daily_key, delta)
        if new_daily == delta:
            await redis.expire(daily_key, 86400 * 2)

    return AwardXpResponse(
        awarded=True,
        xp=new_xp,
        leveled_up=leveled_up,
        new_level=new_level,
    )

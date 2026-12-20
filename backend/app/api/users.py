from __future__ import annotations

from fastapi import APIRouter, Response, status
from sqlalchemy import delete, select, update

from app.core.errors import BadRequestError, UnauthorizedError
from app.core.ids import new_id
from app.core.sanitize import sanitize_text, sanitize_url
from app.core.security import hash_password, validate_password_strength, verify_password
from app.db.base import utcnow
from app.db.models import (
    PasswordResetToken,
    RecoveryCode,
    RefreshToken,
    ServerMember,
    Session,
    TotpSecret,
    User,
    UserBadge,
    UserProfile,
)
from app.deps import AuthDep, DbDep, RedisDep, enforce_rate_limit
from app.realtime.bus import bus
from app.schemas.auth import (
    AwardXpRequest,
    AwardXpResponse,
    ChangePasswordRequest,
    DeleteAccountRequest,
    UnlockBadgeRequest,
    UnlockBadgeResponse,
    UpdateMeRequest,
    UserOut,
)
from app.schemas.common import DetailResponse
from app.services.permissions import require_server_member
from app.services.serializers import serialize_user, serialize_users_bulk
from app.services.xp_service import award_server_xp

router = APIRouter(tags=["users"])


@router.get("/users", response_model=list[UserOut])
async def list_users(auth: AuthDep, db: DbDep) -> list[UserOut]:
    from sqlalchemy import or_
    from app.db.models import DMParticipant, Friendship

    uid = auth.user.id
    visible_ids: set[str] = {uid}

    server_ids = list(
        await db.scalars(select(ServerMember.server_id).where(ServerMember.user_id == uid))
    )
    if server_ids:
        visible_ids.update(
            await db.scalars(
                select(ServerMember.user_id).where(ServerMember.server_id.in_(server_ids))
            )
        )

    dm_ids = list(
        await db.scalars(
            select(DMParticipant.conversation_id).where(DMParticipant.user_id == uid)
        )
    )
    if dm_ids:
        visible_ids.update(
            await db.scalars(
                select(DMParticipant.user_id).where(DMParticipant.conversation_id.in_(dm_ids))
            )
        )

    for fr in await db.scalars(
        select(Friendship).where(
            or_(Friendship.user_low_id == uid, Friendship.user_high_id == uid)
        )
    ):
        visible_ids.add(fr.user_high_id if fr.user_low_id == uid else fr.user_low_id)

    users = list(
        await db.scalars(
            select(User)
            .where(User.id.in_(visible_ids), User.is_deleted.is_(False))
            .order_by(User.created_at.asc())
        )
    )
    return await serialize_users_bulk(db, users, viewer_user_id=uid)


@router.get("/users/me", response_model=UserOut)
async def get_me(auth: AuthDep, db: DbDep) -> UserOut:
    return await serialize_user(db, auth.user)


@router.put("/users/me", response_model=UserOut)
async def update_me(body: UpdateMeRequest, auth: AuthDep, db: DbDep) -> UserOut:
    user = auth.user
    profile = await db.get(UserProfile, user.id)
    if profile is None:
        profile = UserProfile(user_id=user.id)
        db.add(profile)

    if body.display_name is not None:
        cleaned = sanitize_text(body.display_name, max_len=64)
        if not cleaned:
            raise BadRequestError("Display name cannot be empty")
        user.display_name = cleaned
    if body.avatar_url is not None:
        user.avatar_url = sanitize_url(body.avatar_url) or ""
    if body.banner_url is not None:
        profile.banner_url = sanitize_url(body.banner_url)
    if body.bio is not None:
        profile.bio = sanitize_text(body.bio, max_len=400)
    if body.pronouns is not None:
        profile.pronouns = sanitize_text(body.pronouns, max_len=48)
    if body.presence is not None:
        user.presence = body.presence
    if body.custom_status is not None:
        user.custom_status = sanitize_text(body.custom_status, max_len=160)
    if body.rich_presence is not None:
        user.rich_presence = sanitize_text(body.rich_presence, max_len=200)

    await db.commit()

    server_ids = list(
        await db.scalars(select(ServerMember.server_id).where(ServerMember.user_id == user.id))
    )
    for sid in server_ids:
        await bus.publish_server(
            sid,
            "presence.update",
            {
                "userId": user.id,
                "presence": user.presence,
                "customStatus": user.custom_status,
                "richPresence": user.rich_presence,
            },
        )
    return await serialize_user(db, user)


@router.post("/users/me/badges", response_model=UnlockBadgeResponse)
async def unlock_badge(body: UnlockBadgeRequest, auth: AuthDep, db: DbDep) -> UnlockBadgeResponse:
    existing = await db.scalar(
        select(UserBadge).where(
            UserBadge.user_id == auth.user.id, UserBadge.badge_id == body.badge
        )
    )
    unlocked = False
    if existing is None:
        db.add(UserBadge(id=new_id("bdg"), user_id=auth.user.id, badge_id=body.badge))
        unlocked = True
        await db.commit()
    badges = list(
        await db.scalars(select(UserBadge.badge_id).where(UserBadge.user_id == auth.user.id))
    )
    return UnlockBadgeResponse(unlocked=unlocked, badges=badges)  # type: ignore[arg-type]


@router.post("/servers/{server_id}/xp", response_model=AwardXpResponse)
async def award_xp(
    server_id: str,
    body: AwardXpRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> AwardXpResponse:
    server, _ = await require_server_member(db, server_id, auth.user.id)
    res = await award_server_xp(db, redis, server, auth.user.id, body.amount)
    await db.commit()
    return res


@router.post("/users/me/password", response_model=DetailResponse)
async def change_password(
    body: ChangePasswordRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> DetailResponse:
    from app.services.auth_service import revoke_all_other_sessions

    await enforce_rate_limit(redis, f"rl:pw_chg:{auth.user.id}", limit=10, window_sec=300)
    if not verify_password(body.current_password, auth.user.password_hash):
        raise UnauthorizedError("Current password is incorrect")
    validate_password_strength(body.new_password)
    auth.user.password_hash = hash_password(body.new_password)
    await revoke_all_other_sessions(db, redis, auth.user.id, auth.session_id)
    await db.commit()
    return DetailResponse(detail="Password updated")


@router.delete("/users/me", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(
    body: DeleteAccountRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> Response:
    await enforce_rate_limit(redis, f"rl:del_acct:{auth.user.id}", limit=5, window_sec=300)
    if not verify_password(body.password, auth.user.password_hash):
        raise UnauthorizedError("Incorrect password")
    now = utcnow()
    user = auth.user
    user.is_deleted = True
    user.presence = "offline"
    user.email = f"deleted_{user.id}@deleted.local"
    user.username = f"deleted_{user.id}"[:32]
    user.display_name = "Deleted User"
    user.avatar_url = ""
    user.custom_status = ""
    user.rich_presence = None

    profile = await db.get(UserProfile, user.id)
    if profile is not None:
        profile.banner_url = None
        profile.bio = None
        profile.pronouns = None

    await db.execute(delete(TotpSecret).where(TotpSecret.user_id == user.id))
    await db.execute(delete(RecoveryCode).where(RecoveryCode.user_id == user.id))
    await db.execute(delete(PasswordResetToken).where(PasswordResetToken.user_id == user.id))

    sessions = list(await db.scalars(select(Session).where(Session.user_id == user.id)))
    for sess in sessions:
        sess.revoked_at = now
        if redis is not None:
            await redis.set(f"session:revoked:{sess.id}", "1", ex=3600)
    if sessions:
        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.session_id.in_([s.id for s in sessions]))
            .values(revoked_at=now)
        )
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

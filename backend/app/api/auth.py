from __future__ import annotations

import contextlib
import secrets

from fastapi import APIRouter, Request, Response, status
from sqlalchemy import func, select, update

from app.config import Settings
from app.core.errors import UnauthorizedError
from app.db.base import utcnow
from app.db.models import RecoveryCode, RefreshToken, Session, TotpSecret
from app.deps import (
    REFRESH_COOKIE_NAME,
    AuthDep,
    DbDep,
    RedisDep,
    SettingsDep,
    client_ip,
    enforce_rate_limit,
    verify_cookie_csrf,
)
from app.schemas.auth import (
    AuthResponse,
    DisableTwoFactorRequest,
    EnableTwoFactorRequest,
    EnableTwoFactorResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    RegisterRequest,
    ResetPasswordRequest,
    TwoFactorSetupResponse,
    TwoFactorStatusResponse,
    UserSessionOut,
    VerifyTwoFactorLoginRequest,
)
from app.schemas.common import DetailResponse
from app.services import auth_service
from app.services.email import get_email_sender

router = APIRouter(tags=["auth"])


def _set_refresh_cookie(response: Response, settings: Settings, raw_token: str) -> None:
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=raw_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        domain=settings.cookie_domain,
        path="/auth",
        max_age=settings.refresh_token_ttl_days * 86400,
    )
    # Optional double-submit CSRF token readable by client if desired
    response.set_cookie(
        key="cs_csrf",
        value=secrets.token_urlsafe(24),
        httponly=False,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
        domain=settings.cookie_domain,
        path="/",
        max_age=settings.refresh_token_ttl_days * 86400,
    )


def _clear_refresh_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path="/auth",
        domain=settings.cookie_domain,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )
    response.delete_cookie(
        key="cs_csrf",
        path="/",
        domain=settings.cookie_domain,
        secure=settings.cookie_secure,
        samesite=settings.cookie_samesite,
    )


@router.post("/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterRequest,
    request: Request,
    response: Response,
    db: DbDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> AuthResponse:
    await enforce_rate_limit(redis, f"rl:register:{client_ip(request)}", limit=10, window_sec=300)
    auth_resp, raw_refresh = await auth_service.register_user(
        db,
        settings,
        username=body.username,
        display_name=body.display_name,
        email=body.email,
        password=body.password,
        avatar_url=body.avatar_url,
        user_agent=request.headers.get("user-agent"),
        ip_address=client_ip(request),
    )
    await db.commit()
    _set_refresh_cookie(response, settings, raw_refresh)
    return auth_resp


@router.post("/auth/login", response_model=AuthResponse)
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: DbDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> AuthResponse:
    ip = client_ip(request)
    await enforce_rate_limit(redis, f"rl:login:{ip}", limit=20, window_sec=300)
    await enforce_rate_limit(
        redis, f"rl:login_email:{body.email.lower()}", limit=10, window_sec=300
    )
    auth_resp, raw_refresh = await auth_service.login_user(
        db,
        redis,
        settings,
        email=body.email,
        password=body.password,
        user_agent=request.headers.get("user-agent"),
        ip_address=ip,
    )
    await db.commit()
    if raw_refresh is not None:
        _set_refresh_cookie(response, settings, raw_refresh)
    return auth_resp


@router.post("/auth/2fa/verify-login", response_model=AuthResponse)
async def verify_2fa_login(
    body: VerifyTwoFactorLoginRequest,
    request: Request,
    response: Response,
    db: DbDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> AuthResponse:
    ip = client_ip(request)
    await enforce_rate_limit(redis, f"rl:2fa_ip:{ip}", limit=20, window_sec=300)
    await enforce_rate_limit(redis, f"rl:2fa:{body.user_id}", limit=10, window_sec=300)
    auth_resp, raw_refresh = await auth_service.verify_2fa_login(
        db,
        redis,
        settings,
        user_id=body.user_id,
        code=body.code,
        pending_token=body.pending_token,
        user_agent=request.headers.get("user-agent"),
        ip_address=ip,
    )
    await db.commit()
    _set_refresh_cookie(response, settings, raw_refresh)
    return auth_resp


@router.get("/auth/2fa/status", response_model=TwoFactorStatusResponse)
async def get_2fa_status(auth: AuthDep, db: DbDep) -> TwoFactorStatusResponse:
    row = await db.get(TotpSecret, auth.user.id)
    remaining = int(
        await db.scalar(
            select(func.count())
            .select_from(RecoveryCode)
            .where(RecoveryCode.user_id == auth.user.id, RecoveryCode.used_at.is_(None))
        )
        or 0
    )
    return TwoFactorStatusResponse(enabled=bool(row and row.enabled), recovery_remaining=remaining)


@router.post("/auth/2fa/setup", response_model=TwoFactorSetupResponse)
async def setup_2fa(auth: AuthDep, db: DbDep, settings: SettingsDep) -> TwoFactorSetupResponse:
    resp = await auth_service.setup_2fa(db, settings, auth.user)
    await db.commit()
    return resp


@router.post("/auth/2fa/enable", response_model=EnableTwoFactorResponse)
async def enable_2fa(
    body: EnableTwoFactorRequest, auth: AuthDep, db: DbDep, settings: SettingsDep
) -> EnableTwoFactorResponse:
    codes = await auth_service.enable_2fa(db, settings, auth.user, body.code)
    await db.commit()
    return EnableTwoFactorResponse(enabled=True, recovery_codes=codes)


@router.post("/auth/2fa/disable", response_model=DetailResponse)
async def disable_2fa(
    body: DisableTwoFactorRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> DetailResponse:
    await enforce_rate_limit(redis, f"rl:2fa_disable:{auth.user.id}", limit=10, window_sec=300)
    row = await db.get(TotpSecret, auth.user.id)
    if row and row.enabled:
        import pyotp

        from app.core.security import (
            decrypt_secret,
            hash_token,
            normalize_recovery_code,
            verify_password,
        )

        verified = False
        if body.password and verify_password(body.password, auth.user.password_hash):
            verified = True
        elif body.code:
            clean = normalize_recovery_code(body.code)
            secret = decrypt_secret(row.encrypted_secret, settings)
            if (
                clean.isdigit()
                and len(clean) == 6
                and pyotp.TOTP(secret).verify(clean, valid_window=1)
            ):
                verified = True
            else:
                rec = await db.scalar(
                    select(RecoveryCode)
                    .where(
                        RecoveryCode.user_id == auth.user.id,
                        RecoveryCode.code_hash == hash_token(clean),
                        RecoveryCode.used_at.is_(None),
                    )
                    .with_for_update()
                )
                if rec is not None:
                    verified = True
        if not verified:
            raise UnauthorizedError("Current password or valid 2FA code is required to disable 2FA")
    if row:
        await db.delete(row)
    old_codes = list(
        await db.scalars(select(RecoveryCode).where(RecoveryCode.user_id == auth.user.id))
    )
    for rc in old_codes:
        await db.delete(rc)
    await db.commit()
    return DetailResponse(detail="Two-factor authentication disabled")


@router.get("/sessions", response_model=list[UserSessionOut])
async def list_sessions(auth: AuthDep, db: DbDep) -> list[UserSessionOut]:
    return await auth_service.list_user_sessions(db, auth.user.id, auth.session_id)


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session(session_id: str, auth: AuthDep, db: DbDep, redis: RedisDep) -> Response:
    await auth_service.revoke_session_by_id(db, redis, auth.user.id, session_id)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/sessions/revoke-others", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_others(auth: AuthDep, db: DbDep, redis: RedisDep) -> Response:
    await auth_service.revoke_all_other_sessions(db, redis, auth.user.id, auth.session_id)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/auth/refresh", response_model=AuthResponse)
async def refresh(
    request: Request,
    response: Response,
    db: DbDep,
    settings: SettingsDep,
) -> AuthResponse:
    verify_cookie_csrf(request, settings)
    raw = request.cookies.get(REFRESH_COOKIE_NAME)
    if not raw:
        raise UnauthorizedError("Missing refresh cookie")
    auth_resp, new_raw = await auth_service.rotate_refresh_token(db, settings, raw)
    await db.commit()
    _set_refresh_cookie(response, settings, new_raw)
    return auth_resp


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    db: DbDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> Response:
    verify_cookie_csrf(request, settings)
    now = utcnow()
    revoked_any = False

    # Revoke the session referenced by the refresh cookie (if present)
    raw = request.cookies.get(REFRESH_COOKIE_NAME)
    if raw:
        from app.core.security import hash_token

        rt = await db.scalar(select(RefreshToken).where(RefreshToken.token_hash == hash_token(raw)))
        if rt:
            await db.execute(
                update(Session).where(Session.family_id == rt.family_id).values(revoked_at=now)
            )
            await db.execute(
                update(RefreshToken)
                .where(RefreshToken.family_id == rt.family_id)
                .values(revoked_at=now)
            )
            if redis is not None:
                await redis.set(f"session:revoked:{rt.session_id}", "1", ex=3600)
            revoked_any = True

    # Also revoke the session referenced by the Authorization Bearer token (if present)
    auth_header = request.headers.get("authorization", "")
    if auth_header.startswith("Bearer "):
        from app.core.security import decode_access_token

        raw_access = auth_header[7:].strip()
        if raw_access:
            with contextlib.suppress(Exception):
                claims = decode_access_token(raw_access, settings)
                bearer_sid = str(claims.get("sid", ""))
                if bearer_sid:
                    await db.execute(
                        update(Session)
                        .where(Session.id == bearer_sid, Session.revoked_at.is_(None))
                        .values(revoked_at=now)
                    )
                    await db.execute(
                        update(RefreshToken)
                        .where(
                            RefreshToken.session_id == bearer_sid, RefreshToken.revoked_at.is_(None)
                        )
                        .values(revoked_at=now)
                    )
                    if redis is not None:
                        await redis.set(f"session:revoked:{bearer_sid}", "1", ex=3600)
                    revoked_any = True

    if revoked_any:
        await db.commit()
    _clear_refresh_cookie(response, settings)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/auth/forgot-password", response_model=ForgotPasswordResponse)
async def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    db: DbDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> ForgotPasswordResponse:
    await enforce_rate_limit(redis, f"rl:forgot:{client_ip(request)}", limit=8, window_sec=300)
    raw_token = await auth_service.create_password_reset(db, settings, body.email)
    await db.commit()
    if raw_token:
        reset_url = f"{settings.public_app_url.rstrip('/')}/reset-password?token={raw_token}"
        await get_email_sender(settings).send_password_reset(body.email, reset_url)
    return ForgotPasswordResponse(
        detail="Reset instructions sent if account exists",
        preview_token=raw_token if settings.env == "development" else None,
    )


@router.post("/auth/reset-password", response_model=DetailResponse)
async def reset_password(
    body: ResetPasswordRequest,
    request: Request,
    db: DbDep,
    redis: RedisDep,
) -> DetailResponse:
    await enforce_rate_limit(redis, f"rl:reset:{client_ip(request)}", limit=10, window_sec=300)
    await auth_service.reset_password_with_token(db, redis, body.token, body.new_password)
    await db.commit()
    return DetailResponse(detail="Password updated")

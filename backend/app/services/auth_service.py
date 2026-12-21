from __future__ import annotations

import hashlib
import secrets
from datetime import timedelta
from typing import Any

import pyotp
from redis.asyncio import Redis
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.core.errors import BadRequestError, ConflictError, UnauthorizedError
from app.core.ids import new_id, new_opaque_token
from app.core.security import (
    constant_time_equals,
    create_access_token,
    create_pending_2fa_token,
    decode_pending_2fa_token,
    decrypt_secret,
    encrypt_secret,
    generate_recovery_codes,
    hash_password,
    hash_token,
    normalize_recovery_code,
    validate_password_strength,
    verify_password,
)
from app.db.base import utcnow
from app.db.models import (
    PasswordResetToken,
    RecoveryCode,
    RefreshToken,
    Session,
    TotpSecret,
    User,
    UserProfile,
)
from app.schemas.auth import (
    AuthResponse,
    TwoFactorSetupResponse,
    UserSessionOut,
)
from app.services.serializers import serialize_user

_DUMMY_HASH = hash_password("CloseStream-Dummy-Password-Check-1!")


def _parse_ua(ua: str | None) -> tuple[str, str]:
    if not ua:
        return "Desktop", "Browser"
    u = ua.lower()
    if "iphone" in u or "ios" in u:
        device = "iPhone"
    elif "android" in u:
        device = "Android"
    elif "mac os" in u or "macintosh" in u:
        device = "Mac"
    elif "windows" in u:
        device = "Windows PC"
    elif "linux" in u:
        device = "Linux"
    else:
        device = "Device"

    if "edg/" in u:
        browser = "Edge"
    elif "firefox/" in u:
        browser = "Firefox"
    elif "chrome/" in u:
        browser = "Chrome"
    elif "safari/" in u:
        browser = "Safari"
    else:
        browser = "Browser"
    return device, browser


async def _issue_session_and_tokens(
    db: AsyncSession,
    settings: Settings,
    user: User,
    user_agent: str | None,
    ip_address: str | None,
) -> tuple[str, str, Session]:
    now = utcnow()
    family_id = new_id("fam")
    session_id = new_id("ses")
    device, browser = _parse_ua(user_agent)
    expires_at = now + timedelta(days=settings.refresh_token_ttl_days)

    sess = Session(
        id=session_id,
        user_id=user.id,
        family_id=family_id,
        device=device,
        browser=browser,
        location="Local" if ip_address in (None, "127.0.0.1", "::1") else "Web",
        ip_address=ip_address,
        user_agent=user_agent[:512] if user_agent else None,
        last_seen_at=now,
        expires_at=expires_at,
    )
    db.add(sess)
    await db.flush()

    raw_refresh = new_opaque_token(48)
    db.add(
        RefreshToken(
            id=new_id("rtk"),
            session_id=session_id,
            family_id=family_id,
            token_hash=hash_token(raw_refresh),
            expires_at=expires_at,
        )
    )
    await db.flush()

    access_token = create_access_token(
        user_id=user.id,
        session_id=session_id,
        settings=settings,
    )
    return access_token, raw_refresh, sess


async def register_user(
    db: AsyncSession,
    settings: Settings,
    username: str,
    display_name: str,
    email: str,
    password: str,
    avatar_url: str | None,
    user_agent: str | None,
    ip_address: str | None,
) -> tuple[AuthResponse, str]:
    validate_password_strength(password)

    clean_email = email.strip().lower()
    clean_username = username.strip().lower()

    existing_email = await db.scalar(select(User.id).where(User.email == clean_email))
    if existing_email:
        raise ConflictError("An account with this email already exists")
    existing_username = await db.scalar(select(User.id).where(User.username == clean_username))
    if existing_username:
        raise ConflictError("Username is already taken")

    user = User(
        id=new_id("usr"),
        username=clean_username,
        display_name=display_name.strip(),
        email=clean_email,
        password_hash=hash_password(password),
        avatar_url=(avatar_url or "").strip(),
        presence="online",
        custom_status="",
    )
    db.add(user)
    db.add(UserProfile(user_id=user.id, name_color="amber"))
    await db.flush()

    access_token, raw_refresh, _ = await _issue_session_and_tokens(
        db, settings, user, user_agent, ip_address
    )
    user_out = await serialize_user(db, user)
    return AuthResponse(access_token=access_token, user=user_out), raw_refresh


async def login_user(
    db: AsyncSession,
    redis: Redis[Any] | None,
    settings: Settings,
    email: str,
    password: str,
    user_agent: str | None,
    ip_address: str | None,
) -> tuple[AuthResponse, str | None]:
    clean_email = email.strip().lower()
    user = await db.scalar(
        select(User).where(User.email == clean_email, User.is_deleted.is_(False))
    )

    if user is None:
        # Constant-time dummy verify prevents email enumeration via timing
        verify_password(password, _DUMMY_HASH)
        raise UnauthorizedError("Invalid email or password")

    if not verify_password(password, user.password_hash):
        raise UnauthorizedError("Invalid email or password")

    totp = await db.get(TotpSecret, user.id)
    if totp is not None and totp.enabled:
        pending_tok = create_pending_2fa_token(
            user_id=user.id,
            settings=settings,
        )
        if redis is not None:
            await redis.set(
                f"2fa:pending:{user.id}",
                hash_token(pending_tok),
                ex=settings.pending_2fa_ttl_min * 60,
            )
        user_out = await serialize_user(db, user)
        return (
            AuthResponse(
                access_token="",
                user=user_out,
                requires_2fa=True,
                pending_2fa_user_id=user.id,
                pending_token=pending_tok,
            ),
            None,
        )

    access_token, raw_refresh, _ = await _issue_session_and_tokens(
        db, settings, user, user_agent, ip_address
    )
    user_out = await serialize_user(db, user)
    return AuthResponse(access_token=access_token, user=user_out), raw_refresh


async def verify_2fa_login(
    db: AsyncSession,
    redis: Redis[Any] | None,
    settings: Settings,
    user_id: str,
    code: str,
    pending_token: str,
    user_agent: str | None,
    ip_address: str | None,
) -> tuple[AuthResponse, str]:
    token_uid = decode_pending_2fa_token(pending_token, settings)
    if not constant_time_equals(token_uid, user_id):
        raise UnauthorizedError("Invalid two-factor challenge")

    if redis is not None:
        pending_hash = await redis.get(f"2fa:pending:{user_id}")
        if not pending_hash or not constant_time_equals(
            str(pending_hash), hash_token(pending_token)
        ):
            raise UnauthorizedError("Two-factor challenge expired; sign in again")
    elif settings.is_production:
        raise UnauthorizedError("Two-factor verification temporarily unavailable")

    user = await db.get(User, user_id)
    if not user or user.is_deleted:
        raise UnauthorizedError("Invalid two-factor challenge")

    totp_row = await db.get(TotpSecret, user.id)
    if not totp_row or not totp_row.enabled:
        raise UnauthorizedError("Two-factor authentication is not enabled")

    clean_code = normalize_recovery_code(code)
    secret = decrypt_secret(totp_row.encrypted_secret, settings)
    totp = pyotp.TOTP(secret)

    verified = False
    if clean_code.isdigit() and len(clean_code) == 6 and totp.verify(clean_code, valid_window=1):
        verified = True
    else:
        # Lock row to prevent parallel recovery-code reuse
        code_digest = hash_token(clean_code)
        rec = await db.scalar(
            select(RecoveryCode)
            .where(
                RecoveryCode.user_id == user.id,
                RecoveryCode.code_hash == code_digest,
                RecoveryCode.used_at.is_(None),
            )
            .with_for_update()
        )
        if rec is not None:
            rec.used_at = utcnow()
            verified = True

    if not verified:
        raise UnauthorizedError("Invalid verification code")

    if redis is not None:
        await redis.delete(f"2fa:pending:{user_id}")

    access_token, raw_refresh, _ = await _issue_session_and_tokens(
        db, settings, user, user_agent, ip_address
    )
    user_out = await serialize_user(db, user)
    return AuthResponse(access_token=access_token, user=user_out), raw_refresh


async def setup_2fa(db: AsyncSession, settings: Settings, user: User) -> TwoFactorSetupResponse:
    existing = await db.get(TotpSecret, user.id)
    if existing and existing.enabled:
        raise ConflictError(
            "Two-factor authentication is already enabled. Disable it first with re-authentication."
        )

    secret = pyotp.random_base32()
    enc = encrypt_secret(secret, settings)
    if existing:
        existing.encrypted_secret = enc
        existing.enabled = False
        existing.enabled_at = None
    else:
        db.add(TotpSecret(user_id=user.id, encrypted_secret=enc, enabled=False))

    # Replace recovery codes on new setup
    old_codes = list(await db.scalars(select(RecoveryCode).where(RecoveryCode.user_id == user.id)))
    for row in old_codes:
        await db.delete(row)

    plain_codes = generate_recovery_codes(8)
    for rc in plain_codes:
        db.add(RecoveryCode(id=new_id("rc"), user_id=user.id, code_hash=hash_token(rc.upper())))

    await db.flush()
    uri = pyotp.TOTP(secret).provisioning_uri(name=user.email, issuer_name="CloseStream")
    return TwoFactorSetupResponse(secret=secret, otpauth_uri=uri, recovery_codes=plain_codes)


async def enable_2fa(db: AsyncSession, settings: Settings, user: User, code: str) -> list[str]:
    totp_row = await db.get(TotpSecret, user.id)
    if not totp_row:
        raise BadRequestError("Start 2FA setup first")
    if totp_row.enabled:
        raise BadRequestError("Two-factor authentication is already enabled")

    secret = decrypt_secret(totp_row.encrypted_secret, settings)
    if not pyotp.TOTP(secret).verify(code.strip(), valid_window=1):
        raise BadRequestError("Invalid 6-digit verification code")

    totp_row.enabled = True
    totp_row.enabled_at = utcnow()

    old_codes = list(await db.scalars(select(RecoveryCode).where(RecoveryCode.user_id == user.id)))
    for row in old_codes:
        await db.delete(row)

    plain_codes = generate_recovery_codes(8)
    for rc in plain_codes:
        db.add(RecoveryCode(id=new_id("rc"), user_id=user.id, code_hash=hash_token(rc.upper())))

    await db.flush()
    return plain_codes


async def rotate_refresh_token(
    db: AsyncSession,
    settings: Settings,
    raw_token: str,
) -> tuple[AuthResponse, str]:
    now = utcnow()
    token_hash = hash_token(raw_token)
    rt = await db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == token_hash).with_for_update()
    )
    if rt is None:
        raise UnauthorizedError("Invalid refresh token")

    # Reuse detection: if already consumed or revoked, revoke entire family!
    if rt.consumed_at is not None or rt.revoked_at is not None:
        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.family_id == rt.family_id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        await db.execute(
            update(Session)
            .where(Session.family_id == rt.family_id, Session.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        await db.commit()
        raise UnauthorizedError("Refresh token reuse detected; session revoked")

    if rt.expires_at < now:
        raise UnauthorizedError("Refresh token expired")

    sess = await db.get(Session, rt.session_id)
    if not sess or sess.revoked_at is not None or sess.expires_at < now:
        raise UnauthorizedError("Session expired or revoked")

    user = await db.get(User, sess.user_id)
    if not user or user.is_deleted:
        raise UnauthorizedError("Account unavailable")

    rt.consumed_at = now
    new_expires = now + timedelta(days=settings.refresh_token_ttl_days)
    sess.last_seen_at = now
    sess.expires_at = new_expires

    new_raw = new_opaque_token(48)
    db.add(
        RefreshToken(
            id=new_id("rtk"),
            session_id=sess.id,
            family_id=sess.family_id,
            token_hash=hash_token(new_raw),
            expires_at=new_expires,
        )
    )
    await db.flush()

    access_token = create_access_token(
        user_id=user.id,
        session_id=sess.id,
        settings=settings,
    )
    user_out = await serialize_user(db, user)
    return AuthResponse(access_token=access_token, user=user_out), new_raw


async def revoke_session_by_id(
    db: AsyncSession, redis: Redis[Any] | None, user_id: str, session_id: str
) -> None:
    sess = await db.get(Session, session_id)
    if not sess or sess.user_id != user_id:
        raise BadRequestError("Session not found")
    now = utcnow()
    sess.revoked_at = now
    await db.execute(
        update(RefreshToken)
        .where(RefreshToken.session_id == session_id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    if redis is not None:
        await redis.set(f"session:revoked:{session_id}", "1", ex=3600)


async def revoke_all_other_sessions(
    db: AsyncSession, redis: Redis[Any] | None, user_id: str, current_session_id: str
) -> None:
    now = utcnow()
    sessions = list(
        await db.scalars(
            select(Session).where(
                Session.user_id == user_id,
                Session.id != current_session_id,
                Session.revoked_at.is_(None),
            )
        )
    )
    for sess in sessions:
        sess.revoked_at = now
        if redis is not None:
            await redis.set(f"session:revoked:{sess.id}", "1", ex=3600)
    if sessions:
        ids = [s.id for s in sessions]
        await db.execute(
            update(RefreshToken)
            .where(RefreshToken.session_id.in_(ids), RefreshToken.revoked_at.is_(None))
            .values(revoked_at=now)
        )


async def list_user_sessions(
    db: AsyncSession, user_id: str, current_session_id: str
) -> list[UserSessionOut]:
    rows = list(
        await db.scalars(
            select(Session)
            .where(Session.user_id == user_id, Session.revoked_at.is_(None))
            .order_by(Session.last_seen_at.desc())
        )
    )
    return [
        UserSessionOut(
            id=s.id,
            user_id=s.user_id,
            device=s.device,
            browser=s.browser,
            location=s.location,
            last_seen_at=s.last_seen_at.isoformat(),
            current=(s.id == current_session_id) or None,
        )
        for s in rows
    ]


async def create_password_reset(db: AsyncSession, settings: Settings, email: str) -> str | None:
    clean_email = email.strip().lower()
    user = await db.scalar(
        select(User).where(User.email == clean_email, User.is_deleted.is_(False))
    )
    if not user:
        # Constant-time jitter
        _ = hashlib.sha256(secrets.token_bytes(16)).hexdigest()
        return None
    raw = new_opaque_token(32)
    db.add(
        PasswordResetToken(
            id=new_id("rst"),
            user_id=user.id,
            token_hash=hash_token(raw),
            expires_at=utcnow() + timedelta(minutes=settings.password_reset_ttl_min),
        )
    )
    await db.flush()
    return raw


async def reset_password_with_token(
    db: AsyncSession, redis: Redis[Any] | None, raw_token: str, new_password: str
) -> None:
    validate_password_strength(new_password)
    now = utcnow()
    row = await db.scalar(
        select(PasswordResetToken)
        .where(PasswordResetToken.token_hash == hash_token(raw_token))
        .with_for_update()
    )
    if not row or row.used_at is not None or row.expires_at < now:
        raise BadRequestError("Reset token is invalid or expired")

    user = await db.get(User, row.user_id)
    if not user or user.is_deleted:
        raise BadRequestError("Account unavailable")

    user.password_hash = hash_password(new_password)
    row.used_at = now

    # Revoke all active sessions on password reset
    sessions = list(
        await db.scalars(
            select(Session).where(Session.user_id == user.id, Session.revoked_at.is_(None))
        )
    )
    for sess in sessions:
        sess.revoked_at = now
        if redis is not None:
            await redis.set(f"session:revoked:{sess.id}", "1", ex=3600)
    await db.execute(
        update(RefreshToken)
        .where(
            RefreshToken.session_id.in_([s.id for s in sessions]),
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=now)
    ) if sessions else None

from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from cryptography.fernet import Fernet, InvalidToken

from app.config import Settings
from app.core.errors import BadRequestError, UnauthorizedError

_hasher = PasswordHasher(time_cost=2, memory_cost=65536, parallelism=2)

# Top common passwords rejected even if they meet length criteria
_COMMON_PASSWORDS = frozenset(
    {
        "password",
        "password1",
        "password123",
        "12345678",
        "123456789",
        "1234567890",
        "qwerty123",
        "qwertyuiop",
        "letmein123",
        "admin123",
        "welcome1",
        "welcome123",
        "iloveyou",
        "monkey123",
        "dragon123",
        "football",
        "baseball",
        "sunshine",
        "princess",
        "abc12345",
        "passw0rd",
        "trustno1",
        "changeme",
    }
)


def validate_password_strength(password: str) -> None:
    if len(password) < 8:
        raise BadRequestError("Password must be at least 8 characters long")
    if len(password) > 128:
        raise BadRequestError("Password must be at most 128 characters long")
    if password.strip().lower() in _COMMON_PASSWORDS:
        raise BadRequestError("That password is too common. Please choose a stronger password.")


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return _hasher.verify(hashed, plain)
    except (VerifyMismatchError, InvalidHashError):
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def create_access_token(user_id: str, session_id: str, settings: Settings) -> str:
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": user_id,
        "sid": session_id,
        "typ": "access",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.access_token_ttl_min)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def create_pending_2fa_token(user_id: str, settings: Settings) -> str:
    now = datetime.now(UTC)
    payload: dict[str, Any] = {
        "sub": user_id,
        "typ": "pending_2fa",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.pending_2fa_ttl_min)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str, settings: Settings) -> dict[str, Any]:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "sid", "exp", "typ"]},
        )
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("Invalid or expired access token") from exc
    if payload.get("typ") != "access":
        raise UnauthorizedError("Invalid token type")
    return dict(payload)


def decode_pending_2fa_token(token: str, settings: Settings) -> str:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "typ"]},
        )
    except jwt.PyJWTError as exc:
        raise UnauthorizedError("2FA verification window expired") from exc
    if payload.get("typ") != "pending_2fa":
        raise UnauthorizedError("Invalid token type")
    return str(payload["sub"])


def _get_fernet(settings: Settings) -> Fernet:
    return Fernet(settings.totp_encryption_key.encode("utf-8"))


def encrypt_secret(plaintext: str, settings: Settings) -> str:
    return _get_fernet(settings).encrypt(plaintext.encode("utf-8")).decode("utf-8")


def decrypt_secret(ciphertext: str, settings: Settings) -> str:
    try:
        return _get_fernet(settings).decrypt(ciphertext.encode("utf-8")).decode("utf-8")
    except InvalidToken as exc:
        raise UnauthorizedError("Could not decrypt stored secret") from exc


def generate_recovery_codes(count: int = 8) -> list[str]:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    codes: list[str] = []
    for _ in range(count):
        left = "".join(secrets.choice(alphabet) for _ in range(4))
        right = "".join(secrets.choice(alphabet) for _ in range(4))
        codes.append(f"{left}-{right}")
    return codes


def normalize_recovery_code(code: str) -> str:
    return code.strip().upper().replace(" ", "")

from __future__ import annotations

import os
import secrets
import threading
import time

# Crockford Base32 alphabet for sortable ULIDs (no ambiguous I, L, O, U)
_ENCODING = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
_lock = threading.Lock()
_last_ms = 0
_last_rand = 0


def _encode_base32(value: int, length: int) -> str:
    chars = ["0"] * length
    for i in range(length - 1, -1, -1):
        chars[i] = _ENCODING[value & 0x1F]
        value >>= 5
    return "".join(chars)


def new_ulid() -> str:
    """Generate a monotonic 26-char Crockford ULID so string sorting matches creation time."""
    global _last_ms, _last_rand
    with _lock:
        now_ms = int(time.time() * 1000)
        if now_ms == _last_ms:
            _last_rand = (_last_rand + 1) & ((1 << 80) - 1)
        else:
            _last_ms = now_ms
            _last_rand = int.from_bytes(os.urandom(10), "big")
        return f"{_encode_base32(now_ms, 10)}{_encode_base32(_last_rand, 16)}"


def new_id(prefix: str = "") -> str:
    uid = new_ulid()
    return f"{prefix}_{uid}" if prefix else uid


def new_invite_code(length: int = 8) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(length))


def new_opaque_token(nbytes: int = 32) -> str:
    return secrets.token_urlsafe(nbytes)

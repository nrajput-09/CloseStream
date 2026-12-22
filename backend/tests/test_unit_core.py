from __future__ import annotations

import time
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from cryptography.fernet import Fernet

from app.core.errors import BadRequestError
from app.core.pagination import build_message_page, clamp_limit
from app.core.permissions import (
    DEFAULT_MEMBER_PERMISSIONS,
    OverrideSnap,
    Permission,
    RoleSnap,
    can_grant_permissions,
    compute_base_permissions,
    compute_channel_permissions,
    has_permission,
)
from app.core.rate_limit import check_memory_window
from app.core.sanitize import extract_first_url, extract_mentions, sanitize_text, sanitize_url
from app.core.security import (
    constant_time_equals,
    create_access_token,
    decode_access_token,
    decrypt_secret,
    encrypt_secret,
    generate_recovery_codes,
    hash_password,
    hash_token,
    validate_password_strength,
    verify_password,
)
from app.core.xp import XP_DAILY_CAP, calculate_level_from_xp, evaluate_xp_award
from app.realtime.watch_party import (
    apply_watch_transition,
    get_watch_state,
    compute_current_position,
    promote_next_host,
)
from app.services.automod import evaluate_automod_text


def test_permission_bit_values_match_frontend() -> None:
    assert Permission.ADMINISTRATOR == 1 << 0
    assert Permission.MANAGE_SERVER == 1 << 1
    assert Permission.MANAGE_ROLES == 1 << 2
    assert Permission.MANAGE_CHANNELS == 1 << 3
    assert Permission.VIEW_CHANNEL == 1 << 4
    assert Permission.SEND_MESSAGES == 1 << 5
    assert Permission.CONNECT_VOICE == 1 << 6
    assert Permission.MANAGE_EVENTS == 1 << 7
    assert Permission.MANAGE_EMOJIS == 1 << 8
    assert Permission.USE_SOUNDBOARD == 1 << 9
    assert Permission.MODERATE_MEMBERS == 1 << 10
    assert Permission.VIEW_AUDIT_LOG == 1 << 11
    assert Permission.MANAGE_MESSAGES == 1 << 12
    assert Permission.MENTION_EVERYONE == 1 << 13
    assert Permission.ADD_REACTIONS == 1 << 14
    assert Permission.ATTACH_FILES == 1 << 15
    assert Permission.SPEAK_IN_STAGE == 1 << 16

    expected_default = (
        Permission.VIEW_CHANNEL
        | Permission.SEND_MESSAGES
        | Permission.CONNECT_VOICE
        | Permission.USE_SOUNDBOARD
        | Permission.MENTION_EVERYONE
        | Permission.ADD_REACTIONS
        | Permission.ATTACH_FILES
        | Permission.SPEAK_IN_STAGE
    )
    assert DEFAULT_MEMBER_PERMISSIONS == expected_default


def test_channel_overrides_and_admin_bypass() -> None:
    everyone = RoleSnap(id="r_all", permissions=int(DEFAULT_MEMBER_PERMISSIONS), position=0, is_default=True)
    mod = RoleSnap(id="r_mod", permissions=int(Permission.ADMINISTRATOR), position=50)
    deny_send = OverrideSnap(role_id="r_all", allow=0, deny=int(Permission.SEND_MESSAGES))

    member_perms = compute_channel_permissions("u2", "u1", ["r_all"], [everyone, mod], [deny_send])
    assert has_permission(member_perms, Permission.VIEW_CHANNEL)
    assert not has_permission(member_perms, Permission.SEND_MESSAGES)

    admin_perms = compute_channel_permissions("u2", "u1", ["r_all", "r_mod"], [everyone, mod], [deny_send])
    assert has_permission(admin_perms, Permission.SEND_MESSAGES)

    base = compute_base_permissions("u2", "u1", [], [everyone])
    assert has_permission(base, Permission.VIEW_CHANNEL)


def test_anti_escalation_grant_check() -> None:
    actor = int(Permission.MANAGE_ROLES | Permission.MANAGE_CHANNELS | Permission.VIEW_CHANNEL)
    assert can_grant_permissions(actor, int(Permission.MANAGE_CHANNELS))
    assert not can_grant_permissions(actor, int(Permission.ADMINISTRATOR))
    assert not can_grant_permissions(actor, int(Permission.MODERATE_MEMBERS))


def test_pagination_chronological_order() -> None:
    rows_desc = [SimpleNamespace(id=f"m{i}") for i in range(10, 0, -1)]
    page = build_message_page(rows_desc, limit=5)
    assert [r.id for r in page.items] == ["m6", "m7", "m8", "m9", "m10"]
    assert page.has_more is True
    assert page.next_cursor == "m6"
    assert clamp_limit(500) == 100
    assert clamp_limit(-1) == 50


def test_rate_limit_memory_window() -> None:
    buckets: dict[str, list[float]] = {}
    allowed1, _ = check_memory_window(buckets, "u1", limit=2, window_sec=10, now=100.0)
    allowed2, _ = check_memory_window(buckets, "u1", limit=2, window_sec=10, now=101.0)
    allowed3, retry = check_memory_window(buckets, "u1", limit=2, window_sec=10, now=102.0)
    allowed4, _ = check_memory_window(buckets, "u1", limit=2, window_sec=10, now=111.0)
    assert (allowed1, allowed2, allowed3, allowed4) == (True, True, False, True)
    assert retry >= 1


def test_security_helpers_crypto_and_jwt() -> None:
    h = hash_password("Strong-Cinema-Pass-2026!")
    assert verify_password("Strong-Cinema-Pass-2026!", h)
    assert not verify_password("Wrong-Password", h)
    with pytest.raises(BadRequestError):
        validate_password_strength("password123")
    validate_password_strength("Str0ng!UniquePass#99")

    fake_settings = SimpleNamespace(
        jwt_secret="x" * 40,
        jwt_algorithm="HS256",
        access_token_ttl_min=15,
        pending_2fa_ttl_min=5,
        totp_encryption_key=Fernet.generate_key().decode(),
    )
    enc = encrypt_secret("JBSWY3DPEHPK3PXP", fake_settings)  # type: ignore[arg-type]
    assert enc != "JBSWY3DPEHPK3PXP"
    assert decrypt_secret(enc, fake_settings) == "JBSWY3DPEHPK3PXP"  # type: ignore[arg-type]

    codes = generate_recovery_codes(8)
    assert len(codes) == 8
    assert constant_time_equals(hash_token("abc"), hash_token("abc"))

    tok = create_access_token("u_1", "s_1", fake_settings)  # type: ignore[arg-type]
    claims = decode_access_token(tok, fake_settings)  # type: ignore[arg-type]
    assert claims["sub"] == "u_1"
    assert claims["sid"] == "s_1"


def test_sanitize_and_mentions() -> None:
    assert sanitize_url("javascript:alert(1)") is None
    assert sanitize_url("https://example.com/poster.jpg") == "https://example.com/poster.jpg"
    assert sanitize_text("hello\x00world") == "helloworld"
    assert extract_mentions("hi @aarav and @mia @everyone") == ["aarav", "mia", "everyone"]
    assert extract_first_url("watch https://example.com/film now") == "https://example.com/film"


def test_xp_cooldown_and_daily_cap() -> None:
    lvl1 = calculate_level_from_xp(0)[0]
    awarded, new_xp, _, _ = evaluate_xp_award(0, 20, daily_earned=0, on_cooldown=False)
    assert awarded and new_xp == 20 and lvl1 == 1
    assert not evaluate_xp_award(20, 20, daily_earned=20, on_cooldown=True)[0]
    assert not evaluate_xp_award(100, 20, daily_earned=XP_DAILY_CAP, on_cooldown=False)[0]


def test_watch_party_state_machine_and_host_promotion() -> None:
    now = int(time.time() * 1000)
    initial = {
        "hostUserId": "u1",
        "hostOnlyControls": True,
        "isPlaying": False,
        "positionSec": 30.0,
        "durationSec": 600.0,
        "seq": 1,
        "updatedAtMs": now,
        "viewerIds": ["u1", "u2", "u3"],
    }
    ok_denied, _ = apply_watch_transition(initial, "play", actor_user_id="u2", now_ms=now + 1000)
    assert not ok_denied

    ok_play, playing = apply_watch_transition(initial, "play", actor_user_id="u1", now_ms=now + 1000)
    assert ok_play and playing["seq"] == 2 and playing["isPlaying"] is True
    assert abs(compute_current_position(playing, now_ms=now + 11000) - 40.0) < 0.01

    promoted = promote_next_host(playing, "u1")
    assert promoted["hostUserId"] == "u2"
    assert promoted["viewerIds"] == ["u2", "u3"]


@pytest.mark.asyncio
async def test_late_join_watch_state_does_not_double_count_time(monkeypatch: pytest.MonkeyPatch) -> None:
    redis = AsyncMock()
    redis.get.return_value = json.dumps({"positionSec": 10, "isPlaying": True, "updatedAtMs": 1000})
    monkeypatch.setattr("app.realtime.watch_party._now_ms", lambda: 6000)
    state = await get_watch_state(redis, "channel")
    assert state is not None
    assert state["positionSec"] == 15
    assert state["updatedAtMs"] == 6000
    assert compute_current_position(state, now_ms=7000) == 16


def test_automod_filters() -> None:
    cfg = SimpleNamespace(
        enabled=True,
        blocked_words=["spoiler"],
        allowed_domains=["example.com"],
        max_mentions=2,
        action="delete",
    )
    assert not evaluate_automod_text(cfg, "huge spoiler here", 0).allowed  # type: ignore[arg-type]
    assert not evaluate_automod_text(cfg, "check https://evil.test/x", 0).allowed  # type: ignore[arg-type]
    assert not evaluate_automod_text(cfg, "pinging everyone", 4).allowed  # type: ignore[arg-type]
    assert evaluate_automod_text(cfg, "nice film https://example.com/a", 1).allowed  # type: ignore[arg-type]

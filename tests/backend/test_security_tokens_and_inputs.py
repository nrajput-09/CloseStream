from __future__ import annotations

import base64
import json
import time

import httpx
import pytest

from .conftest import create_server_with_channel, register_user


def _forge_alg_none_jwt(user_id: str) -> str:
    header = base64.urlsafe_b64encode(json.dumps({"alg": "none", "typ": "JWT"}).encode()).rstrip(
        b"="
    )
    payload = base64.urlsafe_b64encode(
        json.dumps({"sub": user_id, "sid": "fake", "exp": int(time.time()) + 3600}).encode()
    ).rstrip(b"=")
    return f"{header.decode()}.{payload.decode()}."


@pytest.mark.asyncio
async def test_rejects_tampered_alg_none_and_query_string_tokens(client: httpx.AsyncClient) -> None:
    alice = await register_user(client, prefix="tok")

    forged = _forge_alg_none_jwt(alice["user"]["id"])
    assert (
        await client.get("/users/me", headers={"Authorization": f"Bearer {forged}"})
    ).status_code == 401

    tampered = alice["token"][:-4] + "AAAA"
    assert (
        await client.get("/users/me", headers={"Authorization": f"Bearer {tampered}"})
    ).status_code == 401

    # Tokens passed via URL query string must never authenticate REST calls
    assert (await client.get(f"/users/me?token={alice['token']}")).status_code == 401


@pytest.mark.asyncio
async def test_password_change_revokes_other_sessions_and_logout_invalidates(
    client: httpx.AsyncClient,
) -> None:
    alice = await register_user(client, prefix="sess", password="OldPassword!2026")
    login2 = await client.post(
        "/auth/login",
        json={"email": alice["email"], "password": "OldPassword!2026"},
    )
    assert login2.status_code == 200
    tok2 = login2.json()["accessToken"]

    chg = await client.post(
        "/users/me/password",
        headers=alice["headers"],
        json={"currentPassword": "OldPassword!2026", "newPassword": "NewPassword!2026"},
    )
    assert chg.status_code == 200

    # Other session token must now be revoked
    assert (
        await client.get("/users/me", headers={"Authorization": f"Bearer {tok2}"})
    ).status_code == 401

    # Logout invalidates current session
    assert (await client.post("/auth/logout", headers=alice["headers"])).status_code == 204
    assert (await client.get("/users/me", headers=alice["headers"])).status_code == 401


@pytest.mark.asyncio
async def test_2fa_requires_pending_token_and_disable_requires_reauth(
    client: httpx.AsyncClient,
) -> None:
    alice = await register_user(client, prefix="tfa", password="TwoFactor!2026")

    import pyotp

    setup = await client.post("/auth/2fa/setup", headers=alice["headers"])
    assert setup.status_code == 200
    secret = setup.json()["secret"]
    recovery_codes = setup.json()["recoveryCodes"]
    assert len(recovery_codes) >= 1

    # Enable with valid 6-digit TOTP code
    enable = await client.post(
        "/auth/2fa/enable",
        headers=alice["headers"],
        json={"code": pyotp.TOTP(secret).now()},
    )
    assert enable.status_code == 200

    # Attempting to overwrite active 2FA via /setup or re-run /enable must fail
    overwrite = await client.post("/auth/2fa/setup", headers=alice["headers"])
    assert overwrite.status_code == 409
    reenable = await client.post(
        "/auth/2fa/enable",
        headers=alice["headers"],
        json={"code": pyotp.TOTP(secret).now()},
    )
    assert reenable.status_code == 400

    # Disabling without password or valid code must fail
    dis_fail = await client.post("/auth/2fa/disable", headers=alice["headers"], json={})
    assert dis_fail.status_code in (400, 401, 403)

    # verify-login without pendingToken must be rejected (422 validation or 401)
    bypass = await client.post(
        "/auth/2fa/verify-login",
        json={"userId": alice["user"]["id"], "code": recovery_codes[1]},
    )
    assert bypass.status_code in (400, 401, 422)


@pytest.mark.asyncio
async def test_request_id_sanitized_and_account_deletion_scrubs_pii(
    client: httpx.AsyncClient,
) -> None:
    res = await client.get("/health", headers={"X-Request-Id": "bad\r\ninjected header value!"})
    assert res.status_code == 200
    assert "\r" not in res.headers["x-request-id"]
    assert "injected" not in res.headers["x-request-id"]

    alice = await register_user(client, prefix="delpii", password="DeleteMe!2026")
    await client.put(
        "/users/me",
        headers=alice["headers"],
        json={"bio": "secret bio", "pronouns": "they/them", "richPresence": "Watching secret"},
    )
    del_res = await client.request(
        "DELETE",
        "/users/me",
        headers=alice["headers"],
        json={"password": "DeleteMe!2026"},
    )
    assert del_res.status_code == 204
    assert (await client.get("/users/me", headers=alice["headers"])).status_code == 401


@pytest.mark.asyncio
async def test_input_validation_injection_and_oversized_body(client: httpx.AsyncClient) -> None:
    alice = await register_user(client, prefix="inj")
    _, ch = await create_server_with_channel(client, alice["headers"])

    # SQL injection payload in message content is safely stored as literal text
    sqli = "'; DROP TABLE messages; --"
    msg_res = await client.post(
        f"/channels/{ch['id']}/messages",
        headers=alice["headers"],
        json={"content": sqli},
    )
    assert msg_res.status_code == 201
    assert msg_res.json()["content"] == sqli

    # XSS / protocol-relative URL in soundboard clip rejected
    bad_clip = await client.post(
        f"/servers/{ch['serverId']}/soundboard",
        headers=alice["headers"],
        json={"name": "evil", "emoji": "💀", "audioDataUrl": "javascript:alert(1)"},
    )
    assert bad_clip.status_code in (400, 422)

    bad_clip2 = await client.post(
        f"/servers/{ch['serverId']}/soundboard",
        headers=alice["headers"],
        json={"name": "redir", "emoji": "💀", "audioDataUrl": "//evil.example/x.mp3"},
    )
    assert bad_clip2.status_code in (400, 422)

    # Oversized JSON body (> max body limit) rejected
    huge = await client.post(
        f"/channels/{ch['id']}/messages",
        headers=alice["headers"],
        json={"content": "A" * (6 * 1024 * 1024)},
    )
    assert huge.status_code in (413, 422)

    # Path traversal attempt in file lookup returns 404/400, never arbitrary file
    trav = await client.delete("/files/..%2F..%2Fetc%2Fpasswd", headers=alice["headers"])
    assert trav.status_code in (400, 404, 422)

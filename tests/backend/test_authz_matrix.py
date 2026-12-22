from __future__ import annotations

import httpx
import pytest

from .conftest import create_server_with_channel, register_user

PROTECTED_ENDPOINTS: list[tuple[str, str]] = [
    ("GET", "/users"),
    ("GET", "/users/me"),
    ("PUT", "/users/me"),
    ("DELETE", "/users/me"),
    ("GET", "/servers"),
    ("POST", "/servers"),
    ("GET", "/servers/discover"),
    ("GET", "/auth/2fa/status"),
    ("POST", "/auth/2fa/setup"),
    ("POST", "/auth/2fa/enable"),
    ("POST", "/auth/2fa/disable"),
    ("GET", "/sessions"),
    ("POST", "/sessions/revoke-others"),
    ("GET", "/friends"),
    ("GET", "/dms"),
    ("POST", "/dms"),
    ("POST", "/dms/group"),
    ("GET", "/bookmarks"),
    ("GET", "/scheduled-messages"),
    ("GET", "/reminders"),
    ("GET", "/events"),
    ("GET", "/files"),
    ("GET", "/recordings"),
    ("GET", "/voice/ice-config"),
]


@pytest.mark.asyncio
@pytest.mark.parametrize(("method", "path"), PROTECTED_ENDPOINTS)
async def test_unauthenticated_requests_rejected(
    client: httpx.AsyncClient,
    method: str,
    path: str,
) -> None:
    res = await client.request(method, path)
    assert res.status_code == 401, f"{method} {path} returned {res.status_code}"


@pytest.mark.asyncio
async def test_users_list_is_scoped_and_redacts_others_emails(client: httpx.AsyncClient) -> None:
    alice = await register_user(client, prefix="alice")
    bob = await register_user(client, prefix="bob")

    # Strangers must not see each other's email or account
    res = await client.get("/users", headers=alice["headers"])
    assert res.status_code == 200
    alice_view = res.json()
    bob_entry = next((u for u in alice_view if u["id"] == bob["user"]["id"]), None)
    assert bob_entry is None

    # After sharing a server, Bob appears but his email is redacted
    srv, _ = await create_server_with_channel(client, alice["headers"])
    inv = await client.post(
        f"/servers/{srv['id']}/invites",
        headers=alice["headers"],
        json={"expiresIn": "24h", "maxUses": 5},
    )
    assert inv.status_code == 201
    join = await client.post(f"/servers/join/{inv.json()['code']}", headers=bob["headers"])
    assert join.status_code == 200

    res2 = await client.get("/users", headers=alice["headers"])
    assert res2.status_code == 200
    bob_shared = next(u for u in res2.json() if u["id"] == bob["user"]["id"])
    assert bob_shared["email"] == ""


@pytest.mark.asyncio
async def test_direct_upload_can_be_read_only_by_channel_members(client: httpx.AsyncClient) -> None:
    alice = await register_user(client, prefix="uploader")
    bob = await register_user(client, prefix="viewer")
    server, channel = await create_server_with_channel(client, alice["headers"])
    contents = b"Shared test document"
    upload = await client.post(
        "/uploads/direct", headers=alice["headers"],
        data={"channelId": channel["id"]},
        files={"file": ("test.txt", contents, "text/plain")},
    )
    assert upload.status_code == 201, upload.text
    path = upload.json()["fallbackUrl"]
    assert (await client.get(path, headers=bob["headers"])).status_code == 403

    invite = await client.post(
        f"/servers/{server['id']}/invites", headers=alice["headers"],
        json={"expiresIn": "24h", "maxUses": 5},
    )
    assert invite.status_code == 201
    join = await client.post(f"/servers/join/{invite.json()['code']}", headers=bob["headers"])
    assert join.status_code == 200
    received = await client.get(path, headers=bob["headers"])
    assert received.status_code == 200
    assert received.content == contents
    assert received.headers["cache-control"] == "private, no-store"


@pytest.mark.asyncio
async def test_cross_tenant_report_idor_blocked(client: httpx.AsyncClient) -> None:
    alice = await register_user(client, prefix="rep_alice")
    bob = await register_user(client, prefix="rep_bob")

    srv_a, ch_a = await create_server_with_channel(client, alice["headers"], name="Server A")
    srv_b, ch_b = await create_server_with_channel(client, bob["headers"], name="Server B")

    secret_msg = await client.post(
        f"/channels/{ch_b['id']}/messages",
        headers=bob["headers"],
        json={"content": "SUPER_SECRET_TENANT_B_PAYLOAD"},
    )
    assert secret_msg.status_code == 201

    # Alice attempts to report Bob's message from Server B under Server A
    exploit = await client.post(
        "/reports",
        headers=alice["headers"],
        json={
            "serverId": srv_a["id"],
            "channelId": ch_b["id"],
            "messageId": secret_msg.json()["id"],
            "reason": "IDOR probe",
        },
    )
    assert exploit.status_code in (403, 404)
    assert "SUPER_SECRET_TENANT_B_PAYLOAD" not in exploit.text

    # Also verify Alice cannot spoof Server A's channelId with Server B's messageId
    exploit2 = await client.post(
        "/reports",
        headers=alice["headers"],
        json={
            "serverId": srv_a["id"],
            "channelId": ch_a["id"],
            "messageId": secret_msg.json()["id"],
            "reason": "IDOR probe 2",
        },
    )
    assert exploit2.status_code in (403, 404)
    assert "SUPER_SECRET_TENANT_B_PAYLOAD" not in exploit2.text


@pytest.mark.asyncio
async def test_role_hierarchy_and_override_escalation_blocked(client: httpx.AsyncClient) -> None:
    owner = await register_user(client, prefix="own")
    mod = await register_user(client, prefix="mod")
    member = await register_user(client, prefix="mem")

    srv, ch = await create_server_with_channel(client, owner["headers"])
    inv = await client.post(
        f"/servers/{srv['id']}/invites",
        headers=owner["headers"],
        json={"expiresIn": "24h", "maxUses": 10},
    )
    code = inv.json()["code"]
    assert (await client.post(f"/servers/join/{code}", headers=mod["headers"])).status_code == 200
    assert (await client.post(f"/servers/join/{code}", headers=member["headers"])).status_code == 200

    # Owner creates a MANAGE_ROLES + MANAGE_CHANNELS role (NOT ADMINISTRATOR)
    mod_role = await client.post(
        f"/servers/{srv['id']}/roles",
        headers=owner["headers"],
        json={"name": "Helper", "color": "#FFB347", "permissions": (1 << 2) | (1 << 3) | (1 << 4) | (1 << 5)},
    )
    assert mod_role.status_code == 201
    admin_role = await client.post(
        f"/servers/{srv['id']}/roles",
        headers=owner["headers"],
        json={"name": "Admin", "color": "#FF6B6B", "permissions": (1 << 0)},
    )
    assert admin_role.status_code == 201

    assert (
        await client.put(
            f"/servers/{srv['id']}/members/{mod['user']['id']}/roles",
            headers=owner["headers"],
            json={"roleIds": [mod_role.json()["id"]]},
        )
    ).status_code == 200

    # Helper tries to grant Admin role to self or member -> blocked
    esc = await client.put(
        f"/servers/{srv['id']}/members/{member['user']['id']}/roles",
        headers=mod["headers"],
        json={"roleIds": [admin_role.json()["id"]]},
    )
    assert esc.status_code == 403

    # Helper tries to grant ADMINISTRATOR via channel permission override -> blocked
    ov_esc = await client.put(
        f"/channels/{ch['id']}/overrides",
        headers=mod["headers"],
        json={
            "overrides": [
                {"targetType": "role", "targetId": mod_role.json()["id"], "allow": 1 << 0, "deny": 0}
            ]
        },
    )
    assert ov_esc.status_code == 403

    # Regular member tries to self-assign Admin role via onboarding -> blocked
    onb = await client.post(
        f"/servers/{srv['id']}/onboarding",
        headers=member["headers"],
        json={"roleIds": [admin_role.json()["id"]]},
    )
    assert onb.status_code in (400, 403)

    # Regular member cannot read automod config or webhooks
    assert (await client.get(f"/servers/{srv['id']}/automod", headers=member["headers"])).status_code == 403
    assert (await client.get(f"/servers/{srv['id']}/webhooks", headers=member["headers"])).status_code == 403


@pytest.mark.asyncio
async def test_block_prevents_dm_and_cannot_be_removed_by_blocked_user(client: httpx.AsyncClient) -> None:
    alice = await register_user(client, prefix="blk_alice")
    bob = await register_user(client, prefix="blk_bob")

    # Alice blocks Bob
    blk = await client.post(
        f"/friends/block/{bob['user']['id']}",
        headers=alice["headers"],
        json={"unblock": False},
    )
    assert blk.status_code == 200

    # Bob cannot delete Alice's block
    rm = await client.delete(f"/friends/{alice['user']['id']}", headers=bob["headers"])
    assert rm.status_code in (403, 404)

    # Bob cannot open a DM with Alice
    dm = await client.post(
        "/dms",
        headers=bob["headers"],
        json={"recipientId": alice["user"]["id"]},
    )
    assert dm.status_code == 403

    # Bob cannot hijack Alice's block by blocking/unblocking Alice
    hijack = await client.post(
        f"/friends/block/{alice['user']['id']}",
        headers=bob["headers"],
        json={"unblock": True},
    )
    assert hijack.status_code == 403

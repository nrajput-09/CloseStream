from __future__ import annotations

import pytest
from httpx import AsyncClient

pytestmark = pytest.mark.asyncio


async def _register(
    client: AsyncClient, username: str, email: str, password: str = "StrongPass#2026"
) -> dict[str, object]:
    resp = await client.post(
        "/auth/register",
        json={
            "username": username,
            "displayName": username.title(),
            "email": email,
            "password": password,
        },
    )
    assert resp.status_code == 201, resp.text
    return resp.json()  # type: ignore[no-any-return]


async def test_health_and_query_token_rejected(client: AsyncClient) -> None:
    r = await client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}

    # Query-string tokens must be rejected strictly
    bad = await client.get("/users/me?token=fake")
    assert bad.status_code == 401


async def test_auth_refresh_rotation_and_reuse_detection(client: AsyncClient) -> None:
    reg = await _register(client, "rotuser", "rot@example.com")
    old_cookie = client.cookies.get("cs_refresh")
    assert old_cookie
    assert reg["accessToken"]

    # First rotation succeeds
    ref1 = await client.post("/auth/refresh", headers={"Origin": "http://localhost:3000"})
    assert ref1.status_code == 200
    new_cookie = client.cookies.get("cs_refresh")
    assert new_cookie and new_cookie != old_cookie

    # Replaying old consumed token triggers family revocation
    replay = await client.post(
        "/auth/refresh",
        headers={"Origin": "http://localhost:3000"},
        cookies={"cs_refresh": old_cookie},
    )
    assert replay.status_code == 401

    # Even the newer token in the same revoked family is now invalid
    after_revoke = await client.post(
        "/auth/refresh",
        headers={"Origin": "http://localhost:3000"},
        cookies={"cs_refresh": new_cookie},
    )
    assert after_revoke.status_code == 401


async def test_server_isolation_and_todo_delete_returns_200(client: AsyncClient) -> None:
    owner_auth = await _register(client, "srvowner", "owner@example.com")
    outsider_auth = await _register(client, "outsider", "outsider@example.com")
    owner_hdr = {"Authorization": f"Bearer {owner_auth['accessToken']}"}
    outsider_hdr = {"Authorization": f"Bearer {outsider_auth['accessToken']}"}

    srv_resp = await client.post("/servers", json={"name": "Private Crew"}, headers=owner_hdr)
    assert srv_resp.status_code == 201
    srv = srv_resp.json()
    text_ch = next(c for c in srv["channels"] if c["type"] == "text")

    # Non-member cannot read messages or analytics
    assert (
        await client.get(f"/channels/{text_ch['id']}/messages", headers=outsider_hdr)
    ).status_code == 403
    assert (
        await client.get(f"/servers/{srv['id']}/analytics", headers=outsider_hdr)
    ).status_code == 403

    # Todo lifecycle — DELETE returns 200 with updated list per DECISIONS.md
    add_todo = await client.post(
        f"/channels/{text_ch['id']}/todos", json={"text": "Buy popcorn"}, headers=owner_hdr
    )
    assert add_todo.status_code == 201
    todo_id = add_todo.json()[0]["id"]
    del_todo = await client.delete(f"/channels/{text_ch['id']}/todos/{todo_id}", headers=owner_hdr)
    assert del_todo.status_code == 200
    assert del_todo.json() == []

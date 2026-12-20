from __future__ import annotations

import asyncio

import httpx
import pytest

from .conftest import create_server_with_channel, register_user


@pytest.mark.asyncio
async def test_parallel_invite_max_uses_allows_only_one_join(client: httpx.AsyncClient) -> None:
    owner = await register_user(client, prefix="cinv_own")
    u1 = await register_user(client, prefix="cinv_1")
    u2 = await register_user(client, prefix="cinv_2")

    srv, _ = await create_server_with_channel(client, owner["headers"])
    inv = await client.post(
        f"/servers/{srv['id']}/invites",
        headers=owner["headers"],
        json={"expiresIn": "24h", "maxUses": 1},
    )
    assert inv.status_code == 201
    code = inv.json()["code"]

    r1, r2 = await asyncio.gather(
        client.post(f"/servers/join/{code}", headers=u1["headers"]),
        client.post(f"/servers/join/{code}", headers=u2["headers"]),
    )
    statuses = sorted([r1.status_code, r2.status_code])
    assert statuses[0] == 200
    assert statuses[1] in (400, 404, 409, 410)


@pytest.mark.asyncio
async def test_parallel_single_choice_poll_votes_stay_consistent(client: httpx.AsyncClient) -> None:
    owner = await register_user(client, prefix="cpoll")
    _, ch = await create_server_with_channel(client, owner["headers"])

    poll_msg = await client.post(
        f"/channels/{ch['id']}/messages",
        headers=owner["headers"],
        json={
            "content": "Pick one movie",
            "poll": {
                "question": "Tonight?",
                "options": [
                    {"id": "opt_a", "label": "In the Mood for Love", "voterIds": []},
                    {"id": "opt_b", "label": "Blade Runner 2049", "voterIds": []},
                ],
                "allowMultiple": False,
                "anonymous": False,
                "closed": False,
            },
        },
    )
    assert poll_msg.status_code == 201
    msg = poll_msg.json()
    opt_ids = [o["id"] for o in msg["poll"]["options"]]

    await asyncio.gather(
        client.post(
            f"/messages/{msg['id']}/poll/vote",
            headers=owner["headers"],
            json={"optionId": opt_ids[0]},
        ),
        client.post(
            f"/messages/{msg['id']}/poll/vote",
            headers=owner["headers"],
            json={"optionId": opt_ids[1]},
        ),
    )

    page = await client.get(f"/channels/{ch['id']}/messages", headers=owner["headers"])
    assert page.status_code == 200
    latest = next(m for m in page.json()["messages"] if m["id"] == msg["id"])
    total_votes_by_owner = sum(
        1 for o in latest["poll"]["options"] if owner["user"]["id"] in o["voterIds"]
    )
    assert total_votes_by_owner == 1

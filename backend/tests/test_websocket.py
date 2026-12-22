from __future__ import annotations

from unittest.mock import AsyncMock

import pytest
from starlette.testclient import TestClient

from app.main import app
from app.realtime import handlers
from app.realtime.manager import ClientConnection, ConnectionManager


def test_ws_rejects_query_param_token() -> None:
    with TestClient(app) as tc:
        with pytest.raises(Exception):
            with tc.websocket_connect("/ws?token=not-allowed") as ws:
                ws.receive_text()


def test_ws_requires_first_frame_auth() -> None:
    with TestClient(app) as tc:
        with tc.websocket_connect("/ws") as ws:
            ws.send_json({"type": "ping", "ts": 1})
            msg = ws.receive()
            assert msg["type"] == "websocket.close"


@pytest.mark.asyncio
async def test_new_dm_membership_updates_connected_socket(monkeypatch: pytest.MonkeyPatch) -> None:
    manager = ConnectionManager()
    socket = AsyncMock()
    conn = ClientConnection(websocket=socket, user_id="user", session_id="session", token_exp=1)
    manager.register(conn)
    monkeypatch.setattr(
        handlers, "_load_user_scopes", AsyncMock(return_value=(set(), set(), {"dm"}))
    )
    await manager.dispatch_envelope({
        "scope": "user", "target": "user", "type": "dm.sync", "payload": {"conversationId": "dm"},
    })
    assert conn.dm_ids == {"dm"}
    socket.send_text.reset_mock()
    await manager.dispatch_envelope({
        "scope": "channel", "target": "dm", "type": "message.create",
        "payload": {"channelId": "dm"},
    })
    socket.send_text.assert_awaited_once()

    monkeypatch.setattr(
        handlers, "_load_user_scopes", AsyncMock(return_value=(set(), set(), set()))
    )
    await manager.dispatch_envelope({
        "scope": "user", "target": "user", "type": "dm.sync", "payload": {"conversationId": "dm"},
    })
    socket.send_text.reset_mock()
    await manager.dispatch_envelope({
        "scope": "channel", "target": "dm", "type": "message.create",
        "payload": {"channelId": "dm"},
    })
    socket.send_text.assert_not_awaited()

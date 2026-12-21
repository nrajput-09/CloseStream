from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import pytest
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("ENV", "development")
os.environ.setdefault("JWT_SECRET", "test-only-jwt-secret-minimum-32-characters-long")
os.environ.setdefault("TOTP_ENCRYPTION_KEY", "Y2ktb25seS10b3RwLWZlcm5ldC1rZXktMzItYnl0ZXM=")
os.environ.setdefault("COOKIE_SECURE", "false")

from app.main import app  # noqa: E402


def _register_sync(tc: TestClient, email: str, username: str) -> dict:
    res = tc.post(
        "/auth/register",
        json={
            "username": username,
            "displayName": username,
            "email": email,
            "password": "WsPassword!2026",
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def test_websocket_rejects_query_param_and_invalid_first_frame() -> None:
    with TestClient(app) as tc:
        with (
            pytest.raises(WebSocketDisconnect) as exc_q,
            tc.websocket_connect("/ws?token=should-never-work") as ws,
        ):
            ws.receive_text()
        assert exc_q.value.code == 4401

        with tc.websocket_connect("/ws") as ws:
            ws.send_text(json.dumps({"type": "message.create", "payload": {}}))
            with pytest.raises(WebSocketDisconnect) as exc_f:
                ws.receive_text()
            assert exc_f.value.code == 4401

        with tc.websocket_connect("/ws") as ws:
            ws.send_text(json.dumps(["not-a-dict"]))
            with pytest.raises(WebSocketDisconnect) as exc_arr:
                ws.receive_text()
            assert exc_arr.value.code == 4401

        with tc.websocket_connect("/ws") as ws:
            ws.send_text("x" * 70_000)  # > MAX_WS_FRAME_BYTES (65536) on auth frame
            with pytest.raises(WebSocketDisconnect) as exc_big:
                ws.receive_text()
            assert exc_big.value.code == 1009


def test_websocket_handles_malformed_and_closes_oversized_frames() -> None:
    with TestClient(app) as tc:
        auth = _register_sync(tc, "ws_malformed@example.com", "ws_malformed")
        with tc.websocket_connect("/ws") as ws:
            ws.send_text(json.dumps({"type": "auth", "token": auth["accessToken"]}))
            ready = ws.receive_json()
            assert ready["type"] == "ready"

            ws.send_text("{not-valid-json")
            ws.send_text(json.dumps(["array-not-dict"]))
            ws.send_text(json.dumps({"type": "ping", "ts": 1}))
            pong = ws.receive_json()
            assert pong["type"] == "pong"

            ws.send_text("x" * 70_000)  # > MAX_WS_FRAME_BYTES (65536)
            with pytest.raises(WebSocketDisconnect) as exc_big:
                ws.receive_text()
            assert exc_big.value.code == 1009


def test_websocket_rejects_unauthorized_channel_and_watch_url_spoof() -> None:
    with TestClient(app) as tc:
        alice = _register_sync(tc, "ws_alice@example.com", "ws_alice")
        bob = _register_sync(tc, "ws_bob@example.com", "ws_bob")

        srv = tc.post(
            "/servers",
            headers={"Authorization": f"Bearer {alice['accessToken']}"},
            json={"name": "WS Private", "isPublic": False},
        ).json()
        voice_ch = next(c for c in srv["channels"] if c["type"] == "voice")

        with tc.websocket_connect("/ws") as ws_bob:
            ws_bob.send_text(json.dumps({"type": "auth", "token": bob["accessToken"]}))
            assert ws_bob.receive_json()["type"] == "ready"

            # Bob must not join Alice's private voice channel or start a watch party
            ws_bob.send_text(
                json.dumps({"type": "voice.join", "payload": {"channelId": voice_ch["id"]}})
            )
            ws_bob.send_text(
                json.dumps(
                    {
                        "type": "watch.start",
                        "payload": {
                            "channelId": voice_ch["id"],
                            "session": {"videoUrl": "javascript:alert(1)", "title": "Evil"},
                        },
                    }
                )
            )
            # Ping confirms connection stays healthy without echoing unauthorized events
            ws_bob.send_text(json.dumps({"type": "ping", "ts": 2}))
            reply = ws_bob.receive_json()
            assert reply["type"] == "pong"

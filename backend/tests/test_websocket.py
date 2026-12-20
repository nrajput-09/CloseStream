from __future__ import annotations

import pytest
from starlette.testclient import TestClient

from app.main import app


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

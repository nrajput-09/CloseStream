from __future__ import annotations

import os
import sys
import uuid
from collections.abc import AsyncIterator
from ipaddress import IPv6Address
from pathlib import Path

import httpx
import pytest_asyncio

BACKEND_DIR = Path(__file__).resolve().parents[2] / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("ENV", "development")
os.environ.setdefault("JWT_SECRET", "test-only-jwt-secret-minimum-32-characters-long")
os.environ.setdefault("TOTP_ENCRYPTION_KEY", "Y2ktb25seS10b3RwLWZlcm5ldC1rZXktMzItYnl0ZXM=")
os.environ.setdefault("COOKIE_SECURE", "false")

from app.main import app  # noqa: E402


def unique_email(prefix: str = "qa") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}@example.com"


def unique_username(prefix: str = "qa") -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


@pytest_asyncio.fixture
async def client() -> AsyncIterator[httpx.AsyncClient]:
    from app.db.session import close_resources

    # Keep each test's rate-limit bucket separate while preserving it within the test.
    transport = httpx.ASGITransport(app=app, client=(str(IPv6Address(uuid.uuid4().int)), 12345))
    try:
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as ac:
            yield ac
    finally:
        await close_resources()


async def register_user(
    client: httpx.AsyncClient,
    *,
    prefix: str = "user",
    password: str = "StrongPass!2026",
) -> dict:
    email = unique_email(prefix)
    username = unique_username(prefix)
    res = await client.post(
        "/auth/register",
        json={
            "username": username,
            "displayName": f"{prefix.title()} User",
            "email": email,
            "password": password,
        },
    )
    assert res.status_code == 201, res.text
    data = res.json()
    return {
        "email": email,
        "username": username,
        "password": password,
        "token": data["accessToken"],
        "user": data["user"],
        "headers": {"Authorization": f"Bearer {data['accessToken']}"},
        "refresh_cookie": res.cookies.get("cs_refresh"),
    }


async def create_server_with_channel(
    client: httpx.AsyncClient,
    headers: dict[str, str],
    *,
    name: str = "QA Cinema Lounge",
    is_public: bool = False,
) -> tuple[dict, dict]:
    srv_res = await client.post(
        "/servers",
        headers=headers,
        json={"name": name, "description": "Audit test server", "isPublic": is_public},
    )
    assert srv_res.status_code == 201, srv_res.text
    server = srv_res.json()
    text_ch = next(c for c in server["channels"] if c["type"] == "text")
    return server, text_ch

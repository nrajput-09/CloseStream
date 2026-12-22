from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from fastapi import WebSocket

from app.core.logging import get_logger

logger = get_logger("realtime.manager")


@dataclass(eq=False)
class ClientConnection:
    websocket: WebSocket
    user_id: str
    session_id: str
    token_exp: int
    server_ids: set[str] = field(default_factory=set)
    channel_ids: set[str] = field(default_factory=set)
    dm_ids: set[str] = field(default_factory=set)
    send_lock: asyncio.Lock = field(default_factory=asyncio.Lock)


class ConnectionManager:
    def __init__(self) -> None:
        self._by_user: dict[str, set[ClientConnection]] = defaultdict(set)
        self._by_channel: dict[str, set[ClientConnection]] = defaultdict(set)
        self._by_server: dict[str, set[ClientConnection]] = defaultdict(set)
        self._by_dm: dict[str, set[ClientConnection]] = defaultdict(set)
        self._all: set[ClientConnection] = set()

    def register(self, conn: ClientConnection) -> None:
        self._all.add(conn)
        self._by_user[conn.user_id].add(conn)
        for sid in conn.server_ids:
            self._by_server[sid].add(conn)
        for cid in conn.channel_ids:
            self._by_channel[cid].add(conn)
        for did in conn.dm_ids:
            self._by_dm[did].add(conn)

    def unregister(self, conn: ClientConnection) -> bool:
        """Remove socket. Returns True if this was the user's last local socket."""
        self._all.discard(conn)
        user_conns = self._by_user.get(conn.user_id)
        if user_conns is not None:
            user_conns.discard(conn)
            if not user_conns:
                self._by_user.pop(conn.user_id, None)
        for sid in conn.server_ids:
            s = self._by_server.get(sid)
            if s is not None:
                s.discard(conn)
                if not s:
                    self._by_server.pop(sid, None)
        for cid in conn.channel_ids:
            s = self._by_channel.get(cid)
            if s is not None:
                s.discard(conn)
                if not s:
                    self._by_channel.pop(cid, None)
        for did in conn.dm_ids:
            s = self._by_dm.get(did)
            if s is not None:
                s.discard(conn)
                if not s:
                    self._by_dm.pop(did, None)
        return conn.user_id not in self._by_user

    def user_has_connections(self, user_id: str) -> bool:
        return bool(self._by_user.get(user_id))

    def active_connection_count(self) -> int:
        return len(self._all)

    def subscribe_channel(self, conn: ClientConnection, channel_id: str) -> None:
        conn.channel_ids.add(channel_id)
        self._by_channel[channel_id].add(conn)

    def subscribe_server(self, conn: ClientConnection, server_id: str) -> None:
        conn.server_ids.add(server_id)
        self._by_server[server_id].add(conn)

    def subscribe_dm(self, conn: ClientConnection, dm_id: str) -> None:
        conn.dm_ids.add(dm_id)
        self._by_dm[dm_id].add(conn)

    def evict_user_from_server(
        self, user_id: str, server_id: str, channel_ids: set[str]
    ) -> None:
        """Immediately remove a kicked or banned user's sockets from server and channel rooms."""
        for conn in list(self._by_user.get(user_id, set())):
            conn.server_ids.discard(server_id)
            srv_set = self._by_server.get(server_id)
            if srv_set is not None:
                srv_set.discard(conn)
                if not srv_set:
                    self._by_server.pop(server_id, None)
            for cid in channel_ids:
                conn.channel_ids.discard(cid)
                ch_set = self._by_channel.get(cid)
                if ch_set is not None:
                    ch_set.discard(conn)
                    if not ch_set:
                        self._by_channel.pop(cid, None)

    async def send_json(self, conn: ClientConnection, data: dict[str, Any]) -> bool:
        text = json.dumps(data, default=str)
        try:
            async with asyncio.timeout(3.0):
                async with conn.send_lock:
                    await conn.websocket.send_text(text)
            return True
        except Exception:
            # Backpressure or disconnected client — caller may unregister
            return False

    async def dispatch_envelope(self, envelope: dict[str, Any]) -> None:
        scope = envelope.get("scope")
        target = envelope.get("target")
        event_type = envelope.get("type")
        payload = envelope.get("payload")
        exclude_user = envelope.get("excludeUserId")
        if not isinstance(target, str) or not isinstance(event_type, str):
            return

        if scope == "channel":
            targets = list(self._by_channel.get(target, set()))
            # Also include DM sockets sharing the same channelId space
            targets.extend(self._by_dm.get(target, set()))
        elif scope == "server":
            targets = list(self._by_server.get(target, set()))
        elif scope == "dm":
            targets = list(self._by_dm.get(target, set()))
        elif scope == "user":
            targets = list(self._by_user.get(target, set()))
        else:
            return

        frame = {"type": event_type, "payload": payload}
        seen: set[int] = set()
        for conn in targets:
            if id(conn) in seen:
                continue
            seen.add(id(conn))
            if exclude_user and conn.user_id == exclude_user:
                continue
            if event_type == "server.sync" or (scope == "user" and event_type == "dm.sync"):
                # Membership may have changed since this socket authenticated.
                from app.realtime.handlers import _load_user_scopes

                server_ids, channel_ids, dm_ids = await _load_user_scopes(conn.user_id)
                if conn not in self._all:
                    continue
                self.unregister(conn)
                conn.server_ids = server_ids
                conn.channel_ids = channel_ids
                conn.dm_ids = dm_ids
                self.register(conn)
            ok = await self.send_json(conn, frame)
            if not ok:
                self.unregister(conn)

    async def close_all(self) -> None:
        for conn in list(self._all):
            try:
                await conn.websocket.close(code=1001, reason="Server shutting down")
            except Exception:
                pass
            self.unregister(conn)


manager = ConnectionManager()

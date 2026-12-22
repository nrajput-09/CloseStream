from __future__ import annotations

import asyncio
import json
import time
from typing import Any

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select

from app.config import get_settings
from app.core.logging import get_logger
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.security import decode_access_token
from app.db.models import (
    Channel,
    DMParticipant,
    ServerMember,
    Session,
    User,
    WatchSessionSummary,
)
from app.db.session import AsyncSessionLocal, get_redis
from app.realtime.bus import bus
from app.realtime.manager import ClientConnection, manager
from app.realtime.presence import (
    clear_user_presence,
    mark_user_presence,
    touch_presence_heartbeat,
)
from app.core.sanitize import sanitize_text, sanitize_url
from app.realtime.voice import (
    list_voice_participants,
    remove_user_from_all_voice,
    remove_voice_participant,
    set_voice_participant,
)
from app.realtime.watch_party import (
    apply_watch_transition,
    delete_watch_state,
    get_watch_state,
    promote_next_host,
    save_watch_state,
)
from app.services.permissions import user_can_view_channel

logger = get_logger("realtime.ws")

MAX_WS_FRAME_BYTES = 65_536
SESSION_DB_CHECK_INTERVAL_SEC = 15.0
MAX_WATCH_QUEUE_ITEMS = 50
_ALLOWED_PARTICIPANT_KEYS = {
    "userId",
    "channelId",
    "micMuted",
    "muted",
    "deafened",
    "cameraOn",
    "screenSharing",
    "speaking",
    "isSpeaker",
    "handRaised",
    "raisedHand",
    "isStageSpeaker",
    "stageRole",
    "joinedAt",
}
_ALLOWED_SOUNDBOARD_KEYS = {"clipId", "emoji", "label", "name"}
_ALLOWED_RECORDING_KEYS = {"recording", "active", "startedAt", "label"}

ws_router = APIRouter()

ALLOWED_CLIENT_EVENTS = {
    "typing.start",
    "presence.update",
    "presence.activity",
    "voice.join",
    "voice.leave",
    "voice.state",
    "stage.state",
    "voice.soundboard",
    "voice.recording",
    "signal",
    "watch.start",
    "watch.play",
    "watch.pause",
    "watch.seek",
    "watch.stop",
    "watch.host",
    "watch.queue",
    "watch.subtitles",
    "watch.react",
    "dm.read",
}


async def _load_user_scopes(user_id: str) -> tuple[set[str], set[str], set[str]]:
    redis = await get_redis()
    async with AsyncSessionLocal() as db:
        server_ids = set(
            await db.scalars(
                select(ServerMember.server_id).where(ServerMember.user_id == user_id)
            )
        )
        channel_ids: set[str] = set()
        if server_ids:
            all_channels = list(
                await db.scalars(select(Channel.id).where(Channel.server_id.in_(server_ids)))
            )
            for cid in all_channels:
                if await user_can_view_channel(db, redis, cid, user_id):
                    channel_ids.add(cid)
        dm_ids = set(
            await db.scalars(
                select(DMParticipant.conversation_id).where(DMParticipant.user_id == user_id)
            )
        )
        return server_ids, channel_ids, dm_ids


async def _is_session_active(session_id: str, check_db: bool = True) -> bool:
    redis = await get_redis()
    if redis is not None:
        if await redis.exists(f"session:revoked:{session_id}"):
            return False
    if not check_db:
        return True
    async with AsyncSessionLocal() as db:
        sess = await db.get(Session, session_id)
        return sess is not None and sess.revoked_at is None


async def _broadcast_presence(user_id: str, presence: str, custom_status: str = "", server_ids: set[str] | None = None) -> None:
    payload: dict[str, Any] = {
        "userId": user_id,
        "presence": presence,
        "customStatus": custom_status,
    }
    for sid in server_ids or set():
        await bus.publish_server(sid, "presence.update", payload)


async def _handle_client_event(
    conn: ClientConnection, event_type: str, payload: dict[str, Any]
) -> None:
    if event_type not in ALLOWED_CLIENT_EVENTS:
        return

    redis = await get_redis()
    user_id = conn.user_id

    if event_type == "presence.update":
        if redis is not None:
            ok, _ = await SlidingWindowRateLimiter(redis).check(f"ws:pres:{user_id}", limit=10, window_sec=10)
            if not ok:
                return
        presence = str(payload.get("presence", "online"))
        if presence not in {"online", "idle", "dnd", "offline"}:
            presence = "online"
        custom_status = sanitize_text(str(payload.get("customStatus", "")), max_len=160)
        await mark_user_presence(redis, user_id, presence)
        async with AsyncSessionLocal() as db:
            user = await db.get(User, user_id)
            if user:
                user.presence = presence
                user.custom_status = custom_status
                await db.commit()
        for sid in conn.server_ids:
            await bus.publish_server(
                sid,
                "presence.update",
                {"userId": user_id, "presence": presence, "customStatus": custom_status},
            )
        return

    if event_type == "presence.activity":
        if redis is not None:
            ok, _ = await SlidingWindowRateLimiter(redis).check(f"ws:act:{user_id}", limit=10, window_sec=10)
            if not ok:
                return
        rich = sanitize_text(str(payload.get("richPresence", "")), max_len=200)
        for sid in conn.server_ids:
            await bus.publish_server(
                sid, "presence.activity", {"userId": user_id, "richPresence": rich}
            )
        return

    channel_id = str(payload.get("channelId", ""))
    if not channel_id and event_type in {"voice.join", "voice.state"}:
        participant = payload.get("participant")
        if isinstance(participant, dict):
            channel_id = str(participant.get("channelId", ""))
    if event_type == "dm.read":
        conv_id = str(payload.get("conversationId", ""))
        if conv_id in conn.dm_ids:
            await bus.publish_dm(
                conv_id,
                "dm.read",
                {
                    "conversationId": conv_id,
                    "userId": user_id,
                    "messageId": str(payload.get("messageId", "")),
                },
            )
        return

    if not channel_id:
        return

    # Verify membership / channel view permission before relaying
    if channel_id not in conn.channel_ids and channel_id not in conn.dm_ids:
        async with AsyncSessionLocal() as db:
            if not await user_can_view_channel(db, redis, channel_id, user_id):
                return
            conn.channel_ids.add(channel_id)
            manager.subscribe_channel(conn, channel_id)

    if event_type == "typing.start":
        if redis is not None:
            ok, _ = await SlidingWindowRateLimiter(redis).check(f"ws:typ:{user_id}:{channel_id}", limit=6, window_sec=5)
            if not ok:
                return
        await bus.publish_channel(
            channel_id,
            "typing.start",
            {
                "channelId": channel_id,
                "userId": user_id,
                "username": sanitize_text(str(payload.get("username", "")), max_len=64),
            },
            exclude_user_id=user_id,
        )
        return

    if event_type in {"voice.join", "voice.state", "stage.state"}:
        if redis is not None:
            ok, _ = await SlidingWindowRateLimiter(redis).check(f"ws:vstate:{user_id}", limit=20, window_sec=10)
            if not ok:
                return
        participant = payload.get("participant")
        if isinstance(participant, dict):
            from app.core.permissions import Permission
            from app.services.permissions import resolve_channel_or_dm_access

            try:
                async with AsyncSessionLocal() as db:
                    await resolve_channel_or_dm_access(db, redis, channel_id, user_id, Permission.CONNECT_VOICE)
            except Exception:
                return
            safe_p = {k: v for k, v in participant.items() if k in _ALLOWED_PARTICIPANT_KEYS}
            safe_p["userId"] = user_id
            safe_p["channelId"] = channel_id
            await set_voice_participant(redis, channel_id, safe_p)
            if event_type == "voice.join":
                for existing in await list_voice_participants(redis, channel_id):
                    if existing.get("userId") != user_id:
                        await manager.send_json(conn, {"type": "voice.state", "payload": {"participant": existing}})
                watch = await get_watch_state(redis, channel_id)
                if watch:
                    watch["viewerIds"] = list(dict.fromkeys([*watch.get("viewerIds", []), user_id]))
                    await save_watch_state(redis, channel_id, watch)
                    await bus.publish_channel(channel_id, "watch.start", {"channelId": channel_id, "session": watch})
            out_payload = (
                {"channelId": channel_id, "participant": safe_p}
                if event_type == "stage.state"
                else {"participant": safe_p}
            )
            await bus.publish_channel(channel_id, event_type, out_payload)
        return

    if event_type == "voice.leave":
        await remove_voice_participant(redis, channel_id, user_id)
        await bus.publish_channel(
            channel_id, "voice.leave", {"channelId": channel_id, "userId": user_id}
        )
        watch = await get_watch_state(redis, channel_id)
        if watch and user_id in watch.get("viewerIds", []):
            updated = promote_next_host(watch, user_id)
            if updated.get("viewerIds"):
                await save_watch_state(redis, channel_id, updated)
                await bus.publish_channel(channel_id, "watch.start", {"channelId": channel_id, "session": updated})
            else:
                await delete_watch_state(redis, channel_id)
                await bus.publish_channel(channel_id, "watch.stop", {"channelId": channel_id})
        return

    if event_type in {"voice.soundboard", "voice.recording"}:
        if redis is not None:
            limiter = SlidingWindowRateLimiter(redis)
            if event_type == "voice.soundboard":
                ok, _ = await limiter.check(f"ws:sb:{user_id}", limit=6, window_sec=10)
            else:
                ok, _ = await limiter.check(f"ws:rec:{user_id}", limit=10, window_sec=30)
            if not ok:
                return
        allowed = _ALLOWED_SOUNDBOARD_KEYS if event_type == "voice.soundboard" else _ALLOWED_RECORDING_KEYS
        safe: dict[str, Any] = {"channelId": channel_id, "userId": user_id}
        for key in allowed:
            if key in payload:
                val = payload[key]
                if isinstance(val, bool) or val is None:
                    safe[key] = val
                elif isinstance(val, (int, float)):
                    safe[key] = val
                elif isinstance(val, str):
                    safe[key] = sanitize_text(val, max_len=120)
        await bus.publish_channel(channel_id, event_type, safe)
        return

    if event_type == "signal":
        if redis is not None:
            ok, _ = await SlidingWindowRateLimiter(redis).check(f"ws:sig:{user_id}", limit=60, window_sec=10)
            if not ok:
                return
        to_user = str(payload.get("toUserId", ""))
        kind = str(payload.get("kind", ""))
        if not to_user or to_user == user_id or kind not in {"offer", "answer", "ice"}:
            return
        # Ensure target user is in the same voice room before relaying WebRTC signaling
        if redis is not None:
            room_members = {str(p.get("userId", "")) for p in await list_voice_participants(redis, channel_id)}
            if user_id not in room_members or to_user not in room_members:
                return
        await bus.publish_user(
            to_user,
            "signal",
            {
                "channelId": channel_id,
                "fromUserId": user_id,
                "toUserId": to_user,
                "kind": kind,
                "payload": str(payload.get("payload", ""))[:32000],
            },
        )
        return

    if event_type == "watch.react":
        if redis is not None:
            limiter = SlidingWindowRateLimiter(redis)
            ok, _ = await limiter.check(f"ws:wreact:{user_id}", limit=8, window_sec=5)
            if not ok:
                return
        await bus.publish_channel(
            channel_id,
            "watch.react",
            {
                "channelId": channel_id,
                "emoji": str(payload.get("emoji", ""))[:16],
                "userId": user_id,
                "id": str(payload.get("id", ""))[:48],
            },
        )
        return

    if event_type == "watch.start":
        if redis is not None:
            ok, _ = await SlidingWindowRateLimiter(redis).check(f"ws:wstart:{user_id}", limit=5, window_sec=15)
            if not ok:
                return
        existing = await get_watch_state(redis, channel_id)
        if existing and existing.get("hostOnlyControls", True) and existing.get("hostUserId") != user_id:
            return
        session_obj = payload.get("session")
        if isinstance(session_obj, dict):
            from app.core.ids import new_id

            raw_url = str(session_obj.get("videoUrl", ""))
            clean_url = sanitize_url(raw_url) or ""
            state = dict(session_obj)
            state["id"] = new_id("wp")
            state["channelId"] = channel_id
            state["hostUserId"] = user_id
            state["videoUrl"] = clean_url
            state["title"] = sanitize_text(str(state.get("title", "Watch Party")), max_len=200) or "Watch Party"
            room = await list_voice_participants(redis, channel_id)
            state["viewerIds"] = list(dict.fromkeys([user_id, *(str(p["userId"]) for p in room if p.get("userId"))]))
            state["seq"] = int((existing or {}).get("seq", 0)) + 1
            state["updatedAtMs"] = int(time.time() * 1000)
            await save_watch_state(redis, channel_id, state)
            await bus.publish_channel(
                channel_id, "watch.start", {"channelId": channel_id, "session": state}
            )
            async with AsyncSessionLocal() as db:
                ch = await db.get(Channel, channel_id)
                if ch:
                    db.add(
                        WatchSessionSummary(
                            id=str(state["id"])[:48],
                            server_id=ch.server_id,
                            channel_id=channel_id,
                            host_user_id=user_id,
                            title=str(state["title"])[:200],
                        )
                    )
                    await db.commit()
        return

    if event_type in {"watch.play", "watch.pause", "watch.seek"}:
        if redis is not None:
            ok, _ = await SlidingWindowRateLimiter(redis).check(f"ws:wctl:{user_id}", limit=15, window_sec=10)
            if not ok:
                return
        current = await get_watch_state(redis, channel_id)
        if current is None:
            return
        action = event_type.split(".")[1]
        pos = payload.get("positionSec")
        try:
            pos_val = float(pos) if pos is not None else None
        except (TypeError, ValueError):
            return
        ok, next_state = apply_watch_transition(
            current,
            action=action,
            position_sec=pos_val,
            actor_user_id=user_id,
        )
        if not ok:
            return
        await save_watch_state(redis, channel_id, next_state)
        await bus.publish_channel(
            channel_id,
            event_type,
            {
                "channelId": channel_id,
                "seq": next_state["seq"],
                "timestampMs": next_state["updatedAtMs"],
                "positionSec": next_state["positionSec"],
            },
        )
        return

    if event_type == "watch.stop":
        current = await get_watch_state(redis, channel_id)
        if current and current.get("hostOnlyControls", True) and current.get("hostUserId") != user_id:
            return
        await delete_watch_state(redis, channel_id)
        await bus.publish_channel(channel_id, "watch.stop", {"channelId": channel_id})
        return

    if event_type == "watch.host":
        current = await get_watch_state(redis, channel_id)
        if current is None or current.get("hostUserId") != user_id:
            return
        new_host = str(payload.get("hostUserId", user_id)).strip()[:48]
        if not new_host:
            return
        if new_host != user_id:
            valid_target = False
            if redis is not None:
                room_members = {
                    str(p.get("userId", "")) for p in await list_voice_participants(redis, channel_id)
                }
                if new_host in room_members:
                    valid_target = True
            if not valid_target:
                async with AsyncSessionLocal() as db:
                    ch = await db.get(Channel, channel_id)
                    if ch is not None:
                        member = await db.scalar(
                            select(ServerMember).where(
                                ServerMember.server_id == ch.server_id,
                                ServerMember.user_id == new_host,
                            )
                        )
                        valid_target = member is not None
                    else:
                        dm_part = await db.scalar(
                            select(DMParticipant).where(
                                DMParticipant.conversation_id == channel_id,
                                DMParticipant.user_id == new_host,
                            )
                        )
                        valid_target = dm_part is not None
            if not valid_target:
                return
        host_only = bool(payload.get("hostOnlyControls", True))
        current["hostUserId"] = new_host
        current["hostOnlyControls"] = host_only
        current["seq"] = int(current.get("seq", 0)) + 1
        current["updatedAtMs"] = int(time.time() * 1000)
        await save_watch_state(redis, channel_id, current)
        await bus.publish_channel(
            channel_id,
            "watch.host",
            {
                "channelId": channel_id,
                "hostUserId": new_host,
                "hostOnlyControls": host_only,
            },
        )
        return

    if event_type in {"watch.queue", "watch.subtitles"}:
        current = await get_watch_state(redis, channel_id)
        out = dict(payload)
        out["channelId"] = channel_id
        if event_type == "watch.subtitles":
            if current and current.get("hostOnlyControls", True) and current.get("hostUserId") != user_id:
                return
            sub_url = sanitize_url(str(payload.get("subtitleUrl", ""))) if payload.get("subtitleUrl") else None
            sub_label = sanitize_text(str(payload.get("subtitleLabel", "")), max_len=120) if payload.get("subtitleLabel") else None
            out["subtitleUrl"] = sub_url
            out["subtitleLabel"] = sub_label
            if current is not None:
                current["subtitleUrl"] = sub_url
                current["subtitleLabel"] = sub_label
                await save_watch_state(redis, channel_id, current)
        elif event_type == "watch.queue" and isinstance(payload.get("queue"), list):
            safe_queue: list[dict[str, Any]] = []
            for item in payload["queue"][:MAX_WATCH_QUEUE_ITEMS]:
                if not isinstance(item, dict):
                    continue
                q_copy = dict(item)
                raw_q_url = str(q_copy.get("videoUrl", ""))
                q_copy["videoUrl"] = sanitize_url(raw_q_url) or ""
                q_copy["title"] = sanitize_text(str(q_copy.get("title", "Queued item")), max_len=200)
                safe_queue.append(q_copy)
            out["queue"] = safe_queue
            if current is not None:
                current["queue"] = safe_queue
                await save_watch_state(redis, channel_id, current)
        await bus.publish_channel(channel_id, event_type, out)


@ws_router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    # Reject query-string tokens strictly
    if "token" in websocket.query_params or "access_token" in websocket.query_params:
        await websocket.close(code=4401, reason="Tokens are not allowed in query strings")
        return

    await websocket.accept()
    settings = get_settings()

    # First-frame authentication within 5 seconds
    try:
        async with asyncio.timeout(5.0):
            raw_auth = await websocket.receive_text()
        if len(raw_auth) > MAX_WS_FRAME_BYTES:
            await websocket.close(code=1009, reason="Frame too large")
            return
        auth_msg = json.loads(raw_auth)
    except Exception:
        await websocket.close(code=4401, reason="Authentication required")
        return

    if not isinstance(auth_msg, dict) or auth_msg.get("type") != "auth" or not isinstance(auth_msg.get("token"), str):
        await websocket.close(code=4401, reason="Expected auth frame")
        return

    try:
        claims = decode_access_token(auth_msg["token"], settings)
    except Exception:
        await websocket.close(code=4401, reason="Invalid token")
        return

    user_id = str(claims["sub"])
    session_id = str(claims["sid"])
    token_exp = int(claims["exp"])

    if not await _is_session_active(session_id):
        await websocket.close(code=4401, reason="Session revoked")
        return

    server_ids, channel_ids, dm_ids = await _load_user_scopes(user_id)
    conn = ClientConnection(
        websocket=websocket,
        user_id=user_id,
        session_id=session_id,
        token_exp=token_exp,
        server_ids=server_ids,
        channel_ids=channel_ids,
        dm_ids=dm_ids,
    )
    redis = await get_redis()
    manager.register(conn)
    last_db_check = time.monotonic()

    try:
        await mark_user_presence(redis, user_id, "online")
        await _broadcast_presence(user_id, "online", "", server_ids)

        await manager.send_json(
            conn,
            {
                "type": "ready",
                "payload": {
                    "userId": user_id,
                    "serverIds": sorted(server_ids),
                    "channelIds": sorted(channel_ids),
                    "dmIds": sorted(dm_ids),
                },
            },
        )

        while True:
            raw = await websocket.receive_text()
            if len(raw) > MAX_WS_FRAME_BYTES:
                await websocket.close(code=1009, reason="Frame too large")
                break
            now_mono = time.monotonic()
            should_check_db = (now_mono - last_db_check) >= SESSION_DB_CHECK_INTERVAL_SEC
            if int(time.time()) >= conn.token_exp or not await _is_session_active(
                conn.session_id, check_db=should_check_db
            ):
                await websocket.close(code=4401, reason="Session expired")
                break
            if should_check_db:
                last_db_check = now_mono
            try:
                frame = json.loads(raw)
            except ValueError:
                continue

            if not isinstance(frame, dict):
                continue

            msg_type = frame.get("type")
            if msg_type == "ping":
                await touch_presence_heartbeat(redis, user_id)
                await manager.send_json(conn, {"type": "pong", "ts": frame.get("ts")})
                continue

            if msg_type == "auth" and isinstance(frame.get("token"), str):
                # Support in-place token refresh without dropping WS
                try:
                    new_claims = decode_access_token(frame["token"], settings)
                    new_sid = str(new_claims["sid"])
                    if str(new_claims["sub"]) == user_id and await _is_session_active(new_sid, check_db=True):
                        conn.session_id = new_sid
                        conn.token_exp = int(new_claims["exp"])
                        last_db_check = now_mono
                    else:
                        await websocket.close(code=4401, reason="Invalid refreshed session")
                        break
                except Exception:
                    await websocket.close(code=4401, reason="Invalid refreshed token")
                    break
                continue

            if isinstance(msg_type, str) and isinstance(frame.get("payload"), dict):
                await _handle_client_event(conn, msg_type, frame["payload"])

    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.debug("ws_closed_with_error", user_id=user_id, error=str(exc))
    finally:
        is_last = manager.unregister(conn)
        if is_last:
            await clear_user_presence(redis, user_id)
            await _broadcast_presence(user_id, "offline", "", conn.server_ids)
            removed_rooms = await remove_user_from_all_voice(
                redis, list(conn.channel_ids), user_id
            )
            for cid in removed_rooms:
                await bus.publish_channel(
                    cid, "voice.leave", {"channelId": cid, "userId": user_id}
                )
            for cid in conn.channel_ids:
                wstate = await get_watch_state(redis, cid)
                if wstate and user_id in wstate.get("viewerIds", []):
                    updated = promote_next_host(wstate, user_id)
                    await save_watch_state(redis, cid, updated)
                    if updated.get("hostUserId") != wstate.get("hostUserId"):
                        await bus.publish_channel(
                            cid,
                            "watch.host",
                            {
                                "channelId": cid,
                                "hostUserId": updated["hostUserId"],
                                "hostOnlyControls": bool(updated.get("hostOnlyControls", True)),
                            },
                        )

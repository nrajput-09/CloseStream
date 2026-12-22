from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Request, Response, status
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy import select, text

from app.core.errors import NotFoundError, UnauthorizedError
from app.core.ids import new_id, new_opaque_token
from app.core.permissions import Permission
from app.core.sanitize import sanitize_text
from app.core.security import constant_time_equals, hash_token
from app.db.base import utcnow
from app.db.models import Channel, ChannelNote, ChannelTodo, ChannelWebhook, Server
from app.db.session import AsyncSessionLocal, get_redis
from app.deps import AuthDep, DbDep, RedisDep, SettingsDep, client_ip, enforce_rate_limit
from app.realtime.bus import bus
from app.schemas.messaging import CreateMessageRequest, MessageOut
from app.schemas.moderation import (
    AddChannelTodoRequest,
    ChannelNoteOut,
    ChannelTodoOut,
    ChannelWebhookOut,
    CreateWebhookRequest,
    IceConfigResponse,
    IceServerSchema,
    LiveKitTokenResponse,
    SaveChannelNoteRequest,
    TriggerWebhookRequest,
)
from app.services.message_service import create_message_record
from app.services.permissions import (
    require_server_member,
    require_server_permission,
    resolve_channel_or_dm_access,
)
from app.services.serializers import (
    serialize_message,
    serialize_note,
    serialize_todo,
    serialize_webhook,
)

router = APIRouter(tags=["productivity", "voice", "ops"])


# ---- Health, Readiness & Metrics ----
@router.get("/health", tags=["ops"])
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/ready", tags=["ops"])
async def ready() -> Response:
    try:
        async with AsyncSessionLocal() as db:
            await db.execute(text("SELECT 1"))
        redis = await get_redis()
        if redis is not None:
            await redis.ping()
        return Response(content='{"status":"ready"}', media_type="application/json")
    except Exception:
        return Response(
            content='{"status":"unavailable"}',
            media_type="application/json",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        )


@router.get("/metrics", tags=["ops"])
async def metrics(request: Request, settings: SettingsDep) -> Response:
    if settings.metrics_token:
        auth_header = request.headers.get("authorization", "")
        expected = f"Bearer {settings.metrics_token}"
        if not constant_time_equals(auth_header, expected):
            raise UnauthorizedError("Invalid metrics credentials")
    elif settings.is_production:
        raise UnauthorizedError("Metrics endpoint requires METRICS_TOKEN in production")
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


# ---- Channel Notes ----
@router.get("/channels/{channel_id}/notes", response_model=ChannelNoteOut)
async def get_channel_note(
    channel_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ChannelNoteOut:
    await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    note = await db.get(ChannelNote, channel_id)
    if note is None:
        return ChannelNoteOut(
            channel_id=channel_id,
            content="",
            updated_by=auth.user.id,
            updated_at=utcnow().isoformat(),
        )
    return serialize_note(note)


@router.put("/channels/{channel_id}/notes", response_model=ChannelNoteOut)
async def save_channel_note(
    channel_id: str,
    body: SaveChannelNoteRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> ChannelNoteOut:
    await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.SEND_MESSAGES
    )
    note = await db.get(ChannelNote, channel_id)
    if note is None:
        note = ChannelNote(
            channel_id=channel_id,
            content=sanitize_text(body.content, max_len=20000),
            updated_by=auth.user.id,
            updated_at=utcnow(),
        )
        db.add(note)
    else:
        note.content = sanitize_text(body.content, max_len=20000)
        note.updated_by = auth.user.id
        note.updated_at = utcnow()
    await db.commit()
    out = serialize_note(note)
    await bus.publish_channel(
        channel_id,
        "notes.update",
        {"channelId": channel_id, "note": out.model_dump(by_alias=True)},
    )
    return out


# ---- Channel Todos ----
async def _list_todos_serialized(db: DbDep, channel_id: str) -> list[ChannelTodoOut]:
    rows = list(
        await db.scalars(
            select(ChannelTodo)
            .where(ChannelTodo.channel_id == channel_id)
            .order_by(ChannelTodo.created_at.asc())
        )
    )
    return [serialize_todo(r) for r in rows]


@router.get("/channels/{channel_id}/todos", response_model=list[ChannelTodoOut])
async def list_todos(
    channel_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> list[ChannelTodoOut]:
    await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    return await _list_todos_serialized(db, channel_id)


@router.post("/channels/{channel_id}/todos", response_model=list[ChannelTodoOut], status_code=status.HTTP_201_CREATED)
async def add_todo(
    channel_id: str,
    body: AddChannelTodoRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> list[ChannelTodoOut]:
    await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.SEND_MESSAGES
    )
    db.add(
        ChannelTodo(
            id=new_id("td"),
            channel_id=channel_id,
            text=sanitize_text(body.text, max_len=240),
            done=False,
            created_by=auth.user.id,
        )
    )
    await db.commit()
    todos = await _list_todos_serialized(db, channel_id)
    await bus.publish_channel(
        channel_id,
        "todos.update",
        {"channelId": channel_id, "todos": [t.model_dump(by_alias=True) for t in todos]},
    )
    return todos


@router.patch("/channels/{channel_id}/todos/{todo_id}", response_model=list[ChannelTodoOut])
async def toggle_todo(
    channel_id: str, todo_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> list[ChannelTodoOut]:
    await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.SEND_MESSAGES
    )
    todo = await db.get(ChannelTodo, todo_id)
    if not todo or todo.channel_id != channel_id:
        raise NotFoundError("Todo not found")
    todo.done = not todo.done
    await db.commit()
    todos = await _list_todos_serialized(db, channel_id)
    await bus.publish_channel(
        channel_id,
        "todos.update",
        {"channelId": channel_id, "todos": [t.model_dump(by_alias=True) for t in todos]},
    )
    return todos


@router.delete("/channels/{channel_id}/todos/{todo_id}", response_model=list[ChannelTodoOut])
async def delete_todo(
    channel_id: str, todo_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> list[ChannelTodoOut]:
    # Returns 200 OK with updated list (see /docs/DECISIONS.md for HTTP 204 conflict resolution)
    await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.SEND_MESSAGES
    )
    todo = await db.get(ChannelTodo, todo_id)
    if not todo or todo.channel_id != channel_id:
        raise NotFoundError("Todo not found")
    await db.delete(todo)
    await db.commit()
    todos = await _list_todos_serialized(db, channel_id)
    await bus.publish_channel(
        channel_id,
        "todos.update",
        {"channelId": channel_id, "todos": [t.model_dump(by_alias=True) for t in todos]},
    )
    return todos


# ---- Webhooks ----
@router.get("/servers/{server_id}/webhooks", response_model=list[ChannelWebhookOut])
async def list_webhooks(
    server_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> list[ChannelWebhookOut]:
    await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_SERVER
    )
    rows = list(
        await db.scalars(select(ChannelWebhook).where(ChannelWebhook.server_id == server_id))
    )
    return [serialize_webhook(w) for w in rows]


@router.post("/servers/{server_id}/webhooks", response_model=ChannelWebhookOut, status_code=status.HTTP_201_CREATED)
async def create_webhook(
    server_id: str,
    body: CreateWebhookRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> ChannelWebhookOut:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_SERVER
    )
    ch = await db.get(Channel, body.channel_id)
    if not ch or ch.server_id != server.id:
        raise NotFoundError("Channel not found in server")
    raw_secret = new_opaque_token(32)
    wh = ChannelWebhook(
        id=new_id("wh"),
        server_id=server.id,
        channel_id=ch.id,
        name=sanitize_text(body.name, max_len=64),
        token_hash=hash_token(raw_secret),
        token_preview=raw_secret[:8] + "...",
        created_by=auth.user.id,
    )
    db.add(wh)
    await db.commit()
    return ChannelWebhookOut(
        id=wh.id,
        server_id=wh.server_id,
        channel_id=wh.channel_id,
        name=wh.name,
        token=raw_secret,
        url=f"/webhooks/{wh.id}/{raw_secret}/trigger",
        created_by=auth.user.id,
        created_at=wh.created_at.isoformat(),
    )


@router.delete("/webhooks/{webhook_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_webhook(
    webhook_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> Response:
    wh = await db.get(ChannelWebhook, webhook_id)
    if not wh:
        raise NotFoundError("Webhook not found")
    await require_server_permission(
        db, redis, wh.server_id, auth.user.id, Permission.MANAGE_SERVER
    )
    await db.delete(wh)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/webhooks/{channel_id}/trigger", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def trigger_webhook_authenticated(
    channel_id: str,
    body: TriggerWebhookRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> MessageOut:
    """Contract-compatible authenticated webhook trigger called by frontend."""
    await enforce_rate_limit(redis, f"rl:wh:{auth.user.id}", limit=15, window_sec=60)
    _, server, channel, _, _ = await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.MANAGE_SERVER
    )
    msg = await create_message_record(
        db=db,
        redis=redis,
        channel_id=channel_id,
        author_id=auth.user.id,
        body=CreateMessageRequest(content=body.content),
        server=server,
        channel=channel,
        bot_name=body.bot_name,
    )
    await db.commit()
    out = await serialize_message(db, msg)
    await bus.publish_channel(
        channel_id, "message.create", {"channelId": channel_id, "message": out.model_dump(by_alias=True)}
    )
    return out


@router.post("/webhooks/{webhook_id}/{token}/trigger", response_model=MessageOut, status_code=status.HTTP_201_CREATED)
async def trigger_webhook_by_secret(
    webhook_id: str,
    token: str,
    body: TriggerWebhookRequest,
    request: Request,
    db: DbDep,
    redis: RedisDep,
) -> MessageOut:
    """External webhook trigger guarded by unguessable per-webhook secret token."""
    await enforce_rate_limit(redis, f"rl:wh_ext:{client_ip(request)}", limit=20, window_sec=60)
    await enforce_rate_limit(redis, f"rl:wh_id:{webhook_id}", limit=30, window_sec=60)
    if len(token) < 16 or len(token) > 256:
        raise UnauthorizedError("Invalid webhook credentials")
    wh = await db.get(ChannelWebhook, webhook_id)
    if not wh or not constant_time_equals(wh.token_hash, hash_token(token)):
        raise UnauthorizedError("Invalid webhook credentials")
    ch = await db.get(Channel, wh.channel_id)
    if not ch:
        raise NotFoundError("Webhook target channel no longer exists")
    srv = await db.get(Server, ch.server_id)
    msg = await create_message_record(
        db=db,
        redis=redis,
        channel_id=ch.id,
        author_id=wh.created_by or "webhook",
        body=CreateMessageRequest(content=body.content),
        server=srv,
        channel=ch,
        bot_name=body.bot_name or wh.name,
    )
    await db.commit()
    out = await serialize_message(db, msg)
    await bus.publish_channel(
        wh.channel_id,
        "message.create",
        {"channelId": wh.channel_id, "message": out.model_dump(by_alias=True)},
    )
    return out


# ---- Voice ICE / LiveKit SFU ----
@router.get("/voice/ice-config", response_model=IceConfigResponse)
async def get_ice_config(auth: AuthDep, settings: SettingsDep) -> IceConfigResponse:
    ice_servers = [IceServerSchema(urls=settings.stun_url_list)]
    if settings.turn_url:
        ice_servers.append(
            IceServerSchema(
                urls=[url.strip() for url in settings.turn_url.split(',') if url.strip()],
                username=settings.turn_username or None,
                credential=settings.turn_credential or None,
            )
        )
    return IceConfigResponse(
        ice_servers=ice_servers,
        livekit_enabled=settings.livekit_enabled,
        livekit_url=settings.livekit_url if settings.livekit_enabled else None,
    )


@router.post("/voice/{channel_id}/token", response_model=LiveKitTokenResponse)
async def mint_livekit_token(
    channel_id: str,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> LiveKitTokenResponse:
    await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.CONNECT_VOICE
    )
    if not settings.livekit_enabled:
        raise NotFoundError("LiveKit SFU is not enabled on this server")
    from livekit import api as livekit_api

    token = (
        livekit_api.AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
        .with_identity(auth.user.id)
        .with_name(auth.user.display_name)
        .with_ttl(timedelta(hours=1))
        .with_grants(livekit_api.VideoGrants(room_join=True, room=channel_id))
        .to_jwt()
    )
    return LiveKitTokenResponse(token=token, url=settings.livekit_url, room=channel_id)

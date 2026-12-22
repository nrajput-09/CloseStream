from __future__ import annotations

from datetime import datetime

from fastapi import APIRouter, Form, Query, Response, UploadFile, status
from sqlalchemy import select

from app.core.errors import BadRequestError, ForbiddenError, NotFoundError, PayloadTooLargeError
from app.core.ids import new_id
from app.core.permissions import Permission, has_permission
from app.core.sanitize import sanitize_text, sanitize_url
from app.db.models import (
    EventRsvp,
    SavedRecording,
    ServerEvent,
    SharedFile,
    SharedFileContent,
    SoundboardClip,
)
from app.deps import AuthDep, DbDep, RedisDep, SettingsDep, enforce_rate_limit
from app.realtime.bus import bus
from app.schemas.social import (
    CompleteUploadRequest,
    CreateEventRequest,
    CreateRecordingRequest,
    CreateSharedFileRequest,
    CreateSoundboardClipRequest,
    PresignUploadRequest,
    PresignUploadResponse,
    RsvpEventRequest,
    SavedRecordingOut,
    ServerEventOut,
    SharedFileItemOut,
    SoundboardClipOut,
)
from app.services.permissions import (
    get_effective_server_permissions,
    require_server_member,
    require_server_permission,
    resolve_channel_or_dm_access,
    user_can_view_channel,
)
from app.services.serializers import (
    serialize_events_bulk,
    serialize_recording,
    serialize_shared_file,
    serialize_soundboard,
)
from app.services.storage import (
    ObjectStorage,
    check_storage_quotas,
    sniff_magic_mime,
    strip_image_exif,
    validate_upload_mime,
)

router = APIRouter(tags=["media", "events"])

MAX_DIRECT_UPLOAD_BYTES = 4 * 1024 * 1024


@router.get("/servers/{server_id}/soundboard", response_model=list[SoundboardClipOut])
async def list_soundboard(server_id: str, auth: AuthDep, db: DbDep) -> list[SoundboardClipOut]:
    await require_server_member(db, server_id, auth.user.id)
    rows = list(
        await db.scalars(select(SoundboardClip).where(SoundboardClip.server_id == server_id))
    )
    return [serialize_soundboard(r) for r in rows]


@router.post("/servers/{server_id}/soundboard", response_model=SoundboardClipOut, status_code=status.HTTP_201_CREATED)
async def add_soundboard_clip(
    server_id: str,
    body: CreateSoundboardClipRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
) -> SoundboardClipOut:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_EMOJIS
    )
    audio_url = body.audio_data_url
    if audio_url is not None:
        cleaned = audio_url.strip()
        if cleaned.startswith("data:"):
            if not cleaned.lower().startswith(
                ("data:audio/mpeg", "data:audio/ogg", "data:audio/wav", "data:audio/webm", "data:audio/mp4")
            ):
                raise BadRequestError("Soundboard audio data URI must be a supported audio MIME type")
            audio_url = cleaned
        else:
            audio_url = sanitize_url(cleaned)
            if audio_url is None:
                raise BadRequestError("Invalid soundboard audio URL")
    clip = SoundboardClip(
        id=new_id("sb"),
        server_id=server.id,
        name=sanitize_text(body.name, max_len=48),
        emoji=sanitize_text(body.emoji, max_len=16),
        audio_data_url=audio_url,
        uploaded_by=auth.user.id,
    )
    db.add(clip)
    await db.commit()
    await bus.publish_server(server.id, "server.sync", {"serverId": server.id})
    return serialize_soundboard(clip)


@router.delete("/servers/{server_id}/soundboard/{clip_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_soundboard_clip(
    server_id: str, clip_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> Response:
    server, _, _ = await require_server_permission(
        db, redis, server_id, auth.user.id, Permission.MANAGE_EMOJIS
    )
    clip = await db.get(SoundboardClip, clip_id)
    if not clip or clip.server_id != server.id:
        raise NotFoundError("Soundboard clip not found")
    await db.delete(clip)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/events", response_model=list[ServerEventOut])
async def list_events(
    auth: AuthDep,
    db: DbDep,
    server_id: str | None = Query(default=None, alias="serverId"),
) -> list[ServerEventOut]:
    if server_id:
        await require_server_member(db, server_id, auth.user.id)
        rows = list(
            await db.scalars(
                select(ServerEvent)
                .where(ServerEvent.server_id == server_id)
                .order_by(ServerEvent.start_at.asc())
            )
        )
    else:
        from app.db.models import ServerMember

        sids = list(
            await db.scalars(
                select(ServerMember.server_id).where(ServerMember.user_id == auth.user.id)
            )
        )
        rows = (
            list(
                await db.scalars(
                    select(ServerEvent)
                    .where(ServerEvent.server_id.in_(sids))
                    .order_by(ServerEvent.start_at.asc())
                )
            )
            if sids
            else []
        )
    return await serialize_events_bulk(db, rows)


@router.post("/events", response_model=ServerEventOut, status_code=status.HTTP_201_CREATED)
async def create_event(
    body: CreateEventRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> ServerEventOut:
    server, _, _ = await require_server_permission(
        db, redis, body.server_id, auth.user.id, Permission.MANAGE_EVENTS
    )
    try:
        start_at = datetime.fromisoformat(body.start_at.replace("Z", "+00:00"))
    except ValueError:
        raise BadRequestError("Invalid event startAt timestamp")
    ev = ServerEvent(
        id=new_id("evt"),
        server_id=server.id,
        title=sanitize_text(body.title, max_len=120),
        description=sanitize_text(body.description, max_len=2000),
        video_url=sanitize_url(body.video_url),
        source_type=body.source_type,
        start_at=start_at,
        created_by=auth.user.id,
    )
    db.add(ev)
    await db.commit()
    await bus.publish_server(server.id, "event.sync", {"serverId": server.id})
    return (await serialize_events_bulk(db, [ev]))[0]


@router.post("/events/{event_id}/rsvp", response_model=ServerEventOut)
async def rsvp_event(
    event_id: str, body: RsvpEventRequest, auth: AuthDep, db: DbDep
) -> ServerEventOut:
    ev = await db.get(ServerEvent, event_id)
    if not ev:
        raise NotFoundError("Event not found")
    await require_server_member(db, ev.server_id, auth.user.id)
    existing = await db.get(EventRsvp, (event_id, auth.user.id))
    if existing:
        existing.status = body.status
    else:
        db.add(EventRsvp(event_id=event_id, user_id=auth.user.id, status=body.status))
    await db.commit()
    await bus.publish_server(ev.server_id, "event.sync", {"serverId": ev.server_id})
    return (await serialize_events_bulk(db, [ev]))[0]


@router.delete("/events/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(
    event_id: str, auth: AuthDep, db: DbDep, redis: RedisDep
) -> Response:
    ev = await db.get(ServerEvent, event_id)
    if not ev:
        raise NotFoundError("Event not found")
    server, _ = await require_server_member(db, ev.server_id, auth.user.id)
    perms = await get_effective_server_permissions(db, redis, server, auth.user.id)
    if ev.created_by != auth.user.id and not has_permission(perms, Permission.MANAGE_EVENTS):
        raise ForbiddenError("Only the event host or managers can delete this event")
    sid = ev.server_id
    await db.delete(ev)
    await db.commit()
    await bus.publish_server(sid, "event.sync", {"serverId": sid})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/files", response_model=list[SharedFileItemOut])
async def list_files(
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
    server_id: str | None = Query(default=None, alias="serverId"),
    channel_id: str | None = Query(default=None, alias="channelId"),
) -> list[SharedFileItemOut]:
    stmt = select(SharedFile).where(SharedFile.completed.is_(True))
    if channel_id:
        await resolve_channel_or_dm_access(
            db, redis, channel_id, auth.user.id, Permission.VIEW_CHANNEL
        )
        stmt = stmt.where(SharedFile.channel_id == channel_id)
    elif server_id:
        await require_server_member(db, server_id, auth.user.id)
        stmt = stmt.where(SharedFile.server_id == server_id)
    else:
        stmt = stmt.where(SharedFile.uploader_id == auth.user.id)
    rows = list(await db.scalars(stmt.order_by(SharedFile.created_at.desc())))
    if server_id and not channel_id:
        visible_channels = {
            channel_id for channel_id in {item.channel_id for item in rows}
            if await user_can_view_channel(db, redis, channel_id, auth.user.id)
        }
        rows = [item for item in rows if item.channel_id in visible_channels]
    return [serialize_shared_file(r) for r in rows]


@router.post("/files", response_model=SharedFileItemOut, status_code=status.HTTP_201_CREATED)
async def add_shared_file(
    body: CreateSharedFileRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> SharedFileItemOut:
    await enforce_rate_limit(redis, f"rl:presign:{auth.user.id}", limit=30, window_sec=300)
    scope, server, _, _, _ = await resolve_channel_or_dm_access(
        db, redis, body.channel_id, auth.user.id, Permission.ATTACH_FILES
    )
    resolved_server_id = server.id if (scope == "channel" and server is not None) else None
    existing_file = await db.get(SharedFile, body.id)
    if existing_file is not None:
        raise ForbiddenError("A file with that ID already exists")
    await check_storage_quotas(db, settings, auth.user.id, resolved_server_id, body.size_bytes)
    item = SharedFile(
        id=body.id,
        channel_id=body.channel_id,
        server_id=resolved_server_id,
        uploader_id=auth.user.id,
        name=sanitize_text(body.name, max_len=255),
        mime_type=validate_upload_mime(body.mime_type, body.name),
        size_bytes=body.size_bytes,
        kind=body.kind,
        fallback_url=sanitize_url(body.fallback_url),
        completed=True,
    )
    db.add(item)
    await db.commit()
    await bus.publish_channel(body.channel_id, "vault.sync", {"channelId": body.channel_id})
    return serialize_shared_file(item)


@router.delete("/files/{file_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_shared_file(
    file_id: str, auth: AuthDep, db: DbDep, redis: RedisDep, settings: SettingsDep
) -> Response:
    item = await db.get(SharedFile, file_id)
    if not item:
        raise NotFoundError("File not found")
    can_delete = item.uploader_id == auth.user.id
    if not can_delete and item.server_id:
        server, _ = await require_server_member(db, item.server_id, auth.user.id)
        perms = await get_effective_server_permissions(db, redis, server, auth.user.id)
        can_delete = has_permission(perms, Permission.MANAGE_MESSAGES)
    if not can_delete:
        raise ForbiddenError("Missing permission to delete this file")

    channel_id = item.channel_id
    object_key = item.object_key
    await db.delete(item)
    await db.commit()
    if object_key:
        try:
            await ObjectStorage(settings).delete_object(object_key)
        except Exception:
            pass
    await bus.publish_channel(channel_id, "vault.sync", {"channelId": channel_id})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/uploads/presign", response_model=PresignUploadResponse)
async def presign_upload(
    body: PresignUploadRequest,
    auth: AuthDep,
    db: DbDep,
    redis: RedisDep,
    settings: SettingsDep,
) -> PresignUploadResponse:
    await enforce_rate_limit(redis, f"rl:presign:{auth.user.id}", limit=30, window_sec=300)
    if not settings.s3_access_key or not settings.s3_secret_key:
        raise BadRequestError("Large file uploads require configured object storage")
    scope, server, _, _, _ = await resolve_channel_or_dm_access(
        db, redis, body.channel_id, auth.user.id, Permission.ATTACH_FILES
    )
    resolved_server_id = server.id if (scope == "channel" and server is not None) else None
    clean_mime = validate_upload_mime(body.mime_type, body.filename)
    await check_storage_quotas(db, settings, auth.user.id, resolved_server_id, body.size_bytes)

    storage = ObjectStorage(settings)
    object_key = storage.build_object_key(resolved_server_id or auth.user.id, body.filename)
    upload_url = await storage.presign_put(object_key, clean_mime, body.size_bytes, expires_in_sec=900)
    public_url = storage.public_url_for(object_key)
    file_id = new_id("file")
    db.add(
        SharedFile(
            id=file_id,
            channel_id=body.channel_id,
            server_id=resolved_server_id,
            uploader_id=auth.user.id,
            name=sanitize_text(body.filename, max_len=255),
            mime_type=clean_mime,
            size_bytes=body.size_bytes,
            kind=body.kind,
            object_key=object_key,
            fallback_url=public_url,
            completed=False,
        )
    )
    await db.commit()
    return PresignUploadResponse(
        file_id=file_id,
        object_key=object_key,
        upload_url=upload_url,
        public_url=public_url,
        expires_in_sec=900,
    )


@router.post(
    "/uploads/direct", response_model=SharedFileItemOut, status_code=status.HTTP_201_CREATED
)
async def upload_direct(
    auth: AuthDep, db: DbDep, redis: RedisDep, settings: SettingsDep,
    file: UploadFile, channel_id: str = Form(..., alias="channelId"),
) -> SharedFileItemOut:
    await enforce_rate_limit(redis, f"rl:upload:{auth.user.id}", limit=30, window_sec=300)
    scope, server, _, _, _ = await resolve_channel_or_dm_access(
        db, redis, channel_id, auth.user.id, Permission.ATTACH_FILES
    )
    server_id = server.id if scope == "channel" and server is not None else None
    filename = file.filename or "shared-file"
    mime = validate_upload_mime(file.content_type or "application/octet-stream", filename)
    raw = await file.read(MAX_DIRECT_UPLOAD_BYTES + 1)
    if len(raw) > MAX_DIRECT_UPLOAD_BYTES:
        raise PayloadTooLargeError("Direct uploads are limited to 4 MB")
    if mime.startswith(("image/", "video/", "audio/", "application/pdf")):
        sniffed = sniff_magic_mime(raw[:64])
        # WebM can contain either video or audio, including voice notes.
        if sniffed != mime and not (sniffed == "video/webm" and mime == "audio/webm"):
            raise BadRequestError("Uploaded file content does not match the declared MIME type")
    data = strip_image_exif(raw, mime)
    await check_storage_quotas(db, settings, auth.user.id, server_id, len(data))
    kind = mime.split("/")[0] if mime.startswith(("audio/", "video/", "image/")) else "document"
    file_id = new_id("file")
    item = SharedFile(
        id=file_id, channel_id=channel_id, server_id=server_id, uploader_id=auth.user.id,
        name=sanitize_text(filename, max_len=255), mime_type=mime, size_bytes=len(data), kind=kind,
        fallback_url=f"/files/{file_id}/content", completed=True,
    )
    db.add(item)
    await db.flush()
    db.add(SharedFileContent(file_id=file_id, data=data))
    await db.commit()
    await bus.publish_channel(channel_id, "vault.sync", {"channelId": channel_id})
    return serialize_shared_file(item)


@router.get("/files/{file_id}/content")
async def get_file_content(file_id: str, auth: AuthDep, db: DbDep, redis: RedisDep) -> Response:
    item = await db.get(SharedFile, file_id)
    if item is None or not item.completed:
        raise NotFoundError("File not found")
    await resolve_channel_or_dm_access(
        db, redis, item.channel_id, auth.user.id, Permission.VIEW_CHANNEL
    )
    content = await db.get(SharedFileContent, file_id)
    if content is None:
        raise NotFoundError("File content not found")
    return Response(
        content=content.data, media_type=item.mime_type,
        headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"},
    )


@router.post("/uploads/complete", response_model=SharedFileItemOut)
async def complete_upload(
    body: CompleteUploadRequest,
    auth: AuthDep,
    db: DbDep,
    settings: SettingsDep,
) -> SharedFileItemOut:
    item = await db.get(SharedFile, body.file_id)
    if not item or item.uploader_id != auth.user.id:
        raise NotFoundError("Pending upload not found")
    if item.completed:
        return serialize_shared_file(item)
    if item.object_key:
        verified_size = await ObjectStorage(settings).head_and_verify(item.object_key, item.mime_type)
        item.size_bytes = verified_size
    item.completed = True
    await db.commit()
    await bus.publish_channel(item.channel_id, "vault.sync", {"channelId": item.channel_id})
    return serialize_shared_file(item)


@router.get("/recordings", response_model=list[SavedRecordingOut])
async def list_recordings(auth: AuthDep, db: DbDep) -> list[SavedRecordingOut]:
    rows = list(
        await db.scalars(
            select(SavedRecording)
            .where(SavedRecording.user_id == auth.user.id)
            .order_by(SavedRecording.created_at.desc())
        )
    )
    return [serialize_recording(r) for r in rows]


@router.post("/recordings", response_model=SavedRecordingOut, status_code=status.HTTP_201_CREATED)
async def add_recording(
    body: CreateRecordingRequest, auth: AuthDep, db: DbDep, redis: RedisDep
) -> SavedRecordingOut:
    await enforce_rate_limit(redis, f"rl:rec_add:{auth.user.id}", limit=30, window_sec=300)
    if body.vault_file_id:
        vf = await db.get(SharedFile, body.vault_file_id)
        if not vf:
            raise NotFoundError("Referenced vault file not found")
        if vf.uploader_id != auth.user.id:
            await resolve_channel_or_dm_access(
                db, redis, vf.channel_id, auth.user.id, Permission.VIEW_CHANNEL
            )
    rec = SavedRecording(
        id=new_id("rec"),
        user_id=auth.user.id,
        title=sanitize_text(body.title, max_len=140),
        channel_name=sanitize_text(body.channel_name, max_len=80),
        duration_sec=body.duration_sec,
        size_bytes=body.size_bytes,
        vault_file_id=body.vault_file_id,
    )
    db.add(rec)
    await db.commit()
    return serialize_recording(rec)


@router.delete("/recordings/{recording_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_recording(recording_id: str, auth: AuthDep, db: DbDep) -> Response:
    rec = await db.get(SavedRecording, recording_id)
    if not rec or rec.user_id != auth.user.id:
        raise NotFoundError("Recording not found")
    await db.delete(rec)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

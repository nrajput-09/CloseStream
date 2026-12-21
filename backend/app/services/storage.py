from __future__ import annotations

import io
import re
from pathlib import PurePosixPath

import aioboto3
from PIL import Image
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.core.errors import BadRequestError, PayloadTooLargeError
from app.core.ids import new_id
from app.db.models import SharedFile

ALLOWED_UPLOAD_MIME_PREFIXES = (
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif",
    "video/mp4",
    "video/webm",
    "video/quicktime",
    "audio/mpeg",
    "audio/ogg",
    "audio/wav",
    "audio/webm",
    "text/plain",
    "text/vtt",
    "application/x-subrip",
    "application/pdf",
)

FORBIDDEN_EXTENSIONS = {
    ".exe",
    ".dll",
    ".bat",
    ".cmd",
    ".sh",
    ".ps1",
    ".js",
    ".mjs",
    ".html",
    ".htm",
    ".svg",
    ".php",
}

_SAFE_NAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def sanitize_filename(filename: str) -> str:
    base = PurePosixPath(filename.replace("\\", "/")).name.strip()
    if not base:
        raise BadRequestError("Invalid filename")
    ext = PurePosixPath(base).suffix.lower()
    if ext in FORBIDDEN_EXTENSIONS:
        raise BadRequestError(f"File type '{ext}' is not allowed")
    cleaned = _SAFE_NAME_RE.sub("_", base).strip("._") or "upload"
    return cleaned[:180]


def validate_upload_mime(mime_type: str, filename: str) -> str:
    normalized = mime_type.split(";")[0].strip().lower()
    if normalized not in ALLOWED_UPLOAD_MIME_PREFIXES:
        raise BadRequestError(f"MIME type '{normalized}' is not allowed")
    sanitize_filename(filename)
    return normalized


def sniff_magic_mime(data: bytes) -> str | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        return "audio/wav"
    if len(data) >= 12 and data[4:8] == b"ftyp":
        brand = data[8:12]
        if brand == b"qt  ":
            return "video/quicktime"
        return "video/mp4"
    if data.startswith(b"\x1a\x45\xdf\xa3"):
        return "video/webm"
    if data.startswith(b"OggS"):
        return "audio/ogg"
    if data.startswith(b"ID3") or data[:2] in (b"\xff\xfb", b"\xff\xf3"):
        return "audio/mpeg"
    return None


def strip_image_exif(data: bytes, mime_type: str) -> bytes:
    """Re-encode raster images without EXIF/metadata to protect uploader privacy."""
    if mime_type not in {"image/jpeg", "image/png", "image/webp"}:
        return data
    try:
        Image.MAX_IMAGE_PIXELS = 25_000_000
        with Image.open(io.BytesIO(data)) as raw_img:
            out = io.BytesIO()
            fmt = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}[mime_type]
            img_out: Image.Image = (
                raw_img.convert("RGB")
                if fmt == "JPEG" and raw_img.mode in ("RGBA", "P")
                else raw_img
            )
            img_out.save(out, format=fmt)
            return out.getvalue()
    except Exception:
        raise BadRequestError("Invalid image payload") from None


async def check_storage_quotas(
    db: AsyncSession,
    settings: Settings,
    user_id: str,
    server_id: str | None,
    incoming_bytes: int,
) -> None:
    if incoming_bytes <= 0:
        raise BadRequestError("File size must be positive")
    if incoming_bytes > settings.max_upload_size_bytes:
        max_mb = settings.max_upload_size_bytes // (1024 * 1024)
        raise PayloadTooLargeError(f"File exceeds maximum allowed size of {max_mb} MB")

    user_used = await db.scalar(
        select(func.coalesce(func.sum(SharedFile.size_bytes), 0)).where(
            SharedFile.uploader_id == user_id
        )
    )
    if int(user_used or 0) + incoming_bytes > settings.user_storage_quota_bytes:
        raise PayloadTooLargeError("Personal storage quota exceeded")

    if server_id:
        server_used = await db.scalar(
            select(func.coalesce(func.sum(SharedFile.size_bytes), 0)).where(
                SharedFile.server_id == server_id
            )
        )
        if int(server_used or 0) + incoming_bytes > settings.server_storage_quota_bytes:
            raise PayloadTooLargeError("Server storage quota exceeded")


class ObjectStorage:
    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._session = aioboto3.Session()

    def build_object_key(self, owner_scope: str, filename: str) -> str:
        safe = sanitize_filename(filename)
        return f"uploads/{owner_scope}/{new_id('f')}_{safe}"

    def public_url_for(self, object_key: str) -> str:
        if self._settings.s3_public_base_url:
            return f"{self._settings.s3_public_base_url.rstrip('/')}/{object_key}"
        if self._settings.s3_endpoint_url:
            base = self._settings.s3_endpoint_url.rstrip("/")
            return f"{base}/{self._settings.s3_bucket}/{object_key}"
        return (
            f"https://{self._settings.s3_bucket}.s3.{self._settings.s3_region}"
            f".amazonaws.com/{object_key}"
        )

    async def presign_put(
        self,
        object_key: str,
        mime_type: str,
        size_bytes: int,
        expires_in_sec: int = 900,
    ) -> str:
        async with self._session.client(
            "s3",
            endpoint_url=self._settings.s3_endpoint_url or None,
            aws_access_key_id=self._settings.s3_access_key or None,
            aws_secret_access_key=self._settings.s3_secret_key or None,
            region_name=self._settings.s3_region,
        ) as s3:
            url: str = await s3.generate_presigned_url(
                ClientMethod="put_object",
                Params={
                    "Bucket": self._settings.s3_bucket,
                    "Key": object_key,
                    "ContentType": mime_type,
                    "ContentLength": size_bytes,
                },
                ExpiresIn=expires_in_sec,
            )
            return url

    async def head_and_verify(self, object_key: str, expected_mime: str) -> int:
        async with self._session.client(
            "s3",
            endpoint_url=self._settings.s3_endpoint_url or None,
            aws_access_key_id=self._settings.s3_access_key or None,
            aws_secret_access_key=self._settings.s3_secret_key or None,
            region_name=self._settings.s3_region,
        ) as s3:
            meta = await s3.head_object(Bucket=self._settings.s3_bucket, Key=object_key)
            size = int(meta.get("ContentLength", 0))
            if expected_mime.startswith(("image/", "video/", "audio/", "application/pdf")):
                sample_resp = await s3.get_object(
                    Bucket=self._settings.s3_bucket,
                    Key=object_key,
                    Range="bytes=0-64",
                )
                sample = await sample_resp["Body"].read()
                sniffed = sniff_magic_mime(sample)
                if sniffed is None or sniffed.split("/")[0] != expected_mime.split("/")[0]:
                    await s3.delete_object(Bucket=self._settings.s3_bucket, Key=object_key)
                    raise BadRequestError("Uploaded file content does not match declared MIME type")
            if (
                expected_mime in {"image/jpeg", "image/png", "image/webp"}
                and size <= 25 * 1024 * 1024
            ):
                obj = await s3.get_object(Bucket=self._settings.s3_bucket, Key=object_key)
                raw = await obj["Body"].read()
                cleaned = strip_image_exif(raw, expected_mime)
                await s3.put_object(
                    Bucket=self._settings.s3_bucket,
                    Key=object_key,
                    Body=cleaned,
                    ContentType=expected_mime,
                )
                size = len(cleaned)
            return size

    async def delete_object(self, object_key: str) -> None:
        async with self._session.client(
            "s3",
            endpoint_url=self._settings.s3_endpoint_url or None,
            aws_access_key_id=self._settings.s3_access_key or None,
            aws_secret_access_key=self._settings.s3_secret_key or None,
            region_name=self._settings.s3_region,
        ) as s3:
            await s3.delete_object(Bucket=self._settings.s3_bucket, Key=object_key)

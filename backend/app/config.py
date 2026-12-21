from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    env: Literal["development", "staging", "production"] = "development"
    log_level: str = "INFO"
    debug: bool = False

    # Required secrets — fail fast if missing or weak
    jwt_secret: str = Field(..., min_length=32)
    jwt_algorithm: Literal["HS256"] = "HS256"
    access_token_ttl_min: int = Field(default=15, ge=5, le=60)
    refresh_token_ttl_days: int = Field(default=30, ge=1, le=90)
    pending_2fa_ttl_min: int = Field(default=5, ge=1, le=15)
    password_reset_ttl_min: int = Field(default=30, ge=5, le=120)

    totp_encryption_key: str = Field(..., min_length=32)

    database_url: str = Field(..., min_length=10)
    redis_url: str = Field(..., min_length=8)

    cors_origins: str = "http://localhost:3000"
    public_app_url: str = "http://localhost:3000"
    cookie_secure: bool = True
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    cookie_domain: str | None = None
    trusted_proxy_hops: int = Field(default=0, ge=0, le=5)
    metrics_token: str = ""

    max_request_body_bytes: int = 10 * 1024 * 1024
    max_upload_size_bytes: int = 50 * 1024 * 1024
    user_storage_quota_bytes: int = 500 * 1024 * 1024
    server_storage_quota_bytes: int = 5 * 1024 * 1024 * 1024

    s3_endpoint_url: str | None = None
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_bucket: str = "closestream"
    s3_region: str = "us-east-1"
    s3_public_base_url: str = ""

    stun_urls: str = "stun:stun.l.google.com:19302"
    turn_url: str = ""
    turn_username: str = ""
    turn_credential: str = ""

    livekit_enabled: bool = False
    livekit_url: str = ""
    livekit_api_key: str = ""
    livekit_api_secret: str = ""

    sentry_dsn: str = ""

    email_backend: Literal["console", "smtp"] = "console"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    email_from: str = "noreply@closestream.app"

    scheduler_interval_sec: int = Field(default=15, ge=5, le=300)
    thread_auto_archive_hours: int = Field(default=72, ge=1, le=720)

    @property
    def cors_origin_list(self) -> list[str]:
        origins = [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]
        if "*" in origins:
            raise ValueError("Wildcard CORS origin '*' is forbidden when credentials are enabled")
        return origins

    @property
    def stun_url_list(self) -> list[str]:
        return [u.strip() for u in self.stun_urls.split(",") if u.strip()]

    @property
    def is_production(self) -> bool:
        return self.env == "production"

    @field_validator("cookie_domain", mode="before")
    @classmethod
    def empty_domain_to_none(cls, v: str | None) -> str | None:
        if v is None or v.strip() == "":
            return None
        return v.strip()

    @model_validator(mode="after")
    def validate_production_constraints(self) -> Settings:
        # Touch property to reject wildcard CORS immediately on startup
        _ = self.cors_origin_list
        if self.is_production and not self.cookie_secure:
            raise ValueError("COOKIE_SECURE must be true in production")
        if self.cookie_samesite == "none" and not self.cookie_secure:
            raise ValueError("COOKIE_SECURE must be true when COOKIE_SAMESITE=none")
        if self.livekit_enabled and not (
            self.livekit_url and self.livekit_api_key and self.livekit_api_secret
        ):
            raise ValueError(
                "LIVEKIT_URL, LIVEKIT_API_KEY, and LIVEKIT_API_SECRET are required "
                "when LIVEKIT_ENABLED=true"
            )
        return self


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]

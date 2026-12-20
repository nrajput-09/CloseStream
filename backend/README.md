# CloseStream Backend

Production-ready FastAPI backend implementing the CloseStream REST + WebSocket API contract (`/docs/API.md`, `/src/types/index.ts`, `/src/lib/permissions.ts`).

## Architecture

```mermaid
flowchart LR
  FE[React Frontend] -->|REST + Bearer JWT + Refresh Cookie| API[FastAPI API]
  FE -->|WebSocket /ws (first-frame auth)| API
  API --> PG[(PostgreSQL 16)]
  API --> RD[(Redis 7: Pub/Sub, Rate Limits, Presence, Watch State)]
  API --> S3[(S3 / MinIO / R2)]
  WK[Background Worker] --> PG
  WK --> RD
  API -.-> LK[Optional LiveKit SFU]
```

## Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` and fill in generated secrets:
   ```bash
   cp .env.example .env
   python3 -c "import secrets; print('JWT_SECRET=' + secrets.token_urlsafe(48))"
   python3 -c "from cryptography.fernet import Fernet; print('TOTP_ENCRYPTION_KEY=' + Fernet.generate_key().decode())"
   ```
   Also set `POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, and optional `SEED_DEFAULT_PASSWORD` for local dev.

2. Start all services:
   ```bash
   make up
   # Or with optional LiveKit SFU profile:
   make up-livekit
   ```

3. Seed demo crew (`Aarav`, `Mia`, `Kenji`, `Zoe` + `Weekend Crew` server):
   ```bash
   docker compose exec api python -m app.db.seed
   ```

4. Reset local database completely:
   ```bash
   docker compose exec api alembic downgrade base
   docker compose exec api alembic upgrade head
   docker compose exec api python -m app.db.seed
   ```

## Connecting the React Frontend

Set these environment variables when building/running the frontend:

```env
VITE_API_URL=http://localhost:8000
VITE_WS_URL=ws://localhost:8000
```

- **Auth cookies**: The refresh cookie (`cs_refresh`) is `httpOnly`, `Path=/auth`, `SameSite=Lax` (set `COOKIE_SECURE=false` only for local HTTP; must be `true` in production).
- **CORS**: Set `CORS_ORIGINS` to the exact frontend origin(s), comma-separated (e.g. `https://app.closestream.example`). Wildcard `*` is rejected at startup.
- **Cross-site deployments**: If the frontend and API live on different registrable domains, set `COOKIE_SAMESITE=none` and `COOKIE_SECURE=true` over HTTPS.

## Key Environment Variables

| Variable | Description |
|---|---|
| `ENV` | `development`, `staging`, or `production` (disables `/docs` and `previewToken` in prod) |
| `JWT_SECRET` | Random secret >= 32 chars used for HS256 access tokens (15m TTL) |
| `TOTP_ENCRYPTION_KEY` | Fernet key encrypting TOTP secrets at rest |
| `DATABASE_URL` | `postgresql+asyncpg://...` |
| `REDIS_URL` | `redis://...` or `rediss://...` |
| `CORS_ORIGINS` | Exact allowed frontend origins (no `*`) |
| `COOKIE_SECURE` | `true` in production |
| `S3_ENDPOINT_URL`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_BUCKET` | S3 / MinIO / Cloudflare R2 credentials |
| `STUN_URLS`, `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` | WebRTC ICE configuration |
| `LIVEKIT_ENABLED`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Optional LiveKit SFU room tokens |
| `SENTRY_DSN` | Optional Sentry error reporting DSN |

## Deployment Guide

- **API + Worker**: Deploy `backend/Dockerfile` on Render, Railway, or Fly.io.
  - Web service runs `alembic upgrade head && gunicorn app.main:app -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000 --workers 2`.
  - Worker service runs `python -m app.tasks.worker`.
- **PostgreSQL 16**: Provision on Neon or Supabase and pass the `postgresql+asyncpg://` URL.
- **Redis 7**: Provision on Upstash Redis (`rediss://...`) for pub/sub, rate limits, presence, and watch-party state.
- **Object Storage**: Cloudflare R2 or AWS S3 with CORS configured for browser presigned `PUT` uploads.
- **Frontend**: Deploy to Vercel with `VITE_API_URL` and `VITE_WS_URL` pointing to your API domain.

## Verification Commands

```bash
make lint       # ruff check
make typecheck  # mypy --strict
make test       # pytest with coverage
```

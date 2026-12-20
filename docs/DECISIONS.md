# CloseStream Backend Decisions & Contract Resolutions

This file records every discrepancy resolved between `/docs/API.md`, `/src/types/index.ts`, and `/src/lib/api.ts`, along with key architectural decisions.

## Contract Discrepancies Resolved

1. **`GET /servers/:id/analytics` response shape**
   - `docs/API.md` lists `{ totalMessages, totalMembers, onlineMembers, watchPartiesHosted, dailyMessages: [{ label, count }], hourlyActivity }`.
   - The frontend (`src/features/servers/settings/AnalyticsTab.tsx` via `src/lib/api.ts`) expects `ServerAnalyticsSnapshot`: `{ serverId, totalMessages, messagesPerDay: [{ day, count }], activityByHour, topChannels: [{ name, count }], memberCount, onlineMembers, estimatedVoiceMinutes, watchPartyCount, totalEvents }`.
   - **Decision**: Implemented `ServerAnalyticsSnapshot` so the live UI renders directly with zero frontend changes.

2. **`DELETE /channels/:id/todos/:todoId` status code**
   - `docs/API.md` specifies `204: ChannelTodo[]`, which contradicts HTTP semantics (204 cannot carry a response body) and `src/lib/api.ts` returns `undefined` on 204 while typing the call as `Promise<ChannelTodo[]>`.
   - **Decision**: Return `200 OK` with the updated `ChannelTodo[]` array.

3. **`POST /auth/refresh` and `POST /auth/logout` CSRF protection**
   - `src/lib/api.ts` sends `credentials: 'include'` without a custom CSRF header.
   - **Decision**: Server sets an optional `cs_csrf` cookie for double-submit clients AND strictly validates `Origin` / `Referer` against `CORS_ORIGINS` (failing closed in production when cookies are attached without an allowed origin). This protects cookie-authenticated flows without requiring frontend changes.

4. **`POST /auth/2fa/verify-login` pending challenge**
   - `docs/API.md` and `src/lib/api.ts` send `{ userId, code }`.
   - **Decision**: Accepted `{ userId, code }` plus optional `pendingToken`. A short-lived (5 min) Redis challenge marker keyed by `2fa:pending:{userId}` guarantees login password verification occurred immediately prior.

5. **`POST /channels/:id/threads` body `channelId`**
   - `src/lib/api.ts` sends `{ channelId, parentMessageId, title }` while `channelId` is also in the route path.
   - **Decision**: Path parameter `channel_id` is authoritative; body `channelId` is accepted as optional so both shapes work.

6. **`POST /webhooks/:channelId/trigger` & external secret trigger**
   - `src/lib/api.ts` invokes `POST /webhooks/:channelId/trigger` with `Authorization: Bearer`.
   - **Decision**: Implemented the contract route protected by `MANAGE_SERVER` permission AND added `POST /webhooks/{webhook_id}/{token}/trigger` using a hashed, constant-time-verified per-webhook secret token (rate-limited) for external automation callers.

7. **Additional Production Endpoints**
   - `POST /uploads/presign` & `POST /uploads/complete`: Direct S3/MinIO presigned PUT uploads with MIME validation, magic-byte sniffing, Pillow EXIF stripping for images, and per-user/per-server quotas.
   - `GET /voice/ice-config` & `POST /voice/{channel_id}/token`: STUN/TURN ICE server distribution and optional LiveKit SFU room JWT minting behind `LIVEKIT_ENABLED`.
   - `GET /health`, `GET /ready`, `GET /metrics`: Liveness, DB+Redis readiness, and Prometheus metrics.

8. **WebSocket Protocol Alignment (`/ws`)**
   - Matches `src/lib/realtime.ts`: authenticates strictly via first frame `{"type":"auth","token":"..."}` within 5 seconds (query-string tokens are immediately closed with `4401`), responds to `{"type":"ping","ts":...}` with `{"type":"pong","ts":...}`, and sends `{"type":"ready","payload":{...}}` on connect.
   - Supports in-place token refresh by sending a subsequent `{"type":"auth","token":"..."}` frame before expiry.

## Security & Scaling Decisions

- **Opaque Refresh Token Rotation**: Stored SHA-256 hashed in PostgreSQL (`refresh_tokens`). Reusing any already-consumed or revoked token revokes the entire session family immediately.
- **Role Hierarchy & Anti-Escalation**: Non-owner managers can never create, edit, delete, or assign roles at or above their highest role position, nor grant permission bits they do not personally hold.
- **Monotonic Watch Party State**: Stored in Redis with server-assigned `seq` and `updatedAtMs`. Late joiners receive server-computed `positionSec`, and disconnecting hosts automatically promote the next remaining viewer.
- **Cursor Pagination**: Messages use monotonic ULID primary keys so `ORDER BY id DESC LIMIT N+1` provides stable, index-backed cursor pagination across replicas.

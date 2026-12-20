# CloseStream Pre-Release Security Audit Report

**Date:** 2026-12-19  
**Scope:** `src/` (React + TypeScript), `backend/app/` (FastAPI + SQLAlchemy async + PostgreSQL 16 + Redis 7), WebSocket realtime (`/ws`), Docker Compose, CI (`.github/workflows/ci.yml`), `package.json`, `index.html`.  
**Methodology:** Manual adversarial code review, AST route/authorization sweep across all **116 endpoints** (115 HTTP REST + 1 WebSocket), direct patching of all Critical/High (and targeted Medium/Low) findings, and automated test suite authoring under `/tests/`.  
**Honesty Note:** Findings below are strictly grounded in inspected source lines. Items requiring live infrastructure or uninstalled scanners (`pytest`, Docker, Postgres, Redis, MinIO, LiveKit, `pip-audit`, `ruff`, `mypy`, Semgrep, Bandit, gitleaks, Trivy, `k6`, Playwright Chromium) are listed explicitly under **Unverified Items** with exact commands to run.

---

## Executive Summary

Before remediation, CloseStream had **2 Critical**, **13 High**, **16 Medium**, and **8 Low** findings confirmed by code review across authentication, multi-tenant authorization, WebSocket isolation, file handling, client-side cryptography/XSS hardening, container hardening, and Docker exposure. All **Critical** and **High** findings confirmed in source have been patched directly in the repository, along with targeted Medium/Low hardening fixes from both audit passes.

After patching, two architectural operational risks remain **partially mitigated / requiring deployment verification** (plus backlog hardening listed below):
1. `backend/app/deps.py` rate limiting fails open if Redis is unavailable (requires Redis HA + monitoring).
2. `backend/app/main.py` request-body size middleware only checks `Content-Length` (requires reverse-proxy body size limit for `Transfer-Encoding: chunked`).

---

## Severity-Sorted Risk Summary

| ID | Severity | Finding | OWASP (2021 / API 2023) | Status |
| --- | --- | --- | --- | --- |
| SEC-01 | **Critical** | Cross-tenant / DM moderation report IDOR leaking message content | A01 / API1:2023 | **Patched** |
| SEC-02 | **Critical** | 2FA bypass (`setup_2fa` overwrite, unauthenticated `disable_2fa`, Redis fail-open & unverified `pending_token`) | A07 / API2:2023 | **Patched** |
| SEC-03 | **High** | Global `GET /users` PII leak returning all accounts' email addresses | A01 / API3:2023 | **Patched** |
| SEC-04 | **High** | Role hierarchy bypass in `assign_member_roles` & channel override escalation in `update_overrides` | A01 / API5:2023 | **Patched** |
| SEC-05 | **High** | Privileged role self-assignment via `POST /servers/{id}/onboarding` | A01 / API5:2023 | **Patched** |
| SEC-06 | **High** | User block bypass (deleting/clobbering other user's block & opening blocked DMs/group DMs) | A01 / API1:2023 | **Patched** |
| SEC-07 | **High** | Scheduled messages sent after author kicked/banned/timed-out/deleted | A01 / API5:2023 | **Patched** |
| SEC-08 | **High** | Missing `FOR UPDATE` locks causing invite `max_uses`, poll single-vote, refresh, reset & recovery races | A04 / API6:2023 | **Patched** |
| SEC-09 | **High** | Protocol-relative open redirect (`//evil.example`, `/\evil`) in `sanitize_url` and frontend `isSafeUrl` | A01 / A03 | **Patched** |
| SEC-10 | **High** | Cross-channel `reply_to_id`/`thread_id`/`parent_message_id`/`message_id` spoofing & `ATTACH_FILES` bypass | A01 / API1:2023 | **Patched** |
| SEC-11 | **High** | `GET /servers/{id}/automod` & `GET /servers/{id}/webhooks` exposed to non-moderators/members | A01 / API5:2023 | **Patched** |
| SEC-12 | **High** | WebSocket security gaps (zombie leak, no frame size/rate limits, unisolated WebRTC `signal`, unsafe `watch.*`) | A04 / API4:2023 | **Patched** |
| SEC-13 | **High** | Predictable `Math.random()` 2FA recovery codes in frontend `src/lib/totp.ts` | A02 / API2:2023 | **Patched** |
| SEC-14 | **Medium** | Concurrent `401` refresh race in `src/lib/api.ts` triggering refresh-token reuse revocation | A07 / API2:2023 | **Patched** |
| SEC-15 | **Medium** | Unauthenticated `/metrics` in production & Prometheus 404 path-label cardinality DoS | A05 / API4:2023 | **Patched** |
| SEC-16 | **Medium** | `POST /files` ID overwrite / quota bypass via spoofed `server_id`; missing audio/video magic bytes & image pixel cap | A04 / API4:2023 | **Patched** |
| SEC-17 | **Medium** | `X-Forwarded-For` IP spoofing bypassing rate limits without trusted-proxy hop count | A05 / API4:2023 | **Patched** |
| SEC-18 | **Medium** | Docker Compose binds Postgres/Redis/MinIO ports to `0.0.0.0` & unpinned `minio/mc:latest` | A05 / API8:2023 | **Patched** |
| SEC-19 | **Medium** | Dangerous upload extensions (`.html`, `.htm`, `.svg`, `.js`, `.mjs`, `.php`, `.ps1`, `.dll`) allowed client-side | A03 / A04 | **Patched** |
| SEC-20 | **Medium** | Frontend `renderSafeMarkdownHtml` placeholder collision & custom emoji `<img>` auto-link corruption | A03 / A07 | **Patched** |
| SEC-21 | **Medium** | Hardcoded demo login button (`CinemaLounge!26`) shown unconditionally on `/login` | A07 / A05 | **Patched** |
| SEC-22 | **Medium** | `content-length` body-size middleware bypassed by `Transfer-Encoding: chunked` | A05 / API4:2023 | **Open (Proxy Req)** |
| SEC-23 | **Low** | `enforce_rate_limit` fails open when Redis is unreachable | A05 / API4:2023 | **Open (Ops Risk)** |
| SEC-24 | **Low** | `POST /users/me/badges` allows self-unlocking badges; `POST /servers/{id}/boost` has no cooldown | A04 / API6:2023 | **Open (Backlog)** |
| SEC-25 | **Low** | `isMockMode` silently activates in production builds if `VITE_API_URL` is omitted (now logs error) | A05 | **Mitigated** |
| SEC-26 | **Low** | `src/features/chat/chatHelpers.tsx` & `MessageRow.tsx` anchor clicks lacked URL scheme check | A03 | **Patched** |
| SEC-27 | **Low** | Dev/test packages (`vitest`, `@playwright/test`, `@types/*`) declared under `dependencies` in `package.json` | A06 | **Open (Backlog)** |
| SEC-28 | **Low** | Unbounded offline realtime queue in `src/lib/realtime.ts` & unclamped `parseDurationMs` | A04 | **Patched** |
| SEC-29 | **High** | Missing rate limits on password / 2FA re-auth endpoints (`disable_2fa`, `change_password`, `delete_account`) | A07 / API4:2023 | **Patched** |
| SEC-30 | **High** | Incomplete PII & MFA artifact scrub on soft account deletion (`DELETE /users/me`) | A01 / A09 | **Patched** |
| SEC-31 | **Medium** | First WebSocket auth frame bypassed `MAX_WS_FRAME_BYTES` and `isinstance(..., dict)` check | A04 / API4:2023 | **Patched** |
| SEC-32 | **Medium** | `watch.host` accepted arbitrary `hostUserId` without verifying room/server/DM membership | A01 / API1:2023 | **Patched** |
| SEC-33 | **Medium** | `voice.soundboard` / `voice.recording` forwarded unsanitized extra keys; `voice.recording` unthrottled | A04 / API4:2023 | **Patched** |
| SEC-34 | **Medium** | `trigger_webhook_by_secret` lacked per-webhook rate limit & `server` arg; LiveKit token lacked explicit TTL | A04 / API2:2023 | **Patched** |
| SEC-35 | **Medium** | `X-Request-Id` reflected client header into response and log context without charset/length validation | A03 / A09 | **Patched** |
| SEC-36 | **Medium** | `storage.py` uses public S3 URLs rather than signed expiring URLs; `text/vtt`/`application/pdf` lack `Content-Disposition: attachment` guidance | A01 / A05 | **Open (Backlog)** |
| SEC-37 | **Medium** | `storage.py` skipped EXIF stripping on images between 10 MB and 25 MB (raised to 25 MB) | A01 / A05 | **Patched** |
| SEC-38 | **Low** | `enable_2fa` allowed re-running when already enabled; `presign_upload` & `POST /friends/request` unthrottled; `add_recording` lacked `vault_file_id` ownership check | A04 / API4:2023 | **Patched** |
| SEC-39 | **Low** | `backend/Dockerfile` lacked `HEALTHCHECK` (added); base image not `@sha256` digest-pinned; `login_email`/`2fa` keyed lockout allows targeted DoS; `register` reveals email vs username conflict | A05 / A07 | **Partial** |

---

## Detailed Findings & Remediations

### SEC-01 — Cross-Tenant / DM Moderation Report IDOR (**Critical**)
- **OWASP:** A01:2021 Broken Access Control / API1:2023 BOLA
- **Location:** `backend/app/api/moderation.py:241`
- **Exploit Scenario:** Any authenticated member of Server A called `POST /reports` with `serverId=<A>`, `channelId=<B or DM>`, and `messageId=<victim_msg_id>`. The server stored up to 240 characters of the victim's private message in Server A's moderation queue.
- **Fix Applied:** Verify target channel exists and belongs to `body.server_id`, actor holds `VIEW_CHANNEL` in that channel, and `message.channel_id == channel.id`. Covered by `tests/backend/test_authz_matrix.py::test_cross_tenant_report_idor_blocked`.

### SEC-02 — 2FA Bypass & Weak Challenge Binding (**Critical**)
- **OWASP:** A07:2021 Identification & Authentication Failures / API2:2023 Broken Authentication
- **Location:** `backend/app/services/auth_service.py`, `backend/app/api/auth.py:138`, `backend/app/api/auth.py:195`, `backend/app/schemas/auth.py`, `src/features/auth/AuthPages.tsx`, `src/features/settings/tabs/SecurityTab.tsx`
- **Exploit Scenarios:**
  1. Calling `POST /auth/2fa/setup` overwrote and disabled an already-enabled 2FA secret.
  2. Calling `POST /auth/2fa/disable` required no password or TOTP/recovery code.
  3. `POST /auth/2fa/verify-login` failed open when Redis was unavailable and did not bind verification to a signed `pending_token`.
  4. Recovery-code redemption lacked row locking (`FOR UPDATE`), allowing parallel reuse.
- **Fixes Applied:**
  - `setup_2fa` refuses to overwrite active 2FA (`409`).
  - `disable_2fa` requires `DisableTwoFactorRequest(password, code)` with valid current password or valid TOTP / unused recovery code (with `FOR UPDATE`).
  - `login_user` issues signed `pending_token` (returned as `pendingToken` in `AuthResponse`); `verify_2fa_login` requires it, verifies JWT + constant-time `user_id` + constant-time Redis hash match, fails closed without Redis in production, and rate-limits by IP (`rl:2fa_ip:{ip}`, 20/300s).
  - Updated `src/types/index.ts`, `src/lib/api.ts`, `src/lib/mock/domains/auth.ts`, `AuthPages.tsx`, and `SecurityTab.tsx` to carry `pendingToken` and prompt for password or 2FA code on disable.
  - Covered by `tests/backend/test_security_tokens_and_inputs.py::test_2fa_requires_pending_token_and_disable_requires_reauth`.

### SEC-03 — Global User List PII Exposure (**High**)
- **OWASP:** A01:2021 / API3:2023 Broken Object Property Level Authorization
- **Location:** `backend/app/api/users.py:32`, `backend/app/services/serializers.py`
- **Exploit Scenario:** Any newly registered user called `GET /users` and harvested every account's email address across all private servers.
- **Fix Applied:** Scoped `GET /users` strictly to `self` + shared server members + DM participants + friendship counterparts; `serialize_users_bulk(..., viewer_user_id=uid)` redacts `email=""` for all non-self users.

### SEC-04 & SEC-05 — Role Hierarchy, Channel Override & Onboarding Privilege Escalation (**High**)
- **OWASP:** A01:2021 / API5:2023 Broken Function Level Authorization
- **Location:** `backend/app/api/roles.py:118`, `backend/app/api/channels.py:139`, `backend/app/api/servers.py:78`
- **Exploit Scenarios:**
  1. Moderators with `MANAGE_ROLES` edited equal/higher roles or stripped roles holding permissions they didn't possess.
  2. Moderators with `MANAGE_ROLES` granted `ADMINISTRATOR` via channel overrides.
  3. Any member called `POST /servers/{id}/onboarding` with privileged role IDs.
- **Fixes Applied:** Enforced `actor_pos > target_pos`, forbidden stripping higher/unheld-perm roles, enforced `can_grant_permissions(actor_perms, ov.allow)` in `update_overrides`, and blocked owner/privileged roles (`ADMINISTRATOR`, `MANAGE_SERVER`, `MANAGE_ROLES`, `MODERATE_MEMBERS`) in `accept_onboarding`.

### SEC-06 — Block Evasion & Ownership Hijack (**High**)
- **OWASP:** A01:2021 / API1:2023
- **Location:** `backend/app/api/friends_dms.py:130,150,207,243,286,343`
- **Fix Applied:** Prevented deleting or overwriting another user's block record, rejected DM/group-DM creation/additions with blocked or deleted users, and verified `mark_dm_read` `message_id` belongs to the conversation.

### SEC-07 — Scheduled Message Authorization Bypass (**High**)
- **OWASP:** A01:2021 / API5:2023
- **Location:** `backend/app/tasks/scheduler.py`
- **Fix Applied:** Re-verifies author exists/is not deleted, retains `SEND_MESSAGES` permission, and passes timeout/lock/automod guards before dispatching due messages.

### SEC-08 — Concurrency Races on Limited/Single-Use Resources (**High**)
- **OWASP:** A04:2021 Insecure Design / API6:2023 Unrestricted Access to Sensitive Business Flows
- **Locations:** `backend/app/services/server_service.py` (invites), `backend/app/api/messages.py:264` (poll vote), `backend/app/services/auth_service.py` (refresh rotation, password reset, recovery code redemption)
- **Fix Applied:** Added `SELECT ... FOR UPDATE` row locking and `IntegrityError` handling on concurrent reaction inserts.

### SEC-09 — Protocol-Relative Open Redirect & Unsafe URL Handling (**High**)
- **OWASP:** A01:2021 / A03:2021 Injection
- **Locations:** `backend/app/core/sanitize.py`, `src/lib/sanitize.ts`, `src/features/watchparty/useWatchPartySession.ts`, `src/features/chat/chatHelpers.tsx`, `src/features/chat/MessageRow.tsx`
- **Fix Applied:** Stripped ASCII control characters and rejected `//...` and `/\...` protocol-relative URLs; added `isSafeHttpUrl` (strictly `http:`/`https:`) for markdown links, custom emoji images, link previews, and watch-party queue URLs.

### SEC-10 — Cross-Channel Message/Thread Spoofing & `ATTACH_FILES` Bypass (**High**)
- **OWASP:** A01:2021 / API1:2023
- **Locations:** `backend/app/services/message_service.py`, `backend/app/api/messages.py:363,532`
- **Fix Applied:** Enforced `ATTACH_FILES` on any non-empty `body.attachments` list (removed empty `mime_type` bypass), verified `reply_to_id`/`thread_id`/`parent_message_id`/`message_id` belong to the target channel, and generated server-side `PollOption.id` values.

### SEC-11 — Admin Configuration Exposed to Regular Members (**High**)
- **OWASP:** A01:2021 / API5:2023
- **Locations:** `backend/app/api/moderation.py:65`, `backend/app/api/productivity.py:230`
- **Fix Applied:** Restricted `GET /servers/{id}/automod` to `MODERATE_MEMBERS | MANAGE_SERVER` and `GET /servers/{id}/webhooks` to `MANAGE_SERVER`.

### SEC-12 — WebSocket Hardening & Signaling Isolation (**High**)
- **OWASP:** A04:2021 / API4:2023
- **Locations:** `backend/app/realtime/handlers.py:456`, `backend/app/realtime/manager.py`
- **Fixes Applied:** Added `MAX_WS_FRAME_BYTES = 65_536`, safe `try...finally` connection cleanup, throttled DB session re-checks (Redis every frame, DB every 15s), per-event sliding-window rate limits, `CONNECT_VOICE` checks and key allow-lists for `voice.*`/`stage.state`, Redis room isolation for WebRTC `signal` relay, server-owned `watch.start` metadata + URL sanitization + queue cap (`50`), host-only `watch.subtitles`, and eviction on ban/kick via `evict_user_from_server`.

### SEC-13 — Non-CSPRNG 2FA Recovery Codes (**High**)
- **OWASP:** A02:2021 Cryptographic Failures / API2:2023
- **Location:** `src/lib/totp.ts:20-27`
- **Fix Applied:** Replaced `Math.random()` with `crypto.getRandomValues()` using an unambiguous 32-character alphabet (`A-HJ-NP-Z2-9`).

### SEC-14 through SEC-21 (Medium — All Patched)
- **SEC-14 (`src/lib/api.ts`):** Added single-flight `inFlightRefresh` mutex preventing parallel `401` responses from triggering refresh-token reuse revocation.
- **SEC-15 (`backend/app/api/productivity.py:69`, `backend/app/main.py`):** Protected `/metrics` with `METRICS_TOKEN` Bearer auth (denied unauthenticated in production) and collapsed unmatched 404 paths to `"__unmatched__"` in Prometheus labels.
- **SEC-16 (`backend/app/api/events_media.py`, `backend/app/services/storage.py`):** Derived `server_id` from channel access on `POST /files` & `POST /uploads/presign`, rejected duplicate file IDs, made `complete_upload` idempotent, set `Image.MAX_IMAGE_PIXELS = 25_000_000`, added `audio/wav` & `video/quicktime` magic bytes, and validated soundboard `audio_data_url`.
- **SEC-17 (`backend/app/config.py`, `backend/app/deps.py`):** Added `trusted_proxy_hops` (default `0`) so spoofed `X-Forwarded-For` headers cannot bypass rate limiting unless explicitly behind N trusted proxies.
- **SEC-18 (`backend/docker-compose.yml`):** Bound Postgres, Redis, and MinIO ports to `127.0.0.1` and pinned `minio/mc:RELEASE.2024-11-05T11-29-45Z`.
- **SEC-19 (`src/lib/mediaVault.ts:9-26`):** Blocked `.html`, `.htm`, `.svg`, `.js`, `.mjs`, `.php`, `.ps1`, `.dll` uploads client-side in addition to executables.
- **SEC-20 (`src/lib/sanitize.ts`):** Switched placeholder tokens to non-colliding `\u0000...` sentinels with function replacers, ran URL auto-linking **before** custom emoji `<img>` insertion (preventing corrupted `src` attributes), and escaped emoji URLs/names.
- **SEC-21 (`src/features/auth/AuthPages.tsx`):** Gated the `"Try the demo"` button (containing `CinemaLounge!26`) and pre-filled demo email strictly behind `isMockMode`.

### Open / Accepted Operational & Backlog Items
- **SEC-22 (`backend/app/main.py` — Medium):** `Content-Length` check does not cap `Transfer-Encoding: chunked` bodies. Enforce `client_max_body_size 10m;` (or equivalent) at Nginx/Caddy/ALB before launch.
- **SEC-23 (`backend/app/deps.py` — Low):** `enforce_rate_limit` fails open if Redis is down. Monitor Redis availability and alert on connection failures.
- **SEC-24 (`backend/app/api/users.py:131`, `backend/app/api/servers.py:115` — Low):** `POST /users/me/badges` accepts client-supplied badge unlocks and `POST /servers/{id}/boost` lacks a per-user cooldown. Move badge grants to server-side event triggers and add a cooldown table before public launch.
- **SEC-25 (`src/lib/api.ts:45-49` — Low):** Omitting `VITE_API_URL` in a prod build falls back to local mock mode (now logs `console.error`). Fail the production CI deploy step if `VITE_API_URL` or `VITE_WS_URL` is blank.
- **SEC-27 (`package.json` — Low):** `vitest`, `@playwright/test`, `@types/dompurify`, `@types/qrcode`, `@vitejs/plugin-react`, and `@tailwindcss/vite` sit in `dependencies`. Move to `devDependencies` for cleaner production dependency audits.

### Pass 2 Findings & Remediations (SEC-29 through SEC-39)
- **SEC-29 (`backend/app/api/auth.py:195`, `backend/app/api/users.py:163,178` — High, Patched):** Added per-user sliding-window rate limits to `POST /auth/2fa/disable` (10/300s), `POST /users/me/password` (10/300s), and `DELETE /users/me` (5/300s) so a stolen access token cannot brute-force a user's password or 6-digit TOTP code.
- **SEC-30 (`backend/app/api/users.py:178-215` — High, Patched):** `DELETE /users/me` now also clears `user.rich_presence`, scrubs `UserProfile` (`banner_url`, `bio`, `pronouns`), and deletes `TotpSecret`, `RecoveryCode`, and `PasswordResetToken` rows alongside session/refresh-token revocation.
- **SEC-31 (`backend/app/realtime/handlers.py:466-480` — Medium, Patched):** Enforced `len(raw_auth) <= MAX_WS_FRAME_BYTES` (closes with `1009`) and `isinstance(auth_msg, dict)` before calling `.get()` on the first WebSocket auth frame. *(Suspected remaining hardening: enforce max concurrent WebSocket connections per user/IP at the proxy or manager layer.)*
- **SEC-32 (`backend/app/realtime/handlers.py:402-445` — Medium, Patched):** `watch.host` now verifies `hostUserId` is the caller, an active voice-room participant in Redis, or a member/participant of the backing server channel/DM before transferring host state.
- **SEC-33 (`backend/app/realtime/handlers.py:260-285` — Medium, Patched):** Added allow-lists (`_ALLOWED_SOUNDBOARD_KEYS`, `_ALLOWED_RECORDING_KEYS`) and string sanitization for `voice.soundboard` and `voice.recording`, plus rate limiting on `voice.recording` (10/30s).
- **SEC-34 (`backend/app/api/productivity.py:327-408` — Medium, Patched):** Added per-webhook rate limiting (`rl:wh_id:{webhook_id}`, 30/60s), passed `server` into `create_message_record` on external webhook triggers, and set `.with_ttl(timedelta(hours=1))` on LiveKit SFU access tokens.
- **SEC-35 (`backend/app/main.py:100-105` — Medium, Patched):** Validated incoming `X-Request-Id` against `^[a-zA-Z0-9._-]{1,64}$`, falling back to a generated UUID otherwise.
- **SEC-36 (`backend/app/services/storage.py:146-152` — Medium, Open Backlog):** `public_url_for()` returns direct bucket URLs rather than short-lived signed `GET` URLs, and `text/plain`/`text/vtt`/`application/pdf` rely on reverse-proxy/bucket `Content-Disposition: attachment` headers. Switch private channels/DMs to signed expiring download URLs before launch for sensitive deployments.
- **SEC-37 (`backend/app/services/storage.py:200` — Medium, Patched):** Raised EXIF stripping ceiling from 10 MB to 25 MB to match the `MAX_IMAGE_PIXELS` guard.
- **SEC-38 (`backend/app/services/auth_service.py:322`, `backend/app/api/friends_dms.py:70`, `backend/app/api/events_media.py:311,381` — Low, Patched):** `enable_2fa` now rejects calls when already enabled; `POST /friends/request` (20/300s), `POST /uploads/presign` (30/300s), and `POST /recordings` (30/300s) are rate-limited; `add_recording` verifies `vault_file_id` exists and is owned or viewable by the caller.
- **SEC-39 (`backend/Dockerfile`, `backend/app/api/auth.py:122,149`, `backend/app/services/auth_service.py:142` — Low, Partial):** Added a stdlib `HEALTHCHECK` to `backend/Dockerfile`. Still open as low-priority backlog: pin `python:3.12-slim` by `@sha256` digest, consider CAPTCHA/backoff instead of pure email-keyed 5-minute lockout (`rl:login_email`), unify `register` 409 email/username message if anti-enumeration is required, and add per-server/user creation caps on webhooks/servers/channels/roles.

---

## Complete Backend Endpoint Authorization Matrix (116 Routes)

| Endpoint | Location | Auth | Permission / Guard | Verdict |
| --- | --- | --- | --- | --- |
| `POST /auth/register` | `backend/app/api/auth.py:85` | Public | `enforce_rate_limit` | Pass (post-patch) |
| `POST /auth/login` | `backend/app/api/auth.py:111` | Public | `enforce_rate_limit` | Pass (post-patch) |
| `POST /auth/2fa/verify-login` | `backend/app/api/auth.py:138` | Public | `enforce_rate_limit` + signed `pending_token` + Redis hash | Pass (post-patch) |
| `GET /auth/2fa/status` | `backend/app/api/auth.py:165` | JWT | Self/Scoped | Pass (post-patch) |
| `POST /auth/2fa/setup` | `backend/app/api/auth.py:179` | JWT | Self + rejects if already enabled | Pass (post-patch) |
| `POST /auth/2fa/enable` | `backend/app/api/auth.py:186` | JWT | Self + valid TOTP/recovery | Pass (post-patch) |
| `POST /auth/2fa/disable` | `backend/app/api/auth.py:195` | JWT | Self + RL (10/300s) + password OR valid TOTP/recovery | Pass (post-patch) |
| `GET /sessions` | `backend/app/api/auth.py:238` | JWT | Self/Scoped | Pass (post-patch) |
| `DELETE /sessions/{session_id}` | `backend/app/api/auth.py:243` | JWT | Self/Scoped | Pass (post-patch) |
| `POST /sessions/revoke-others` | `backend/app/api/auth.py:250` | JWT | Self/Scoped | Pass (post-patch) |
| `POST /auth/refresh` | `backend/app/api/auth.py:257` | Cookie | Rotating hash + `FOR UPDATE` + reuse revoke | Pass (post-patch) |
| `POST /auth/logout` | `backend/app/api/auth.py:274` | Cookie | Session revocation + secure cookie clear | Pass (post-patch) |
| `POST /auth/forgot-password` | `backend/app/api/auth.py:307` | Public | `enforce_rate_limit` + uniform response | Pass (post-patch) |
| `POST /auth/reset-password` | `backend/app/api/auth.py:327` | Public | `enforce_rate_limit` + `FOR UPDATE` single-use | Pass (post-patch) |
| `POST /servers/{server_id}/channels` | `backend/app/api/channels.py:32` | JWT | `MANAGE_CHANNELS` | Pass (post-patch) |
| `PATCH /channels/{channel_id}` | `backend/app/api/channels.py:62` | JWT | `MANAGE_CHANNELS` | Pass (post-patch) |
| `PUT /servers/{server_id}/channels/reorder` | `backend/app/api/channels.py:94` | JWT | `MANAGE_CHANNELS` | Pass (post-patch) |
| `DELETE /channels/{channel_id}` | `backend/app/api/channels.py:122` | JWT | `MANAGE_CHANNELS` | Pass (post-patch) |
| `PUT /channels/{channel_id}/overrides` | `backend/app/api/channels.py:139` | JWT | `MANAGE_ROLES`, `can_grant_permissions`, `owner_id` | Pass (post-patch) |
| `GET /servers/{server_id}/soundboard` | `backend/app/api/events_media.py:56` | JWT | `require_server_member` | Pass (post-patch) |
| `POST /servers/{server_id}/soundboard` | `backend/app/api/events_media.py:65` | JWT | `MANAGE_EMOJIS` + audio URL validation | Pass (post-patch) |
| `DELETE /servers/{server_id}/soundboard/{clip_id}` | `backend/app/api/events_media.py:103` | JWT | `MANAGE_EMOJIS` | Pass (post-patch) |
| `GET /events` | `backend/app/api/events_media.py:118` | JWT | `require_server_member` | Pass (post-patch) |
| `POST /events` | `backend/app/api/events_media.py:155` | JWT | `MANAGE_EVENTS` | Pass (post-patch) |
| `POST /events/{event_id}/rsvp` | `backend/app/api/events_media.py:182` | JWT | `require_server_member` | Pass (post-patch) |
| `DELETE /events/{event_id}` | `backend/app/api/events_media.py:200` | JWT | `MANAGE_EVENTS`, `require_server_member` | Pass (post-patch) |
| `GET /files` | `backend/app/api/events_media.py:218` | JWT | `VIEW_CHANNEL`, `require_server_member` | Pass (post-patch) |
| `POST /files` | `backend/app/api/events_media.py:241` | JWT | `ATTACH_FILES` + derived `server_id` + dup reject | Pass (post-patch) |
| `DELETE /files/{file_id}` | `backend/app/api/events_media.py:275` | JWT | Uploader or `MANAGE_MESSAGES` | Pass (post-patch) |
| `POST /uploads/presign` | `backend/app/api/events_media.py:303` | JWT | `ATTACH_FILES` + RL (30/300s) + derived `server_id` | Pass (post-patch) |
| `POST /uploads/complete` | `backend/app/api/events_media.py:348` | JWT | Uploader + idempotent + magic-byte verify | Pass (post-patch) |
| `GET /recordings` | `backend/app/api/events_media.py:369` | JWT | Self/Scoped | Pass (post-patch) |
| `POST /recordings` | `backend/app/api/events_media.py:381` | JWT | Self + RL (30/300s) + `vault_file_id` access check | Pass (post-patch) |
| `DELETE /recordings/{recording_id}` | `backend/app/api/events_media.py:399` | JWT | Self/Scoped | Pass (post-patch) |
| `GET /friends` | `backend/app/api/friends_dms.py:33` | JWT | Self/Scoped | Pass (post-patch) |
| `POST /friends/request` | `backend/app/api/friends_dms.py:67` | JWT | Self + RL (20/300s) | Pass (post-patch) |
| `POST /friends/accept/{request_id}` | `backend/app/api/friends_dms.py:116` | JWT | Recipient scoped | Pass (post-patch) |
| `DELETE /friends/{identifier}` | `backend/app/api/friends_dms.py:130` | JWT | Self + cannot delete other user's block | Pass (post-patch) |
| `POST /friends/block/{target_user_id}` | `backend/app/api/friends_dms.py:150` | JWT | Self + cannot clobber other user's block | Pass (post-patch) |
| `GET /dms` | `backend/app/api/friends_dms.py:188` | JWT | Participant scoped | Pass (post-patch) |
| `POST /dms` | `backend/app/api/friends_dms.py:207` | JWT | Self + block check (both ways) | Pass (post-patch) |
| `POST /dms/group` | `backend/app/api/friends_dms.py:243` | JWT | `owner_id` + exists/active/not-blocked check | Pass (post-patch) |
| `PATCH /dms/{conversation_id}` | `backend/app/api/friends_dms.py:286` | JWT | `owner_id`/participant + block check | Pass (post-patch) |
| `POST /dms/{conversation_id}/read` | `backend/app/api/friends_dms.py:343` | JWT | Participant + `message_id` belongs to DM | Pass (post-patch) |
| `GET /channels/{channel_id}/messages` | `backend/app/api/messages.py:64` | JWT | `VIEW_CHANNEL` | Pass (post-patch) |
| `POST /channels/{channel_id}/messages` | `backend/app/api/messages.py:93` | JWT | `SEND_MESSAGES` + `ATTACH_FILES` + channel match | Pass (post-patch) |
| `PATCH /messages/{message_id}` | `backend/app/api/messages.py:137` | JWT | Author or `MANAGE_MESSAGES` + `VIEW_CHANNEL` | Pass (post-patch) |
| `DELETE /messages/{message_id}` | `backend/app/api/messages.py:177` | JWT | Author or `MANAGE_MESSAGES` + `VIEW_CHANNEL` | Pass (post-patch) |
| `PUT /messages/{message_id}/reactions/{emoji}` | `backend/app/api/messages.py:200` | JWT | `ADD_REACTIONS` + `IntegrityError` safe | Pass (post-patch) |
| `DELETE /messages/{message_id}/reactions/{emoji}` | `backend/app/api/messages.py:235` | JWT | `VIEW_CHANNEL` | Pass (post-patch) |
| `POST /messages/{message_id}/poll/vote` | `backend/app/api/messages.py:264` | JWT | `VIEW_CHANNEL` + `FOR UPDATE` | Pass (post-patch) |
| `POST /messages/{message_id}/poll/close` | `backend/app/api/messages.py:318` | JWT | Author or `MANAGE_MESSAGES` + `VIEW_CHANNEL` | Pass (post-patch) |
| `GET /channels/{channel_id}/threads` | `backend/app/api/messages.py:346` | JWT | `VIEW_CHANNEL` | Pass (post-patch) |
| `POST /channels/{channel_id}/threads` | `backend/app/api/messages.py:363` | JWT | `SEND_MESSAGES` + parent in channel | Pass (post-patch) |
| `GET /threads/{thread_id}/messages` | `backend/app/api/messages.py:401` | JWT | `VIEW_CHANNEL` | Pass (post-patch) |
| `PATCH /threads/{thread_id}` | `backend/app/api/messages.py:419` | JWT | Creator or `MANAGE_MESSAGES` + `VIEW_CHANNEL` | Pass (post-patch) |
| `GET /bookmarks` | `backend/app/api/messages.py:440` | JWT | Self/Scoped | Pass (post-patch) |
| `POST /bookmarks/{message_id}` | `backend/app/api/messages.py:453` | JWT | `VIEW_CHANNEL` | Pass (post-patch) |
| `GET /scheduled-messages` | `backend/app/api/messages.py:477` | JWT | Self/Scoped | Pass (post-patch) |
| `POST /scheduled-messages` | `backend/app/api/messages.py:490` | JWT | `SEND_MESSAGES` (re-checked at dispatch) | Pass (post-patch) |
| `DELETE /scheduled-messages/{scheduled_id}` | `backend/app/api/messages.py:510` | JWT | Self/Scoped | Pass (post-patch) |
| `GET /reminders` | `backend/app/api/messages.py:520` | JWT | Self/Scoped | Pass (post-patch) |
| `POST /reminders` | `backend/app/api/messages.py:532` | JWT | `VIEW_CHANNEL` + message in channel | Pass (post-patch) |
| `GET /servers/{server_id}/audit` | `backend/app/api/moderation.py:47` | JWT | `VIEW_AUDIT_LOG` | Pass (post-patch) |
| `GET /servers/{server_id}/automod` | `backend/app/api/moderation.py:65` | JWT | `MODERATE_MEMBERS` or `MANAGE_SERVER` | Pass (post-patch) |
| `PUT /servers/{server_id}/automod` | `backend/app/api/moderation.py:95` | JWT | `MANAGE_SERVER` | Pass (post-patch) |
| `POST /servers/{server_id}/members/{user_id}/timeout` | `backend/app/api/moderation.py:124` | JWT | `MODERATE_MEMBERS`, `owner_id` hierarchy | Pass (post-patch) |
| `POST /servers/{server_id}/bans/{user_id}` | `backend/app/api/moderation.py:160` | JWT | `MODERATE_MEMBERS`, `owner_id` + WS evict | Pass (post-patch) |
| `DELETE /servers/{server_id}/bans/{user_id}` | `backend/app/api/moderation.py:219` | JWT | `MODERATE_MEMBERS` | Pass (post-patch) |
| `POST /reports` | `backend/app/api/moderation.py:241` | JWT | `require_server_member`, `VIEW_CHANNEL`, msg/ch match | Pass (post-patch) |
| `GET /servers/{server_id}/reports` | `backend/app/api/moderation.py:274` | JWT | `MODERATE_MEMBERS` | Pass (post-patch) |
| `PATCH /reports/{report_id}` | `backend/app/api/moderation.py:291` | JWT | `MODERATE_MEMBERS` | Pass (post-patch) |
| `GET /servers/{server_id}/analytics` | `backend/app/api/moderation.py:313` | JWT | `require_server_member` | Pass (post-patch) |
| `GET /health` | `backend/app/api/productivity.py:47` | Public | Liveness only | Pass (post-patch) |
| `GET /ready` | `backend/app/api/productivity.py:52` | Public | Readiness check | Pass (post-patch) |
| `GET /metrics` | `backend/app/api/productivity.py:69` | Bearer Token | `METRICS_TOKEN` required in prod | Pass (post-patch) |
| `GET /channels/{channel_id}/notes` | `backend/app/api/productivity.py:82` | JWT | `VIEW_CHANNEL` | Pass (post-patch) |
| `PUT /channels/{channel_id}/notes` | `backend/app/api/productivity.py:100` | JWT | `SEND_MESSAGES` | Pass (post-patch) |
| `GET /channels/{channel_id}/todos` | `backend/app/api/productivity.py:146` | JWT | `VIEW_CHANNEL` | Pass (post-patch) |
| `POST /channels/{channel_id}/todos` | `backend/app/api/productivity.py:156` | JWT | `SEND_MESSAGES` | Pass (post-patch) |
| `PATCH /channels/{channel_id}/todos/{todo_id}` | `backend/app/api/productivity.py:186` | JWT | `SEND_MESSAGES` | Pass (post-patch) |
| `DELETE /channels/{channel_id}/todos/{todo_id}` | `backend/app/api/productivity.py:207` | JWT | `SEND_MESSAGES` | Pass (post-patch) |
| `GET /servers/{server_id}/webhooks` | `backend/app/api/productivity.py:230` | JWT | `MANAGE_SERVER` | Pass (post-patch) |
| `POST /servers/{server_id}/webhooks` | `backend/app/api/productivity.py:243` | JWT | `MANAGE_SERVER` | Pass (post-patch) |
| `DELETE /webhooks/{webhook_id}` | `backend/app/api/productivity.py:281` | JWT | `MANAGE_SERVER` | Pass (post-patch) |
| `POST /webhooks/{channel_id}/trigger` | `backend/app/api/productivity.py:296` | JWT | `MANAGE_SERVER`, `enforce_rate_limit` | Pass (post-patch) |
| `POST /webhooks/{webhook_id}/{token}/trigger` | `backend/app/api/productivity.py:327` | Secret | Hash check + IP & per-webhook RL + `server` arg | Pass (post-patch) |
| `GET /voice/ice-config` | `backend/app/api/productivity.py:366` | JWT | Authenticated | Pass (post-patch) |
| `POST /voice/{channel_id}/token` | `backend/app/api/productivity.py:384` | JWT | `CONNECT_VOICE` + 1h TTL | Pass (post-patch) |
| `POST /servers/{server_id}/roles` | `backend/app/api/roles.py:31` | JWT | `MANAGE_ROLES`, `can_grant_permissions`, `owner_id` | Pass (post-patch) |
| `PATCH /roles/{role_id}` | `backend/app/api/roles.py:63` | JWT | `MANAGE_ROLES`, `can_grant_permissions`, `owner_id` | Pass (post-patch) |
| `DELETE /roles/{role_id}` | `backend/app/api/roles.py:95` | JWT | `MANAGE_ROLES`, `owner_id` | Pass (post-patch) |
| `PUT /servers/{server_id}/members/{user_id}/roles` | `backend/app/api/roles.py:118` | JWT | `MANAGE_ROLES`, `actor_pos > target_pos`, `can_grant_permissions` | Pass (post-patch) |
| `GET /servers` | `backend/app/api/servers.py:46` | JWT | Member scoped | Pass (post-patch) |
| `GET /servers/discover` | `backend/app/api/servers.py:59` | JWT | Public servers only | Pass (post-patch) |
| `POST /servers/{server_id}/join-public` | `backend/app/api/servers.py:65` | JWT | Public server + ban check | Pass (post-patch) |
| `POST /servers/{server_id}/onboarding` | `backend/app/api/servers.py:78` | JWT | Member + blocks privileged roles | Pass (post-patch) |
| `POST /servers/{server_id}/boost` | `backend/app/api/servers.py:115` | JWT | `require_server_member` *(no cooldown — SEC-24)* | Partial |
| `POST /servers` | `backend/app/api/servers.py:135` | JWT | Authenticated (`owner_id = uid`) | Pass (post-patch) |
| `PATCH /servers/{server_id}` | `backend/app/api/servers.py:149` | JWT | `MANAGE_SERVER` | Pass (post-patch) |
| `DELETE /servers/{server_id}` | `backend/app/api/servers.py:188` | JWT | `owner_id` | Pass (post-patch) |
| `POST /servers/{server_id}/invites` | `backend/app/api/servers.py:199` | JWT | `MANAGE_SERVER` | Pass (post-patch) |
| `DELETE /servers/{server_id}/invites/{code}` | `backend/app/api/servers.py:215` | JWT | `MANAGE_SERVER` | Pass (post-patch) |
| `POST /servers/join/{code}` | `backend/app/api/servers.py:232` | JWT | Invite valid + `FOR UPDATE` + ban check | Pass (post-patch) |
| `DELETE /servers/{server_id}/members/{user_id}` | `backend/app/api/servers.py:240` | JWT | Self or `MODERATE_MEMBERS`/`MANAGE_SERVER` + WS evict | Pass (post-patch) |
| `PUT /servers/{server_id}/members/me/nickname` | `backend/app/api/servers.py:289` | JWT | `require_server_member` | Pass (post-patch) |
| `POST /servers/{server_id}/emojis` | `backend/app/api/servers.py:300` | JWT | `MANAGE_EMOJIS` | Pass (post-patch) |
| `DELETE /servers/{server_id}/emojis/{emoji_id}` | `backend/app/api/servers.py:323` | JWT | `MANAGE_EMOJIS` | Pass (post-patch) |
| `GET /users` | `backend/app/api/users.py:32` | JWT | Scoped graph + email redacted | Pass (post-patch) |
| `GET /users/me` | `backend/app/api/users.py:79` | JWT | Self | Pass (post-patch) |
| `PUT /users/me` | `backend/app/api/users.py:84` | JWT | Self | Pass (post-patch) |
| `POST /users/me/badges` | `backend/app/api/users.py:131` | JWT | Self *(self-unlock integrity — SEC-24)* | Partial |
| `POST /servers/{server_id}/xp` | `backend/app/api/users.py:149` | JWT | `require_server_member` + cooldown | Pass (post-patch) |
| `POST /users/me/password` | `backend/app/api/users.py:163` | JWT | Self + RL (10/300s) + current pw + revokes others | Pass (post-patch) |
| `DELETE /users/me` | `backend/app/api/users.py:178` | JWT | Self + RL (5/300s) + pw verify + PII/MFA scrub | Pass (post-patch) |
| `WEBSOCKET /ws` | `backend/app/realtime/handlers.py:456` | WS Frame JWT | First-frame auth & 64KB cap, room isolation, RL | Pass (post-patch) |

---

## Notable Security Strengths & Verified Negative Checks
- HS256-only JWT verification (restricted via `Literal["HS256"]`), `typ` claim validation (`access` vs `pending_2fa`), short-lived access tokens kept in memory (not `localStorage`/`sessionStorage`), and rotating refresh cookies (`httpOnly`, `SameSite`, `Secure`).
- CSRF origin check (`verify_cookie_csrf`) verified on both cookie-authenticated endpoints (`POST /auth/refresh`, `POST /auth/logout`).
- WebSocket authentication uses the first JSON frame (size-capped & type-checked) instead of URL query strings.
- Password hashing uses Argon2id (`time_cost=2, memory_cost=65536, parallelism=2`) with dummy-hash timing equalization; TOTP secrets are Fernet-encrypted server-side; `backend/app/core/logging.py` redacts passwords/tokens/secrets/codes/cookies/authorization headers.
- Parameterized SQLAlchemy 2.0 async queries across all endpoints (no raw string-interpolated SQL found).
- **No SSRF via link previews:** `backend/app/services/message_service.py:137-147` synthesizes link previews locally from regex domain extraction with zero outbound HTTP fetches.
- **No authenticated API caching in service worker:** `vite.config.ts` Workbox `runtimeCaching` caches Google Fonts only.
- **Supply chain & container basics:** `backend/pyproject.toml` exact-pins (`==`) all Python dependencies; `backend/Dockerfile` uses a multi-stage build, runs as non-root `closestream` (`UID 10001`, `nologin`), and includes a `HEALTHCHECK`.
- **Frontend storage & DOM sinks grep:** No JWT/session tokens in `localStorage`/`sessionStorage` (only UI prefs, quick-switcher recents, and mock-mode DB); only `postMessage` is `BroadcastChannel.postMessage` in mock mode.
- Strict `DOMPurify` allow-lists on all rendered HTML in chat messages and fenced code blocks; `.srt`/`.vtt` subtitles render via native `<track>` WebVTT blobs (`src/lib/mediaVault.ts:134-146`), not `innerHTML`.
- Security response headers (`Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, validated `X-Request-Id`, plus `send_default_pii=False` on Sentry).

---

## Prioritized Fix Plan

| Tier | Items | Effort |
| --- | --- | --- |
| **Fix before launch** | Configure reverse-proxy chunked body limit (SEC-22); require `VITE_API_URL`/`VITE_WS_URL` in prod CI builds (SEC-25); set `METRICS_TOKEN` & `TRUSTED_PROXY_HOPS` accurately; execute full **Unverified** checks below against staging. | ~2–4 hrs |
| **Fix this week** | Move badge unlocks server-side & add server boost cooldown (SEC-24); decide fail-closed vs degraded alerting when Redis is unreachable (SEC-23); move dev/test packages to `devDependencies` (SEC-27). | ~1 day |
| **Nice to have** | Add CSP `<meta>` or reverse-proxy CSP header for the SPA `index.html` matching Google Fonts; add server-side HTML/SVG sniffing rejection for uploads even inside `document` kind. | ~0.5 day |

---

## Unverified Items (Run in Live / Staging Environment)

The following cannot be verified in this container because Docker, PostgreSQL, Redis, MinIO, LiveKit, Playwright Chromium, `k6`, and external security scanners are not installed:

```bash
# 1. Backend tests, migrations, typing & lint
cd backend && alembic upgrade head && pytest tests ../tests/backend -v && ruff check app tests ../tests/backend && mypy app

# 2. Dependency & secret & SAST & container scans
npm audit --audit-level=high
pip-audit -r backend/requirements.txt
bandit -r backend/app -ll
semgrep --config p/owasp-top-ten --config p/python --config p/typescript --config p/react --error .
gitleaks detect --source . --redact
trivy fs --severity HIGH,CRITICAL --exit-code 1 .

# 3. Live stack, Docker Compose network binding & two-context E2E
docker compose -f backend/docker-compose.yml up -d
npx playwright install --with-deps chromium
E2E_BASE_URL=http://127.0.0.1:3000 npx playwright test tests/e2e/closestream.spec.ts

# 4. Load & abuse burst thresholds
BASE_URL=http://localhost:8000 WS_URL=ws://localhost:8000 k6 run tests/load/closestream_k6.js
```

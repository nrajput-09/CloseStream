# CloseStream Pre-Release QA Report

**Date:** 2026-12-19  
**Scope:** Full functional review across frontend (`src/`), backend (`backend/app/`), realtime WebSocket (`/ws`), API contract (`docs/API.md`), and automated test suites (`/tests/`).  
**Status Key:**
- **Pass (unit/automated):** Verified by automated test execution in this session.
- **Pass by code review:** Verified statically in source; requires live runtime test to close fully.
- **Fail (fixed):** Confirmed functional bug found and patched in this session.
- **Unverified:** Requires live Postgres/Redis/MinIO/LiveKit/browser environment (see bottom section).

---

## Functional QA Test Matrix (All 20 Feature Areas)

| # | Feature Area | Test Case Highlights | Status | Notes / Evidence |
| --- | --- | --- | --- | --- |
| 1 | Authentication & 2FA | Register, login, 2FA challenge/verify, recovery codes, password change, logout, forgot/reset password | **Pass (unit)** / **Fail (fixed)** | Fixed missing `pendingToken` flow, disable-2FA re-auth prompt, `ForgotPasswordPage` error handling, concurrent `401` refresh race, and demo button leak. |
| 2 | Servers | Create, edit, delete, discover, public join, invites (`max_uses`, expiry), boost, emojis, onboarding | **Pass by code review** / **Fail (fixed)** | Fixed parallel invite race (`FOR UPDATE`) and onboarding role escalation. Boost cooldown logged as QA-09. |
| 3 | Channels | Create, edit, reorder, delete, permission overrides, slow mode, locked state | **Pass by code review** / **Fail (fixed)** | Fixed override privilege escalation in `channels.py:139`. |
| 4 | Roles & Permissions | 17-bit permission mask, role CRUD, hierarchy, channel allow/deny overrides | **Pass (unit)** / **Fail (fixed)** | Bitmask verified in `core.test.ts` & `security_and_parsers.test.ts`. Fixed `assign_member_roles` hierarchy bug. |
| 5 | Chat & Messaging | Send, edit, delete, replies, mentions, markdown, code blocks, custom emojis, attachments, links | **Fail (fixed)** | Fixed custom emoji `<img>` broken by URL auto-link regex, placeholder collisions, `linkPreview.url` guard, and `ATTACH_FILES` bypass. |
| 6 | Threads | Start thread, reply, list, archive/reopen, failure draft preservation | **Fail (fixed)** | Fixed `ThreadPanel.tsx` losing `replyText` on failed send and missing `maxLength` bounds; backend verifies parent message belongs to channel. |
| 7 | Polls | Create single/multi-choice poll, vote, switch vote, close poll | **Pass by code review** / **Fail (fixed)** | Fixed single-choice parallel vote race (`FOR UPDATE`) and enforced server-generated `PollOption.id`. |
| 8 | Reactions | Quick emoji picker, add/remove reaction, concurrent add idempotency | **Pass by code review** / **Fail (fixed)** | Wrapped backend `add_reaction` commit in `IntegrityError` rollback. |
| 9 | Friends & Blocking | Send/accept/delete request, block/unblock, mutual block enforcement | **Pass by code review** / **Fail (fixed)** | Prevented removing/clobbering other user's block record. |
| 10 | DMs & Group DMs | 1:1 DM, group DM create/add/remove/leave, read receipts, block enforcement | **Pass by code review** / **Fail (fixed)** | Blocked DMs when either party blocked the other; validated `mark_dm_read` `message_id` belongs to DM. |
| 11 | Voice & Stage Rooms | Join/leave, mute/deafen/camera/screen flags, LiveKit token, WebRTC signaling, soundboard | **Unverified (live RTC)** / **Fail (fixed)** | Fixed WebSocket `CONNECT_VOICE` check, room-isolated `signal` relay, key allow-list, and soundboard URL validation. |
| 12 | Watch Party | Queue/voting, drag reorder, play/pause/seek drift sync, subtitles, live reaction bursts, pinned timestamps | **Pass (unit)** / **Fail (fixed)** | Sync math & voting verified in `core.test.ts`. Fixed `MessageRow.tsx` fractional timestamp display (`1:5.4` → `1:05`), `addQueueUrl` validation, and `handleRemoveQueueItem` ownership guard. |
| 13 | Events & RSVP | Create movie night event, RSVP status updates, delete event | **Pass by code review** | Authz verified (`MANAGE_EVENTS` for create/delete, `require_server_member` for list/RSVP). |
| 14 | Settings | Profile, appearance, privacy, security (2FA/sessions/password/delete), notifications | **Fail (fixed)** | Added disable-2FA re-auth form and `try/catch` toast feedback on `SecurityTab.tsx` session actions. |
| 15 | Notifications & Quiet Hours | Sound cues, desktop notifications, quiet-hours check, realtime listener stability | **Fail (fixed)** | Fixed `useAppRealtime.ts` tearing down all 33 listeners on every user presence update. |
| 16 | Command Palette & Slash Commands | `/poll`, `/roll`, `/shrug`, `/me`, `/remind`, `/watch`, `/nick`, `/movie`, duration parsing | **Pass (unit)** / **Fail (fixed)** | Clamped `parseDurationMs` to `1s..365d` (prevents `99999d` overflow). |
| 17 | Moderation & Audit | Timeout, ban/unban, kick, automod config, reports, audit log | **Fail (fixed)** | Fixed cross-tenant report IDOR, automod read exposure, and WS eviction on ban/kick. |
| 18 | Analytics | Server analytics snapshot | **Pass by code review** | Verified `require_server_member` check; live query performance unverified. |
| 19 | PWA & Offline Behavior | Service worker manifest, offline queue bounds, missing `VITE_WS_URL` handling | **Fail (fixed)** / **Unverified (install)** | Capped offline realtime queue at 100 frames and guarded empty `VITE_WS_URL`. Installability requires HTTPS preview. |
| 20 | i18n & Mobile Viewport | Language switch (`en`/`hi`), mobile layout without horizontal overflow | **Unverified (browser)** | Smoke assertion included in `tests/e2e/closestream.spec.ts`. |

---

## Severity-Sorted Bug List

| ID | Severity | Bug Title | File & Line | Status |
| --- | --- | --- | --- | --- |
| QA-01 | **Critical** | Cross-tenant moderation report accepts arbitrary channel/message IDs | `backend/app/api/moderation.py:241` | **Fixed** |
| QA-02 | **Critical** | Disabling 2FA required no password or TOTP code; `setup_2fa` overwrote enabled secret | `backend/app/api/auth.py:195`, `SecurityTab.tsx:112` | **Fixed** |
| QA-03 | **High** | Concurrent `401` responses fire duplicate `/auth/refresh` calls, revoking valid session via reuse detection | `src/lib/api.ts:173` | **Fixed** |
| QA-04 | **High** | Custom emoji `<img>` tags get corrupted by URL auto-link regex running afterward | `src/lib/sanitize.ts:154-175` | **Fixed** |
| QA-05 | **High** | `useAppRealtime` re-subscribes all 33 realtime listeners on every presence update | `src/features/app/useAppRealtime.ts:16,366` | **Fixed** |
| QA-06 | **Medium** | `ThreadPanel` clears reply draft permanently if `api.sendMessage` rejects | `src/features/chat/ThreadPanel.tsx:76-88` | **Fixed** |
| QA-07 | **Medium** | Pinned watch-party timestamp badge formats fractional seconds (e.g., `1:5.432` instead of `1:05`) | `src/features/chat/MessageRow.tsx:196-200` | **Fixed** |
| QA-08 | **Medium** | `ForgotPasswordPage` has no `try/catch`, leaving submit failures unhandled | `src/features/auth/AuthPages.tsx:524-528` | **Fixed** |
| QA-09 | **Medium** | `handleRemoveQueueItem` lets any member delete another user's queued watch-party item | `src/features/watchparty/useWatchPartySession.ts:230` | **Fixed** |
| QA-10 | **Low** | `POST /servers/{id}/boost` has no per-user cooldown / rate limit | `backend/app/api/servers.py:115` | **Open (Backlog)** |
| QA-11 | **Low** | `SecurityTab` session revocation buttons silently swallow API errors (unhandled promise rejection) | `src/features/settings/tabs/SecurityTab.tsx:190-228` | **Fixed** |
| QA-12 | **Low** | `ThreadPanel` inputs lack `maxLength` guards (title/reply) | `src/features/chat/ThreadPanel.tsx:153-166,256` | **Fixed** |
| QA-13 | **Low** | `parseDurationMs('99999d')` returns unbounded future timestamp | `src/lib/slashCommands.ts:117` | **Fixed** |
| QA-14 | **Low** | `realtime.ts` offline queue grows unbounded during prolonged disconnects | `src/lib/realtime.ts:74,152` | **Fixed** |
| QA-15 | **Medium** | Security test specs assumed `auth.ok`/`error` WS frames & recovery code on `/auth/2fa/enable` instead of actual `ready`/`4401`/TOTP contract | `tests/backend/test_websocket_security.py`, `test_security_tokens_and_inputs.py` | **Fixed** |

### Steps to Reproduce (Key Fixed Bugs)
- **QA-03 (Concurrent 401 refresh race):** Let access token expire, open a channel triggering `GET /messages`, `GET /threads`, and `GET /users` simultaneously → previously sent 3 parallel `POST /auth/refresh` calls, causing reuse detection to log the user out. Fixed with `inFlightRefresh` single-flight promise.
- **QA-04 (Custom emoji corruption):** Add a custom emoji with an `https://` URL, then send `:name:` in chat → previously produced `<img src="<a href=...>">` broken markup. Fixed by running URL auto-linking before `<img>` generation and escaping attributes.
- **QA-06 (Lost thread draft):** Disconnect network, submit a reply in `ThreadPanel`, observe toast error → previously wiped input text. Fixed by restoring `setReplyText(content)` in `catch`.
- **QA-07 (Fractional timestamp):** Pin a watch-party comment while `localDisplaySec = 65.4` → previously rendered `1:5.4` in `MessageRow`. Fixed with `Math.floor(Math.max(0, sec))`.

---

## Live-Environment Verification Checklist (Unverified Locally)
1. **Database & Alembic migrations:** Run `alembic upgrade head` against PostgreSQL 16 and verify downgrade/upgrade cycle.
2. **Backend integration & concurrency tests:** Run `pytest tests ../tests/backend -v` with live Postgres 16 + Redis 7.
3. **Two-context E2E suite:** Run `npx playwright test tests/e2e/closestream.spec.ts` against a built app + live backend (note: real Chromium WebRTC audio/video/screen-share and LiveKit ICE/TURN negotiation require manual staging validation).
4. **Object storage uploads:** Verify MinIO/S3 presigned PUT + `POST /uploads/complete` magic-byte checks for PNG, WebP, MP4, MOV, WAV, and spoofed HTML/EXE payloads.
5. **Load & burst thresholds:** Run `k6 run tests/load/closestream_k6.js` and confirm p95 < 500ms, HTTP error rate < 2%, WS error rate < 2%.
6. **PWA & mobile hardware:** Test install prompt, offline fallback, and iOS/Android virtual keyboard + safe-area insets on physical devices.

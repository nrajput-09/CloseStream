# CloseStream — Private Cinema Lounge

CloseStream is a private hangout platform for close friends featuring servers, text channels, voice/video and stage screening rooms, direct messages & group DMs, friends management, role-bitmask permissions, and server-authoritative synced watch parties.

## Modes: Mock Backend vs. Real Backend

CloseStream ships with a single typed REST client (`/src/lib/api.ts`), realtime client (`/src/lib/realtime.ts`), and WebRTC adapter (`/src/lib/rtc`).

- **Mock Mode (Default when `VITE_API_URL` is empty)**:
  - Runs an in-browser REST backend (`/src/lib/mock/backend.ts`) persisted in `localStorage` and seeded with Aarav, Mia, Kenji, Zoe, and the **Weekend Crew** server.
  - Uses `BroadcastChannel` for cross-tab realtime messaging, threads, polls, presence updates, voice/stage room state, WebRTC signaling, and watch-party sync.
  - Supports **Reset demo data** inside **User Settings -> Appearance & Data** to restore the initial seeded lounge anytime.

- **Real Backend Mode (`VITE_API_URL` and `VITE_WS_URL` set)**:
  - Set `VITE_API_URL` (e.g. `https://api.closestream.app`) and `VITE_WS_URL` (e.g. `wss://api.closestream.app`) in `.env`.
  - Requests send `Authorization: Bearer <accessToken>` from in-memory token storage with `httpOnly` cookie refresh (`POST /auth/refresh`).
  - WebSocket authenticates via its first frame `{ "type": "auth", "token": "..." }` and handles exponential-backoff reconnects, heartbeats, and offline event queueing.
  - See `/docs/API.md` for the complete REST and WebSocket contract.

## Feature Tour

- **Synced Watch Party & Listen-Together**:
  - Shared vote-ranked Up Next queue (auto-advances when media ends; drag-to-reorder for host).
  - Rate-limited floating live reaction bursts, seek-bar timestamp comment markers, and synced `.srt`/`.vtt` subtitles with per-user styling.
  - Draggable picture-in-picture friend camera bubbles, Listen-Together audio visualizer mode, and **Movie Night Scheduler** with RSVPs and 10-minute start reminders.
- **Power Chat, Threads, Polls & Commands**:
  - Message threads side panel with reply counts and archive controls.
  - Multi/single-choice polls (with anonymous toggle & live result bars), GIF/Sticker/Custom Server Emoji picker, and up to 2-minute voice notes with waveform & playback speed controls.
  - Extensible slash commands (`/poll`, `/roll`, `/shrug`, `/me`, `/remind`, `/watch`, `/nick`, `/movie`), scheduled messages, saved bookmarks, channel shared Notes & To-Dos, and link/code previews.
- **Social, Discovery, XP & Stage Rooms**:
  - Rich user profile cards (banners, bios, pronouns, badges, mutual crews, live rich presence), server Boost perks, XP levels & crew leaderboard, public crew Discovery, and rules Onboarding Gate.
  - Up to 10-member Group DMs with read receipts, Stage channels with Speakers vs. Audience + Raise Hand, Web Audio live mic meter, Noise/Echo controls, Canvas/MediaPipe Virtual Backgrounds, Soundboard (built-in + custom uploaded clips), per-participant volume sliders, and Local Call Recording.
- **Moderation, Security, Personalization & PWA**:
  - Two-Factor Auth (TOTP QR + 8 recovery codes), device Sessions management, AutoMod (blocked words, domain allowlist, spam shield), message reporting, Timeouts/Bans, filterable Audit Logs, Analytics charts, and Channel Webhooks.
  - Theme presets (`Cinema Dark`, `Aurora Slate`, `Warm Daylight`) + WCAG-checked custom accent color, `en`/`hi` language toggle, Quiet Hours DND schedule, Fuzzy Quick Switcher (`Ctrl/Cmd + K`), Interactive Onboarding Tour, and full Progressive Web App installability.

## Testing Realtime, Voice & Watch Party Across Two Tabs

1. Sign in (pre-filled on `/login`, or register a second user in Tab B).
2. Open the same URL in **two browser tabs**.
3. Send messages, threads, polls, or reactions in **Weekend Crew -> #general** in Tab A—changes sync live to Tab B via `BroadcastChannel`.
4. Join **Voice Lounge** (or create/join a **Stage** room) in both tabs to test WebRTC signaling, soundboard, stage hand-raising, and Watch Party drift-corrected playback sync.

## Running Tests & Verification

```bash
npm run lint       # TypeScript strict type-check
npm test           # Vitest unit tests (permissions, slash commands, XP, watch sync, 2FA)
npm run build      # Production build + PWA service worker generation
npm run test:e2e   # Playwright end-to-end suite (requires browsers installed)
```

## Keyboard Shortcuts

- `Ctrl / Cmd + K`: Quick Switcher (fuzzy search crews, channels, DMs, friends, commands)
- `Ctrl + Shift + M`: Toggle Microphone Mute
- `Ctrl + Shift + D`: Toggle Deafen
- `Esc`: Close active modal, context menu, or quick switcher


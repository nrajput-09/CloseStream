# CloseStream REST & WebSocket API Contract

All REST endpoints return JSON and use `Authorization: Bearer <accessToken>` for authenticated requests.
Standard error response shape:
```json
{
  "detail": "Human-readable error message"
}
```

Access tokens are held strictly in memory on the client and refreshed via an `httpOnly` refresh cookie (`POST /auth/refresh`). Tokens are never placed in URLs or query strings.

---

## 1. Authentication, 2FA & Sessions

### `POST /auth/register`
Request: `{ "username": "aarav", "displayName": "Aarav Mehta", "email": "aarav@closestream.app", "password": "..." }`
Response (`201`): `{ "accessToken": "...", "user": User }`

### `POST /auth/login`
Request: `{ "email": "aarav@closestream.app", "password": "..." }`
Response (`200`): `{ "accessToken": "...", "user": User, "requires2FA"?: boolean, "pending2FAUserId"?: string }`

### `POST /auth/2fa/verify-login`
Request: `{ "userId": string, "code": string }` (6-digit TOTP or recovery code)
Response (`200`): `{ "accessToken": "...", "user": User }`

### `GET /auth/2fa/status`
Response (`200`): `{ "enabled": boolean, "recoveryRemaining": number }`

### `POST /auth/2fa/setup`
Response (`200`): `{ "secret": string, "otpauthUri": string, "recoveryCodes": string[] }`

### `POST /auth/2fa/enable`
Request: `{ "code": string }`
Response (`200`): `{ "enabled": boolean, "recoveryCodes": string[] }`

### `POST /auth/2fa/disable`
Response (`200`)

### `GET /sessions`
Response (`200`): `UserSession[]`

### `DELETE /sessions/:id`
Revokes a specific session device. Response (`204`)

### `POST /sessions/revoke-others`
Revokes all sessions except the current device. Response (`204`)

### `POST /auth/refresh`
Uses `httpOnly` refresh cookie.
Response (`200`): `{ "accessToken": "...", "user": User }`

### `POST /auth/logout`
Clears refresh cookie and revokes session.
Response (`204`)

### `POST /auth/forgot-password`
Request: `{ "email": "aarav@closestream.app" }`
Response (`200`): `{ "detail": "Reset instructions sent if account exists", "previewToken"?: "..." }`

### `POST /auth/reset-password`
Request: `{ "token": "...", "newPassword": "..." }`
Response (`200`): `{ "detail": "Password updated" }`

---

## 2. Current User, Profile, XP & Badges

### `GET /users`
Response (`200`): `User[]`

### `GET /users/me`
Response (`200`): `User`

### `PUT /users/me`
Request: `{ "displayName"?: string, "avatarUrl"?: string, "bannerUrl"?: string, "bio"?: string, "pronouns"?: string, "presence"?: "online"|"idle"|"dnd"|"offline", "customStatus"?: string, "richPresence"?: string }`
Response (`200`): `User`

### `POST /users/me/badges`
Request: `{ "badge": BadgeId }`
Response (`200`): `{ "unlocked": boolean, "badges": BadgeId[] }`

### `POST /servers/:id/xp`
Request: `{ "amount": number }`
Response (`200`): `{ "awarded": boolean, "xp": number, "leveledUp": boolean, "newLevel": number }`

### `POST /users/me/password`
Request: `{ "currentPassword": string, "newPassword": string }`
Response (`200`): `{ "detail": "Password updated" }`

### `DELETE /users/me`
Request: `{ "password": string }`
Response (`204`)

---

## 3. Servers, Discovery, Onboarding, Boosts, Invites & Members

### `GET /servers`
Response (`200`): `Server[]`

### `GET /servers/discover`
Lists public crews available to join.
Response (`200`): `Server[]`

### `POST /servers/:id/join-public`
Joins a public crew. Response (`200`): `Server`

### `POST /servers/:id/onboarding`
Accepts server rules and selects optional interest roles.
Request: `{ "roleIds": string[] }`
Response (`200`): `Server`

### `POST /servers/:id/boost`
Boosts the crew lounge and unlocks the `cinema-patron` badge.
Response (`200`): `Server`

### `POST /servers`
Creates server with default `@everyone` and `Owner` roles, `#general` text channel, and `Voice Lounge` voice channel.
Request: `{ "name": string, "iconUrl"?: string, "description"?: string, "isPublic"?: boolean }`
Response (`201`): `Server`

### `PATCH /servers/:id`
Permission: `MANAGE_SERVER`
Request: `{ "name"?: string, "iconUrl"?: string, "bannerUrl"?: string, "description"?: string, "isPublic"?: boolean, "xpEnabled"?: boolean, "collapsedCategories"?: string[], "welcomeConfig"?: Server["welcomeConfig"] }`
Response (`200`): `Server`

### `DELETE /servers/:id`
Owner only. Response (`204`)

### `POST /servers/:id/invites`
Permission: `MANAGE_SERVER`
Request: `{ "expiresIn": "1h" | "24h" | "7d" | "never", "maxUses"?: number | null }`
Response (`201`): `Invite`

### `DELETE /servers/:id/invites/:code`
Permission: `MANAGE_SERVER`
Revokes an invite code. Response (`204`)

### `POST /servers/join/:code`
Joins server using invite code (checks expiry, maxUses, and ban list).
Response (`200`): `Server`

### `DELETE /servers/:id/members/:userId`
Leave server (`userId === me`) or kick member (`MANAGE_SERVER` / `MODERATE_MEMBERS`, cannot kick Owner).
Response (`204`)

### `PUT /servers/:id/members/me/nickname`
Request: `{ "nickname": string }`
Response (`200`): `Server`

### `POST /servers/:id/emojis`
Permission: `MANAGE_EMOJIS`
Request: `{ "name": string, "imageUrl": string }`
Response (`201`): `CustomEmoji`

### `DELETE /servers/:id/emojis/:emojiId`
Permission: `MANAGE_EMOJIS`
Response (`204`)

---

## 4. Channels & Permission Overrides

### `POST /servers/:id/channels`
Permission: `MANAGE_CHANNELS`
Request: `{ "name": string, "type": "text" | "voice" | "stage", "categoryName"?: string, "topic"?: string }`
Response (`201`): `Channel`

### `PATCH /channels/:id`
Permission: `MANAGE_CHANNELS`
Request: `{ "name"?: string, "topic"?: string, "position"?: number, "slowModeSec"?: number, "locked"?: boolean }`
Response (`200`): `Channel`

### `PUT /servers/:id/channels/reorder`
Permission: `MANAGE_CHANNELS`
Request: `{ "orderedIds": string[] }`
Response (`200`): `Channel[]`

### `DELETE /channels/:id`
Permission: `MANAGE_CHANNELS`
Response (`204`)

### `PUT /channels/:id/overrides`
Permission: `MANAGE_ROLES`
Request: `{ "overrides": ChannelPermissionOverride[] }`
Response (`200`): `Channel`

---

## 5. Roles

### `POST /servers/:id/roles`
Permission: `MANAGE_ROLES`
Request: `{ "name": string, "color": string, "permissions": number }`
Response (`201`): `Role`

### `PATCH /roles/:id`
Permission: `MANAGE_ROLES`
Request: `{ "name"?: string, "color"?: string, "permissions"?: number }`
Response (`200`): `Role`

### `DELETE /roles/:id`
Permission: `MANAGE_ROLES`
Response (`204`)

### `PUT /servers/:id/members/:userId/roles`
Permission: `MANAGE_ROLES`
Request: `{ "roleIds": string[] }`
Response (`200`): `Server`

---

## 6. Messages, Polls, Threads, Bookmarks, Scheduled & Reminders

### `GET /channels/:id/messages?before=<messageId>&limit=50`
Permission: `VIEW_CHANNEL`
Response (`200`): `{ "messages": Message[], "nextCursor": string | null, "hasMore": boolean }`

### `POST /channels/:id/messages`
Permission: `SEND_MESSAGES` (enforces slowMode, channel lock, timeouts, and automod filters)
Request: `{ "content": string, "replyToId"?: string, "threadId"?: string, "watchTimestampSec"?: number, "forwardedFrom"?: { "authorName": string, "channelName": string }, "attachments"?: Attachment[], "poll"?: PollData, "clientNonce"?: string }`
Response (`201`): `Message`

### `PATCH /messages/:id`
Author only (or `MANAGE_MESSAGES` for pinning).
Request: `{ "content"?: string, "pinned"?: boolean }`
Response (`200`): `Message`

### `DELETE /messages/:id`
Author or `MANAGE_MESSAGES`. Response (`204`)

### `PUT /messages/:id/reactions/:emoji`
Response (`200`): `Message`

### `DELETE /messages/:id/reactions/:emoji`
Response (`200`): `Message`

### `POST /messages/:id/poll/vote`
Request: `{ "optionId": string }`
Response (`200`): `Message`

### `POST /messages/:id/poll/close`
Author or `MANAGE_MESSAGES`. Response (`200`): `Message`

### `GET /channels/:id/threads`
Response (`200`): `Thread[]`

### `POST /channels/:id/threads`
Request: `{ "channelId": string, "parentMessageId": string, "title": string }`
Response (`201`): `Thread`

### `GET /threads/:id/messages`
Response (`200`): `Message[]`

### `PATCH /threads/:id`
Request: `{ "archived": boolean }`
Response (`200`): `Thread`

### `GET /bookmarks`
Response (`200`): `Message[]`

### `POST /bookmarks/:messageId`
Toggles bookmark on message. Response (`200`): `{ "bookmarked": boolean, "ids": string[] }`

### `GET /scheduled-messages?channelId=...`
Response (`200`): `ScheduledMessage[]`

### `POST /scheduled-messages`
Request: `{ "channelId": string, "content": string, "sendAt": string }`
Response (`201`): `ScheduledMessage`

### `DELETE /scheduled-messages/:id`
Response (`204`)

### `GET /reminders`
Response (`200`): `MessageReminder[]`

### `POST /reminders`
Request: `{ "channelId": string, "messageId": string, "preview": string, "remindAt": string }`
Response (`201`): `MessageReminder`

---

## 7. Friends, DMs & Group DMs

### `GET /friends`
Response (`200`): `{ "friendIds": string[], "requests": FriendRequest[], "blockedIds": string[] }`

### `POST /friends/request`
Request: `{ "username": string }`
Response (`201`): `FriendRequest`

### `POST /friends/accept/:id`
Response (`200`)

### `DELETE /friends/:id`
Removes friend or cancels/declines friend request. Response (`204`)

### `POST /friends/block/:id`
Request: `{ "unblock"?: boolean }`
Response (`200`): `{ "blocked": boolean }`

### `GET /dms`
Response (`200`): `DMConversation[]` (1-to-1 and Group DMs up to 10 participants)

### `POST /dms`
Request: `{ "recipientId": string }`
Response (`200`): `DMConversation`

### `POST /dms/group`
Request: `{ "name": string, "participantIds": string[], "iconUrl"?: string }`
Response (`201`): `DMConversation`

### `PATCH /dms/:id`
Request: `{ "name"?: string, "addUserId"?: string, "removeUserId"?: string, "leave"?: boolean }`
Response (`200`): `DMConversation | null`

### `POST /dms/:id/read`
Request: `{ "messageId": string }`
Response (`200`): `DMConversation | null`

---

## 8. Soundboard, Events, Shared Files & Recordings

### `GET /servers/:id/soundboard`
Response (`200`): `SoundboardClip[]`

### `POST /servers/:id/soundboard`
Permission: `MANAGE_EMOJIS`
Request: `{ "name": string, "emoji": string, "audioDataUrl"?: string }`
Response (`201`): `SoundboardClip`

### `DELETE /servers/:id/soundboard/:clipId`
Permission: `MANAGE_EMOJIS`
Response (`204`)

### `GET /events?serverId=...`
Response (`200`): `ServerEvent[]`

### `POST /events`
Permission: `MANAGE_EVENTS`
Request: `{ "serverId": string, "title": string, "description": string, "videoUrl"?: string, "sourceType": "youtube"|"direct"|"featured", "startAt": string }`
Response (`201`): `ServerEvent`

### `POST /events/:id/rsvp`
Request: `{ "status": "going" | "maybe" | "cant" }`
Response (`200`): `ServerEvent`

### `DELETE /events/:id`
Host or `MANAGE_EVENTS`. Response (`204`)

### `GET /files?serverId=...&channelId=...`
Response (`200`): `SharedFileItem[]`

### `POST /files`
Request: `{ "id": string, "channelId": string, "serverId"?: string, "name": string, "mimeType": string, "sizeBytes": number, "kind": SharedFileKind, "fallbackUrl"?: string }`
Response (`201`): `SharedFileItem`

### `DELETE /files/:id`
Response (`204`)

### `GET /recordings`
Response (`200`): `SavedRecording[]`

### `POST /recordings`
Request: `{ "title": string, "channelName": string, "durationSec": number, "sizeBytes": number, "vaultFileId": string }`
Response (`201`): `SavedRecording`

### `DELETE /recordings/:id`
Response (`204`)

---

## 9. Moderation, Automod, Audit Logs, Analytics, Notes, To-Dos & Webhooks

### `GET /servers/:id/audit`
Permission: `VIEW_AUDIT_LOG`
Response (`200`): `AuditLogEntry[]`

### `GET /servers/:id/automod`
Response (`200`): `AutomodConfig`

### `PUT /servers/:id/automod`
Permission: `MANAGE_SERVER`
Request: `AutomodConfig`
Response (`200`): `AutomodConfig`

### `POST /servers/:id/members/:userId/timeout`
Permission: `MODERATE_MEMBERS`
Request: `{ "minutes": number, "reason": string }`
Response (`204`)

### `POST /servers/:id/bans/:userId`
Permission: `MODERATE_MEMBERS`
Request: `{ "reason": string }`
Response (`204`)

### `DELETE /servers/:id/bans/:userId`
Permission: `MODERATE_MEMBERS`
Response (`204`)

### `POST /reports`
Request: `{ "serverId": string, "channelId": string, "messageId": string, "reason": string }`
Response (`201`): `ModerationReport`

### `GET /servers/:id/reports`
Permission: `MODERATE_MEMBERS`
Response (`200`): `ModerationReport[]`

### `PATCH /reports/:id`
Permission: `MODERATE_MEMBERS`
Request: `{ "status": "resolved" | "dismissed" }`
Response (`200`): `ModerationReport`

### `GET /servers/:id/analytics`
Response (`200`): `{ "totalMessages": number, "totalMembers": number, "onlineMembers": number, "watchPartiesHosted": number, "dailyMessages": Array<{ "label": string, "count": number }>, "hourlyActivity": number[] }`

### `GET /channels/:id/notes`
Response (`200`): `ChannelNote`

### `PUT /channels/:id/notes`
Request: `{ "content": string }`
Response (`200`): `ChannelNote`

### `GET /channels/:id/todos`
Response (`200`): `ChannelTodo[]`

### `POST /channels/:id/todos`
Request: `{ "text": string }`
Response (`201`): `ChannelTodo[]`

### `PATCH /channels/:id/todos/:todoId`
Response (`200`): `ChannelTodo[]`

### `DELETE /channels/:id/todos/:todoId`
Response (`204`): `ChannelTodo[]`

### `GET /servers/:id/webhooks`
Response (`200`): `ChannelWebhook[]`

### `POST /servers/:id/webhooks`
Permission: `MANAGE_SERVER`
Request: `{ "serverId": string, "channelId": string, "name": string }`
Response (`201`): `ChannelWebhook`

### `DELETE /webhooks/:id`
Permission: `MANAGE_SERVER`
Response (`204`)

### `POST /webhooks/:channelId/trigger`
Request: `{ "botName": string, "content": string }`
Response (`201`): `Message`

---

## 10. WebSocket Protocol (`/ws`)

Connect to `VITE_WS_URL/ws`. Authenticate immediately by sending the first frame (never via query string):
```json
{ "type": "auth", "token": "<accessToken>" }
```

### Bidirectional Events
- `message.create` `{ channelId, message }`
- `message.update` `{ channelId, message }`
- `message.delete` `{ channelId, messageId }`
- `reaction.add` `{ channelId, messageId, emoji, userId }`
- `reaction.remove` `{ channelId, messageId, emoji, userId }`
- `poll.vote` `{ channelId, message }`
- `poll.close` `{ channelId, message }`
- `thread.create` `{ channelId, thread }`
- `thread.message` `{ channelId, threadId, message }`
- `typing.start` `{ channelId, userId, username }`
- `presence.update` `{ userId, presence, customStatus, richPresence? }`
- `presence.activity` `{ userId, richPresence }`
- `voice.join` `{ participant }`
- `voice.leave` `{ channelId, userId }`
- `voice.state` `{ participant }`
- `stage.state` `{ channelId, participant }`
- `voice.soundboard` `{ channelId, userId, cue, clipId? }`
- `voice.recording` `{ channelId, userId, active }`
- `signal` `{ channelId, fromUserId, toUserId, kind: "offer"|"answer"|"ice", payload }`
- `watch.start` `{ channelId, session }`
- `watch.play` `{ channelId, seq, timestampMs, positionSec }`
- `watch.pause` `{ channelId, seq, timestampMs, positionSec }`
- `watch.seek` `{ channelId, seq, timestampMs, positionSec }`
- `watch.stop` `{ channelId }`
- `watch.host` `{ channelId, hostUserId, hostOnlyControls }`
- `watch.queue` `{ channelId, queue }`
- `watch.subtitles` `{ channelId, subtitleUrl?, subtitleLabel? }`
- `watch.react` `{ channelId, emoji, userId, id }`
- `event.sync` `{ serverId }`
- `vault.sync` `{ channelId }`
- `server.sync` `{ serverId }`
- `dm.read` `{ conversationId, userId, messageId }`
- `dm.sync` `{ conversationId }`
- `audit.create` `{ serverId, entry }`
- `notes.update` `{ channelId, note }`
- `todos.update` `{ channelId, todos }`


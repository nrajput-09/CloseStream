import type {
  Attachment,
  AuditLogEntry,
  AuthResponse,
  AutomodConfig,
  BadgeId,
  Channel,
  ChannelNote,
  ChannelPermissionOverride,
  ChannelTodo,
  ChannelType,
  ChannelWebhook,
  CustomEmoji,
  DMConversation,
  FriendRequest,
  FriendsSnapshot,
  Invite,
  InviteExpiry,
  Message,
  MessageReminder,
  ModerationReport,
  PaginatedMessages,
  PollData,
  PresenceStatus,
  Role,
  RSVPStatus,
  SavedRecording,
  ScheduledMessage,
  Server,
  ServerEvent,
  SharedFileItem,
  SharedFileKind,
  SoundboardClip,
  Thread,
  User,
  UserSession,
  VoiceParticipant,
  WatchPartySession,
} from '../types';
import { ApiError, mockBackend, type ServerAnalyticsSnapshot } from './mock/backend';

const configuredApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');
// The Vercel production site proxies API paths to Render on the same origin so
// the HttpOnly refresh cookie works even when browsers block third-party cookies.
const USE_SAME_ORIGIN_API = import.meta.env.PROD;
const BASE_URL = USE_SAME_ORIGIN_API ? '' : configuredApiUrl;
export const isMockMode = !USE_SAME_ORIGIN_API && configuredApiUrl.length === 0;

if (import.meta.env.PROD && isMockMode && typeof console !== 'undefined') {
  console.error(
    '[CloseStream] VITE_API_URL is not configured in a production build; running in local mock preview mode.'
  );
}

let accessToken: string | null = null;
let currentSessionUserId: string | null = null;
let inFlightRefresh: Promise<AuthResponse> | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAuthSession(token: string | null, userId: string | null): void {
  accessToken = token;
  currentSessionUserId = userId;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('closestream:auth-session', { detail: { token } }));
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
  responseType: 'json' | 'blob' = 'json'
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retryOn401 && path !== '/auth/refresh') {
    try {
      await api.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setAuthSession(null, null);
      throw error;
    }
    return request<T>(path, options, false, responseType);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  if (responseType === 'blob' && res.ok) return (await res.blob()) as T;

  const data = (await res.json().catch(() => ({}))) as { detail?: string } & T;
  if (!res.ok) {
    throw new ApiError(res.status, data.detail || 'Request failed');
  }
  return data;
}

export const api = {
  // ---- AUTH, 2FA & SESSIONS ----
  async register(input: {
    username: string;
    displayName: string;
    email: string;
    password: string;
    avatarUrl?: string;
  }): Promise<AuthResponse> {
    const res = isMockMode
      ? await mockBackend.register(input)
      : await request<AuthResponse>(
          '/auth/register',
          { method: 'POST', body: JSON.stringify(input) },
          false
        );
    if (res.accessToken) setAuthSession(res.accessToken, res.user.id);
    return res;
  },

  async login(input: { email: string; password: string }): Promise<AuthResponse> {
    const res = isMockMode
      ? await mockBackend.login(input)
      : await request<AuthResponse>(
          '/auth/login',
          { method: 'POST', body: JSON.stringify(input) },
          false
        );
    if (res.accessToken && !res.requires2FA) setAuthSession(res.accessToken, res.user.id);
    return res;
  },

  async verifyLoginTwoFactor(userId: string, code: string, pendingToken?: string): Promise<AuthResponse> {
    const res = isMockMode
      ? await mockBackend.verifyLoginTwoFactor(userId, code, pendingToken)
      : await request<AuthResponse>(
          '/auth/2fa/verify-login',
          {
            method: 'POST',
            body: JSON.stringify({ userId, code, pendingToken }),
          },
          false
        );
    setAuthSession(res.accessToken, res.user.id);
    return res;
  },

  async getTwoFactorStatus(): Promise<{ enabled: boolean; recoveryRemaining: number }> {
    return isMockMode
      ? mockBackend.getTwoFactorStatus(currentSessionUserId)
      : request<{ enabled: boolean; recoveryRemaining: number }>('/auth/2fa/status');
  },

  async beginTwoFactorSetup(): Promise<{ secret: string; otpauthUri: string; recoveryCodes: string[] }> {
    return isMockMode
      ? mockBackend.beginTwoFactorSetup(currentSessionUserId)
      : request('/auth/2fa/setup', { method: 'POST' });
  },

  async enableTwoFactor(code: string): Promise<{ enabled: boolean; recoveryCodes: string[] }> {
    return isMockMode
      ? mockBackend.enableTwoFactor(currentSessionUserId, code)
      : request('/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code }) });
  },

  async disableTwoFactor(reauth?: { password?: string; code?: string }): Promise<void> {
    return isMockMode
      ? mockBackend.disableTwoFactor(currentSessionUserId, reauth)
      : request<void>('/auth/2fa/disable', {
          method: 'POST',
          body: JSON.stringify(reauth ?? {}),
        });
  },

  async listSessions(): Promise<UserSession[]> {
    return isMockMode ? mockBackend.listSessions(currentSessionUserId) : request('/sessions');
  },

  async revokeSession(sessionId: string): Promise<void> {
    return isMockMode
      ? mockBackend.revokeSession(currentSessionUserId, sessionId)
      : request<void>(`/sessions/${sessionId}`, { method: 'DELETE' });
  },

  async revokeAllOtherSessions(): Promise<void> {
    return isMockMode
      ? mockBackend.revokeAllOtherSessions(currentSessionUserId)
      : request<void>('/sessions/revoke-others', { method: 'POST' });
  },

  async refresh(): Promise<AuthResponse> {
    if (inFlightRefresh) return inFlightRefresh;
    const rotate = async () => {
      const res = isMockMode
        ? await mockBackend.refresh()
        : await request<AuthResponse>('/auth/refresh', { method: 'POST' }, false);
      setAuthSession(res.accessToken, res.user.id);
      return res;
    };
    // Refresh cookies rotate after every successful request. Serialize refreshes
    // across tabs so two tabs cannot submit the same refresh token concurrently.
    const run = !isMockMode && typeof navigator !== 'undefined' && navigator.locks
      ? navigator.locks.request('closestream-auth-refresh', rotate)
      : rotate();
    inFlightRefresh = run;
    try {
      return await run;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setAuthSession(null, null);
      throw error;
    } finally {
      if (inFlightRefresh === run) {
        inFlightRefresh = null;
      }
    }
  },

  async logout(): Promise<void> {
    if (isMockMode) await mockBackend.logout();
    else await request<void>('/auth/logout', { method: 'POST' });
    setAuthSession(null, null);
  },

  async forgotPassword(email: string): Promise<{ detail: string; previewToken?: string }> {
    return isMockMode
      ? mockBackend.forgotPassword(email)
      : request<{ detail: string }>(
          '/auth/forgot-password',
          {
            method: 'POST',
            body: JSON.stringify({ email }),
          },
          false
        );
  },

  async resetPassword(token: string, newPassword: string): Promise<{ detail: string }> {
    return isMockMode
      ? mockBackend.resetPassword(token, newPassword)
      : request<{ detail: string }>('/auth/reset-password', {
          method: 'POST',
          body: JSON.stringify({ token, newPassword }),
        });
  },

  // ---- USERS, PROFILE, XP, BADGES ----
  async getMe(): Promise<User> {
    return isMockMode ? mockBackend.getMe(currentSessionUserId) : request<User>('/users/me');
  },

  async updateMe(patch: {
    displayName?: string;
    avatarUrl?: string;
    bannerUrl?: string;
    bio?: string;
    pronouns?: string;
    presence?: PresenceStatus;
    customStatus?: string;
    richPresence?: string;
  }): Promise<User> {
    return isMockMode
      ? mockBackend.updateMe(currentSessionUserId, patch)
      : request<User>('/users/me', { method: 'PUT', body: JSON.stringify(patch) });
  },

  async awardXp(
    serverId: string,
    amount: number,
    cooldownMs = 15_000
  ): Promise<{ awarded: boolean; xp: number; leveledUp: boolean; newLevel: number }> {
    return isMockMode
      ? mockBackend.awardXp(currentSessionUserId, serverId, amount, cooldownMs)
      : request(`/servers/${serverId}/xp`, { method: 'POST', body: JSON.stringify({ amount }) });
  },

  async unlockBadge(badge: BadgeId): Promise<{ unlocked: boolean; badges: BadgeId[] }> {
    return isMockMode
      ? mockBackend.unlockBadge(currentSessionUserId, badge)
      : request('/users/me/badges', { method: 'POST', body: JSON.stringify({ badge }) });
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<{ detail: string }> {
    return isMockMode
      ? mockBackend.changePassword(currentSessionUserId, currentPassword, newPassword)
      : request<{ detail: string }>('/users/me/password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
  },

  async deleteAccount(password: string): Promise<void> {
    if (isMockMode) await mockBackend.deleteAccount(currentSessionUserId, password);
    else await request<void>('/users/me', { method: 'DELETE', body: JSON.stringify({ password }) });
    setAuthSession(null, null);
  },

  async listUsers(): Promise<User[]> {
    return isMockMode ? mockBackend.listKnownUsers(currentSessionUserId) : request<User[]>('/users');
  },

  // ---- SERVERS, DISCOVERY, ONBOARDING, BOOSTS, EMOJIS ----
  async listServers(): Promise<Server[]> {
    return isMockMode ? mockBackend.listServers(currentSessionUserId) : request<Server[]>('/servers');
  },

  async listPublicServers(): Promise<Server[]> {
    return isMockMode
      ? mockBackend.listPublicServers(currentSessionUserId)
      : request<Server[]>('/servers/discover');
  },

  async joinPublicServer(serverId: string): Promise<Server> {
    return isMockMode
      ? mockBackend.joinPublicServer(currentSessionUserId, serverId)
      : request<Server>(`/servers/${serverId}/join-public`, { method: 'POST' });
  },

  async acceptServerOnboarding(serverId: string, roleIds: string[]): Promise<Server> {
    return isMockMode
      ? mockBackend.acceptServerOnboarding(currentSessionUserId, serverId, roleIds)
      : request<Server>(`/servers/${serverId}/onboarding`, {
          method: 'POST',
          body: JSON.stringify({ roleIds }),
        });
  },

  async boostServer(serverId: string): Promise<Server> {
    return isMockMode
      ? mockBackend.boostServer(currentSessionUserId, serverId)
      : request<Server>(`/servers/${serverId}/boost`, { method: 'POST' });
  },

  async addCustomEmoji(serverId: string, input: { name: string; imageUrl: string }): Promise<CustomEmoji> {
    return isMockMode
      ? mockBackend.addCustomEmoji(currentSessionUserId, serverId, input)
      : request<CustomEmoji>(`/servers/${serverId}/emojis`, {
          method: 'POST',
          body: JSON.stringify(input),
        });
  },

  async deleteCustomEmoji(serverId: string, emojiId: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteCustomEmoji(currentSessionUserId, serverId, emojiId)
      : request<void>(`/servers/${serverId}/emojis/${emojiId}`, { method: 'DELETE' });
  },

  async createServer(input: {
    name: string;
    iconUrl?: string;
    description?: string;
    isPublic?: boolean;
  }): Promise<Server> {
    return isMockMode
      ? mockBackend.createServer(currentSessionUserId, input)
      : request<Server>('/servers', { method: 'POST', body: JSON.stringify(input) });
  },

  async updateServer(
    serverId: string,
    patch: {
      name?: string;
      iconUrl?: string;
      bannerUrl?: string;
      description?: string;
      isPublic?: boolean;
      xpEnabled?: boolean;
      collapsedCategories?: string[];
      welcomeConfig?: Server['welcomeConfig'];
    }
  ): Promise<Server> {
    return isMockMode
      ? mockBackend.updateServer(currentSessionUserId, serverId, patch)
      : request<Server>(`/servers/${serverId}`, { method: 'PATCH', body: JSON.stringify(patch) });
  },

  async deleteServer(serverId: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteServer(currentSessionUserId, serverId)
      : request<void>(`/servers/${serverId}`, { method: 'DELETE' });
  },

  async createInvite(serverId: string, input: { expiresIn: InviteExpiry; maxUses: number | null }): Promise<Invite> {
    return isMockMode
      ? mockBackend.createInvite(currentSessionUserId, serverId, input)
      : request<Invite>(`/servers/${serverId}/invites`, { method: 'POST', body: JSON.stringify(input) });
  },

  async revokeInvite(serverId: string, code: string): Promise<void> {
    return isMockMode
      ? mockBackend.revokeInvite(currentSessionUserId, serverId, code)
      : request<void>(`/servers/${serverId}/invites/${code}`, { method: 'DELETE' });
  },

  async joinServer(code: string): Promise<Server> {
    return isMockMode
      ? mockBackend.joinServerByCode(currentSessionUserId, code)
      : request<Server>(`/servers/join/${encodeURIComponent(code)}`, { method: 'POST' });
  },

  async removeMember(serverId: string, userId: string): Promise<void> {
    return isMockMode
      ? mockBackend.removeMember(currentSessionUserId, serverId, userId)
      : request<void>(`/servers/${serverId}/members/${userId}`, { method: 'DELETE' });
  },

  async setMemberNickname(serverId: string, nickname: string): Promise<Server> {
    return isMockMode
      ? mockBackend.setMemberNickname(currentSessionUserId, serverId, nickname)
      : request<Server>(`/servers/${serverId}/members/me/nickname`, {
          method: 'PUT',
          body: JSON.stringify({ nickname }),
        });
  },

  // ---- CHANNELS & ROLES ----
  async createChannel(
    serverId: string,
    input: { name: string; type: ChannelType; categoryName?: string; topic?: string }
  ): Promise<Channel> {
    return isMockMode
      ? mockBackend.createChannel(currentSessionUserId, serverId, input)
      : request<Channel>(`/servers/${serverId}/channels`, { method: 'POST', body: JSON.stringify(input) });
  },

  async updateChannel(
    channelId: string,
    patch: { name?: string; topic?: string; position?: number; slowModeSec?: number; locked?: boolean }
  ): Promise<Channel> {
    return isMockMode
      ? mockBackend.updateChannel(currentSessionUserId, channelId, patch)
      : request<Channel>(`/channels/${channelId}`, { method: 'PATCH', body: JSON.stringify(patch) });
  },

  async reorderChannels(serverId: string, orderedIds: string[]): Promise<Channel[]> {
    return isMockMode
      ? mockBackend.reorderChannels(currentSessionUserId, serverId, orderedIds)
      : request<Channel[]>(`/servers/${serverId}/channels/reorder`, {
          method: 'PUT',
          body: JSON.stringify({ orderedIds }),
        });
  },

  async deleteChannel(channelId: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteChannel(currentSessionUserId, channelId)
      : request<void>(`/channels/${channelId}`, { method: 'DELETE' });
  },

  async updateChannelOverrides(channelId: string, overrides: ChannelPermissionOverride[]): Promise<Channel> {
    return isMockMode
      ? mockBackend.updateChannelOverrides(currentSessionUserId, channelId, overrides)
      : request<Channel>(`/channels/${channelId}/overrides`, {
          method: 'PUT',
          body: JSON.stringify({ overrides }),
        });
  },

  async createRole(serverId: string, input: { name: string; color: string; permissions: number }): Promise<Role> {
    return isMockMode
      ? mockBackend.createRole(currentSessionUserId, serverId, input)
      : request<Role>(`/servers/${serverId}/roles`, { method: 'POST', body: JSON.stringify(input) });
  },

  async updateRole(
    serverId: string,
    roleId: string,
    patch: { name?: string; color?: string; permissions?: number }
  ): Promise<Role> {
    return isMockMode
      ? mockBackend.updateRole(currentSessionUserId, serverId, roleId, patch)
      : request<Role>(`/roles/${roleId}`, { method: 'PATCH', body: JSON.stringify(patch) });
  },

  async deleteRole(serverId: string, roleId: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteRole(currentSessionUserId, serverId, roleId)
      : request<void>(`/roles/${roleId}`, { method: 'DELETE' });
  },

  async assignMemberRoles(serverId: string, userId: string, roleIds: string[]): Promise<Server> {
    return isMockMode
      ? mockBackend.assignMemberRoles(currentSessionUserId, serverId, userId, roleIds)
      : request<Server>(`/servers/${serverId}/members/${userId}/roles`, {
          method: 'PUT',
          body: JSON.stringify({ roleIds }),
        });
  },

  // ---- MESSAGES, POLLS, THREADS, BOOKMARKS, SCHEDULED, REMINDERS ----
  async getMessages(channelId: string, before?: string, limit = 50): Promise<PaginatedMessages> {
    if (isMockMode) return mockBackend.getMessages(currentSessionUserId, channelId, before, limit);
    const qs = new URLSearchParams({ limit: String(limit) });
    if (before) qs.set('before', before);
    return request<PaginatedMessages>(`/channels/${channelId}/messages?${qs.toString()}`);
  },

  async sendMessage(
    channelId: string,
    input: {
      content: string;
      replyToId?: string;
      threadId?: string;
      watchTimestampSec?: number;
      forwardedFrom?: { authorName: string; channelName: string };
      attachments?: Attachment[];
      poll?: PollData;
      clientNonce?: string;
    }
  ): Promise<Message> {
    return isMockMode
      ? mockBackend.sendMessage(currentSessionUserId, channelId, input)
      : request<Message>(`/channels/${channelId}/messages`, { method: 'POST', body: JSON.stringify(input) });
  },

  async votePoll(channelId: string, messageId: string, optionId: string): Promise<Message> {
    return isMockMode
      ? mockBackend.votePoll(currentSessionUserId, channelId, messageId, optionId)
      : request<Message>(`/messages/${messageId}/poll/vote`, {
          method: 'POST',
          body: JSON.stringify({ optionId }),
        });
  },

  async closePoll(channelId: string, messageId: string): Promise<Message> {
    return isMockMode
      ? mockBackend.closePoll(currentSessionUserId, channelId, messageId)
      : request<Message>(`/messages/${messageId}/poll/close`, { method: 'POST' });
  },

  async updateMessage(channelId: string, messageId: string, patch: { content?: string; pinned?: boolean }): Promise<Message> {
    return isMockMode
      ? mockBackend.updateMessage(currentSessionUserId, channelId, messageId, patch)
      : request<Message>(`/messages/${messageId}`, { method: 'PATCH', body: JSON.stringify(patch) });
  },

  async deleteMessage(channelId: string, messageId: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteMessage(currentSessionUserId, channelId, messageId)
      : request<void>(`/messages/${messageId}`, { method: 'DELETE' });
  },

  async toggleReaction(channelId: string, messageId: string, emoji: string, forceAdd?: boolean): Promise<Message> {
    if (isMockMode) return mockBackend.toggleReaction(currentSessionUserId, channelId, messageId, emoji, forceAdd);
    const method = forceAdd === false ? 'DELETE' : 'PUT';
    return request<Message>(`/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`, { method });
  },

  async listThreads(channelId: string): Promise<Thread[]> {
    return isMockMode
      ? mockBackend.listThreads(currentSessionUserId, channelId)
      : request<Thread[]>(`/channels/${channelId}/threads`);
  },

  async getThreadMessages(channelId: string, threadId: string): Promise<Message[]> {
    return isMockMode
      ? mockBackend.getThreadMessages(currentSessionUserId, channelId, threadId)
      : request<Message[]>(`/threads/${threadId}/messages`);
  },

  async createThread(input: { channelId: string; parentMessageId: string; title: string }): Promise<Thread> {
    return isMockMode
      ? mockBackend.createThread(currentSessionUserId, input)
      : request<Thread>(`/channels/${input.channelId}/threads`, {
          method: 'POST',
          body: JSON.stringify(input),
        });
  },

  async toggleArchiveThread(threadId: string, archived: boolean): Promise<Thread> {
    return isMockMode
      ? mockBackend.toggleArchiveThread(currentSessionUserId, threadId, archived)
      : request<Thread>(`/threads/${threadId}`, { method: 'PATCH', body: JSON.stringify({ archived }) });
  },

  async listBookmarks(): Promise<Message[]> {
    return isMockMode ? mockBackend.listBookmarks(currentSessionUserId) : request<Message[]>('/bookmarks');
  },

  async toggleBookmark(messageId: string): Promise<{ bookmarked: boolean; ids: string[] }> {
    return isMockMode
      ? mockBackend.toggleBookmark(currentSessionUserId, messageId)
      : request('/bookmarks/' + messageId, { method: 'POST' });
  },

  async listScheduledMessages(channelId?: string): Promise<ScheduledMessage[]> {
    return isMockMode
      ? mockBackend.listScheduledMessages(currentSessionUserId, channelId)
      : request('/scheduled-messages' + (channelId ? `?channelId=${channelId}` : ''));
  },

  async scheduleMessage(input: { channelId: string; content: string; sendAt: string }): Promise<ScheduledMessage> {
    return isMockMode
      ? mockBackend.scheduleMessage(currentSessionUserId, input)
      : request('/scheduled-messages', { method: 'POST', body: JSON.stringify(input) });
  },

  async deleteScheduledMessage(id: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteScheduledMessage(currentSessionUserId, id)
      : request<void>(`/scheduled-messages/${id}`, { method: 'DELETE' });
  },

  async dispatchDueScheduledMessages(): Promise<Message[]> {
    return isMockMode ? mockBackend.dispatchDueScheduledMessages(currentSessionUserId) : Promise.resolve([]);
  },

  async listReminders(): Promise<MessageReminder[]> {
    return isMockMode ? mockBackend.listReminders(currentSessionUserId) : request('/reminders');
  },

  async createReminder(input: {
    channelId: string;
    messageId: string;
    preview: string;
    remindAt: string;
  }): Promise<MessageReminder> {
    return isMockMode
      ? mockBackend.createReminder(currentSessionUserId, input)
      : request('/reminders', { method: 'POST', body: JSON.stringify(input) });
  },

  async markReminderFired(id: string): Promise<void> {
    if (isMockMode) await mockBackend.markReminderFired(currentSessionUserId, id);
  },

  // ---- FRIENDS & DMs & GROUP DMs ----
  async getFriends(): Promise<FriendsSnapshot> {
    return isMockMode ? mockBackend.getFriends(currentSessionUserId) : request<FriendsSnapshot>('/friends');
  },

  async sendFriendRequest(username: string): Promise<FriendRequest> {
    return isMockMode
      ? mockBackend.sendFriendRequest(currentSessionUserId, username)
      : request<FriendRequest>('/friends/request', { method: 'POST', body: JSON.stringify({ username }) });
  },

  async acceptFriendRequest(id: string): Promise<void> {
    return isMockMode
      ? mockBackend.acceptFriendRequest(currentSessionUserId, id)
      : request<void>(`/friends/accept/${id}`, { method: 'POST' });
  },

  async deleteFriendOrRequest(id: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteFriendOrRequest(currentSessionUserId, id)
      : request<void>(`/friends/${id}`, { method: 'DELETE' });
  },

  async toggleBlockUser(id: string, unblock?: boolean): Promise<{ blocked: boolean }> {
    return isMockMode
      ? mockBackend.toggleBlockUser(currentSessionUserId, id, unblock)
      : request<{ blocked: boolean }>(`/friends/block/${id}`, { method: 'POST', body: JSON.stringify({ unblock }) });
  },

  async getDMs(): Promise<DMConversation[]> {
    return isMockMode ? mockBackend.getDMs(currentSessionUserId) : request<DMConversation[]>('/dms');
  },

  async getOrCreateDM(recipientId: string): Promise<DMConversation> {
    return isMockMode
      ? mockBackend.getOrCreateDM(currentSessionUserId, recipientId)
      : request<DMConversation>('/dms', { method: 'POST', body: JSON.stringify({ recipientId }) });
  },

  async createGroupDM(input: { name: string; participantIds: string[]; iconUrl?: string }): Promise<DMConversation> {
    return isMockMode
      ? mockBackend.createGroupDM(currentSessionUserId, input)
      : request<DMConversation>('/dms/group', { method: 'POST', body: JSON.stringify(input) });
  },

  async updateGroupDM(
    conversationId: string,
    patch: { name?: string; addUserId?: string; removeUserId?: string; leave?: boolean }
  ): Promise<DMConversation | null> {
    return isMockMode
      ? mockBackend.updateGroupDM(currentSessionUserId, conversationId, patch)
      : request<DMConversation | null>(`/dms/${conversationId}`, {
          method: 'PATCH',
          body: JSON.stringify(patch),
        });
  },

  async markDMRead(conversationId: string, messageId: string): Promise<DMConversation | null> {
    return isMockMode
      ? mockBackend.markDMRead(currentSessionUserId, conversationId, messageId)
      : request<DMConversation | null>(`/dms/${conversationId}/read`, {
          method: 'POST',
          body: JSON.stringify({ messageId }),
        });
  },

  // ---- VOICE, SOUNDBOARD, WATCH PARTY & EVENTS ----
  async getVoiceIceServers(): Promise<RTCIceServer[]> {
    if (isMockMode) return [];
    const config = await request<{
      iceServers: { urls: string[]; username?: string | null; credential?: string | null }[];
    }>('/voice/ice-config');
    return config.iceServers.map(({ urls, username, credential }) => ({
      urls,
      username: username || undefined,
      credential: credential || undefined,
    }));
  },

  async getVoiceMap(): Promise<Record<string, VoiceParticipant[]>> {
    return isMockMode ? mockBackend.getAllVoiceMap() : Promise.resolve({});
  },

  async persistVoiceState(participant: VoiceParticipant): Promise<void> {
    if (isMockMode) await mockBackend.setVoiceParticipant(participant);
  },

  async persistVoiceLeave(channelId: string, userId: string): Promise<void> {
    if (isMockMode) await mockBackend.removeVoiceParticipant(channelId, userId);
  },

  async getWatchParty(channelId: string): Promise<WatchPartySession | null> {
    return isMockMode ? mockBackend.getWatchParty(channelId) : Promise.resolve(null);
  },

  async persistWatchParty(channelId: string, session: WatchPartySession | null): Promise<void> {
    if (isMockMode) await mockBackend.saveWatchParty(channelId, session);
  },

  async listSoundboardClips(serverId: string): Promise<SoundboardClip[]> {
    return isMockMode
      ? mockBackend.listSoundboardClips(currentSessionUserId, serverId)
      : request(`/servers/${serverId}/soundboard`);
  },

  async addSoundboardClip(
    serverId: string,
    input: { name: string; emoji: string; audioDataUrl?: string }
  ): Promise<SoundboardClip> {
    return isMockMode
      ? mockBackend.addSoundboardClip(currentSessionUserId, serverId, input)
      : request(`/servers/${serverId}/soundboard`, { method: 'POST', body: JSON.stringify(input) });
  },

  async deleteSoundboardClip(serverId: string, clipId: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteSoundboardClip(currentSessionUserId, serverId, clipId)
      : request<void>(`/servers/${serverId}/soundboard/${clipId}`, { method: 'DELETE' });
  },

  async listEvents(serverId?: string): Promise<ServerEvent[]> {
    return isMockMode
      ? mockBackend.listEvents(currentSessionUserId, serverId)
      : request(`/events${serverId ? `?serverId=${serverId}` : ''}`);
  },

  async createEvent(input: {
    serverId: string;
    title: string;
    description: string;
    videoUrl?: string;
    sourceType: 'youtube' | 'direct' | 'featured';
    startAt: string;
  }): Promise<ServerEvent> {
    return isMockMode
      ? mockBackend.createEvent(currentSessionUserId, input)
      : request('/events', { method: 'POST', body: JSON.stringify(input) });
  },

  async rsvpEvent(eventId: string, status: RSVPStatus): Promise<ServerEvent> {
    return isMockMode
      ? mockBackend.rsvpEvent(currentSessionUserId, eventId, status)
      : request(`/events/${eventId}/rsvp`, { method: 'POST', body: JSON.stringify({ status }) });
  },

  async deleteEvent(eventId: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteEvent(currentSessionUserId, eventId)
      : request<void>(`/events/${eventId}`, { method: 'DELETE' });
  },

  // ---- MODERATION, AUDIT, AUTOMOD, ANALYTICS ----
  async getAuditLogs(serverId: string): Promise<AuditLogEntry[]> {
    return isMockMode
      ? mockBackend.getAuditLogs(currentSessionUserId, serverId)
      : request(`/servers/${serverId}/audit`);
  },

  async getAutomodConfig(serverId: string): Promise<AutomodConfig> {
    return isMockMode
      ? mockBackend.getAutomodConfig(currentSessionUserId, serverId)
      : request(`/servers/${serverId}/automod`);
  },

  async updateAutomodConfig(config: AutomodConfig): Promise<AutomodConfig> {
    return isMockMode
      ? mockBackend.updateAutomodConfig(currentSessionUserId, config)
      : request(`/servers/${config.serverId}/automod`, {
          method: 'PUT',
          body: JSON.stringify(config),
        });
  },

  async timeoutMember(serverId: string, userId: string, minutes: number, reason: string): Promise<void> {
    return isMockMode
      ? mockBackend.timeoutMember(currentSessionUserId, serverId, userId, minutes, reason)
      : request<void>(`/servers/${serverId}/members/${userId}/timeout`, {
          method: 'POST',
          body: JSON.stringify({ minutes, reason }),
        });
  },

  async banMember(serverId: string, userId: string, reason: string): Promise<void> {
    return isMockMode
      ? mockBackend.banMember(currentSessionUserId, serverId, userId, reason)
      : request<void>(`/servers/${serverId}/bans/${userId}`, {
          method: 'POST',
          body: JSON.stringify({ reason }),
        });
  },

  async unbanMember(serverId: string, userId: string): Promise<void> {
    return isMockMode
      ? mockBackend.unbanMember(currentSessionUserId, serverId, userId)
      : request<void>(`/servers/${serverId}/bans/${userId}`, { method: 'DELETE' });
  },

  async reportMessage(input: {
    serverId: string;
    channelId: string;
    messageId: string;
    reason: string;
  }): Promise<ModerationReport> {
    return isMockMode
      ? mockBackend.reportMessage(currentSessionUserId, input)
      : request('/reports', { method: 'POST', body: JSON.stringify(input) });
  },

  async listReports(serverId: string): Promise<ModerationReport[]> {
    return isMockMode
      ? mockBackend.listReports(currentSessionUserId, serverId)
      : request(`/servers/${serverId}/reports`);
  },

  async resolveReport(reportId: string, status: 'resolved' | 'dismissed'): Promise<ModerationReport> {
    return isMockMode
      ? mockBackend.resolveReport(currentSessionUserId, reportId, status)
      : request(`/reports/${reportId}`, { method: 'PATCH', body: JSON.stringify({ status }) });
  },

  async getServerAnalytics(serverId: string): Promise<ServerAnalyticsSnapshot> {
    return isMockMode
      ? mockBackend.getServerAnalytics(currentSessionUserId, serverId)
      : request(`/servers/${serverId}/analytics`);
  },

  // ---- PRODUCTIVITY (NOTES, TODOS, WEBHOOKS, RECORDINGS) ----
  async getChannelNote(channelId: string): Promise<ChannelNote> {
    return isMockMode
      ? mockBackend.getChannelNote(currentSessionUserId, channelId)
      : request(`/channels/${channelId}/notes`);
  },

  async saveChannelNote(channelId: string, content: string): Promise<ChannelNote> {
    return isMockMode
      ? mockBackend.saveChannelNote(currentSessionUserId, channelId, content)
      : request(`/channels/${channelId}/notes`, { method: 'PUT', body: JSON.stringify({ content }) });
  },

  async listChannelTodos(channelId: string): Promise<ChannelTodo[]> {
    return isMockMode
      ? mockBackend.listChannelTodos(currentSessionUserId, channelId)
      : request(`/channels/${channelId}/todos`);
  },

  async addChannelTodo(channelId: string, text: string): Promise<ChannelTodo[]> {
    return isMockMode
      ? mockBackend.addChannelTodo(currentSessionUserId, channelId, text)
      : request(`/channels/${channelId}/todos`, { method: 'POST', body: JSON.stringify({ text }) });
  },

  async toggleChannelTodo(channelId: string, todoId: string): Promise<ChannelTodo[]> {
    return isMockMode
      ? mockBackend.toggleChannelTodo(currentSessionUserId, channelId, todoId)
      : request(`/channels/${channelId}/todos/${todoId}`, { method: 'PATCH' });
  },

  async deleteChannelTodo(channelId: string, todoId: string): Promise<ChannelTodo[]> {
    return isMockMode
      ? mockBackend.deleteChannelTodo(currentSessionUserId, channelId, todoId)
      : request(`/channels/${channelId}/todos/${todoId}`, { method: 'DELETE' });
  },

  async listWebhooks(serverId: string): Promise<ChannelWebhook[]> {
    return isMockMode
      ? mockBackend.listWebhooks(currentSessionUserId, serverId)
      : request(`/servers/${serverId}/webhooks`);
  },

  async createWebhook(input: { serverId: string; channelId: string; name: string }): Promise<ChannelWebhook> {
    return isMockMode
      ? mockBackend.createWebhook(currentSessionUserId, input)
      : request(`/servers/${input.serverId}/webhooks`, { method: 'POST', body: JSON.stringify(input) });
  },

  async deleteWebhook(webhookId: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteWebhook(currentSessionUserId, webhookId)
      : request<void>(`/webhooks/${webhookId}`, { method: 'DELETE' });
  },

  async triggerWebhook(channelId: string, botName: string, content: string): Promise<Message> {
    return isMockMode
      ? mockBackend.triggerWebhook(currentSessionUserId, channelId, botName, content)
      : request(`/webhooks/${channelId}/trigger`, {
          method: 'POST',
          body: JSON.stringify({ botName, content }),
        });
  },

  async listRecordings(): Promise<SavedRecording[]> {
    return isMockMode ? mockBackend.listRecordings(currentSessionUserId) : request('/recordings');
  },

  async addRecording(rec: Omit<SavedRecording, 'id' | 'createdAt'>): Promise<SavedRecording> {
    return isMockMode
      ? mockBackend.addRecording(currentSessionUserId, rec)
      : request('/recordings', { method: 'POST', body: JSON.stringify(rec) });
  },

  async deleteRecording(id: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteRecording(currentSessionUserId, id)
      : request<void>(`/recordings/${id}`, { method: 'DELETE' });
  },

  // ---- SHARED FILE VAULT ----
  async listSharedFiles(scope?: { serverId?: string; channelId?: string }): Promise<SharedFileItem[]> {
    if (isMockMode) return mockBackend.listSharedFiles(currentSessionUserId, scope);
    const qs = new URLSearchParams();
    if (scope?.serverId) qs.set('serverId', scope.serverId);
    if (scope?.channelId) qs.set('channelId', scope.channelId);
    return request<SharedFileItem[]>(`/files?${qs.toString()}`);
  },

  async addSharedFile(input: {
    id: string;
    channelId: string;
    serverId?: string;
    name: string;
    mimeType: string;
    sizeBytes: number;
    kind: SharedFileKind;
    fallbackUrl?: string;
  }): Promise<SharedFileItem> {
    return isMockMode
      ? mockBackend.addSharedFile(currentSessionUserId, input)
      : request<SharedFileItem>('/files', { method: 'POST', body: JSON.stringify(input) });
  },

  async uploadSharedFile(input: {
    channelId: string;
    serverId?: string;
    file: File;
    kind: SharedFileKind;
  }): Promise<SharedFileItem> {
    const { channelId, serverId, file, kind } = input;
    const mimeType = (file.type || 'application/octet-stream').split(';')[0];
    if (isMockMode) {
      const id = `vf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      return mockBackend.addSharedFile(currentSessionUserId, {
        id,
        channelId,
        serverId,
        name: file.name,
        mimeType,
        sizeBytes: file.size,
        kind,
      });
    }

    if (file.size <= 4 * 1024 * 1024) {
      const form = new FormData();
      form.append('channelId', channelId);
      form.append('file', file, file.name);
      return request<SharedFileItem>('/uploads/direct', { method: 'POST', body: form });
    }

    const presigned = await request<{
      fileId: string;
      uploadUrl: string;
      publicUrl: string;
    }>('/uploads/presign', {
      method: 'POST',
      body: JSON.stringify({ channelId, serverId, filename: file.name, mimeType, sizeBytes: file.size, kind }),
    });
    const uploadResponse = await fetch(presigned.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType },
      body: file,
    });
    if (!uploadResponse.ok) {
      throw new ApiError(uploadResponse.status, 'File upload failed');
    }
    const completed = await request<SharedFileItem>('/uploads/complete', {
      method: 'POST',
      body: JSON.stringify({ fileId: presigned.fileId }),
    });
    return { ...completed, fallbackUrl: completed.fallbackUrl || presigned.publicUrl };
  },

  async deleteSharedFile(fileId: string): Promise<void> {
    return isMockMode
      ? mockBackend.deleteSharedFile(currentSessionUserId, fileId)
      : request<void>(`/files/${fileId}`, { method: 'DELETE' });
  },

  async downloadSharedFile(fileId: string): Promise<Blob | null> {
    if (isMockMode) return null;
    try {
      return await request<Blob>(`/files/${encodeURIComponent(fileId)}/content`, {}, true, 'blob');
    } catch {
      return null;
    }
  },

  resetDemoData(): void {
    mockBackend.resetDemoData();
  },
};

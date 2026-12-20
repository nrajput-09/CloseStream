import { SlidingWindowRateLimiter } from '../../rateLimit';
import { sanitizePlainText } from '../../sanitize';
import type {
  AuditLogEntry,
  BadgeId,
  Channel,
  DMConversation,
  InviteExpiry,
  Server,
  User,
} from '../../../types';
import { createSeedDatabase, STITCH_ASSETS, type MockDbSchema } from '../seed';

function normalizeAssetUrl(url: string | undefined, replacement: string): string {
  if (!url) return replacement;
  if (/^https?:\/\/(lh3\.googleusercontent\.com|images\.unsplash\.com|cdn\.pixabay\.com|picsum\.photos)/i.test(url)) {
    return replacement;
  }
  return url;
}

function migrateLegacyAssets(db: MockDbSchema, fallback: MockDbSchema): MockDbSchema {
  const userAvatarMap = new Map(fallback.users.map((u) => [u.id, u.avatarUrl]));
  const users = db.users.map((u) => ({
    ...u,
    avatarUrl: normalizeAssetUrl(u.avatarUrl, userAvatarMap.get(u.id) || STITCH_ASSETS.avatarAarav),
    bannerUrl: u.bannerUrl ? normalizeAssetUrl(u.bannerUrl, STITCH_ASSETS.cinemaStill) : u.bannerUrl,
  }));
  const servers = db.servers.map((s) => ({
    ...s,
    iconUrl: s.iconUrl ? normalizeAssetUrl(s.iconUrl, STITCH_ASSETS.cinemaStill) : s.iconUrl,
    bannerUrl: s.bannerUrl ? normalizeAssetUrl(s.bannerUrl, STITCH_ASSETS.cinemaStill) : s.bannerUrl,
    customEmojis: (s.customEmojis || []).map((e) => ({
      ...e,
      imageUrl: normalizeAssetUrl(e.imageUrl, STITCH_ASSETS.cinemaStill),
    })),
  }));
  const watchParties = Object.fromEntries(
    Object.entries(db.watchParties || {}).map(([k, wp]) => [
      k,
      {
        ...wp,
        posterUrl: normalizeAssetUrl(wp.posterUrl, STITCH_ASSETS.cinemaStill),
      },
    ])
  );
  return { ...db, users, servers, watchParties };
}

export const DB_STORAGE_KEY = 'closestream_mock_db_v2';

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function makeInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (name.trim().slice(0, 2) || 'CS').toUpperCase();
}

export function makeAccessToken(userId: string): string {
  return `cs_mem_${userId}_${Math.random().toString(36).slice(2, 12)}`;
}

export function computeExpiryIso(expiry: InviteExpiry): string | null {
  const now = Date.now();
  switch (expiry) {
    case '1h':
      return new Date(now + 3_600_000).toISOString();
    case '24h':
      return new Date(now + 86_400_000).toISOString();
    case '7d':
      return new Date(now + 7 * 86_400_000).toISOString();
    default:
      return null;
  }
}

export class ApiError extends Error {
  status: number;
  detail: string;
  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export interface ServerAnalyticsSnapshot {
  serverId: string;
  totalMessages: number;
  messagesPerDay: Array<{ day: string; count: number }>;
  activityByHour: number[];
  topChannels: Array<{ channelId: string; name: string; count: number }>;
  memberCount: number;
  estimatedVoiceMinutes: number;
  watchPartyCount: number;
  totalEvents: number;
}

export class BackendContext {
  rateLimiter = new SlidingWindowRateLimiter();
  lastXpGainByUserServer = new Map<string, number>();

  loadDb(): MockDbSchema {
    try {
      const raw = localStorage.getItem(DB_STORAGE_KEY);
      if (!raw) {
        const seeded = createSeedDatabase();
        this.saveDb(seeded);
        return seeded;
      }
      const parsed = JSON.parse(raw) as Partial<MockDbSchema>;
      const fallback = createSeedDatabase();
      const merged: MockDbSchema = {
        ...fallback,
        ...parsed,
        threads: parsed.threads ?? fallback.threads,
        bookmarksByUser: parsed.bookmarksByUser ?? fallback.bookmarksByUser,
        scheduledMessages: parsed.scheduledMessages ?? [],
        reminders: parsed.reminders ?? [],
        events: parsed.events ?? fallback.events,
        soundboardClips: parsed.soundboardClips ?? fallback.soundboardClips,
        auditLogs: parsed.auditLogs ?? fallback.auditLogs,
        automodByServer: parsed.automodByServer ?? fallback.automodByServer,
        reports: parsed.reports ?? [],
        sessions: parsed.sessions ?? fallback.sessions,
        twoFactorByUser: parsed.twoFactorByUser ?? {},
        notesByChannel: parsed.notesByChannel ?? fallback.notesByChannel,
        todosByChannel: parsed.todosByChannel ?? fallback.todosByChannel,
        webhooks: parsed.webhooks ?? fallback.webhooks,
        recordingsByUser: parsed.recordingsByUser ?? {},
      };
      return migrateLegacyAssets(merged, fallback);
    } catch {
      const seeded = createSeedDatabase();
      this.saveDb(seeded);
      return seeded;
    }
  }

  saveDb(db: MockDbSchema): void {
    try {
      localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
    } catch {
      // ignore storage quota limits
    }
  }

  requireUser(db: MockDbSchema, userId: string | null): User {
    if (!userId) throw new ApiError(401, 'Authentication required');
    const user = db.users.find((u) => u.id === userId);
    if (!user) throw new ApiError(401, 'Session expired');
    return user;
  }

  appendAudit(
    db: MockDbSchema,
    serverId: string,
    actorId: string,
    action: string,
    details: string,
    targetId?: string
  ): AuditLogEntry {
    const entry: AuditLogEntry = {
      id: makeId('aud'),
      serverId,
      actorId,
      targetId,
      action,
      details: sanitizePlainText(details),
      createdAt: new Date().toISOString(),
    };
    db.auditLogs.unshift(entry);
    db.auditLogs = db.auditLogs.slice(0, 200);
    return entry;
  }

  findServerAndChannel(
    db: MockDbSchema,
    channelId: string
  ): { server?: Server; channel?: Channel; dm?: DMConversation } {
    for (const s of db.servers) {
      const ch = s.channels.find((c) => c.id === channelId);
      if (ch) return { server: s, channel: ch };
    }
    const dm = db.dmConversations.find((d) => d.id === channelId);
    if (dm) return { dm };
    return {};
  }

  grantBadgeInternal(user: User, badge: BadgeId): boolean {
    if (!user.badges) user.badges = [];
    if (user.badges.includes(badge)) return false;
    user.badges.push(badge);
    return true;
  }

  resetDemoData(): void {
    this.rateLimiter.clear();
    this.lastXpGainByUserServer.clear();
    const fresh = createSeedDatabase();
    this.saveDb(fresh);
  }
}

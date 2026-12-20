import { BUILTIN_AVATARS } from '../../builtinAvatars';
import { sanitizePlainText } from '../../sanitize';
import { createTwoFactorSetup, verifyTwoFactorCode } from '../../totp';
import { awardXpWithCooldown } from '../../xp';
import type { AuthResponse, BadgeId, PresenceStatus, User, UserSession } from '../../../types';
import { ApiError, BackendContext, makeAccessToken, makeId } from './helpers';

export function createAuthDomain(ctx: BackendContext) {
  return {
    async register(input: {
      username: string;
      displayName: string;
      email: string;
      password: string;
      avatarUrl?: string;
    }): Promise<AuthResponse> {
      const db = ctx.loadDb();
      const cleanEmail = input.email.trim().toLowerCase();
      const cleanUsername = input.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
      if (!cleanUsername) throw new ApiError(400, 'Username must contain letters or numbers');
      if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        throw new ApiError(409, 'An account with this email already exists');
      }
      if (db.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
        throw new ApiError(409, 'That username is already taken');
      }

      const fallbackAvatar =
        BUILTIN_AVATARS[db.users.length % BUILTIN_AVATARS.length]?.url ||
        db.users[0]?.avatarUrl ||
        '';

      const user: User = {
        id: makeId('usr'),
        username: cleanUsername,
        displayName: sanitizePlainText(input.displayName) || cleanUsername,
        email: cleanEmail,
        avatarUrl: input.avatarUrl || fallbackAvatar,
        bio: 'New to CloseStream.',
        badges: [],
        xpByServer: { 'srv-weekend-crew': 25 },
        presence: 'online',
        customStatus: 'Available',
        nameColor: 'amber',
        createdAt: new Date().toISOString(),
      };

      db.users.push(user);
      db.credentials[cleanEmail] = input.password;
      db.activeSessionUserId = user.id;
      db.sessions.unshift({
        id: makeId('sess'),
        userId: user.id,
        device: 'Current Browser Session',
        browser: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 32) : 'Web Browser',
        location: 'Local Preview',
        lastSeenAt: new Date().toISOString(),
        current: true,
      });

      const wc = db.servers.find((s) => s.id === 'srv-weekend-crew');
      if (wc) {
        wc.members.push({
          userId: user.id,
          serverId: wc.id,
          roleIds: [],
          joinedAt: new Date().toISOString(),
        });
      }

      ctx.saveDb(db);
      return { accessToken: makeAccessToken(user.id), user };
    },

    async login(input: { email: string; password: string }): Promise<AuthResponse> {
      const db = ctx.loadDb();
      const cleanEmail = input.email.trim().toLowerCase();
      const expected = db.credentials[cleanEmail];
      const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);

      if (!user || !expected || expected !== input.password) {
        throw new ApiError(401, 'Invalid email or password');
      }

      const twoFa = db.twoFactorByUser[user.id];
      if (twoFa && twoFa.enabled) {
        return {
          accessToken: '',
          user,
          requires2FA: true,
          pending2FAUserId: user.id,
          pendingToken: makeId('p2fa'),
        };
      }

      user.presence = 'online';
      db.activeSessionUserId = user.id;
      ctx.saveDb(db);
      return { accessToken: makeAccessToken(user.id), user };
    },

    async verifyLoginTwoFactor(userId: string, code: string, _pendingToken?: string): Promise<AuthResponse> {
      const db = ctx.loadDb();
      const user = db.users.find((u) => u.id === userId);
      const twoFa = db.twoFactorByUser[userId];
      if (!user || !twoFa || !twoFa.enabled) {
        throw new ApiError(400, 'Two-factor verification is not active');
      }
      const res = verifyTwoFactorCode(twoFa, code, user.email);
      if (!res.valid) {
        throw new ApiError(401, 'Invalid authenticator or recovery code');
      }
      if (res.usedRecoveryCode) {
        twoFa.recoveryCodes = twoFa.recoveryCodes.filter((c) => c !== res.usedRecoveryCode);
      }
      user.presence = 'online';
      db.activeSessionUserId = user.id;
      ctx.saveDb(db);
      return { accessToken: makeAccessToken(user.id), user };
    },

    async getTwoFactorStatus(sessionUserId: string | null): Promise<{ enabled: boolean; recoveryRemaining: number }> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const cfg = db.twoFactorByUser[user.id];
      return {
        enabled: Boolean(cfg?.enabled),
        recoveryRemaining: cfg?.recoveryCodes.length ?? 0,
      };
    },

    async beginTwoFactorSetup(sessionUserId: string | null): Promise<{
      secret: string;
      otpauthUri: string;
      recoveryCodes: string[];
    }> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const setup = createTwoFactorSetup(user.email);
      db.twoFactorByUser[user.id] = {
        enabled: false,
        secret: setup.secret,
        recoveryCodes: setup.recoveryCodes,
      };
      ctx.saveDb(db);
      return setup;
    },

    async enableTwoFactor(sessionUserId: string | null, code: string): Promise<{ enabled: boolean; recoveryCodes: string[] }> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const cfg = db.twoFactorByUser[user.id];
      if (!cfg) throw new ApiError(400, 'Start 2FA setup first');
      const res = verifyTwoFactorCode(cfg, code, user.email);
      if (!res.valid) throw new ApiError(400, 'Verification code did not match');
      cfg.enabled = true;
      ctx.saveDb(db);
      return { enabled: true, recoveryCodes: cfg.recoveryCodes };
    },

    async disableTwoFactor(
      sessionUserId: string | null,
      reauth?: { password?: string; code?: string }
    ): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const cfg = db.twoFactorByUser[user.id];
      if (cfg?.enabled) {
        const pwOk = Boolean(reauth?.password && db.credentials[user.email] === reauth.password);
        const codeOk = Boolean(reauth?.code && verifyTwoFactorCode(cfg, reauth.code, user.email).valid);
        if (!pwOk && !codeOk) {
          throw new ApiError(401, 'Enter your current password or a valid 2FA/recovery code');
        }
      }
      delete db.twoFactorByUser[user.id];
      ctx.saveDb(db);
    },

    async listSessions(sessionUserId: string | null): Promise<UserSession[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      return db.sessions.filter((s) => s.userId === user.id);
    },

    async revokeSession(sessionUserId: string | null, sessionId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      db.sessions = db.sessions.filter((s) => !(s.userId === user.id && s.id === sessionId));
      ctx.saveDb(db);
    },

    async revokeAllOtherSessions(sessionUserId: string | null): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      db.sessions = db.sessions.filter((s) => s.userId !== user.id || s.current);
      ctx.saveDb(db);
    },

    async refresh(): Promise<AuthResponse> {
      const db = ctx.loadDb();
      if (!db.activeSessionUserId) {
        throw new ApiError(401, 'No active session');
      }
      const user = ctx.requireUser(db, db.activeSessionUserId);
      return { accessToken: makeAccessToken(user.id), user };
    },

    async logout(): Promise<void> {
      const db = ctx.loadDb();
      db.activeSessionUserId = null;
      ctx.saveDb(db);
    },

    async forgotPassword(email: string): Promise<{ detail: string; previewToken?: string }> {
      const db = ctx.loadDb();
      const cleanEmail = email.trim().toLowerCase();
      const exists = db.users.some((u) => u.email.toLowerCase() === cleanEmail);
      if (!exists) {
        return { detail: 'If that email exists, a reset link has been sent.' };
      }
      const token = makeId('rst');
      db.resetTokens[token] = {
        email: cleanEmail,
        expiresAt: Date.now() + 15 * 60_000,
      };
      ctx.saveDb(db);
      return {
        detail: 'Reset instructions sent. Use the one-time token below in demo mode.',
        previewToken: token,
      };
    },

    async resetPassword(token: string, newPassword: string): Promise<{ detail: string }> {
      const db = ctx.loadDb();
      const entry = db.resetTokens[token];
      if (!entry || entry.expiresAt < Date.now()) {
        throw new ApiError(400, 'Reset token is invalid or expired');
      }
      db.credentials[entry.email] = newPassword;
      delete db.resetTokens[token];
      ctx.saveDb(db);
      return { detail: 'Password updated successfully' };
    },

    async getMe(sessionUserId: string | null): Promise<User> {
      const db = ctx.loadDb();
      return ctx.requireUser(db, sessionUserId);
    },

    async updateMe(
      sessionUserId: string | null,
      patch: {
        displayName?: string;
        avatarUrl?: string;
        bannerUrl?: string;
        bio?: string;
        pronouns?: string;
        presence?: PresenceStatus;
        customStatus?: string;
        richPresence?: string;
      }
    ): Promise<User> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      if (patch.displayName !== undefined) {
        const clean = sanitizePlainText(patch.displayName);
        if (clean) user.displayName = clean;
      }
      if (patch.avatarUrl !== undefined) user.avatarUrl = patch.avatarUrl;
      if (patch.bannerUrl !== undefined) user.bannerUrl = patch.bannerUrl;
      if (patch.bio !== undefined) user.bio = sanitizePlainText(patch.bio).slice(0, 240);
      if (patch.pronouns !== undefined) user.pronouns = sanitizePlainText(patch.pronouns).slice(0, 32);
      if (patch.presence !== undefined) user.presence = patch.presence;
      if (patch.customStatus !== undefined) user.customStatus = sanitizePlainText(patch.customStatus);
      if (patch.richPresence !== undefined) user.richPresence = sanitizePlainText(patch.richPresence);
      ctx.saveDb(db);
      return user;
    },

    async awardXp(
      sessionUserId: string | null,
      serverId: string,
      amount: number,
      cooldownMs = 15_000
    ): Promise<{ awarded: boolean; xp: number; leveledUp: boolean; newLevel: number }> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server || server.xpEnabled === false) {
        return { awarded: false, xp: user.xpByServer?.[serverId] || 0, leveledUp: false, newLevel: 1 };
      }
      const key = `${user.id}:${serverId}`;
      const lastMs = ctx.lastXpGainByUserServer.get(key) || 0;
      const current = user.xpByServer?.[serverId] || 0;
      const res = awardXpWithCooldown(current, lastMs, amount, cooldownMs);
      if (res.awarded) {
        if (!user.xpByServer) user.xpByServer = {};
        user.xpByServer[serverId] = res.nextXp;
        ctx.lastXpGainByUserServer.set(key, res.nextGainMs);
        ctx.saveDb(db);
      }
      return {
        awarded: res.awarded,
        xp: res.nextXp,
        leveledUp: res.leveledUp,
        newLevel: res.newLevel,
      };
    },

    async unlockBadge(sessionUserId: string | null, badge: BadgeId): Promise<{ unlocked: boolean; badges: BadgeId[] }> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const unlocked = ctx.grantBadgeInternal(user, badge);
      if (unlocked) ctx.saveDb(db);
      return { unlocked, badges: user.badges || [] };
    },

    async changePassword(
      sessionUserId: string | null,
      currentPassword: string,
      newPassword: string
    ): Promise<{ detail: string }> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      if (db.credentials[user.email] !== currentPassword) {
        throw new ApiError(400, 'Current password is incorrect');
      }
      db.credentials[user.email] = newPassword;
      ctx.saveDb(db);
      return { detail: 'Password updated' };
    },

    async deleteAccount(sessionUserId: string | null, password: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      if (db.credentials[user.email] !== password) {
        throw new ApiError(400, 'Password verification failed');
      }
      db.users = db.users.filter((u) => u.id !== user.id);
      delete db.credentials[user.email];
      db.activeSessionUserId = null;
      for (const s of db.servers) {
        s.members = s.members.filter((m) => m.userId !== user.id);
      }
      ctx.saveDb(db);
    },

    async listKnownUsers(sessionUserId: string | null): Promise<User[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      return db.users;
    },
  };
}

import {
  ALL_PERMISSIONS,
  can,
  DEFAULT_MEMBER_PERMISSIONS,
  Permission,
} from '../../permissions';
import { sanitizePlainText } from '../../sanitize';
import type {
  Channel,
  ChannelPermissionOverride,
  ChannelType,
  CustomEmoji,
  Invite,
  InviteExpiry,
  Role,
  Server,
} from '../../../types';
import {
  ApiError,
  BackendContext,
  computeExpiryIso,
  makeId,
  makeInitials,
} from './helpers';

export function createServersDomain(ctx: BackendContext) {
  return {
    async listServers(sessionUserId: string | null): Promise<Server[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      return db.servers.filter((s) => s.members.some((m) => m.userId === user.id));
    },

    async listPublicServers(sessionUserId: string | null): Promise<Server[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      return db.servers.filter((s) => s.isPublic !== false);
    },

    async joinPublicServer(sessionUserId: string | null, serverId: string): Promise<Server> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (server.isPublic === false) throw new ApiError(403, 'This server requires an invite code');
      if ((server.bans || []).some((b) => b.userId === user.id)) {
        throw new ApiError(403, 'You are banned from this server');
      }
      if (!server.members.some((m) => m.userId === user.id)) {
        server.members.push({
          userId: user.id,
          serverId: server.id,
          roleIds: [],
          joinedAt: new Date().toISOString(),
        });
        ctx.appendAudit(db, server.id, user.id, 'MEMBER_JOINED_PUBLIC', `${user.displayName} joined via Discovery`);
        const welcomeChId = server.welcomeConfig?.welcomeChannelId || server.channels.find((c) => c.type === 'text')?.id;
        if (welcomeChId) {
          const list = db.messagesByChannel[welcomeChId] || [];
          list.push({
            id: makeId('msg'),
            channelId: welcomeChId,
            authorId: server.ownerId,
            content: `Welcome to **${server.name}**, @${user.username}.`,
            createdAt: new Date().toISOString(),
            attachments: [],
            reactions: [{ emoji: '👋', userIds: [server.ownerId] }],
            pinned: false,
            mentions: [user.username],
          });
          db.messagesByChannel[welcomeChId] = list;
        }
      }
      ctx.saveDb(db);
      return server;
    },

    async acceptServerOnboarding(
      sessionUserId: string | null,
      serverId: string,
      roleIds: string[]
    ): Promise<Server> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!server.acceptedRulesUserIds) server.acceptedRulesUserIds = [];
      if (!server.acceptedRulesUserIds.includes(user.id)) {
        server.acceptedRulesUserIds.push(user.id);
      }
      const member = server.members.find((m) => m.userId === user.id);
      if (member && server.welcomeConfig?.pickableRoleIds) {
        const allowedPickable = new Set(server.welcomeConfig.pickableRoleIds);
        const preserved = member.roleIds.filter((r) => !allowedPickable.has(r));
        const picked = roleIds.filter((r) => allowedPickable.has(r));
        member.roleIds = Array.from(new Set([...preserved, ...picked]));
      }
      ctx.saveDb(db);
      return server;
    },

    async boostServer(sessionUserId: string | null, serverId: string): Promise<Server> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!server.boosters) server.boosters = [];
      if (!server.boosters.includes(user.id)) {
        server.boosters.push(user.id);
        server.boostCount = (server.boostCount || 0) + 1;
        ctx.grantBadgeInternal(user, 'cinema-patron');
        ctx.appendAudit(db, server.id, user.id, 'SERVER_BOOSTED', `${user.displayName} boosted the server`);
      }
      ctx.saveDb(db);
      return server;
    },

    async addCustomEmoji(
      sessionUserId: string | null,
      serverId: string,
      input: { name: string; imageUrl: string }
    ): Promise<CustomEmoji> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_EMOJIS)) {
        throw new ApiError(403, 'Missing MANAGE_EMOJIS permission');
      }
      const cleanName = input.name.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
      if (!cleanName) throw new ApiError(400, 'Emoji name must use letters or numbers');
      const maxSlots = (server.boostCount || 0) >= 2 ? 20 : 8;
      const current = server.customEmojis || [];
      if (current.length >= maxSlots) {
        throw new ApiError(400, `Emoji slot limit (${maxSlots}) reached. Boost server to unlock more.`);
      }
      const emoji: CustomEmoji = {
        id: makeId('ce'),
        serverId,
        name: cleanName,
        imageUrl: input.imageUrl,
        uploadedBy: user.id,
      };
      server.customEmojis = [...current, emoji];
      ctx.appendAudit(db, serverId, user.id, 'EMOJI_ADDED', `Added custom emoji :${cleanName}:`);
      ctx.saveDb(db);
      return emoji;
    },

    async deleteCustomEmoji(sessionUserId: string | null, serverId: string, emojiId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_EMOJIS)) {
        throw new ApiError(403, 'Missing MANAGE_EMOJIS permission');
      }
      server.customEmojis = (server.customEmojis || []).filter((e) => e.id !== emojiId);
      ctx.saveDb(db);
    },

    async createServer(
      sessionUserId: string | null,
      input: { name: string; iconUrl?: string; description?: string; isPublic?: boolean }
    ): Promise<Server> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const cleanName = sanitizePlainText(input.name);
      if (!cleanName) throw new ApiError(400, 'Server name is required');

      const serverId = makeId('srv');
      const ownerRoleId = makeId('role');
      const everyoneRoleId = makeId('role');
      const generalId = makeId('ch');
      const voiceId = makeId('ch');
      const allPerms = ALL_PERMISSIONS.reduce((acc, p) => acc | p, 0);

      const server: Server = {
        id: serverId,
        name: cleanName,
        initials: makeInitials(cleanName),
        iconUrl: input.iconUrl,
        description: sanitizePlainText(input.description || '') || `Private space for ${cleanName}`,
        category: 'Friends',
        tags: ['friends', 'watch-party'],
        isPublic: input.isPublic ?? false,
        xpEnabled: true,
        boostCount: 0,
        boosters: [],
        ownerId: user.id,
        collapsedCategories: [],
        customEmojis: [],
        acceptedRulesUserIds: [user.id],
        roles: [
          {
            id: ownerRoleId,
            serverId,
            name: 'Owner',
            color: '#FFB347',
            permissions: allPerms,
            position: 1,
            isOwner: true,
          },
          {
            id: everyoneRoleId,
            serverId,
            name: '@everyone',
            color: '#B8A9C9',
            permissions: DEFAULT_MEMBER_PERMISSIONS,
            position: 0,
            isDefault: true,
          },
        ],
        channels: [
          {
            id: generalId,
            serverId,
            name: 'general',
            type: 'text',
            categoryId: makeId('cat'),
            categoryName: 'TEXT CHANNELS',
            topic: `Welcome to ${cleanName}`,
            position: 0,
            unreadCount: 0,
            mentionCount: 0,
            overrides: [],
          },
          {
            id: voiceId,
            serverId,
            name: 'Voice room',
            type: 'voice',
            categoryId: makeId('cat'),
            categoryName: 'VOICE ROOMS',
            topic: 'Voice and synced watch party room',
            position: 0,
            unreadCount: 0,
            mentionCount: 0,
            overrides: [],
          },
        ],
        members: [
          {
            userId: user.id,
            serverId,
            roleIds: [ownerRoleId],
            joinedAt: new Date().toISOString(),
          },
        ],
        bans: [],
        invites: [
          {
            code: `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4) || 'room'}-${Math.floor(1000 + Math.random() * 8999)}`,
            serverId,
            createdBy: user.id,
            createdAt: new Date().toISOString(),
            expiresAt: computeExpiryIso('24h'),
            expiresLabel: '24h',
            maxUses: 10,
            uses: 0,
          },
        ],
      };

      db.servers.push(server);
      db.messagesByChannel[generalId] = [];
      ctx.saveDb(db);
      return server;
    },

    async updateServer(
      sessionUserId: string | null,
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
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');

      const needsManage =
        patch.name !== undefined ||
        patch.iconUrl !== undefined ||
        patch.bannerUrl !== undefined ||
        patch.description !== undefined ||
        patch.isPublic !== undefined ||
        patch.xpEnabled !== undefined ||
        patch.welcomeConfig !== undefined;

      if (needsManage && !can(user, server, null, Permission.MANAGE_SERVER)) {
        throw new ApiError(403, 'You lack MANAGE_SERVER permission');
      }

      if (patch.name !== undefined) {
        const clean = sanitizePlainText(patch.name);
        if (!clean) throw new ApiError(400, 'Server name cannot be empty');
        server.name = clean;
        server.initials = makeInitials(clean);
      }
      if (patch.iconUrl !== undefined) server.iconUrl = patch.iconUrl || undefined;
      if (patch.bannerUrl !== undefined) server.bannerUrl = patch.bannerUrl || undefined;
      if (patch.description !== undefined) server.description = sanitizePlainText(patch.description);
      if (patch.isPublic !== undefined) server.isPublic = patch.isPublic;
      if (patch.xpEnabled !== undefined) server.xpEnabled = patch.xpEnabled;
      if (patch.welcomeConfig !== undefined) server.welcomeConfig = patch.welcomeConfig;
      if (patch.collapsedCategories !== undefined) {
        server.collapsedCategories = patch.collapsedCategories;
      }

      if (needsManage) {
        ctx.appendAudit(db, server.id, user.id, 'SERVER_UPDATED', `Updated server settings for ${server.name}`);
      }
      ctx.saveDb(db);
      return server;
    },

    async deleteServer(sessionUserId: string | null, serverId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (server.ownerId !== user.id) {
        throw new ApiError(403, 'Only the server owner can delete this server');
      }
      db.servers = db.servers.filter((s) => s.id !== serverId);
      for (const ch of server.channels) {
        delete db.messagesByChannel[ch.id];
      }
      ctx.saveDb(db);
    },

    async createInvite(
      sessionUserId: string | null,
      serverId: string,
      input: { expiresIn: InviteExpiry; maxUses: number | null }
    ): Promise<Invite> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_SERVER)) {
        throw new ApiError(403, 'Missing permission to create invites');
      }

      const invite: Invite = {
        code: `${server.initials.toLowerCase()}-${Math.random().toString(36).slice(2, 6)}`,
        serverId,
        createdBy: user.id,
        createdAt: new Date().toISOString(),
        expiresAt: computeExpiryIso(input.expiresIn),
        expiresLabel: input.expiresIn,
        maxUses: input.maxUses,
        uses: 0,
      };
      server.invites.unshift(invite);
      ctx.appendAudit(db, serverId, user.id, 'INVITE_CREATED', `Created invite ${invite.code}`, invite.code);
      ctx.saveDb(db);
      return invite;
    },

    async revokeInvite(sessionUserId: string | null, serverId: string, code: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_SERVER)) {
        throw new ApiError(403, 'Missing permission to revoke invites');
      }
      server.invites = server.invites.filter((i) => i.code !== code);
      ctx.appendAudit(db, serverId, user.id, 'INVITE_REVOKED', `Revoked invite ${code}`, code);
      ctx.saveDb(db);
    },

    async joinServerByCode(sessionUserId: string | null, rawCode: string): Promise<Server> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const code = rawCode.split('/').filter(Boolean).pop()?.trim() || rawCode.trim();
      const server = db.servers.find((s) =>
        s.invites.some((inv) => inv.code.toLowerCase() === code.toLowerCase())
      );
      if (!server) throw new ApiError(404, 'Invite code not found');

      if ((server.bans || []).some((b) => b.userId === user.id)) {
        throw new ApiError(403, 'You are banned from this server');
      }

      const invite = server.invites.find((i) => i.code.toLowerCase() === code.toLowerCase())!;
      if (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now()) {
        throw new ApiError(410, 'This invite has expired');
      }
      if (invite.maxUses !== null && invite.uses >= invite.maxUses) {
        throw new ApiError(410, 'This invite has reached its max uses');
      }

      if (!server.members.some((m) => m.userId === user.id)) {
        server.members.push({
          userId: user.id,
          serverId: server.id,
          roleIds: [],
          joinedAt: new Date().toISOString(),
        });
        invite.uses += 1;
      }

      ctx.saveDb(db);
      return server;
    },

    async removeMember(sessionUserId: string | null, serverId: string, targetUserId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');

      const isSelf = targetUserId === user.id;
      if (!isSelf && !can(user, server, null, Permission.MODERATE_MEMBERS) && !can(user, server, null, Permission.MANAGE_SERVER)) {
        throw new ApiError(403, 'Missing permission to kick members');
      }
      if (targetUserId === server.ownerId) {
        throw new ApiError(400, 'Owner cannot leave or be kicked; delete the server instead');
      }
      server.members = server.members.filter((m) => m.userId !== targetUserId);
      if (!isSelf) {
        ctx.appendAudit(db, serverId, user.id, 'MEMBER_KICKED', `Kicked member ${targetUserId}`, targetUserId);
      }
      ctx.saveDb(db);
    },

    async setMemberNickname(
      sessionUserId: string | null,
      serverId: string,
      nickname: string
    ): Promise<Server> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      const member = server.members.find((m) => m.userId === user.id);
      if (!member) throw new ApiError(403, 'Not a member of this server');
      member.nickname = sanitizePlainText(nickname).slice(0, 36) || undefined;
      ctx.saveDb(db);
      return server;
    },

    async createChannel(
      sessionUserId: string | null,
      serverId: string,
      input: { name: string; type: ChannelType; categoryName?: string; topic?: string }
    ): Promise<Channel> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_CHANNELS)) {
        throw new ApiError(403, 'Missing MANAGE_CHANNELS permission');
      }

      const cleanName =
        input.type === 'text'
          ? sanitizePlainText(input.name)
              .toLowerCase()
              .replace(/\s+/g, '-')
              .replace(/[^a-z0-9-_]/g, '') || 'new-channel'
          : sanitizePlainText(input.name) || (input.type === 'stage' ? 'Stage room' : 'Voice room');

      const categoryName =
        input.categoryName ||
        (input.type === 'text' ? 'TEXT CHANNELS' : 'VOICE ROOMS');
      const existingCat = server.channels.find((c) => c.categoryName === categoryName);
      const categoryId = existingCat?.categoryId || makeId('cat');
      const sameCatCount = server.channels.filter((c) => c.categoryId === categoryId).length;

      const channel: Channel = {
        id: makeId('ch'),
        serverId,
        name: cleanName,
        type: input.type,
        categoryId,
        categoryName,
        topic: sanitizePlainText(input.topic || '') || `${cleanName} channel`,
        position: sameCatCount,
        unreadCount: 0,
        mentionCount: 0,
        slowModeSec: 0,
        locked: false,
        overrides: [],
      };

      server.channels.push(channel);
      db.messagesByChannel[channel.id] = [];
      ctx.appendAudit(db, serverId, user.id, 'CHANNEL_CREATED', `Created ${input.type} channel ${cleanName}`, channel.id);
      ctx.saveDb(db);
      return channel;
    },

    async updateChannel(
      sessionUserId: string | null,
      channelId: string,
      patch: { name?: string; topic?: string; position?: number; slowModeSec?: number; locked?: boolean }
    ): Promise<Channel> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const { server, channel } = ctx.findServerAndChannel(db, channelId);
      if (!server || !channel) throw new ApiError(404, 'Channel not found');
      if (!can(user, server, channel, Permission.MANAGE_CHANNELS)) {
        throw new ApiError(403, 'Missing MANAGE_CHANNELS permission');
      }

      if (patch.name !== undefined) {
        const clean = sanitizePlainText(patch.name);
        if (clean) {
          channel.name =
            channel.type === 'text'
              ? clean.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-_]/g, '')
              : clean;
        }
      }
      if (patch.topic !== undefined) channel.topic = sanitizePlainText(patch.topic);
      if (patch.position !== undefined) channel.position = patch.position;
      if (patch.slowModeSec !== undefined) channel.slowModeSec = Math.max(0, patch.slowModeSec);
      if (patch.locked !== undefined) channel.locked = patch.locked;

      ctx.appendAudit(db, server.id, user.id, 'CHANNEL_UPDATED', `Updated #${channel.name}`, channel.id);
      ctx.saveDb(db);
      return channel;
    },

    async reorderChannels(sessionUserId: string | null, serverId: string, orderedIds: string[]): Promise<Channel[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_CHANNELS)) {
        throw new ApiError(403, 'Missing MANAGE_CHANNELS permission');
      }

      orderedIds.forEach((id, idx) => {
        const ch = server.channels.find((c) => c.id === id);
        if (ch) ch.position = idx;
      });
      server.channels.sort((a, b) => a.position - b.position);
      ctx.saveDb(db);
      return server.channels;
    },

    async deleteChannel(sessionUserId: string | null, channelId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const { server, channel } = ctx.findServerAndChannel(db, channelId);
      if (!server || !channel) throw new ApiError(404, 'Channel not found');
      if (!can(user, server, channel, Permission.MANAGE_CHANNELS)) {
        throw new ApiError(403, 'Missing MANAGE_CHANNELS permission');
      }
      server.channels = server.channels.filter((c) => c.id !== channelId);
      delete db.messagesByChannel[channelId];
      ctx.appendAudit(db, server.id, user.id, 'CHANNEL_DELETED', `Deleted channel ${channel.name}`, channelId);
      ctx.saveDb(db);
    },

    async updateChannelOverrides(
      sessionUserId: string | null,
      channelId: string,
      overrides: ChannelPermissionOverride[]
    ): Promise<Channel> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const { server, channel } = ctx.findServerAndChannel(db, channelId);
      if (!server || !channel) throw new ApiError(404, 'Channel not found');
      if (!can(user, server, channel, Permission.MANAGE_ROLES)) {
        throw new ApiError(403, 'Missing MANAGE_ROLES permission');
      }
      channel.overrides = overrides;
      ctx.saveDb(db);
      return channel;
    },

    async createRole(
      sessionUserId: string | null,
      serverId: string,
      input: { name: string; color: string; permissions: number }
    ): Promise<Role> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_ROLES)) {
        throw new ApiError(403, 'Missing MANAGE_ROLES permission');
      }
      const role: Role = {
        id: makeId('role'),
        serverId,
        name: sanitizePlainText(input.name) || 'New Role',
        color: input.color || '#FFB347',
        permissions: input.permissions,
        position: server.roles.length,
      };
      server.roles.push(role);
      ctx.appendAudit(db, serverId, user.id, 'ROLE_CREATED', `Created role ${role.name}`, role.id);
      ctx.saveDb(db);
      return role;
    },

    async updateRole(
      sessionUserId: string | null,
      serverId: string,
      roleId: string,
      patch: { name?: string; color?: string; permissions?: number }
    ): Promise<Role> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_ROLES)) {
        throw new ApiError(403, 'Missing MANAGE_ROLES permission');
      }
      const role = server.roles.find((r) => r.id === roleId);
      if (!role) throw new ApiError(404, 'Role not found');
      if (patch.name !== undefined && !role.isDefault) {
        role.name = sanitizePlainText(patch.name) || role.name;
      }
      if (patch.color !== undefined) role.color = patch.color;
      if (patch.permissions !== undefined) role.permissions = patch.permissions;
      ctx.appendAudit(db, serverId, user.id, 'ROLE_UPDATED', `Updated permissions for ${role.name}`, role.id);
      ctx.saveDb(db);
      return role;
    },

    async deleteRole(sessionUserId: string | null, serverId: string, roleId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_ROLES)) {
        throw new ApiError(403, 'Missing MANAGE_ROLES permission');
      }
      const role = server.roles.find((r) => r.id === roleId);
      if (!role || role.isDefault || role.isOwner) {
        throw new ApiError(400, 'Cannot delete built-in roles');
      }
      server.roles = server.roles.filter((r) => r.id !== roleId);
      for (const m of server.members) {
        m.roleIds = m.roleIds.filter((id) => id !== roleId);
      }
      ctx.appendAudit(db, serverId, user.id, 'ROLE_DELETED', `Deleted role ${role.name}`, roleId);
      ctx.saveDb(db);
    },

    async assignMemberRoles(
      sessionUserId: string | null,
      serverId: string,
      targetUserId: string,
      roleIds: string[]
    ): Promise<Server> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_ROLES)) {
        throw new ApiError(403, 'Missing MANAGE_ROLES permission');
      }
      const member = server.members.find((m) => m.userId === targetUserId);
      if (!member) throw new ApiError(404, 'Member not found');
      member.roleIds = roleIds;
      ctx.appendAudit(db, serverId, user.id, 'MEMBER_ROLES_UPDATED', `Updated roles for ${targetUserId}`, targetUserId);
      ctx.saveDb(db);
      return server;
    },
  };
}

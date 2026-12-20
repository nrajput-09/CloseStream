import { sanitizePlainText } from '../../sanitize';
import type { DMConversation, FriendRequest, FriendsSnapshot } from '../../../types';
import { ApiError, BackendContext, makeId } from './helpers';

export function createSocialDomain(ctx: BackendContext) {
  return {
    async getFriends(sessionUserId: string | null): Promise<FriendsSnapshot> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      return {
        friendIds: db.friends,
        requests: db.friendRequests.filter((r) => r.fromUserId === user.id || r.toUserId === user.id),
        blockedIds: db.blockedIds,
      };
    },

    async sendFriendRequest(sessionUserId: string | null, username: string): Promise<FriendRequest> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const clean = username.trim().replace(/^@/, '').toLowerCase();
      let target = db.users.find((u) => u.username.toLowerCase() === clean);

      if (!target) {
        if (!clean) throw new ApiError(400, 'Please enter a username');
        target = {
          id: makeId('usr'),
          username: clean,
          displayName: clean
            .split(/[._-]/)
            .filter(Boolean)
            .map((p) => p[0].toUpperCase() + p.slice(1))
            .join(' '),
          email: `${clean}@closestream.app`,
          avatarUrl: db.users[1]?.avatarUrl ?? user.avatarUrl,
          presence: 'online',
          customStatus: 'Available',
          nameColor: 'amber',
          createdAt: new Date().toISOString(),
        };
        db.users.push(target);
      }

      if (target.id === user.id) throw new ApiError(400, 'You cannot send a friend request to yourself');
      if (db.friends.includes(target.id)) throw new ApiError(409, `${target.displayName} is already your friend`);
      if (
        db.friendRequests.some(
          (r) =>
            (r.fromUserId === user.id && r.toUserId === target!.id) ||
            (r.fromUserId === target!.id && r.toUserId === user.id)
        )
      ) {
        throw new ApiError(409, 'A friend request is already pending');
      }

      const req: FriendRequest = {
        id: makeId('freq'),
        fromUserId: user.id,
        toUserId: target.id,
        createdAt: new Date().toISOString(),
      };
      db.friendRequests.unshift(req);
      ctx.saveDb(db);
      return req;
    },

    async acceptFriendRequest(sessionUserId: string | null, reqId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const req = db.friendRequests.find((r) => r.id === reqId);
      if (!req) throw new ApiError(404, 'Friend request not found');
      const otherId = req.fromUserId === user.id ? req.toUserId : req.fromUserId;
      if (!db.friends.includes(otherId)) db.friends.push(otherId);
      db.friendRequests = db.friendRequests.filter((r) => r.id !== reqId);
      ctx.saveDb(db);
    },

    async deleteFriendOrRequest(sessionUserId: string | null, id: string): Promise<void> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      db.friendRequests = db.friendRequests.filter((r) => r.id !== id);
      db.friends = db.friends.filter((fid) => fid !== id);
      ctx.saveDb(db);
    },

    async toggleBlockUser(
      sessionUserId: string | null,
      targetId: string,
      unblock?: boolean
    ): Promise<{ blocked: boolean }> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      const currentlyBlocked = db.blockedIds.includes(targetId);
      const nextBlocked = unblock !== undefined ? !unblock : !currentlyBlocked;

      if (nextBlocked && !currentlyBlocked) {
        db.blockedIds.push(targetId);
        db.friends = db.friends.filter((id) => id !== targetId);
      } else if (!nextBlocked) {
        db.blockedIds = db.blockedIds.filter((id) => id !== targetId);
      }
      ctx.saveDb(db);
      return { blocked: nextBlocked };
    },

    async getDMs(sessionUserId: string | null): Promise<DMConversation[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      return db.dmConversations.filter((d) => d.participantIds.includes(user.id));
    },

    async getOrCreateDM(sessionUserId: string | null, recipientId: string): Promise<DMConversation> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const existing = db.dmConversations.find(
        (d) => !d.isGroup && d.participantIds.includes(user.id) && d.participantIds.includes(recipientId)
      );
      if (existing) return existing;

      const conv: DMConversation = {
        id: `dm-${recipientId}`,
        participantIds: [user.id, recipientId],
        lastMessageAt: new Date().toISOString(),
        unreadCount: 0,
        readBy: {},
      };
      db.dmConversations.unshift(conv);
      if (!db.messagesByChannel[conv.id]) db.messagesByChannel[conv.id] = [];
      ctx.saveDb(db);
      return conv;
    },

    async createGroupDM(
      sessionUserId: string | null,
      input: { name: string; participantIds: string[]; iconUrl?: string }
    ): Promise<DMConversation> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const uniqueIds = Array.from(new Set([user.id, ...input.participantIds])).slice(0, 10);
      if (uniqueIds.length < 2) throw new ApiError(400, 'Pick at least one friend for a group DM');

      const conv: DMConversation = {
        id: makeId('gdm'),
        isGroup: true,
        name: sanitizePlainText(input.name) || 'Group chat',
        iconUrl: input.iconUrl,
        ownerId: user.id,
        participantIds: uniqueIds,
        lastMessageAt: new Date().toISOString(),
        unreadCount: 0,
        readBy: {},
      };
      db.dmConversations.unshift(conv);
      db.messagesByChannel[conv.id] = [
        {
          id: makeId('msg'),
          channelId: conv.id,
          authorId: user.id,
          content: `Created group chat **${conv.name}** (${uniqueIds.length} friends).`,
          createdAt: new Date().toISOString(),
          attachments: [],
          reactions: [],
          pinned: false,
          mentions: [],
        },
      ];
      ctx.saveDb(db);
      return conv;
    },

    async updateGroupDM(
      sessionUserId: string | null,
      conversationId: string,
      patch: { name?: string; addUserId?: string; removeUserId?: string; leave?: boolean }
    ): Promise<DMConversation | null> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const conv = db.dmConversations.find((d) => d.id === conversationId && d.isGroup);
      if (!conv) throw new ApiError(404, 'Group DM not found');
      if (patch.name !== undefined) conv.name = sanitizePlainText(patch.name) || conv.name;
      if (patch.addUserId && !conv.participantIds.includes(patch.addUserId)) {
        if (conv.participantIds.length >= 10) throw new ApiError(400, 'Group DMs support up to 10 friends');
        conv.participantIds.push(patch.addUserId);
      }
      if (patch.removeUserId) {
        conv.participantIds = conv.participantIds.filter((id) => id !== patch.removeUserId);
      }
      if (patch.leave) {
        conv.participantIds = conv.participantIds.filter((id) => id !== user.id);
        if (conv.participantIds.length === 0) {
          db.dmConversations = db.dmConversations.filter((d) => d.id !== conversationId);
          ctx.saveDb(db);
          return null;
        }
      }
      ctx.saveDb(db);
      return conv;
    },

    async markDMRead(sessionUserId: string | null, conversationId: string, messageId: string): Promise<DMConversation | null> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const conv = db.dmConversations.find((d) => d.id === conversationId);
      if (!conv) return null;
      if (!conv.readBy) conv.readBy = {};
      conv.readBy[user.id] = messageId;
      conv.unreadCount = 0;
      ctx.saveDb(db);
      return conv;
    },
  };
}

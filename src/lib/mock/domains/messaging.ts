import { can, Permission } from '../../permissions';
import { extractFirstUrl, sanitizePlainText } from '../../sanitize';
import { awardXpWithCooldown } from '../../xp';
import type {
  Attachment,
  Message,
  MessageReminder,
  PaginatedMessages,
  PollData,
  ScheduledMessage,
  Thread,
} from '../../../types';
import { ApiError, BackendContext, makeId } from './helpers';

export function createMessagingDomain(ctx: BackendContext) {
  const sendMessage = async (
    sessionUserId: string | null,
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
  ): Promise<Message> => {
    const db = ctx.loadDb();
    const user = ctx.requireUser(db, sessionUserId);
    const { server, channel, dm } = ctx.findServerAndChannel(db, channelId);

    const rateDecision = ctx.rateLimiter.check(`msg:${user.id}`, 12, 10_000);
    if (!rateDecision.allowed) {
      throw new ApiError(429, `Slow down. Retry in ${Math.ceil(rateDecision.retryAfterMs / 1000)}s.`);
    }

    const rawContent = input.content.trim();
    const attachments = input.attachments || [];
    if (!rawContent && attachments.length === 0 && !input.poll) {
      throw new ApiError(400, 'Message cannot be empty');
    }

    if (server && channel) {
      if (!can(user, server, channel, Permission.SEND_MESSAGES)) {
        throw new ApiError(403, 'You do not have permission to send messages in this channel');
      }
      if (channel.locked && !can(user, server, channel, Permission.MANAGE_CHANNELS)) {
        throw new ApiError(403, 'This channel is locked by moderators');
      }
      const member = server.members.find((m) => m.userId === user.id);
      if (member?.timeoutUntil && new Date(member.timeoutUntil).getTime() > Date.now()) {
        throw new ApiError(403, 'You are currently timed out in this server');
      }
      if (attachments.length > 0 && !can(user, server, channel, Permission.ATTACH_FILES)) {
        throw new ApiError(403, 'You lack ATTACH_FILES permission in this channel');
      }
      if (/@everyone\b|@here\b/i.test(rawContent) && !can(user, server, channel, Permission.MENTION_EVERYONE)) {
        throw new ApiError(403, 'Missing MENTION_EVERYONE permission');
      }
      if (channel.slowModeSec && channel.slowModeSec > 0 && !can(user, server, channel, Permission.MANAGE_MESSAGES)) {
        const sm = ctx.rateLimiter.check(`slow:${user.id}:${channel.id}`, 1, channel.slowModeSec * 1000);
        if (!sm.allowed) {
          throw new ApiError(429, `Slow mode active (${channel.slowModeSec}s). Wait ${Math.ceil(sm.retryAfterMs / 1000)}s.`);
        }
      }

      const automod = db.automodByServer[server.id];
      if (automod && automod.enabled && !can(user, server, channel, Permission.MANAGE_MESSAGES)) {
        const lower = rawContent.toLowerCase();
        const hitWord = automod.blockedWords.find((w) => w && lower.includes(w.toLowerCase()));
        const mentionsCount = (rawContent.match(/@([a-zA-Z0-9._-]+)/g) || []).length;
        const firstUrl = extractFirstUrl(rawContent);
        const badDomain =
          firstUrl &&
          automod.allowedDomains.length > 0 &&
          !automod.allowedDomains.some((dom) => firstUrl.toLowerCase().includes(dom.toLowerCase()));
        const spamCheck = ctx.rateLimiter.check(
          `automod:${user.id}:${server.id}`,
          automod.spamMaxMsgs || 8,
          (automod.spamWindowSec || 10) * 1000
        );

        let violation: string | null = null;
        if (hitWord) violation = `Blocked keyword detected ("${hitWord}")`;
        else if (mentionsCount > (automod.maxMentions || 5)) violation = `Too many mentions (${mentionsCount})`;
        else if (badDomain) violation = 'Link domain is not on the allow-list';
        else if (!spamCheck.allowed) violation = 'Message spam threshold exceeded';

        if (violation) {
          ctx.appendAudit(db, server.id, user.id, 'AUTOMOD_TRIGGERED', `${violation} in #${channel.name}`);
          if (automod.action === 'timeout' && member) {
            member.timeoutUntil = new Date(Date.now() + 5 * 60_000).toISOString();
          }
          if (automod.logChannelId && db.messagesByChannel[automod.logChannelId]) {
            db.messagesByChannel[automod.logChannelId].push({
              id: makeId('msg'),
              channelId: automod.logChannelId,
              authorId: server.ownerId,
              content: `**AutoMod** flagged @${user.username} in #${channel.name}: ${violation}`,
              createdAt: new Date().toISOString(),
              attachments: [],
              reactions: [],
              pinned: false,
              mentions: [],
            });
          }
          ctx.saveDb(db);
          if (automod.action === 'delete' || automod.action === 'timeout') {
            throw new ApiError(400, `AutoMod blocked message: ${violation}`);
          }
        }
      }
    } else if (dm) {
      if (!dm.participantIds.includes(user.id)) {
        throw new ApiError(403, 'Not a participant of this DM');
      }
      const otherId = dm.participantIds.find((id) => id !== user.id);
      if (otherId && db.blockedIds.includes(otherId) && !dm.isGroup) {
        throw new ApiError(403, 'Unblock this user before sending messages');
      }
      dm.lastMessageAt = new Date().toISOString();
    } else {
      throw new ApiError(404, 'Channel not found');
    }

    const mentions = Array.from(rawContent.matchAll(/@([a-zA-Z0-9._-]+)/g)).map((m) => m[1].toLowerCase());
    const firstUrl = extractFirstUrl(rawContent);

    const sanitizedPoll = input.poll
      ? {
          ...input.poll,
          question: sanitizePlainText(input.poll.question),
          options: input.poll.options.map((o) => ({ ...o, label: sanitizePlainText(o.label) })),
        }
      : undefined;

    const msg: Message = {
      id: makeId('msg'),
      channelId,
      authorId: user.id,
      content: rawContent,
      createdAt: new Date().toISOString(),
      replyToId: input.replyToId,
      threadId: input.threadId,
      watchTimestampSec: input.watchTimestampSec,
      forwardedFrom: input.forwardedFrom,
      attachments,
      poll: sanitizedPoll,
      linkPreview: firstUrl
        ? {
            url: firstUrl,
            title: new URL(firstUrl).hostname.replace(/^www\./, ''),
            description: 'Shared link',
            domain: new URL(firstUrl).hostname,
          }
        : undefined,
      reactions: [],
      pinned: false,
      mentions,
      clientNonce: input.clientNonce,
    };

    const list = db.messagesByChannel[channelId] || [];
    list.push(msg);
    db.messagesByChannel[channelId] = list;

    if (input.threadId) {
      const thr = db.threads.find((t) => t.id === input.threadId);
      if (thr) {
        thr.messageCount += 1;
        thr.lastActivityAt = msg.createdAt;
        thr.lastReplyPreview = rawContent.slice(0, 72) || 'Sent an attachment';
      }
    }

    if (server && server.xpEnabled !== false) {
      const key = `${user.id}:${server.id}`;
      const lastMs = ctx.lastXpGainByUserServer.get(key) || 0;
      const xpRes = awardXpWithCooldown(user.xpByServer?.[server.id] || 0, lastMs, 15, 15_000);
      if (xpRes.awarded) {
        if (!user.xpByServer) user.xpByServer = {};
        user.xpByServer[server.id] = xpRes.nextXp;
        ctx.lastXpGainByUserServer.set(key, xpRes.nextGainMs);
      }
    }
    const hour = new Date().getHours();
    if (hour >= 0 && hour < 5) {
      ctx.grantBadgeInternal(user, 'night-owl');
    }

    ctx.saveDb(db);
    return msg;
  };

  return {
    async getMessages(
      sessionUserId: string | null,
      channelId: string,
      before?: string,
      limit = 50
    ): Promise<PaginatedMessages> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const { server, channel, dm } = ctx.findServerAndChannel(db, channelId);

      if (server && channel) {
        if (!can(user, server, channel, Permission.VIEW_CHANNEL)) {
          throw new ApiError(403, 'You do not have permission to view this channel');
        }
        channel.unreadCount = 0;
        channel.mentionCount = 0;
        ctx.saveDb(db);
      } else if (dm) {
        if (!dm.participantIds.includes(user.id)) {
          throw new ApiError(403, 'Access denied to DM conversation');
        }
        dm.unreadCount = 0;
        ctx.saveDb(db);
      }

      const all = (db.messagesByChannel[channelId] || []).filter((m) => !m.threadId);
      let endIdx = all.length;
      if (before) {
        const idx = all.findIndex((m) => m.id === before);
        if (idx !== -1) endIdx = idx;
      }
      const startIdx = Math.max(0, endIdx - limit);
      const slice = all.slice(startIdx, endIdx);

      return {
        messages: slice,
        nextCursor: startIdx > 0 && slice.length > 0 ? slice[0].id : null,
        hasMore: startIdx > 0,
      };
    },

    sendMessage,

    async updateMessage(
      sessionUserId: string | null,
      channelId: string,
      messageId: string,
      patch: { content?: string; pinned?: boolean }
    ): Promise<Message> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const list = db.messagesByChannel[channelId] || [];
      const msg = list.find((m) => m.id === messageId);
      if (!msg) throw new ApiError(404, 'Message not found');

      if (patch.content !== undefined) {
        if (msg.authorId !== user.id) {
          throw new ApiError(403, 'You can only edit your own messages');
        }
        msg.content = patch.content.trim();
        msg.editedAt = new Date().toISOString();
      }

      if (patch.pinned !== undefined) {
        const { server, channel } = ctx.findServerAndChannel(db, channelId);
        if (
          server &&
          channel &&
          !can(user, server, channel, Permission.MANAGE_MESSAGES) &&
          msg.authorId !== user.id
        ) {
          throw new ApiError(403, 'Missing permission to pin messages');
        }
        msg.pinned = patch.pinned;
      }

      ctx.saveDb(db);
      return msg;
    },

    async deleteMessage(sessionUserId: string | null, channelId: string, messageId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const list = db.messagesByChannel[channelId] || [];
      const msg = list.find((m) => m.id === messageId);
      if (!msg) return;

      const { server, channel } = ctx.findServerAndChannel(db, channelId);
      const canModerate = server && channel && can(user, server, channel, Permission.MANAGE_MESSAGES);
      if (msg.authorId !== user.id && !canModerate) {
        throw new ApiError(403, 'Cannot delete another user’s message');
      }

      db.messagesByChannel[channelId] = list.filter((m) => m.id !== messageId);
      if (server && msg.authorId !== user.id) {
        ctx.appendAudit(db, server.id, user.id, 'MESSAGE_DELETED', `Deleted message by ${msg.authorId}`, messageId);
      }
      ctx.saveDb(db);
    },

    async toggleReaction(
      sessionUserId: string | null,
      channelId: string,
      messageId: string,
      emoji: string,
      forceAdd?: boolean
    ): Promise<Message> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const { server, channel } = ctx.findServerAndChannel(db, channelId);
      if (server && channel && !can(user, server, channel, Permission.ADD_REACTIONS)) {
        throw new ApiError(403, 'Missing ADD_REACTIONS permission');
      }
      const rl = ctx.rateLimiter.check(`react:${user.id}`, 20, 10_000);
      if (!rl.allowed) {
        throw new ApiError(429, 'Too many reactions; pause briefly');
      }

      const list = db.messagesByChannel[channelId] || [];
      const msg = list.find((m) => m.id === messageId);
      if (!msg) throw new ApiError(404, 'Message not found');

      const existing = msg.reactions.find((r) => r.emoji === emoji);
      if (!existing) {
        msg.reactions.push({ emoji, userIds: [user.id] });
      } else {
        const hasReacted = existing.userIds.includes(user.id);
        if (forceAdd === true && hasReacted) return msg;
        if (forceAdd === false && !hasReacted) return msg;
        if (hasReacted) existing.userIds = existing.userIds.filter((id) => id !== user.id);
        else existing.userIds.push(user.id);
        msg.reactions = msg.reactions.filter((r) => r.userIds.length > 0);
      }

      ctx.saveDb(db);
      return msg;
    },

    async votePoll(
      sessionUserId: string | null,
      channelId: string,
      messageId: string,
      optionId: string
    ): Promise<Message> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const list = db.messagesByChannel[channelId] || [];
      const msg = list.find((m) => m.id === messageId);
      if (!msg || !msg.poll) throw new ApiError(404, 'Poll not found');
      if (msg.poll.closed || (msg.poll.closesAt && new Date(msg.poll.closesAt).getTime() <= Date.now())) {
        msg.poll.closed = true;
        ctx.saveDb(db);
        throw new ApiError(400, 'This poll is closed');
      }

      const allowMulti = Boolean(msg.poll.allowMultiple);
      msg.poll.options = msg.poll.options.map((opt) => {
        const hasVoted = opt.voterIds.includes(user.id);
        if (opt.id === optionId) {
          return {
            ...opt,
            voterIds: hasVoted
              ? opt.voterIds.filter((id) => id !== user.id)
              : [...opt.voterIds, user.id],
          };
        }
        if (!allowMulti) {
          return { ...opt, voterIds: opt.voterIds.filter((id) => id !== user.id) };
        }
        return opt;
      });

      ctx.saveDb(db);
      return msg;
    },

    async closePoll(sessionUserId: string | null, channelId: string, messageId: string): Promise<Message> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const list = db.messagesByChannel[channelId] || [];
      const msg = list.find((m) => m.id === messageId);
      if (!msg || !msg.poll) throw new ApiError(404, 'Poll not found');
      const { server, channel } = ctx.findServerAndChannel(db, channelId);
      const canManage = server && channel && can(user, server, channel, Permission.MANAGE_MESSAGES);
      if (msg.authorId !== user.id && !canManage) {
        throw new ApiError(403, 'Only the poll author or a moderator can close this poll');
      }
      msg.poll.closed = true;
      ctx.saveDb(db);
      return msg;
    },

    async listThreads(sessionUserId: string | null, channelId: string): Promise<Thread[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
      let changed = false;
      const list = db.threads.filter((t) => t.channelId === channelId).map((t) => {
        if (!t.archived && Date.now() - new Date(t.lastActivityAt).getTime() > sevenDaysMs) {
          changed = true;
          return { ...t, archived: true };
        }
        return t;
      });
      if (changed) ctx.saveDb(db);
      return list;
    },

    async getThreadMessages(sessionUserId: string | null, channelId: string, threadId: string): Promise<Message[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      return (db.messagesByChannel[channelId] || []).filter((m) => m.threadId === threadId);
    },

    async createThread(
      sessionUserId: string | null,
      input: { channelId: string; parentMessageId: string; title: string }
    ): Promise<Thread> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const existing = db.threads.find(
        (t) => t.channelId === input.channelId && t.parentMessageId === input.parentMessageId
      );
      if (existing) return existing;
      const { server } = ctx.findServerAndChannel(db, input.channelId);
      const thread: Thread = {
        id: makeId('thr'),
        serverId: server?.id || 'dm',
        channelId: input.channelId,
        parentMessageId: input.parentMessageId,
        title: sanitizePlainText(input.title).slice(0, 80) || 'Thread',
        createdBy: user.id,
        createdAt: new Date().toISOString(),
        lastActivityAt: new Date().toISOString(),
        archived: false,
        messageCount: 0,
      };
      db.threads.unshift(thread);
      ctx.saveDb(db);
      return thread;
    },

    async toggleArchiveThread(sessionUserId: string | null, threadId: string, archived: boolean): Promise<Thread> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      const thr = db.threads.find((t) => t.id === threadId);
      if (!thr) throw new ApiError(404, 'Thread not found');
      thr.archived = archived;
      ctx.saveDb(db);
      return thr;
    },

    async listBookmarks(sessionUserId: string | null): Promise<Message[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const ids = new Set(db.bookmarksByUser[user.id] || []);
      const results: Message[] = [];
      for (const msgs of Object.values(db.messagesByChannel)) {
        for (const m of msgs) {
          if (ids.has(m.id)) results.push(m);
        }
      }
      return results.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    async toggleBookmark(sessionUserId: string | null, messageId: string): Promise<{ bookmarked: boolean; ids: string[] }> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const current = db.bookmarksByUser[user.id] || [];
      const exists = current.includes(messageId);
      const next = exists ? current.filter((id) => id !== messageId) : [messageId, ...current];
      db.bookmarksByUser[user.id] = next;
      ctx.saveDb(db);
      return { bookmarked: !exists, ids: next };
    },

    async listScheduledMessages(sessionUserId: string | null, channelId?: string): Promise<ScheduledMessage[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      return db.scheduledMessages.filter(
        (s) => s.authorId === user.id && (!channelId || s.channelId === channelId)
      );
    },

    async scheduleMessage(
      sessionUserId: string | null,
      input: { channelId: string; content: string; sendAt: string }
    ): Promise<ScheduledMessage> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const item: ScheduledMessage = {
        id: makeId('sched'),
        channelId: input.channelId,
        authorId: user.id,
        content: input.content.trim(),
        sendAt: input.sendAt,
        createdAt: new Date().toISOString(),
      };
      db.scheduledMessages.push(item);
      ctx.saveDb(db);
      return item;
    },

    async deleteScheduledMessage(sessionUserId: string | null, id: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      db.scheduledMessages = db.scheduledMessages.filter((s) => !(s.id === id && s.authorId === user.id));
      ctx.saveDb(db);
    },

    async dispatchDueScheduledMessages(sessionUserId: string | null): Promise<Message[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const now = Date.now();
      const due = db.scheduledMessages.filter(
        (s) => s.authorId === user.id && new Date(s.sendAt).getTime() <= now
      );
      if (due.length === 0) return [];
      db.scheduledMessages = db.scheduledMessages.filter(
        (s) => !(s.authorId === user.id && new Date(s.sendAt).getTime() <= now)
      );
      ctx.saveDb(db);

      const posted: Message[] = [];
      for (const item of due) {
        try {
          const msg = await sendMessage(sessionUserId, item.channelId, { content: item.content });
          posted.push(msg);
        } catch {
          // Ignore if channel disappeared
        }
      }
      return posted;
    },

    async listReminders(sessionUserId: string | null): Promise<MessageReminder[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      return db.reminders.filter((r) => r.userId === user.id);
    },

    async createReminder(
      sessionUserId: string | null,
      input: { channelId: string; messageId: string; preview: string; remindAt: string }
    ): Promise<MessageReminder> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const item: MessageReminder = {
        id: makeId('rem'),
        userId: user.id,
        channelId: input.channelId,
        messageId: input.messageId,
        preview: sanitizePlainText(input.preview).slice(0, 120),
        remindAt: input.remindAt,
        fired: false,
      };
      db.reminders.push(item);
      ctx.saveDb(db);
      return item;
    },

    async markReminderFired(sessionUserId: string | null, id: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const rem = db.reminders.find((r) => r.id === id && r.userId === user.id);
      if (rem) {
        rem.fired = true;
        ctx.saveDb(db);
      }
    },
  };
}

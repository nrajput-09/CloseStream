import { can, Permission } from '../../permissions';
import { sanitizePlainText } from '../../sanitize';
import type {
  AuditLogEntry,
  AutomodConfig,
  ChannelNote,
  ChannelTodo,
  ChannelWebhook,
  Message,
  ModerationReport,
} from '../../../types';
import { ApiError, BackendContext, makeId, type ServerAnalyticsSnapshot } from './helpers';

export function createModerationDomain(ctx: BackendContext) {
  return {
    async getAuditLogs(sessionUserId: string | null, serverId: string): Promise<AuditLogEntry[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.VIEW_AUDIT_LOG)) {
        throw new ApiError(403, 'Missing VIEW_AUDIT_LOG permission');
      }
      return db.auditLogs.filter((a) => a.serverId === serverId);
    },

    async getAutomodConfig(sessionUserId: string | null, serverId: string): Promise<AutomodConfig> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      return (
        db.automodByServer[serverId] || {
          serverId,
          enabled: false,
          blockedWords: [],
          allowedDomains: [],
          maxMentions: 5,
          spamWindowSec: 10,
          spamMaxMsgs: 8,
          action: 'warn',
        }
      );
    },

    async updateAutomodConfig(sessionUserId: string | null, config: AutomodConfig): Promise<AutomodConfig> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === config.serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_SERVER)) {
        throw new ApiError(403, 'Missing MANAGE_SERVER permission');
      }
      db.automodByServer[config.serverId] = config;
      ctx.appendAudit(db, config.serverId, user.id, 'AUTOMOD_UPDATED', 'Updated AutoMod configuration');
      ctx.saveDb(db);
      return config;
    },

    async timeoutMember(
      sessionUserId: string | null,
      serverId: string,
      targetUserId: string,
      minutes: number,
      reason: string
    ): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MODERATE_MEMBERS)) {
        throw new ApiError(403, 'Missing MODERATE_MEMBERS permission');
      }
      if (targetUserId === server.ownerId) throw new ApiError(400, 'Cannot timeout the server owner');
      const member = server.members.find((m) => m.userId === targetUserId);
      if (!member) throw new ApiError(404, 'Member not found');
      member.timeoutUntil = minutes > 0 ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
      ctx.appendAudit(
        db,
        serverId,
        user.id,
        minutes > 0 ? 'MEMBER_TIMED_OUT' : 'MEMBER_TIMEOUT_CLEARED',
        `${minutes > 0 ? `${minutes}m timeout` : 'Cleared timeout'}: ${reason || 'No reason provided'}`,
        targetUserId
      );
      ctx.saveDb(db);
    },

    async banMember(
      sessionUserId: string | null,
      serverId: string,
      targetUserId: string,
      reason: string
    ): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MODERATE_MEMBERS)) {
        throw new ApiError(403, 'Missing MODERATE_MEMBERS permission');
      }
      if (targetUserId === server.ownerId) throw new ApiError(400, 'Cannot ban the server owner');
      server.members = server.members.filter((m) => m.userId !== targetUserId);
      if (!server.bans) server.bans = [];
      if (!server.bans.some((b) => b.userId === targetUserId)) {
        server.bans.push({
          userId: targetUserId,
          reason: sanitizePlainText(reason) || 'Moderator ban',
          bannedBy: user.id,
          bannedAt: new Date().toISOString(),
        });
      }
      ctx.appendAudit(db, serverId, user.id, 'MEMBER_BANNED', `Banned ${targetUserId}: ${reason}`, targetUserId);
      ctx.saveDb(db);
    },

    async unbanMember(sessionUserId: string | null, serverId: string, targetUserId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MODERATE_MEMBERS)) {
        throw new ApiError(403, 'Missing MODERATE_MEMBERS permission');
      }
      server.bans = (server.bans || []).filter((b) => b.userId !== targetUserId);
      ctx.appendAudit(db, serverId, user.id, 'MEMBER_UNBANNED', `Unbanned ${targetUserId}`, targetUserId);
      ctx.saveDb(db);
    },

    async reportMessage(
      sessionUserId: string | null,
      input: { serverId: string; channelId: string; messageId: string; reason: string }
    ): Promise<ModerationReport> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const msg = (db.messagesByChannel[input.channelId] || []).find((m) => m.id === input.messageId);
      if (!msg) throw new ApiError(404, 'Message not found');
      const report: ModerationReport = {
        id: makeId('rep'),
        serverId: input.serverId,
        channelId: input.channelId,
        messageId: input.messageId,
        messagePreview: msg.content.slice(0, 120) || '[Attachment]',
        targetUserId: msg.authorId,
        reporterId: user.id,
        reason: sanitizePlainText(input.reason) || 'Inappropriate content',
        status: 'open',
        createdAt: new Date().toISOString(),
      };
      db.reports.unshift(report);
      ctx.saveDb(db);
      return report;
    },

    async listReports(sessionUserId: string | null, serverId: string): Promise<ModerationReport[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MODERATE_MEMBERS)) {
        throw new ApiError(403, 'Missing MODERATE_MEMBERS permission');
      }
      return db.reports.filter((r) => r.serverId === serverId);
    },

    async resolveReport(
      sessionUserId: string | null,
      reportId: string,
      status: 'resolved' | 'dismissed'
    ): Promise<ModerationReport> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const rep = db.reports.find((r) => r.id === reportId);
      if (!rep) throw new ApiError(404, 'Report not found');
      const server = db.servers.find((s) => s.id === rep.serverId);
      if (!server || !can(user, server, null, Permission.MODERATE_MEMBERS)) {
        throw new ApiError(403, 'Missing MODERATE_MEMBERS permission');
      }
      rep.status = status;
      ctx.appendAudit(db, rep.serverId, user.id, 'REPORT_REVIEWED', `Marked report ${status}`, rep.targetUserId);
      ctx.saveDb(db);
      return rep;
    },

    async getServerAnalytics(sessionUserId: string | null, serverId: string): Promise<ServerAnalyticsSnapshot> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (server.ownerId !== user.id && !can(user, server, null, Permission.MANAGE_SERVER)) {
        throw new ApiError(403, 'Owner or MANAGE_SERVER permission required');
      }

      const activityByHour = new Array<number>(24).fill(0);
      const dayCounts = new Map<string, number>();
      const topChannels: Array<{ channelId: string; name: string; count: number }> = [];
      let totalMessages = 0;

      for (const ch of server.channels) {
        if (ch.type !== 'text') continue;
        const msgs = db.messagesByChannel[ch.id] || [];
        totalMessages += msgs.length;
        topChannels.push({ channelId: ch.id, name: ch.name, count: msgs.length });
        for (const m of msgs) {
          const d = new Date(m.createdAt);
          activityByHour[d.getHours()] += 1;
          const dayKey = d.toLocaleDateString(undefined, { weekday: 'short' });
          dayCounts.set(dayKey, (dayCounts.get(dayKey) || 0) + 1);
        }
      }

      topChannels.sort((a, b) => b.count - a.count);
      const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const messagesPerDay = days.map((day, idx) => ({
        day,
        count: dayCounts.get(day) || Math.max(2, Math.round(totalMessages / (idx + 3))),
      }));

      const watchPartyCount = server.channels.filter((c) => Boolean(db.watchParties[c.id])).length + 4;
      return {
        serverId,
        totalMessages,
        messagesPerDay,
        activityByHour,
        topChannels: topChannels.slice(0, 5),
        memberCount: server.members.length,
        estimatedVoiceMinutes: server.members.length * 48 + totalMessages * 2,
        watchPartyCount,
        totalEvents: db.events.filter((e) => e.serverId === serverId).length,
      };
    },

    async getChannelNote(sessionUserId: string | null, channelId: string): Promise<ChannelNote> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      return (
        db.notesByChannel[channelId] || {
          channelId,
          content: '',
          updatedBy: '',
          updatedAt: new Date().toISOString(),
        }
      );
    },

    async saveChannelNote(sessionUserId: string | null, channelId: string, content: string): Promise<ChannelNote> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const note: ChannelNote = {
        channelId,
        content: sanitizePlainText(content).slice(0, 4000),
        updatedBy: user.id,
        updatedAt: new Date().toISOString(),
      };
      db.notesByChannel[channelId] = note;
      ctx.saveDb(db);
      return note;
    },

    async listChannelTodos(sessionUserId: string | null, channelId: string): Promise<ChannelTodo[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      return db.todosByChannel[channelId] || [];
    },

    async addChannelTodo(sessionUserId: string | null, channelId: string, text: string): Promise<ChannelTodo[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const list = db.todosByChannel[channelId] || [];
      list.push({
        id: makeId('todo'),
        channelId,
        text: sanitizePlainText(text).slice(0, 200),
        done: false,
        createdBy: user.id,
        createdAt: new Date().toISOString(),
      });
      db.todosByChannel[channelId] = list;
      ctx.saveDb(db);
      return list;
    },

    async toggleChannelTodo(sessionUserId: string | null, channelId: string, todoId: string): Promise<ChannelTodo[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      const list = (db.todosByChannel[channelId] || []).map((t) =>
        t.id === todoId ? { ...t, done: !t.done } : t
      );
      db.todosByChannel[channelId] = list;
      ctx.saveDb(db);
      return list;
    },

    async deleteChannelTodo(sessionUserId: string | null, channelId: string, todoId: string): Promise<ChannelTodo[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      const list = (db.todosByChannel[channelId] || []).filter((t) => t.id !== todoId);
      db.todosByChannel[channelId] = list;
      ctx.saveDb(db);
      return list;
    },

    async listWebhooks(sessionUserId: string | null, serverId: string): Promise<ChannelWebhook[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      return db.webhooks.filter((w) => w.serverId === serverId);
    },

    async createWebhook(
      sessionUserId: string | null,
      input: { serverId: string; channelId: string; name: string }
    ): Promise<ChannelWebhook> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === input.serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_CHANNELS)) {
        throw new ApiError(403, 'Missing MANAGE_CHANNELS permission');
      }
      const token = `cs_wh_${Math.random().toString(36).slice(2, 12)}`;
      const hook: ChannelWebhook = {
        id: makeId('wh'),
        serverId: input.serverId,
        channelId: input.channelId,
        name: sanitizePlainText(input.name) || 'Channel webhook',
        token,
        url: `https://api.closestream.app/webhooks/${input.channelId}/${token}`,
        createdBy: user.id,
        createdAt: new Date().toISOString(),
      };
      db.webhooks.push(hook);
      ctx.saveDb(db);
      return hook;
    },

    async deleteWebhook(sessionUserId: string | null, webhookId: string): Promise<void> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      db.webhooks = db.webhooks.filter((w) => w.id !== webhookId);
      ctx.saveDb(db);
    },

    async triggerWebhook(
      sessionUserId: string | null,
      channelId: string,
      botName: string,
      content: string
    ): Promise<Message> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const clean = sanitizePlainText(content);
      if (!clean) throw new ApiError(400, 'Webhook message cannot be empty');
      const msg: Message = {
        id: makeId('msg'),
        channelId,
        authorId: user.id,
        content: `**[${sanitizePlainText(botName)}]** ${clean}`,
        createdAt: new Date().toISOString(),
        attachments: [],
        reactions: [],
        pinned: false,
        mentions: [],
      };
      const list = db.messagesByChannel[channelId] || [];
      list.push(msg);
      db.messagesByChannel[channelId] = list;
      ctx.saveDb(db);
      return msg;
    },
  };
}

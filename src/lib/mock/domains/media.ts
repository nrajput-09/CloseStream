import { can, Permission } from '../../permissions';
import { sanitizePlainText } from '../../sanitize';
import type {
  RSVPStatus,
  SavedRecording,
  ServerEvent,
  SharedFileItem,
  SharedFileKind,
  SoundboardClip,
  VoiceParticipant,
  WatchPartySession,
} from '../../../types';
import { ApiError, BackendContext, makeId } from './helpers';

export function createMediaDomain(ctx: BackendContext) {
  return {
    async getVoiceParticipants(channelId: string): Promise<VoiceParticipant[]> {
      const db = ctx.loadDb();
      return db.voiceParticipants[channelId] || [];
    },

    async setVoiceParticipant(participant: VoiceParticipant): Promise<void> {
      const db = ctx.loadDb();
      const list = db.voiceParticipants[participant.channelId] || [];
      const idx = list.findIndex((p) => p.userId === participant.userId);
      if (idx === -1) list.push(participant);
      else list[idx] = participant;
      db.voiceParticipants[participant.channelId] = list;
      ctx.saveDb(db);
    },

    async removeVoiceParticipant(channelId: string, userId: string): Promise<void> {
      const db = ctx.loadDb();
      const list = db.voiceParticipants[channelId] || [];
      db.voiceParticipants[channelId] = list.filter((p) => p.userId !== userId);
      const wp = db.watchParties[channelId];
      if (wp) {
        wp.viewerIds = wp.viewerIds.filter((id) => id !== userId);
        if (wp.hostUserId === userId && wp.viewerIds.length > 0) {
          wp.hostUserId = wp.viewerIds[0];
        }
      }
      ctx.saveDb(db);
    },

    async getAllVoiceMap(): Promise<Record<string, VoiceParticipant[]>> {
      const db = ctx.loadDb();
      return db.voiceParticipants;
    },

    async getWatchParty(channelId: string): Promise<WatchPartySession | null> {
      const db = ctx.loadDb();
      return db.watchParties[channelId] || null;
    },

    async saveWatchParty(channelId: string, session: WatchPartySession | null): Promise<void> {
      const db = ctx.loadDb();
      if (session) db.watchParties[channelId] = session;
      else delete db.watchParties[channelId];
      ctx.saveDb(db);
    },

    async listSoundboardClips(sessionUserId: string | null, serverId: string): Promise<SoundboardClip[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      return db.soundboardClips.filter((c) => c.serverId === serverId);
    },

    async addSoundboardClip(
      sessionUserId: string | null,
      serverId: string,
      input: { name: string; emoji: string; audioDataUrl?: string }
    ): Promise<SoundboardClip> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_EMOJIS)) {
        throw new ApiError(403, 'Missing MANAGE_EMOJIS permission to upload soundboard clips');
      }
      const clip: SoundboardClip = {
        id: makeId('sb'),
        serverId,
        name: sanitizePlainText(input.name).slice(0, 28) || 'Custom sound',
        emoji: input.emoji || '🔊',
        audioDataUrl: input.audioDataUrl,
        uploadedBy: user.id,
      };
      db.soundboardClips.push(clip);
      ctx.saveDb(db);
      return clip;
    },

    async deleteSoundboardClip(sessionUserId: string | null, serverId: string, clipId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_EMOJIS)) {
        throw new ApiError(403, 'Missing MANAGE_EMOJIS permission');
      }
      db.soundboardClips = db.soundboardClips.filter((c) => c.id !== clipId);
      ctx.saveDb(db);
    },

    async listEvents(sessionUserId: string | null, serverId?: string): Promise<ServerEvent[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      return db.events
        .filter((e) => !serverId || e.serverId === serverId)
        .sort((a, b) => a.startAt.localeCompare(b.startAt));
    },

    async createEvent(
      sessionUserId: string | null,
      input: {
        serverId: string;
        title: string;
        description: string;
        videoUrl?: string;
        sourceType: 'youtube' | 'direct' | 'featured';
        startAt: string;
      }
    ): Promise<ServerEvent> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const server = db.servers.find((s) => s.id === input.serverId);
      if (!server) throw new ApiError(404, 'Server not found');
      if (!can(user, server, null, Permission.MANAGE_EVENTS)) {
        throw new ApiError(403, 'Missing MANAGE_EVENTS permission');
      }
      const event: ServerEvent = {
        id: makeId('evt'),
        serverId: input.serverId,
        title: sanitizePlainText(input.title) || 'Movie night',
        description: sanitizePlainText(input.description),
        videoUrl: input.videoUrl,
        sourceType: input.sourceType,
        startAt: input.startAt,
        createdBy: user.id,
        rsvps: { [user.id]: 'going' },
      };
      db.events.push(event);
      ctx.appendAudit(db, input.serverId, user.id, 'EVENT_CREATED', `Scheduled event: ${event.title}`, event.id);
      ctx.saveDb(db);
      return event;
    },

    async rsvpEvent(sessionUserId: string | null, eventId: string, status: RSVPStatus): Promise<ServerEvent> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const evt = db.events.find((e) => e.id === eventId);
      if (!evt) throw new ApiError(404, 'Event not found');
      evt.rsvps[user.id] = status;
      ctx.saveDb(db);
      return evt;
    },

    async deleteEvent(sessionUserId: string | null, eventId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const evt = db.events.find((e) => e.id === eventId);
      if (!evt) return;
      const server = db.servers.find((s) => s.id === evt.serverId);
      if (server && evt.createdBy !== user.id && !can(user, server, null, Permission.MANAGE_EVENTS)) {
        throw new ApiError(403, 'Missing MANAGE_EVENTS permission');
      }
      db.events = db.events.filter((e) => e.id !== eventId);
      ctx.saveDb(db);
    },

    async listRecordings(sessionUserId: string | null): Promise<SavedRecording[]> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      return db.recordingsByUser[user.id] || [];
    },

    async addRecording(
      sessionUserId: string | null,
      rec: Omit<SavedRecording, 'id' | 'createdAt'>
    ): Promise<SavedRecording> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const item: SavedRecording = {
        ...rec,
        id: makeId('rec'),
        createdAt: new Date().toISOString(),
      };
      if (!db.recordingsByUser[user.id]) db.recordingsByUser[user.id] = [];
      db.recordingsByUser[user.id].unshift(item);
      ctx.saveDb(db);
      return item;
    },

    async deleteRecording(sessionUserId: string | null, id: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      db.recordingsByUser[user.id] = (db.recordingsByUser[user.id] || []).filter((r) => r.id !== id);
      ctx.saveDb(db);
    },

    async listSharedFiles(
      sessionUserId: string | null,
      scope?: { serverId?: string; channelId?: string }
    ): Promise<SharedFileItem[]> {
      const db = ctx.loadDb();
      ctx.requireUser(db, sessionUserId);
      const all = db.sharedFiles || [];
      return all.filter((item) => {
        if (scope?.serverId && item.serverId && item.serverId !== scope.serverId) return false;
        if (scope?.channelId && !scope.serverId && item.channelId !== scope.channelId) return false;
        return true;
      });
    },

    async addSharedFile(
      sessionUserId: string | null,
      input: {
        id: string;
        channelId: string;
        serverId?: string;
        name: string;
        mimeType: string;
        sizeBytes: number;
        kind: SharedFileKind;
        fallbackUrl?: string;
      }
    ): Promise<SharedFileItem> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const item: SharedFileItem = {
        id: input.id,
        channelId: input.channelId,
        serverId: input.serverId,
        uploaderId: user.id,
        name: sanitizePlainText(input.name) || 'shared-file',
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        kind: input.kind,
        createdAt: new Date().toISOString(),
        fallbackUrl: input.fallbackUrl,
      };
      if (!db.sharedFiles) db.sharedFiles = [];
      db.sharedFiles.unshift(item);
      ctx.saveDb(db);
      return item;
    },

    async deleteSharedFile(sessionUserId: string | null, fileId: string): Promise<void> {
      const db = ctx.loadDb();
      const user = ctx.requireUser(db, sessionUserId);
      const list = db.sharedFiles || [];
      const target = list.find((f) => f.id === fileId);
      if (!target) return;
      if (target.uploaderId !== user.id) {
        const srv = target.serverId ? db.servers.find((s) => s.id === target.serverId) : undefined;
        if (!srv || !can(user, srv, null, Permission.MANAGE_CHANNELS)) {
          throw new ApiError(403, 'Only the uploader or a moderator can remove this file');
        }
      }
      db.sharedFiles = list.filter((f) => f.id !== fileId);
      ctx.saveDb(db);
    },
  };
}

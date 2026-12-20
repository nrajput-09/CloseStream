import type { QueryClient } from '@tanstack/react-query';
import type { DragEndEvent } from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import { api } from '../../lib/api';
import {
  classifyFileKind,
  isAllowedUploadFile,
  saveBlobToVault,
  subtitleFileToVttUrl,
} from '../../lib/mediaVault';
import { STITCH_ASSETS } from '../../lib/mock/seed';
import { clientRateLimiter } from '../../lib/rateLimit';
import { realtime } from '../../lib/realtime';
import { extractYouTubeId, isSafeHttpUrl } from '../../lib/sanitize';
import { sortQueueByVotes, voteOnQueueItem } from '../../lib/watchSync';
import type { Channel, Server, User, WatchPartySession, WatchQueueItem } from '../../types';
import { formatClock } from './watchPartyUtils';

export function useWatchPartySession({
  server,
  voiceChannel,
  user,
  session,
  launchMode,
  localDisplaySec,
  chatChannel,
  qc,
  setWatchParty,
  setLauncherOpen,
  setLocalDisplaySec,
  setCaptionsEnabled,
  addLocalReaction,
  pushToast,
}: {
  server: Server;
  voiceChannel: Channel;
  user: User | null;
  session: WatchPartySession | undefined;
  launchMode: 'video' | 'music';
  localDisplaySec: number;
  chatChannel?: Channel;
  qc: QueryClient;
  setWatchParty: (channelId: string, s: WatchPartySession | null) => void;
  setLauncherOpen: (open: boolean) => void;
  setLocalDisplaySec: (sec: number) => void;
  setCaptionsEnabled: (enabled: boolean) => void;
  addLocalReaction: (emoji: string, id: string) => void;
  pushToast: (t: { title: string; description?: string; tone: 'info' | 'success' | 'warning' | 'error' }) => void;
}) {
  const isHost = Boolean(user && session && session.hostUserId === user.id);
  const canControl = Boolean(session && (!session.hostOnlyControls || isHost));

  const saveAndBroadcast = (next: WatchPartySession) => {
    setWatchParty(voiceChannel.id, next);
    void api.persistWatchParty(voiceChannel.id, next);
  };

  const handlePlayPause = () => {
    if (!session || !canControl) {
      pushToast({ title: 'Only the host can control playback right now', tone: 'info' });
      return;
    }
    const now = Date.now();
    const nextPlaying = !session.isPlaying;
    const nextSeq = session.seq + 1;
    saveAndBroadcast({ ...session, isPlaying: nextPlaying, positionSec: localDisplaySec, seq: nextSeq, updatedAtMs: now });
    realtime.send(nextPlaying ? 'watch.play' : 'watch.pause', { channelId: voiceChannel.id, seq: nextSeq, timestampMs: now, positionSec: localDisplaySec });
  };

  const handleSeek = (targetSec: number) => {
    if (!session || !canControl) return;
    const now = Date.now();
    const nextSeq = session.seq + 1;
    setLocalDisplaySec(targetSec);
    saveAndBroadcast({ ...session, positionSec: targetSec, seq: nextSeq, updatedAtMs: now });
    realtime.send('watch.seek', { channelId: voiceChannel.id, seq: nextSeq, timestampMs: now, positionSec: targetSec });
  };

  const toggleHostOnly = () => {
    if (!session || !isHost) return;
    const nextFlag = !session.hostOnlyControls;
    saveAndBroadcast({ ...session, hostOnlyControls: nextFlag });
    realtime.send('watch.host', { channelId: voiceChannel.id, hostUserId: session.hostUserId, hostOnlyControls: nextFlag });
  };

  const startNewSession = (
    title: string,
    videoUrl: string,
    sourceType: WatchPartySession['sourceType'],
    vaultFileId?: string,
    preserveQueue?: WatchQueueItem[],
    mediaMode: 'video' | 'music' = launchMode
  ) => {
    if (!user) return;
    const created: WatchPartySession = {
      id: `wp-${Date.now()}`,
      channelId: voiceChannel.id,
      serverId: server.id,
      hostUserId: user.id,
      title: title || (mediaMode === 'music' ? 'Midnight Vinyl Sessions' : 'Movie Night'),
      videoUrl,
      sourceType,
      mode: mediaMode,
      vaultFileId,
      posterUrl: STITCH_ASSETS.cinemaStill,
      isPlaying: true,
      positionSec: 0,
      durationSec: sourceType === 'featured' ? 6730 : 240,
      seq: (session?.seq || 0) + 1,
      updatedAtMs: Date.now(),
      hostOnlyControls: session?.hostOnlyControls ?? false,
      viewerIds: session?.viewerIds.length ? session.viewerIds : [user.id],
      queue: preserveQueue ?? session?.queue ?? [],
    };
    setLauncherOpen(false);
    saveAndBroadcast(created);
    realtime.send('watch.start', { channelId: voiceChannel.id, session: created });
    void api.awardXp(server.id, 15, 5000);
    void api.unlockBadge('first-watch-party').then((res) => {
      if (res.unlocked) pushToast({ title: 'Badge unlocked: First Watch Party', tone: 'success' });
    });
    pushToast({ title: `Playing "${created.title}"`, tone: 'success' });
  };

  const uploadAndWatchFile = async (file: File, queueOnly = false) => {
    if (!user) return;
    const check = isAllowedUploadFile(file);
    if (!check.ok) {
      pushToast({ title: 'Upload rejected', description: check.reason, tone: 'warning' });
      return;
    }
    const kind = classifyFileKind(file.type, file.name);
    if (kind !== 'video' && kind !== 'audio') {
      pushToast({ title: 'Choose a video or audio file', tone: 'warning' });
      return;
    }
    const vaultId = `vf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    await saveBlobToVault(vaultId, file);
    await api.addSharedFile({
      id: vaultId,
      channelId: voiceChannel.id,
      serverId: server.id,
      name: file.name,
      mimeType: file.type || (kind === 'audio' ? 'audio/mpeg' : 'video/mp4'),
      sizeBytes: file.size,
      kind,
    });
    await qc.invalidateQueries({ queryKey: ['sharedFiles'] });
    realtime.send('vault.sync', { channelId: voiceChannel.id });
    const cleanTitle = file.name.replace(/\.[^.]+$/, '');
    const mode: 'video' | 'music' = kind === 'audio' ? 'music' : 'video';
    if (queueOnly && session) {
      const nextQ = sortQueueByVotes([
        ...(session.queue || []),
        { id: `q-${Date.now()}`, title: cleanTitle, videoUrl: '', sourceType: 'local', mediaMode: mode, vaultFileId: vaultId, addedByUserId: user.id, upvotes: [user.id], downvotes: [] },
      ]);
      saveAndBroadcast({ ...session, queue: nextQ });
      realtime.send('watch.queue', { channelId: voiceChannel.id, queue: nextQ });
      pushToast({ title: `Queued "${cleanTitle}"`, tone: 'success' });
    } else {
      startNewSession(cleanTitle, URL.createObjectURL(file), 'local', vaultId, undefined, mode);
    }
  };

  const handleSubtitleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !session) return;
    if (!isHost) {
      pushToast({ title: 'Only the host can upload subtitles', tone: 'warning' });
      return;
    }
    try {
      const vttUrl = await subtitleFileToVttUrl(file);
      setCaptionsEnabled(true);
      saveAndBroadcast({ ...session, subtitleUrl: vttUrl, subtitleLabel: file.name });
      realtime.send('watch.subtitles', { channelId: voiceChannel.id, subtitleUrl: vttUrl, subtitleLabel: file.name });
      pushToast({ title: `Loaded subtitles: ${file.name}`, tone: 'success' });
    } catch {
      pushToast({ title: 'Could not read subtitle file', tone: 'error' });
    }
  };

  const handlePlayNextFromQueue = () => {
    if (!session?.queue?.length) return;
    const [nextItem, ...rest] = sortQueueByVotes(session.queue);
    startNewSession(nextItem.title, nextItem.videoUrl, nextItem.sourceType, nextItem.vaultFileId, rest, nextItem.mediaMode || 'video');
  };

  const addQueueUrl = (url: string) => {
    if (!session || !user || !url.trim()) return;
    const trimmed = url.trim();
    if (!isSafeHttpUrl(trimmed)) {
      pushToast({ title: 'Enter a valid http(s) video URL', tone: 'warning' });
      return;
    }
    const ytId = extractYouTubeId(trimmed);
    const isAudio = /\.(mp3|wav|ogg|m4a)(\?|$)/i.test(trimmed) || session.mode === 'music';
    const nextQ = sortQueueByVotes([
      ...(session.queue || []),
      {
        id: `q-${Date.now()}`,
        title: ytId ? `YouTube (${ytId})` : trimmed.split('/').pop() || 'Queued item',
        videoUrl: ytId ? `https://www.youtube.com/embed/${ytId}?autoplay=1&enablejsapi=1` : trimmed,
        sourceType: ytId ? 'youtube' : 'direct',
        mediaMode: isAudio ? 'music' : 'video',
        addedByUserId: user.id,
        upvotes: [user.id],
        downvotes: [],
      },
    ]);
    saveAndBroadcast({ ...session, queue: nextQ });
    realtime.send('watch.queue', { channelId: voiceChannel.id, queue: nextQ });
  };

  const handleVoteQueue = (itemId: string, dir: 'up' | 'down') => {
    if (!session || !user) return;
    const nextQ = voteOnQueueItem(session.queue || [], itemId, user.id, dir);
    saveAndBroadcast({ ...session, queue: nextQ });
    realtime.send('watch.queue', { channelId: voiceChannel.id, queue: nextQ });
  };

  const handleQueueDragEnd = (event: DragEndEvent) => {
    if (!session || !isHost || !event.over || event.active.id === event.over.id) return;
    const list = session.queue || [];
    const oldIdx = list.findIndex((i) => i.id === event.active.id);
    const newIdx = list.findIndex((i) => i.id === event.over!.id);
    if (oldIdx === -1 || newIdx === -1) return;
    const nextQ = arrayMove(list, oldIdx, newIdx);
    saveAndBroadcast({ ...session, queue: nextQ });
    realtime.send('watch.queue', { channelId: voiceChannel.id, queue: nextQ });
  };

  const handleRemoveQueueItem = (itemId: string) => {
    if (!session || !user) return;
    const target = (session.queue || []).find((q) => q.id === itemId);
    if (!target) return;
    if (!isHost && target.addedByUserId !== user.id) {
      pushToast({ title: 'Only the host or uploader can remove this item', tone: 'warning' });
      return;
    }
    const nextQ = (session.queue || []).filter((q) => q.id !== itemId);
    saveAndBroadcast({ ...session, queue: nextQ });
    realtime.send('watch.queue', { channelId: voiceChannel.id, queue: nextQ });
  };

  const fireReaction = (emoji: string) => {
    if (!user) return;
    if (!clientRateLimiter.check(`watch-react:${user.id}`, 8, 4000).allowed) {
      pushToast({ title: 'Slow down reactions a moment', tone: 'info' });
      return;
    }
    const id = `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    addLocalReaction(emoji, id);
    realtime.send('watch.react', { channelId: voiceChannel.id, emoji, userId: user.id, id });
  };

  const sendCompanionChat = async (text: string, pinTimestamp: boolean) => {
    if (!chatChannel || !text.trim() || !user) return;
    const watchTimestampSec = pinTimestamp ? Math.floor(localDisplaySec) : undefined;
    try {
      const saved = await api.sendMessage(chatChannel.id, { content: text.trim(), watchTimestampSec });
      realtime.send('message.create', { channelId: chatChannel.id, message: saved });
      if (watchTimestampSec !== undefined) pushToast({ title: `Pinned at ${formatClock(watchTimestampSec)}`, tone: 'info' });
    } catch {
      pushToast({ title: 'Could not send message', tone: 'error' });
    }
  };

  return {
    isHost,
    canControl,
    saveAndBroadcast,
    handlePlayPause,
    handleSeek,
    toggleHostOnly,
    startNewSession,
    uploadAndWatchFile,
    handleSubtitleUpload,
    handlePlayNextFromQueue,
    addQueueUrl,
    handleVoteQueue,
    handleQueueDragEnd,
    handleRemoveQueueItem,
    fireReaction,
    sendCompanionChat,
  };
}

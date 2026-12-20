import { useRef } from 'react';
import { type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import {
  classifyFileKind,
  isAllowedUploadFile,
  saveBlobToVault,
} from '../../lib/mediaVault';
import { STITCH_ASSETS } from '../../lib/mock/seed';
import { clientRateLimiter } from '../../lib/rateLimit';
import { realtime } from '../../lib/realtime';
import { extractYouTubeId, sanitizePlainText } from '../../lib/sanitize';
import {
  parseDurationMs,
  parseSlashCommand,
  rollDiceNotation,
} from '../../lib/slashCommands';
import type {
  Attachment,
  DMConversation,
  Message,
  PaginatedMessages,
  PollData,
  Server,
  User,
} from '../../types';
import type { UploadQueueItem } from './chatHelpers';

export function useMessageActions({
  channelId,
  server,
  user,
  dmConversation,
  canSend,
  qc,
  draft,
  pendingAttachments,
  replyTo,
  setDraft,
  setPendingAttachments,
  setUploadQueue,
  setReplyTo,
  setMentionQuery,
  setSlashSuggestionsOpen,
  setPollQuestion,
  setPollOpen,
  onJoinDefaultVoice,
  pushToast,
}: {
  channelId: string;
  server?: Server;
  user: User | null;
  dmConversation?: DMConversation;
  canSend: boolean;
  qc: QueryClient;
  draft: string;
  pendingAttachments: Attachment[];
  replyTo: Message | null;
  setDraft: React.Dispatch<React.SetStateAction<string>>;
  setPendingAttachments: React.Dispatch<React.SetStateAction<Attachment[]>>;
  setUploadQueue: React.Dispatch<React.SetStateAction<UploadQueueItem[]>>;
  setReplyTo: React.Dispatch<React.SetStateAction<Message | null>>;
  setMentionQuery: React.Dispatch<React.SetStateAction<string | null>>;
  setSlashSuggestionsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPollQuestion: React.Dispatch<React.SetStateAction<string>>;
  setPollOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onJoinDefaultVoice?: (startUrl?: string) => void;
  pushToast: (t: {
    title: string;
    description?: string;
    tone: 'info' | 'success' | 'warning' | 'error';
  }) => void;
}) {
  const canceledUploadIdsRef = useRef<Set<string>>(new Set());

  const updateMessages = (updater: (m: Message) => Message) => {
    qc.setQueryData<InfiniteData<PaginatedMessages>>(queryKeys.messages(channelId), (old) => {
      if (!old) return old;
      return {
        ...old,
        pages: old.pages.map((p) => ({
          ...p,
          messages: p.messages.map(updater),
        })),
      };
    });
  };

  const appendOptimisticMessage = (msg: Message) => {
    qc.setQueryData<InfiniteData<PaginatedMessages>>(queryKeys.messages(channelId), (old) => {
      if (!old || old.pages.length === 0) {
        return {
          pages: [{ messages: [msg], nextCursor: null, hasMore: false }],
          pageParams: [undefined],
        };
      }
      const pages = [...old.pages];
      const lastIdx = pages.length - 1;
      pages[lastIdx] = { ...pages[lastIdx], messages: [...pages[lastIdx].messages, msg] };
      return { ...old, pages };
    });
  };

  const replaceOptimisticMessage = (nonce: string, nextMsg: Message | null, failed = false) => {
    updateMessages((m) => {
      if (m.clientNonce !== nonce) return m;
      return nextMsg ?? { ...m, pending: false, failed };
    });
  };

  const processSingleUpload = async (qId: string, file: File) => {
    const cleanName = sanitizePlainText(file.name) || 'shared-file';
    const mimeType = file.type || 'application/octet-stream';
    const kind = classifyFileKind(mimeType, cleanName);
    const vaultId = `vf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

    setUploadQueue((prev) =>
      prev.map((u) => (u.id === qId ? { ...u, status: 'uploading', progress: 35 } : u))
    );

    try {
      await saveBlobToVault(vaultId, file);
      if (canceledUploadIdsRef.current.has(qId)) return;

      setUploadQueue((prev) => prev.map((u) => (u.id === qId ? { ...u, progress: 75 } : u)));
      await api.addSharedFile({
        id: vaultId,
        channelId,
        serverId: server?.id,
        name: cleanName,
        mimeType,
        sizeBytes: file.size,
        kind,
      });
      if (canceledUploadIdsRef.current.has(qId)) return;

      await qc.invalidateQueries({ queryKey: ['sharedFiles'] });
      realtime.send('vault.sync', { channelId });

      let inlineUrl = '';
      if (kind === 'image' && file.size <= 800 * 1024) {
        inlineUrl = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(typeof r.result === 'string' ? r.result : '');
          r.onerror = () => resolve('');
          r.readAsDataURL(file);
        });
      }

      setPendingAttachments((prev) => [
        ...prev,
        {
          id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: cleanName,
          mimeType,
          sizeBytes: file.size,
          url: inlineUrl,
          vaultFileId: vaultId,
        },
      ]);
      setUploadQueue((prev) => prev.filter((u) => u.id !== qId));
    } catch {
      setUploadQueue((prev) =>
        prev.map((u) => (u.id === qId ? { ...u, status: 'error', progress: 0 } : u))
      );
      pushToast({ title: `Failed to upload ${cleanName}`, tone: 'error' });
    }
  };

  const enqueueFiles = async (files: File[]) => {
    if (!canSend) return;
    for (const file of files) {
      const check = isAllowedUploadFile(file);
      if (!check.ok) {
        pushToast({ title: 'Upload rejected', description: check.reason, tone: 'warning' });
        continue;
      }
      const qId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setUploadQueue((prev) => [
        ...prev,
        { id: qId, name: file.name, sizeBytes: file.size, progress: 10, status: 'uploading', file },
      ]);
      await processSingleUpload(qId, file);
    }
  };

  const cancelUpload = (id: string) => {
    canceledUploadIdsRef.current.add(id);
    setUploadQueue((prev) => prev.filter((x) => x.id !== id));
  };

  const executeSlashCommand = async (raw: string): Promise<boolean> => {
    const parsed = parseSlashCommand(raw);
    if (!parsed || !user) return false;
    setDraft('');
    setSlashSuggestionsOpen(false);

    switch (parsed.command) {
      case 'shrug': {
        const saved = await api.sendMessage(channelId, {
          content: `${parsed.argsText ? parsed.argsText + ' ' : ''}¯\\_(ツ)_/¯`,
        });
        realtime.send('message.create', { channelId, message: saved });
        return true;
      }
      case 'me': {
        if (!parsed.argsText) return true;
        const saved = await api.sendMessage(channelId, { content: `*${parsed.argsText}*` });
        realtime.send('message.create', { channelId, message: saved });
        return true;
      }
      case 'roll': {
        const res = rollDiceNotation(parsed.argsText || '1d6');
        const saved = await api.sendMessage(channelId, {
          content: `🎲 **${user.displayName}** rolled **${res.count}d${res.sides}**: [${res.rolls.join(
            ', '
          )}] -> Total **${res.total}**`,
        });
        realtime.send('message.create', { channelId, message: saved });
        return true;
      }
      case 'poll': {
        if (parsed.parts.length >= 3) {
          const [q, ...opts] = parsed.parts;
          const poll: PollData = {
            id: `poll-${Date.now()}`,
            question: q,
            options: opts.slice(0, 10).map((label, idx) => ({
              id: `opt-${idx + 1}`,
              label,
              voterIds: [],
            })),
          };
          const saved = await api.sendMessage(channelId, { content: '', poll });
          realtime.send('message.create', { channelId, message: saved });
        } else {
          setPollQuestion(parsed.argsText);
          setPollOpen(true);
        }
        return true;
      }
      case 'remind': {
        const [durToken, ...rest] = parsed.parts;
        const delayMs = parseDurationMs(durToken || '15m');
        const text = rest.join(' ') || 'Reminder';
        await api.createReminder({
          channelId,
          messageId: `cmd-${Date.now()}`,
          preview: text,
          remindAt: new Date(Date.now() + delayMs).toISOString(),
        });
        pushToast({ title: `Reminder set (${durToken || '15m'})`, description: text, tone: 'success' });
        return true;
      }
      case 'nick': {
        if (!server || !parsed.argsText) return true;
        await api.setMemberNickname(server.id, parsed.argsText);
        await qc.invalidateQueries({ queryKey: queryKeys.servers });
        pushToast({ title: `Nickname updated to "${parsed.argsText}"`, tone: 'success' });
        return true;
      }
      case 'watch': {
        const url = parsed.argsText.trim();
        if (server && url) {
          const voiceCh = server.channels.find((c) => c.type === 'voice');
          if (voiceCh) {
            const ytId = extractYouTubeId(url);
            const session = {
              id: `wp-${Date.now()}`,
              channelId: voiceCh.id,
              serverId: server.id,
              hostUserId: user.id,
              title: ytId ? `YouTube (${ytId})` : 'Watch Party',
              videoUrl: ytId
                ? `https://www.youtube.com/embed/${ytId}?autoplay=1&enablejsapi=1`
                : url,
              sourceType: (ytId ? 'youtube' : 'direct') as 'youtube' | 'direct',
              mode: 'video' as const,
              posterUrl: STITCH_ASSETS.cinemaStill,
              isPlaying: true,
              positionSec: 0,
              durationSec: 300,
              seq: 1,
              updatedAtMs: Date.now(),
              hostOnlyControls: false,
              viewerIds: [user.id],
              queue: [],
            };
            await api.persistWatchParty(voiceCh.id, session);
            realtime.send('watch.start', { channelId: voiceCh.id, session });
            onJoinDefaultVoice?.(url);
          }
        } else {
          onJoinDefaultVoice?.();
        }
        return true;
      }
      case 'movie': {
        const sub = (parsed.parts[0] || '').toLowerCase();
        const botMsg =
          sub === 'trivia'
            ? '🎬 **MovieBot Trivia**: In *Spirited Away* (2001), Studio Ghibli animated the entire bathhouse sequence without a completed script—Hayao Miyazaki drew storyboards as production rolled.'
            : '🎬 **MovieBot Picks**: *Aftersun (2022)*, *Blade Runner 2049*, or *Across the Spider-Verse*. Start one with `/watch <url>`.';
        const saved = await api.triggerWebhook(channelId, 'MovieBot', botMsg);
        realtime.send('message.create', { channelId, message: saved });
        return true;
      }
      default:
        return false;
    }
  };

  const sendMessage = async (
    retryMessage?: Message,
    poll?: PollData,
    overrideAttachments?: Attachment[]
  ) => {
    if (!user || !canSend) return;
    if (!clientRateLimiter.check(`msg:${channelId}:${user.id}`, 6, 5000).allowed) {
      pushToast({
        title: 'Slow down a moment',
        description: 'Please wait a few seconds before sending again.',
        tone: 'warning',
      });
      return;
    }

    const content = retryMessage ? retryMessage.content : draft.trim();
    if (!retryMessage && !poll && content.startsWith('/')) {
      if (await executeSlashCommand(content)) return;
    }

    const attachments = retryMessage
      ? retryMessage.attachments
      : overrideAttachments ?? pendingAttachments;
    const replyId = retryMessage ? retryMessage.replyToId : replyTo?.id;
    if (!content && attachments.length === 0 && !poll) return;

    const nonce =
      retryMessage?.clientNonce || `nonce-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    if (!retryMessage) {
      if (!poll && !overrideAttachments) {
        setDraft('');
        setPendingAttachments([]);
        setReplyTo(null);
        setMentionQuery(null);
      }
      appendOptimisticMessage({
        id: `temp-${nonce}`,
        channelId,
        authorId: user.id,
        content,
        createdAt: new Date().toISOString(),
        replyToId: replyId,
        attachments,
        poll,
        reactions: [],
        pinned: false,
        mentions: [],
        clientNonce: nonce,
        pending: true,
      });
    } else {
      replaceOptimisticMessage(nonce, { ...retryMessage, pending: true, failed: false });
    }

    try {
      const saved = await api.sendMessage(channelId, {
        content,
        replyToId: replyId,
        attachments,
        poll,
        clientNonce: nonce,
      });
      replaceOptimisticMessage(nonce, saved);
      realtime.send('message.create', { channelId, message: saved });
      if (dmConversation) qc.invalidateQueries({ queryKey: queryKeys.dms });
      if (server) {
        void api.awardXp(server.id, 10, 15_000).then((xpRes) => {
          if (xpRes.leveledUp) {
            pushToast({ title: `Level up — Level ${xpRes.newLevel}`, tone: 'success' });
          }
        });
      }
    } catch (err) {
      replaceOptimisticMessage(nonce, null, true);
      pushToast({
        title: err instanceof Error ? err.message : 'Message failed to send',
        tone: 'error',
      });
    }
  };

  const removeMessageFromCache = (messageId: string) => {
    qc.setQueryData<InfiniteData<PaginatedMessages>>(queryKeys.messages(channelId), (old) => {
      if (!old) return old;
      return {
        ...old,
        pages: old.pages.map((p) => ({
          ...p,
          messages: p.messages.filter((m) => m.id !== messageId),
        })),
      };
    });
  };

  return {
    updateMessages,
    removeMessageFromCache,
    processSingleUpload,
    enqueueFiles,
    cancelUpload,
    sendMessage,
  };
}

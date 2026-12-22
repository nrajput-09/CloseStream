import { useEffect } from 'react';
import { type InfiniteData, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';
import type { PaginatedMessages } from '../../types';
import {
  playCinemaChime,
  playSoundboardCue,
  showDesktopNotification,
} from '../notifications/notificationHelper';

export function useAppRealtime(isQuietHours: () => boolean) {
  const qc = useQueryClient();
  const userId = useAppStore((s) => s.user?.id ?? null);
  const setUser = useAppStore((s) => s.setUser);
  const preferences = useAppStore((s) => s.preferences);
  const setConnectionStatus = useAppStore((s) => s.setConnectionStatus);
  const setTypingUser = useAppStore((s) => s.setTypingUser);
  const upsertVoiceParticipant = useAppStore((s) => s.upsertVoiceParticipant);
  const removeVoiceParticipant = useAppStore((s) => s.removeVoiceParticipant);
  const setChannelRecorder = useAppStore((s) => s.setChannelRecorder);
  const setWatchParty = useAppStore((s) => s.setWatchParty);

  useEffect(() => {
    const unsubStatus = realtime.onStatus((s) => {
      setConnectionStatus(s);
      if (s === 'connected') {
        // Catch messages and membership updates missed during a disconnect.
        void qc.invalidateQueries({ queryKey: ['messages'] });
        void qc.invalidateQueries({ queryKey: queryKeys.friends });
        void qc.invalidateQueries({ queryKey: queryKeys.dms });
        void qc.invalidateQueries({ queryKey: queryKeys.servers });
        void qc.invalidateQueries({ queryKey: queryKeys.users });
      }
    });

    const unsubMsgCreate = realtime.on('message.create', ({ channelId: cid, message }) => {
      qc.setQueryData<InfiniteData<PaginatedMessages>>(queryKeys.messages(cid), (old) => {
        if (!old || old.pages.length === 0) {
          return {
            pages: [{ messages: [message], nextCursor: null, hasMore: false }],
            pageParams: [undefined],
          };
        }
        const exists = old.pages.some((p) => p.messages.some((m) => m.id === message.id));
        if (exists) return old;
        if (message.clientNonce && old.pages.some((p) => p.messages.some((m) => m.clientNonce === message.clientNonce && m.authorId === message.authorId))) {
          return { ...old, pages: old.pages.map((p) => ({ ...p, messages: p.messages.map((m) => m.clientNonce === message.clientNonce && m.authorId === message.authorId ? message : m) })) };
        }
        const pages = [...old.pages];
        const last = pages.length - 1;
        pages[last] = { ...pages[last], messages: [...pages[last].messages, message] };
        return { ...old, pages };
      });
      if (message.authorId !== useAppStore.getState().user?.id && !isQuietHours()) {
        if (preferences.soundEffects) playCinemaChime('message');
        if (preferences.desktopNotifications) {
          showDesktopNotification('New message in CloseStream', message.content);
        }
      }
    });

    const unsubMsgUpdate = realtime.on('message.update', ({ channelId: cid, message }) => {
      qc.setQueryData<InfiniteData<PaginatedMessages>>(queryKeys.messages(cid), (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((p) => ({
            ...p,
            messages: p.messages.map((m) => (m.id === message.id ? message : m)),
          })),
        };
      });
    });

    const unsubMsgDelete = realtime.on('message.delete', ({ channelId: cid, messageId }) => {
      qc.setQueryData<InfiniteData<PaginatedMessages>>(queryKeys.messages(cid), (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((p) => ({
            ...p,
            messages: p.messages.filter((m) => m.id !== messageId),
          })),
        };
      });
    });

    const unsubReactionAdd = realtime.on(
      'reaction.add',
      ({ channelId: cid, messageId, emoji, userId: uid }) => {
        qc.setQueryData<InfiniteData<PaginatedMessages>>(queryKeys.messages(cid), (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((p) => ({
              ...p,
              messages: p.messages.map((m) => {
                if (m.id !== messageId) return m;
                const found = m.reactions.find((r) => r.emoji === emoji);
                const reactions = found
                  ? m.reactions.map((r) =>
                      r.emoji === emoji && !r.userIds.includes(uid)
                        ? { ...r, userIds: [...r.userIds, uid] }
                        : r
                    )
                  : [...m.reactions, { emoji, userIds: [uid] }];
                return { ...m, reactions };
              }),
            })),
          };
        });
      }
    );

    const unsubReactionRemove = realtime.on(
      'reaction.remove',
      ({ channelId: cid, messageId, emoji, userId: uid }) => {
        qc.setQueryData<InfiniteData<PaginatedMessages>>(queryKeys.messages(cid), (old) => {
          if (!old) return old;
          return {
            ...old,
            pages: old.pages.map((p) => ({
              ...p,
              messages: p.messages.map((m) => {
                if (m.id !== messageId) return m;
                const reactions = m.reactions
                  .map((r) =>
                    r.emoji === emoji
                      ? { ...r, userIds: r.userIds.filter((x) => x !== uid) }
                      : r
                  )
                  .filter((r) => r.userIds.length > 0);
                return { ...m, reactions };
              }),
            })),
          };
        });
      }
    );

    const applyPollUpdate = ({
      channelId: cid,
      message,
    }: {
      channelId: string;
      message: PaginatedMessages['messages'][number];
    }) => {
      qc.setQueryData<InfiniteData<PaginatedMessages>>(queryKeys.messages(cid), (old) => {
        if (!old) return old;
        return {
          ...old,
          pages: old.pages.map((p) => ({
            ...p,
            messages: p.messages.map((m) => (m.id === message.id ? message : m)),
          })),
        };
      });
    };

    const unsubPollVote = realtime.on('poll.vote', applyPollUpdate);
    const unsubPollClose = realtime.on('poll.close', applyPollUpdate);

    const unsubThreadCreate = realtime.on('thread.create', ({ channelId: cid }) => {
      qc.invalidateQueries({ queryKey: queryKeys.threads(cid) });
    });

    const unsubThreadMessage = realtime.on('thread.message', ({ channelId: cid, threadId }) => {
      qc.invalidateQueries({ queryKey: queryKeys.threads(cid) });
      qc.invalidateQueries({ queryKey: queryKeys.threadMessages(threadId) });
    });

    const unsubTyping = realtime.on('typing.start', ({ channelId: cid, userId: uid, username }) => {
      setTypingUser(cid, uid, username);
    });

    const unsubPresence = realtime.on('presence.update', ({ userId: uid, presence, customStatus }) => {
      qc.invalidateQueries({ queryKey: queryKeys.users });
      const current = useAppStore.getState().user;
      if (uid === current?.id && current) {
        setUser({ ...current, presence, customStatus });
      }
    });

    const unsubPresenceActivity = realtime.on('presence.activity', () => {
      qc.invalidateQueries({ queryKey: queryKeys.users });
    });

    const unsubVoiceJoin = realtime.on('voice.join', ({ participant }) => {
      upsertVoiceParticipant(participant);
    });

    const unsubVoiceState = realtime.on('voice.state', ({ participant }) => {
      upsertVoiceParticipant(participant);
    });

    const unsubStageState = realtime.on('stage.state', ({ participant }) => {
      upsertVoiceParticipant(participant);
    });

    const unsubVoiceRecording = realtime.on('voice.recording', ({ channelId: cid, userId: uid, active }) => {
      setChannelRecorder(cid, uid, active);
    });

    const unsubVoiceLeave = realtime.on('voice.leave', ({ channelId: cid, userId: uid }) => {
      removeVoiceParticipant(cid, uid);
      setChannelRecorder(cid, uid, false);
      const wp = useAppStore.getState().watchPartyByChannel[cid];
      if (wp && wp.hostUserId === uid) {
        const remaining = (useAppStore.getState().voiceParticipantsByChannel[cid] || []).filter(
          (p) => p.userId !== uid
        );
        if (remaining.length > 0) {
          const nextHost = remaining[0].userId;
          const updated = { ...wp, hostUserId: nextHost };
          setWatchParty(cid, updated);
          void api.persistWatchParty(cid, updated);
        }
      }
    });

    const unsubWatchStart = realtime.on('watch.start', ({ channelId: cid, session }) => {
      setWatchParty(cid, session);
    });

    const unsubWatchPlay = realtime.on(
      'watch.play',
      ({ channelId: cid, seq, timestampMs, positionSec }) => {
        const current = useAppStore.getState().watchPartyByChannel[cid];
        if (!current || seq <= current.seq) return;
        setWatchParty(cid, {
          ...current,
          isPlaying: true,
          seq,
          updatedAtMs: timestampMs,
          positionSec,
        });
      }
    );

    const unsubWatchPause = realtime.on(
      'watch.pause',
      ({ channelId: cid, seq, timestampMs, positionSec }) => {
        const current = useAppStore.getState().watchPartyByChannel[cid];
        if (!current || seq <= current.seq) return;
        setWatchParty(cid, {
          ...current,
          isPlaying: false,
          seq,
          updatedAtMs: timestampMs,
          positionSec,
        });
      }
    );

    const unsubWatchSeek = realtime.on(
      'watch.seek',
      ({ channelId: cid, seq, timestampMs, positionSec }) => {
        const current = useAppStore.getState().watchPartyByChannel[cid];
        if (!current || seq <= current.seq) return;
        setWatchParty(cid, {
          ...current,
          seq,
          updatedAtMs: timestampMs,
          positionSec,
        });
      }
    );

    const unsubWatchStop = realtime.on('watch.stop', ({ channelId: cid }) => {
      setWatchParty(cid, null);
    });

    const unsubWatchHost = realtime.on(
      'watch.host',
      ({ channelId: cid, hostUserId, hostOnlyControls }) => {
        const current = useAppStore.getState().watchPartyByChannel[cid];
        if (!current) return;
        setWatchParty(cid, { ...current, hostUserId, hostOnlyControls });
      }
    );

    const unsubWatchQueue = realtime.on('watch.queue', ({ channelId: cid, queue }) => {
      const current = useAppStore.getState().watchPartyByChannel[cid];
      if (!current) return;
      setWatchParty(cid, { ...current, queue });
    });

    const unsubWatchSubtitles = realtime.on(
      'watch.subtitles',
      ({ channelId: cid, subtitleUrl, subtitleLabel }) => {
        const current = useAppStore.getState().watchPartyByChannel[cid];
        if (!current) return;
        setWatchParty(cid, { ...current, subtitleUrl, subtitleLabel });
      }
    );

    const unsubEventSync = realtime.on('event.sync', () => {
      qc.invalidateQueries({ queryKey: ['events'] });
    });

    const unsubVaultSync = realtime.on('vault.sync', () => {
      qc.invalidateQueries({ queryKey: ['sharedFiles'] });
    });

    const unsubVoiceSoundboard = realtime.on(
      'voice.soundboard',
      ({ channelId: cid, userId: uid, cue }) => {
        const state = useAppStore.getState();
        if (
          cid === state.activeVoiceChannelId &&
          uid !== state.user?.id &&
          !state.deafened &&
          preferences.soundEffects &&
          !isQuietHours()
        ) {
          playSoundboardCue(cue);
        }
      }
    );

    const unsubServerSync = realtime.on('server.sync', () => {
      qc.invalidateQueries({ queryKey: queryKeys.servers });
    });

    const unsubDmRead = realtime.on('dm.read', () => {
      qc.invalidateQueries({ queryKey: queryKeys.dms });
    });

    const unsubDmSync = realtime.on('dm.sync', () => {
      qc.invalidateQueries({ queryKey: queryKeys.dms });
      qc.invalidateQueries({ queryKey: queryKeys.users });
    });
    const unsubFriendSync = realtime.on('friend.sync', () => {
      qc.invalidateQueries({ queryKey: queryKeys.friends });
      qc.invalidateQueries({ queryKey: queryKeys.users });
    });

    const unsubNotes = realtime.on('notes.update', ({ channelId: cid, note }) => {
      qc.setQueryData(queryKeys.notes(cid), note);
    });

    const unsubTodos = realtime.on('todos.update', ({ channelId: cid, todos }) => {
      qc.setQueryData(queryKeys.todos(cid), todos);
    });

    return () => {
      unsubStatus();
      unsubMsgCreate();
      unsubMsgUpdate();
      unsubMsgDelete();
      unsubReactionAdd();
      unsubReactionRemove();
      unsubPollVote();
      unsubPollClose();
      unsubThreadCreate();
      unsubThreadMessage();
      unsubTyping();
      unsubPresence();
      unsubPresenceActivity();
      unsubVoiceJoin();
      unsubVoiceState();
      unsubStageState();
      unsubVoiceRecording();
      unsubVoiceLeave();
      unsubWatchStart();
      unsubWatchPlay();
      unsubWatchPause();
      unsubWatchSeek();
      unsubWatchStop();
      unsubWatchHost();
      unsubWatchQueue();
      unsubWatchSubtitles();
      unsubEventSync();
      unsubVaultSync();
      unsubVoiceSoundboard();
      unsubServerSync();
      unsubDmRead();
      unsubDmSync();
      unsubFriendSync();
      unsubNotes();
      unsubTodos();
    };
  }, [
    qc,
    userId,
    preferences.soundEffects,
    preferences.desktopNotifications,
    isQuietHours,
    setConnectionStatus,
    setTypingUser,
    setUser,
    upsertVoiceParticipant,
    removeVoiceParticipant,
    setChannelRecorder,
    setWatchParty,
  ]);
}

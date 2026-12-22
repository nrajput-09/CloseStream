import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { can, Permission } from '../../lib/permissions';
import { realtime } from '../../lib/realtime';
import { rtcAdapter, type RtcMediaError } from '../../lib/rtc/adapter';
import { useAppStore } from '../../store/useAppStore';
import type { Channel, Server } from '../../types';
import { playCinemaChime } from '../notifications/notificationHelper';

export function useVoiceConnection(
  isQuietHours: () => boolean,
  voiceChannel?: Channel
) {
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const preferences = useAppStore((s) => s.preferences);
  const activeVoiceChannelId = useAppStore((s) => s.activeVoiceChannelId);
  const micMuted = useAppStore((s) => s.micMuted);
  const deafened = useAppStore((s) => s.deafened);
  const screenSharing = useAppStore((s) => s.screenSharing);
  const watchPartyByChannel = useAppStore((s) => s.watchPartyByChannel);
  const openModal = useAppStore((s) => s.openModal);
  const setActiveVoiceRoom = useAppStore((s) => s.setActiveVoiceRoom);
  const setVoiceViewActive = useAppStore((s) => s.setVoiceViewActive);
  const setWatchTheaterOpen = useAppStore((s) => s.setWatchTheaterOpen);
  const setMicMuted = useAppStore((s) => s.setMicMuted);
  const setDeafened = useAppStore((s) => s.setDeafened);
  const setCameraOn = useAppStore((s) => s.setCameraOn);
  const setScreenSharing = useAppStore((s) => s.setScreenSharing);
  const setLocalSpeaking = useAppStore((s) => s.setLocalSpeaking);
  const setPttActive = useAppStore((s) => s.setPttActive);
  const upsertVoiceParticipant = useAppStore((s) => s.upsertVoiceParticipant);
  const removeVoiceParticipant = useAppStore((s) => s.removeVoiceParticipant);
  const setChannelRecorder = useAppStore((s) => s.setChannelRecorder);
  const pushToast = useAppStore((s) => s.pushToast);

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [mediaError, setMediaError] = useState<RtcMediaError | null>(null);

  useEffect(() => {
    const unsub = rtcAdapter.onEvent((ev) => {
      if (ev.type === 'remote-stream' && ev.userId && ev.stream) {
        const stream = ev.stream;
        const uid = ev.userId;
        setRemoteStreams((prev) => ({ ...prev, [uid]: stream }));
      } else if (ev.type === 'remote-stream-removed' && ev.userId) {
        const uid = ev.userId;
        setRemoteStreams((prev) => {
          const next = { ...prev };
          delete next[uid];
          return next;
        });
      } else if (ev.type === 'speaking' && typeof ev.speaking === 'boolean') {
        const state = useAppStore.getState();
        setLocalSpeaking(ev.speaking);
        if (state.user && state.activeVoiceChannelId) {
          const participant = {
            userId: state.user.id,
            channelId: state.activeVoiceChannelId,
            muted: state.micMuted,
            deafened: state.deafened,
            cameraOn: state.cameraOn,
            screenSharing: state.screenSharing,
            speaking: state.micMuted ? false : ev.speaking,
          };
          upsertVoiceParticipant(participant);
          realtime.send('voice.state', { participant });
        }
      } else if (ev.type === 'screen-ended') {
        const state = useAppStore.getState();
        setScreenSharing(false);
        setScreenStream(null);
        if (state.user && state.activeVoiceChannelId) {
          const participant = {
            userId: state.user.id,
            channelId: state.activeVoiceChannelId,
            muted: state.micMuted,
            deafened: state.deafened,
            cameraOn: state.cameraOn,
            screenSharing: false,
            speaking: state.localSpeaking,
          };
          upsertVoiceParticipant(participant);
          realtime.send('voice.state', { participant });
          void api.persistVoiceState(participant);
        }
      } else if (ev.type === 'error' && ev.error) {
        setMediaError(ev.error);
      }
    });
    return unsub;
  }, [setLocalSpeaking, setScreenSharing, upsertVoiceParticipant]);

  useEffect(() => {
    if (!preferences.pushToTalk || !activeVoiceChannelId) {
      setPttActive(false);
      return;
    }

    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || target.isContentEditable;
    };

    const matchesKey = (e: KeyboardEvent) =>
      e.code === preferences.pushToTalkKey || e.key === preferences.pushToTalkKey;

    const onDown = (e: KeyboardEvent) => {
      if (e.repeat || isInputFocused(e.target) || !matchesKey(e)) return;
      if (preferences.pushToTalkKey === 'Space') e.preventDefault();
      setPttActive(true);
      if (!useAppStore.getState().deafened) {
        rtcAdapter.setAudioEnabled(true);
      }
    };

    const onUp = (e: KeyboardEvent) => {
      if (!matchesKey(e)) return;
      setPttActive(false);
      rtcAdapter.setAudioEnabled(false);
    };

    rtcAdapter.setAudioEnabled(false);
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      setPttActive(false);
    };
  }, [preferences.pushToTalk, preferences.pushToTalkKey, activeVoiceChannelId, setPttActive]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openModal({ type: 'quick-switcher' });
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        const next = !useAppStore.getState().micMuted;
        setMicMuted(next);
        rtcAdapter.setAudioEnabled(!next);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const next = !useAppStore.getState().deafened;
        setDeafened(next);
        rtcAdapter.setAudioEnabled(!next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openModal, setMicMuted, setDeafened]);

  useEffect(() => {
    setScreenStream(rtcAdapter.getScreenStream());
  }, [screenSharing]);

  useEffect(() => {
    let wasDisconnected = false;
    return realtime.onStatus((status) => {
      if (status !== 'connected') {
        wasDisconnected = true;
        return;
      }
      if (!wasDisconnected) return;
      wasDisconnected = false;
      const state = useAppStore.getState();
      if (!state.user || !state.activeVoiceChannelId) return;
      const participant = state.voiceParticipantsByChannel[state.activeVoiceChannelId]?.find((p) => p.userId === state.user?.id);
      if (participant) realtime.send('voice.join', { participant });
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    let nextRich = '';
    if (preferences.showActivity && activeVoiceChannelId) {
      const wp = watchPartyByChannel[activeVoiceChannelId];
      if (wp) {
        nextRich = wp.mode === 'music' ? `Listening to ${wp.title}` : `Watching ${wp.title}`;
      } else if (voiceChannel) {
        nextRich =
          voiceChannel.type === 'stage'
            ? `On stage · ${voiceChannel.name}`
            : `In voice · ${voiceChannel.name}`;
      }
    }
    if ((user.richPresence || '') === nextRich) return;
    let cancelled = false;
    api
      .updateMe({ richPresence: nextRich })
      .then((updated) => {
        if (!cancelled) {
          setUser(updated);
          realtime.send('presence.activity', { userId: updated.id, richPresence: nextRich });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user, preferences.showActivity, activeVoiceChannelId, watchPartyByChannel, voiceChannel, setUser]);

  const joinVoiceChannel = useCallback(
    async (srv: Server, ch: Channel, openTheater = false) => {
      if (!user) return;
      if (!can(user, srv, ch, Permission.CONNECT_VOICE)) {
        pushToast({ title: 'Permission required to join voice', tone: 'warning' });
        return;
      }

      setMediaError(null);
      const previousRoom = useAppStore.getState().activeVoiceChannelId;
      if (previousRoom && previousRoom !== ch.id) {
        realtime.send('voice.leave', { channelId: previousRoom, userId: user.id });
        void api.persistVoiceLeave(previousRoom, user.id);
        removeVoiceParticipant(previousRoom, user.id);
      }
      setRemoteStreams({});
      setCameraOn(false);
      setScreenSharing(false);
      setActiveVoiceRoom(srv.id, ch.id);
      setVoiceViewActive(true);
      setWatchTheaterOpen(openTheater);

      const res = await rtcAdapter.join(ch.id, user.id, {
        audioDeviceId: preferences.defaultInputDeviceId || undefined,
      });
      setLocalStream(res.localStream);
      rtcAdapter.setAudioEnabled(!preferences.pushToTalk && !micMuted && !deafened);
      if (res.error) setMediaError(res.error);

      const isSpeaker = ch.type !== 'stage' || can(user, srv, ch, Permission.MODERATE_MEMBERS);
      const participant = {
        userId: user.id,
        channelId: ch.id,
        muted: preferences.pushToTalk ? true : micMuted,
        deafened,
        cameraOn: false,
        screenSharing: false,
        speaking: false,
        isStageSpeaker: ch.type === 'stage' ? isSpeaker : undefined,
        raisedHand: false,
      };
      upsertVoiceParticipant(participant);
      realtime.send('voice.join', { participant });
      void api.persistVoiceState(participant);
      if (preferences.soundEffects && !isQuietHours()) playCinemaChime('join');
      navigate(`/app/server/${srv.id}/channel/${ch.id}`);
    },
    [
      user,
      preferences.defaultInputDeviceId,
      preferences.soundEffects,
      preferences.pushToTalk,
      micMuted,
      deafened,
      isQuietHours,
      pushToast,
      setActiveVoiceRoom,
      setVoiceViewActive,
      setWatchTheaterOpen,
      upsertVoiceParticipant,
      removeVoiceParticipant,
      setCameraOn,
      setScreenSharing,
      navigate,
    ]
  );

  const leaveVoiceChannel = useCallback(() => {
    if (!user || !activeVoiceChannelId) return;
    const prevChannelId = activeVoiceChannelId;
    rtcAdapter.leave();
    setLocalStream(null);
    setScreenStream(null);
    setRemoteStreams({});
    setMediaError(null);
    setCameraOn(false);
    setScreenSharing(false);
    setLocalSpeaking(false);
    setPttActive(false);
    setActiveVoiceRoom(null, null);
    setVoiceViewActive(false);
    setWatchTheaterOpen(false);
    removeVoiceParticipant(prevChannelId, user.id);
    setChannelRecorder(prevChannelId, user.id, false);
    realtime.send('voice.leave', { channelId: prevChannelId, userId: user.id });
    void api.persistVoiceLeave(prevChannelId, user.id);
    if (preferences.soundEffects && !isQuietHours()) playCinemaChime('leave');
  }, [
    user,
    activeVoiceChannelId,
    preferences.soundEffects,
    isQuietHours,
    setCameraOn,
    setScreenSharing,
    setLocalSpeaking,
    setPttActive,
    setActiveVoiceRoom,
    setVoiceViewActive,
    setWatchTheaterOpen,
    removeVoiceParticipant,
    setChannelRecorder,
  ]);

  return {
    localStream,
    screenStream,
    remoteStreams,
    mediaError,
    joinVoiceChannel,
    leaveVoiceChannel,
  };
}

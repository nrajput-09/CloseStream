import { api } from '../../lib/api';
import { clientRateLimiter } from '../../lib/rateLimit';
import { realtime } from '../../lib/realtime';
import { rtcAdapter } from '../../lib/rtc/adapter';
import type { Channel, SoundboardCueId, User, UserPreferences, VoiceParticipant } from '../../types';
import { playCinemaChime, playSoundboardCue } from '../notifications/notificationHelper';

export function useVoiceActions({
  user,
  channel,
  participants,
  micMuted,
  deafened,
  cameraOn,
  screenSharing,
  localSpeaking,
  isStageChannel,
  canModerateStage,
  canUseSoundboard,
  preferences,
  soundboardVolume,
  shareWithAudio,
  shareQuality,
  setMicMuted,
  setDeafened,
  setCameraOn,
  setScreenSharing,
  upsertVoiceParticipant,
  updatePreferences,
  closePopover,
  pushToast,
}: {
  user: User | null;
  channel: Channel;
  participants: VoiceParticipant[];
  micMuted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  localSpeaking: boolean;
  isStageChannel: boolean;
  canModerateStage: boolean;
  canUseSoundboard: boolean;
  preferences: UserPreferences;
  soundboardVolume: number;
  shareWithAudio: boolean;
  shareQuality: 'crisp' | 'smooth';
  setMicMuted: (v: boolean) => void;
  setDeafened: (v: boolean) => void;
  setCameraOn: (v: boolean) => void;
  setScreenSharing: (v: boolean) => void;
  upsertVoiceParticipant: (p: VoiceParticipant) => void;
  updatePreferences: (patch: Partial<UserPreferences>) => void;
  closePopover: () => void;
  pushToast: (t: { title: string; description?: string; tone: 'info' | 'success' | 'warning' | 'error' }) => void;
}) {
  const emitMyState = (patch: Partial<VoiceParticipant>) => {
    if (!user) return;
    const meExisting = participants.find((p) => p.userId === user.id);
    const next: VoiceParticipant = {
      userId: user.id,
      channelId: channel.id,
      muted: patch.muted ?? micMuted,
      deafened: patch.deafened ?? deafened,
      cameraOn: patch.cameraOn ?? cameraOn,
      screenSharing: patch.screenSharing ?? screenSharing,
      speaking: (patch.muted ?? micMuted) ? false : patch.speaking ?? localSpeaking,
      raisedHand: patch.raisedHand ?? meExisting?.raisedHand ?? false,
      isStageSpeaker:
        patch.isStageSpeaker ?? meExisting?.isStageSpeaker ?? (!isStageChannel || canModerateStage),
    };
    upsertVoiceParticipant(next);
    realtime.send('voice.state', { participant: next });
    void api.persistVoiceState(next);
  };

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    rtcAdapter.setAudioEnabled(!next);
    emitMyState({ muted: next });
  };

  const toggleDeafen = () => {
    const next = !deafened;
    setDeafened(next);
    const nextMute = next ? true : micMuted;
    rtcAdapter.setAudioEnabled(!nextMute);
    emitMyState({ deafened: next, muted: nextMute });
  };

  const toggleCamera = async () => {
    const next = !cameraOn;
    const err = await rtcAdapter.setVideoEnabled(next, preferences.defaultCameraDeviceId || undefined);
    if (err) {
      pushToast({ title: 'Camera unavailable', description: err.message, tone: 'warning' });
      return;
    }
    setCameraOn(next);
    emitMyState({ cameraOn: next });
  };

  const startScreenShare = async () => {
    closePopover();
    const res = await rtcAdapter.startScreenShare({ withAudio: shareWithAudio, quality: shareQuality });
    if (res.error || !res.stream) {
      pushToast({ title: 'Screen share unavailable', description: res.error?.message || 'Canceled.', tone: 'info' });
      return;
    }
    setScreenSharing(true);
    emitMyState({ screenSharing: true });
    if (preferences.soundEffects) playCinemaChime('join');
  };

  const stopScreenShare = () => {
    rtcAdapter.stopScreenShare();
    setScreenSharing(false);
    closePopover();
    emitMyState({ screenSharing: false });
  };

  const triggerSoundboard = (cue: SoundboardCueId, label: string, audioDataUrl?: string, clipId?: string) => {
    if (!user) return;
    if (!canUseSoundboard) {
      pushToast({ title: 'Your role cannot use the soundboard here', tone: 'warning' });
      return;
    }
    if (!clientRateLimiter.check(`soundboard:${user.id}`, 3, 5000).allowed) {
      pushToast({ title: 'Soundboard cooldown active (3 per 5s)', tone: 'warning' });
      return;
    }
    if (audioDataUrl) {
      const audio = new Audio(audioDataUrl);
      audio.volume = soundboardVolume / 100;
      void audio.play().catch(() => {});
    } else {
      playSoundboardCue(cue);
    }
    realtime.send('voice.soundboard', { channelId: channel.id, userId: user.id, cue, clipId });
    pushToast({ title: `Played ${label}`, tone: 'info' });
  };

  const updateStageParticipant = (vp: VoiceParticipant, patch: Partial<VoiceParticipant>) => {
    const next: VoiceParticipant = { ...vp, ...patch };
    upsertVoiceParticipant(next);
    realtime.send('stage.state', { channelId: channel.id, participant: next });
    void api.persistVoiceState(next);
  };

  const uploadCustomBg = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updatePreferences({ virtualBg: 'custom', customBgUrl: reader.result });
        pushToast({ title: 'Backdrop applied', tone: 'success' });
      }
    };
    reader.readAsDataURL(file);
  };

  return {
    emitMyState,
    toggleMic,
    toggleDeafen,
    toggleCamera,
    startScreenShare,
    stopScreenShare,
    triggerSoundboard,
    updateStageParticipant,
    uploadCustomBg,
  };
}

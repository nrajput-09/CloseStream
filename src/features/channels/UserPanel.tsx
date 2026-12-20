import { useState } from 'react';
import { Headphones, Mic, MicOff, Settings, VolumeX } from 'lucide-react';
import { Avatar, presenceDotClass, presenceLabel } from '../../components/ui/Primitives';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { rtcAdapter } from '../../lib/rtc/adapter';
import { useAppStore } from '../../store/useAppStore';
import type { PresenceStatus } from '../../types';

const STATUS_OPTIONS: PresenceStatus[] = ['online', 'idle', 'dnd', 'offline'];

export default function UserPanel() {
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const micMuted = useAppStore((s) => s.micMuted);
  const deafened = useAppStore((s) => s.deafened);
  const setMicMuted = useAppStore((s) => s.setMicMuted);
  const setDeafened = useAppStore((s) => s.setDeafened);
  const openModal = useAppStore((s) => s.openModal);
  const activeVoiceChannelId = useAppStore((s) => s.activeVoiceChannelId);
  const cameraOn = useAppStore((s) => s.cameraOn);
  const screenSharing = useAppStore((s) => s.screenSharing);
  const localSpeaking = useAppStore((s) => s.localSpeaking);
  const upsertVoiceParticipant = useAppStore((s) => s.upsertVoiceParticipant);

  const [statusMenuOpen, setStatusMenuOpen] = useState(false);

  if (!user) return null;

  const syncVoice = (nextMuted: boolean, nextDeafened: boolean) => {
    if (!activeVoiceChannelId) return;
    const participant = {
      userId: user.id,
      channelId: activeVoiceChannelId,
      muted: nextMuted,
      deafened: nextDeafened,
      cameraOn,
      screenSharing,
      speaking: nextMuted ? false : localSpeaking,
    };
    upsertVoiceParticipant(participant);
    realtime.send('voice.state', { participant });
    void api.persistVoiceState(participant);
  };

  const toggleMute = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    rtcAdapter.setAudioEnabled(!nextMuted);
    syncVoice(nextMuted, deafened);
  };

  const toggleDeafen = () => {
    const nextDeafened = !deafened;
    const nextMuted = nextDeafened ? true : micMuted;
    setDeafened(nextDeafened);
    rtcAdapter.setAudioEnabled(!nextMuted);
    syncVoice(nextMuted, nextDeafened);
  };

  const changePresence = async (presence: PresenceStatus) => {
    setStatusMenuOpen(false);
    try {
      const updated = await api.updateMe({ presence });
      setUser(updated);
      realtime.send('presence.update', {
        userId: updated.id,
        presence: updated.presence,
        customStatus: updated.customStatus,
      });
    } catch {
      // handled gracefully
    }
  };

  return (
    <div className="relative mt-auto border-t border-white/[0.07] bg-base/45 px-2.5 py-2.5 flex items-center justify-between gap-2 rounded-b-[18px]">
      {statusMenuOpen && (
        <div className="absolute bottom-full left-2 right-2 mb-2 rounded-[12px] bg-raised/95 border border-white/[0.09] p-1.5 shadow-2xl shadow-black/70 z-40">
          <p className="px-2.5 py-1 text-xs font-semibold uppercase tracking-wider text-muted">
            Set Presence
          </p>
          {STATUS_OPTIONS.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => changePresence(status)}
              className={`w-full px-2.5 py-1.5 rounded-[6px] text-xs font-medium flex items-center gap-2 cursor-pointer transition-colors ${
                user.presence === status
                  ? 'bg-high text-cream'
                  : 'text-secondary hover:bg-high/60 hover:text-cream'
              }`}
            >
              <span className={`w-2.5 h-2.5 rounded-full ${presenceDotClass(status)}`} />
              <span>{presenceLabel(status)}</span>
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        onClick={() => setStatusMenuOpen((v) => !v)}
        className="flex items-center gap-2.5 min-w-0 rounded-[6px] p-1 hover:bg-raised transition-colors text-left cursor-pointer"
        aria-label="Change presence status"
      >
        <Avatar
          src={user.avatarUrl}
          alt={user.displayName}
          presence={user.presence}
          sizeClass="w-9 h-9"
          ringBgClass="ring-base"
        />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-cream truncate">{user.displayName}</p>
          <p className="text-xs text-secondary truncate">
            {user.customStatus || presenceLabel(user.presence)}
          </p>
        </div>
      </button>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={toggleMute}
          title={micMuted ? 'Unmute (Ctrl+Shift+M)' : 'Mute (Ctrl+Shift+M)'}
          aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            micMuted ? 'bg-coral/20 text-coral' : 'text-secondary hover:text-cream hover:bg-raised'
          }`}
        >
          {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={toggleDeafen}
          title={deafened ? 'Undeafen (Ctrl+Shift+D)' : 'Deafen (Ctrl+Shift+D)'}
          aria-label={deafened ? 'Undeafen audio' : 'Deafen audio'}
          className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
            deafened ? 'bg-coral/20 text-coral' : 'text-secondary hover:text-cream hover:bg-raised'
          }`}
        >
          {deafened ? <VolumeX className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => openModal({ type: 'user-settings', tab: 'profile' })}
          title="User Settings"
          aria-label="Open User Settings"
          className="w-8 h-8 rounded-full text-secondary hover:text-cream hover:bg-raised flex items-center justify-center transition-colors cursor-pointer"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

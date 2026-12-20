import { Film, Mic, MicOff, PhoneOff, Volume2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { rtcAdapter } from '../../lib/rtc/adapter';
import { useAppStore } from '../../store/useAppStore';
import type { Channel, Server } from '../../types';

export function MiniCallBar({
  voiceServer,
  voiceChannel,
  onLeave,
}: {
  voiceServer: Server;
  voiceChannel: Channel;
  onLeave: () => void;
}) {
  const navigate = useNavigate();
  const micMuted = useAppStore((s) => s.micMuted);
  const setMicMuted = useAppStore((s) => s.setMicMuted);
  const setVoiceViewActive = useAppStore((s) => s.setVoiceViewActive);
  const setWatchTheaterOpen = useAppStore((s) => s.setWatchTheaterOpen);

  return (
    <div className="mt-2.5 rounded-[12px] bg-raised/90 backdrop-blur-md border border-white/[0.1] px-4 py-2.5 flex items-center justify-between gap-3 shadow-xl shadow-black/50 shrink-0">
      <button
        type="button"
        onClick={() => {
          setVoiceViewActive(true);
          navigate(`/app/server/${voiceServer.id}/channel/${voiceChannel.id}`);
        }}
        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
      >
        <Volume2 className="w-4 h-4 text-online shrink-0" />
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-cream truncate">
            Connected · {voiceChannel.name}
          </p>
          <p className="text-xs text-secondary truncate">{voiceServer.name}</p>
        </div>
      </button>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => {
            setVoiceViewActive(true);
            setWatchTheaterOpen(true);
            navigate(`/app/server/${voiceServer.id}/channel/${voiceChannel.id}`);
          }}
          className="px-3 py-1.5 rounded-[6px] bg-amber/15 text-amber text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer hover:bg-amber/25 transition-colors"
        >
          <Film className="w-3.5 h-3.5" /> Open watch party
        </button>
        <button
          type="button"
          onClick={() => {
            const next = !micMuted;
            setMicMuted(next);
            rtcAdapter.setAudioEnabled(!next);
          }}
          aria-label={micMuted ? 'Unmute' : 'Mute'}
          className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
            micMuted ? 'bg-coral text-base' : 'bg-panel text-cream hover:bg-high'
          }`}
        >
          {micMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <button
          type="button"
          onClick={onLeave}
          aria-label="Leave voice room"
          className="w-8 h-8 rounded-full bg-dnd text-cream flex items-center justify-center cursor-pointer hover:opacity-90 transition-opacity"
        >
          <PhoneOff className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

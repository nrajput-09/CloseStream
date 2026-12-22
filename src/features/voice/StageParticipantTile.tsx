import {
  ArrowDownCircle,
  ArrowUpCircle,
  Hand,
  Maximize2,
  MicOff,
  Monitor,
  Pin,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Avatar } from '../../components/ui/Primitives';
import type { User, VirtualBgMode, VoiceParticipant } from '../../types';
import StreamVideo from './StreamVideo';

export default function StageParticipantTile({
  vp,
  member,
  isMe,
  stream,
  deafened,
  virtualBgMode,
  customBgUrl,
  vol,
  remoteMutedLocally,
  isFocused,
  volumePopoverOpen,
  isStageChannel,
  canModerateStage,
  allowPromote,
  onToggleVolumePopover,
  onSetVolume,
  onToggleLocalMute,
  onToggleFocus,
  onStageUpdate,
}: {
  vp: VoiceParticipant;
  member: User | undefined;
  isMe: boolean;
  stream: MediaStream | null;
  deafened: boolean;
  virtualBgMode: VirtualBgMode;
  customBgUrl?: string;
  vol: number;
  remoteMutedLocally: boolean;
  isFocused: boolean;
  volumePopoverOpen: boolean;
  isStageChannel: boolean;
  canModerateStage: boolean;
  allowPromote: boolean;
  onToggleVolumePopover: () => void;
  onSetVolume: (volume: number) => void;
  onToggleLocalMute: () => void;
  onToggleFocus: () => void;
  onStageUpdate: (patch: Partial<VoiceParticipant>) => void;
}) {
  const isSpeaking = vp.speaking && !vp.muted;

  return (
    <div
      className={`relative rounded-[12px] bg-raised/80 border border-white/[0.08] p-4 min-h-[192px] flex flex-col items-center justify-center gap-3 overflow-hidden transition-shadow ${
        isSpeaking ? 'speaking-glow border-amber/60' : ''
      }`}
    >
      {!isMe && stream && stream.getVideoTracks().length === 0 && (
        <StreamVideo stream={stream} muted={deafened || remoteMutedLocally} volume={vol / 100} className="hidden" />
      )}
      <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
        {!isMe && (
          <button
            type="button"
            onClick={onToggleVolumePopover}
            title="Audio mix"
            aria-label={`Audio controls for ${member?.displayName || vp.userId}`}
            className={`w-8 h-8 rounded-full bg-panel/90 hover:bg-high flex items-center justify-center cursor-pointer ${
              remoteMutedLocally ? 'text-coral' : 'text-secondary hover:text-cream'
            }`}
          >
            {remoteMutedLocally ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        )}
        <button
          type="button"
          onClick={onToggleFocus}
          title={isFocused ? 'Unpin' : 'Pin tile'}
          aria-label={`Pin ${member?.displayName || vp.userId}`}
          className="w-8 h-8 rounded-full bg-panel/90 hover:bg-high text-secondary hover:text-cream flex items-center justify-center cursor-pointer"
        >
          {isFocused ? (
            <Pin className="w-3.5 h-3.5 text-amber" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {vp.raisedHand && (
        <span className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded-[6px] bg-amber text-base text-xs font-semibold inline-flex items-center gap-1">
          <Hand className="w-3 h-3" /> Hand raised
        </span>
      )}

      {volumePopoverOpen && !isMe && (
        <div className="absolute top-12 right-3 z-20 w-48 rounded-[12px] bg-panel border border-white/[0.1] p-3 shadow-xl flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-secondary">
            <span>Volume</span>
            <span className="font-mono text-cream">{vol}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={200}
            value={vol}
            onChange={(e) => onSetVolume(Number(e.target.value))}
            className="accent-amber w-full"
          />
          <button
            type="button"
            onClick={onToggleLocalMute}
            className={`w-full py-1.5 rounded-[6px] text-xs font-medium cursor-pointer ${
              remoteMutedLocally ? 'bg-coral text-base' : 'bg-raised text-cream hover:bg-high'
            }`}
          >
            {remoteMutedLocally ? 'Unmute for me' : 'Mute for me'}
          </button>
        </div>
      )}

      {stream && stream.getVideoTracks().length > 0 ? (
        <StreamVideo
          stream={stream}
          muted={isMe || deafened || remoteMutedLocally}
          volume={vol / 100}
          virtualBgMode={isMe ? virtualBgMode : 'none'}
          customBgUrl={customBgUrl}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <Avatar
          src={member?.avatarUrl}
          alt={member?.displayName || vp.userId}
          sizeClass="w-20 h-20"
        />
      )}

      <div className="relative z-10 mt-auto flex items-center gap-2 px-3 py-1 rounded-full bg-panel/90 border border-white/[0.08]">
        <span className="text-xs font-medium text-cream">
          {member?.displayName || vp.userId}
          {isMe ? ' (You)' : ''}
        </span>
        {vp.muted && <MicOff className="w-3.5 h-3.5 text-coral" />}
        {vp.deafened && <VolumeX className="w-3.5 h-3.5 text-coral" />}
        {vp.screenSharing && <Monitor className="w-3.5 h-3.5 text-amber" />}
        {isStageChannel && canModerateStage && !isMe && (
          <button
            type="button"
            onClick={() =>
              onStageUpdate({
                isStageSpeaker: allowPromote,
                raisedHand: false,
              })
            }
            title={allowPromote ? 'Bring on stage' : 'Move to audience'}
            className="text-amber hover:text-cream cursor-pointer"
          >
            {allowPromote ? (
              <ArrowUpCircle className="w-3.5 h-3.5" />
            ) : (
              <ArrowDownCircle className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}

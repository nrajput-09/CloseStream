import { Minimize2, PictureInPicture2 } from 'lucide-react';
import { Avatar, LiveBadge } from '../../components/ui/Primitives';
import type { User, VirtualBgMode, VoiceParticipant } from '../../types';
import StreamVideo from './StreamVideo';

export default function VoiceStage({
  stageUserId,
  stageParticipant,
  stageUser,
  isMe,
  liveStream,
  stageVideoRef,
  deafened,
  locallyMuted,
  volume,
  virtualBgMode,
  customBgUrl,
  onRequestPiP,
  onExitFocus,
}: {
  stageUserId: string;
  stageParticipant?: VoiceParticipant;
  stageUser?: User;
  isMe: boolean;
  liveStream: MediaStream | null;
  stageVideoRef: React.RefObject<HTMLVideoElement | null>;
  deafened: boolean;
  locallyMuted: boolean;
  volume: number;
  virtualBgMode: VirtualBgMode;
  customBgUrl?: string;
  onRequestPiP: () => void;
  onExitFocus: () => void;
}) {
  return (
    <div className="rounded-[12px] bg-base border border-white/[0.08] overflow-hidden relative aspect-video max-h-[380px] flex items-center justify-center">
      {liveStream ? (
        <StreamVideo
          stream={liveStream}
          videoRefOut={stageVideoRef}
          muted={isMe || deafened || locallyMuted}
          volume={volume}
          virtualBgMode={virtualBgMode}
          customBgUrl={customBgUrl}
          className="w-full h-full object-contain bg-black"
        />
      ) : (
        <div className="flex flex-col items-center gap-3 p-6 text-center">
          <Avatar
            src={stageUser?.avatarUrl}
            alt={stageUser?.displayName || stageUserId}
            sizeClass="w-20 h-20"
          />
          <div>
            <p className="text-base font-semibold text-cream">
              {stageUser?.displayName || stageUserId}
            </p>
            <p className="text-xs text-secondary mt-0.5">
              {stageParticipant?.screenSharing ? 'Sharing screen' : 'Pinned'}
            </p>
          </div>
        </div>
      )}

      <div className="absolute top-3 left-3 flex items-center gap-2">
        {stageParticipant?.screenSharing && <LiveBadge label="SCREEN" />}
        <span className="px-2.5 py-1 rounded-[6px] bg-panel/90 text-xs font-medium text-cream">
          {stageUser?.displayName || stageUserId}
        </span>
      </div>

      <div className="absolute top-3 right-3 flex items-center gap-1.5">
        {liveStream && (
          <button
            type="button"
            onClick={onRequestPiP}
            title="Picture-in-Picture"
            aria-label="Picture in Picture"
            className="w-8 h-8 rounded-full bg-panel/90 hover:bg-raised text-cream flex items-center justify-center cursor-pointer"
          >
            <PictureInPicture2 className="w-4 h-4" />
          </button>
        )}
        <button
          type="button"
          onClick={onExitFocus}
          aria-label="Exit focus stage"
          className="w-8 h-8 rounded-full bg-panel/90 hover:bg-raised text-cream flex items-center justify-center cursor-pointer"
        >
          <Minimize2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

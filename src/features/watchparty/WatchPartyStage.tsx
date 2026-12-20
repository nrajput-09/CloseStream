import { Film } from 'lucide-react';
import { SafeImage } from '../../components/ui/Primitives';
import { STITCH_ASSETS } from '../../lib/mock/seed';
import type { User, VoiceParticipant, WatchPartySession } from '../../types';
import FloatingPipBubbles from './FloatingPipBubbles';
import MusicVisualizer from './MusicVisualizer';
import { formatClock, type FloatingEmoji } from './watchPartyUtils';

export default function WatchPartyStage({
  session,
  activeVideoSrc,
  localDisplaySec,
  captionsEnabled,
  subtitleSize,
  subtitleColor,
  showFriendBubbles,
  friendBubbles,
  users,
  floatingEmojis,
  prefersReducedMotion,
  isHost,
  videoRef,
  audioRef,
  onPlayNext,
  onUpdateDuration,
}: {
  session: WatchPartySession;
  activeVideoSrc: string;
  localDisplaySec: number;
  captionsEnabled: boolean;
  subtitleSize: 'sm' | 'md' | 'lg';
  subtitleColor: string;
  showFriendBubbles: boolean;
  friendBubbles: VoiceParticipant[];
  users: User[];
  floatingEmojis: FloatingEmoji[];
  prefersReducedMotion: boolean;
  isHost: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  onPlayNext: () => void;
  onUpdateDuration: (duration: number) => void;
}) {
  return (
    <div className="relative rounded-[12px] overflow-hidden bg-black border border-white/[0.1] aspect-video">
      {session.mode === 'music' ? (
        <MusicVisualizer
          session={session}
          activeVideoSrc={activeVideoSrc}
          audioRef={audioRef}
          prefersReducedMotion={prefersReducedMotion}
          isHost={isHost}
          onPlayNext={onPlayNext}
          onUpdateDuration={onUpdateDuration}
        />
      ) : session.sourceType === 'youtube' ? (
        <iframe
          src={session.videoUrl}
          title={session.title}
          allow="autoplay; encrypted-media; fullscreen"
          className="w-full h-full border-0"
        />
      ) : session.sourceType === 'direct' || session.sourceType === 'local' ? (
        activeVideoSrc ? (
          <video
            ref={videoRef}
            src={activeVideoSrc}
            playsInline
            onEnded={() => {
              if (isHost && session.queue?.length) onPlayNext();
            }}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0 && d !== session.durationSec) onUpdateDuration(d);
            }}
            className="w-full h-full object-contain"
          >
            {session.subtitleUrl && captionsEnabled && (
              <track
                kind="subtitles"
                src={session.subtitleUrl}
                label={session.subtitleLabel || 'Subtitles'}
                default
              />
            )}
          </video>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-2">
            <Film className="w-8 h-8 text-amber" />
            <p className="font-display text-lg font-bold text-cream">{session.title}</p>
            <p className="text-xs text-secondary max-w-sm">
              Upload the file in this browser or share your screen from the voice call.
            </p>
          </div>
        )
      ) : (
        <div className="w-full h-full relative">
          <SafeImage
            src={session.posterUrl || STITCH_ASSETS.cinemaStill}
            alt={session.title}
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent" />
          <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
            <div>
              <p className="text-xs text-amber mb-1">
                {session.isPlaying ? 'Playing in sync' : 'Paused'}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-cream">
                {session.title}
              </h2>
            </div>
            <span className="font-mono text-sm px-3 py-1 rounded-[6px] bg-panel/90 border border-white/10 text-cream tabular-nums">
              {formatClock(localDisplaySec)}
            </span>
          </div>
        </div>
      )}

      {session.subtitleUrl && captionsEnabled && (
        <div
          style={{ color: subtitleColor }}
          className={`pointer-events-none absolute bottom-10 inset-x-8 text-center drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] ${
            subtitleSize === 'sm'
              ? 'text-xs'
              : subtitleSize === 'lg'
                ? 'text-lg font-semibold'
                : 'text-sm font-medium'
          }`}
        >
          <span className="px-2.5 py-0.5 rounded-[6px] bg-black/60">
            Captions: {session.subtitleLabel || 'On'}
          </span>
        </div>
      )}

      {showFriendBubbles && <FloatingPipBubbles participants={friendBubbles} users={users} />}

      <div className="pointer-events-none absolute inset-x-0 bottom-4 h-28 overflow-hidden">
        {floatingEmojis.map((fe) => (
          <span
            key={fe.id}
            style={{ left: `${fe.leftPct}%` }}
            className="absolute bottom-2 text-2xl drop-shadow-lg transition-opacity duration-500 opacity-95"
          >
            {fe.emoji}
          </span>
        ))}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import type { WatchPartySession } from '../../types';

export default function MusicVisualizer({
  session,
  activeVideoSrc,
  audioRef,
  prefersReducedMotion,
  isHost,
  onPlayNext,
  onUpdateDuration,
}: {
  session: WatchPartySession;
  activeVideoSrc: string;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  prefersReducedMotion: boolean;
  isHost: boolean;
  onPlayNext: () => void;
  onUpdateDuration: (duration: number) => void;
}) {
  const [eqBars, setEqBars] = useState<number[]>([35, 68, 52, 85, 42, 74, 60, 48, 79, 55, 64, 38]);

  useEffect(() => {
    if (!session.isPlaying || prefersReducedMotion) return;
    const id = window.setInterval(() => {
      setEqBars((prev) => prev.map(() => 18 + Math.round(Math.random() * 78)));
    }, 180);
    return () => window.clearInterval(id);
  }, [session.isPlaying, prefersReducedMotion]);

  return (
    <div className="w-full h-full bg-base p-6 sm:p-10 flex flex-col items-center justify-center gap-6 relative">
      <div
        className={`w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-raised border border-white/[0.1] flex items-center justify-center ${
          session.isPlaying && !prefersReducedMotion ? 'animate-spin' : ''
        }`}
        style={{ animationDuration: '12s' }}
      >
        <Disc3 className="w-12 h-12 text-amber" />
      </div>

      <div className="text-center">
        <p className="text-xs text-amber mb-1">
          {session.isPlaying ? 'Playing in sync' : 'Paused'}
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-cream">
          {session.title}
        </h2>
      </div>

      <div
        aria-label="Audio frequency visualizer"
        className="flex items-end justify-center gap-1.5 h-16 w-full max-w-md"
      >
        {eqBars.map((pct, i) => (
          <div
            key={i}
            style={{ height: `${session.isPlaying ? pct : 15}%` }}
            className="flex-1 rounded-full bg-amber/80 transition-all duration-150"
          />
        ))}
      </div>

      {activeVideoSrc && session.sourceType !== 'featured' && (
        <audio
          ref={audioRef}
          src={activeVideoSrc}
          onEnded={() => {
            if (isHost && session.queue && session.queue.length > 0) {
              onPlayNext();
            }
          }}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0 && d !== session.durationSec) {
              onUpdateDuration(d);
            }
          }}
        />
      )}
    </div>
  );
}

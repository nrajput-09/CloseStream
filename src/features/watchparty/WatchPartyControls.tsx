import { useRef } from 'react';
import {
  Captions,
  Crown,
  Lock,
  Maximize2,
  Pause,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { User, WatchPartySession } from '../../types';
import { SUBTITLE_COLORS, THEATER_REACTIONS, formatClock } from './watchPartyUtils';

interface Marker {
  messageId: string;
  sec: number;
  preview: string;
}

export default function WatchPartyControls({
  session,
  hostUser,
  isHost,
  canControl,
  localDisplaySec,
  duration,
  progressPct,
  timestampMarkers,
  muted,
  volume,
  playbackRate,
  captionsEnabled,
  captionMenuOpen,
  subtitleSize,
  subtitleColor,
  onPlayPause,
  onSeek,
  onPlayNext,
  onToggleMute,
  onChangeVolume,
  onChangePlaybackRate,
  onToggleCaptionMenu,
  onToggleCaptionsEnabled,
  onChangeSubtitleSize,
  onChangeSubtitleColor,
  onUploadSubtitle,
  onFireReaction,
  onToggleHostOnly,
  onFullscreen,
  onStopParty,
}: {
  session: WatchPartySession;
  hostUser: User | null | undefined;
  isHost: boolean;
  canControl: boolean;
  localDisplaySec: number;
  duration: number;
  progressPct: number;
  timestampMarkers: Marker[];
  muted: boolean;
  volume: number;
  playbackRate: number;
  captionsEnabled: boolean;
  captionMenuOpen: boolean;
  subtitleSize: 'sm' | 'md' | 'lg';
  subtitleColor: string;
  onPlayPause: () => void;
  onSeek: (sec: number) => void;
  onPlayNext: () => void;
  onToggleMute: () => void;
  onChangeVolume: (vol: number) => void;
  onChangePlaybackRate: (rate: number) => void;
  onToggleCaptionMenu: () => void;
  onToggleCaptionsEnabled: (enabled: boolean) => void;
  onChangeSubtitleSize: (size: 'sm' | 'md' | 'lg') => void;
  onChangeSubtitleColor: (color: string) => void;
  onUploadSubtitle: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onFireReaction: (emoji: string) => void;
  onToggleHostOnly: () => void;
  onFullscreen: () => void;
  onStopParty: () => void;
}) {
  const subtitleInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="rounded-[12px] bg-panel border border-white/[0.08] px-4 py-3 flex flex-col gap-3 relative">
      <div className="flex items-center gap-3">
        <span className="font-mono text-xs text-cream tabular-nums w-16">
          {formatClock(localDisplaySec)}
        </span>
        <div className="relative flex-1 flex items-center">
          <input
            type="range"
            min={0}
            max={duration}
            value={localDisplaySec}
            disabled={!canControl}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="Seek screening timeline"
            className="w-full accent-amber cursor-pointer disabled:opacity-50"
            style={{ backgroundSize: `${progressPct}% 100%` }}
          />
          {timestampMarkers.map((mk) => {
            const pct = Math.min(99, Math.max(1, (mk.sec / duration) * 100));
            return (
              <button
                key={mk.messageId}
                type="button"
                onClick={() => onSeek(mk.sec)}
                title={`${formatClock(mk.sec)} — ${mk.preview}`}
                aria-label={`Jump to ${formatClock(mk.sec)}: ${mk.preview}`}
                style={{ left: `${pct}%` }}
                className="absolute -top-2.5 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-coral border border-base hover:scale-125 transition-transform cursor-pointer"
              />
            );
          })}
        </div>
        <span className="font-mono text-xs text-muted tabular-nums w-16 text-right">
          {formatClock(duration)}
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPlayPause}
            disabled={!canControl}
            aria-label={session.isPlaying ? 'Pause' : 'Play'}
            className="w-9 h-9 rounded-full bg-amber text-base disabled:opacity-50 flex items-center justify-center cursor-pointer"
          >
            {session.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          {(session.queue?.length || 0) > 0 && canControl && (
            <button
              type="button"
              onClick={onPlayNext}
              title="Play next"
              aria-label="Play next video"
              className="w-9 h-9 rounded-[6px] bg-raised hover:bg-high text-cream flex items-center justify-center cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="w-9 h-9 rounded-[6px] bg-raised hover:bg-high text-cream flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <input
            type="range"
            min={0}
            max={100}
            value={muted ? 0 : volume}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            aria-label="Theater volume"
            className="w-20 accent-amber cursor-pointer"
          />

          <select
            value={playbackRate}
            onChange={(e) => onChangePlaybackRate(Number(e.target.value))}
            aria-label="Playback speed"
            className="rounded-[6px] bg-raised border border-white/[0.08] px-2 py-1 text-xs font-mono text-cream"
          >
            {[0.75, 1, 1.25, 1.5, 2].map((r) => (
              <option key={r} value={r}>
                {r}x
              </option>
            ))}
          </select>

          <input
            ref={subtitleInputRef}
            type="file"
            accept=".vtt,.srt,text/vtt"
            onChange={onUploadSubtitle}
            className="hidden"
          />
          <button
            type="button"
            onClick={onToggleCaptionMenu}
            title="Subtitles"
            aria-label="Subtitle settings"
            className={`w-9 h-9 rounded-[6px] flex items-center justify-center cursor-pointer ${
              session.subtitleUrl && captionsEnabled
                ? 'bg-amber/15 text-amber'
                : 'bg-raised hover:bg-high text-secondary hover:text-cream'
            }`}
          >
            <Captions className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1 rounded-[6px] bg-raised border border-white/[0.07] px-1.5 py-1">
          {THEATER_REACTIONS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => onFireReaction(em)}
              aria-label={`React with ${em}`}
              className="w-7 h-7 rounded-[6px] hover:bg-high flex items-center justify-center text-sm cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-secondary">
            <Crown className="w-3.5 h-3.5 text-amber" />
            <span className="text-cream font-medium">
              {hostUser?.displayName || session.hostUserId}
            </span>
          </span>

          {isHost && (
            <button
              type="button"
              onClick={onToggleHostOnly}
              className={`px-3 py-1.5 rounded-[6px] border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                session.hostOnlyControls
                  ? 'bg-amber/15 border-amber/40 text-amber'
                  : 'bg-raised border-white/[0.08] text-secondary hover:text-cream'
              }`}
            >
              <Lock className="w-3 h-3" />
              {session.hostOnlyControls ? 'Host locked' : 'Everyone controls'}
            </button>
          )}

          <button
            type="button"
            onClick={onFullscreen}
            aria-label="Fullscreen theater"
            className="w-9 h-9 rounded-[6px] bg-raised hover:bg-high text-cream flex items-center justify-center cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          {isHost && (
            <button
              type="button"
              onClick={onStopParty}
              className="px-3 py-1.5 rounded-[6px] bg-dnd/15 hover:bg-dnd/25 text-dnd text-xs font-medium cursor-pointer"
            >
              End
            </button>
          )}
        </div>
      </div>

      {captionMenuOpen && (
        <div className="absolute bottom-16 left-4 z-30 w-64 rounded-[12px] bg-raised border border-white/[0.1] p-4 shadow-xl flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-semibold text-cream">Subtitles</span>
            <button
              type="button"
              onClick={onToggleCaptionMenu}
              className="text-xs text-muted hover:text-cream cursor-pointer"
            >
              Close
            </button>
          </div>
          <label className="flex items-center justify-between text-xs text-secondary cursor-pointer">
            <span>Show captions</span>
            <input
              type="checkbox"
              checked={captionsEnabled}
              onChange={(e) => onToggleCaptionsEnabled(e.target.checked)}
              className="accent-amber"
            />
          </label>
          <div>
            <span className="block text-xs text-muted mb-1">Size</span>
            <div className="grid grid-cols-3 gap-1">
              {(['sm', 'md', 'lg'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => onChangeSubtitleSize(sz)}
                  className={`py-1 rounded-[6px] text-xs font-medium uppercase cursor-pointer ${
                    subtitleSize === sz ? 'bg-amber text-base' : 'bg-base text-secondary'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="block text-xs text-muted mb-1">Color</span>
            <div className="flex gap-1.5">
              {SUBTITLE_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => onChangeSubtitleColor(c.value)}
                  title={c.label}
                  style={{ backgroundColor: c.value }}
                  className={`w-6 h-6 rounded-full cursor-pointer ${
                    subtitleColor === c.value
                      ? 'ring-2 ring-amber ring-offset-2 ring-offset-raised'
                      : ''
                  }`}
                />
              ))}
            </div>
          </div>
          {isHost && (
            <button
              type="button"
              onClick={() => subtitleInputRef.current?.click()}
              className="w-full py-1.5 rounded-[6px] bg-amber/15 hover:bg-amber/25 text-amber text-xs font-medium cursor-pointer"
            >
              Upload .srt or .vtt
            </button>
          )}
        </div>
      )}
    </div>
  );
}

import { Hash, MessageSquare, Pause, Play, Volume2 } from 'lucide-react';
import { Avatar, SafeImage } from '../../components/ui/Primitives';
import { STITCH_ASSETS } from '../../lib/mock/seed';

export function ProductPreview({ compact = false }: { compact?: boolean }) {
  return (
    <div className="w-full rounded-[16px] bg-panel/90 backdrop-blur-md border border-white/[0.1] ring-1 ring-white/[0.04] overflow-hidden shadow-[0_32px_90px_-24px_rgba(0,0,0,0.85)]">
      <div className="h-11 px-4 bg-base/90 border-b border-white/[0.07] flex items-center justify-between text-xs text-muted">
        <div className="flex items-center gap-3 min-w-0">
          <div className="hidden sm:flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-coral/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-amber/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-mint/80" />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-semibold text-cream truncate">Weekend Crew</span>
            <span className="text-muted/60">/</span>
            <span className="text-secondary truncate">watch-party</span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-coral/15 border border-coral/25 text-coral font-medium tabular-nums shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-coral animate-pulse" />
          4 watching
        </span>
      </div>

      <div className={`grid lg:grid-cols-12 ${compact ? 'min-h-[340px]' : 'min-h-[420px]'}`}>
        {!compact && (
          <div className="hidden lg:flex lg:col-span-2 flex-col gap-1 p-3 bg-base/40 border-r border-white/[0.06] text-[13px]">
            <p className="px-2 pt-1 pb-2 text-[13px] font-semibold text-cream truncate">
              Weekend Crew
            </p>
            <div className="px-2 py-1.5 rounded-[6px] text-muted flex items-center gap-2">
              <Hash className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">general</span>
            </div>
            <div className="px-2 py-1.5 rounded-[6px] text-muted flex items-center gap-2">
              <Hash className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">movie-picks</span>
            </div>
            <div className="px-2 py-1.5 rounded-[7px] bg-cobalt/15 border border-cobalt/30 text-cream font-medium flex items-center gap-2">
              <Play className="w-3.5 h-3.5 text-cobalt shrink-0" />
              <span className="truncate">watch-party</span>
            </div>
            <div className="px-2 py-1.5 rounded-[6px] text-muted flex items-center gap-2">
              <Volume2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">voice-lounge</span>
            </div>

            <div className="mt-auto pt-4 border-t border-white/[0.06] flex items-center gap-2 px-2">
              <Avatar
                src={STITCH_ASSETS.avatarAarav}
                alt="Aarav"
                presence="online"
                sizeClass="w-7 h-7"
                ringBgClass="ring-base"
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-cream truncate">Aarav</p>
                <p className="text-xs text-muted truncate">In voice</p>
              </div>
            </div>
          </div>
        )}

        <div className={`${compact ? 'lg:col-span-8' : 'lg:col-span-7'} flex flex-col bg-base p-4 gap-3`}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-cream truncate">Neon Rain (2025)</h2>
              <p className="text-xs text-muted truncate">Hosted by Mia</p>
            </div>
            <div className="flex -space-x-2 shrink-0">
              <Avatar src={STITCH_ASSETS.avatarMia} alt="Mia" sizeClass="w-7 h-7" ringBgClass="ring-base" />
              <Avatar src={STITCH_ASSETS.avatarAarav} alt="Aarav" sizeClass="w-7 h-7" ringBgClass="ring-base" />
              <Avatar src={STITCH_ASSETS.avatarKenji} alt="Kenji" sizeClass="w-7 h-7" ringBgClass="ring-base" />
              <Avatar src={STITCH_ASSETS.avatarZoe} alt="Zoe" sizeClass="w-7 h-7" ringBgClass="ring-base" />
            </div>
          </div>

          <div className="relative rounded-[12px] overflow-hidden aspect-video bg-panel border border-white/[0.06]">
            <SafeImage
              src={STITCH_ASSETS.cinemaStill}
              fallbackSrc={STITCH_ASSETS.cinemaStill}
              alt="Still frame from Neon Rain playing in CloseStream watch party"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3">
              <div className="relative w-full h-1.5 rounded-full bg-white/20 mb-2.5">
                <div className="relative w-2/3 h-full bg-amber rounded-full">
                  <span className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-3 h-3 rounded-full bg-white shadow ring-2 ring-amber" />
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-cream">
                <div className="flex items-center gap-3">
                  <Pause className="w-3.5 h-3.5 text-amber" />
                  <span className="font-mono tabular-nums text-[11px]">01:14:22 / 01:52:10</span>
                </div>
                <span className="text-secondary">Subtitles: On</span>
              </div>
            </div>
          </div>
        </div>

        <div
          className={`${compact ? 'lg:col-span-4' : 'lg:col-span-3'} flex flex-col border-t lg:border-t-0 lg:border-l border-white/[0.06] bg-panel/60 p-4`}
        >
          <div className="flex items-center gap-2 text-xs font-medium text-secondary pb-3 border-b border-white/[0.06]">
            <MessageSquare className="w-3.5 h-3.5 text-muted" />
            <span>Room chat</span>
          </div>
          <div className="flex-1 py-4 flex flex-col gap-4 text-[13px]">
            <div className="flex items-start gap-2.5">
              <Avatar src={STITCH_ASSETS.avatarMia} alt="Mia" sizeClass="w-7 h-7" />
              <div className="min-w-0">
                <p className="text-xs text-muted">
                  <span className="text-cream font-medium">Mia</span>{' '}
                  <span className="font-mono">21:14</span>
                </p>
                <p className="text-secondary mt-0.5 leading-snug">
                  This rooftop shot looks unreal.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Avatar src={STITCH_ASSETS.avatarKenji} alt="Kenji" sizeClass="w-7 h-7" />
              <div className="min-w-0">
                <p className="text-xs text-muted">
                  <span className="text-cream font-medium">Kenji</span>{' '}
                  <span className="font-mono">21:14</span>
                </p>
                <p className="text-secondary mt-0.5 leading-snug">
                  Pause in 10 sec, grabbing water.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Avatar src={STITCH_ASSETS.avatarZoe} alt="Zoe" sizeClass="w-7 h-7" />
              <div className="min-w-0">
                <p className="text-xs text-muted">
                  <span className="text-cream font-medium">Zoe</span>{' '}
                  <span className="font-mono">21:15</span>
                </p>
                <p className="text-secondary mt-0.5 leading-snug">
                  Added the sequel trailer to the queue.
                </p>
              </div>
            </div>
          </div>
          <div className="rounded-[6px] bg-raised border border-white/[0.07] px-3 py-2 text-xs text-muted">
            Message watch-party...
          </div>
        </div>
      </div>
    </div>
  );
}

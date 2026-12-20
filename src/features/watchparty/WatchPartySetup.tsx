import { useRef } from 'react';
import { Film, Headphones, Upload, X } from 'lucide-react';
import { SafeImage } from '../../components/ui/Primitives';
import { STITCH_ASSETS } from '../../lib/mock/seed';
import type { SharedFileItem, WatchPartySession } from '../../types';

export default function WatchPartySetup({
  hasSession,
  launchMode,
  customTitle,
  customUrl,
  vaultVideos,
  onChangeMode,
  onChangeTitle,
  onChangeUrl,
  onClose,
  onStartFeatured,
  onStartVaultFile,
  onSubmitCustom,
  onUploadFile,
}: {
  hasSession: boolean;
  launchMode: 'video' | 'music';
  customTitle: string;
  customUrl: string;
  vaultVideos: SharedFileItem[];
  onChangeMode: (mode: 'video' | 'music') => void;
  onChangeTitle: (value: string) => void;
  onChangeUrl: (value: string) => void;
  onClose: () => void;
  onStartFeatured: () => void;
  onStartVaultFile: (file: SharedFileItem) => void;
  onSubmitCustom: (e: React.FormEvent) => void;
  onUploadFile: (file: File) => void;
}) {
  const localFileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="relative z-10 max-w-xl mx-auto w-full rounded-[12px] bg-panel border border-white/[0.08] p-6 shadow-xl">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-semibold text-cream">
          Load a video or start listening
        </h2>
        {hasSession && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close setup"
            className="p-1.5 rounded-[6px] bg-raised text-secondary hover:text-cream cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4">
        <button
          type="button"
          onClick={() => onChangeMode('video')}
          className={`py-2 rounded-[6px] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            launchMode === 'video'
              ? 'bg-amber/15 text-amber border border-amber/40'
              : 'bg-raised text-secondary hover:text-cream border border-transparent'
          }`}
        >
          <Film className="w-3.5 h-3.5" /> Video
        </button>
        <button
          type="button"
          onClick={() => onChangeMode('music')}
          className={`py-2 rounded-[6px] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            launchMode === 'music'
              ? 'bg-amber/15 text-amber border border-amber/40'
              : 'bg-raised text-secondary hover:text-cream border border-transparent'
          }`}
        >
          <Headphones className="w-3.5 h-3.5" /> Music
        </button>
      </div>

      <button
        type="button"
        onClick={onStartFeatured}
        className="w-full mb-4 rounded-[12px] bg-raised hover:bg-high border border-white/[0.08] p-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <SafeImage
            src={STITCH_ASSETS.cinemaStill}
            alt="Featured"
            className="w-16 h-11 rounded-[6px] object-cover shrink-0"
          />
          <div className="min-w-0">
            <p className="text-[14px] font-semibold text-cream truncate">
              {launchMode === 'music' ? 'Midnight Vinyl Sessions' : 'Neon Rain (2025)'}
            </p>
            <p className="text-xs text-secondary truncate">
              Built-in sample · stays synced across tabs
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-[6px] bg-amber text-base text-xs font-semibold shrink-0">
          Play
        </span>
      </button>

      {vaultVideos.length > 0 && (
        <div className="mb-4">
          <p className="text-xs font-medium text-secondary mb-2">Shared files</p>
          <div className="flex flex-col gap-1.5 max-h-32 overflow-y-auto">
            {vaultVideos.map((vf) => (
              <button
                key={vf.id}
                type="button"
                onClick={() => onStartVaultFile(vf)}
                className="rounded-[6px] bg-raised hover:bg-high border border-white/[0.07] px-3 py-2 flex items-center justify-between text-xs text-cream cursor-pointer"
              >
                <span className="truncate font-medium">{vf.name}</span>
                <span className="text-amber font-medium shrink-0">
                  {vf.kind === 'audio' ? 'Listen' : 'Watch'}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={onSubmitCustom} className="flex flex-col gap-3">
        <input
          type="text"
          value={customTitle}
          onChange={(e) => onChangeTitle(e.target.value)}
          placeholder={launchMode === 'music' ? 'Track or playlist title' : 'Movie or video title'}
          className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-[14px] text-cream focus:border-amber focus:outline-none"
        />
        <input
          type="url"
          value={customUrl}
          onChange={(e) => onChangeUrl(e.target.value)}
          placeholder={
            launchMode === 'music'
              ? 'Paste .mp3/.wav URL or YouTube link'
              : 'Paste YouTube URL or direct .mp4/.webm URL'
          }
          className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-[14px] text-cream focus:border-amber focus:outline-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <input
            ref={localFileInputRef}
            type="file"
            accept="video/*,audio/*"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onUploadFile(file);
            }}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => localFileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-[6px] bg-raised hover:bg-high border border-white/[0.08] text-xs font-medium text-cream inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-secondary" /> Upload file
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            {launchMode === 'music' ? 'Start listening' : 'Start screening'}
          </button>
        </div>
      </form>
    </div>
  );
}

export type WatchPartyLauncherMode = WatchPartySession['mode'];

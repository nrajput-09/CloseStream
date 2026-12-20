import { Upload } from 'lucide-react';
import { rtcAdapter, type MediaDeviceOption } from '../../lib/rtc/adapter';
import { BUILTIN_VIRTUAL_BACKGROUNDS } from '../../lib/virtualBackground';
import type { SoundboardClip, SoundboardCueId, UserPreferences } from '../../types';

export const SOUNDBOARD_CUES: Array<{ id: SoundboardCueId; label: string; emoji: string }> = [
  { id: 'popcorn', label: 'Popcorn pop', emoji: '🍿' },
  { id: 'applause', label: 'Applause', emoji: '👏' },
  { id: 'rimshot', label: 'Rimshot', emoji: '🥁' },
  { id: 'airhorn', label: 'Airhorn', emoji: '📣' },
  { id: 'suspense', label: 'Plot twist', emoji: '🎻' },
];

export function ScreenSharePopover({
  shareWithAudio,
  shareQuality,
  onChangeWithAudio,
  onChangeQuality,
  onStart,
  onClose,
}: {
  shareWithAudio: boolean;
  shareQuality: 'crisp' | 'smooth';
  onChangeWithAudio: (value: boolean) => void;
  onChangeQuality: (quality: 'crisp' | 'smooth') => void;
  onStart: () => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-[300px] rounded-[12px] bg-raised border border-white/[0.1] p-4 shadow-2xl shadow-black/70 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-cream">Screen share options</span>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-muted hover:text-cream cursor-pointer"
        >
          Close
        </button>
      </div>
      <label className="flex items-center justify-between text-xs text-secondary cursor-pointer">
        <span>Share tab or system audio</span>
        <input
          type="checkbox"
          checked={shareWithAudio}
          onChange={(e) => onChangeWithAudio(e.target.checked)}
          className="accent-amber"
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onChangeQuality('crisp')}
          className={`py-1.5 rounded-[6px] text-xs font-medium border cursor-pointer ${
            shareQuality === 'crisp'
              ? 'bg-amber/15 border-amber text-amber'
              : 'bg-base border-white/[0.08] text-secondary hover:text-cream'
          }`}
        >
          1080p · 30fps
        </button>
        <button
          type="button"
          onClick={() => onChangeQuality('smooth')}
          className={`py-1.5 rounded-[6px] text-xs font-medium border cursor-pointer ${
            shareQuality === 'smooth'
              ? 'bg-amber/15 border-amber text-amber'
              : 'bg-base border-white/[0.08] text-secondary hover:text-cream'
          }`}
        >
          720p · 60fps
        </button>
      </div>
      <button
        type="button"
        onClick={onStart}
        className="w-full py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
      >
        Choose window or tab
      </button>
    </div>
  );
}

export function SoundboardPopover({
  soundboardVolume,
  onChangeVolume,
  canUseSoundboard,
  customSoundClips,
  canManageServer,
  onTrigger,
  onOpenSettings,
  onClose,
}: {
  soundboardVolume: number;
  onChangeVolume: (value: number) => void;
  canUseSoundboard: boolean;
  customSoundClips: SoundboardClip[];
  canManageServer: boolean;
  onTrigger: (cue: SoundboardCueId, label: string, audioDataUrl?: string, clipId?: string) => void;
  onOpenSettings: () => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-[312px] rounded-[12px] bg-raised border border-white/[0.1] p-4 shadow-2xl shadow-black/70 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-cream">Soundboard</span>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-muted hover:text-cream cursor-pointer"
        >
          Close
        </button>
      </div>
      <div className="flex items-center gap-2 text-xs text-secondary">
        <span>Volume</span>
        <input
          type="range"
          min={0}
          max={100}
          value={soundboardVolume}
          onChange={(e) => onChangeVolume(Number(e.target.value))}
          className="flex-1 accent-amber"
        />
        <span className="font-mono text-cream w-9 text-right">{soundboardVolume}%</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto">
        {SOUNDBOARD_CUES.map((cue) => (
          <button
            key={cue.id}
            type="button"
            disabled={!canUseSoundboard}
            onClick={() => onTrigger(cue.id, cue.label)}
            className="px-2.5 py-2 rounded-[6px] bg-panel hover:bg-high border border-white/[0.07] text-xs font-medium text-cream flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <span>{cue.emoji}</span>
            <span className="truncate">{cue.label}</span>
          </button>
        ))}
        {customSoundClips.map((clip) => (
          <button
            key={clip.id}
            type="button"
            disabled={!canUseSoundboard}
            onClick={() =>
              onTrigger(clip.cueId || 'popcorn', clip.name, clip.audioDataUrl, clip.id)
            }
            className="px-2.5 py-2 rounded-[6px] bg-panel hover:bg-high border border-amber/25 text-xs font-medium text-cream flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <span>{clip.emoji}</span>
            <span className="truncate">{clip.name}</span>
          </button>
        ))}
      </div>
      {canManageServer && (
        <button
          type="button"
          onClick={onOpenSettings}
          className="text-xs text-amber hover:underline text-left cursor-pointer"
        >
          Upload custom clips in server settings
        </button>
      )}
    </div>
  );
}

export function VirtualBgPopover({
  preferences,
  onUpdatePreferences,
  onUploadCustomBg,
  onClose,
}: {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onUploadCustomBg: (file: File) => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-[300px] rounded-[12px] bg-raised border border-white/[0.1] p-4 shadow-2xl shadow-black/70 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-cream">Camera backdrop</span>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-muted hover:text-cream cursor-pointer"
        >
          Done
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {(['none', 'blur'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onUpdatePreferences({ virtualBg: m })}
            className={`py-2 px-3 rounded-[6px] text-xs font-medium border cursor-pointer ${
              preferences.virtualBg === m
                ? 'bg-amber/15 border-amber text-amber'
                : 'bg-base border-white/[0.08] text-secondary hover:text-cream'
            }`}
          >
            {m === 'none' ? 'Off' : 'Soft blur'}
          </button>
        ))}
        {BUILTIN_VIRTUAL_BACKGROUNDS.map((bg) => (
          <button
            key={bg.id}
            type="button"
            onClick={() => onUpdatePreferences({ virtualBg: bg.id })}
            className={`py-2 px-3 rounded-[6px] text-xs font-medium border cursor-pointer truncate ${
              preferences.virtualBg === bg.id
                ? 'bg-amber/15 border-amber text-amber'
                : 'bg-base border-white/[0.08] text-secondary hover:text-cream'
            }`}
          >
            {bg.label}
          </button>
        ))}
      </div>
      <label className="w-full py-2 px-3 rounded-[6px] bg-panel hover:bg-high border border-white/[0.08] text-xs text-cream flex items-center justify-center gap-1.5 cursor-pointer">
        <Upload className="w-3.5 h-3.5 text-amber" />
        <span>Upload image</span>
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadCustomBg(file);
          }}
        />
      </label>
    </div>
  );
}

export function AudioSettingsPopover({
  preferences,
  micLevel,
  audioInputs,
  videoInputs,
  onUpdatePreferences,
  onClose,
}: {
  preferences: UserPreferences;
  micLevel: number;
  audioInputs: MediaDeviceOption[];
  videoInputs: MediaDeviceOption[];
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onClose: () => void;
}) {
  return (
    <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-[330px] rounded-[12px] bg-raised border border-white/[0.1] p-4 shadow-2xl shadow-black/70 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-cream">Audio and devices</span>
        <button
          type="button"
          onClick={onClose}
          className="text-xs text-amber hover:underline cursor-pointer"
        >
          Done
        </button>
      </div>
      <div>
        <div className="flex items-center justify-between text-xs text-muted mb-1">
          <span>Mic level</span>
          <span className="font-mono">{micLevel}%</span>
        </div>
        <div className="h-1.5 rounded-full bg-base overflow-hidden">
          <div
            className="h-full bg-amber transition-all duration-75"
            style={{ width: `${micLevel}%` }}
          />
        </div>
      </div>
      <label className="flex items-center justify-between text-xs text-secondary cursor-pointer">
        <span>Noise suppression</span>
        <input
          type="checkbox"
          checked={preferences.noiseSuppression}
          onChange={(e) => onUpdatePreferences({ noiseSuppression: e.target.checked })}
          className="accent-amber"
        />
      </label>
      <label className="flex items-center justify-between text-xs text-secondary cursor-pointer">
        <span>Echo cancellation</span>
        <input
          type="checkbox"
          checked={preferences.echoCancellation}
          onChange={(e) => onUpdatePreferences({ echoCancellation: e.target.checked })}
          className="accent-amber"
        />
      </label>
      <label className="flex items-center justify-between text-xs text-secondary cursor-pointer">
        <span>Push to talk ({preferences.pushToTalkKey})</span>
        <input
          type="checkbox"
          checked={preferences.pushToTalk}
          onChange={(e) => onUpdatePreferences({ pushToTalk: e.target.checked })}
          className="accent-amber"
        />
      </label>
      <div>
        <div className="flex items-center justify-between text-xs text-muted mb-1">
          <span>Input sensitivity</span>
          <span className="font-mono">{preferences.inputSensitivity}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={preferences.inputSensitivity}
          onChange={(e) => onUpdatePreferences({ inputSensitivity: Number(e.target.value) })}
          className="w-full accent-amber"
        />
      </div>
      <div>
        <label className="block text-xs text-muted mb-1">Microphone</label>
        <select
          value={preferences.defaultInputDeviceId}
          onChange={async (e) => {
            const id = e.target.value;
            onUpdatePreferences({ defaultInputDeviceId: id });
            if (id) await rtcAdapter.switchAudioInput(id);
          }}
          className="w-full rounded-[6px] bg-base border border-white/[0.08] px-2.5 py-1.5 text-xs text-cream"
        >
          <option value="">System default</option>
          {audioInputs.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className="block text-xs text-muted mb-1">Camera</label>
        <select
          value={preferences.defaultCameraDeviceId}
          onChange={(e) => onUpdatePreferences({ defaultCameraDeviceId: e.target.value })}
          className="w-full rounded-[6px] bg-base border border-white/[0.08] px-2.5 py-1.5 text-xs text-cream"
        >
          <option value="">System default</option>
          {videoInputs.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

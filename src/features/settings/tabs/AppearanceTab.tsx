import { usePWAInstall } from '../../../hooks/usePWAInstall';
import { validateAccentContrast } from '../../../lib/theme';
import { useAppStore } from '../../../store/useAppStore';
import type { ThemePreset } from '../../../types';

export function AppearanceTab({ onClose }: { onClose: () => void }) {
  const preferences = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const setTourOpen = useAppStore((s) => s.setTourOpen);
  const { canInstall, isInstalled, promptInstall } = usePWAInstall();
  const contrastInfo = validateAccentContrast(preferences.customAccentHex, preferences.theme);

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="text-sm font-medium text-cream mb-2">Theme</p>
        <div className="grid grid-cols-3 gap-2">
          {([
            { id: 'cinema', label: 'Dark' },
            { id: 'aurora', label: 'Midnight' },
            { id: 'light', label: 'Warm light' },
          ] as Array<{ id: ThemePreset; label: string }>).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => updatePreferences({ theme: preset.id })}
              className={`py-2 px-3 rounded-[6px] border text-xs font-medium cursor-pointer ${
                preferences.theme === preset.id
                  ? 'bg-amber/15 text-amber border-amber/40'
                  : 'bg-raised border-white/[0.08] text-secondary hover:text-cream'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-cream">Accent color</p>
          <p className={`text-xs mt-0.5 ${contrastInfo.valid ? 'text-online' : 'text-dnd'}`}>
            Contrast {contrastInfo.ratio}:1 · {contrastInfo.label}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="color"
            value={preferences.customAccentHex}
            onChange={(e) => updatePreferences({ customAccentHex: e.target.value })}
            className="w-9 h-8 rounded-[6px] bg-base border border-white/[0.1] p-0.5 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => updatePreferences({ customAccentHex: '#FFB347' })}
            className="text-xs text-muted hover:text-cream cursor-pointer"
          >
            Reset
          </button>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3">
        <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4">
          <p className="text-sm font-medium text-cream mb-2">Font size</p>
          <div className="grid grid-cols-3 gap-1.5">
            {(['sm', 'md', 'lg'] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => updatePreferences({ fontScale: sz })}
                className={`py-1.5 rounded-[6px] text-xs font-medium border cursor-pointer ${
                  preferences.fontScale === sz
                    ? 'bg-amber/15 border-amber/40 text-amber'
                    : 'bg-base border-white/[0.08] text-secondary'
                }`}
              >
                {sz === 'sm' ? 'Small' : sz === 'md' ? 'Default' : 'Large'}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4">
          <p className="text-sm font-medium text-cream mb-2">Language</p>
          <select
            value={preferences.language}
            onChange={(e) => updatePreferences({ language: e.target.value as 'en' | 'hi' })}
            className="w-full rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
          </select>
        </div>
      </div>

      <label className="flex items-center justify-between rounded-[12px] bg-raised border border-white/[0.07] p-4 cursor-pointer">
        <div>
          <p className="text-sm font-medium text-cream">Compact chat</p>
          <p className="text-xs text-secondary">Tighter spacing between messages</p>
        </div>
        <input
          type="checkbox"
          checked={preferences.compactMode}
          onChange={(e) => updatePreferences({ compactMode: e.target.checked })}
          className="accent-amber"
        />
      </label>

      <label className="flex items-center justify-between rounded-[12px] bg-raised border border-white/[0.07] p-4 cursor-pointer">
        <div>
          <p className="text-sm font-medium text-cream">Reduce motion</p>
          <p className="text-xs text-secondary">Minimize animations and transitions</p>
        </div>
        <input
          type="checkbox"
          checked={preferences.reduceMotion}
          onChange={(e) => updatePreferences({ reduceMotion: e.target.checked })}
          className="accent-amber"
        />
      </label>

      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          onClick={() => {
            updatePreferences({ tourCompleted: false });
            setTourOpen(true);
            onClose();
          }}
          className="px-4 py-2 rounded-[6px] bg-raised hover:bg-high border border-white/[0.08] text-xs font-medium text-cream cursor-pointer"
        >
          Replay quick tour
        </button>
        {canInstall && !isInstalled && (
          <button
            type="button"
            onClick={() => void promptInstall()}
            className="px-4 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            Install app
          </button>
        )}
      </div>
    </div>
  );
}

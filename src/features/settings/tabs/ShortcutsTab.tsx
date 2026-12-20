import { useAppStore } from '../../../store/useAppStore';

export function ShortcutsTab() {
  const pushToTalkKey = useAppStore((s) => s.preferences.pushToTalkKey);
  const rows: Array<[string, string]> = [
    ['Quick switcher', 'Ctrl / Cmd + K'],
    ['Mute microphone', 'Ctrl / Cmd + Shift + M'],
    ['Deafen audio', 'Ctrl / Cmd + Shift + D'],
    ['Push-to-talk', pushToTalkKey],
    ['Send message / new line', 'Enter / Shift + Enter'],
    ['Close modal', 'Escape'],
  ];

  return (
    <div className="flex flex-col gap-2">
      {rows.map(([label, keys]) => (
        <div
          key={label}
          className="rounded-[6px] bg-raised border border-white/[0.06] px-3.5 py-2.5 flex items-center justify-between text-sm"
        >
          <span className="text-cream">{label}</span>
          <kbd className="font-mono text-xs px-2 py-0.5 rounded-[6px] bg-base border border-white/[0.08] text-amber">
            {keys}
          </kbd>
        </div>
      ))}
    </div>
  );
}

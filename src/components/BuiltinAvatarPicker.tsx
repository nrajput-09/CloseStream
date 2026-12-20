import { useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { BUILTIN_AVATARS, type BuiltinAvatar } from '../lib/builtinAvatars';

export default function BuiltinAvatarPicker({
  selectedUrl,
  onSelect,
  compact = false,
}: {
  selectedUrl: string;
  onSelect: (avatar: BuiltinAvatar) => void;
  compact?: boolean;
}) {
  const [filter, setFilter] = useState<'all' | 'mascots' | 'emblems'>('all');

  const items = BUILTIN_AVATARS.filter((item) =>
    filter === 'all' ? true : item.category === filter
  );

  return (
    <div className="rounded-[12px] bg-raised/65 border border-white/[0.08] p-3 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-cream inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber" />
          Built-in Lounge Avatars
        </span>
        <div className="flex items-center gap-1">
          {(
            [
              ['all', 'All'],
              ['mascots', 'Mascots'],
              ['emblems', 'Emblems'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                filter === key
                  ? 'bg-raised text-amber font-semibold border border-amber/30'
                  : 'bg-base/70 text-secondary hover:text-cream'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div
        className={`grid gap-2 ${
          compact ? 'grid-cols-6' : 'grid-cols-4 sm:grid-cols-6'
        }`}
      >
        {items.map((av) => {
          const active = selectedUrl === av.url;
          return (
            <button
              key={av.id}
              type="button"
              onClick={() => onSelect(av)}
              title={av.label}
              aria-label={`Choose built-in avatar ${av.label}`}
              aria-pressed={active}
              className={`group relative flex flex-col items-center gap-1 rounded-[12px] p-1 transition-all cursor-pointer ${
                active
                  ? 'bg-amber/15 ring-2 ring-amber'
                  : 'bg-base/55 hover:bg-high border border-white/[0.06]'
              }`}
            >
              <div className="relative w-full aspect-square rounded-[6px] overflow-hidden bg-base">
                <img
                  src={av.url}
                  alt={av.label}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-150"
                />
                {active && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-amber text-base flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" strokeWidth={3} />
                  </span>
                )}
              </div>
              {!compact && (
                <span className="text-xs text-secondary group-hover:text-cream truncate w-full text-center px-0.5">
                  {av.label}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

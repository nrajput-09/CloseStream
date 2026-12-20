import { useEffect, useState } from 'react';
import { Search, Smile, Sparkles, Sticker } from 'lucide-react';
import { gifProvider, STICKER_PACK, type GifItem } from '../../lib/providers/gifProvider';
import type { CustomEmoji } from '../../types';

export default function GifStickerPicker({
  customEmojis = [],
  onSelectGif,
  onSelectSticker,
  onSelectEmojiToken,
}: {
  customEmojis?: CustomEmoji[];
  onSelectGif: (gif: GifItem) => void;
  onSelectSticker: (label: string, emoji: string) => void;
  onSelectEmojiToken: (token: string) => void;
}) {
  const [tab, setTab] = useState<'gifs' | 'stickers' | 'emojis'>('gifs');
  const [query, setQuery] = useState('');
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [providerLabel, setProviderLabel] = useState<'tenor' | 'local-mock'>('local-mock');

  useEffect(() => {
    if (tab !== 'gifs') return;
    let active = true;
    const handle = window.setTimeout(() => {
      void gifProvider.search(query).then((res) => {
        if (!active) return;
        setGifs(res.items);
        setProviderLabel(res.provider);
      });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(handle);
    };
  }, [query, tab]);

  return (
    <div
      role="dialog"
      aria-label="GIF, Sticker, and Emoji Picker"
      className="w-[330px] rounded-[12px] bg-raised/95 border border-white/[0.1] p-3 shadow-2xl shadow-black/75 flex flex-col gap-2.5"
    >
      <div className="grid grid-cols-3 gap-1 bg-base/70 p-1 rounded-full">
        <button
          type="button"
          onClick={() => setTab('gifs')}
          className={`py-1 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
            tab === 'gifs' ? 'bg-amber text-base' : 'text-secondary hover:text-cream'
          }`}
        >
          <Sparkles className="w-3 h-3" /> GIFs
        </button>
        <button
          type="button"
          onClick={() => setTab('stickers')}
          className={`py-1 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
            tab === 'stickers' ? 'bg-amber text-base' : 'text-secondary hover:text-cream'
          }`}
        >
          <Sticker className="w-3 h-3" /> Stickers
        </button>
        <button
          type="button"
          onClick={() => setTab('emojis')}
          className={`py-1 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
            tab === 'emojis' ? 'bg-amber text-base' : 'text-secondary hover:text-cream'
          }`}
        >
          <Smile className="w-3 h-3" /> Crew
        </button>
      </div>

      {tab === 'gifs' && (
        <>
          <div className="flex items-center gap-2 rounded-[6px] bg-base border border-white/[0.08] px-2.5 py-1.5">
            <Search className="w-3.5 h-3.5 text-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search cinema GIFs (popcorn, clap, shock)..."
              className="flex-1 bg-transparent text-xs text-cream placeholder:text-muted focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-2 max-h-52 overflow-y-auto">
            {gifs.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onSelectGif(g)}
                className="group relative rounded-[6px] overflow-hidden border border-white/[0.07] bg-panel aspect-video cursor-pointer"
              >
                <img
                  src={g.previewUrl}
                  alt={g.title}
                  loading="lazy"
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
                <span className="absolute inset-x-0 bottom-0 bg-black/70 px-1.5 py-0.5 text-xs text-cream truncate">
                  {g.title}
                </span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted text-right">
            Provider: {providerLabel === 'tenor' ? 'Tenor Live API' : 'Local Cinema Pack'}
          </p>
        </>
      )}

      {tab === 'stickers' && (
        <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto">
          {STICKER_PACK.map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => onSelectSticker(st.label, st.emoji)}
              className={`rounded-[12px] bg-gradient-to-br ${st.bgClass} border border-white/[0.08] p-3 flex flex-col items-center gap-1 hover:scale-[1.02] transition-transform cursor-pointer`}
            >
              <span className="text-3xl">{st.emoji}</span>
              <span className="text-xs font-semibold text-cream">{st.label}</span>
            </button>
          ))}
        </div>
      )}

      {tab === 'emojis' && (
        <div className="flex flex-col gap-2 max-h-56 overflow-y-auto">
          {customEmojis.length === 0 ? (
            <p className="text-xs text-muted text-center py-6">
              No custom crew emojis yet. Admins can upload them in Crew Settings → Emojis.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {customEmojis.map((em) => (
                <button
                  key={em.id}
                  type="button"
                  onClick={() => onSelectEmojiToken(`:${em.name}:`)}
                  className="rounded-[6px] bg-base hover:bg-high border border-white/[0.07] p-2 flex flex-col items-center gap-1 cursor-pointer"
                >
                  <img src={em.imageUrl} alt={`:${em.name}:`} className="w-7 h-7 object-contain" />
                  <span className="text-xs font-mono text-secondary truncate w-full text-center">
                    :{em.name}:
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface GifItem {
  id: string;
  title: string;
  url: string;
  previewUrl: string;
  tags: string[];
}

export interface StickerItem {
  id: string;
  label: string;
  emoji: string;
  bgClass: string;
}

const LOCAL_SAMPLE_GIFS: GifItem[] = [
  {
    id: 'gif-popcorn',
    title: 'Popcorn Ready',
    url: 'https://media.tenor.com/Z6gM7B8_8nEAAAAC/popcorn-movie.gif',
    previewUrl: 'https://media.tenor.com/Z6gM7B8_8nEAAAAC/popcorn-movie.gif',
    tags: ['popcorn', 'movie', 'excited', 'snack'],
  },
  {
    id: 'gif-clap',
    title: 'Standing Ovation',
    url: 'https://media.tenor.com/p2B9lC0b0fEAAAAC/clap-applause.gif',
    previewUrl: 'https://media.tenor.com/p2B9lC0b0fEAAAAC/clap-applause.gif',
    tags: ['clap', 'applause', 'bravo', 'cinema'],
  },
  {
    id: 'gif-shock',
    title: 'Plot Twist Shock',
    url: 'https://media.tenor.com/u1rD3U5Z0hAAAAAC/surprised-shocked.gif',
    previewUrl: 'https://media.tenor.com/u1rD3U5Z0hAAAAAC/surprised-shocked.gif',
    tags: ['shocked', 'twist', 'wow', 'omg'],
  },
  {
    id: 'gif-laugh',
    title: 'Laughing Out Loud',
    url: 'https://media.tenor.com/v3F0tY9g2jEAAAAC/laughing-funny.gif',
    previewUrl: 'https://media.tenor.com/v3F0tY9g2jEAAAAC/laughing-funny.gif',
    tags: ['laugh', 'funny', 'comedy', 'lol'],
  },
  {
    id: 'gif-cinema-neon',
    title: 'Late Night Synth Vibe',
    url: 'https://media.tenor.com/8K0kV2z6eTAAAAAC/neon-synthwave.gif',
    previewUrl: 'https://media.tenor.com/8K0kV2z6eTAAAAAC/neon-synthwave.gif',
    tags: ['neon', 'night', 'music', 'synth', 'vibe'],
  },
  {
    id: 'gif-cozy',
    title: 'Cozy Blanket Screening',
    url: 'https://media.tenor.com/4Q8d5kF7qKAAAAAC/cozy-blanket.gif',
    previewUrl: 'https://media.tenor.com/4Q8d5kF7qKAAAAAC/cozy-blanket.gif',
    tags: ['cozy', 'chill', 'tea', 'hangout'],
  },
];

export const STICKER_PACK: StickerItem[] = [
  { id: 'stk-reel', label: 'Roll Film!', emoji: '🎞️', bgClass: 'from-amber/30 to-coral/30' },
  { id: 'stk-popcorn', label: 'Extra Butter', emoji: '🍿', bgClass: 'from-amber/30 to-magenta/20' },
  { id: 'stk-ticket', label: 'Front Row', emoji: '🎟️', bgClass: 'from-coral/30 to-magenta/30' },
  { id: 'stk-oscars', label: 'Masterpiece', emoji: '🏆', bgClass: 'from-amber/40 to-amber/10' },
  { id: 'stk-cry', label: 'I Am Not Crying', emoji: '🥹', bgClass: 'from-magenta/30 to-coral/20' },
  { id: 'stk-shush', label: 'No Spoilers!', emoji: '🤫', bgClass: 'from-coral/35 to-amber/20' },
  { id: 'stk-headphones', label: 'Soundtrack Hit', emoji: '🎧', bgClass: 'from-magenta/30 to-amber/25' },
  { id: 'stk-spark', label: 'Late Night Crew', emoji: '✨', bgClass: 'from-amber/30 to-coral/30' },
];

export interface GifProvider {
  search(query: string): Promise<{ items: GifItem[]; provider: 'tenor' | 'local-mock' }>;
}

const TENOR_KEY = (import.meta.env.VITE_TENOR_API_KEY || '').trim();

export const gifProvider: GifProvider = {
  async search(query: string) {
    const q = query.trim();
    if (TENOR_KEY) {
      try {
        const endpoint = q
          ? `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(q)}&key=${encodeURIComponent(TENOR_KEY)}&limit=12`
          : `https://tenor.googleapis.com/v2/featured?key=${encodeURIComponent(TENOR_KEY)}&limit=12`;
        const res = await fetch(endpoint);
        if (res.ok) {
          const data = (await res.json()) as {
            results?: Array<{
              id: string;
              content_description?: string;
              media_formats?: {
                gif?: { url: string };
                tinygif?: { url: string };
              };
            }>;
          };
          const mapped = (data.results || [])
            .filter((r) => r.media_formats?.gif?.url)
            .map((r) => ({
              id: r.id,
              title: r.content_description || 'Tenor GIF',
              url: r.media_formats!.gif!.url,
              previewUrl: r.media_formats!.tinygif?.url || r.media_formats!.gif!.url,
              tags: [],
            }));
          if (mapped.length > 0) return { items: mapped, provider: 'tenor' };
        }
      } catch {
        // Fall through to local mock
      }
    }

    const lower = q.toLowerCase();
    const filtered = lower
      ? LOCAL_SAMPLE_GIFS.filter(
          (g) =>
            g.title.toLowerCase().includes(lower) ||
            g.tags.some((tag) => tag.includes(lower))
        )
      : LOCAL_SAMPLE_GIFS;

    return {
      items: filtered.length > 0 ? filtered : LOCAL_SAMPLE_GIFS,
      provider: 'local-mock',
    };
  },
};

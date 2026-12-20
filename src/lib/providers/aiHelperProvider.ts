import type { Message, User } from '../../types';

export interface CatchMeUpSummary {
  bullets: string[];
  participants: string[];
  messageCount: number;
  providerLabel: string;
}

export interface MovieRecommendation {
  title: string;
  year: number;
  vibe: string;
  reason: string;
}

const CATALOG: MovieRecommendation[] = [
  {
    title: 'Aftersun (2022)',
    year: 2022,
    vibe: 'Warm, nostalgic indie drama',
    reason: 'Good fit for a quiet evening with friends.',
  },
  {
    title: 'Blade Runner 2049',
    year: 2017,
    vibe: 'Neon synth sci-fi',
    reason: 'Matches your crew’s love for moody synth scores and rooftop cinematography.',
  },
  {
    title: 'Past Lives',
    year: 2023,
    vibe: 'Intimate cinema romance',
    reason: 'Great pacing for group voice commentary and post-credits conversations.',
  },
  {
    title: 'Spider-Man: Across the Spider-Verse',
    year: 2023,
    vibe: 'High-energy animated spectacle',
    reason: 'Built for live reaction bursts and synchronized group cheers.',
  },
  {
    title: 'Arrival',
    year: 2016,
    vibe: 'Cerebral sci-fi mystery',
    reason: 'Sparks the best timestamp-pinned theories in theater chat.',
  },
];

export const aiHelperProvider = {
  async catchMeUp(messages: Message[], users: User[]): Promise<CatchMeUpSummary> {
    const slice = messages.slice(-25);
    const authorIds = Array.from(new Set(slice.map((m) => m.authorId)));
    const participants = authorIds.map(
      (id) => users.find((u) => u.id === id)?.displayName || id
    );

    const polls = slice.filter((m) => m.poll);
    const attachments = slice.filter((m) => m.attachments.length > 0);
    const timestamps = slice.filter((m) => typeof m.watchTimestampSec === 'number');
    const latestTexts = slice
      .filter((m) => m.content.trim().length > 0)
      .slice(-3)
      .map((m) => {
        const who = users.find((u) => u.id === m.authorId)?.displayName || 'Someone';
        return `${who}: "${m.content.slice(0, 72)}${m.content.length > 72 ? '...' : ''}"`;
      });

    const bullets: string[] = [];
    bullets.push(
      `${slice.length} recent messages from ${participants.slice(0, 4).join(', ') || 'the crew'}.`
    );
    if (polls.length > 0) {
      bullets.push(`Active poll: "${polls[polls.length - 1].poll?.question}"`);
    }
    if (attachments.length > 0) {
      bullets.push(`${attachments.length} media file(s) shared in the Crew Vault.`);
    }
    if (timestamps.length > 0) {
      bullets.push(`${timestamps.length} watch-party timestamp moment(s) pinned.`);
    }
    if (latestTexts.length > 0) {
      bullets.push(`Latest highlight — ${latestTexts[latestTexts.length - 1]}`);
    }

    return {
      bullets,
      participants,
      messageCount: slice.length,
      providerLabel: 'AI Preview · Local Opt-in Helper',
    };
  },

  suggestReplies(lastMessages: Message[]): string[] {
    const last = lastMessages[lastMessages.length - 1];
    const text = (last?.content || '').toLowerCase();
    if (text.includes('popcorn') || text.includes('snack')) {
      return ['Save some for me! 🍿', 'On my way to Voice Lounge!', 'Extra smoked paprika butter?'];
    }
    if (text.includes('watch') || text.includes('movie') || text.includes('start')) {
      return ['Count me in! 🎬', 'Starting up the theater now', 'Give me 5 mins to grab tea'];
    }
    if (text.includes('?')) {
      return ['Sounds good to me!', 'Let’s run a quick /poll', '100% yes 🙌'];
    }
    return ['Love that 🔥', 'Jumping into the room!', 'Haha so true 😂'];
  },

  recommendMovies(watchHistoryTitles: string[], recentChatText: string): MovieRecommendation[] {
    const corpus = `${watchHistoryTitles.join(' ')} ${recentChatText}`.toLowerCase();
    const scored = CATALOG.map((m) => {
      let score = 0;
      if (corpus.includes('neon') || corpus.includes('synth') || corpus.includes('sci-fi')) {
        if (m.vibe.includes('sci-fi') || m.vibe.includes('synth')) score += 3;
      }
      if (corpus.includes('popcorn') || corpus.includes('hype')) {
        if (m.vibe.includes('spectacle')) score += 2;
      }
      if (corpus.includes('indie') || corpus.includes('chill')) {
        if (m.vibe.includes('indie') || m.vibe.includes('Intimate')) score += 2;
      }
      return { m, score };
    }).sort((a, b) => b.score - a.score);

    return scored.slice(0, 3).map((x) => x.m);
  },
};

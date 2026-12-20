import type { BadgeId } from '../types';

export interface BadgeInfo {
  id: BadgeId;
  label: string;
  description: string;
  icon: string;
}

export const BADGE_CATALOG: Record<BadgeId, BadgeInfo> = {
  'first-watch-party': {
    id: 'first-watch-party',
    label: 'First Watch Party',
    description: 'Hosted or joined your very first synced Watch Party.',
    icon: '🎬',
  },
  'night-owl': {
    id: 'night-owl',
    label: 'Night Owl',
    description: 'Caught hanging out in the lounge after midnight.',
    icon: '🦉',
  },
  'century-chatter': {
    id: 'century-chatter',
    label: '100 Messages',
    description: 'Shared 100 messages across crew lounges.',
    icon: '💬',
  },
  'host-with-the-most': {
    id: 'host-with-the-most',
    label: 'Host With the Most',
    description: 'Hosted 3+ Watch Party or Movie Night screenings.',
    icon: '👑',
  },
  'reaction-king': {
    id: 'reaction-king',
    label: 'Reaction King',
    description: 'Dropped 25+ reactions and live cinema bursts.',
    icon: '🍿',
  },
  'cinema-patron': {
    id: 'cinema-patron',
    label: 'Cinema Patron',
    description: 'Boosted a crew lounge to unlock theater perks.',
    icon: '✨',
  },
};

export function calculateLevelFromXp(xp: number): {
  level: number;
  xpIntoLevel: number;
  nextLevelSpan: number;
  progressPct: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safeXp / 50)) + 1;
  const currentThreshold = (level - 1) * (level - 1) * 50;
  const nextThreshold = level * level * 50;
  const span = Math.max(50, nextThreshold - currentThreshold);
  const into = safeXp - currentThreshold;
  return {
    level,
    xpIntoLevel: into,
    nextLevelSpan: span,
    progressPct: Math.min(100, Math.max(0, Math.round((into / span) * 100))),
  };
}

export function awardXpWithCooldown(
  currentXp: number,
  lastGainMs: number,
  amount: number,
  cooldownMs: number,
  nowMs = Date.now()
): {
  awarded: boolean;
  nextXp: number;
  nextGainMs: number;
  leveledUp: boolean;
  newLevel: number;
} {
  const prevLevel = calculateLevelFromXp(currentXp).level;
  if (lastGainMs > 0 && nowMs - lastGainMs < cooldownMs) {
    return {
      awarded: false,
      nextXp: currentXp,
      nextGainMs: lastGainMs,
      leveledUp: false,
      newLevel: prevLevel,
    };
  }
  const nextXp = currentXp + Math.max(0, amount);
  const newLevel = calculateLevelFromXp(nextXp).level;
  return {
    awarded: true,
    nextXp,
    nextGainMs: nowMs,
    leveledUp: newLevel > prevLevel,
    newLevel,
  };
}

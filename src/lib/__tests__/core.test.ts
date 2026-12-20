import { describe, expect, it } from 'vitest';
import {
  can,
  computeChannelPermissions,
  DEFAULT_MEMBER_PERMISSIONS,
  Permission,
} from '../permissions';
import { SlidingWindowRateLimiter } from '../rateLimit';
import {
  commandRegistry,
  parseDurationMs,
  parseSlashCommand,
  rollDiceNotation,
} from '../slashCommands';
import {
  createTwoFactorSetup,
  generateCurrentTotpCode,
  verifyTwoFactorCode,
} from '../totp';
import {
  computeSyncedPositionSec,
  extractTimestampMarkers,
  shouldCorrectDrift,
  sortQueueByVotes,
  voteOnQueueItem,
} from '../watchSync';
import { awardXpWithCooldown, calculateLevelFromXp } from '../xp';
import type { Channel, Message, Server, WatchQueueItem } from '../../types';

const sampleChannel: Channel = {
  id: 'ch-1',
  serverId: 'srv-1',
  name: 'general',
  type: 'text',
  categoryId: 'cat-1',
  categoryName: 'Lounge',
  topic: 'Crew hangout',
  position: 0,
  unreadCount: 0,
  mentionCount: 0,
  overrides: [
    {
      roleId: 'role-everyone',
      allow: 0,
      deny: Permission.MANAGE_CHANNELS,
    },
    {
      roleId: 'role-mod',
      allow: Permission.MANAGE_MESSAGES,
      deny: 0,
    },
  ],
};

const sampleServer: Server = {
  id: 'srv-1',
  name: 'Weekend Crew',
  initials: 'WC',
  ownerId: 'u-owner',
  roles: [
    {
      id: 'role-everyone',
      serverId: 'srv-1',
      name: '@everyone',
      color: '#B8A9C9',
      permissions: DEFAULT_MEMBER_PERMISSIONS,
      position: 0,
      isDefault: true,
    },
    {
      id: 'role-mod',
      serverId: 'srv-1',
      name: 'Projectionist',
      color: '#FFB347',
      permissions: DEFAULT_MEMBER_PERMISSIONS | Permission.MANAGE_EVENTS,
      position: 1,
    },
  ],
  members: [
    { userId: 'u-owner', serverId: 'srv-1', roleIds: [], joinedAt: '2026-01-01T00:00:00Z' },
    { userId: 'u-mod', serverId: 'srv-1', roleIds: ['role-mod'], joinedAt: '2026-01-01T00:00:00Z' },
    { userId: 'u-guest', serverId: 'srv-1', roleIds: [], joinedAt: '2026-01-01T00:00:00Z' },
  ],
  channels: [sampleChannel],
  invites: [],
  customEmojis: [],
  boostCount: 2,
  boosters: [],
  bans: [],
  collapsedCategories: [],
};

describe('Permission bitmask & channel override checks', () => {
  it('grants all permissions to server owner regardless of channel overrides', () => {
    expect(can({ id: 'u-owner' }, sampleServer, sampleChannel, Permission.ADMINISTRATOR)).toBe(true);
    expect(can({ id: 'u-owner' }, sampleServer, sampleChannel, Permission.MANAGE_CHANNELS)).toBe(true);
  });

  it('applies role permissions + channel allow/deny overrides accurately', () => {
    expect(can({ id: 'u-mod' }, sampleServer, sampleChannel, Permission.MANAGE_EVENTS)).toBe(true);
    expect(can({ id: 'u-mod' }, sampleServer, sampleChannel, Permission.MANAGE_MESSAGES)).toBe(true);
    expect(can({ id: 'u-guest' }, sampleServer, sampleChannel, Permission.SEND_MESSAGES)).toBe(true);
    expect(can({ id: 'u-guest' }, sampleServer, sampleChannel, Permission.MANAGE_CHANNELS)).toBe(false);
    expect(computeChannelPermissions('unknown-user', sampleServer, sampleChannel)).toBe(0);
  });
});

describe('Slash command parser & extensible registry', () => {
  it('parses quoted arguments and plain tokens', () => {
    const parsed = parseSlashCommand('/poll "Best movie tonight?" "Spirited Away" "Interstellar"');
    expect(parsed).toEqual({
      command: 'poll',
      argsText: '"Best movie tonight?" "Spirited Away" "Interstellar"',
      parts: ['Best movie tonight?', 'Spirited Away', 'Interstellar'],
    });
  });

  it('returns null for non-slash messages and supports registering custom commands', () => {
    expect(parseSlashCommand('hello crew')).toBeNull();
    commandRegistry.register({
      name: 'intermission',
      usage: '/intermission 5m',
      description: 'Start a snack break countdown',
      category: 'cinema',
    });
    expect(commandRegistry.filter('/inter').some((c) => c.name === 'intermission')).toBe(true);
  });

  it('parses durations and bounds dice notation cleanly', () => {
    expect(parseDurationMs('15m')).toBe(15 * 60 * 1000);
    expect(parseDurationMs('2h')).toBe(2 * 60 * 60 * 1000);
    expect(parseDurationMs('tomorrow')).toBe(24 * 60 * 60 * 1000);

    const roll = rollDiceNotation('3d6');
    expect(roll.count).toBe(3);
    expect(roll.sides).toBe(6);
    expect(roll.rolls).toHaveLength(3);
    expect(roll.total).toBeGreaterThanOrEqual(3);
    expect(roll.total).toBeLessThanOrEqual(18);
  });
});

describe('XP leveling & cooldown gating', () => {
  it('calculates levels progressively from XP', () => {
    expect(calculateLevelFromXp(0).level).toBe(1);
    expect(calculateLevelFromXp(50).level).toBe(2);
    expect(calculateLevelFromXp(200).level).toBe(3);
  });

  it('blocks XP awards inside the cooldown window and awards after cooldown elapses', () => {
    const first = awardXpWithCooldown(40, 0, 20, 15_000, 100_000);
    expect(first.awarded).toBe(true);
    expect(first.nextXp).toBe(60);
    expect(first.leveledUp).toBe(true);
    expect(first.newLevel).toBe(2);

    const tooSoon = awardXpWithCooldown(first.nextXp, first.nextGainMs, 20, 15_000, 105_000);
    expect(tooSoon.awarded).toBe(false);
    expect(tooSoon.nextXp).toBe(60);

    const afterCooldown = awardXpWithCooldown(first.nextXp, first.nextGainMs, 20, 15_000, 120_000);
    expect(afterCooldown.awarded).toBe(true);
    expect(afterCooldown.nextXp).toBe(80);
  });
});

describe('Watch Party queue voting & playback drift sync', () => {
  const baseQueue: WatchQueueItem[] = [
    {
      id: 'q1',
      title: 'Item A',
      videoUrl: 'https://example.com/a.mp4',
      sourceType: 'direct',
      addedByUserId: 'u1',
      upvotes: [],
      downvotes: [],
    },
    {
      id: 'q2',
      title: 'Item B',
      videoUrl: 'https://example.com/b.mp4',
      sourceType: 'direct',
      addedByUserId: 'u2',
      upvotes: ['u2'],
      downvotes: [],
    },
  ];

  it('ranks queue items by net vote score and switches vote directions', () => {
    const ranked = sortQueueByVotes(baseQueue);
    expect(ranked[0].id).toBe('q2');

    const afterTwoUps = voteOnQueueItem(
      voteOnQueueItem(baseQueue, 'q1', 'u1', 'up'),
      'q1',
      'u2',
      'up'
    );
    expect(afterTwoUps[0].id).toBe('q1');

    const toggledOff = voteOnQueueItem(afterTwoUps, 'q1', 'u2', 'up');
    expect(toggledOff.find((q) => q.id === 'q1')?.upvotes).toEqual(['u1']);
  });

  it('computes live synced playback position and detects drift beyond 0.5s', () => {
    const pos = computeSyncedPositionSec(
      { isPlaying: true, positionSec: 42, updatedAtMs: 100_000, durationSec: 300 },
      103_500
    );
    expect(pos).toBeCloseTo(45.5, 2);
    expect(shouldCorrectDrift(45.2, pos, 0.5)).toBe(false);
    expect(shouldCorrectDrift(44.0, pos, 0.5)).toBe(true);
  });

  it('extracts pinned video timestamp markers from chat messages', () => {
    const messages: Message[] = [
      {
        id: 'm1',
        channelId: 'ch-1',
        authorId: 'u1',
        content: 'Look at this scene!',
        attachments: [],
        reactions: [],
        mentions: [],
        pinned: false,
        createdAt: '2026-01-01T00:00:00Z',
        watchTimestampSec: 94,
      },
      {
        id: 'm2',
        channelId: 'ch-1',
        authorId: 'u2',
        content: 'Normal comment',
        attachments: [],
        reactions: [],
        mentions: [],
        pinned: false,
        createdAt: '2026-01-01T00:00:05Z',
      },
    ];

    const markers = extractTimestampMarkers(messages);
    expect(markers).toHaveLength(1);
    expect(markers[0].sec).toBe(94);
  });
});

describe('Two-Factor TOTP setup & verification + sliding-window rate limiter', () => {
  it('generates valid TOTP setup and verifies live 6-digit codes and recovery codes', () => {
    const setup = createTwoFactorSetup('aarav@closestream.app');
    expect(setup.recoveryCodes).toHaveLength(8);
    expect(setup.otpauthUri).toContain('otpauth://totp/');

    const validCode = generateCurrentTotpCode(setup.secret, 'aarav@closestream.app');
    expect(verifyTwoFactorCode(setup, validCode, 'aarav@closestream.app').valid).toBe(true);
    expect(verifyTwoFactorCode(setup, '000000', 'aarav@closestream.app').valid).toBe(false);

    const recovery = verifyTwoFactorCode(setup, setup.recoveryCodes[0], 'aarav@closestream.app');
    expect(recovery.valid).toBe(true);
    expect(recovery.usedRecoveryCode).toBe(setup.recoveryCodes[0]);
  });

  it('rate-limits bursts within a sliding window', () => {
    const limiter = new SlidingWindowRateLimiter();
    expect(limiter.check('react:u1', 2, 1000, 100).allowed).toBe(true);
    expect(limiter.check('react:u1', 2, 1000, 200).allowed).toBe(true);
    expect(limiter.check('react:u1', 2, 1000, 300).allowed).toBe(false);
    expect(limiter.check('react:u1', 2, 1000, 1200).allowed).toBe(true);
  });
});

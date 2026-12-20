import { ALL_PERMISSIONS, DEFAULT_MEMBER_PERMISSIONS, Permission } from '../permissions';
import type {
  AuditLogEntry,
  AutomodConfig,
  ChannelNote,
  ChannelTodo,
  ChannelWebhook,
  DMConversation,
  FriendRequest,
  Message,
  MessageReminder,
  ModerationReport,
  SavedRecording,
  ScheduledMessage,
  Server,
  ServerEvent,
  SharedFileItem,
  SoundboardClip,
  Thread,
  TwoFactorConfig,
  User,
  UserSession,
  VoiceParticipant,
  WatchPartySession,
} from '../../types';

export const STITCH_ASSETS = {
  avatarMia: '/images/avatar-mia.jpg',
  avatarAarav: '/images/avatar-aarav.jpg',
  avatarKenji: '/images/avatar-kenji.jpg',
  avatarZoe: '/images/avatar-zoe.jpg',
  cinemaStill: '/images/cinema-still.jpg',
  popcornPhoto: '/images/cinema-still.jpg',
  emptyCinema: '/images/empty-screening.jpg',
} as const;

export interface MockDbSchema {
  users: User[];
  credentials: Record<string, string>;
  activeSessionUserId: string | null;
  servers: Server[];
  messagesByChannel: Record<string, Message[]>;
  threads: Thread[];
  bookmarksByUser: Record<string, string[]>;
  scheduledMessages: ScheduledMessage[];
  reminders: MessageReminder[];
  events: ServerEvent[];
  soundboardClips: SoundboardClip[];
  auditLogs: AuditLogEntry[];
  automodByServer: Record<string, AutomodConfig>;
  reports: ModerationReport[];
  sessions: UserSession[];
  twoFactorByUser: Record<string, TwoFactorConfig>;
  notesByChannel: Record<string, ChannelNote>;
  todosByChannel: Record<string, ChannelTodo[]>;
  webhooks: ChannelWebhook[];
  recordingsByUser: Record<string, SavedRecording[]>;
  friends: string[];
  friendRequests: FriendRequest[];
  blockedIds: string[];
  dmConversations: DMConversation[];
  voiceParticipants: Record<string, VoiceParticipant[]>;
  watchParties: Record<string, WatchPartySession>;
  sharedFiles: SharedFileItem[];
  resetTokens: Record<string, { email: string; expiresAt: number }>;
}

const DEFAULT_MEMBER_PERMS = DEFAULT_MEMBER_PERMISSIONS;
const ALL_PERMS = ALL_PERMISSIONS.reduce((acc, p) => acc | p, 0);

function buildArchivedGeneralHistory(): Message[] {
  const authors = ['mia', 'aarav', 'kenji', 'zoe'];
  const lines = [
    'Are we doing a double feature this weekend or just one main film?',
    'Vote for something moody with a great synth score.',
    'Wait until you see the cinematography in the opening rooftop sequence.',
    'I brought sparkling yuzu soda and kettle corn.',
    'Does everyone have low-latency audio working in Voice Lounge?',
    'Audio sync is locked right at 0ms drift on my end.',
    'Remember last Friday when Kenji paused right at the plot twist?',
    'Let us make sure nobody spoils the ending before 11 PM.',
    'Just finished calibrating the theater glow colors—looks cozy.',
    'Drop your favorite midnight snack combo below.',
    'Smoked paprika butter on warm popcorn is unbeatable.',
    'See everyone in the screening room in ten minutes!',
  ];
  const baseTime = Date.now() - 1000 * 60 * 60 * 26;
  const archived: Message[] = [];
  for (let i = 0; i < 55; i++) {
    archived.push({
      id: `msg-hist-${i + 1}`,
      channelId: 'ch-wc-general',
      authorId: authors[i % authors.length],
      content: lines[i % lines.length],
      createdAt: new Date(baseTime + i * 1000 * 60 * 12).toISOString(),
      attachments: [],
      reactions: i % 9 === 0 ? [{ emoji: '🍿', userIds: ['mia', 'aarav'] }] : [],
      pinned: false,
      mentions: [],
    });
  }
  return archived;
}

export function createSeedDatabase(): MockDbSchema {
  const now = new Date();
  const t = (minsAgo: number) => new Date(now.getTime() - minsAgo * 60_000).toISOString();
  const futureMins = (minsAhead: number) => new Date(now.getTime() + minsAhead * 60_000).toISOString();

  const users: User[] = [
    {
      id: 'aarav',
      username: 'aarav',
      displayName: 'Aarav Mehta',
      email: 'aarav@closestream.app',
      avatarUrl: STITCH_ASSETS.avatarAarav,
      bannerUrl: STITCH_ASSETS.cinemaStill,
      bio: 'Midnight cinema projectionist, smoked-paprika popcorn chef, and sci-fi marathon host.',
      pronouns: 'he/him',
      badges: ['first-watch-party', 'night-owl', 'century-chatter', 'cinema-patron'],
      richPresence: 'Hosting Weekend Crew lounge',
      xpByServer: { 'srv-weekend-crew': 640, 'srv-midnight-cinema': 210 },
      presence: 'online',
      customStatus: 'Making smoked paprika popcorn',
      nameColor: 'coral',
      createdAt: t(60 * 24 * 30),
    },
    {
      id: 'mia',
      username: 'mia',
      displayName: 'Mia Chen',
      email: 'mia@closestream.app',
      avatarUrl: STITCH_ASSETS.avatarMia,
      bannerUrl: STITCH_ASSETS.popcornPhoto,
      bio: 'Collecting A24 blu-rays and building zero-drift watch parties.',
      pronouns: 'she/her',
      badges: ['first-watch-party', 'host-with-the-most', 'reaction-king'],
      richPresence: 'Watching Neon Rain (2025) in Weekend Crew',
      xpByServer: { 'srv-weekend-crew': 890, 'srv-midnight-cinema': 540 },
      presence: 'online',
      customStatus: 'Projecting Neon Rain',
      nameColor: 'amber',
      createdAt: t(60 * 24 * 45),
    },
    {
      id: 'kenji',
      username: 'kenji',
      displayName: 'Kenji Sato',
      email: 'kenji@closestream.app',
      avatarUrl: STITCH_ASSETS.avatarKenji,
      bio: 'Soundtrack nerd & indie short filmmaker.',
      pronouns: 'he/they',
      badges: ['first-watch-party', 'night-owl'],
      richPresence: 'In Voice Lounge · Screen sharing',
      xpByServer: { 'srv-weekend-crew': 510, 'srv-midnight-cinema': 180 },
      presence: 'online',
      customStatus: 'In Voice Lounge · Screen sharing',
      nameColor: 'cream',
      createdAt: t(60 * 24 * 40),
    },
    {
      id: 'zoe',
      username: 'zoe',
      displayName: 'Zoe Rivera',
      email: 'zoe@closestream.app',
      avatarUrl: STITCH_ASSETS.avatarZoe,
      bio: 'Always here for post-credits theories.',
      pronouns: 'she/they',
      badges: ['reaction-king'],
      richPresence: 'Watching Neon Rain (2025) in Weekend Crew',
      xpByServer: { 'srv-weekend-crew': 420 },
      presence: 'idle',
      customStatus: 'Making popcorn',
      nameColor: 'magenta',
      createdAt: t(60 * 24 * 35),
    },
    {
      id: 'priya',
      username: 'priya',
      displayName: 'Priya Nair',
      email: 'priya@closestream.app',
      avatarUrl: STITCH_ASSETS.avatarMia,
      bio: 'Criterion Channel binge watcher.',
      pronouns: 'she/her',
      badges: ['night-owl'],
      xpByServer: { 'srv-weekend-crew': 160 },
      presence: 'offline',
      customStatus: 'Back for Sunday double feature',
      nameColor: 'magenta',
      createdAt: t(60 * 24 * 20),
    },
    {
      id: 'nora',
      username: 'nora',
      displayName: 'Nora Halvorsen',
      email: 'nora@closestream.app',
      avatarUrl: STITCH_ASSETS.avatarZoe,
      bio: 'Nordic noir & ambient synth scores.',
      pronouns: 'she/her',
      badges: ['first-watch-party'],
      xpByServer: {},
      presence: 'online',
      customStatus: 'Looking for indie sci-fi picks',
      nameColor: 'amber',
      createdAt: t(60 * 24 * 10),
    },
  ];

  const servers: Server[] = [
    {
      id: 'srv-weekend-crew',
      name: 'Weekend Crew',
      initials: 'WC',
      bannerUrl: STITCH_ASSETS.cinemaStill,
      description: 'Our private screening room for Friday double features, soundtracks, and cozy debates.',
      category: 'Cinema & Friends',
      tags: ['movies', 'watch-party', 'late-night', 'indie'],
      isPublic: true,
      xpEnabled: true,
      boostCount: 2,
      boosters: ['aarav', 'mia'],
      ownerId: 'aarav',
      collapsedCategories: [],
      customEmojis: [
        {
          id: 'ce-popcorn',
          serverId: 'srv-weekend-crew',
          name: 'paprikapop',
          imageUrl: STITCH_ASSETS.popcornPhoto,
          uploadedBy: 'aarav',
        },
        {
          id: 'ce-neon',
          serverId: 'srv-weekend-crew',
          name: 'neonrain',
          imageUrl: STITCH_ASSETS.cinemaStill,
          uploadedBy: 'mia',
        },
      ],
      welcomeConfig: {
        enabled: true,
        rulesText:
          '1. Keep spoilers inside spoiler tags or threads.\n2. Be kind in live watch party chat.\n3. Vote in #movie-night before Friday 9 PM!',
        pickableRoleIds: ['role-wc-critic', 'role-wc-snack'],
        welcomeChannelId: 'ch-wc-general',
      },
      acceptedRulesUserIds: ['aarav', 'mia', 'kenji', 'zoe'],
      roles: [
        {
          id: 'role-wc-owner',
          serverId: 'srv-weekend-crew',
          name: 'Owner',
          color: '#FFB347',
          permissions: ALL_PERMS,
          position: 5,
          isOwner: true,
        },
        {
          id: 'role-wc-host',
          serverId: 'srv-weekend-crew',
          name: 'Projectionist',
          color: '#FF6B6B',
          permissions:
            Permission.MANAGE_CHANNELS |
            Permission.MANAGE_SERVER |
            Permission.MANAGE_EVENTS |
            Permission.MANAGE_MESSAGES |
            Permission.MODERATE_MEMBERS |
            Permission.VIEW_AUDIT_LOG |
            Permission.MANAGE_EMOJIS |
            DEFAULT_MEMBER_PERMS,
          position: 4,
        },
        {
          id: 'role-wc-critic',
          serverId: 'srv-weekend-crew',
          name: 'Film Critic',
          color: '#C13AE8',
          permissions: DEFAULT_MEMBER_PERMS,
          position: 2,
        },
        {
          id: 'role-wc-snack',
          serverId: 'srv-weekend-crew',
          name: 'Snack Captain',
          color: '#4ADE80',
          permissions: DEFAULT_MEMBER_PERMS,
          position: 1,
        },
        {
          id: 'role-wc-everyone',
          serverId: 'srv-weekend-crew',
          name: '@everyone',
          color: '#B8A9C9',
          permissions: DEFAULT_MEMBER_PERMS,
          position: 0,
          isDefault: true,
        },
      ],
      channels: [
        {
          id: 'ch-wc-general',
          serverId: 'srv-weekend-crew',
          name: 'general',
          type: 'text',
          categoryId: 'cat-wc-lounge',
          categoryName: 'LOUNGE CHANNELS',
          topic: 'Friday night check-ins & snack prep',
          position: 0,
          unreadCount: 0,
          mentionCount: 0,
          overrides: [],
        },
        {
          id: 'ch-wc-movie-night',
          serverId: 'srv-weekend-crew',
          name: 'movie-night',
          type: 'text',
          categoryId: 'cat-wc-lounge',
          categoryName: 'LOUNGE CHANNELS',
          topic: 'Screening schedule & Neon Rain watch party picks',
          position: 1,
          unreadCount: 2,
          mentionCount: 1,
          overrides: [],
        },
        {
          id: 'ch-wc-late-night',
          serverId: 'srv-weekend-crew',
          name: 'late-night-talks',
          type: 'text',
          categoryId: 'cat-wc-lounge',
          categoryName: 'LOUNGE CHANNELS',
          topic: 'Post-credits debriefs and midnight thoughts',
          position: 2,
          unreadCount: 0,
          mentionCount: 0,
          overrides: [],
        },
        {
          id: 'ch-wc-memes',
          serverId: 'srv-weekend-crew',
          name: 'memes',
          type: 'text',
          categoryId: 'cat-wc-lounge',
          categoryName: 'LOUNGE CHANNELS',
          topic: 'Reaction stills and inside jokes',
          position: 3,
          unreadCount: 0,
          mentionCount: 0,
          overrides: [],
        },
        {
          id: 'ch-wc-voice-lounge',
          serverId: 'srv-weekend-crew',
          name: 'Voice Lounge',
          type: 'voice',
          categoryId: 'cat-wc-screening',
          categoryName: 'SCREENING ROOMS',
          topic: 'Drop-in voice, camera & synced watch party',
          position: 0,
          unreadCount: 0,
          mentionCount: 0,
          overrides: [],
        },
        {
          id: 'ch-wc-stage-qa',
          serverId: 'srv-weekend-crew',
          name: 'After-Show Stage',
          type: 'stage',
          categoryId: 'cat-wc-screening',
          categoryName: 'SCREENING ROOMS',
          topic: 'Director Q&A and spoiler stage (raise hand to speak)',
          position: 1,
          unreadCount: 0,
          mentionCount: 0,
          overrides: [],
        },
      ],
      members: [
        { userId: 'aarav', serverId: 'srv-weekend-crew', roleIds: ['role-wc-owner'], joinedAt: t(60 * 24 * 30) },
        { userId: 'mia', serverId: 'srv-weekend-crew', roleIds: ['role-wc-host'], joinedAt: t(60 * 24 * 29) },
        { userId: 'kenji', serverId: 'srv-weekend-crew', roleIds: ['role-wc-critic'], joinedAt: t(60 * 24 * 25) },
        { userId: 'zoe', serverId: 'srv-weekend-crew', roleIds: ['role-wc-snack'], joinedAt: t(60 * 24 * 22) },
      ],
      bans: [],
      invites: [
        {
          code: 'wknd-8492',
          serverId: 'srv-weekend-crew',
          createdBy: 'aarav',
          createdAt: t(60 * 4),
          expiresAt: null,
          expiresLabel: 'never',
          maxUses: 10,
          uses: 3,
        },
      ],
    },
    {
      id: 'srv-midnight-cinema',
      name: 'Midnight Cinema',
      initials: 'MC',
      bannerUrl: STITCH_ASSETS.emptyCinema,
      description: '35mm restorations, director commentary nights, and cult classics.',
      category: 'Film Club',
      tags: ['35mm', 'classics', 'cinema'],
      isPublic: true,
      xpEnabled: true,
      boostCount: 1,
      boosters: ['mia'],
      ownerId: 'mia',
      collapsedCategories: [],
      acceptedRulesUserIds: ['mia', 'aarav', 'kenji'],
      roles: [
        {
          id: 'role-mc-owner',
          serverId: 'srv-midnight-cinema',
          name: 'Owner',
          color: '#FFB347',
          permissions: ALL_PERMS,
          position: 2,
          isOwner: true,
        },
        {
          id: 'role-mc-everyone',
          serverId: 'srv-midnight-cinema',
          name: '@everyone',
          color: '#B8A9C9',
          permissions: DEFAULT_MEMBER_PERMS,
          position: 0,
          isDefault: true,
        },
      ],
      channels: [
        {
          id: 'ch-mc-lobby',
          serverId: 'srv-midnight-cinema',
          name: 'lobby',
          type: 'text',
          categoryId: 'cat-mc-main',
          categoryName: 'THEATER LOBBY',
          topic: '35mm restorations and Sunday retrospectives',
          position: 0,
          unreadCount: 1,
          mentionCount: 0,
          overrides: [],
        },
        {
          id: 'ch-mc-room-a',
          serverId: 'srv-midnight-cinema',
          name: 'Screening Room A',
          type: 'voice',
          categoryId: 'cat-mc-rooms',
          categoryName: 'SCREENING ROOMS',
          topic: 'Director cut marathon',
          position: 0,
          unreadCount: 0,
          mentionCount: 0,
          overrides: [],
        },
      ],
      members: [
        { userId: 'mia', serverId: 'srv-midnight-cinema', roleIds: ['role-mc-owner'], joinedAt: t(60 * 24 * 15) },
        { userId: 'aarav', serverId: 'srv-midnight-cinema', roleIds: [], joinedAt: t(60 * 24 * 14) },
        { userId: 'kenji', serverId: 'srv-midnight-cinema', roleIds: [], joinedAt: t(60 * 24 * 10) },
      ],
      bans: [],
      invites: [
        {
          code: 'mdnt-2041',
          serverId: 'srv-midnight-cinema',
          createdBy: 'mia',
          createdAt: t(60 * 12),
          expiresAt: null,
          expiresLabel: '7d',
          maxUses: null,
          uses: 2,
        },
      ],
    },
    {
      id: 'srv-synth-lounge',
      name: 'Synthwave Listening Club',
      initials: 'SL',
      description: 'Public listen-together vinyl sessions, lo-fi beats, and movie soundtracks.',
      category: 'Music & Soundtracks',
      tags: ['music', 'listen-together', 'synthwave', 'soundtracks'],
      isPublic: true,
      xpEnabled: true,
      boostCount: 3,
      boosters: ['nora'],
      ownerId: 'nora',
      collapsedCategories: [],
      acceptedRulesUserIds: ['nora'],
      roles: [
        {
          id: 'role-sl-owner',
          serverId: 'srv-synth-lounge',
          name: 'Owner',
          color: '#FFB347',
          permissions: ALL_PERMS,
          position: 2,
          isOwner: true,
        },
        {
          id: 'role-sl-everyone',
          serverId: 'srv-synth-lounge',
          name: '@everyone',
          color: '#B8A9C9',
          permissions: DEFAULT_MEMBER_PERMS,
          position: 0,
          isDefault: true,
        },
      ],
      channels: [
        {
          id: 'ch-sl-radio',
          serverId: 'srv-synth-lounge',
          name: 'listening-booth',
          type: 'text',
          categoryId: 'cat-sl-main',
          categoryName: 'MUSIC LOUNGE',
          topic: 'Share albums and soundtrack gems',
          position: 0,
          unreadCount: 0,
          mentionCount: 0,
          overrides: [],
        },
        {
          id: 'ch-sl-voice',
          serverId: 'srv-synth-lounge',
          name: 'Hi-Fi Room',
          type: 'voice',
          categoryId: 'cat-sl-main',
          categoryName: 'MUSIC LOUNGE',
          topic: 'Listen-together audio room',
          position: 1,
          unreadCount: 0,
          mentionCount: 0,
          overrides: [],
        },
      ],
      members: [
        { userId: 'nora', serverId: 'srv-synth-lounge', roleIds: ['role-sl-owner'], joinedAt: t(60 * 24 * 8) },
        { userId: 'priya', serverId: 'srv-synth-lounge', roleIds: [], joinedAt: t(60 * 24 * 5) },
      ],
      bans: [],
      invites: [
        {
          code: 'synth-991',
          serverId: 'srv-synth-lounge',
          createdBy: 'nora',
          createdAt: t(60 * 5),
          expiresAt: null,
          expiresLabel: 'never',
          maxUses: null,
          uses: 1,
        },
      ],
    },
  ];

  const recentGeneral: Message[] = [
    {
      id: 'msg-wc-1',
      channelId: 'ch-wc-general',
      authorId: 'mia',
      content: 'Lights are dimmed and the projector is warmed up. Who is bringing snacks?',
      createdAt: t(18),
      attachments: [],
      reactions: [],
      pinned: true,
      mentions: [],
    },
    {
      id: 'msg-wc-2',
      channelId: 'ch-wc-general',
      authorId: 'mia',
      content: 'I queued up **Neon Rain (2025)** in #movie-night whenever everyone is ready.',
      createdAt: t(17),
      attachments: [],
      reactions: [{ emoji: '🎬', userIds: ['aarav', 'kenji'] }],
      pinned: false,
      mentions: [],
    },
    {
      id: 'msg-wc-3',
      channelId: 'ch-wc-general',
      authorId: 'aarav',
      content: 'Stovetop buttered popcorn with smoked paprika just finished! :paprikapop:',
      createdAt: t(14),
      attachments: [
        {
          id: 'att-popcorn',
          name: 'smoked-paprika-popcorn.jpg',
          mimeType: 'image/jpeg',
          sizeBytes: 248000,
          url: STITCH_ASSETS.popcornPhoto,
        },
      ],
      reactions: [
        { emoji: '🍿', userIds: ['aarav', 'mia', 'kenji', 'zoe'] },
        { emoji: '🔥', userIds: ['mia', 'kenji'] },
      ],
      pinned: false,
      mentions: [],
    },
    {
      id: 'msg-wc-4',
      channelId: 'ch-wc-general',
      authorId: 'kenji',
      content: '@aarav Joining Voice Lounge right now—don’t hit play without me!',
      createdAt: t(11),
      replyToId: 'msg-wc-2',
      attachments: [],
      reactions: [],
      pinned: false,
      mentions: ['aarav'],
    },
    {
      id: 'msg-wc-5',
      channelId: 'ch-wc-general',
      authorId: 'zoe',
      content: '> Wait for the synth drop at 01:15:00!\nGrabbing blankets and joining in 30 seconds.',
      createdAt: t(6),
      attachments: [],
      reactions: [{ emoji: '✨', userIds: ['mia'] }],
      pinned: false,
      mentions: [],
    },
    {
      id: 'msg-wc-thread-1',
      channelId: 'ch-wc-general',
      threadId: 'thr-snack-plan',
      authorId: 'zoe',
      content: 'Bringing yuzu soda and chili lime cashews to pair with the popcorn!',
      createdAt: t(12),
      attachments: [],
      reactions: [],
      pinned: false,
      mentions: [],
    },
  ];

  const messagesByChannel: Record<string, Message[]> = {
    'ch-wc-general': [...buildArchivedGeneralHistory(), ...recentGeneral],
    'ch-wc-movie-night': [
      {
        id: 'msg-mn-1',
        channelId: 'ch-wc-movie-night',
        authorId: 'mia',
        content:
          '@aarav Tonight’s feature **Neon Rain (2025)** is live in Voice Lounge. Drop your reactions as we watch: https://closestream.app/watch/neon-rain',
        createdAt: t(25),
        watchTimestampSec: 1850,
        attachments: [
          {
            id: 'att-neon-still',
            name: 'neon-rain-still.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 312000,
            url: STITCH_ASSETS.cinemaStill,
          },
        ],
        linkPreview: {
          url: 'https://closestream.app/watch/neon-rain',
          title: 'Neon Rain (2025) — Synced Screening',
          description: 'Join 3 friends watching live in Weekend Crew · 0ms drift',
          domain: 'closestream.app',
        },
        reactions: [
          { emoji: '🍿', userIds: ['mia', 'kenji', 'zoe'] },
          { emoji: '💜', userIds: ['aarav'] },
        ],
        pinned: true,
        mentions: ['aarav'],
      },
      {
        id: 'msg-mn-2',
        channelId: 'ch-wc-movie-night',
        authorId: 'kenji',
        content: 'The sound design on this rooftop rain sequence is unreal with headphones.',
        createdAt: t(9),
        watchTimestampSec: 4460,
        attachments: [],
        reactions: [],
        pinned: false,
        mentions: [],
      },
      {
        id: 'msg-mn-3',
        channelId: 'ch-wc-movie-night',
        authorId: 'mia',
        content: 'Vote on our next double-feature pick after Neon Rain:',
        createdAt: t(4),
        attachments: [],
        poll: {
          id: 'poll-double-feature',
          question: 'What should we queue up next?',
          allowMultiple: false,
          anonymous: false,
          options: [
            { id: 'opt-1', label: 'Blade Runner 2049 (Director Cut)', voterIds: ['mia', 'kenji'] },
            { id: 'opt-2', label: 'Past Lives', voterIds: ['zoe'] },
            { id: 'opt-3', label: 'Upload Kenji’s indie short film', voterIds: [] },
          ],
        },
        reactions: [],
        pinned: false,
        mentions: [],
      },
    ],
    'ch-wc-late-night': [
      {
        id: 'msg-ln-code',
        channelId: 'ch-wc-late-night',
        authorId: 'kenji',
        content:
          'Here is the tiny WebVTT sync helper we used for tonight’s subtitles:\n```ts\nconst drift = Math.abs(player.currentTime - serverSec);\nif (drift > 0.5) player.currentTime = serverSec;\n```',
        createdAt: t(35),
        attachments: [],
        reactions: [{ emoji: '✨', userIds: ['aarav'] }],
        pinned: false,
        mentions: [],
      },
    ],
    'ch-wc-memes': [
      {
        id: 'msg-mm-1',
        channelId: 'ch-wc-memes',
        authorId: 'kenji',
        content: 'POV: everyone said "quick 20 minute short film" at 10 PM and now it is 2:14 AM.',
        createdAt: t(52),
        attachments: [],
        reactions: [{ emoji: '😂', userIds: ['aarav', 'mia', 'zoe'] }],
        pinned: false,
        mentions: [],
      },
    ],
    'ch-mc-lobby': [
      {
        id: 'msg-mc-1',
        channelId: 'ch-mc-lobby',
        authorId: 'mia',
        content: 'Welcome to **Midnight Cinema**. Queue up Sunday’s 35mm picks here.',
        createdAt: t(95),
        attachments: [],
        reactions: [{ emoji: '🎞️', userIds: ['kenji'] }],
        pinned: false,
        mentions: [],
      },
    ],
    'ch-sl-radio': [
      {
        id: 'msg-sl-1',
        channelId: 'ch-sl-radio',
        authorId: 'nora',
        content: 'Spinning analog synth soundtracks all Friday evening — hop into Hi-Fi Room!',
        createdAt: t(65),
        attachments: [],
        reactions: [],
        pinned: false,
        mentions: [],
      },
    ],
    'dm-mia': [
      {
        id: 'msg-dm-mia-1',
        channelId: 'dm-mia',
        authorId: 'mia',
        content: 'Hey! Did you get a chance to test the synced watch party stream?',
        createdAt: t(32),
        attachments: [],
        reactions: [],
        pinned: false,
        mentions: [],
      },
      {
        id: 'msg-dm-mia-2',
        channelId: 'dm-mia',
        authorId: 'aarav',
        content: 'Yep, 1080p playback is crisp and zero audio drift. Ready whenever you are!',
        createdAt: t(29),
        attachments: [],
        reactions: [{ emoji: '🔥', userIds: ['mia'] }],
        pinned: false,
        mentions: [],
      },
      {
        id: 'msg-dm-mia-3',
        channelId: 'dm-mia',
        authorId: 'mia',
        content: 'Awesome—I opened Voice Lounge in Weekend Crew. Jump in!',
        createdAt: t(24),
        attachments: [],
        reactions: [],
        pinned: false,
        mentions: [],
      },
    ],
    'dm-kenji': [
      {
        id: 'msg-dm-kenji-1',
        channelId: 'dm-kenji',
        authorId: 'kenji',
        content: 'Sharing the Neon Rain trailer in Voice Lounge—let me know if the bitrate looks sharp.',
        createdAt: t(40),
        attachments: [],
        reactions: [{ emoji: '👍', userIds: ['aarav'] }],
        pinned: false,
        mentions: [],
      },
    ],
    'dm-zoe': [
      {
        id: 'msg-dm-zoe-1',
        channelId: 'dm-zoe',
        authorId: 'zoe',
        content: 'Hold my seat, grabbing sparkling water and extra butter!',
        createdAt: t(15),
        attachments: [],
        reactions: [],
        pinned: false,
        mentions: [],
      },
    ],
    'dm-group-squad': [
      {
        id: 'msg-gdm-1',
        channelId: 'dm-group-squad',
        authorId: 'mia',
        content: 'Welcome to the Friday Projection Team group chat! 🍿',
        createdAt: t(45),
        attachments: [],
        reactions: [{ emoji: '🎬', userIds: ['aarav', 'kenji'] }],
        pinned: false,
        mentions: [],
      },
    ],
  };

  const dmConversations: DMConversation[] = [
    {
      id: 'dm-group-squad',
      participantIds: ['aarav', 'mia', 'kenji', 'zoe'],
      lastMessageAt: t(45),
      unreadCount: 0,
      isGroup: true,
      name: 'Friday Projection Team',
      ownerId: 'mia',
      readBy: { aarav: 'msg-gdm-1', mia: 'msg-gdm-1' },
    },
    {
      id: 'dm-mia',
      participantIds: ['aarav', 'mia'],
      lastMessageAt: t(24),
      unreadCount: 1,
      readBy: { mia: 'msg-dm-mia-3', aarav: 'msg-dm-mia-2' },
    },
    {
      id: 'dm-kenji',
      participantIds: ['aarav', 'kenji'],
      lastMessageAt: t(40),
      unreadCount: 0,
      readBy: { aarav: 'msg-dm-kenji-1', kenji: 'msg-dm-kenji-1' },
    },
    {
      id: 'dm-zoe',
      participantIds: ['aarav', 'zoe'],
      lastMessageAt: t(15),
      unreadCount: 0,
      readBy: { aarav: 'msg-dm-zoe-1', zoe: 'msg-dm-zoe-1' },
    },
  ];

  const voiceParticipants: Record<string, VoiceParticipant[]> = {
    'ch-wc-voice-lounge': [
      {
        userId: 'mia',
        channelId: 'ch-wc-voice-lounge',
        muted: false,
        deafened: false,
        cameraOn: false,
        screenSharing: false,
        speaking: true,
        isStageSpeaker: true,
      },
      {
        userId: 'kenji',
        channelId: 'ch-wc-voice-lounge',
        muted: false,
        deafened: false,
        cameraOn: false,
        screenSharing: true,
        speaking: false,
        isStageSpeaker: true,
      },
      {
        userId: 'zoe',
        channelId: 'ch-wc-voice-lounge',
        muted: true,
        deafened: false,
        cameraOn: false,
        screenSharing: false,
        speaking: false,
        isStageSpeaker: false,
      },
    ],
  };

  const watchParties: Record<string, WatchPartySession> = {
    'ch-wc-voice-lounge': {
      id: 'wp-neon-rain',
      channelId: 'ch-wc-voice-lounge',
      serverId: 'srv-weekend-crew',
      hostUserId: 'mia',
      title: 'Neon Rain (2025)',
      videoUrl: '',
      sourceType: 'featured',
      mode: 'video',
      posterUrl: STITCH_ASSETS.cinemaStill,
      isPlaying: true,
      positionSec: 4462,
      durationSec: 6730,
      seq: 1,
      updatedAtMs: Date.now(),
      hostOnlyControls: false,
      viewerIds: ['mia', 'kenji', 'zoe'],
      queue: [
        {
          id: 'q-item-1',
          title: 'Neon Rain — Behind the Score Featurette',
          videoUrl: '',
          sourceType: 'featured',
          addedByUserId: 'kenji',
          durationSec: 480,
          upvotes: ['mia', 'aarav'],
          downvotes: [],
        },
        {
          id: 'q-item-2',
          title: 'Midnight Synthwave Visuals (4K Ambient)',
          videoUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
          sourceType: 'direct',
          addedByUserId: 'zoe',
          durationSec: 15,
          upvotes: ['zoe'],
          downvotes: [],
        },
      ],
    },
  };

  const sharedFiles: SharedFileItem[] = [
    {
      id: 'vf-seed-still',
      channelId: 'ch-wc-movie-night',
      serverId: 'srv-weekend-crew',
      uploaderId: 'mia',
      name: 'neon-rain-still.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 312000,
      kind: 'image',
      createdAt: t(25),
      fallbackUrl: STITCH_ASSETS.cinemaStill,
    },
    {
      id: 'vf-seed-popcorn',
      channelId: 'ch-wc-general',
      serverId: 'srv-weekend-crew',
      uploaderId: 'aarav',
      name: 'smoked-paprika-popcorn.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 248000,
      kind: 'image',
      createdAt: t(14),
      fallbackUrl: STITCH_ASSETS.popcornPhoto,
    },
  ];

  const threads: Thread[] = [
    {
      id: 'thr-snack-plan',
      serverId: 'srv-weekend-crew',
      channelId: 'ch-wc-general',
      parentMessageId: 'msg-wc-2',
      title: 'Neon Rain Snack & Drink Pairing',
      createdBy: 'mia',
      createdAt: t(15),
      lastActivityAt: t(12),
      archived: false,
      messageCount: 1,
      lastReplyPreview: 'Bringing yuzu soda and chili lime cashews...',
    },
  ];

  const events: ServerEvent[] = [
    {
      id: 'evt-double-feature',
      serverId: 'srv-weekend-crew',
      title: 'Friday Double Feature: Neon Rain + Blade Runner 2049',
      description: 'Bring warm popcorn and headphones. 0ms drift screening in Voice Lounge.',
      sourceType: 'featured',
      startAt: futureMins(8),
      createdBy: 'mia',
      rsvps: { mia: 'going', aarav: 'going', kenji: 'maybe', zoe: 'going' },
    },
    {
      id: 'evt-sunday-35mm',
      serverId: 'srv-weekend-crew',
      title: 'Sunday Director Commentary & Q&A',
      description: 'Post-credits breakdown in the After-Show Stage room.',
      sourceType: 'featured',
      startAt: futureMins(60 * 48),
      createdBy: 'aarav',
      rsvps: { aarav: 'going', mia: 'going' },
    },
  ];

  const soundboardClips: SoundboardClip[] = [
    { id: 'sb-popcorn', serverId: 'srv-weekend-crew', name: 'Popcorn Pop', emoji: '🍿', cueId: 'popcorn', uploadedBy: 'aarav' },
    { id: 'sb-applause', serverId: 'srv-weekend-crew', name: 'Standing Ovation', emoji: '👏', cueId: 'applause', uploadedBy: 'mia' },
    { id: 'sb-rimshot', serverId: 'srv-weekend-crew', name: 'Rimshot', emoji: '🥁', cueId: 'rimshot', uploadedBy: 'kenji' },
    { id: 'sb-airhorn', serverId: 'srv-weekend-crew', name: 'Airhorn', emoji: '📣', cueId: 'airhorn', uploadedBy: 'zoe' },
    { id: 'sb-suspense', serverId: 'srv-weekend-crew', name: 'Plot Twist', emoji: '🎻', cueId: 'suspense', uploadedBy: 'mia' },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud-1',
      serverId: 'srv-weekend-crew',
      actorId: 'aarav',
      targetId: 'ch-wc-stage-qa',
      action: 'CHANNEL_CREATED',
      details: 'Created Stage channel After-Show Stage',
      createdAt: t(180),
    },
    {
      id: 'aud-2',
      serverId: 'srv-weekend-crew',
      actorId: 'mia',
      targetId: 'wknd-8492',
      action: 'INVITE_USED',
      details: 'Invite ticket wknd-8492 updated',
      createdAt: t(90),
    },
  ];

  const automodByServer: Record<string, AutomodConfig> = {
    'srv-weekend-crew': {
      serverId: 'srv-weekend-crew',
      enabled: true,
      blockedWords: ['spoiler-leak', 'phish-scam'],
      allowedDomains: ['youtube.com', 'youtu.be', 'closestream.app', 'vimeo.com'],
      maxMentions: 5,
      spamWindowSec: 10,
      spamMaxMsgs: 8,
      action: 'warn',
      logChannelId: 'ch-wc-general',
    },
  };

  const reports: ModerationReport[] = [];

  const sessions: UserSession[] = [
    {
      id: 'sess-current',
      userId: 'aarav',
      device: 'Desktop Screening Rig',
      browser: 'Chrome on Linux',
      location: 'Local Preview Session',
      lastSeenAt: now.toISOString(),
      current: true,
    },
    {
      id: 'sess-mobile',
      userId: 'aarav',
      device: 'Pixel Lounge Companion',
      browser: 'Mobile Web PWA',
      location: 'Home Wi-Fi',
      lastSeenAt: t(55),
      current: false,
    },
  ];

  const twoFactorByUser: Record<string, TwoFactorConfig> = {};

  const notesByChannel: Record<string, ChannelNote> = {
    'ch-wc-movie-night': {
      channelId: 'ch-wc-movie-night',
      content:
        'Screening Checklist:\n• Test synced audio before 9:00 PM\n• Upload English .vtt captions\n• Vote on intermission snack poll',
      updatedBy: 'mia',
      updatedAt: t(30),
    },
  };

  const todosByChannel: Record<string, ChannelTodo[]> = {
    'ch-wc-movie-night': [
      {
        id: 'todo-1',
        channelId: 'ch-wc-movie-night',
        text: 'Upload .vtt subtitles for Neon Rain',
        done: true,
        assigneeId: 'mia',
        createdBy: 'mia',
        createdAt: t(40),
      },
      {
        id: 'todo-2',
        channelId: 'ch-wc-movie-night',
        text: 'Vote on second feature in Up Next queue',
        done: false,
        assigneeId: 'aarav',
        createdBy: 'kenji',
        createdAt: t(20),
      },
    ],
  };

  const webhooks: ChannelWebhook[] = [
    {
      id: 'wh-moviebot',
      serverId: 'srv-weekend-crew',
      channelId: 'ch-wc-movie-night',
      name: 'MovieBot Digest Hook',
      token: 'cs_wh_demo_99a8b7',
      url: 'https://api.closestream.app/webhooks/ch-wc-movie-night/cs_wh_demo_99a8b7',
      createdBy: 'aarav',
      createdAt: t(300),
    },
  ];

  return {
    users,
    credentials: {
      'aarav@closestream.app': 'CinemaLounge!26',
      'mia@closestream.app': 'CinemaLounge!26',
      'kenji@closestream.app': 'CinemaLounge!26',
      'zoe@closestream.app': 'CinemaLounge!26',
    },
    activeSessionUserId: 'aarav',
    servers,
    messagesByChannel,
    threads,
    bookmarksByUser: { aarav: ['msg-mn-1'] },
    scheduledMessages: [],
    reminders: [],
    events,
    soundboardClips,
    auditLogs,
    automodByServer,
    reports,
    sessions,
    twoFactorByUser,
    notesByChannel,
    todosByChannel,
    webhooks,
    recordingsByUser: {},
    friends: ['mia', 'kenji', 'zoe', 'priya'],
    friendRequests: [
      {
        id: 'freq-nora',
        fromUserId: 'nora',
        toUserId: 'aarav',
        createdAt: t(120),
      },
    ],
    blockedIds: [],
    dmConversations,
    voiceParticipants,
    watchParties,
    sharedFiles,
    resetTokens: {},
  };
}

export type PresenceStatus = 'online' | 'idle' | 'dnd' | 'offline';

export type BadgeId =
  | 'first-watch-party'
  | 'night-owl'
  | 'century-chatter'
  | 'host-with-the-most'
  | 'reaction-king'
  | 'cinema-patron';

export interface User {
  id: string;
  username: string;
  displayName: string;
  email: string;
  avatarUrl: string;
  bannerUrl?: string;
  bio?: string;
  pronouns?: string;
  badges?: BadgeId[];
  richPresence?: string;
  xpByServer?: Record<string, number>;
  presence: PresenceStatus;
  customStatus: string;
  nameColor: 'amber' | 'coral' | 'magenta' | 'cream';
  createdAt: string;
}

export interface Role {
  id: string;
  serverId: string;
  name: string;
  color: string;
  permissions: number;
  position: number;
  isDefault?: boolean;
  isOwner?: boolean;
}

export interface ChannelPermissionOverride {
  roleId: string;
  allow: number;
  deny: number;
}

export type ChannelType = 'text' | 'voice' | 'stage';

export interface Channel {
  id: string;
  serverId: string;
  name: string;
  type: ChannelType;
  categoryId: string;
  categoryName: string;
  topic: string;
  position: number;
  unreadCount: number;
  mentionCount: number;
  slowModeSec?: number;
  locked?: boolean;
  overrides: ChannelPermissionOverride[];
}

export interface ServerMember {
  userId: string;
  serverId: string;
  roleIds: string[];
  joinedAt: string;
  nickname?: string;
  timeoutUntil?: string | null;
}

export interface ServerBan {
  userId: string;
  reason: string;
  bannedBy: string;
  bannedAt: string;
}

export type InviteExpiry = '1h' | '24h' | '7d' | 'never';

export interface Invite {
  code: string;
  serverId: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string | null;
  expiresLabel: InviteExpiry;
  maxUses: number | null;
  uses: number;
}

export interface CustomEmoji {
  id: string;
  serverId: string;
  name: string;
  imageUrl: string;
  uploadedBy: string;
}

export interface ServerWelcomeConfig {
  enabled: boolean;
  rulesText: string;
  pickableRoleIds: string[];
  welcomeChannelId?: string;
}

export interface Server {
  id: string;
  name: string;
  initials: string;
  iconUrl?: string;
  bannerUrl?: string;
  description?: string;
  category?: string;
  tags?: string[];
  isPublic?: boolean;
  ownerId: string;
  roles: Role[];
  channels: Channel[];
  members: ServerMember[];
  bans?: ServerBan[];
  invites: Invite[];
  collapsedCategories: string[];
  customEmojis?: CustomEmoji[];
  xpEnabled?: boolean;
  boostCount?: number;
  boosters?: string[];
  welcomeConfig?: ServerWelcomeConfig;
  acceptedRulesUserIds?: string[];
}

export interface VoiceMessageMeta {
  durationSec: number;
  waveform: number[];
}

export interface Attachment {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  vaultFileId?: string;
  voiceMeta?: VoiceMessageMeta;
}

export type SharedFileKind = 'video' | 'audio' | 'image' | 'document';

export interface SharedFileItem {
  id: string;
  channelId: string;
  serverId?: string;
  uploaderId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  kind: SharedFileKind;
  createdAt: string;
  fallbackUrl?: string;
}

export interface PollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface PollData {
  id: string;
  question: string;
  options: PollOption[];
  allowMultiple?: boolean;
  anonymous?: boolean;
  closesAt?: string | null;
  closed?: boolean;
}

export interface LinkPreview {
  url: string;
  title: string;
  description: string;
  domain: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface Message {
  id: string;
  channelId: string;
  authorId: string;
  content: string;
  createdAt: string;
  editedAt?: string;
  replyToId?: string;
  threadId?: string;
  watchTimestampSec?: number;
  forwardedFrom?: { authorName: string; channelName: string };
  attachments: Attachment[];
  poll?: PollData;
  linkPreview?: LinkPreview;
  reactions: MessageReaction[];
  pinned: boolean;
  mentions: string[];
  botName?: string;
  botAvatarUrl?: string;
  clientNonce?: string;
  pending?: boolean;
  failed?: boolean;
}

export interface Thread {
  id: string;
  serverId: string;
  channelId: string;
  parentMessageId: string;
  title: string;
  createdBy: string;
  createdAt: string;
  lastActivityAt: string;
  archived: boolean;
  messageCount: number;
  lastReplyPreview?: string;
}

export interface ScheduledMessage {
  id: string;
  channelId: string;
  authorId: string;
  content: string;
  sendAt: string;
  createdAt: string;
}

export interface MessageReminder {
  id: string;
  userId: string;
  channelId: string;
  messageId: string;
  preview: string;
  remindAt: string;
  fired?: boolean;
}

export interface PaginatedMessages {
  messages: Message[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface FriendRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  createdAt: string;
}

export interface FriendsSnapshot {
  friendIds: string[];
  requests: FriendRequest[];
  blockedIds: string[];
}

export interface DMConversation {
  id: string;
  participantIds: string[];
  lastMessageAt: string;
  unreadCount: number;
  isGroup?: boolean;
  name?: string;
  iconUrl?: string;
  ownerId?: string;
  readBy?: Record<string, string>;
}

export interface VoiceParticipant {
  userId: string;
  channelId: string;
  muted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  speaking: boolean;
  raisedHand?: boolean;
  isStageSpeaker?: boolean;
}

export interface WatchQueueItem {
  id: string;
  title: string;
  videoUrl: string;
  sourceType: 'youtube' | 'direct' | 'local' | 'featured';
  mediaMode?: 'video' | 'music';
  vaultFileId?: string;
  addedByUserId: string;
  durationSec?: number;
  upvotes: string[];
  downvotes: string[];
}

export interface WatchPartySession {
  id: string;
  channelId: string;
  serverId: string;
  hostUserId: string;
  title: string;
  videoUrl: string;
  sourceType: 'youtube' | 'direct' | 'local' | 'featured';
  mode?: 'video' | 'music';
  vaultFileId?: string;
  subtitleUrl?: string;
  subtitleLabel?: string;
  subtitleFontSize?: 'sm' | 'md' | 'lg';
  subtitleColor?: string;
  playbackRate?: number;
  posterUrl: string;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  seq: number;
  updatedAtMs: number;
  hostOnlyControls: boolean;
  viewerIds: string[];
  queue?: WatchQueueItem[];
}

export type RSVPStatus = 'going' | 'maybe' | 'cant';

export interface ServerEvent {
  id: string;
  serverId: string;
  title: string;
  description: string;
  videoUrl?: string;
  sourceType: 'youtube' | 'direct' | 'featured';
  startAt: string;
  createdBy: string;
  rsvps: Record<string, RSVPStatus>;
}

export type SoundboardCueId = 'popcorn' | 'applause' | 'rimshot' | 'airhorn' | 'suspense';

export interface SoundboardClip {
  id: string;
  serverId: string;
  name: string;
  emoji: string;
  cueId?: SoundboardCueId;
  audioDataUrl?: string;
  uploadedBy: string;
}

export interface AuditLogEntry {
  id: string;
  serverId: string;
  actorId: string;
  targetId?: string;
  action: string;
  details: string;
  createdAt: string;
}

export interface AutomodConfig {
  serverId: string;
  enabled: boolean;
  blockedWords: string[];
  allowedDomains: string[];
  maxMentions: number;
  spamWindowSec: number;
  spamMaxMsgs: number;
  action: 'delete' | 'warn' | 'timeout';
  logChannelId?: string;
}

export interface ModerationReport {
  id: string;
  serverId: string;
  channelId: string;
  messageId: string;
  messagePreview: string;
  targetUserId: string;
  reporterId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface UserSession {
  id: string;
  userId: string;
  device: string;
  browser: string;
  location: string;
  lastSeenAt: string;
  current?: boolean;
}

export interface TwoFactorConfig {
  enabled: boolean;
  secret: string;
  recoveryCodes: string[];
}

export interface ChannelNote {
  channelId: string;
  content: string;
  updatedBy: string;
  updatedAt: string;
}

export interface ChannelTodo {
  id: string;
  channelId: string;
  text: string;
  done: boolean;
  assigneeId?: string;
  createdBy: string;
  createdAt: string;
}

export interface ChannelWebhook {
  id: string;
  serverId: string;
  channelId: string;
  name: string;
  token: string;
  url: string;
  createdBy: string;
  createdAt: string;
}

export interface SavedRecording {
  id: string;
  title: string;
  channelName: string;
  durationSec: number;
  sizeBytes: number;
  createdAt: string;
  vaultFileId: string;
}

export interface AuthResponse {
  accessToken: string;
  user: User;
  requires2FA?: boolean;
  pending2FAUserId?: string;
  pendingToken?: string;
}

export type ThemePreset = 'cinema' | 'aurora' | 'light';
export type NotificationLevel = 'all' | 'mentions' | 'none';
export type VirtualBgMode = 'none' | 'blur' | 'cinema' | 'lounge' | 'neon' | 'custom';

export interface UserPreferences {
  accentIntensity: 'subtle' | 'warm' | 'vivid';
  theme: ThemePreset;
  customAccentHex: string;
  compactMode: boolean;
  fontScale: 'sm' | 'md' | 'lg';
  language: 'en' | 'hi';
  reduceMotion: boolean;
  desktopNotifications: boolean;
  soundEffects: boolean;
  notifScheduleEnabled: boolean;
  dndStartHour: number;
  dndEndHour: number;
  mutedServers: Record<string, number | null>;
  channelNotifLevels: Record<string, NotificationLevel>;
  defaultInputDeviceId: string;
  defaultOutputDeviceId: string;
  defaultCameraDeviceId: string;
  noiseSuppression: boolean;
  echoCancellation: boolean;
  inputSensitivity: number;
  pushToTalk: boolean;
  pushToTalkKey: string;
  virtualBg: VirtualBgMode;
  customBgUrl: string;
  showActivity: boolean;
  dmReadReceipts: boolean;
  allowFriendRequestsFrom: 'everyone' | 'mutuals';
  allowDmsFrom: 'everyone' | 'friends';
  tourCompleted: boolean;
}

export interface ToastNotification {
  id: string;
  title: string;
  description?: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

export type RealtimeConnectionStatus = 'connected' | 'connecting' | 'reconnecting' | 'offline';

export type RealtimeEventMap = {
  'message.create': { channelId: string; message: Message };
  'message.update': { channelId: string; message: Message };
  'message.delete': { channelId: string; messageId: string };
  'reaction.add': { channelId: string; messageId: string; emoji: string; userId: string };
  'reaction.remove': { channelId: string; messageId: string; emoji: string; userId: string };
  'poll.vote': { channelId: string; message: Message };
  'poll.close': { channelId: string; message: Message };
  'thread.create': { channelId: string; thread: Thread };
  'thread.message': { channelId: string; threadId: string; message: Message };
  'typing.start': { channelId: string; userId: string; username: string };
  'presence.update': { userId: string; presence: PresenceStatus; customStatus: string; richPresence?: string };
  'presence.activity': { userId: string; richPresence: string };
  'voice.join': { participant: VoiceParticipant };
  'voice.leave': { channelId: string; userId: string };
  'voice.state': { participant: VoiceParticipant };
  'stage.state': { channelId: string; participant: VoiceParticipant };
  'voice.soundboard': { channelId: string; userId: string; cue: SoundboardCueId; clipId?: string };
  'voice.recording': { channelId: string; userId: string; active: boolean };
  'signal': {
    channelId: string;
    fromUserId: string;
    toUserId: string;
    kind: 'offer' | 'answer' | 'ice';
    payload: string;
  };
  'watch.start': { channelId: string; session: WatchPartySession };
  'watch.play': { channelId: string; seq: number; timestampMs: number; positionSec: number };
  'watch.pause': { channelId: string; seq: number; timestampMs: number; positionSec: number };
  'watch.seek': { channelId: string; seq: number; timestampMs: number; positionSec: number };
  'watch.stop': { channelId: string };
  'watch.host': { channelId: string; hostUserId: string; hostOnlyControls: boolean };
  'watch.queue': { channelId: string; queue: WatchQueueItem[] };
  'watch.subtitles': { channelId: string; subtitleUrl?: string; subtitleLabel?: string };
  'watch.react': { channelId: string; emoji: string; userId: string; id: string };
  'event.sync': { serverId: string };
  'vault.sync': { channelId: string };
  'server.sync': { serverId: string };
  'dm.read': { conversationId: string; userId: string; messageId: string };
  'dm.sync': { conversationId: string };
  'friend.sync': Record<string, never>;
  'audit.create': { serverId: string; entry: AuditLogEntry };
  'notes.update': { channelId: string; note: ChannelNote };
  'todos.update': { channelId: string; todos: ChannelTodo[] };
};

export type RealtimeEventType = keyof RealtimeEventMap;

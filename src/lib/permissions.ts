import type { Channel, Server, User } from '../types';

export const Permission = {
  ADMINISTRATOR: 1 << 0,
  MANAGE_SERVER: 1 << 1,
  MANAGE_ROLES: 1 << 2,
  MANAGE_CHANNELS: 1 << 3,
  VIEW_CHANNEL: 1 << 4,
  SEND_MESSAGES: 1 << 5,
  CONNECT_VOICE: 1 << 6,
  MANAGE_EVENTS: 1 << 7,
  MANAGE_EMOJIS: 1 << 8,
  USE_SOUNDBOARD: 1 << 9,
  MODERATE_MEMBERS: 1 << 10,
  VIEW_AUDIT_LOG: 1 << 11,
  MANAGE_MESSAGES: 1 << 12,
  MENTION_EVERYONE: 1 << 13,
  ADD_REACTIONS: 1 << 14,
  ATTACH_FILES: 1 << 15,
  SPEAK_IN_STAGE: 1 << 16,
} as const;

export type PermissionFlag = (typeof Permission)[keyof typeof Permission];

export const ALL_PERMISSIONS: PermissionFlag[] = [
  Permission.ADMINISTRATOR,
  Permission.MANAGE_SERVER,
  Permission.MANAGE_ROLES,
  Permission.MANAGE_CHANNELS,
  Permission.VIEW_CHANNEL,
  Permission.SEND_MESSAGES,
  Permission.CONNECT_VOICE,
  Permission.MANAGE_EVENTS,
  Permission.MANAGE_EMOJIS,
  Permission.USE_SOUNDBOARD,
  Permission.MODERATE_MEMBERS,
  Permission.VIEW_AUDIT_LOG,
  Permission.MANAGE_MESSAGES,
  Permission.MENTION_EVERYONE,
  Permission.ADD_REACTIONS,
  Permission.ATTACH_FILES,
  Permission.SPEAK_IN_STAGE,
];

export const DEFAULT_MEMBER_PERMISSIONS =
  Permission.VIEW_CHANNEL |
  Permission.SEND_MESSAGES |
  Permission.CONNECT_VOICE |
  Permission.USE_SOUNDBOARD |
  Permission.MENTION_EVERYONE |
  Permission.ADD_REACTIONS |
  Permission.ATTACH_FILES |
  Permission.SPEAK_IN_STAGE;

export const PERMISSION_METADATA: Record<
  PermissionFlag,
  { label: string; description: string }
> = {
  [Permission.ADMINISTRATOR]: {
    label: 'Administrator',
    description: 'Full access to all server settings, channels, moderation, and overrides.',
  },
  [Permission.MANAGE_SERVER]: {
    label: 'Manage Server',
    description: 'Rename crew, adjust discovery/welcome settings, and create or revoke invites.',
  },
  [Permission.MANAGE_ROLES]: {
    label: 'Manage Roles',
    description: 'Create, edit, delete roles, and configure channel overrides.',
  },
  [Permission.MANAGE_CHANNELS]: {
    label: 'Manage Channels',
    description: 'Create, edit, lock, slow-mode, reorder, and delete channels.',
  },
  [Permission.VIEW_CHANNEL]: {
    label: 'View Channels',
    description: 'Read messages and see screening rooms in this crew.',
  },
  [Permission.SEND_MESSAGES]: {
    label: 'Send Messages',
    description: 'Post messages, threads, polls, and slash commands.',
  },
  [Permission.CONNECT_VOICE]: {
    label: 'Connect Voice & Video',
    description: 'Join Voice Lounge, Stage rooms, share screen, and join watch parties.',
  },
  [Permission.MANAGE_EVENTS]: {
    label: 'Manage Events',
    description: 'Schedule and cancel Movie Night events on the crew calendar.',
  },
  [Permission.MANAGE_EMOJIS]: {
    label: 'Manage Custom Emojis',
    description: 'Upload or remove custom server emojis and soundboard clips.',
  },
  [Permission.USE_SOUNDBOARD]: {
    label: 'Use Soundboard',
    description: 'Trigger lounge soundboard effects during voice rooms.',
  },
  [Permission.MODERATE_MEMBERS]: {
    label: 'Moderate Members',
    description: 'Timeout, kick, ban, unban, and resolve reported messages.',
  },
  [Permission.VIEW_AUDIT_LOG]: {
    label: 'View Audit Log',
    description: 'Inspect the server audit trail and automod actions.',
  },
  [Permission.MANAGE_MESSAGES]: {
    label: 'Manage Messages',
    description: 'Pin, delete any message, and archive or close threads and polls.',
  },
  [Permission.MENTION_EVERYONE]: {
    label: 'Mention Everyone',
    description: 'Use @everyone and @here announcements in chat.',
  },
  [Permission.ADD_REACTIONS]: {
    label: 'Add Reactions',
    description: 'React to messages and launch floating watch party bursts.',
  },
  [Permission.ATTACH_FILES]: {
    label: 'Attach Files',
    description: 'Upload videos, audio, voice notes, images, and documents.',
  },
  [Permission.SPEAK_IN_STAGE]: {
    label: 'Speak in Stage',
    description: 'Speak directly or accept speaker promotion in Stage channels.',
  },
};

export function computeBasePermissions(
  userId: string,
  server: Server
): number {
  if (server.ownerId === userId) {
    return ALL_PERMISSIONS.reduce((acc, p) => acc | p, 0);
  }

  const member = server.members.find((m) => m.userId === userId);
  if (!member) return 0;

  let bits = 0;
  for (const role of server.roles) {
    if (role.isDefault || member.roleIds.includes(role.id)) {
      bits |= role.permissions;
    }
  }

  if ((bits & Permission.ADMINISTRATOR) !== 0) {
    return ALL_PERMISSIONS.reduce((acc, p) => acc | p, 0);
  }

  return bits;
}

export function computeChannelPermissions(
  userId: string,
  server: Server,
  channel?: Channel | null
): number {
  const base = computeBasePermissions(userId, server);
  if ((base & Permission.ADMINISTRATOR) !== 0) {
    return base;
  }
  if (!channel) return base;

  const member = server.members.find((m) => m.userId === userId);
  if (!member) return 0;

  let perms = base;

  const defaultRole = server.roles.find((r) => r.isDefault);
  if (defaultRole) {
    const everyoneOverride = channel.overrides.find(
      (o) => o.roleId === defaultRole.id
    );
    if (everyoneOverride) {
      perms &= ~everyoneOverride.deny;
      perms |= everyoneOverride.allow;
    }
  }

  let allow = 0;
  let deny = 0;
  for (const ov of channel.overrides) {
    if (member.roleIds.includes(ov.roleId)) {
      allow |= ov.allow;
      deny |= ov.deny;
    }
  }

  perms &= ~deny;
  perms |= allow;
  return perms;
}

export function can(
  user: Pick<User, 'id'> | null | undefined,
  server: Server | null | undefined,
  channel: Channel | null | undefined,
  permission: PermissionFlag
): boolean {
  if (!user || !server) return false;
  const effective = computeChannelPermissions(user.id, server, channel);
  if ((effective & Permission.ADMINISTRATOR) !== 0) return true;
  return (effective & permission) === permission;
}

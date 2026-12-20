import { create } from 'zustand';
import type {
  RealtimeConnectionStatus,
  ToastNotification,
  User,
  UserPreferences,
  VoiceParticipant,
  WatchPartySession,
} from '../types';

const PREFS_KEY = 'closestream_user_prefs_v2';

export const DEFAULT_PREFS: UserPreferences = {
  accentIntensity: 'warm',
  theme: 'cinema',
  customAccentHex: '#F59E0B',
  compactMode: false,
  fontScale: 'md',
  language: 'en',
  reduceMotion: false,
  desktopNotifications: false,
  soundEffects: true,
  notifScheduleEnabled: false,
  dndStartHour: 23,
  dndEndHour: 8,
  mutedServers: {},
  channelNotifLevels: {},
  defaultInputDeviceId: '',
  defaultOutputDeviceId: '',
  defaultCameraDeviceId: '',
  noiseSuppression: true,
  echoCancellation: true,
  inputSensitivity: 35,
  pushToTalk: false,
  pushToTalkKey: 'Space',
  virtualBg: 'none',
  customBgUrl: '',
  showActivity: true,
  dmReadReceipts: true,
  allowFriendRequestsFrom: 'everyone',
  allowDmsFrom: 'everyone',
  tourCompleted: false,
};

function loadPrefs(): UserPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<UserPreferences>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export type ActiveModalState =
  | null
  | { type: 'create-server' }
  | { type: 'invite'; serverId: string }
  | { type: 'create-channel'; serverId: string; defaultType?: 'text' | 'voice' | 'stage' }
  | { type: 'edit-channel'; serverId: string; channelId: string }
  | {
      type: 'server-settings';
      serverId: string;
      tab?:
        | 'overview'
        | 'roles'
        | 'invites'
        | 'members'
        | 'emojis'
        | 'onboarding'
        | 'moderation'
        | 'automod'
        | 'audit'
        | 'analytics'
        | 'webhooks';
    }
  | {
      type: 'user-settings';
      tab?:
        | 'profile'
        | 'security'
        | 'privacy'
        | 'appearance'
        | 'notifications'
        | 'voice'
        | 'recordings'
        | 'shortcuts';
    }
  | { type: 'quick-switcher' }
  | { type: 'discover-servers' }
  | { type: 'server-events'; serverId: string }
  | { type: 'leaderboard'; serverId: string }
  | { type: 'saved-messages' }
  | { type: 'create-group-dm' }
  | { type: 'user-profile'; userId: string; serverId?: string }
  | { type: 'onboarding-gate'; serverId: string };

interface AppStore {
  user: User | null;
  authChecked: boolean;
  connectionStatus: RealtimeConnectionStatus;

  // UI Layout State
  mobileDrawerOpen: boolean;
  memberListOpen: boolean;
  activeModal: ActiveModalState;
  tourOpen: boolean;
  activeRecordingByChannel: Record<string, string[]>;

  // Voice & Watch Party Live State
  activeVoiceChannelId: string | null;
  activeVoiceServerId: string | null;
  voiceViewActive: boolean;
  watchTheaterOpen: boolean;
  micMuted: boolean;
  deafened: boolean;
  cameraOn: boolean;
  screenSharing: boolean;
  localSpeaking: boolean;
  pttActive: boolean;
  participantVolumes: Record<string, number>;
  locallyMutedUsers: Record<string, boolean>;
  voiceParticipantsByChannel: Record<string, VoiceParticipant[]>;
  watchPartyByChannel: Record<string, WatchPartySession>;
  typingByChannel: Record<string, Record<string, { username: string; expiresAt: number }>>;

  // Preferences & Toasts
  preferences: UserPreferences;
  toasts: ToastNotification[];

  // Actions
  setUser: (user: User | null) => void;
  setAuthChecked: (checked: boolean) => void;
  setConnectionStatus: (status: RealtimeConnectionStatus) => void;
  setMobileDrawerOpen: (open: boolean) => void;
  toggleMemberList: () => void;
  openModal: (modal: ActiveModalState) => void;
  closeModal: () => void;
  setTourOpen: (open: boolean) => void;
  setChannelRecorder: (channelId: string, userId: string, active: boolean) => void;

  setActiveVoiceRoom: (serverId: string | null, channelId: string | null) => void;
  setVoiceViewActive: (active: boolean) => void;
  setWatchTheaterOpen: (open: boolean) => void;
  setMicMuted: (muted: boolean) => void;
  setDeafened: (deafened: boolean) => void;
  setCameraOn: (on: boolean) => void;
  setScreenSharing: (on: boolean) => void;
  setLocalSpeaking: (speaking: boolean) => void;
  setPttActive: (active: boolean) => void;
  setParticipantVolume: (userId: string, volume: number) => void;
  toggleLocallyMutedUser: (userId: string) => void;

  setVoiceParticipantsMap: (map: Record<string, VoiceParticipant[]>) => void;
  upsertVoiceParticipant: (p: VoiceParticipant) => void;
  removeVoiceParticipant: (channelId: string, userId: string) => void;

  setWatchParty: (channelId: string, session: WatchPartySession | null) => void;
  setTypingUser: (channelId: string, userId: string, username: string) => void;

  updatePreferences: (patch: Partial<UserPreferences>) => void;
  pushToast: (toast: Omit<ToastNotification, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppStore>((set) => ({
  user: null,
  authChecked: false,
  connectionStatus: 'connected',

  mobileDrawerOpen: false,
  memberListOpen: true,
  activeModal: null,
  tourOpen: false,
  activeRecordingByChannel: {},

  activeVoiceChannelId: null,
  activeVoiceServerId: null,
  voiceViewActive: false,
  watchTheaterOpen: false,
  micMuted: false,
  deafened: false,
  cameraOn: false,
  screenSharing: false,
  localSpeaking: false,
  pttActive: false,
  participantVolumes: {},
  locallyMutedUsers: {},
  voiceParticipantsByChannel: {},
  watchPartyByChannel: {},
  typingByChannel: {},

  preferences: loadPrefs(),
  toasts: [],

  setUser: (user) => set({ user }),
  setAuthChecked: (authChecked) => set({ authChecked }),
  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),
  setMobileDrawerOpen: (mobileDrawerOpen) => set({ mobileDrawerOpen }),
  toggleMemberList: () => set((s) => ({ memberListOpen: !s.memberListOpen })),
  openModal: (activeModal) => set({ activeModal }),
  closeModal: () => set({ activeModal: null }),
  setTourOpen: (tourOpen) => set({ tourOpen }),

  setChannelRecorder: (channelId, userId, active) =>
    set((s) => {
      const current = s.activeRecordingByChannel[channelId] || [];
      const next = active
        ? Array.from(new Set([...current, userId]))
        : current.filter((id) => id !== userId);
      return {
        activeRecordingByChannel: {
          ...s.activeRecordingByChannel,
          [channelId]: next,
        },
      };
    }),

  setActiveVoiceRoom: (activeVoiceServerId, activeVoiceChannelId) =>
    set({ activeVoiceServerId, activeVoiceChannelId }),
  setVoiceViewActive: (voiceViewActive) => set({ voiceViewActive }),
  setWatchTheaterOpen: (watchTheaterOpen) => set({ watchTheaterOpen }),
  setMicMuted: (micMuted) => set({ micMuted }),
  setDeafened: (deafened) =>
    set((s) => ({
      deafened,
      micMuted: deafened ? true : s.micMuted,
    })),
  setCameraOn: (cameraOn) => set({ cameraOn }),
  setScreenSharing: (screenSharing) => set({ screenSharing }),
  setLocalSpeaking: (localSpeaking) => set({ localSpeaking }),
  setPttActive: (pttActive) => set({ pttActive }),

  setParticipantVolume: (userId, volume) =>
    set((s) => ({
      participantVolumes: { ...s.participantVolumes, [userId]: volume },
    })),

  toggleLocallyMutedUser: (userId) =>
    set((s) => ({
      locallyMutedUsers: {
        ...s.locallyMutedUsers,
        [userId]: !s.locallyMutedUsers[userId],
      },
    })),

  setVoiceParticipantsMap: (voiceParticipantsByChannel) => set({ voiceParticipantsByChannel }),

  upsertVoiceParticipant: (p) =>
    set((s) => {
      const existing = s.voiceParticipantsByChannel[p.channelId] || [];
      const idx = existing.findIndex((x) => x.userId === p.userId);
      const next = idx === -1 ? [...existing, p] : existing.map((x, i) => (i === idx ? p : x));
      return {
        voiceParticipantsByChannel: {
          ...s.voiceParticipantsByChannel,
          [p.channelId]: next,
        },
      };
    }),

  removeVoiceParticipant: (channelId, userId) =>
    set((s) => ({
      voiceParticipantsByChannel: {
        ...s.voiceParticipantsByChannel,
        [channelId]: (s.voiceParticipantsByChannel[channelId] || []).filter(
          (x) => x.userId !== userId
        ),
      },
    })),

  setWatchParty: (channelId, session) =>
    set((s) => {
      const next = { ...s.watchPartyByChannel };
      if (session) next[channelId] = session;
      else delete next[channelId];
      return { watchPartyByChannel: next };
    }),

  setTypingUser: (channelId, userId, username) =>
    set((s) => ({
      typingByChannel: {
        ...s.typingByChannel,
        [channelId]: {
          ...(s.typingByChannel[channelId] || {}),
          [userId]: { username, expiresAt: Date.now() + 3500 },
        },
      },
    })),

  updatePreferences: (patch) =>
    set((s) => {
      const next = { ...s.preferences, ...patch };
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return { preferences: next };
    }),

  pushToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((s) => ({
      toasts: [...s.toasts.slice(-3), { ...toast, id }],
    }));
    window.setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, 4500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

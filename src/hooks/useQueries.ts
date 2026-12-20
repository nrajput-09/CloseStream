import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAppStore } from '../store/useAppStore';

export const queryKeys = {
  users: ['users'] as const,
  servers: ['servers'] as const,
  publicServers: ['publicServers'] as const,
  friends: ['friends'] as const,
  dms: ['dms'] as const,
  messages: (channelId: string) => ['messages', channelId] as const,
  threads: (channelId: string) => ['threads', channelId] as const,
  threadMessages: (threadId: string) => ['threadMessages', threadId] as const,
  sharedFiles: (scopeKey: string) => ['sharedFiles', scopeKey] as const,
  bookmarks: ['bookmarks'] as const,
  events: (serverId?: string) => ['events', serverId || 'all'] as const,
  soundboard: (serverId: string) => ['soundboard', serverId] as const,
  notes: (channelId: string) => ['notes', channelId] as const,
  todos: (channelId: string) => ['todos', channelId] as const,
  reminders: ['reminders'] as const,
  scheduled: ['scheduled'] as const,
};

export function useKnownUsers() {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.users,
    queryFn: () => api.listUsers(),
    enabled: Boolean(user),
    staleTime: 10_000,
  });
}

export function useServers() {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.servers,
    queryFn: () => api.listServers(),
    enabled: Boolean(user),
  });
}

export function usePublicServers() {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.publicServers,
    queryFn: () => api.listPublicServers(),
    enabled: Boolean(user),
  });
}

export function useFriends() {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.friends,
    queryFn: () => api.getFriends(),
    enabled: Boolean(user),
  });
}

export function useDMConversations() {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.dms,
    queryFn: () => api.getDMs(),
    enabled: Boolean(user),
  });
}

export function useSharedFiles(scope?: { serverId?: string; channelId?: string }) {
  const user = useAppStore((s) => s.user);
  const scopeKey = scope?.serverId
    ? `srv:${scope.serverId}`
    : scope?.channelId
      ? `ch:${scope.channelId}`
      : 'all';
  return useQuery({
    queryKey: queryKeys.sharedFiles(scopeKey),
    queryFn: () => api.listSharedFiles(scope),
    enabled: Boolean(user),
  });
}

export function useChannelMessages(channelId: string | undefined) {
  const user = useAppStore((s) => s.user);
  return useInfiniteQuery({
    queryKey: queryKeys.messages(channelId || ''),
    queryFn: ({ pageParam }) =>
      api.getMessages(channelId || '', pageParam as string | undefined, 50),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: () => undefined,
    getPreviousPageParam: (firstPage) =>
      firstPage.hasMore && firstPage.nextCursor ? firstPage.nextCursor : undefined,
    enabled: Boolean(user && channelId),
  });
}

export function useThreads(channelId: string | undefined) {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.threads(channelId || ''),
    queryFn: () => api.listThreads(channelId || ''),
    enabled: Boolean(user && channelId),
  });
}

export function useServerEvents(serverId?: string) {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.events(serverId),
    queryFn: () => api.listEvents(serverId),
    enabled: Boolean(user),
  });
}

export function useBookmarks() {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.bookmarks,
    queryFn: () => api.listBookmarks(),
    enabled: Boolean(user),
  });
}

export function useSoundboardClips(serverId: string | undefined) {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.soundboard(serverId || ''),
    queryFn: () => api.listSoundboardClips(serverId || ''),
    enabled: Boolean(user && serverId),
  });
}

export function useChannelNote(channelId: string | undefined) {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.notes(channelId || ''),
    queryFn: () => api.getChannelNote(channelId || ''),
    enabled: Boolean(user && channelId),
  });
}

export function useChannelTodos(channelId: string | undefined) {
  const user = useAppStore((s) => s.user);
  return useQuery({
    queryKey: queryKeys.todos(channelId || ''),
    queryFn: () => api.listChannelTodos(channelId || ''),
    enabled: Boolean(user && channelId),
  });
}

export function useInvalidateAll() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: queryKeys.users });
    qc.invalidateQueries({ queryKey: queryKeys.servers });
    qc.invalidateQueries({ queryKey: queryKeys.publicServers });
    qc.invalidateQueries({ queryKey: queryKeys.friends });
    qc.invalidateQueries({ queryKey: queryKeys.dms });
    qc.invalidateQueries({ queryKey: ['sharedFiles'] });
    qc.invalidateQueries({ queryKey: ['events'] });
    qc.invalidateQueries({ queryKey: queryKeys.bookmarks });
  };
}

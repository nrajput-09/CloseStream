import { useMemo } from 'react';
import type { Message, Server, ServerEvent, User } from '../../types';
import { formatDayLabel } from './chatHelpers';
import type { VirtualItemData } from './ChatMessageList';

export function useChatRows({
  allMessages,
  searchQuery,
  mentionQuery,
  server,
  dmRecipient,
  users,
  serverEvents,
}: {
  allMessages: Message[];
  searchQuery: string;
  mentionQuery: string | null;
  server?: Server;
  dmRecipient?: User;
  users: User[];
  serverEvents: ServerEvent[];
}) {
  const filteredMessages = useMemo(() => {
    if (!searchQuery.trim()) return allMessages;
    const q = searchQuery.toLowerCase();
    return allMessages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.attachments.some((a) => a.name.toLowerCase().includes(q)) ||
        Boolean(m.poll?.question.toLowerCase().includes(q))
    );
  }, [allMessages, searchQuery]);

  const pinnedMessages = useMemo(() => allMessages.filter((m) => m.pinned), [allMessages]);

  const virtualRows = useMemo<VirtualItemData[]>(() => {
    const items: VirtualItemData[] = [];
    let lastDay = '';
    for (let i = 0; i < filteredMessages.length; i++) {
      const m = filteredMessages[i];
      const day = formatDayLabel(m.createdAt);
      if (day !== lastDay) {
        items.push({ kind: 'divider', id: `div-${day}-${m.id}`, label: day });
        lastDay = day;
      }
      const prev = i > 0 ? filteredMessages[i - 1] : null;
      const sameDay = prev ? formatDayLabel(prev.createdAt) === day : false;
      const close = prev
        ? new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000
        : false;
      items.push({
        kind: 'message',
        id: m.id,
        message: m,
        grouped: Boolean(
          prev && sameDay && close && prev.authorId === m.authorId && !m.replyToId && !m.threadId
        ),
      });
    }
    return items;
  }, [filteredMessages]);

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    const pool = server
      ? users.filter((u) => server.members.some((m) => m.userId === u.id))
      : dmRecipient
        ? [dmRecipient]
        : users;
    return pool
      .filter(
        (u) => u.username.toLowerCase().includes(q) || u.displayName.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [mentionQuery, server, users, dmRecipient]);

  const nextEvent = useMemo(
    () =>
      serverEvents
        .filter((ev) => new Date(ev.startAt).getTime() > Date.now() - 30 * 60_000)
        .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())[0],
    [serverEvents]
  );

  return { filteredMessages, pinnedMessages, virtualRows, mentionCandidates, nextEvent };
}

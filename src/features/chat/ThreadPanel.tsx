import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArchiveRestore, MessageSquare, Send, X } from 'lucide-react';
import { Avatar } from '../../components/ui/Primitives';
import { queryKeys, useKnownUsers, useThreads } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { renderSafeMarkdownHtml } from '../../lib/sanitize';
import { useAppStore } from '../../store/useAppStore';
import type { Message, Server, Thread } from '../../types';

export default function ThreadPanel({
  channelId,
  server,
  activeThreadId,
  parentMessage,
  onSelectThread,
  onClose,
}: {
  channelId: string;
  server?: Server;
  activeThreadId: string | null;
  parentMessage?: Message | null;
  onSelectThread: (threadId: string | null) => void;
  onClose: () => void;
}) {
  const user = useAppStore((s) => s.user);
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const { data: users = [] } = useKnownUsers();
  const { data: threads = [] } = useThreads(channelId);
  const [replyText, setReplyText] = useState('');
  const [newTitle, setNewTitle] = useState('');

  const activeThread: Thread | undefined = threads.find((t) => t.id === activeThreadId);

  const { data: threadMessages = [], isLoading } = useQuery({
    queryKey: queryKeys.threadMessages(activeThreadId || ''),
    queryFn: () => api.getThreadMessages(channelId, activeThreadId || ''),
    enabled: Boolean(activeThreadId),
  });

  const handleCreateAndReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parentMessage || !user) return;
    const title = newTitle.trim() || parentMessage.content.slice(0, 48) || 'Thread discussion';
    try {
      const created = await api.createThread({
        channelId,
        parentMessageId: parentMessage.id,
        title,
      });
      await qc.invalidateQueries({ queryKey: queryKeys.threads(channelId) });
      realtime.send('thread.create', { channelId, thread: created });
      onSelectThread(created.id);
      if (replyText.trim()) {
        const msg = await api.sendMessage(channelId, {
          content: replyText.trim(),
          threadId: created.id,
        });
        realtime.send('thread.message', { channelId, threadId: created.id, message: msg });
        await qc.invalidateQueries({ queryKey: queryKeys.threadMessages(created.id) });
        await qc.invalidateQueries({ queryKey: queryKeys.threads(channelId) });
      }
      setNewTitle('');
      setReplyText('');
    } catch {
      pushToast({ title: 'Could not start thread', tone: 'error' });
    }
  };

  const handleSendThreadReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyText.trim() || activeThread.archived) return;
    const content = replyText.trim();
    setReplyText('');
    try {
      const saved = await api.sendMessage(channelId, {
        content,
        threadId: activeThread.id,
      });
      realtime.send('thread.message', { channelId, threadId: activeThread.id, message: saved });
      await qc.invalidateQueries({ queryKey: queryKeys.threadMessages(activeThread.id) });
      await qc.invalidateQueries({ queryKey: queryKeys.threads(channelId) });
    } catch {
      setReplyText(content);
      pushToast({ title: 'Could not post reply', tone: 'error' });
    }
  };

  const handleToggleArchive = async (thread: Thread) => {
    try {
      await api.toggleArchiveThread(thread.id, !thread.archived);
      await qc.invalidateQueries({ queryKey: queryKeys.threads(channelId) });
      pushToast({ title: thread.archived ? 'Thread reopened' : 'Thread archived', tone: 'info' });
    } catch {
      pushToast({ title: 'Could not update thread', tone: 'error' });
    }
  };

  return (
    <aside
      aria-label="Message Threads"
      className="w-full lg:w-[340px] shrink-0 bg-panel border-t lg:border-t-0 lg:border-l border-white/[0.08] flex flex-col h-80 lg:h-full overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MessageSquare className="w-4 h-4 text-amber shrink-0" />
          <span className="text-xs font-semibold text-cream truncate">
            {activeThread ? activeThread.title : parentMessage ? 'New Thread' : 'Channel Threads'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          {activeThread && (
            <>
              <button
                type="button"
                onClick={() => void handleToggleArchive(activeThread)}
                title={activeThread.archived ? 'Reopen thread' : 'Archive thread'}
                className="p-1.5 rounded-full hover:bg-raised text-secondary hover:text-amber cursor-pointer"
              >
                {activeThread.archived ? (
                  <ArchiveRestore className="w-3.5 h-3.5" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => onSelectThread(null)}
                className="px-2 py-1 rounded-full bg-raised text-xs text-secondary hover:text-cream cursor-pointer"
              >
                All
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close threads panel"
            className="p-1.5 rounded-full hover:bg-raised text-muted hover:text-cream cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!activeThread && parentMessage ? (
        <form onSubmit={handleCreateAndReply} className="p-4 flex flex-col gap-3 flex-1 overflow-y-auto">
          <div className="rounded-[6px] bg-raised/70 border border-white/[0.07] p-3 text-xs text-secondary">
            <p className="font-semibold text-cream mb-1">Parent Message</p>
            <p className="line-clamp-3">{parentMessage.content}</p>
          </div>
          <input
            type="text"
            maxLength={140}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Thread topic (e.g. Snack run coordination)"
            className="rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream focus:border-amber focus:outline-none"
          />
          <textarea
            rows={3}
            maxLength={4000}
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            placeholder="Write the first reply..."
            className="rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream resize-none focus:border-amber focus:outline-none"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            Start Thread
          </button>
        </form>
      ) : !activeThread ? (
        <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2">
          {threads.length === 0 ? (
            <p className="text-xs text-muted text-center py-8">
              No active threads in this channel yet. Hover any message and click Thread to branch a conversation.
            </p>
          ) : (
            threads.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectThread(t.id)}
                className="rounded-[12px] bg-raised/70 hover:bg-high border border-white/[0.07] p-3 text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-cream truncate">{t.title}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-mono ${
                      t.archived ? 'bg-base text-muted' : 'bg-amber/15 text-amber'
                    }`}
                  >
                    {t.archived ? 'Archived' : `${t.messageCount} replies`}
                  </span>
                </div>
                {t.lastReplyPreview && (
                  <p className="text-xs text-secondary truncate mt-1">{t.lastReplyPreview}</p>
                )}
              </button>
            ))
          )}
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
            {isLoading ? (
              <p className="text-xs text-muted text-center py-6">Loading thread...</p>
            ) : threadMessages.length === 0 ? (
              <p className="text-xs text-muted text-center py-6">No replies yet.</p>
            ) : (
              threadMessages.map((m) => {
                const author = users.find((u) => u.id === m.authorId);
                return (
                  <div key={m.id} className="flex items-start gap-2.5 text-xs">
                    <Avatar
                      src={author?.avatarUrl}
                      alt={author?.displayName || m.authorId}
                      sizeClass="w-7 h-7"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-semibold text-amber">
                          {author?.displayName || m.authorId}
                        </span>
                        <span className="text-xs text-muted font-mono">
                          {new Date(m.createdAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div
                        className="text-cream break-words mt-0.5"
                        dangerouslySetInnerHTML={{
                          __html: renderSafeMarkdownHtml(m.content, server?.customEmojis),
                        }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {activeThread.archived ? (
            <div className="p-3 border-t border-white/[0.07] text-center text-xs text-muted">
              Thread auto-archived due to inactivity. Reopen above to reply.
            </div>
          ) : (
            <form
              onSubmit={handleSendThreadReply}
              className="p-2.5 border-t border-white/[0.07] flex items-center gap-2"
            >
              <input
                type="text"
                maxLength={4000}
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                placeholder="Reply in thread..."
                className="flex-1 rounded-full bg-raised border border-white/[0.08] px-3.5 py-2 text-xs text-cream focus:border-amber focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Send thread reply"
                className="w-8 h-8 rounded-full bg-amber text-base flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </>
      )}
    </aside>
  );
}

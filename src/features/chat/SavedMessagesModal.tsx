import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Bookmark, Search, Trash2 } from 'lucide-react';
import { Avatar, Modal } from '../../components/ui/Primitives';
import { queryKeys, useBookmarks, useKnownUsers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';

export default function SavedMessagesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const { data: bookmarks = [], isLoading } = useBookmarks();
  const { data: users = [] } = useKnownUsers();
  const { data: reminders = [] } = useQuery({
    queryKey: queryKeys.reminders,
    queryFn: () => api.listReminders(),
    enabled: open,
  });

  const [tab, setTab] = useState<'bookmarks' | 'reminders'>('bookmarks');
  const [search, setSearch] = useState('');

  const filteredBookmarks = bookmarks.filter((m) =>
    !search.trim() ? true : m.content.toLowerCase().includes(search.toLowerCase())
  );

  const handleUnbookmark = async (id: string) => {
    await api.toggleBookmark(id);
    await qc.invalidateQueries({ queryKey: queryKeys.bookmarks });
    pushToast({ title: 'Removed from Saved', tone: 'info' });
  };

  return (
    <Modal open={open} title="Saved Messages & Reminders" onClose={onClose} maxWidthClass="max-w-2xl">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setTab('bookmarks')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'bookmarks' ? 'bg-amber text-base' : 'bg-raised text-secondary'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" /> Saved ({bookmarks.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('reminders')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'reminders' ? 'bg-amber text-base' : 'bg-raised text-secondary'
              }`}
            >
              <Bell className="w-3.5 h-3.5" /> Reminders ({reminders.length})
            </button>
          </div>

          {tab === 'bookmarks' && (
            <div className="flex items-center gap-2 rounded-full bg-raised border border-white/[0.08] px-3 py-1.5">
              <Search className="w-3.5 h-3.5 text-muted" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search saved..."
                className="bg-transparent text-xs text-cream focus:outline-none w-40"
              />
            </div>
          )}
        </div>

        {tab === 'bookmarks' ? (
          <div className="flex flex-col gap-2.5 max-h-[52vh] overflow-y-auto pr-1">
            {isLoading ? (
              <p className="text-xs text-secondary text-center py-6">Loading bookmarks...</p>
            ) : filteredBookmarks.length === 0 ? (
              <div className="rounded-[12px] bg-raised/50 border border-white/[0.07] py-10 text-center">
                <Bookmark className="w-8 h-8 text-amber mx-auto mb-2" />
                <p className="text-sm font-semibold text-cream">No saved messages yet</p>
                <p className="text-xs text-secondary mt-1">
                  Hover any message and click the Bookmark icon to save it here.
                </p>
              </div>
            ) : (
              filteredBookmarks.map((m) => {
                const author = users.find((u) => u.id === m.authorId);
                return (
                  <div
                    key={m.id}
                    className="rounded-[12px] bg-raised/75 border border-white/[0.07] p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <Avatar
                        src={author?.avatarUrl}
                        alt={author?.displayName || m.authorId}
                        sizeClass="w-8 h-8"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-amber">
                            {author?.displayName || m.authorId}
                          </span>
                          <span className="text-xs font-mono text-muted">
                            {new Date(m.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-xs text-cream mt-1 break-words">{m.content}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleUnbookmark(m.id)}
                      aria-label="Remove bookmark"
                      className="p-1.5 rounded-full hover:bg-dnd/20 text-muted hover:text-dnd cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-[52vh] overflow-y-auto">
            {reminders.length === 0 ? (
              <p className="text-xs text-muted text-center py-8">
                No active reminders. Use /remind 15m or click Remind me on any message.
              </p>
            ) : (
              reminders.map((r) => (
                <div
                  key={r.id}
                  className="rounded-[12px] bg-raised/75 border border-white/[0.07] p-3.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-cream">{r.preview}</p>
                    <p className="text-xs text-amber mt-0.5 font-mono">
                      Due: {new Date(r.remindAt).toLocaleString()}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                      r.fired ? 'bg-base text-muted' : 'bg-online/20 text-online'
                    }`}
                  >
                    {r.fired ? 'Delivered' : 'Scheduled'}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

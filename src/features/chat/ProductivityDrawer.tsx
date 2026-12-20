import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckSquare, NotebookPen, Plus, Square, Trash2, X } from 'lucide-react';
import { queryKeys, useChannelNote, useChannelTodos } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';

export default function ProductivityDrawer({
  channelId,
  channelName,
  onClose,
}: {
  channelId: string;
  channelName: string;
  onClose: () => void;
}) {
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const { data: note } = useChannelNote(channelId);
  const { data: todos = [] } = useChannelTodos(channelId);

  const [tab, setTab] = useState<'notes' | 'todos'>('notes');
  const [noteDraft, setNoteDraft] = useState('');
  const [todoDraft, setTodoDraft] = useState('');
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    if (note) setNoteDraft(note.content);
  }, [note]);

  const handleSaveNote = async () => {
    setSavingNote(true);
    try {
      const saved = await api.saveChannelNote(channelId, noteDraft);
      qc.setQueryData(queryKeys.notes(channelId), saved);
      realtime.send('notes.update', { channelId, note: saved });
      pushToast({ title: 'Channel notes synced to crew', tone: 'success' });
    } catch {
      pushToast({ title: 'Could not save notes', tone: 'error' });
    } finally {
      setSavingNote(false);
    }
  };

  const handleAddTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!todoDraft.trim()) return;
    const text = todoDraft.trim();
    setTodoDraft('');
    const next = await api.addChannelTodo(channelId, text);
    qc.setQueryData(queryKeys.todos(channelId), next);
    realtime.send('todos.update', { channelId, todos: next });
  };

  const handleToggleTodo = async (id: string) => {
    const next = await api.toggleChannelTodo(channelId, id);
    qc.setQueryData(queryKeys.todos(channelId), next);
    realtime.send('todos.update', { channelId, todos: next });
  };

  const handleDeleteTodo = async (id: string) => {
    const next = await api.deleteChannelTodo(channelId, id);
    qc.setQueryData(queryKeys.todos(channelId), next);
    realtime.send('todos.update', { channelId, todos: next });
  };

  return (
    <aside
      aria-label="Channel Notes and To-Dos"
      className="w-full lg:w-[320px] shrink-0 bg-panel border-t lg:border-t-0 lg:border-l border-white/[0.08] flex flex-col h-80 lg:h-full overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-cream truncate">
          #{channelName} · Shared Board
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close shared board"
          className="p-1.5 rounded-full hover:bg-raised text-muted hover:text-cream cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="px-3 pt-2.5 flex gap-1.5">
        <button
          type="button"
          onClick={() => setTab('notes')}
          className={`flex-1 py-1.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            tab === 'notes' ? 'bg-amber text-base' : 'bg-raised text-secondary'
          }`}
        >
          <NotebookPen className="w-3.5 h-3.5" /> Notes
        </button>
        <button
          type="button"
          onClick={() => setTab('todos')}
          className={`flex-1 py-1.5 rounded-full text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
            tab === 'todos' ? 'bg-amber text-base' : 'bg-raised text-secondary'
          }`}
        >
          <CheckSquare className="w-3.5 h-3.5" /> To-Do ({todos.filter((t) => !t.done).length})
        </button>
      </div>

      {tab === 'notes' ? (
        <div className="flex-1 p-3 flex flex-col gap-2.5 overflow-hidden">
          <textarea
            value={noteDraft}
            onChange={(e) => setNoteDraft(e.target.value)}
            placeholder="Shared scratchpad, snack list, movie timestamps..."
            className="flex-1 w-full rounded-[12px] bg-raised border border-white/[0.08] p-3 text-xs text-cream leading-relaxed resize-none focus:border-amber focus:outline-none"
          />
          <div className="flex items-center justify-between text-xs text-muted">
            <span>
              {note?.updatedAt
                ? `Saved ${new Date(note.updatedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : 'Synced via BroadcastChannel'}
            </span>
            <button
              type="button"
              disabled={savingNote}
              onClick={() => void handleSaveNote()}
              className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
            >
              {savingNote ? 'Syncing...' : 'Save & Sync'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden p-3 gap-2.5">
          <form onSubmit={handleAddTodo} className="flex gap-1.5">
            <input
              type="text"
              value={todoDraft}
              onChange={(e) => setTodoDraft(e.target.value)}
              placeholder="Add checklist item..."
              className="flex-1 rounded-full bg-raised border border-white/[0.08] px-3 py-1.5 text-xs text-cream focus:border-amber focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Add to-do item"
              className="w-8 h-8 rounded-full bg-amber text-base flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="flex-1 overflow-y-auto flex flex-col gap-1.5">
            {todos.length === 0 ? (
              <p className="text-xs text-muted text-center py-6">No tasks yet.</p>
            ) : (
              todos.map((td) => (
                <div
                  key={td.id}
                  className="rounded-[6px] bg-raised/75 border border-white/[0.07] px-2.5 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleTodo(td.id)}
                    className="flex items-center gap-2 min-w-0 text-left cursor-pointer flex-1"
                  >
                    {td.done ? (
                      <CheckSquare className="w-4 h-4 text-online shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-muted shrink-0" />
                    )}
                    <span className={td.done ? 'line-through text-muted truncate' : 'text-cream truncate'}>
                      {td.text}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteTodo(td.id)}
                    aria-label="Delete to-do"
                    className="p-1 rounded-full hover:bg-dnd/20 text-muted hover:text-dnd cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Users } from 'lucide-react';
import { Avatar, Modal } from '../../components/ui/Primitives';
import { queryKeys, useFriends, useKnownUsers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';

export function CreateGroupDMModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = useAppStore((s) => s.user);
  const pushToast = useAppStore((s) => s.pushToast);

  const { data: friendsSnapshot } = useFriends();
  const { data: users = [] } = useKnownUsers();

  const [name, setName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);

  const candidateUsers = useMemo(() => {
    const friendIds = friendsSnapshot?.friendIds || [];
    const list = users.filter((u) => u.id !== me?.id && friendIds.includes(u.id));
    if (list.length > 0) return list;
    return users.filter((u) => u.id !== me?.id);
  }, [friendsSnapshot?.friendIds, users, me?.id]);

  const toggleUser = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 9) {
        pushToast({ title: 'Group DMs support up to 10 people', tone: 'warning' });
        return prev;
      }
      return [...prev, id];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) {
      pushToast({ title: 'Select at least 1 friend', tone: 'warning' });
      return;
    }
    setCreating(true);
    try {
      const dm = await api.createGroupDM({
        name: name.trim() || 'Lounge Group Chat',
        participantIds: selectedIds,
      });
      await qc.invalidateQueries({ queryKey: queryKeys.dms });
      realtime.send('dm.sync', { conversationId: dm.id });
      pushToast({ title: `Created ${dm.name || 'Group DM'}`, tone: 'success' });
      setName('');
      setSelectedIds([]);
      onClose();
      navigate(`/app/dm/${dm.id}`);
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Could not create Group DM',
        tone: 'error',
      });
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal open={open} title="Create Group DM (up to 10 members)" onClose={onClose}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label className="block text-xs font-semibold text-secondary mb-1.5" htmlFor="group-dm-name">
            Group Name
          </label>
          <input
            id="group-dm-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Friday Horror Squad"
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3.5 py-2.5 text-sm text-cream focus:border-amber focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-secondary">Select Friends</span>
            <span className="text-muted">{selectedIds.length}/9 selected</span>
          </div>
          <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-1">
            {candidateUsers.map((u) => {
              const checked = selectedIds.includes(u.id);
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => toggleUser(u.id)}
                  className={`flex items-center justify-between gap-2 rounded-[6px] px-3 py-2 border transition-colors cursor-pointer ${
                    checked
                      ? 'bg-raised border-amber/50 text-cream'
                      : 'bg-base/60 border-white/[0.07] text-secondary hover:text-cream'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={u.avatarUrl} alt={u.displayName} sizeClass="w-7 h-7" roundedClass="rounded-full" presence={u.presence} />
                    <span className="text-xs font-medium truncate">{u.displayName}</span>
                    <span className="text-xs text-muted">@{u.username}</span>
                  </div>
                  <span
                    className={`w-4 h-4 rounded-full border flex items-center justify-center text-xs ${
                      checked ? 'bg-amber border-transparent text-base font-bold' : 'border-white/20'
                    }`}
                  >
                    {checked ? '✓' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-raised text-xs text-secondary cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={creating || selectedIds.length === 0}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-amber hover:bg-amber/90 text-base text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <Users className="w-3.5 h-3.5" />
            {creating ? 'Creating...' : 'Create Group DM'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

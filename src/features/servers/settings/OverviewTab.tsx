import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../../hooks/useQueries';
import { api } from '../../../lib/api';
import { useAppStore } from '../../../store/useAppStore';
import type { Server } from '../../../types';

export function OverviewTab({
  server,
  isOwner,
  canManageServer,
  syncAfterMutation,
  onClose,
}: {
  server: Server;
  isOwner: boolean;
  canManageServer: boolean;
  syncAfterMutation: () => Promise<void>;
  onClose: () => void;
}) {
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [name, setName] = useState(server.name);
  const [desc, setDesc] = useState(server.description || '');
  const [isPublic, setIsPublic] = useState(Boolean(server.isPublic));
  const [xpEnabled, setXpEnabled] = useState(server.xpEnabled !== false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await api.updateServer(server.id, {
        name: name.trim(),
        description: desc.trim(),
        isPublic,
        xpEnabled,
      });
      await syncAfterMutation();
      pushToast({ title: 'Server settings saved', tone: 'success' });
    } catch {
      pushToast({ title: 'Permission denied', tone: 'error' });
    }
  };

  const handleDelete = async () => {
    try {
      await api.deleteServer(server.id);
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      pushToast({ title: `Deleted ${server.name}`, tone: 'info' });
      onClose();
      navigate('/app');
    } catch {
      pushToast({ title: 'Only the owner can delete this server', tone: 'error' });
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={handleSave} className="flex flex-col gap-4">
        <div>
          <label className="text-xs font-medium text-secondary block mb-1.5" htmlFor="srv-rename">
            Server name
          </label>
          <input
            id="srv-rename"
            type="text"
            disabled={!canManageServer}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-sm text-cream disabled:opacity-60 focus:border-amber focus:outline-none"
          />
        </div>

        <div>
          <label className="text-xs font-medium text-secondary block mb-1.5" htmlFor="srv-desc">
            Description
          </label>
          <textarea
            id="srv-desc"
            rows={2}
            disabled={!canManageServer}
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Shown in public discovery"
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-sm text-cream disabled:opacity-60 focus:border-amber focus:outline-none"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <label className="flex items-center justify-between rounded-[6px] bg-raised border border-white/[0.07] px-3.5 py-2.5 cursor-pointer">
            <span className="text-xs text-cream">List in discovery</span>
            <input
              type="checkbox"
              disabled={!canManageServer}
              checked={isPublic}
              onChange={(e) => setIsPublic(e.target.checked)}
              className="accent-amber"
            />
          </label>
          <label className="flex items-center justify-between rounded-[6px] bg-raised border border-white/[0.07] px-3.5 py-2.5 cursor-pointer">
            <span className="text-xs text-cream">Enable XP &amp; levels</span>
            <input
              type="checkbox"
              disabled={!canManageServer}
              checked={xpEnabled}
              onChange={(e) => setXpEnabled(e.target.checked)}
              className="accent-amber"
            />
          </label>
        </div>

        {canManageServer && (
          <button
            type="submit"
            className="self-end px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            Save changes
          </button>
        )}
      </form>

      {isOwner && (
        <div className="rounded-[12px] bg-dnd/10 border border-dnd/30 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-cream">Delete server</p>
            <p className="text-xs text-secondary mt-0.5">
              Removes all channels, messages, and watch party history.
            </p>
          </div>
          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="px-4 py-2 rounded-[6px] bg-dnd text-cream text-xs font-medium cursor-pointer shrink-0"
            >
              Delete server
            </button>
          ) : (
            <div className="flex gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-1.5 rounded-[6px] bg-raised text-xs text-secondary cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="px-3 py-1.5 rounded-[6px] bg-dnd text-xs font-medium text-cream cursor-pointer"
              >
                Confirm
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

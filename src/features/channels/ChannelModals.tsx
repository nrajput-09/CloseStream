import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { Hash, Radio, Volume2 } from 'lucide-react';
import { Modal } from '../../components/ui/Primitives';
import { queryKeys, useServers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { ALL_PERMISSIONS, can, Permission, PERMISSION_METADATA } from '../../lib/permissions';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';
import type { ChannelPermissionOverride } from '../../types';

const createChannelSchema = z.object({
  name: z.string().trim().min(1, 'Channel name is required').max(32),
  type: z.enum(['text', 'voice', 'stage']),
  topic: z.string().trim().max(120).optional(),
});

export function CreateChannelModal({
  open,
  serverId,
  defaultType = 'text',
  onClose,
}: {
  open: boolean;
  serverId: string;
  defaultType?: 'text' | 'voice' | 'stage';
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const pushToast = useAppStore((s) => s.pushToast);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof createChannelSchema>>({
    resolver: zodResolver(createChannelSchema),
    defaultValues: { name: '', type: defaultType, topic: '' },
  });

  const type = watch('type');

  const onSubmit = async (values: z.infer<typeof createChannelSchema>) => {
    try {
      const created = await api.createChannel(serverId, {
        name: values.name,
        type: values.type,
        topic: values.topic || '',
      });
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      realtime.send('server.sync', { serverId });
      pushToast({ title: `Created ${created.name}`, tone: 'success' });
      onClose();
      if (created.type === 'text') {
        navigate(`/app/server/${serverId}/channel/${created.id}`);
      }
    } catch {
      pushToast({ title: 'Could not create channel', tone: 'error' });
    }
  };

  return (
    <Modal open={open} title="Create Screening Room or Channel" onClose={onClose}>
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => setValue('type', 'text')}
            className={`p-3 rounded-[12px] border text-left transition-colors cursor-pointer ${
              type === 'text'
                ? 'bg-raised border-amber text-cream'
                : 'bg-base/60 border-white/[0.07] text-secondary'
            }`}
          >
            <Hash className="w-4 h-4 text-amber mb-1" />
            <p className="text-xs font-semibold">Text</p>
            <p className="text-xs text-muted">Chat &amp; polls</p>
          </button>
          <button
            type="button"
            onClick={() => setValue('type', 'voice')}
            className={`p-3 rounded-[12px] border text-left transition-colors cursor-pointer ${
              type === 'voice'
                ? 'bg-raised border-coral text-cream'
                : 'bg-base/60 border-white/[0.07] text-secondary'
            }`}
          >
            <Volume2 className="w-4 h-4 text-coral mb-1" />
            <p className="text-xs font-semibold">Voice Room</p>
            <p className="text-xs text-muted">Watch party</p>
          </button>
          <button
            type="button"
            onClick={() => setValue('type', 'stage')}
            className={`p-3 rounded-[12px] border text-left transition-colors cursor-pointer ${
              type === 'stage'
                ? 'bg-raised border-magenta text-cream'
                : 'bg-base/60 border-white/[0.07] text-secondary'
            }`}
          >
            <Radio className="w-4 h-4 text-magenta mb-1" />
            <p className="text-xs font-semibold">Stage</p>
            <p className="text-xs text-muted">Host Q&amp;A</p>
          </button>
        </div>

        <div>
          <label className="block text-xs font-semibold text-secondary mb-1.5" htmlFor="ch-name">
            Channel Name
          </label>
          <input
            id="ch-name"
            type="text"
            {...register('name')}
            placeholder={type === 'text' ? 'director-cuts' : 'Late Screening'}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3.5 py-2.5 text-sm text-cream focus:border-amber focus:outline-none"
          />
          {errors.name && <p className="text-xs text-dnd mt-1">{errors.name.message}</p>}
        </div>

        <div>
          <label className="block text-xs font-semibold text-secondary mb-1.5" htmlFor="ch-topic">
            Topic (optional)
          </label>
          <input
            id="ch-topic"
            type="text"
            {...register('topic')}
            placeholder="Cozy double-feature chats"
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3.5 py-2.5 text-sm text-cream focus:border-amber focus:outline-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-raised text-xs text-secondary cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            Create Channel
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function EditChannelModal({
  open,
  serverId,
  channelId,
  onClose,
}: {
  open: boolean;
  serverId: string;
  channelId: string;
  onClose: () => void;
}) {
  const { data: servers = [] } = useServers();
  const user = useAppStore((s) => s.user);
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const server = servers.find((s) => s.id === serverId);
  const channel = server?.channels.find((c) => c.id === channelId);

  const [name, setName] = useState(channel?.name || '');
  const [topic, setTopic] = useState(channel?.topic || '');
  const [slowModeSec, setSlowModeSec] = useState<number>(channel?.slowModeSec || 0);
  const [locked, setLocked] = useState<boolean>(Boolean(channel?.locked));
  const [selectedRoleId, setSelectedRoleId] = useState(server?.roles[0]?.id || '');
  const [overrides, setOverrides] = useState<ChannelPermissionOverride[]>(channel?.overrides || []);

  if (!server || !channel) return null;

  const canManageRoles = can(user, server, null, Permission.MANAGE_ROLES);

  const getTriState = (roleId: string, perm: number): 'allow' | 'inherit' | 'deny' => {
    const ov = overrides.find((o) => o.roleId === roleId);
    if (!ov) return 'inherit';
    if ((ov.allow & perm) === perm) return 'allow';
    if ((ov.deny & perm) === perm) return 'deny';
    return 'inherit';
  };

  const setTriState = (roleId: string, perm: number, state: 'allow' | 'inherit' | 'deny') => {
    setOverrides((prev) => {
      const existing = prev.find((o) => o.roleId === roleId) || { roleId, allow: 0, deny: 0 };
      let allow = existing.allow & ~perm;
      let deny = existing.deny & ~perm;
      if (state === 'allow') allow |= perm;
      if (state === 'deny') deny |= perm;
      const filtered = prev.filter((o) => o.roleId !== roleId);
      if (allow === 0 && deny === 0) return filtered;
      return [...filtered, { roleId, allow, deny }];
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.updateChannel(channel.id, { name, topic, slowModeSec, locked });
      if (canManageRoles) {
        await api.updateChannelOverrides(channel.id, overrides);
      }
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      realtime.send('server.sync', { serverId: server.id });
      pushToast({ title: 'Channel settings saved', tone: 'success' });
      onClose();
    } catch {
      pushToast({ title: 'Could not save channel settings', tone: 'error' });
    }
  };

  const handleDelete = async () => {
    try {
      await api.deleteChannel(channel.id);
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      realtime.send('server.sync', { serverId: server.id });
      pushToast({ title: `Deleted ${channel.name}`, tone: 'info' });
      onClose();
      const fallback = server.channels.find((c) => c.id !== channel.id && c.type === 'text');
      if (fallback) navigate(`/app/server/${server.id}/channel/${fallback.id}`);
      else navigate('/app');
    } catch {
      pushToast({ title: 'Permission denied', tone: 'error' });
    }
  };

  return (
    <Modal open={open} title={`Edit #${channel.name}`} onClose={onClose} maxWidthClass="max-w-xl">
      <form onSubmit={handleSave} className="flex flex-col gap-4">
        <div>
          <label className="block text-xs font-semibold text-secondary mb-1.5" htmlFor="edit-ch-name">
            Name
          </label>
          <input
            id="edit-ch-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3.5 py-2 text-sm text-cream focus:border-amber focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-secondary mb-1.5" htmlFor="edit-ch-topic">
            Topic
          </label>
          <input
            id="edit-ch-topic"
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3.5 py-2 text-sm text-cream focus:border-amber focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-[12px] bg-raised/50 border border-white/[0.07] p-3">
          <div>
            <label className="block text-xs font-semibold text-secondary mb-1" htmlFor="edit-ch-slow">
              Slow Mode Cooldown
            </label>
            <select
              id="edit-ch-slow"
              value={slowModeSec}
              onChange={(e) => setSlowModeSec(Number(e.target.value))}
              className="w-full rounded-[6px] bg-base border border-white/[0.08] px-3 py-2 text-xs text-cream"
            >
              <option value={0}>Off</option>
              <option value={5}>5 seconds</option>
              <option value={15}>15 seconds</option>
              <option value={30}>30 seconds</option>
              <option value={60}>1 minute</option>
              <option value={120}>2 minutes</option>
            </select>
          </div>
          <label className="flex items-center gap-2.5 cursor-pointer pt-4 sm:pt-0 sm:self-end pb-1.5">
            <input
              type="checkbox"
              checked={locked}
              onChange={(e) => setLocked(e.target.checked)}
              className="accent-coral w-4 h-4"
            />
            <span className="text-xs text-cream font-medium">Lock channel (mods only post)</span>
          </label>
        </div>

        {/* Per-channel Role Permission Overrides */}
        {canManageRoles && (
          <div className="rounded-[12px] bg-raised/60 border border-white/[0.07] p-3.5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-cream">Role Permission Overrides</p>
              <select
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                aria-label="Select role for overrides"
                className="rounded-[6px] bg-base border border-white/[0.08] px-2.5 py-1 text-xs text-cream"
              >
                {server.roles
                  .filter((r) => !r.isOwner)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex flex-col gap-2 max-h-48 overflow-y-auto">
              {ALL_PERMISSIONS.filter((p) => p !== Permission.ADMINISTRATOR).map((perm) => {
                const state = getTriState(selectedRoleId, perm);
                return (
                  <div
                    key={perm}
                    className="flex items-center justify-between gap-2 text-xs text-secondary"
                  >
                    <span>{PERMISSION_METADATA[perm].label}</span>
                    <div className="inline-flex rounded-full bg-base p-0.5 border border-white/[0.07]">
                      {(['deny', 'inherit', 'allow'] as const).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setTriState(selectedRoleId, perm, opt)}
                          className={`px-2.5 py-0.5 rounded-full capitalize text-xs cursor-pointer ${
                            state === opt
                              ? opt === 'allow'
                                ? 'bg-online text-base font-semibold'
                                : opt === 'deny'
                                  ? 'bg-dnd text-cream font-semibold'
                                  : 'bg-high text-cream'
                              : 'text-muted hover:text-cream'
                          }`}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={handleDelete}
            className="px-4 py-2 rounded-full bg-dnd/15 hover:bg-dnd/25 text-dnd text-xs font-semibold cursor-pointer"
          >
            Delete Channel
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-full bg-raised text-xs text-secondary cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ScrollText, Sparkles } from 'lucide-react';
import { Modal } from '../../components/ui/Primitives';
import { queryKeys, useServers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';

export function OnboardingGateModal({
  open,
  serverId,
  onClose,
}: {
  open: boolean;
  serverId: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { data: servers = [] } = useServers();
  const pushToast = useAppStore((s) => s.pushToast);

  const server = servers.find((s) => s.id === serverId);
  const welcome = server?.welcomeConfig;
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!server) return null;

  const pickableRoles = server.roles.filter((r) => welcome?.pickableRoleIds.includes(r.id));

  const toggleRole = (roleId: string) => {
    setSelectedRoles((prev) =>
      prev.includes(roleId) ? prev.filter((r) => r !== roleId) : [...prev, roleId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accepted) {
      pushToast({ title: 'Please accept the lounge rules first', tone: 'warning' });
      return;
    }
    setSubmitting(true);
    try {
      await api.acceptServerOnboarding(server.id, selectedRoles);
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      realtime.send('server.sync', { serverId: server.id });
      pushToast({ title: `Welcome to ${server.name}!`, tone: 'success' });
      onClose();
    } catch {
      pushToast({ title: 'Could not complete onboarding', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal open={open} title={`Welcome to ${server.name}`} onClose={onClose} maxWidthClass="max-w-lg">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="rounded-[12px] bg-raised/70 border border-white/[0.08] p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber mb-2">
            <ScrollText className="w-4 h-4" />
            <span>House Screening Rules</span>
          </div>
          <p className="text-xs text-secondary whitespace-pre-wrap leading-relaxed">
            {welcome?.rulesText || 'Be kind, tag spoilers, and enjoy the show together.'}
          </p>
        </div>

        {pickableRoles.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-cream mb-2 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-coral" />
              Pick your lounge interests (optional)
            </p>
            <div className="flex flex-wrap gap-2">
              {pickableRoles.map((role) => {
                const active = selectedRoles.includes(role.id);
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => toggleRole(role.id)}
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors cursor-pointer flex items-center gap-1.5 ${
                      active
                        ? 'bg-raised border-amber text-cream font-semibold'
                        : 'bg-base border-white/[0.07] text-secondary hover:text-cream'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: role.color }} />
                    <span>{role.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <label className="flex items-center gap-2.5 rounded-[12px] bg-base/70 border border-white/[0.08] px-3.5 py-3 cursor-pointer">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
            className="accent-amber w-4 h-4"
          />
          <span className="text-xs text-cream">I agree to follow {server.name}&apos;s lounge etiquette.</span>
        </label>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-raised text-xs text-secondary cursor-pointer"
          >
            Later
          </button>
          <button
            type="submit"
            disabled={submitting || !accepted}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {submitting ? 'Joining...' : 'Enter Crew Lounge'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

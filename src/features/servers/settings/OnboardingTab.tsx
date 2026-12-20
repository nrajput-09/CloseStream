import { useState } from 'react';
import { api } from '../../../lib/api';
import { useAppStore } from '../../../store/useAppStore';
import type { Server } from '../../../types';

export function OnboardingTab({
  server,
  syncAfterMutation,
}: {
  server: Server;
  syncAfterMutation: () => Promise<void>;
}) {
  const pushToast = useAppStore((s) => s.pushToast);
  const [welcomeEnabled, setWelcomeEnabled] = useState(Boolean(server.welcomeConfig?.enabled));
  const [welcomeRules, setWelcomeRules] = useState(server.welcomeConfig?.rulesText || '');
  const [welcomeRoleIds, setWelcomeRoleIds] = useState<string[]>(
    server.welcomeConfig?.pickableRoleIds || []
  );
  const [welcomeChannelId, setWelcomeChannelId] = useState(
    server.welcomeConfig?.welcomeChannelId || ''
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.updateServer(server.id, {
        welcomeConfig: {
          enabled: welcomeEnabled,
          rulesText: welcomeRules.trim(),
          pickableRoleIds: welcomeRoleIds,
          welcomeChannelId: welcomeChannelId || undefined,
        },
      });
      await syncAfterMutation();
      pushToast({ title: 'Onboarding saved', tone: 'success' });
    } catch {
      pushToast({ title: 'Could not save onboarding', tone: 'error' });
    }
  };

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4">
      <label className="flex items-center justify-between rounded-[12px] bg-raised border border-white/[0.07] p-4 cursor-pointer">
        <div>
          <p className="text-sm font-medium text-cream">Welcome screen</p>
          <p className="text-xs text-muted">Show rules and optional roles to new members</p>
        </div>
        <input
          type="checkbox"
          checked={welcomeEnabled}
          onChange={(e) => setWelcomeEnabled(e.target.checked)}
          className="accent-amber"
        />
      </label>
      <div>
        <label className="text-xs font-medium text-secondary block mb-1.5">Rules</label>
        <textarea
          rows={3}
          value={welcomeRules}
          onChange={(e) => setWelcomeRules(e.target.value)}
          placeholder="1. No spoilers without tags. 2. Be kind."
          className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-sm text-cream"
        />
      </div>
      <div>
        <p className="text-xs font-medium text-secondary mb-2">Self-assignable roles</p>
        <div className="flex flex-wrap gap-2">
          {server.roles
            .filter((r) => !r.isDefault && !r.isOwner)
            .map((r) => {
              const active = welcomeRoleIds.includes(r.id);
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() =>
                    setWelcomeRoleIds((prev) =>
                      prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                    )
                  }
                  className={`px-3 py-1.5 rounded-[6px] text-xs border cursor-pointer ${
                    active
                      ? 'bg-amber/15 border-amber/40 text-amber font-medium'
                      : 'bg-base border-white/[0.08] text-muted'
                  }`}
                >
                  {r.name}
                </button>
              );
            })}
        </div>
      </div>
      <div>
        <label className="text-xs font-medium text-secondary block mb-1.5">Welcome channel</label>
        <select
          value={welcomeChannelId}
          onChange={(e) => setWelcomeChannelId(e.target.value)}
          className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream"
        >
          <option value="">None</option>
          {server.channels
            .filter((c) => c.type === 'text')
            .map((c) => (
              <option key={c.id} value={c.id}>
                #{c.name}
              </option>
            ))}
        </select>
      </div>
      <button
        type="submit"
        className="self-end px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
      >
        Save onboarding
      </button>
    </form>
  );
}

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Ticket, Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/Primitives';
import { queryKeys, useServers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { can, Permission } from '../../lib/permissions';
import { useAppStore } from '../../store/useAppStore';
import type { InviteExpiry } from '../../types';

export default function InviteModal({
  open,
  serverId,
  onClose,
}: {
  open: boolean;
  serverId: string;
  onClose: () => void;
}) {
  const { data: servers = [] } = useServers();
  const user = useAppStore((s) => s.user);
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();

  const server = servers.find((s) => s.id === serverId);
  const [expiresIn, setExpiresIn] = useState<InviteExpiry>('24h');
  const [maxUses, setMaxUses] = useState<string>('10');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  if (!server) return null;
  const canManage = can(user, server, null, Permission.MANAGE_SERVER);

  const copyTicket = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      pushToast({ title: 'Ticket code copied', description: code, tone: 'success' });
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      pushToast({ title: `Ticket code: ${code}`, tone: 'info' });
    }
  };

  const generateInvite = async () => {
    setCreating(true);
    try {
      const parsedMax = maxUses.trim() === '' ? null : Math.max(1, Number(maxUses) || 1);
      await api.createInvite(server.id, { expiresIn, maxUses: parsedMax });
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      pushToast({ title: 'New screening ticket issued', tone: 'success' });
    } catch {
      pushToast({ title: 'Could not issue ticket', tone: 'error' });
    } finally {
      setCreating(false);
    }
  };

  const revokeInvite = async (code: string) => {
    try {
      await api.revokeInvite(server.id, code);
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      pushToast({ title: 'Ticket revoked', tone: 'info' });
    } catch {
      pushToast({ title: 'Permission denied', tone: 'error' });
    }
  };

  const primaryInvite = server.invites[0];

  return (
    <Modal open={open} title={`Invite to ${server.name}`} onClose={onClose}>
      <div className="flex flex-col gap-5">
        {/* Featured Ticket Stub Card */}
        {primaryInvite && (
          <div className="rounded-[12px] bg-raised border border-dashed border-amber/40 p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-[6px] bg-amber text-base flex items-center justify-center shrink-0">
                <Ticket className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber">
                  Admit Close Friend
                </p>
                <p className="font-mono text-lg font-bold text-cream truncate">
                  {primaryInvite.code}
                </p>
                <p className="text-xs text-secondary">
                  Expires: {primaryInvite.expiresLabel} · Uses: {primaryInvite.uses}
                  {primaryInvite.maxUses ? ` / ${primaryInvite.maxUses}` : ' / unlimited'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyTicket(primaryInvite.code)}
              className="px-4 py-2 rounded-full bg-amber text-base text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              {copiedCode === primaryInvite.code ? (
                <>
                  <Check className="w-3.5 h-3.5" /> Copied
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" /> Copy
                </>
              )}
            </button>
          </div>
        )}

        {/* Issue New Invite */}
        {canManage && (
          <div className="rounded-[12px] bg-base/60 border border-white/[0.07] p-4 flex flex-col gap-3">
            <p className="text-xs font-semibold text-cream">Mint Custom Ticket</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-muted mb-1" htmlFor="inv-exp">
                  Expires After
                </label>
                <select
                  id="inv-exp"
                  value={expiresIn}
                  onChange={(e) => setExpiresIn(e.target.value as InviteExpiry)}
                  className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream focus:border-amber focus:outline-none"
                >
                  <option value="1h">1 Hour</option>
                  <option value="24h">24 Hours</option>
                  <option value="7d">7 Days</option>
                  <option value="never">Never</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-muted mb-1" htmlFor="inv-uses">
                  Max Uses (blank = ∞)
                </label>
                <input
                  id="inv-uses"
                  type="number"
                  min={1}
                  max={100}
                  value={maxUses}
                  onChange={(e) => setMaxUses(e.target.value)}
                  className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream focus:border-amber focus:outline-none"
                />
              </div>
            </div>
            <button
              type="button"
              disabled={creating}
              onClick={generateInvite}
              className="self-end px-4 py-2 rounded-full bg-amber/20 hover:bg-amber/30 text-amber text-xs font-semibold transition-colors cursor-pointer"
            >
              {creating ? 'Issuing...' : 'Generate Ticket'}
            </button>
          </div>
        )}

        {/* Active Invites List */}
        <div>
          <p className="text-xs font-semibold text-secondary mb-2">
            Active Tickets ({server.invites.length})
          </p>
          <div className="flex flex-col gap-2 max-h-44 overflow-y-auto">
            {server.invites.map((inv) => (
              <div
                key={inv.code}
                className="rounded-[6px] bg-raised/70 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono font-semibold text-cream">{inv.code}</span>
                  <span className="ml-2 text-muted">
                    {inv.uses}
                    {inv.maxUses ? `/${inv.maxUses}` : ''} uses · {inv.expiresLabel}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => copyTicket(inv.code)}
                    className="p-1.5 rounded-full hover:bg-high text-secondary hover:text-cream cursor-pointer"
                    aria-label={`Copy ${inv.code}`}
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => revokeInvite(inv.code)}
                      className="p-1.5 rounded-full hover:bg-dnd/20 text-muted hover:text-dnd cursor-pointer"
                      aria-label={`Revoke ${inv.code}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

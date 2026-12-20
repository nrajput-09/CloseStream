import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Copy, Trash2 } from 'lucide-react';
import { queryKeys } from '../../../hooks/useQueries';
import { api } from '../../../lib/api';
import { realtime } from '../../../lib/realtime';
import { useAppStore } from '../../../store/useAppStore';
import type { ChannelWebhook, Server } from '../../../types';

export function WebhooksTab({ server }: { server: Server }) {
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const [webhooks, setWebhooks] = useState<ChannelWebhook[]>([]);
  const [hookName, setHookName] = useState('MovieBot');
  const [hookChannelId, setHookChannelId] = useState(
    () => server.channels.find((c) => c.type === 'text')?.id || ''
  );
  const [hookTestText, setHookTestText] = useState('Tonight at 9 PM: double feature.');

  useEffect(() => {
    api.listWebhooks(server.id).then(setWebhooks).catch(() => {});
  }, [server.id]);

  return (
    <div className="flex flex-col gap-4 max-h-[58vh] overflow-y-auto pr-1">
      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-3">
        <p className="text-sm font-medium text-cream">Create webhook</p>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={hookName}
            onChange={(e) => setHookName(e.target.value)}
            placeholder="Webhook name"
            className="flex-1 min-w-[140px] rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
          />
          <select
            value={hookChannelId}
            onChange={(e) => setHookChannelId(e.target.value)}
            className="rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
          >
            {server.channels
              .filter((c) => c.type === 'text')
              .map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.name}
                </option>
              ))}
          </select>
          <button
            type="button"
            onClick={async () => {
              if (!hookName.trim() || !hookChannelId) return;
              const created = await api.createWebhook({
                serverId: server.id,
                channelId: hookChannelId,
                name: hookName.trim(),
              });
              setWebhooks((prev) => [...prev, created]);
              pushToast({ title: `Created ${created.name}`, tone: 'success' });
            }}
            className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            Create
          </button>
        </div>
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-2">
        <p className="text-sm font-medium text-cream">Send test message</p>
        <div className="flex gap-2">
          <input
            type="text"
            value={hookTestText}
            onChange={(e) => setHookTestText(e.target.value)}
            className="flex-1 rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
          />
          <button
            type="button"
            onClick={async () => {
              if (!hookChannelId || !hookTestText.trim()) return;
              const msg = await api.triggerWebhook(hookChannelId, hookName || 'Bot', hookTestText);
              realtime.send('message.create', { channelId: hookChannelId, message: msg });
              await qc.invalidateQueries({ queryKey: queryKeys.messages(hookChannelId) });
              pushToast({ title: 'Message posted', tone: 'success' });
            }}
            className="px-3.5 py-1.5 rounded-[6px] bg-amber/15 hover:bg-amber/25 text-amber text-xs font-medium cursor-pointer"
          >
            Send
          </button>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {webhooks.map((w) => (
          <div
            key={w.id}
            className="rounded-[6px] bg-raised border border-white/[0.07] px-3 py-2 flex items-center justify-between gap-2 text-xs"
          >
            <div className="min-w-0">
              <p className="font-medium text-cream">{w.name}</p>
              <p className="text-xs text-muted font-mono truncate">{w.url}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(w.url).catch(() => {});
                  pushToast({ title: 'Webhook URL copied', tone: 'info' });
                }}
                className="p-1.5 rounded-[6px] hover:bg-high text-secondary hover:text-cream cursor-pointer"
                aria-label="Copy webhook URL"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await api.deleteWebhook(w.id);
                  setWebhooks((prev) => prev.filter((x) => x.id !== w.id));
                }}
                className="p-1.5 rounded-[6px] hover:bg-dnd/15 text-muted hover:text-dnd cursor-pointer"
                aria-label="Delete webhook"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

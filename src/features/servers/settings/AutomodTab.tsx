import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { useAppStore } from '../../../store/useAppStore';
import type { AutomodConfig } from '../../../types';

export function AutomodTab({ serverId }: { serverId: string }) {
  const pushToast = useAppStore((s) => s.pushToast);
  const [automod, setAutomod] = useState<AutomodConfig | null>(null);
  const [blockedWordsRaw, setBlockedWordsRaw] = useState('');
  const [allowedDomainsRaw, setAllowedDomainsRaw] = useState('');

  useEffect(() => {
    api.getAutomodConfig(serverId).then((cfg) => {
      setAutomod(cfg);
      setBlockedWordsRaw(cfg.blockedWords.join(', '));
      setAllowedDomainsRaw(cfg.allowedDomains.join(', '));
    }).catch(() => {});
  }, [serverId]);

  if (!automod) return <p className="text-xs text-muted">Loading AutoMod settings...</p>;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const next: AutomodConfig = {
        ...automod,
        blockedWords: blockedWordsRaw.split(',').map((s) => s.trim()).filter(Boolean),
        allowedDomains: allowedDomainsRaw.split(',').map((s) => s.trim()).filter(Boolean),
      };
      const saved = await api.updateAutomodConfig(next);
      setAutomod(saved);
      pushToast({ title: 'AutoMod saved', tone: 'success' });
    } catch {
      pushToast({ title: 'Could not save AutoMod settings', tone: 'error' });
    }
  };

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-4">
      <label className="flex items-center justify-between rounded-[12px] bg-raised border border-white/[0.07] p-4 cursor-pointer">
        <div>
          <p className="text-sm font-medium text-cream">Enable AutoMod</p>
          <p className="text-xs text-muted">Filter blocked words, link domains, and message spam</p>
        </div>
        <input
          type="checkbox"
          checked={automod.enabled}
          onChange={(e) => setAutomod({ ...automod, enabled: e.target.checked })}
          className="accent-amber"
        />
      </label>
      <div>
        <label className="text-xs font-medium text-secondary block mb-1.5">
          Blocked words (comma-separated)
        </label>
        <input
          type="text"
          value={blockedWordsRaw}
          onChange={(e) => setBlockedWordsRaw(e.target.value)}
          placeholder="spoiler, scam, leak"
          className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-sm text-cream"
        />
      </div>
      <div>
        <label className="text-xs font-medium text-secondary block mb-1.5">
          Allowed link domains (blank allows all)
        </label>
        <input
          type="text"
          value={allowedDomainsRaw}
          onChange={(e) => setAllowedDomainsRaw(e.target.value)}
          placeholder="youtube.com, imdb.com"
          className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-sm text-cream"
        />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="text-xs text-muted block mb-1">Max mentions</label>
          <input
            type="number"
            min={1}
            max={20}
            value={automod.maxMentions}
            onChange={(e) => setAutomod({ ...automod, maxMentions: Number(e.target.value) })}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
          />
        </div>
        <div>
          <label className="text-xs text-muted block mb-1">Spam window (s)</label>
          <input
            type="number"
            min={2}
            max={60}
            value={automod.spamWindowSec}
            onChange={(e) => setAutomod({ ...automod, spamWindowSec: Number(e.target.value) })}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
          />
        </div>
        <div>
          <label className="text-xs text-muted block mb-1">Action</label>
          <select
            value={automod.action}
            onChange={(e) =>
              setAutomod({ ...automod, action: e.target.value as AutomodConfig['action'] })
            }
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
          >
            <option value="warn">Warn</option>
            <option value="delete">Block &amp; delete</option>
            <option value="timeout">Auto-timeout</option>
          </select>
        </div>
      </div>
      <button
        type="submit"
        className="self-end px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
      >
        Save rules
      </button>
    </form>
  );
}

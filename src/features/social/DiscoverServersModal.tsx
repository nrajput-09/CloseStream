import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Compass, Search, Sparkles, Users } from 'lucide-react';
import { Modal } from '../../components/ui/Primitives';
import { queryKeys, usePublicServers, useServers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';

export function DiscoverServersModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const pushToast = useAppStore((s) => s.pushToast);
  const openModal = useAppStore((s) => s.openModal);

  const { data: publicServers = [], isLoading } = usePublicServers();
  const { data: myServers = [] } = useServers();

  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('All');
  const [joiningId, setJoiningId] = useState<string | null>(null);

  const allTags = useMemo(() => {
    const set = new Set<string>(['All']);
    publicServers.forEach((srv) => {
      if (srv.category) set.add(srv.category);
      srv.tags?.forEach((t) => set.add(t));
    });
    return Array.from(set);
  }, [publicServers]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return publicServers.filter((srv) => {
      const matchesTag =
        selectedTag === 'All' ||
        srv.category === selectedTag ||
        (srv.tags || []).includes(selectedTag);
      const matchesQuery =
        !q ||
        srv.name.toLowerCase().includes(q) ||
        (srv.description || '').toLowerCase().includes(q) ||
        (srv.tags || []).some((t) => t.toLowerCase().includes(q));
      return matchesTag && matchesQuery;
    });
  }, [publicServers, query, selectedTag]);

  const handleJoin = async (serverId: string) => {
    setJoiningId(serverId);
    try {
      const srv = await api.joinPublicServer(serverId);
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      await qc.invalidateQueries({ queryKey: queryKeys.publicServers });
      realtime.send('server.sync', { serverId: srv.id });
      pushToast({ title: `Joined ${srv.name}!`, tone: 'success' });
      onClose();
      const ch = srv.channels.find((c) => c.type === 'text') || srv.channels[0];
      if (ch) navigate(`/app/server/${srv.id}/channel/${ch.id}`);
      if (srv.welcomeConfig?.enabled && !(srv.acceptedRulesUserIds || []).includes(user?.id || '')) {
        openModal({ type: 'onboarding-gate', serverId: srv.id });
      }
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Could not join crew',
        tone: 'error',
      });
    } finally {
      setJoiningId(null);
    }
  };

  return (
    <Modal open={open} title="Discover Public Screening Crews" onClose={onClose} maxWidthClass="max-w-2xl">
      <div className="flex flex-col gap-4">
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search indie film clubs, midnight horror, music rooms..."
            className="w-full rounded-[12px] bg-raised border border-white/[0.08] pl-10 pr-4 py-2.5 text-sm text-cream focus:border-amber focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setSelectedTag(tag)}
              className={`px-3 py-1 rounded-full text-xs whitespace-nowrap cursor-pointer transition-colors ${
                selectedTag === tag
                  ? 'bg-raised text-cream font-semibold'
                  : 'bg-raised text-secondary hover:text-cream border border-white/[0.06]'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[55vh] overflow-y-auto pr-1">
          {isLoading && <p className="text-xs text-muted col-span-full py-6 text-center">Loading public lounges...</p>}
          {!isLoading && filtered.length === 0 && (
            <div className="col-span-full py-8 text-center text-muted text-sm flex flex-col items-center gap-2">
              <Compass className="w-7 h-7 text-amber/60" />
              <p>No public crews match that search.</p>
            </div>
          )}

          {filtered.map((srv) => {
            const isJoined = myServers.some((m) => m.id === srv.id);
            return (
              <div
                key={srv.id}
                className="rounded-[12px] bg-raised/70 border border-white/[0.07] p-4 flex flex-col justify-between gap-3 hover:border-amber/30 transition-colors"
              >
                <div>
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-11 h-11 rounded-[12px] bg-base border border-white/[0.08] flex items-center justify-center font-semibold text-cream shrink-0 overflow-hidden">
                      {srv.iconUrl ? (
                        <img src={srv.iconUrl} alt={srv.name} className="w-full h-full object-cover" />
                      ) : (
                        srv.initials
                      )}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-[14px] text-cream truncate">{srv.name}</h4>
                      <div className="flex items-center gap-2 text-xs text-muted">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3" /> {srv.members.length} members
                        </span>
                        {(srv.boostCount || 0) > 0 && (
                          <span className="inline-flex items-center gap-1 text-amber">
                            <Sparkles className="w-3 h-3" /> {srv.boostCount} boosts
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-secondary line-clamp-2">
                    {srv.description || 'A cozy private screening lounge.'}
                  </p>
                  {srv.tags && srv.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {srv.tags.map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded-full bg-base text-xs text-muted border border-white/[0.06]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-1">
                  {isJoined ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        const ch = srv.channels.find((c) => c.type === 'text') || srv.channels[0];
                        if (ch) navigate(`/app/server/${srv.id}/channel/${ch.id}`);
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-base border border-white/[0.08] text-xs text-cream hover:bg-high cursor-pointer"
                    >
                      Open Lounge
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={joiningId === srv.id}
                      onClick={() => handleJoin(srv.id)}
                      className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {joiningId === srv.id ? 'Joining...' : 'Join Crew'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

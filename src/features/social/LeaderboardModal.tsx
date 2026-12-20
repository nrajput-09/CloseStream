import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Crown, Sparkles, Trophy } from 'lucide-react';
import { Avatar, Modal } from '../../components/ui/Primitives';
import { queryKeys, useKnownUsers, useServers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { calculateLevelFromXp } from '../../lib/xp';
import { useAppStore } from '../../store/useAppStore';

export function LeaderboardModal({
  open,
  serverId,
  onClose,
}: {
  open: boolean;
  serverId: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const me = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const pushToast = useAppStore((s) => s.pushToast);
  const openModal = useAppStore((s) => s.openModal);

  const { data: servers = [] } = useServers();
  const { data: users = [] } = useKnownUsers();
  const [boosting, setBoosting] = useState(false);

  const server = servers.find((s) => s.id === serverId);

  const ranked = useMemo(() => {
    if (!server) return [];
    return server.members
      .map((m) => {
        const u = m.userId === me?.id ? me : users.find((x) => x.id === m.userId);
        if (!u) return null;
        const xp = u.xpByServer?.[server.id] || 0;
        const levelInfo = calculateLevelFromXp(xp);
        return {
          user: u,
          nickname: m.nickname,
          xp,
          ...levelInfo,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.xp - a.xp);
  }, [server, users, me]);

  if (!server) return null;

  const boostCount = server.boostCount || 0;
  const alreadyBoosted = Boolean(me && (server.boosters || []).includes(me.id));
  const tierUnlocked = boostCount >= 2;

  const handleBoost = async () => {
    setBoosting(true);
    try {
      await api.boostServer(server.id);
      const badgeRes = await api.unlockBadge('cinema-patron');
      if (me) {
        setUser({ ...me, badges: badgeRes.badges });
      }
      await qc.invalidateQueries({ queryKey: queryKeys.servers });
      realtime.send('server.sync', { serverId: server.id });
      pushToast({
        title: `Boosted ${server.name}!`,
        description: 'Unlocked Cinema Patron badge & theater perks.',
        tone: 'success',
      });
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Could not boost server',
        tone: 'error',
      });
    } finally {
      setBoosting(false);
    }
  };

  return (
    <Modal open={open} title={`${server.name} · Crew Leaderboard & Boosts`} onClose={onClose} maxWidthClass="max-w-xl">
      <div className="flex flex-col gap-4">
        {/* Boost banner */}
        <div className="rounded-[12px] bg-raised/80 border border-amber/25 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-cream">
              <Sparkles className="w-4 h-4 text-amber" />
              <span>Cinema Lounge Boosts · {boostCount}</span>
              {tierUnlocked && (
                <span className="px-2 py-0.5 rounded-full bg-amber/20 text-amber text-xs font-bold uppercase">
                  Sparkle Perks Active
                </span>
              )}
            </div>
            <p className="text-xs text-secondary mt-1">
              {tierUnlocked
                ? 'Crew reached 2+ boosts: animated lounge ring & custom soundboard perks unlocked!'
                : `Reach 2 boosts to unlock the animated crew sparkle ring (${2 - boostCount} left).`}
            </p>
            <div className="h-2 rounded-full bg-base overflow-hidden mt-2.5 max-w-xs">
              <div
                className="h-full bg-amber transition-all"
                style={{ width: `${Math.min(100, (boostCount / 2) * 100)}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            disabled={alreadyBoosted || boosting}
            onClick={handleBoost}
            className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer shrink-0 ${
              alreadyBoosted
                ? 'bg-base text-muted border border-white/[0.08] cursor-default'
                : 'bg-amber text-base hover:brightness-110'
            }`}
          >
            {alreadyBoosted ? 'Boosted ✓' : boosting ? 'Boosting...' : 'Boost Crew'}
          </button>
        </div>

        {/* XP Leaderboard */}
        <div className="flex flex-col gap-2 max-h-[48vh] overflow-y-auto pr-1">
          {ranked.map((entry, idx) => (
            <button
              key={entry.user.id}
              type="button"
              onClick={() => openModal({ type: 'user-profile', userId: entry.user.id, serverId: server.id })}
              className="flex items-center gap-3 rounded-[12px] bg-raised/60 hover:bg-raised border border-white/[0.07] px-3.5 py-2.5 text-left transition-colors cursor-pointer"
            >
              <div className="w-7 text-center font-semibold text-[13px] shrink-0">
                {idx === 0 ? (
                  <Crown className="w-4 h-4 text-amber mx-auto" />
                ) : idx < 3 ? (
                  <Trophy className="w-4 h-4 text-coral mx-auto" />
                ) : (
                  <span className="text-muted">#{idx + 1}</span>
                )}
              </div>
              <Avatar src={entry.user.avatarUrl} alt={entry.user.displayName} sizeClass="w-9 h-9" presence={entry.user.presence} />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-medium text-cream truncate">
                    {entry.nickname || entry.user.displayName}
                  </p>
                  <span className="text-xs font-mono text-amber shrink-0">
                    Lvl {entry.level} · {entry.xp} XP
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-base overflow-hidden mt-1.5">
                  <div className="h-full bg-amber" style={{ width: `${entry.progressPct}%` }} />
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}

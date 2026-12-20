import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, MessageSquare, ShieldBan, Sparkles, UserCheck, UserPlus, Users } from 'lucide-react';
import { Avatar, Modal } from '../../components/ui/Primitives';
import { useFriends, useKnownUsers, useServers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { queryKeys } from '../../hooks/useQueries';
import { useQueryClient } from '@tanstack/react-query';
import { BADGE_CATALOG, calculateLevelFromXp } from '../../lib/xp';
import { useAppStore } from '../../store/useAppStore';

export function UserProfileModal({
  open,
  userId,
  serverId,
  onClose,
}: {
  open: boolean;
  userId: string;
  serverId?: string;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = useAppStore((s) => s.user);
  const pushToast = useAppStore((s) => s.pushToast);
  const { data: users = [] } = useKnownUsers();
  const { data: servers = [] } = useServers();
  const { data: friendsSnapshot } = useFriends();

  const target = useMemo(() => {
    if (me?.id === userId) return me;
    return users.find((u) => u.id === userId) || null;
  }, [me, userId, users]);

  const mutualServers = useMemo(
    () =>
      servers.filter(
        (srv) => srv.members.some((m) => m.userId === userId) && srv.members.some((m) => m.userId === me?.id)
      ),
    [servers, userId, me?.id]
  );

  const isMe = me?.id === userId;
  const isFriend = Boolean(friendsSnapshot?.friendIds.includes(userId));
  const isBlocked = Boolean(friendsSnapshot?.blockedIds.includes(userId));

  if (!target) {
    return (
      <Modal open={open} title="Member Profile" onClose={onClose}>
        <p className="text-sm text-muted py-4">Member profile not available.</p>
      </Modal>
    );
  }

  const serverXp = serverId ? target.xpByServer?.[serverId] || 0 : 0;
  const levelInfo = calculateLevelFromXp(serverXp);
  const badges = target.badges || [];

  const handleOpenDM = async () => {
    try {
      const dm = await api.getOrCreateDM(target.id);
      await qc.invalidateQueries({ queryKey: queryKeys.dms });
      onClose();
      navigate(`/app/dm/${dm.id}`);
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Cannot open DM with this user',
        tone: 'error',
      });
    }
  };

  const handleAddFriend = async () => {
    try {
      await api.sendFriendRequest(target.username);
      await qc.invalidateQueries({ queryKey: queryKeys.friends });
      pushToast({ title: `Friend request sent to ${target.displayName}`, tone: 'success' });
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Could not send request',
        tone: 'error',
      });
    }
  };

  const handleToggleBlock = async () => {
    try {
      const res = await api.toggleBlockUser(target.id, isBlocked);
      await qc.invalidateQueries({ queryKey: queryKeys.friends });
      pushToast({
        title: res.blocked ? `Blocked ${target.displayName}` : `Unblocked ${target.displayName}`,
        tone: 'info',
      });
    } catch {
      pushToast({ title: 'Could not update block status', tone: 'error' });
    }
  };

  return (
    <Modal open={open} title={`${target.displayName}'s Profile`} onClose={onClose} maxWidthClass="max-w-lg">
      <div className="flex flex-col gap-4">
        {/* Banner + Avatar header */}
        <div className="relative rounded-[12px] overflow-hidden border border-white/[0.08] bg-base">
          {target.bannerUrl ? (
            <img src={target.bannerUrl} alt="" className="w-full h-28 object-cover" />
          ) : (
            <div className="w-full h-28 bg-raised border-b border-white/[0.07]" />
          )}
          <div className="px-4 pb-4 -mt-9 flex items-end justify-between gap-3">
            <div className="p-1 rounded-full bg-panel border border-white/[0.08]">
              <Avatar src={target.avatarUrl} alt={target.displayName} sizeClass="w-16 h-16" roundedClass="rounded-[12px]" presence={target.presence} />
            </div>
            {!isMe && (
              <div className="flex items-center gap-2 pt-10">
                <button
                  type="button"
                  onClick={handleOpenDM}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  Message
                </button>
                {!isFriend && !isBlocked && (
                  <button
                    type="button"
                    onClick={handleAddFriend}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-raised border border-white/[0.08] text-xs text-cream hover:bg-high cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-amber" />
                    Add Friend
                  </button>
                )}
                {isFriend && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-online/15 text-online text-xs font-medium">
                    <UserCheck className="w-3 h-3" />
                    Friends
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Name, pronouns, custom status & rich presence */}
        <div className="flex flex-col gap-1 px-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-lg font-semibold text-cream">{target.displayName}</h3>
            <span className="text-xs text-muted">@{target.username}</span>
            {target.pronouns && (
              <span className="px-2 py-0.5 rounded-full bg-raised border border-white/[0.07] text-xs text-secondary">
                {target.pronouns}
              </span>
            )}
          </div>
          {target.customStatus && <p className="text-xs text-amber">{target.customStatus}</p>}
          {target.richPresence && (
            <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-raised/90 border border-coral/25 text-xs text-cream w-fit">
              <Sparkles className="w-3.5 h-3.5 text-coral" />
              <span>{target.richPresence}</span>
            </div>
          )}
        </div>

        {/* Bio */}
        {target.bio && (
          <div className="rounded-[12px] bg-raised/60 border border-white/[0.07] p-3">
            <p className="text-xs uppercase tracking-wider text-muted font-semibold mb-1">About</p>
            <p className="text-xs text-secondary leading-relaxed whitespace-pre-wrap">{target.bio}</p>
          </div>
        )}

        {/* Badges */}
        <div className="rounded-[12px] bg-raised/60 border border-white/[0.07] p-3">
          <p className="text-xs uppercase tracking-wider text-muted font-semibold mb-2">
            Cinema Badges ({badges.length})
          </p>
          {badges.length === 0 ? (
            <p className="text-xs text-muted">No badges earned yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {badges.map((id) => {
                const info = BADGE_CATALOG[id];
                if (!info) return null;
                return (
                  <div
                    key={id}
                    title={info.description}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-base border border-amber/25 text-xs text-cream"
                  >
                    <span>{info.icon}</span>
                    <span className="font-medium">{info.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Server XP Progress if serverId passed */}
        {serverId && (
          <div className="rounded-[12px] bg-raised/60 border border-white/[0.07] p-3">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-cream">Crew Level {levelInfo.level}</span>
              <span className="text-muted font-mono">{serverXp} XP</span>
            </div>
            <div className="h-2 rounded-full bg-base overflow-hidden">
              <div
                className="h-full bg-amber transition-all"
                style={{ width: `${levelInfo.progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Mutual crews + Joined date */}
        <div className="flex items-center justify-between gap-3 text-xs text-muted px-1">
          <div className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" />
            <span>Joined {new Date(target.createdAt).toLocaleDateString()}</span>
          </div>
          {!isMe && (
            <div className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" />
              <span>
                {mutualServers.length} mutual crew{mutualServers.length === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </div>

        {!isMe && (
          <div className="flex justify-end pt-1 border-t border-white/[0.07]">
            <button
              type="button"
              onClick={handleToggleBlock}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs text-muted hover:text-dnd hover:bg-dnd/10 cursor-pointer"
            >
              <ShieldBan className="w-3.5 h-3.5" />
              {isBlocked ? 'Unblock User' : 'Block User'}
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}

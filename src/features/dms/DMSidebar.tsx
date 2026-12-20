import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Film, LogOut, Plus, Search, Settings2, UserPlus, Users } from 'lucide-react';
import { Avatar, LiveBadge } from '../../components/ui/Primitives';
import { queryKeys, useDMConversations, useFriends, useKnownUsers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';
import UserPanel from '../channels/UserPanel';

export default function DMSidebar() {
  const qc = useQueryClient();
  const user = useAppStore((s) => s.user);
  const watchPartyByChannel = useAppStore((s) => s.watchPartyByChannel);
  const setVoiceViewActive = useAppStore((s) => s.setVoiceViewActive);
  const setWatchTheaterOpen = useAppStore((s) => s.setWatchTheaterOpen);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const openModal = useAppStore((s) => s.openModal);
  const pushToast = useAppStore((s) => s.pushToast);

  const { data: dms = [] } = useDMConversations();
  const { data: friendsSnapshot } = useFriends();
  const { data: users = [] } = useKnownUsers();
  const [search, setSearch] = useState('');
  const [manageGroupId, setManageGroupId] = useState<string | null>(null);
  const [addMemberId, setAddMemberId] = useState('');

  const navigate = useNavigate();
  const location = useLocation();
  const activeDmId = location.pathname.match(/\/app\/dm\/([^/]+)/)?.[1] ?? null;
  const isFriendsRoute = location.pathname === '/app';

  const pendingIncomingCount = (friendsSnapshot?.requests || []).filter(
    (r) => r.toUserId === user?.id
  ).length;

  const activeParties = Object.values(watchPartyByChannel);

  const filteredDms = dms.filter((dm) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    if (dm.isGroup) {
      return (dm.name || 'group chat').toLowerCase().includes(q);
    }
    const otherId = dm.participantIds.find((id) => id !== user?.id);
    const other = users.find((u) => u.id === otherId);
    return (
      other?.displayName.toLowerCase().includes(q) || other?.username.toLowerCase().includes(q)
    );
  });

  const handleLeaveGroup = async (conversationId: string) => {
    try {
      await api.updateGroupDM(conversationId, { leave: true });
      await qc.invalidateQueries({ queryKey: queryKeys.dms });
      realtime.send('dm.sync', { conversationId });
      setManageGroupId(null);
      if (activeDmId === conversationId) navigate('/app');
      pushToast({ title: 'Left group DM', tone: 'info' });
    } catch {
      pushToast({ title: 'Could not leave group', tone: 'error' });
    }
  };

  const handleAddGroupMember = async (conversationId: string) => {
    if (!addMemberId) return;
    try {
      await api.updateGroupDM(conversationId, { addUserId: addMemberId });
      await qc.invalidateQueries({ queryKey: queryKeys.dms });
      realtime.send('dm.sync', { conversationId });
      setAddMemberId('');
      pushToast({ title: 'Member added to group DM', tone: 'success' });
    } catch (err) {
      pushToast({
        title: err instanceof Error ? err.message : 'Could not add member',
        tone: 'error',
      });
    }
  };

  return (
    <aside
      aria-label="Home and Direct Messages"
      className="w-[252px] shrink-0 flex flex-col h-full overflow-hidden"
    >
      {/* Quick Search Trigger */}
      <div className="px-3 py-3 border-b border-white/[0.07]">
        <button
          type="button"
          onClick={() => openModal({ type: 'quick-switcher' })}
          className="w-full rounded-[6px] bg-raised hover:bg-high border border-white/[0.07] px-3 py-2 text-xs text-secondary flex items-center justify-between gap-2 transition-colors cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 text-muted" />
            Jump to friend or room...
          </span>
          <kbd className="font-mono text-xs px-1.5 py-0.5 rounded-[6px] bg-base text-muted">⌘K</kbd>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-3 flex flex-col gap-4">
        {/* Primary Home Nav */}
        <div className="flex flex-col gap-1">
          <button
            type="button"
            onClick={() => {
              setVoiceViewActive(false);
              setMobileDrawerOpen(false);
              navigate('/app');
            }}
            className={`w-full rounded-[6px] px-3 py-2 min-h-[38px] flex items-center justify-between text-sm font-medium transition-colors cursor-pointer ${
              isFriendsRoute
                ? 'bg-raised text-cream'
                : 'text-secondary hover:text-cream hover:bg-raised/60'
            }`}
          >
            <span className="inline-flex items-center gap-2.5">
              <Users className={`w-4 h-4 ${isFriendsRoute ? 'text-amber' : 'text-muted'}`} />
              Friends
            </span>
            {pendingIncomingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-coral text-base">
                {pendingIncomingCount}
              </span>
            )}
          </button>

          {activeParties.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const party = activeParties[0];
                setMobileDrawerOpen(false);
                setVoiceViewActive(true);
                setWatchTheaterOpen(true);
                navigate(`/app/server/${party.serverId}/channel/${party.channelId}`);
              }}
              className="w-full rounded-[6px] px-3 py-2 min-h-[38px] flex items-center justify-between text-sm font-medium text-cream bg-raised/60 hover:bg-raised transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <Film className="w-4 h-4 text-amber shrink-0" />
                <span className="truncate">{activeParties[0].title}</span>
              </span>
              <LiveBadge />
            </button>
          )}
        </div>

        {/* Direct Messages & Group DMs */}
        <div>
          <div className="px-1.5 mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Direct Messages
            </span>
            <button
              type="button"
              onClick={() => openModal({ type: 'create-group-dm' })}
              title="Create Group DM"
              aria-label="Create Group DM"
              className="w-6 h-6 rounded-full hover:bg-raised text-muted hover:text-amber flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter friends or groups..."
            aria-label="Filter direct messages"
            className="w-full mb-2 rounded-[6px] bg-raised/70 border border-white/[0.07] px-3 py-1.5 text-xs text-cream placeholder:text-muted focus:border-amber focus:outline-none"
          />

          <div className="flex flex-col gap-1">
            {filteredDms.map((dm) => {
              const active = activeDmId === dm.id;

              if (dm.isGroup) {
                const managing = manageGroupId === dm.id;
                const availableFriends = users.filter(
                  (u) => u.id !== user?.id && !dm.participantIds.includes(u.id)
                );
                return (
                  <div key={dm.id} className="flex flex-col gap-1">
                    <div
                      className={`group w-full rounded-[6px] px-2.5 py-1.5 min-h-[42px] flex items-center justify-between gap-2 transition-colors ${
                        active
                          ? 'bg-raised text-cream font-medium'
                          : 'text-secondary hover:text-cream hover:bg-raised/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceViewActive(false);
                          setMobileDrawerOpen(false);
                          navigate(`/app/dm/${dm.id}`);
                        }}
                        className="flex-1 flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded-full bg-base/80 border border-white/[0.08] flex items-center justify-center shrink-0">
                          <Users className={`w-4 h-4 ${active ? 'text-amber' : 'text-secondary'}`} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm truncate">{dm.name || 'Group Chat'}</p>
                          <p className="text-xs truncate text-muted">
                            {dm.participantIds.length} members
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setManageGroupId(managing ? null : dm.id)}
                        aria-label="Manage group members"
                        className="p-1 rounded-[6px] text-muted hover:text-cream cursor-pointer"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {managing && (
                      <div className="mx-1 rounded-[12px] bg-raised border border-white/[0.08] p-2.5 flex flex-col gap-2">
                        {availableFriends.length > 0 && dm.participantIds.length < 10 && (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={addMemberId}
                              onChange={(e) => setAddMemberId(e.target.value)}
                              className="flex-1 rounded-[6px] bg-base border border-white/[0.08] px-2 py-1 text-xs text-cream"
                            >
                              <option value="">Add friend...</option>
                              {availableFriends.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.displayName}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleAddGroupMember(dm.id)}
                              className="p-1.5 rounded-[6px] bg-amber text-base cursor-pointer"
                              aria-label="Confirm add friend"
                            >
                              <UserPlus className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => handleLeaveGroup(dm.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-[6px] bg-dnd/15 text-dnd text-xs font-semibold cursor-pointer"
                        >
                          <LogOut className="w-3 h-3" /> Leave Group
                        </button>
                      </div>
                    )}
                  </div>
                );
              }

              const otherId = dm.participantIds.find((id) => id !== user?.id);
              const other = users.find((u) => u.id === otherId);
              if (!other) return null;

              return (
                <button
                  key={dm.id}
                  type="button"
                  onClick={() => {
                    setVoiceViewActive(false);
                    setMobileDrawerOpen(false);
                    navigate(`/app/dm/${dm.id}`);
                  }}
                  className={`w-full rounded-[6px] px-2.5 py-1.5 min-h-[42px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-raised text-cream font-medium'
                      : 'text-secondary hover:text-cream hover:bg-raised/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={other.avatarUrl}
                      alt={other.displayName}
                      presence={other.presence}
                      sizeClass="w-8 h-8"
                      roundedClass="rounded-full"
                      ringBgClass={active ? 'ring-raised' : 'ring-panel'}
                    />
                    <div className="min-w-0 text-left">
                      <p className="text-sm truncate">{other.displayName}</p>
                      {(other.richPresence || other.customStatus) && (
                        <p className="text-xs truncate text-muted">
                          {other.richPresence || other.customStatus}
                        </p>
                      )}
                    </div>
                  </div>
                  {dm.unreadCount > 0 && !active && (
                    <span className="px-1.5 min-w-[18px] h-[18px] rounded-full bg-coral text-base text-xs font-bold flex items-center justify-center">
                      {dm.unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <UserPanel />
    </aside>
  );
}

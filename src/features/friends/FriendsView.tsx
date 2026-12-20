import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  Ban,
  Check,
  Film,
  Menu,
  MessageSquare,
  MoreHorizontal,
  PhoneCall,
  UserPlus,
  Users,
  UserX,
  X,
} from 'lucide-react';
import { Avatar, LiveBadge, SafeImage, presenceLabel } from '../../components/ui/Primitives';
import { queryKeys, useFriends, useKnownUsers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { ApiError } from '../../lib/mock/backend';
import { STITCH_ASSETS } from '../../lib/mock/seed';
import { useAppStore } from '../../store/useAppStore';

type FriendsTab = 'online' | 'all' | 'pending' | 'blocked' | 'add';

const addFriendSchema = z.object({
  username: z.string().trim().min(2, 'Enter a valid username (e.g. nora)'),
});

export default function FriendsView({
  onJoinFeaturedWatchParty,
}: {
  onJoinFeaturedWatchParty: () => void;
}) {
  const user = useAppStore((s) => s.user);
  const watchPartyByChannel = useAppStore((s) => s.watchPartyByChannel);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const pushToast = useAppStore((s) => s.pushToast);

  const { data: friendsData } = useFriends();
  const { data: users = [] } = useKnownUsers();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [tab, setTab] = useState<FriendsTab>('online');
  const [addError, setAddError] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    const onClick = () => setOpenMenuId(null);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('click', onClick);
    };
  }, [openMenuId]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof addFriendSchema>>({
    resolver: zodResolver(addFriendSchema),
  });

  const friendIds = friendsData?.friendIds || [];
  const requests = friendsData?.requests || [];
  const blockedIds = friendsData?.blockedIds || [];

  const friendUsers = friendIds
    .map((id) => users.find((u) => u.id === id))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  const onlineFriends = friendUsers.filter((u) => u.presence !== 'offline');
  const blockedUsers = blockedIds
    .map((id) => users.find((u) => u.id === id))
    .filter((u): u is NonNullable<typeof u> => Boolean(u));

  const activeParty = Object.values(watchPartyByChannel)[0];

  const openDM = async (recipientId: string) => {
    try {
      const dm = await api.getOrCreateDM(recipientId);
      await qc.invalidateQueries({ queryKey: queryKeys.dms });
      navigate(`/app/dm/${dm.id}`);
    } catch {
      pushToast({ title: 'Could not open conversation', tone: 'error' });
    }
  };

  const handleSendRequest = async (values: z.infer<typeof addFriendSchema>) => {
    setAddError(null);
    try {
      await api.sendFriendRequest(values.username);
      await qc.invalidateQueries({ queryKey: queryKeys.friends });
      pushToast({ title: `Friend request sent to @${values.username}`, tone: 'success' });
      reset();
    } catch (err) {
      setAddError(err instanceof ApiError ? err.message : 'Could not send request');
    }
  };

  const handleAccept = async (requestId: string) => {
    await api.acceptFriendRequest(requestId);
    await qc.invalidateQueries({ queryKey: queryKeys.friends });
    pushToast({ title: 'Friend request accepted', tone: 'success' });
  };

  const handleDeleteFriendOrReq = async (id: string, label: string) => {
    setOpenMenuId(null);
    await api.deleteFriendOrRequest(id);
    await qc.invalidateQueries({ queryKey: queryKeys.friends });
    pushToast({ title: label, tone: 'info' });
  };

  const handleBlock = async (id: string, unblock = false) => {
    setOpenMenuId(null);
    await api.toggleBlockUser(id, unblock);
    await qc.invalidateQueries({ queryKey: queryKeys.friends });
    pushToast({ title: unblock ? 'User unblocked' : 'User blocked', tone: 'info' });
  };

  const displayedFriends = tab === 'online' ? onlineFriends : friendUsers;

  return (
    <section
      aria-label="Friends"
      className="flex-1 min-w-0 bg-panel border border-white/[0.07] rounded-[12px] flex flex-col h-full overflow-hidden"
    >
      {/* Header */}
      <header className="px-4 sm:px-6 py-3.5 border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open navigation drawer"
            className="lg:hidden w-9 h-9 rounded-[6px] bg-raised text-cream flex items-center justify-center cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>
          <Users className="w-5 h-5 text-amber" />
          <h1 className="text-[15px] font-semibold text-cream">Friends</h1>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['online', `Online (${onlineFriends.length})`],
              ['all', `All (${friendUsers.length})`],
              ['pending', `Pending (${requests.length})`],
              ['blocked', `Blocked (${blockedUsers.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-[6px] text-xs font-medium transition-colors cursor-pointer ${
                tab === key ? 'bg-raised text-cream' : 'text-secondary hover:text-cream hover:bg-raised/50'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setTab('add')}
            className={`px-3 py-1.5 rounded-[6px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
              tab === 'add'
                ? 'bg-amber text-base'
                : 'bg-raised text-amber hover:bg-high'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" /> Add friend
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col gap-6">
        {/* Active Watch Party Featured Strip */}
        {activeParty && (
          <div className="rounded-[12px] bg-raised border border-white/[0.08] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <div className="w-28 h-16 rounded-[6px] overflow-hidden shrink-0 border border-white/[0.08] bg-base">
                <SafeImage
                  src={activeParty.posterUrl || STITCH_ASSETS.cinemaStill}
                  fallbackSrc={STITCH_ASSETS.cinemaStill}
                  alt={activeParty.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <LiveBadge label="NOW PLAYING" />
                  <span className="text-xs text-secondary truncate">
                    {activeParty.viewerIds.length} friends watching
                  </span>
                </div>
                <p className="text-base font-semibold text-cream truncate">
                  {activeParty.title}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onJoinFeaturedWatchParty}
              className="px-5 py-2.5 rounded-full bg-amber hover:bg-amber/90 text-base text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer transition-colors"
            >
              <Film className="w-4 h-4" /> Take a Seat
            </button>
          </div>
        )}

        {/* Tab Contents */}
        {(tab === 'online' || tab === 'all') && (
          <div className="flex flex-col">
            {displayedFriends.length === 0 ? (
              <div className="rounded-[12px] bg-raised/40 border border-white/[0.07] p-8 text-center">
                <p className="font-display text-lg font-bold text-cream">
                  {tab === 'online' ? 'No friends online right now' : 'Your friend list is empty'}
                </p>
                <p className="text-xs text-secondary mt-1">
                  Send a friend request by username to invite your inner circle.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.07] border-t border-white/[0.07]">
                {displayedFriends.map((fr) => {
                  const menuOpen = openMenuId === fr.id;
                  return (
                    <div
                      key={fr.id}
                      className="group px-2 py-3 hover:bg-raised/40 rounded-[6px] flex items-center justify-between gap-3 transition-colors relative"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          src={fr.avatarUrl}
                          alt={fr.displayName}
                          presence={fr.presence}
                          sizeClass="w-10 h-10"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-cream truncate">{fr.displayName}</p>
                          <p className="text-xs text-secondary truncate">
                            {fr.customStatus || presenceLabel(fr.presence)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0 relative">
                        <button
                          type="button"
                          onClick={() => void openDM(fr.id)}
                          title="Message"
                          aria-label={`Message ${fr.displayName}`}
                          className={`w-8 h-8 rounded-[6px] hover:bg-high text-secondary hover:text-cream flex items-center justify-center cursor-pointer transition-opacity ${
                            menuOpen
                              ? 'opacity-100'
                              : 'sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
                          }`}
                        >
                          <MessageSquare className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={onJoinFeaturedWatchParty}
                          title="Call"
                          aria-label={`Call ${fr.displayName}`}
                          className={`w-8 h-8 rounded-[6px] hover:bg-high text-secondary hover:text-amber flex items-center justify-center cursor-pointer transition-opacity ${
                            menuOpen
                              ? 'opacity-100'
                              : 'sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100'
                          }`}
                        >
                          <PhoneCall className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(menuOpen ? null : fr.id);
                          }}
                          title="More actions"
                          aria-label={`More actions for ${fr.displayName}`}
                          aria-expanded={menuOpen}
                          aria-haspopup="menu"
                          className="w-8 h-8 rounded-[6px] hover:bg-high text-muted hover:text-cream flex items-center justify-center cursor-pointer"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {menuOpen && (
                          <div
                            role="menu"
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-10 z-30 min-w-[164px] rounded-[12px] bg-raised border border-white/[0.09] p-1.5 shadow-xl shadow-black/60 flex flex-col gap-0.5"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => void handleDeleteFriendOrReq(fr.id, 'Friend removed')}
                              className="w-full px-3 py-2 rounded-[6px] hover:bg-dnd/15 text-xs font-medium text-cream hover:text-dnd flex items-center gap-2 cursor-pointer text-left"
                            >
                              <UserX className="w-3.5 h-3.5" /> Remove friend
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => void handleBlock(fr.id, false)}
                              className="w-full px-3 py-2 rounded-[6px] hover:bg-dnd/15 text-xs font-medium text-cream hover:text-dnd flex items-center gap-2 cursor-pointer text-left"
                            >
                              <Ban className="w-3.5 h-3.5" /> Block user
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'pending' && (
          <div className="flex flex-col">
            {requests.length === 0 ? (
              <div className="rounded-[12px] bg-raised/40 border border-white/[0.07] p-8 text-center">
                <p className="font-display text-lg font-bold text-cream">No pending requests</p>
                <p className="text-xs text-secondary mt-1">
                  All incoming and outgoing invites are settled.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.07] border-t border-white/[0.07]">
                {requests.map((req) => {
                  const incoming = req.toUserId === user?.id;
                  const otherId = incoming ? req.fromUserId : req.toUserId;
                  const other = users.find((u) => u.id === otherId);
                  return (
                    <div
                      key={req.id}
                      className="px-2 py-3 hover:bg-raised/40 rounded-[6px] flex items-center justify-between gap-3 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          src={other?.avatarUrl}
                          alt={other?.displayName || otherId}
                          sizeClass="w-10 h-10"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-cream truncate">
                            {other?.displayName || otherId}
                          </p>
                          <p className="text-xs text-muted">
                            {incoming ? 'Incoming friend request' : 'Outgoing friend request'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {incoming && (
                          <button
                            type="button"
                            onClick={() => void handleAccept(req.id)}
                            aria-label="Accept request"
                            className="w-8 h-8 rounded-[6px] bg-online/15 hover:bg-online/25 text-online flex items-center justify-center cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleDeleteFriendOrReq(
                              req.id,
                              incoming ? 'Request declined' : 'Request canceled'
                            )
                          }
                          aria-label={incoming ? 'Decline request' : 'Cancel request'}
                          className="w-8 h-8 rounded-[6px] bg-dnd/15 hover:bg-dnd/25 text-dnd flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'blocked' && (
          <div className="flex flex-col">
            {blockedUsers.length === 0 ? (
              <div className="rounded-[12px] bg-raised/40 border border-white/[0.07] p-8 text-center">
                <p className="font-display text-lg font-bold text-cream">No blocked users</p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.07] border-t border-white/[0.07]">
                {blockedUsers.map((bu) => (
                  <div
                    key={bu.id}
                    className="px-2 py-3 hover:bg-raised/40 rounded-[6px] flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar src={bu.avatarUrl} alt={bu.displayName} sizeClass="w-9 h-9" />
                      <span className="text-sm font-medium text-cream">{bu.displayName}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleBlock(bu.id, true)}
                      className="px-3.5 py-1.5 rounded-[6px] bg-raised hover:bg-high text-xs font-medium text-cream cursor-pointer"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'add' && (
          <form
            onSubmit={handleSubmit(handleSendRequest)}
            className="max-w-lg rounded-[12px] bg-raised/60 border border-white/[0.08] p-5 flex flex-col gap-4"
          >
            <div>
              <h2 className="text-base font-semibold text-cream">Add a friend</h2>
              <p className="text-xs text-secondary mt-1">
                Enter their username (for example <span className="font-mono text-amber">mia</span>{' '}
                or <span className="font-mono text-amber">nora</span>).
              </p>
            </div>
            {addError && (
              <div role="alert" className="rounded-[6px] bg-dnd/15 border border-dnd/40 p-3 text-xs text-cream">
                {addError}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                {...register('username')}
                placeholder="username"
                className="flex-1 rounded-[6px] bg-base border border-white/[0.08] px-3.5 py-2.5 text-sm text-cream focus:border-amber focus:outline-none"
              />
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-5 py-2.5 rounded-full bg-amber hover:bg-amber/90 text-base text-xs font-semibold cursor-pointer shrink-0 transition-colors"
              >
                {isSubmitting ? 'Sending...' : 'Send request'}
              </button>
            </div>
            {errors.username && <p className="text-xs text-dnd">{errors.username.message}</p>}
          </form>
        )}
      </div>
    </section>
  );
}

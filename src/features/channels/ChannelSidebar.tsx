import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Hash,
  Lock,
  Plus,
  Radio,
  ScrollText,
  Settings,
  Ticket,
  Trophy,
  Volume2,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys, useKnownUsers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { can, Permission } from '../../lib/permissions';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';
import type { Channel, Server, VoiceParticipant } from '../../types';
import { Avatar, LiveBadge } from '../../components/ui/Primitives';
import UserPanel from './UserPanel';

interface SortableChannelRowProps {
  channel: Channel;
  active: boolean;
  canManage: boolean;
  canEdit: boolean;
  voiceUsers: VoiceParticipant[];
  hasWatchParty: boolean;
  onSelect: () => void;
  onEdit: () => void;
  resolveUser: (id: string) => { displayName: string; avatarUrl: string } | undefined;
}

function SortableChannelRow({
  channel,
  active,
  canManage,
  canEdit,
  voiceUsers,
  hasWatchParty,
  onSelect,
  onEdit,
  resolveUser,
}: SortableChannelRowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: channel.id,
    disabled: !canManage,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style} className={isDragging ? 'opacity-60' : ''}>
      <div
        className={`group flex items-center gap-1.5 rounded-[6px] px-2.5 py-1.5 min-h-[36px] transition-colors ${
          active
            ? 'bg-raised text-cream font-medium'
            : 'text-secondary hover:text-cream hover:bg-raised/60'
        }`}
      >
        {canManage && (
          <button
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Reorder ${channel.name}`}
            className="opacity-0 group-hover:opacity-75 hover:opacity-100 cursor-grab active:cursor-grabbing text-muted"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={onSelect}
          className="flex-1 flex items-center gap-2 min-w-0 text-left cursor-pointer"
        >
          {channel.type === 'text' ? (
            <Hash className={`w-4 h-4 shrink-0 ${active ? 'text-amber' : 'text-muted'}`} />
          ) : channel.type === 'stage' ? (
            <Radio className={`w-4 h-4 shrink-0 ${active ? 'text-amber' : 'text-coral'}`} />
          ) : (
            <Volume2 className={`w-4 h-4 shrink-0 ${active ? 'text-amber' : 'text-muted'}`} />
          )}
          <span className="text-sm truncate">{channel.name}</span>
          {channel.locked && <Lock className="w-3 h-3 shrink-0 text-muted" />}
        </button>

        {(channel.type === 'voice' || channel.type === 'stage') && hasWatchParty && !active && (
          <LiveBadge />
        )}

        {channel.unreadCount > 0 && !active && (
          <span className="px-1.5 min-w-[18px] h-[18px] rounded-full bg-coral text-base text-xs font-bold flex items-center justify-center">
            {channel.mentionCount > 0 ? channel.mentionCount : channel.unreadCount}
          </span>
        )}

        {canEdit && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onEdit();
            }}
            aria-label={`Edit ${channel.name}`}
            className="opacity-0 group-hover:opacity-100 p-1 rounded-[6px] transition-opacity cursor-pointer text-muted hover:text-cream hover:bg-high"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Connected Voice Users under Voice & Stage Channels */}
      {(channel.type === 'voice' || channel.type === 'stage') && voiceUsers.length > 0 && (
        <div className="ml-6 mt-1 mb-1.5 flex flex-col gap-1 border-l border-white/[0.08] pl-2.5">
          {voiceUsers.map((vp) => {
            const u = resolveUser(vp.userId);
            return (
              <div key={vp.userId} className="flex items-center gap-2 py-0.5 text-xs text-secondary">
                <Avatar
                  src={u?.avatarUrl}
                  alt={u?.displayName || vp.userId}
                  sizeClass="w-5 h-5"
                  roundedClass="rounded-full"
                />
                <span className="truncate flex-1">{u?.displayName || vp.userId}</span>
                {vp.screenSharing && (
                  <span className="text-xs font-semibold px-1.5 py-0.5 rounded-[6px] bg-coral/15 text-coral">
                    LIVE
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ChannelSidebar({
  server,
  activeChannelId,
  onJoinVoice,
}: {
  server: Server;
  activeChannelId?: string;
  onJoinVoice: (channel: Channel) => void;
}) {
  const user = useAppStore((s) => s.user);
  const voiceParticipantsByChannel = useAppStore((s) => s.voiceParticipantsByChannel);
  const watchPartyByChannel = useAppStore((s) => s.watchPartyByChannel);
  const activeVoiceChannelId = useAppStore((s) => s.activeVoiceChannelId);
  const voiceViewActive = useAppStore((s) => s.voiceViewActive);
  const setVoiceViewActive = useAppStore((s) => s.setVoiceViewActive);
  const openModal = useAppStore((s) => s.openModal);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const pushToast = useAppStore((s) => s.pushToast);

  const { data: users = [] } = useKnownUsers();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const [collapsedLocal, setCollapsedLocal] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    server.collapsedCategories.forEach((c) => {
      map[c] = true;
    });
    return map;
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const canManageChannels = can(user, server, null, Permission.MANAGE_CHANNELS);
  const canManageServer = can(user, server, null, Permission.MANAGE_SERVER);

  const visibleChannels = server.channels.filter((ch) =>
    can(user, server, ch, Permission.VIEW_CHANNEL)
  );

  // Group into categories preserving order
  const categories: Array<{ id: string; name: string; channels: Channel[] }> = [];
  for (const ch of visibleChannels) {
    let cat = categories.find((c) => c.id === ch.categoryId);
    if (!cat) {
      cat = { id: ch.categoryId, name: ch.categoryName, channels: [] };
      categories.push(cat);
    }
    cat.channels.push(ch);
  }

  const toggleCategory = async (categoryId: string) => {
    const nextMap = { ...collapsedLocal, [categoryId]: !collapsedLocal[categoryId] };
    setCollapsedLocal(nextMap);
    const collapsedCategories = Object.keys(nextMap).filter((k) => nextMap[k]);
    try {
      await api.updateServer(server.id, { collapsedCategories });
      qc.invalidateQueries({ queryKey: queryKeys.servers });
    } catch {
      // Ignore if member lacks manage permissions; local collapse still works
    }
  };

  const handleDragEnd = async (event: DragEndEvent, categoryChannels: Channel[]) => {
    const { active, over } = event;
    if (!over || active.id === over.id || !canManageChannels) return;

    const oldIdx = categoryChannels.findIndex((c) => c.id === active.id);
    const newIdx = categoryChannels.findIndex((c) => c.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;

    const reorderedCat = arrayMove(categoryChannels, oldIdx, newIdx);
    const otherChannels = server.channels.filter(
      (c) => !categoryChannels.some((cc) => cc.id === c.id)
    );
    const allIds = [...reorderedCat, ...otherChannels].map((c) => c.id);

    try {
      await api.reorderChannels(server.id, allIds);
      qc.invalidateQueries({ queryKey: queryKeys.servers });
      realtime.send('server.sync', { serverId: server.id });
    } catch {
      pushToast({ title: 'Could not reorder channels', tone: 'error' });
    }
  };

  const resolveUser = (id: string) => users.find((u) => u.id === id);

  return (
    <aside
      aria-label={`${server.name} Channels`}
      className="w-[252px] shrink-0 flex flex-col h-full overflow-hidden"
    >
      {/* Crew Header */}
      <div className="px-4 py-3.5 border-b border-white/[0.07] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => openModal({ type: 'server-settings', serverId: server.id, tab: 'overview' })}
          className="font-display text-lg font-bold text-cream truncate hover:text-amber transition-colors text-left cursor-pointer"
        >
          {server.name}
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => openModal({ type: 'invite', serverId: server.id })}
            title="Create Ticket Invite"
            aria-label="Invite friends to crew"
            className="w-8 h-8 rounded-full hover:bg-raised text-amber flex items-center justify-center transition-colors cursor-pointer"
          >
            <Ticket className="w-4 h-4" />
          </button>
          {canManageServer && (
            <button
              type="button"
              onClick={() =>
                openModal({ type: 'server-settings', serverId: server.id, tab: 'overview' })
              }
              title="Crew Settings"
              aria-label="Crew Settings"
              className="w-8 h-8 rounded-full hover:bg-raised text-secondary hover:text-cream flex items-center justify-center transition-colors cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Quick Server Tools: Events, Leaderboard, Onboarding */}
      <div className="px-3 py-2 border-b border-white/[0.07] flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => openModal({ type: 'server-events', serverId: server.id })}
          className="flex-1 rounded-full bg-raised hover:bg-high border border-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-secondary hover:text-cream flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Calendar className="w-3.5 h-3.5 text-coral" />
          <span>Events</span>
        </button>
        <button
          type="button"
          onClick={() => openModal({ type: 'leaderboard', serverId: server.id })}
          className="flex-1 rounded-full bg-raised hover:bg-high border border-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-secondary hover:text-cream flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Trophy className="w-3.5 h-3.5 text-amber" />
          <span>Ranks</span>
        </button>
      </div>

      {server.welcomeConfig?.enabled &&
        user &&
        !(server.acceptedRulesUserIds || []).includes(user.id) && (
          <div className="mx-2.5 mt-2.5">
            <button
              type="button"
              onClick={() => openModal({ type: 'onboarding-gate', serverId: server.id })}
              className="w-full rounded-[12px] bg-amber/15 hover:bg-amber/20 border border-amber/35 px-3 py-2 text-left flex items-center gap-2 cursor-pointer"
            >
              <ScrollText className="w-4 h-4 text-amber shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-cream truncate">Crew Welcome &amp; Rules</p>
                <p className="text-xs text-amber">Accept rules &amp; pick roles</p>
              </div>
            </button>
          </div>
        )}

      {/* Scrollable Categories & Channels */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 flex flex-col gap-4">
        {categories.map((cat) => {
          const collapsed = Boolean(collapsedLocal[cat.id]);
          const isVoiceCat = cat.channels.some((c) => c.type === 'voice');
          return (
            <section key={cat.id}>
              <div className="flex items-center justify-between px-1.5 mb-1.5">
                <button
                  type="button"
                  onClick={() => toggleCategory(cat.id)}
                  className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted hover:text-cream cursor-pointer"
                >
                  {collapsed ? (
                    <ChevronRight className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>{cat.name}</span>
                </button>
                {canManageChannels && (
                  <button
                    type="button"
                    onClick={() =>
                      openModal({
                        type: 'create-channel',
                        serverId: server.id,
                        defaultType: isVoiceCat ? 'voice' : 'text',
                      })
                    }
                    aria-label={`Add channel in ${cat.name}`}
                    className="w-6 h-6 rounded-full hover:bg-raised text-muted hover:text-cream flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {!collapsed && (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={(ev) => handleDragEnd(ev, cat.channels)}
                >
                  <SortableContext
                    items={cat.channels.map((c) => c.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="flex flex-col gap-0.5">
                      {cat.channels.map((ch) => {
                        const isVoiceLike = ch.type === 'voice' || ch.type === 'stage';
                        const isActiveVoice =
                          isVoiceLike && activeVoiceChannelId === ch.id && voiceViewActive;
                        const isActiveText =
                          ch.type === 'text' && activeChannelId === ch.id && !voiceViewActive;
                        return (
                          <SortableChannelRow
                            key={ch.id}
                            channel={ch}
                            active={isActiveVoice || isActiveText}
                            canManage={canManageChannels}
                            canEdit={canManageChannels}
                            voiceUsers={voiceParticipantsByChannel[ch.id] || []}
                            hasWatchParty={Boolean(watchPartyByChannel[ch.id])}
                            resolveUser={resolveUser}
                            onSelect={() => {
                              setMobileDrawerOpen(false);
                              if (isVoiceLike) {
                                if (!can(user, server, ch, Permission.CONNECT_VOICE)) {
                                  pushToast({
                                    title: 'Voice permission required',
                                    description: 'Your role cannot connect to this room.',
                                    tone: 'warning',
                                  });
                                  return;
                                }
                                onJoinVoice(ch);
                              } else {
                                setVoiceViewActive(false);
                                navigate(`/app/server/${server.id}/channel/${ch.id}`);
                              }
                            }}
                            onEdit={() =>
                              openModal({
                                type: 'edit-channel',
                                serverId: server.id,
                                channelId: ch.id,
                              })
                            }
                          />
                        );
                      })}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </section>
          );
        })}
      </div>

      <UserPanel />
    </aside>
  );
}

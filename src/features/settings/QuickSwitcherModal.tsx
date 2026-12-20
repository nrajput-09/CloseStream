import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  Calendar,
  Compass,
  Film,
  Hash,
  Palette,
  Plus,
  Radio,
  Search,
  Settings,
  Terminal,
  Users,
  Volume2,
} from 'lucide-react';
import { Avatar, Modal } from '../../components/ui/Primitives';
import { useDMConversations, useKnownUsers, useServers } from '../../hooks/useQueries';
import { can, Permission } from '../../lib/permissions';
import { useAppStore } from '../../store/useAppStore';

const RECENT_KEY = 'closestream_recent_switcher_v1';

interface QuickItem {
  id: string;
  kind: 'channel' | 'voice' | 'stage' | 'dm' | 'friends' | 'command';
  label: string;
  subtitle: string;
  avatarUrl?: string;
  onSelect: () => void;
}

function fuzzyScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  const t = text.toLowerCase();
  if (!q) return 1;
  const idx = t.indexOf(q);
  if (idx !== -1) return 100 - idx;
  let qi = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi++;
  }
  return qi === q.length ? 40 : 0;
}

function loadRecentIds(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export default function QuickSwitcherModal({
  open,
  onClose,
  onSelectVoice,
}: {
  open: boolean;
  onClose: () => void;
  onSelectVoice: (serverId: string, channelId: string) => void;
}) {
  const user = useAppStore((s) => s.user);
  const preferences = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const setVoiceViewActive = useAppStore((s) => s.setVoiceViewActive);
  const openModal = useAppStore((s) => s.openModal);
  const pushToast = useAppStore((s) => s.pushToast);

  const { data: servers = [] } = useServers();
  const { data: dms = [] } = useDMConversations();
  const { data: users = [] } = useKnownUsers();
  const navigate = useNavigate();
  const location = useLocation();

  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(loadRecentIds);

  const activeServerId =
    location.pathname.match(/\/app\/server\/([^/]+)/)?.[1] || servers[0]?.id;

  const items = useMemo<QuickItem[]>(() => {
    const list: QuickItem[] = [
      {
        id: 'friends-home',
        kind: 'friends',
        label: 'Friends & Home',
        subtitle: 'Online friends, requests, and active screenings',
        onSelect: () => {
          setVoiceViewActive(false);
          navigate('/app');
        },
      },
      // Quick Commands
      {
        id: 'cmd-settings',
        kind: 'command',
        label: 'Open Lounge Settings',
        subtitle: 'Command · Profile, 2FA, themes, audio & shortcuts',
        onSelect: () => openModal({ type: 'user-settings', tab: 'profile' }),
      },
      {
        id: 'cmd-theme',
        kind: 'command',
        label: `Cycle Theme Preset (Current: ${preferences.theme})`,
        subtitle: 'Command · Switch between Cinema Dark, Aurora & Light',
        onSelect: () => {
          const order = ['cinema', 'aurora', 'light'] as const;
          const next = order[(order.indexOf(preferences.theme) + 1) % order.length];
          updatePreferences({ theme: next });
          pushToast({ title: `Switched theme to ${next}`, tone: 'info' });
        },
      },
      {
        id: 'cmd-discover',
        kind: 'command',
        label: 'Discover Public Screening Crews',
        subtitle: 'Command · Browse and join film & hangout communities',
        onSelect: () => openModal({ type: 'discover-servers' }),
      },
      {
        id: 'cmd-saved',
        kind: 'command',
        label: 'Saved Messages & Reminders',
        subtitle: 'Command · View bookmarked posts and upcoming reminders',
        onSelect: () => openModal({ type: 'saved-messages' }),
      },
    ];

    if (activeServerId) {
      list.push(
        {
          id: 'cmd-create-channel',
          kind: 'command',
          label: 'Create New Channel or Stage',
          subtitle: 'Command · Add a text, voice, or stage room',
          onSelect: () => openModal({ type: 'create-channel', serverId: activeServerId }),
        },
        {
          id: 'cmd-events',
          kind: 'command',
          label: 'Movie Night Events Calendar',
          subtitle: 'Command · Schedule screenings & RSVP',
          onSelect: () => openModal({ type: 'server-events', serverId: activeServerId }),
        },
        {
          id: 'cmd-watch',
          kind: 'command',
          label: 'Start Watch Party',
          subtitle: 'Command · Jump into the voice lounge theater',
          onSelect: () => {
            const srv = servers.find((s) => s.id === activeServerId);
            const vc = srv?.channels.find((c) => c.type === 'voice' || c.type === 'stage');
            if (srv && vc) onSelectVoice(srv.id, vc.id);
          },
        }
      );
    }

    for (const dm of dms) {
      if (dm.isGroup) {
        list.push({
          id: `dm-${dm.id}`,
          kind: 'dm',
          label: dm.name || 'Group Chat',
          subtitle: `Group DM · ${dm.participantIds.length} members`,
          onSelect: () => {
            setVoiceViewActive(false);
            navigate(`/app/dm/${dm.id}`);
          },
        });
        continue;
      }
      const otherId = dm.participantIds.find((id) => id !== user?.id);
      const other = users.find((u) => u.id === otherId);
      if (!other) continue;
      list.push({
        id: `dm-${dm.id}`,
        kind: 'dm',
        label: other.displayName,
        subtitle: `Direct Message · @${other.username}`,
        avatarUrl: other.avatarUrl,
        onSelect: () => {
          setVoiceViewActive(false);
          navigate(`/app/dm/${dm.id}`);
        },
      });
    }

    for (const srv of servers) {
      for (const ch of srv.channels) {
        if (!can(user, srv, ch, Permission.VIEW_CHANNEL)) continue;
        list.push({
          id: `ch-${ch.id}`,
          kind: ch.type === 'voice' ? 'voice' : ch.type === 'stage' ? 'stage' : 'channel',
          label: ch.type === 'text' ? `#${ch.name}` : ch.name,
          subtitle: `${srv.name} · ${ch.categoryName}`,
          onSelect: () => {
            if (ch.type === 'voice' || ch.type === 'stage') {
              onSelectVoice(srv.id, ch.id);
            } else {
              setVoiceViewActive(false);
              navigate(`/app/server/${srv.id}/channel/${ch.id}`);
            }
          },
        });
      }
    }

    if (!query.trim()) {
      return [...list].sort((a, b) => {
        const ra = recentIds.indexOf(a.id);
        const rb = recentIds.indexOf(b.id);
        if (ra !== -1 && rb !== -1) return ra - rb;
        if (ra !== -1) return -1;
        if (rb !== -1) return 1;
        return 0;
      });
    }

    return list
      .map((item) => ({
        item,
        score: Math.max(fuzzyScore(query, item.label), fuzzyScore(query, item.subtitle) - 5),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.item);
  }, [
    dms,
    users,
    servers,
    user,
    query,
    recentIds,
    activeServerId,
    preferences.theme,
    navigate,
    setVoiceViewActive,
    onSelectVoice,
    openModal,
    updatePreferences,
    pushToast,
  ]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, open]);

  const runSelection = (item: QuickItem | undefined) => {
    if (!item) return;
    const nextRecents = [item.id, ...recentIds.filter((id) => id !== item.id)].slice(0, 6);
    setRecentIds(nextRecents);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(nextRecents));
    } catch {
      // ignore
    }
    onClose();
    item.onSelect();
  };

  const renderIcon = (item: QuickItem) => {
    if (item.kind === 'dm') {
      return <Avatar src={item.avatarUrl} alt={item.label} sizeClass="w-7 h-7" />;
    }
    if (item.kind === 'voice') return <Volume2 className="w-4 h-4 shrink-0" />;
    if (item.kind === 'stage') return <Radio className="w-4 h-4 shrink-0" />;
    if (item.kind === 'friends') return <Users className="w-4 h-4 shrink-0" />;
    if (item.id === 'cmd-settings') return <Settings className="w-4 h-4 shrink-0" />;
    if (item.id === 'cmd-theme') return <Palette className="w-4 h-4 shrink-0" />;
    if (item.id === 'cmd-discover') return <Compass className="w-4 h-4 shrink-0" />;
    if (item.id === 'cmd-saved') return <Bookmark className="w-4 h-4 shrink-0" />;
    if (item.id === 'cmd-create-channel') return <Plus className="w-4 h-4 shrink-0" />;
    if (item.id === 'cmd-events') return <Calendar className="w-4 h-4 shrink-0" />;
    if (item.id === 'cmd-watch') return <Film className="w-4 h-4 shrink-0" />;
    if (item.kind === 'command') return <Terminal className="w-4 h-4 shrink-0" />;
    return <Hash className="w-4 h-4 shrink-0" />;
  };

  return (
    <Modal open={open} title="Quick Switcher & Commands" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2.5 rounded-[12px] bg-raised border border-amber/40 px-3.5 py-2.5">
          <Search className="w-4 h-4 text-amber shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                runSelection(items[selectedIdx]);
              }
            }}
            placeholder="Jump to #channel, friend, or command (theme, settings, watch...)"
            className="flex-1 bg-transparent text-sm text-cream placeholder:text-muted focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-1 max-h-72 overflow-y-auto">
          {items.length === 0 ? (
            <p className="text-xs text-muted text-center py-6">No matching rooms, friends, or commands.</p>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => runSelection(item)}
                className={`w-full rounded-[6px] px-3 py-2 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                  idx === selectedIdx
                    ? 'bg-raised text-cream font-semibold'
                    : 'hover:bg-raised text-cream'
                }`}
              >
                {renderIcon(item)}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-semibold truncate">{item.label}</p>
                    {!query.trim() && recentIds.includes(item.id) && (
                      <span
                        className={`text-xs uppercase px-1.5 py-0.2 rounded-full ${
                          idx === selectedIdx ? 'bg-base/25 text-base' : 'bg-raised text-amber'
                        }`}
                      >
                        Recent
                      </span>
                    )}
                  </div>
                  <p
                    className={`text-xs truncate ${
                      idx === selectedIdx ? 'text-base/80' : 'text-muted'
                    }`}
                  >
                    {item.subtitle}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}

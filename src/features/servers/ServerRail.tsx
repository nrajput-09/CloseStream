import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Clapperboard, Compass, Plus, Settings, Ticket, Users } from 'lucide-react';
import { useServers } from '../../hooks/useQueries';
import { can, Permission } from '../../lib/permissions';
import { useAppStore } from '../../store/useAppStore';
import { SafeImage } from '../../components/ui/Primitives';

export default function ServerRail() {
  const { data: servers = [] } = useServers();
  const user = useAppStore((s) => s.user);
  const openModal = useAppStore((s) => s.openModal);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const navigate = useNavigate();
  const location = useLocation();

  const [contextMenu, setContextMenu] = useState<{
    serverId: string;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [contextMenu]);

  const isHome = !location.pathname.includes('/app/server/');
  const activeServerId = location.pathname.match(/\/app\/server\/([^/]+)/)?.[1] ?? null;

  const goHome = () => {
    setMobileDrawerOpen(false);
    navigate('/app');
  };

  const goServer = (serverId: string) => {
    const srv = servers.find((s) => s.id === serverId);
    const firstChannel =
      srv?.channels.find((c) => c.type === 'text' && can(user, srv, c, Permission.VIEW_CHANNEL)) ||
      srv?.channels[0];
    setMobileDrawerOpen(false);
    if (firstChannel) {
      navigate(`/app/server/${serverId}/channel/${firstChannel.id}`);
    } else {
      navigate(`/app/server/${serverId}/channel/none`);
    }
  };

  const contextServer = contextMenu ? servers.find((s) => s.id === contextMenu.serverId) : null;

  return (
    <aside
      aria-label="Servers and Home Navigation"
      className="w-[68px] shrink-0 bg-base/45 border-r border-white/[0.07] py-3 flex flex-col items-center gap-2.5 overflow-y-auto"
    >
      {/* Home / Friends button */}
      <div className="relative w-full flex items-center justify-center">
        {isHome && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-7 rounded-r-full bg-amber"
          />
        )}
        <button
          type="button"
          onClick={goHome}
          title="Friends & Direct Messages"
          aria-label="Friends & Direct Messages"
          className={`w-11 h-11 rounded-[12px] flex items-center justify-center cursor-pointer transition-colors ${
            isHome
              ? 'bg-raised text-amber border border-amber/40'
              : 'bg-raised/70 hover:bg-raised text-secondary hover:text-cream border border-white/[0.07]'
          }`}
        >
          <Clapperboard className="w-5 h-5" />
        </button>
      </div>

      <div className="w-8 h-px bg-white/[0.08] my-0.5" />

      {/* Server List */}
      <div className="flex flex-col items-center gap-2.5 w-full">
        {servers.map((srv) => {
          const active = activeServerId === srv.id;
          const totalUnread = srv.channels.reduce((acc, c) => acc + c.unreadCount, 0);
          const totalMentions = srv.channels.reduce((acc, c) => acc + c.mentionCount, 0);

          return (
            <div key={srv.id} className="relative w-full flex items-center justify-center group">
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-7 rounded-r-full bg-amber"
                />
              ) : totalUnread > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-2.5 rounded-r-full bg-cream/70"
                />
              ) : null}

              <button
                type="button"
                onClick={() => goServer(srv.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setContextMenu({ serverId: srv.id, x: e.clientX, y: e.clientY });
                }}
                title={srv.name}
                aria-label={srv.name}
                className={`relative w-11 h-11 rounded-[12px] flex items-center justify-center cursor-pointer overflow-hidden transition-colors ${
                  active
                    ? 'bg-raised text-cream border border-amber/60'
                    : 'bg-raised/70 hover:bg-raised text-secondary hover:text-cream border border-white/[0.07]'
                }`}
              >
                {srv.iconUrl ? (
                  <SafeImage
                    src={srv.iconUrl}
                    alt={srv.name}
                    fallbackLabel={srv.initials}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="font-semibold text-[13px] tracking-tight">
                    {srv.initials}
                  </span>
                )}
              </button>

              {totalMentions > 0 && (
                <span className="absolute -bottom-0.5 right-2 px-1.5 min-w-[18px] h-[18px] rounded-full bg-coral text-base text-xs font-bold flex items-center justify-center ring-2 ring-panel">
                  {totalMentions}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Add / Join Server Button */}
      <button
        type="button"
        onClick={() => openModal({ type: 'create-server' })}
        title="Create or join a server"
        aria-label="Create or join a server"
        className="w-11 h-11 rounded-[12px] bg-raised/70 hover:bg-raised border border-dashed border-white/[0.16] text-secondary hover:text-amber flex items-center justify-center transition-colors cursor-pointer mt-1"
      >
        <Plus className="w-5 h-5" />
      </button>

      {/* Discover Servers */}
      <button
        type="button"
        onClick={() => openModal({ type: 'discover-servers' })}
        title="Discover servers"
        aria-label="Discover servers"
        className="w-11 h-11 rounded-[12px] bg-raised/70 hover:bg-raised border border-white/[0.07] text-secondary hover:text-cream flex items-center justify-center transition-colors cursor-pointer"
      >
        <Compass className="w-5 h-5" />
      </button>

      {/* Server Right-Click Context Menu */}
      {contextMenu && contextServer && (
        <div
          role="menu"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed z-[80] min-w-[180px] rounded-[12px] bg-raised border border-white/[0.09] p-1.5 shadow-2xl shadow-black/70"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              openModal({ type: 'invite', serverId: contextServer.id });
              setContextMenu(null);
            }}
            className="w-full px-3 py-2 rounded-[6px] hover:bg-high text-xs font-medium text-cream flex items-center gap-2 cursor-pointer"
          >
            <Ticket className="w-3.5 h-3.5 text-amber" /> Invite Friends
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              openModal({ type: 'server-settings', serverId: contextServer.id, tab: 'members' });
              setContextMenu(null);
            }}
            className="w-full px-3 py-2 rounded-[6px] hover:bg-high text-xs font-medium text-cream flex items-center gap-2 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-secondary" /> Members & Roles
          </button>
          {can(user, contextServer, null, Permission.MANAGE_SERVER) && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                openModal({ type: 'server-settings', serverId: contextServer.id, tab: 'overview' });
                setContextMenu(null);
              }}
              className="w-full px-3 py-2 rounded-[6px] hover:bg-high text-xs font-medium text-cream flex items-center gap-2 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-secondary" /> Crew Settings
            </button>
          )}
        </div>
      )}
    </aside>
  );
}

import {
  Bookmark,
  Film,
  FolderOpen,
  Hash,
  Lock,
  Menu,
  MessageSquare,
  NotebookPen,
  Pin,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { Avatar } from '../../components/ui/Primitives';
import type { Channel, Message, Server, ServerEvent, User } from '../../types';
import { formatCountdown } from '../events/EventsCalendarModal';

export default function ChatHeader({
  server,
  channel,
  dmRecipient,
  headerTitle,
  headerSubtitle,
  activeThreadCount,
  pinnedMessages,
  nextEvent,
  sideDrawer,
  pinsOpen,
  searchOpen,
  searchQuery,
  matchCount,
  memberListOpen,
  canModeratePins,
  users,
  onOpenMobileDrawer,
  onJoinDefaultVoice,
  onOpenAiCatchUp,
  onToggleThreads,
  onToggleBoard,
  onOpenSaved,
  onOpenVault,
  onTogglePins,
  onToggleSearch,
  onChangeSearch,
  onToggleMemberList,
  onOpenEvents,
  onUnpin,
}: {
  server?: Server;
  channel?: Channel;
  dmRecipient?: User;
  headerTitle: string;
  headerSubtitle?: string;
  activeThreadCount: number;
  pinnedMessages: Message[];
  nextEvent?: ServerEvent;
  sideDrawer: 'none' | 'threads' | 'board';
  pinsOpen: boolean;
  searchOpen: boolean;
  searchQuery: string;
  matchCount: number;
  memberListOpen: boolean;
  canModeratePins: boolean;
  users: User[];
  onOpenMobileDrawer: () => void;
  onJoinDefaultVoice?: () => void;
  onOpenAiCatchUp: () => void;
  onToggleThreads: () => void;
  onToggleBoard: () => void;
  onOpenSaved: () => void;
  onOpenVault: () => void;
  onTogglePins: () => void;
  onToggleSearch: () => void;
  onChangeSearch: (q: string) => void;
  onToggleMemberList: () => void;
  onOpenEvents: () => void;
  onUnpin: (msg: Message) => void;
}) {
  return (
    <>
      <header className="px-4 sm:px-6 py-3 border-b border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileDrawer}
            aria-label="Open navigation drawer"
            className="lg:hidden w-8 h-8 rounded-[6px] bg-raised text-cream flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>

          {channel ? (
            <Hash className="w-4 h-4 text-muted shrink-0" />
          ) : (
            dmRecipient && (
              <Avatar
                src={dmRecipient.avatarUrl}
                alt={dmRecipient.displayName}
                presence={dmRecipient.presence}
                sizeClass="w-8 h-8"
              />
            )
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-[15px] font-semibold text-cream truncate">{headerTitle}</h1>
              {channel?.locked && (
                <span className="text-xs text-coral inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Locked
                </span>
              )}
              {channel?.slowModeSec && channel.slowModeSec > 0 ? (
                <span className="text-xs text-muted font-mono">· {channel.slowModeSec}s slow</span>
              ) : null}
              {headerSubtitle && (
                <span className="hidden sm:inline text-xs text-muted">·</span>
              )}
              {headerSubtitle && (
                <p className="hidden sm:block text-[13px] text-secondary truncate">{headerSubtitle}</p>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onJoinDefaultVoice && (
            <button
              type="button"
              onClick={onJoinDefaultVoice}
              title="Open watch party"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] bg-amber/15 hover:bg-amber/25 text-amber text-xs font-medium transition-colors cursor-pointer mr-1"
            >
              <Film className="w-3.5 h-3.5" />
              Watch
            </button>
          )}

          <button
            type="button"
            onClick={onOpenAiCatchUp}
            title="Catch me up"
            aria-label="Catch me up summary"
            className="w-8 h-8 rounded-[6px] hover:bg-raised text-secondary hover:text-amber flex items-center justify-center cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleThreads}
            title="Threads"
            aria-label="Toggle threads drawer"
            className={`h-8 px-2 rounded-[6px] flex items-center gap-1 cursor-pointer text-xs ${
              sideDrawer === 'threads'
                ? 'bg-amber/15 text-amber'
                : 'hover:bg-raised text-secondary hover:text-cream'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            {activeThreadCount > 0 && <span className="font-mono">{activeThreadCount}</span>}
          </button>

          <button
            type="button"
            onClick={onToggleBoard}
            title="Notes and tasks"
            aria-label="Toggle channel notes and todos"
            className={`w-8 h-8 rounded-[6px] flex items-center justify-center cursor-pointer ${
              sideDrawer === 'board'
                ? 'bg-amber/15 text-amber'
                : 'hover:bg-raised text-secondary hover:text-cream'
            }`}
          >
            <NotebookPen className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenSaved}
            title="Saved messages"
            aria-label="Saved messages"
            className="w-8 h-8 rounded-[6px] hover:bg-raised text-secondary hover:text-amber flex items-center justify-center cursor-pointer"
          >
            <Bookmark className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onOpenVault}
            title="Shared files"
            aria-label="Open Shared Files Vault"
            className="w-8 h-8 rounded-[6px] hover:bg-raised text-secondary hover:text-amber flex items-center justify-center cursor-pointer"
          >
            <FolderOpen className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onTogglePins}
            title="Pinned messages"
            aria-label="Toggle pinned messages"
            className={`h-8 px-2 rounded-[6px] flex items-center gap-1 cursor-pointer text-xs ${
              pinsOpen ? 'bg-amber/15 text-amber' : 'hover:bg-raised text-secondary hover:text-cream'
            }`}
          >
            <Pin className="w-4 h-4" />
            {pinnedMessages.length > 0 && <span className="font-mono">{pinnedMessages.length}</span>}
          </button>

          <button
            type="button"
            onClick={onToggleSearch}
            title="Search"
            aria-label="Search messages"
            className={`w-8 h-8 rounded-[6px] flex items-center justify-center cursor-pointer ${
              searchOpen ? 'bg-amber/15 text-amber' : 'hover:bg-raised text-secondary hover:text-cream'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          {server && (
            <button
              type="button"
              onClick={onToggleMemberList}
              title="Members"
              aria-label="Toggle member list"
              className={`hidden md:flex w-8 h-8 rounded-[6px] items-center justify-center cursor-pointer ${
                memberListOpen
                  ? 'bg-raised text-cream'
                  : 'hover:bg-raised text-secondary hover:text-cream'
              }`}
            >
              <Users className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {server && nextEvent && (
        <div className="px-4 sm:px-6 py-2 bg-raised/50 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium text-cream truncate">Next: {nextEvent.title}</span>
            <span className="text-muted">·</span>
            <span className="text-amber font-mono shrink-0">
              {formatCountdown(nextEvent.startAt)}
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenEvents}
            className="text-amber font-medium hover:underline cursor-pointer shrink-0"
          >
            View calendar
          </button>
        </div>
      )}

      {searchOpen && (
        <div className="px-4 sm:px-6 py-2 bg-base/40 border-b border-white/[0.07] flex items-center gap-2">
          <Search className="w-4 h-4 text-muted" />
          <input
            type="search"
            autoFocus
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Search messages or filenames..."
            className="flex-1 bg-transparent text-[13px] text-cream placeholder:text-muted focus:outline-none"
          />
          <span className="text-xs text-muted tabular-nums">
            {matchCount} match{matchCount === 1 ? '' : 'es'}
          </span>
          <button
            type="button"
            onClick={onToggleSearch}
            aria-label="Close search"
            className="text-muted hover:text-cream p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pinsOpen && (
        <div className="px-4 sm:px-6 py-3 bg-raised/75 border-b border-white/[0.08] max-h-56 overflow-y-auto flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-cream">
              Pinned ({pinnedMessages.length})
            </span>
            <button
              type="button"
              onClick={onTogglePins}
              className="text-xs text-muted hover:text-cream cursor-pointer"
            >
              Close
            </button>
          </div>
          {pinnedMessages.length === 0 ? (
            <p className="text-xs text-muted">No pinned messages yet.</p>
          ) : (
            pinnedMessages.map((pm) => {
              const author = users.find((u) => u.id === pm.authorId);
              return (
                <div
                  key={pm.id}
                  className="rounded-[6px] bg-panel border border-white/[0.07] p-2.5 text-xs flex items-start justify-between gap-2"
                >
                  <div>
                    <span className="font-semibold text-cream">
                      {author?.displayName || pm.authorId}
                    </span>
                    <p className="text-secondary mt-0.5">{pm.content}</p>
                  </div>
                  {canModeratePins && (
                    <button
                      type="button"
                      onClick={() => onUnpin(pm)}
                      className="text-xs text-amber hover:underline shrink-0 cursor-pointer"
                    >
                      Unpin
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </>
  );
}

import { ArrowLeft, Calendar, Eye, EyeOff, Film, FolderOpen, ListVideo, MessageSquare } from 'lucide-react';
import { LiveBadge } from '../../components/ui/Primitives';

export default function WatchPartyHeader({
  title,
  viewerCount,
  queueCount,
  showFriendBubbles,
  sideTab,
  onBack,
  onOpenSchedule,
  onToggleFaces,
  onOpenVault,
  onToggleLauncher,
  onToggleQueue,
  onToggleChat,
}: {
  title: string;
  viewerCount: number;
  queueCount: number;
  showFriendBubbles: boolean;
  sideTab: 'chat' | 'queue' | null;
  onBack: () => void;
  onOpenSchedule: () => void;
  onToggleFaces: () => void;
  onOpenVault: () => void;
  onToggleLauncher: () => void;
  onToggleQueue: () => void;
  onToggleChat: () => void;
}) {
  return (
    <header className="px-4 sm:px-5 py-3 border-b border-white/[0.07] bg-panel flex flex-wrap items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onBack}
          className="px-3 py-1.5 rounded-[6px] bg-raised hover:bg-high text-xs font-medium text-cream inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to call
        </button>
        <div className="flex items-center gap-2 min-w-0">
          <LiveBadge label={`${viewerCount} watching`} />
          <h1 className="font-display text-base sm:text-lg font-bold text-cream truncate">
            {title}
          </h1>
        </div>
      </div>

      <div className="flex items-center flex-wrap gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onOpenSchedule}
          className="px-3 py-1.5 rounded-[6px] bg-raised hover:bg-high text-xs font-medium text-cream inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Calendar className="w-3.5 h-3.5 text-secondary" /> Schedule
        </button>
        <button
          type="button"
          onClick={onToggleFaces}
          className={`px-3 py-1.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            showFriendBubbles ? 'bg-amber/15 text-amber' : 'bg-raised text-secondary hover:text-cream'
          }`}
        >
          {showFriendBubbles ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          Faces
        </button>
        <button
          type="button"
          onClick={onOpenVault}
          className="px-3 py-1.5 rounded-[6px] bg-raised hover:bg-high text-xs font-medium text-cream inline-flex items-center gap-1.5 cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5 text-secondary" /> Files
        </button>
        <button
          type="button"
          onClick={onToggleLauncher}
          className="px-3 py-1.5 rounded-[6px] bg-raised hover:bg-high text-xs font-medium text-amber inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Film className="w-3.5 h-3.5" /> Switch video
        </button>
        <button
          type="button"
          onClick={onToggleQueue}
          className={`px-3 py-1.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            sideTab === 'queue' ? 'bg-amber/15 text-amber' : 'bg-raised text-secondary hover:text-cream'
          }`}
        >
          <ListVideo className="w-3.5 h-3.5" /> Queue ({queueCount})
        </button>
        <button
          type="button"
          onClick={onToggleChat}
          className={`px-3 py-1.5 rounded-[6px] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
            sideTab === 'chat' ? 'bg-amber/15 text-amber' : 'bg-raised text-secondary hover:text-cream'
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" /> Chat
        </button>
      </div>
    </header>
  );
}

import { Clock, Send } from 'lucide-react';
import { Avatar } from '../../components/ui/Primitives';
import type { Message, User } from '../../types';
import { formatClock } from './watchPartyUtils';

export default function WatchPartySideChat({
  channelName,
  messages,
  users,
  chatDraft,
  pinTimestamp,
  localDisplaySec,
  onChangeDraft,
  onTogglePinTimestamp,
  onSeek,
  onSubmit,
}: {
  channelName: string;
  messages: Message[];
  users: User[];
  chatDraft: string;
  pinTimestamp: boolean;
  localDisplaySec: number;
  onChangeDraft: (val: string) => void;
  onTogglePinTimestamp: () => void;
  onSeek: (sec: number) => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <aside
      aria-label="Watch party live chat"
      className="w-full lg:w-[320px] h-64 lg:h-auto shrink-0 bg-panel border-t lg:border-t-0 lg:border-l border-white/[0.07] flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-white/[0.07] flex items-center justify-between">
        <span className="text-[13px] font-semibold text-cream">Chat · #{channelName}</span>
      </div>

      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
        {messages.map((m) => {
          const author = users.find((u) => u.id === m.authorId);
          return (
            <div key={m.id} className="flex items-start gap-2.5 text-[13px]">
              <Avatar
                src={author?.avatarUrl}
                alt={author?.displayName || m.authorId}
                sizeClass="w-7 h-7"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-semibold text-amber">
                    {author?.displayName || m.authorId}
                  </span>
                  {typeof m.watchTimestampSec === 'number' && (
                    <button
                      type="button"
                      onClick={() => onSeek(m.watchTimestampSec!)}
                      className="px-1.5 py-0.5 rounded-[6px] bg-coral/15 text-coral font-mono text-xs hover:underline cursor-pointer"
                    >
                      {formatClock(m.watchTimestampSec)}
                    </button>
                  )}
                </div>
                <span className="text-cream break-words">{m.content}</span>
              </div>
            </div>
          );
        })}
      </div>

      <form onSubmit={onSubmit} className="p-3 border-t border-white/[0.07] flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={chatDraft}
            onChange={(e) => onChangeDraft(e.target.value)}
            placeholder="Say something..."
            className="flex-1 rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream placeholder:text-muted focus:border-amber focus:outline-none"
          />
          <button
            type="button"
            onClick={onTogglePinTimestamp}
            title="Pin to current timestamp"
            aria-label="Pin comment to timestamp"
            className={`w-8 h-8 rounded-[6px] flex items-center justify-center shrink-0 cursor-pointer ${
              pinTimestamp ? 'bg-coral text-base' : 'bg-raised text-secondary hover:text-amber'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
          </button>
          <button
            type="submit"
            aria-label="Send message"
            className="w-8 h-8 rounded-[6px] bg-amber text-base flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
        {pinTimestamp && (
          <p className="text-xs text-coral px-1 font-mono">
            Pinned at {formatClock(localDisplaySec)}
          </p>
        )}
      </form>
    </aside>
  );
}

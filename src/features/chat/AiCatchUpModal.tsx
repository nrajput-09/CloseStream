import { useEffect, useState } from 'react';
import { Film, Sparkles } from 'lucide-react';
import { Modal } from '../../components/ui/Primitives';
import {
  aiHelperProvider,
  type CatchMeUpSummary,
  type MovieRecommendation,
} from '../../lib/providers/aiHelperProvider';
import type { Message, User } from '../../types';

export default function AiCatchUpModal({
  open,
  channelName,
  messages,
  users,
  onClose,
  onSuggestMoviePoll,
}: {
  open: boolean;
  channelName: string;
  messages: Message[];
  users: User[];
  onClose: () => void;
  onSuggestMoviePoll?: (titles: string[]) => void;
}) {
  const [summary, setSummary] = useState<CatchMeUpSummary | null>(null);
  const [recs, setRecs] = useState<MovieRecommendation[]>([]);

  useEffect(() => {
    if (!open) return;
    void aiHelperProvider.catchMeUp(messages, users).then(setSummary);
    const corpus = messages.slice(-20).map((m) => m.content).join(' ');
    setRecs(aiHelperProvider.recommendMovies([channelName], corpus));
  }, [open, messages, users, channelName]);

  return (
    <Modal open={open} title={`Catch Me Up · #${channelName}`} onClose={onClose} maxWidthClass="max-w-xl">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-magenta/20 border border-magenta/40 text-magenta text-xs font-semibold">
            <Sparkles className="w-3 h-3" /> AI Preview · Opt-in Local Helper
          </span>
          <span className="text-xs text-muted">
            Based on last {summary?.messageCount || 0} messages
          </span>
        </div>

        <div className="rounded-[12px] bg-raised/75 border border-white/[0.08] p-4 flex flex-col gap-2">
          <p className="text-xs font-semibold text-amber uppercase tracking-wider">
            Room Recap
          </p>
          <ul className="flex flex-col gap-1.5 text-xs text-cream">
            {(summary?.bullets || []).map((b, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-amber">•</span>
                <span>{b}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-[12px] bg-raised/75 border border-white/[0.08] p-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-amber uppercase tracking-wider flex items-center gap-1.5">
              <Film className="w-3.5 h-3.5" /> Movie Night Picks for Your Crew
            </p>
            {onSuggestMoviePoll && recs.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  onSuggestMoviePoll(recs.map((r) => r.title));
                  onClose();
                }}
                className="px-3 py-1 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
              >
                Turn into Poll
              </button>
            )}
          </div>
          {recs.map((r) => (
            <div key={r.title} className="rounded-[6px] bg-base/60 border border-white/[0.06] p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-cream">{r.title}</span>
                <span className="text-xs font-mono text-amber">{r.vibe}</span>
              </div>
              <p className="text-xs text-secondary mt-0.5">{r.reason}</p>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

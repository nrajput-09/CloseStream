import { Forward, Plus, X } from 'lucide-react';
import { Modal } from '../../components/ui/Primitives';
import type { DMConversation, Message, Server, User } from '../../types';

export function CreatePollModal({
  open,
  pollQuestion,
  pollOptions,
  pollMultiChoice,
  pollAnonymous,
  pollMinutes,
  onChangeQuestion,
  onChangeOptions,
  onChangeMultiChoice,
  onChangeAnonymous,
  onChangeMinutes,
  onClose,
  onSubmit,
}: {
  open: boolean;
  pollQuestion: string;
  pollOptions: string[];
  pollMultiChoice: boolean;
  pollAnonymous: boolean;
  pollMinutes: number;
  onChangeQuestion: (val: string) => void;
  onChangeOptions: React.Dispatch<React.SetStateAction<string[]>>;
  onChangeMultiChoice: (val: boolean) => void;
  onChangeAnonymous: (val: boolean) => void;
  onChangeMinutes: (val: number) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <Modal open={open} title="Create poll" onClose={onClose}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <div>
          <label className="block text-xs font-medium text-secondary mb-1">Question</label>
          <input
            type="text"
            value={pollQuestion}
            onChange={(e) => onChangeQuestion(e.target.value)}
            placeholder="What should we watch next?"
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-[14px] text-cream focus:border-amber focus:outline-none"
          />
        </div>

        <div className="flex flex-col gap-2 max-h-52 overflow-y-auto">
          <label className="block text-xs font-medium text-secondary">Options (2 to 10)</label>
          {pollOptions.map((opt, idx) => (
            <div key={idx} className="flex gap-2">
              <input
                type="text"
                value={opt}
                onChange={(e) =>
                  onChangeOptions((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                }
                placeholder={`Option ${idx + 1}`}
                className="flex-1 rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream focus:border-amber focus:outline-none"
              />
              {pollOptions.length > 2 && (
                <button
                  type="button"
                  onClick={() => onChangeOptions((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-2 rounded-[6px] bg-raised text-muted hover:text-dnd cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
          {pollOptions.length < 10 && (
            <button
              type="button"
              onClick={() => onChangeOptions((prev) => [...prev, ''])}
              className="self-start text-xs font-medium text-amber inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add option
            </button>
          )}
        </div>

        <div className="grid sm:grid-cols-2 gap-2">
          <label className="flex items-center justify-between rounded-[6px] bg-raised px-3 py-2 text-xs text-cream cursor-pointer">
            <span>Multiple choices</span>
            <input
              type="checkbox"
              checked={pollMultiChoice}
              onChange={(e) => onChangeMultiChoice(e.target.checked)}
              className="accent-amber"
            />
          </label>
          <label className="flex items-center justify-between rounded-[6px] bg-raised px-3 py-2 text-xs text-cream cursor-pointer">
            <span>Anonymous votes</span>
            <input
              type="checkbox"
              checked={pollAnonymous}
              onChange={(e) => onChangeAnonymous(e.target.checked)}
              className="accent-amber"
            />
          </label>
        </div>

        <div>
          <label className="block text-xs font-medium text-secondary mb-1">Auto-close</label>
          <select
            value={pollMinutes}
            onChange={(e) => onChangeMinutes(Number(e.target.value))}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream"
          >
            <option value={0}>No time limit</option>
            <option value={15}>15 minutes</option>
            <option value={60}>1 hour</option>
            <option value={1440}>24 hours</option>
          </select>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[6px] bg-raised text-xs text-secondary hover:text-cream cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            Post poll
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ScheduleMessageModal({
  open,
  draft,
  scheduleAt,
  onChangeScheduleAt,
  onClose,
  onSubmit,
}: {
  open: boolean;
  draft: string;
  scheduleAt: string;
  onChangeScheduleAt: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <Modal open={open} title="Schedule message" onClose={onClose}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <p className="text-[13px] text-secondary rounded-[6px] bg-raised p-3">{draft}</p>
        <div>
          <label className="block text-xs font-medium text-secondary mb-1">Send at</label>
          <input
            type="datetime-local"
            value={scheduleAt}
            onChange={(e) => onChangeScheduleAt(e.target.value)}
            className="w-full rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[6px] bg-raised text-xs text-secondary hover:text-cream cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            Schedule
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ForwardMessageModal({
  forwardMsg,
  channelId,
  servers,
  dms,
  users,
  currentUserId,
  onClose,
  onForwardTo,
}: {
  forwardMsg: Message | null;
  channelId: string;
  servers: Server[];
  dms: DMConversation[];
  users: User[];
  currentUserId?: string;
  onClose: () => void;
  onForwardTo: (targetChannelId: string, targetLabel: string) => void;
}) {
  return (
    <Modal open={Boolean(forwardMsg)} title="Forward message" onClose={onClose}>
      <div className="flex flex-col gap-3">
        <p className="text-[13px] text-secondary rounded-[6px] bg-raised p-3 truncate">
          {forwardMsg?.content}
        </p>
        <p className="text-xs font-medium text-secondary">Send to</p>
        <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto">
          {servers.flatMap((srv) =>
            srv.channels
              .filter((c) => c.type === 'text' && c.id !== channelId)
              .map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onForwardTo(ch.id, `${srv.name} · #${ch.name}`)}
                  className="rounded-[6px] bg-raised hover:bg-high px-3 py-2 text-left text-xs text-cream flex items-center justify-between cursor-pointer"
                >
                  <span>
                    <strong>{srv.name}</strong> · #{ch.name}
                  </span>
                  <Forward className="w-3.5 h-3.5 text-amber" />
                </button>
              ))
          )}
          {dms
            .filter((d) => d.id !== channelId)
            .map((dm) => {
              const otherId = dm.participantIds.find((id) => id !== currentUserId);
              const other = users.find((u) => u.id === otherId);
              const label = dm.isGroup ? dm.name || 'Group chat' : other?.displayName || 'DM';
              return (
                <button
                  key={dm.id}
                  type="button"
                  onClick={() => onForwardTo(dm.id, label)}
                  className="rounded-[6px] bg-raised hover:bg-high px-3 py-2 text-left text-xs text-cream flex items-center justify-between cursor-pointer"
                >
                  <span>DM · {label}</span>
                  <Forward className="w-3.5 h-3.5 text-amber" />
                </button>
              );
            })}
        </div>
      </div>
    </Modal>
  );
}

export function ReportMessageModal({
  reportMsg,
  reportReason,
  onChangeReason,
  onClose,
  onSubmit,
}: {
  reportMsg: Message | null;
  reportReason: string;
  onChangeReason: (val: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <Modal open={Boolean(reportMsg)} title="Report message" onClose={onClose}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <p className="text-[13px] text-secondary">
          Send this message to your server moderators to review.
        </p>
        <textarea
          rows={3}
          required
          value={reportReason}
          onChange={(e) => onChangeReason(e.target.value)}
          placeholder="What's wrong with this message?"
          className="rounded-[6px] bg-raised border border-white/[0.08] p-3 text-xs text-cream focus:border-amber focus:outline-none"
        />
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-[6px] bg-raised text-xs text-secondary hover:text-cream cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-full bg-dnd text-cream text-xs font-semibold cursor-pointer"
          >
            Send report
          </button>
        </div>
      </form>
    </Modal>
  );
}

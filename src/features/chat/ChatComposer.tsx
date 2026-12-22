import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Clock,
  FileText,
  Film,
  Mic,
  Music,
  Paperclip,
  Send,
  Slash,
  Smile,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { Avatar, FilmReelSpinner } from '../../components/ui/Primitives';
import { classifyFileKind, formatBytes, getBlobFromVault } from '../../lib/mediaVault';
import type { GifItem } from '../../lib/providers/gifProvider';
import type { SlashCommandDef } from '../../lib/slashCommands';
import type { Attachment, Channel, CustomEmoji, Message, User } from '../../types';
import type { UploadQueueItem } from './chatHelpers';

const LazyGifStickerPicker = lazy(() => import('./GifStickerPicker'));

function PendingImage({ attachment }: { attachment: Attachment }) {
  const [url, setUrl] = useState(attachment.url);
  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | undefined;
    setUrl(attachment.url);
    if (attachment.vaultFileId) {
      void getBlobFromVault(attachment.vaultFileId).then((blob) => {
        if (!blob || cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      });
    }
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.url, attachment.vaultFileId]);
  return url ? (
    <img src={url} alt={attachment.name} className="w-8 h-8 rounded-[6px] object-cover" />
  ) : <FileText className="w-4 h-4 text-secondary shrink-0" />;
}

export default function ChatComposer({
  channel,
  dmRecipient,
  canSend,
  isLocked,
  draft,
  scheduledCount,
  activeTypers,
  smartRepliesOn,
  smartSuggestions,
  slashSuggestions,
  mentionCandidates,
  replyTo,
  users,
  uploadQueue,
  pendingAttachments,
  gifPickerOpen,
  customEmojis,
  recordingVoice,
  recordingSec,
  recWaveform,
  recDragStartXRef,
  composerRef,
  onCancelNextScheduled,
  onDraftChange,
  onPickSmartReply,
  onPickSlashCommand,
  onInsertMention,
  onCancelReply,
  onRetryUpload,
  onCancelUpload,
  onRemoveAttachment,
  onEnqueueFiles,
  onOpenPoll,
  onOpenSlash,
  onToggleSmartReplies,
  onToggleGifPicker,
  onSelectGif,
  onSelectSticker,
  onSelectEmojiToken,
  onOpenSchedule,
  onStartVoice,
  onStopVoice,
  onSend,
}: {
  channel?: Channel;
  dmRecipient?: User;
  canSend: boolean;
  isLocked: boolean;
  draft: string;
  scheduledCount: number;
  activeTypers: string[];
  smartRepliesOn: boolean;
  smartSuggestions: string[];
  slashSuggestions: SlashCommandDef[];
  mentionCandidates: User[];
  replyTo: Message | null;
  users: User[];
  uploadQueue: UploadQueueItem[];
  pendingAttachments: Attachment[];
  gifPickerOpen: boolean;
  customEmojis: CustomEmoji[];
  recordingVoice: boolean;
  recordingSec: number;
  recWaveform: number[];
  recDragStartXRef: React.MutableRefObject<number | null>;
  composerRef: React.RefObject<HTMLTextAreaElement | null>;
  onCancelNextScheduled: () => void;
  onDraftChange: (val: string) => void;
  onPickSmartReply: (text: string) => void;
  onPickSlashCommand: (name: string) => void;
  onInsertMention: (username: string) => void;
  onCancelReply: () => void;
  onRetryUpload: (item: UploadQueueItem) => void;
  onCancelUpload: (id: string) => void;
  onRemoveAttachment: (id: string) => void;
  onEnqueueFiles: (files: File[]) => void;
  onOpenPoll: () => void;
  onOpenSlash: () => void;
  onToggleSmartReplies: () => void;
  onToggleGifPicker: () => void;
  onSelectGif: (gif: GifItem) => void;
  onSelectSticker: (label: string, emoji: string) => void;
  onSelectEmojiToken: (tok: string) => void;
  onOpenSchedule: () => void;
  onStartVoice: (e: React.PointerEvent<HTMLButtonElement>) => void;
  onStopVoice: (cancel: boolean) => void;
  onSend: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="px-4 sm:px-6 pb-4 pt-2 shrink-0 relative">
      {scheduledCount > 0 && (
        <div className="mb-1.5 flex items-center justify-between text-xs text-amber px-1">
          <span>{scheduledCount} scheduled message(s) queued</span>
          <button type="button" onClick={onCancelNextScheduled} className="underline cursor-pointer">
            Cancel next
          </button>
        </div>
      )}

      {activeTypers.length > 0 && (
        <p className="text-xs text-secondary mb-1.5 px-1">
          {activeTypers.join(', ')} {activeTypers.length === 1 ? 'is' : 'are'} typing...
        </p>
      )}

      {smartRepliesOn && smartSuggestions.length > 0 && (
        <div className="mb-2 flex items-center gap-1.5 flex-wrap px-1">
          <span className="text-xs font-medium text-secondary mr-1">Suggested:</span>
          {smartSuggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onPickSmartReply(s)}
              className="px-2.5 py-1 rounded-[6px] bg-raised hover:bg-high border border-white/[0.08] text-xs text-cream cursor-pointer"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {slashSuggestions.length > 0 && (
        <div className="mb-2 rounded-[12px] bg-raised border border-white/[0.1] p-1.5 shadow-xl max-w-md">
          <p className="text-xs font-medium text-secondary px-2.5 py-1">Commands</p>
          {slashSuggestions.map((cmd) => (
            <button
              key={cmd.name}
              type="button"
              onClick={() => onPickSlashCommand(cmd.name)}
              className="w-full px-2.5 py-1.5 rounded-[6px] hover:bg-high flex items-center justify-between gap-2 text-xs text-left cursor-pointer"
            >
              <div>
                <span className="font-mono font-semibold text-amber">/{cmd.name}</span>
                <span className="text-secondary ml-2">{cmd.description}</span>
              </div>
              <span className="text-xs text-muted">{cmd.category}</span>
            </button>
          ))}
        </div>
      )}

      {mentionCandidates.length > 0 && (
        <div className="mb-2 rounded-[12px] bg-raised border border-white/[0.1] p-1.5 shadow-xl max-w-xs">
          {mentionCandidates.map((cand) => (
            <button
              key={cand.id}
              type="button"
              onClick={() => onInsertMention(cand.username)}
              className="w-full px-2.5 py-1.5 rounded-[6px] hover:bg-high flex items-center gap-2 text-xs text-cream cursor-pointer"
            >
              <Avatar src={cand.avatarUrl} alt={cand.displayName} sizeClass="w-6 h-6" />
              <span className="font-semibold">{cand.displayName}</span>
              <span className="text-muted">@{cand.username}</span>
            </button>
          ))}
        </div>
      )}

      {replyTo && (
        <div className="mb-2 rounded-[6px] bg-raised border border-white/[0.07] px-3 py-2 flex items-center justify-between gap-2 text-xs">
          <span className="text-secondary truncate">
            Replying to{' '}
            <strong className="text-cream">
              {users.find((u) => u.id === replyTo.authorId)?.displayName || replyTo.authorId}
            </strong>
            : {replyTo.content}
          </span>
          <button
            type="button"
            onClick={onCancelReply}
            aria-label="Cancel reply"
            className="text-muted hover:text-cream cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {uploadQueue.length > 0 && (
        <div className="mb-2 flex flex-col gap-1.5">
          {uploadQueue.map((uq) => (
            <div
              key={uq.id}
              className="rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 flex items-center justify-between gap-3 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between mb-1">
                  <span className="font-medium text-cream truncate">{uq.name}</span>
                  <span className="font-mono text-xs text-amber">
                    {uq.status === 'error' ? 'Failed' : `${uq.progress}%`}
                  </span>
                </div>
                <div className="h-1 rounded-full bg-base overflow-hidden">
                  <div className="h-full bg-amber transition-all" style={{ width: `${uq.progress}%` }} />
                </div>
              </div>
              {uq.status === 'error' ? (
                <button
                  type="button"
                  onClick={() => onRetryUpload(uq)}
                  className="px-2.5 py-1 rounded-[6px] bg-amber/15 text-amber font-medium cursor-pointer"
                >
                  Retry
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onCancelUpload(uq.id)}
                  className="px-2.5 py-1 rounded-[6px] bg-base text-muted hover:text-dnd cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {pendingAttachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {pendingAttachments.map((att) => {
            const kind = classifyFileKind(att.mimeType, att.name);
            return (
              <div
                key={att.id}
                className="relative rounded-[6px] border border-white/[0.08] bg-raised px-2.5 py-1.5 flex items-center gap-2 max-w-[220px]"
              >
                {kind === 'image' ? (
                  <PendingImage attachment={att} />
                ) : kind === 'video' ? (
                  <Film className="w-4 h-4 text-secondary shrink-0" />
                ) : kind === 'audio' ? (
                  <Music className="w-4 h-4 text-secondary shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-secondary shrink-0" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-medium text-cream truncate">{att.name}</p>
                  <p className="text-xs font-mono text-muted tabular-nums">
                    {formatBytes(att.sizeBytes)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  aria-label={`Remove ${att.name}`}
                  className="w-5 h-5 rounded-full bg-base text-cream flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {gifPickerOpen && (
        <div className="absolute bottom-16 right-4 z-30">
          <Suspense
            fallback={
              <div className="w-[330px] h-64 rounded-[12px] bg-raised border border-white/[0.1] flex items-center justify-center">
                <FilmReelSpinner label="Loading picker..." />
              </div>
            }
          >
            <LazyGifStickerPicker
              customEmojis={customEmojis}
              onSelectGif={onSelectGif}
              onSelectSticker={onSelectSticker}
              onSelectEmojiToken={onSelectEmojiToken}
            />
          </Suspense>
        </div>
      )}

      {recordingVoice ? (
        <div
          onPointerMove={(e) => {
            if (recDragStartXRef.current !== null && recDragStartXRef.current - e.clientX > 85) {
              recDragStartXRef.current = null;
              onStopVoice(true);
            }
          }}
          className="rounded-[12px] bg-coral/12 border border-coral/35 px-4 py-2.5 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <span className="w-2 h-2 rounded-full bg-coral shrink-0" />
            <span className="font-mono text-xs font-semibold text-cream tabular-nums">
              {Math.floor(recordingSec / 60)}:{String(recordingSec % 60).padStart(2, '0')} / 2:00
            </span>
            <div className="flex items-center gap-0.5 h-5 flex-1 max-w-xs overflow-hidden">
              {recWaveform.map((v, i) => (
                <span key={i} style={{ height: `${v}%` }} className="w-1 rounded-full bg-amber" />
              ))}
            </div>
            <span className="hidden sm:inline text-xs text-secondary">Swipe left to cancel</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onStopVoice(true)}
              className="px-3 py-1.5 rounded-[6px] bg-raised text-xs text-secondary hover:text-dnd cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onStopVoice(false)}
              className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Square className="w-3 h-3" /> Send
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-[12px] bg-raised border border-white/[0.08] px-3 py-2 flex items-end gap-1 focus-within:border-amber/60 transition-colors">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = '';
              onEnqueueFiles(files);
            }}
            className="hidden"
          />
          <button
            type="button"
            disabled={!canSend}
            onClick={() => fileInputRef.current?.click()}
            title="Upload files"
            aria-label="Upload file"
            className="w-8 h-8 rounded-[6px] hover:bg-high text-secondary hover:text-cream disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={!canSend}
            onClick={onOpenPoll}
            title="Create poll"
            aria-label="Create poll"
            className="w-8 h-8 rounded-[6px] hover:bg-high text-secondary hover:text-amber disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <BarChart3 className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={!canSend}
            onClick={onOpenSlash}
            title="Commands"
            aria-label="Slash commands"
            className="hidden sm:flex w-8 h-8 rounded-[6px] hover:bg-high text-secondary hover:text-amber disabled:opacity-40 items-center justify-center shrink-0 cursor-pointer"
          >
            <Slash className="w-3.5 h-3.5" />
          </button>

          <textarea
            ref={composerRef}
            rows={1}
            disabled={!canSend}
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onPaste={(e) => {
              const files = Array.from(e.clipboardData.files || []);
              if (files.length > 0) {
                e.preventDefault();
                onEnqueueFiles(files);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder={
              isLocked
                ? 'This channel is locked.'
                : canSend
                  ? channel
                    ? `Message #${channel.name}`
                    : `Message ${dmRecipient?.displayName || 'friend'}`
                  : 'You cannot send messages here.'
            }
            className="flex-1 bg-transparent text-[14px] text-cream placeholder:text-muted resize-none py-1.5 max-h-32 focus:outline-none disabled:opacity-50"
          />

          <button
            type="button"
            onClick={onToggleSmartReplies}
            title="Reply suggestions"
            aria-label="Toggle AI smart replies"
            className={`hidden sm:flex w-8 h-8 rounded-[6px] items-center justify-center shrink-0 cursor-pointer ${
              smartRepliesOn ? 'bg-amber/15 text-amber' : 'hover:bg-high text-muted hover:text-cream'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!canSend}
            onClick={onToggleGifPicker}
            title="GIFs and emoji"
            aria-label="Open GIF and sticker picker"
            className={`w-8 h-8 rounded-[6px] flex items-center justify-center shrink-0 cursor-pointer ${
              gifPickerOpen ? 'bg-amber/15 text-amber' : 'hover:bg-high text-secondary hover:text-amber'
            }`}
          >
            <Smile className="w-4 h-4" />
          </button>

          {draft.trim() && (
            <button
              type="button"
              disabled={!canSend}
              onClick={onOpenSchedule}
              title="Schedule message"
              aria-label="Schedule message"
              className="w-8 h-8 rounded-[6px] hover:bg-high text-secondary hover:text-amber flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Clock className="w-4 h-4" />
            </button>
          )}

          <button
            type="button"
            disabled={!canSend}
            onPointerDown={onStartVoice}
            title="Record voice note"
            aria-label="Record voice message"
            className="w-8 h-8 rounded-[6px] hover:bg-high text-secondary hover:text-coral disabled:opacity-40 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Mic className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={!canSend || (!draft.trim() && pendingAttachments.length === 0)}
            onClick={onSend}
            aria-label="Send message"
            className="w-8 h-8 rounded-full bg-amber text-base disabled:opacity-35 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

import {
  Bell,
  Bookmark,
  Check,
  CheckCheck,
  Edit3,
  ExternalLink,
  Flag,
  Forward,
  Languages,
  MessageSquare,
  Pin,
  RefreshCw,
  Reply,
  SmilePlus,
  Trash2,
  X,
} from 'lucide-react';
import { Avatar } from '../../components/ui/Primitives';
import { isSafeHttpUrl, renderSafeMarkdownHtml, splitCodeBlocks } from '../../lib/sanitize';
import type { Attachment, CustomEmoji, Message, Thread, User } from '../../types';
import type { PreviewTarget } from '../vault/SharedFilesDrawer';
import {
  AttachmentCard,
  FencedCodeBlock,
  QUICK_EMOJIS,
  formatTime,
  nameColorClass,
} from './chatHelpers';

export default function MessageRow({
  msg,
  grouped,
  compactMode,
  author,
  replyTarget,
  replyAuthor,
  linkedThread,
  currentUser,
  users,
  customEmojis,
  isOwn,
  canDelete,
  canModeratePins,
  canReport,
  isMentioned,
  isBookmarked,
  seenByOthers,
  showReadReceipts,
  translation,
  editing,
  editingText,
  emojiMenuOpen,
  remindMenuOpen,
  onOpenProfile,
  onChangeEditingText,
  onSaveEdit,
  onCancelEdit,
  onRetrySend,
  onTranslate,
  onVotePoll,
  onClosePoll,
  onPreviewAttachment,
  onWatchAttachment,
  onToggleReaction,
  onOpenThread,
  onToggleEmojiMenu,
  onReply,
  onToggleBookmark,
  onToggleRemindMenu,
  onSetReminder,
  onForward,
  onTogglePin,
  onStartEdit,
  onReport,
  onDelete,
}: {
  msg: Message;
  grouped: boolean;
  compactMode: boolean;
  author?: User;
  replyTarget?: Message | null;
  replyAuthor?: User | null;
  linkedThread?: Thread;
  currentUser: User | null;
  users: User[];
  customEmojis: CustomEmoji[];
  isOwn: boolean;
  canDelete: boolean;
  canModeratePins: boolean;
  canReport: boolean;
  isMentioned: boolean;
  isBookmarked: boolean;
  seenByOthers: string[];
  showReadReceipts: boolean;
  translation?: { text: string; shown: boolean };
  editing: boolean;
  editingText: string;
  emojiMenuOpen: boolean;
  remindMenuOpen: boolean;
  onOpenProfile: (userId: string) => void;
  onChangeEditingText: (text: string) => void;
  onSaveEdit: () => void;
  onCancelEdit: () => void;
  onRetrySend: () => void;
  onTranslate: () => void;
  onVotePoll: (optionId: string) => void;
  onClosePoll: () => void;
  onPreviewAttachment: (target: PreviewTarget) => void;
  onWatchAttachment?: (att: Attachment) => void;
  onToggleReaction: (emoji: string) => void;
  onOpenThread: (threadId: string | null) => void;
  onToggleEmojiMenu: () => void;
  onReply: () => void;
  onToggleBookmark: () => void;
  onToggleRemindMenu: () => void;
  onSetReminder: (ms: number, label: string) => void;
  onForward: () => void;
  onTogglePin: () => void;
  onStartEdit: () => void;
  onReport: () => void;
  onDelete: () => void;
}) {
  const totalVotes = msg.poll
    ? msg.poll.options.reduce((sum, o) => sum + o.voterIds.length, 0)
    : 0;
  const segments = msg.content ? splitCodeBlocks(msg.content) : [];

  return (
    <article
      className={`group relative rounded-[6px] px-3 transition-colors hover:bg-raised/40 ${
        compactMode ? 'py-0.5' : grouped ? 'py-1' : 'pt-3 pb-1.5'
      } ${isMentioned ? 'bg-amber/[0.06] border-l-2 border-amber' : ''}`}
    >
      {msg.forwardedFrom && (
        <div className="ml-12 mb-1 flex items-center gap-1.5 text-xs text-secondary">
          <Forward className="w-3 h-3 text-amber" />
          <span>
            Forwarded from <strong className="text-cream">{msg.forwardedFrom.authorName}</strong> in{' '}
            {msg.forwardedFrom.channelName}
          </span>
        </div>
      )}

      {replyTarget && (
        <div className="ml-12 mb-1 flex items-center gap-2 text-xs text-muted min-w-0">
          <Reply className="w-3 h-3 text-amber shrink-0" />
          <span className="font-medium text-secondary whitespace-nowrap shrink-0">
            {replyAuthor?.displayName || replyTarget.authorId}
          </span>
          <span className="truncate max-w-md">
            {replyTarget.content.replace(/(\*\*|__|~~|`)/g, '')}
          </span>
        </div>
      )}

      <div className="flex items-start gap-3">
        {grouped ? (
          <div className="w-9 shrink-0 flex items-center justify-end pr-1 pt-0.5">
            <span className="text-xs font-mono text-muted opacity-0 group-hover:opacity-100 tabular-nums leading-none">
              {formatTime(msg.createdAt)}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenProfile(msg.authorId)}
            className="cursor-pointer shrink-0 mt-0.5"
          >
            <Avatar
              src={msg.botAvatarUrl || author?.avatarUrl}
              alt={msg.botName || author?.displayName || msg.authorId}
              sizeClass="w-9 h-9"
            />
          </button>
        )}

        <div className="flex-1 min-w-0">
          {!grouped && (
            <div className="flex items-baseline gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => !msg.botName && onOpenProfile(msg.authorId)}
                className={`text-[14px] font-semibold hover:underline cursor-pointer ${
                  author ? nameColorClass(author.nameColor) : 'text-cream'
                }`}
              >
                {msg.botName || author?.displayName || msg.authorId}
              </button>
              {msg.botName && (
                <span className="px-1.5 py-0.5 rounded-[6px] bg-raised text-secondary text-xs font-medium">
                  Bot
                </span>
              )}
              <span className="text-xs font-mono text-muted tabular-nums">
                {formatTime(msg.createdAt)}
              </span>
              {typeof msg.watchTimestampSec === 'number' && (
                <span className="px-1.5 py-0.5 rounded-[6px] bg-coral/15 text-coral font-mono text-xs">
                  {Math.floor(Math.max(0, msg.watchTimestampSec) / 60)}:
                  {String(Math.floor(Math.max(0, msg.watchTimestampSec)) % 60).padStart(2, '0')}
                </span>
              )}
              {msg.pinned && (
                <span className="inline-flex items-center gap-1 text-xs text-amber">
                  <Pin className="w-3 h-3" /> Pinned
                </span>
              )}
              {msg.pending && <span className="text-xs text-muted">Sending...</span>}
            </div>
          )}

          {editing ? (
            <div className="mt-1 flex items-center gap-2">
              <input
                type="text"
                value={editingText}
                onChange={(e) => onChangeEditingText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onSaveEdit();
                  if (e.key === 'Escape') onCancelEdit();
                }}
                className="flex-1 rounded-[6px] bg-base border border-amber/50 px-3 py-1.5 text-[14px] text-cream focus:outline-none"
              />
              <button
                type="button"
                onClick={onSaveEdit}
                className="p-1.5 rounded-[6px] bg-amber text-base cursor-pointer"
                aria-label="Save edit"
              >
                <Check className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onCancelEdit}
                className="p-1.5 rounded-[6px] bg-raised text-secondary cursor-pointer"
                aria-label="Cancel edit"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            msg.content && (
              <div
                className={`text-[14px] leading-relaxed text-cream break-words ${
                  msg.pending ? 'opacity-65' : ''
                }`}
              >
                {segments.map((seg, i) =>
                  seg.type === 'code' ? (
                    <FencedCodeBlock key={i} language={seg.language || 'code'} code={seg.content} />
                  ) : (
                    <span
                      key={i}
                      dangerouslySetInnerHTML={{
                        __html: renderSafeMarkdownHtml(seg.content, customEmojis),
                      }}
                    />
                  )
                )}
                {msg.editedAt && <span className="ml-1.5 text-xs text-muted">(edited)</span>}
                {translation?.shown && (
                  <div className="mt-1.5 rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-xs text-amber flex items-center justify-between gap-2">
                    <span>{translation.text}</span>
                    <button
                      type="button"
                      onClick={onTranslate}
                      className="text-xs underline shrink-0 cursor-pointer"
                    >
                      Original
                    </button>
                  </div>
                )}
              </div>
            )
          )}

          {msg.failed && (
            <button
              type="button"
              onClick={onRetrySend}
              className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-coral hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Failed to send · Retry
            </button>
          )}

          {msg.poll && (
            <div className="mt-2 max-w-md rounded-[12px] bg-raised/70 border border-white/[0.08] p-3.5 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[14px] font-semibold text-cream">{msg.poll.question}</p>
                <span className="text-xs font-mono text-muted tabular-nums shrink-0">
                  {totalVotes} vote{totalVotes === 1 ? '' : 's'}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted">
                <span>{msg.poll.allowMultiple ? 'Multiple choice' : 'Single choice'}</span>
                {msg.poll.anonymous && <span>· Anonymous</span>}
                {msg.poll.closed && <span className="text-coral">· Closed</span>}
              </div>
              <div className="flex flex-col gap-1.5">
                {msg.poll.options.map((opt) => {
                  const voted = Boolean(currentUser && opt.voterIds.includes(currentUser.id));
                  const pct =
                    totalVotes > 0 ? Math.round((opt.voterIds.length / totalVotes) * 100) : 0;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={Boolean(msg.poll?.closed)}
                      onClick={() => onVotePoll(opt.id)}
                      className={`relative overflow-hidden rounded-[6px] border px-3 py-2 text-left text-xs transition-colors cursor-pointer disabled:opacity-75 ${
                        voted
                          ? 'border-amber/50 bg-amber/10 text-cream font-medium'
                          : 'border-white/[0.07] bg-base/60 text-secondary hover:text-cream'
                      }`}
                    >
                      <div
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 bg-amber/15 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                      <div className="relative flex items-center justify-between gap-2">
                        <span className="truncate">{opt.label}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!msg.poll?.anonymous && opt.voterIds.length > 0 && (
                            <div className="flex -space-x-1">
                              {opt.voterIds.slice(0, 3).map((vid) => {
                                const vu = users.find((u) => u.id === vid);
                                return (
                                  <Avatar
                                    key={vid}
                                    src={vu?.avatarUrl}
                                    alt={vu?.displayName || vid}
                                    sizeClass="w-4 h-4"
                                  />
                                );
                              })}
                            </div>
                          )}
                          <span className="font-mono text-xs tabular-nums">
                            {pct}% ({opt.voterIds.length})
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
              {!msg.poll.closed && (isOwn || canModeratePins) && (
                <button
                  type="button"
                  onClick={onClosePoll}
                  className="self-end text-xs font-medium text-coral hover:underline cursor-pointer"
                >
                  Close poll
                </button>
              )}
            </div>
          )}

          {msg.attachments.length > 0 && (
            <div className="mt-2 flex flex-col gap-2">
              {msg.attachments.map((att) => (
                <AttachmentCard
                  key={att.id}
                  att={att}
                  onPreview={onPreviewAttachment}
                  onWatchTogether={onWatchAttachment}
                />
              ))}
            </div>
          )}

          {msg.linkPreview && isSafeHttpUrl(msg.linkPreview.url) && (
            <a
              href={msg.linkPreview.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 max-w-md rounded-[12px] bg-raised/70 border border-white/[0.07] p-3 flex items-start justify-between gap-3 hover:bg-raised transition-colors block"
            >
              <div className="min-w-0">
                <p className="text-xs text-amber">{msg.linkPreview.domain}</p>
                <p className="text-[14px] font-semibold text-cream truncate">
                  {msg.linkPreview.title}
                </p>
                <p className="text-xs text-secondary line-clamp-2 mt-0.5">
                  {msg.linkPreview.description}
                </p>
              </div>
              <ExternalLink className="w-4 h-4 text-muted shrink-0" />
            </a>
          )}

          {msg.reactions.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {msg.reactions.map((rx) => {
                const reacted = Boolean(currentUser && rx.userIds.includes(currentUser.id));
                return (
                  <button
                    key={rx.emoji}
                    type="button"
                    onClick={() => onToggleReaction(rx.emoji)}
                    className={`px-2 py-0.5 rounded-[6px] text-xs flex items-center gap-1.5 border transition-colors cursor-pointer ${
                      reacted
                        ? 'bg-amber/15 border-amber/40 text-cream'
                        : 'bg-raised/70 border-white/[0.07] text-secondary hover:text-cream'
                    }`}
                  >
                    <span>{rx.emoji}</span>
                    <span className="font-mono text-xs tabular-nums">{rx.userIds.length}</span>
                  </button>
                );
              })}
            </div>
          )}

          {linkedThread && (
            <button
              type="button"
              onClick={() => onOpenThread(linkedThread.id)}
              className="mt-2 rounded-[6px] hover:bg-raised px-2 py-1 text-xs flex items-center gap-2 text-left cursor-pointer max-w-md"
            >
              <MessageSquare className="w-3.5 h-3.5 text-amber shrink-0" />
              <span className="font-medium text-amber shrink-0">
                {linkedThread.messageCount} {linkedThread.messageCount === 1 ? 'reply' : 'replies'}
              </span>
              {linkedThread.lastReplyPreview && (
                <span className="text-secondary truncate">{linkedThread.lastReplyPreview}</span>
              )}
            </button>
          )}

          {seenByOthers.length > 0 && showReadReceipts && (
            <p className="mt-1 text-xs text-muted flex items-center gap-1">
              <CheckCheck className="w-3 h-3 text-online" /> Seen by {seenByOthers.join(', ')}
            </p>
          )}
        </div>
      </div>

      {!msg.pending && (
        <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute right-3 -top-3 flex items-center gap-0.5 rounded-[6px] bg-raised border border-white/[0.09] px-1 py-0.5 shadow-lg z-10">
          <button
            type="button"
            onClick={onToggleEmojiMenu}
            title="React"
            aria-label="Add reaction"
            className="p-1.5 rounded-[6px] hover:bg-high text-secondary hover:text-amber cursor-pointer"
          >
            <SmilePlus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onReply}
            title="Reply"
            aria-label="Reply to message"
            className="p-1.5 rounded-[6px] hover:bg-high text-secondary hover:text-cream cursor-pointer"
          >
            <Reply className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onOpenThread(linkedThread?.id || null)}
            title="Thread"
            aria-label="Thread"
            className="p-1.5 rounded-[6px] hover:bg-high text-secondary hover:text-amber cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleBookmark}
            title={isBookmarked ? 'Remove bookmark' : 'Save'}
            aria-label="Bookmark message"
            className={`p-1.5 rounded-[6px] hover:bg-high cursor-pointer ${
              isBookmarked ? 'text-amber' : 'text-secondary hover:text-cream'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleRemindMenu}
            title="Remind me"
            aria-label="Set reminder"
            className="p-1.5 rounded-[6px] hover:bg-high text-secondary hover:text-amber cursor-pointer"
          >
            <Bell className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTranslate}
            title="Translate"
            aria-label="Translate message"
            className="p-1.5 rounded-[6px] hover:bg-high text-secondary hover:text-cream cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onForward}
            title="Forward"
            aria-label="Forward message"
            className="p-1.5 rounded-[6px] hover:bg-high text-secondary hover:text-cream cursor-pointer"
          >
            <Forward className="w-3.5 h-3.5" />
          </button>
          {canModeratePins && (
            <button
              type="button"
              onClick={onTogglePin}
              title={msg.pinned ? 'Unpin' : 'Pin'}
              aria-label={msg.pinned ? 'Unpin message' : 'Pin message'}
              className="p-1.5 rounded-[6px] hover:bg-high text-secondary hover:text-amber cursor-pointer"
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
          )}
          {isOwn && (
            <button
              type="button"
              onClick={onStartEdit}
              title="Edit"
              aria-label="Edit message"
              className="p-1.5 rounded-[6px] hover:bg-high text-secondary hover:text-cream cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
            </button>
          )}
          {canReport && (
            <button
              type="button"
              onClick={onReport}
              title="Report"
              aria-label="Report message"
              className="p-1.5 rounded-[6px] hover:bg-dnd/20 text-secondary hover:text-coral cursor-pointer"
            >
              <Flag className="w-3.5 h-3.5" />
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={onDelete}
              title="Delete"
              aria-label="Delete message"
              className="p-1.5 rounded-[6px] hover:bg-dnd/20 text-secondary hover:text-dnd cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {emojiMenuOpen && (
        <div className="absolute right-3 top-6 z-20 rounded-[12px] bg-raised border border-white/[0.09] px-2 py-1 shadow-xl flex items-center gap-1">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => onToggleReaction(em)}
              className="w-7 h-7 rounded-[6px] hover:bg-high flex items-center justify-center text-sm cursor-pointer"
            >
              {em}
            </button>
          ))}
        </div>
      )}

      {remindMenuOpen && (
        <div className="absolute right-3 top-6 z-20 rounded-[12px] bg-raised border border-white/[0.1] p-1.5 shadow-xl flex flex-col gap-1 text-xs w-36">
          {[
            ['In 15 min', 15 * 60_000],
            ['In 1 hour', 60 * 60_000],
            ['Tomorrow', 24 * 60 * 60_000],
          ].map(([lbl, ms]) => (
            <button
              key={lbl as string}
              type="button"
              onClick={() => onSetReminder(ms as number, lbl as string)}
              className="px-2.5 py-1.5 rounded-[6px] hover:bg-high text-left text-cream cursor-pointer"
            >
              {lbl}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

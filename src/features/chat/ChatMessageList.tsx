import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown } from 'lucide-react';
import { FilmReelSpinner, MessageSkeletonList, SafeImage } from '../../components/ui/Primitives';
import { STITCH_ASSETS } from '../../lib/mock/seed';
import { can, Permission } from '../../lib/permissions';
import type { Attachment, Channel, CustomEmoji, DMConversation, Message, Server, Thread, User } from '../../types';
import type { PreviewTarget } from '../vault/SharedFilesDrawer';
import MessageRow from './MessageRow';

export type VirtualItemData =
  | { kind: 'divider'; id: string; label: string }
  | { kind: 'message'; id: string; message: Message; grouped: boolean };

export default function ChatMessageList({
  scrollParentRef,
  virtualRows,
  virtualizer,
  isLoading,
  isFetchingPreviousPage,
  hasPreviousPage,
  filteredMessages,
  allMessages,
  searchQuery,
  threads,
  users,
  user,
  server,
  channel,
  dmConversation,
  customEmojis,
  compactMode,
  showReadReceipts,
  bookmarkedIds,
  canModeratePins,
  translations,
  editingId,
  editingText,
  emojiMenuMessageId,
  remindMenuMsgId,
  showJumpBottom,
  unreadBelowCount,
  onScroll,
  onFetchPreviousPage,
  onJumpBottom,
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
  scrollParentRef: React.RefObject<HTMLDivElement | null>;
  virtualRows: VirtualItemData[];
  virtualizer: ReturnType<typeof useVirtualizer<HTMLDivElement, Element>>;
  isLoading: boolean;
  isFetchingPreviousPage: boolean;
  hasPreviousPage?: boolean;
  filteredMessages: Message[];
  allMessages: Message[];
  searchQuery: string;
  threads: Thread[];
  users: User[];
  user: User | null;
  server?: Server;
  channel?: Channel;
  dmConversation?: DMConversation;
  customEmojis: CustomEmoji[];
  compactMode: boolean;
  showReadReceipts: boolean;
  bookmarkedIds: Set<string>;
  canModeratePins: boolean;
  translations: Record<string, { text: string; shown: boolean }>;
  editingId: string | null;
  editingText: string;
  emojiMenuMessageId: string | null;
  remindMenuMsgId: string | null;
  showJumpBottom: boolean;
  unreadBelowCount: number;
  onScroll: () => void;
  onFetchPreviousPage: () => void;
  onJumpBottom: () => void;
  onOpenProfile: (uid: string) => void;
  onChangeEditingText: (t: string) => void;
  onSaveEdit: (msg: Message) => void;
  onCancelEdit: () => void;
  onRetrySend: (msg: Message) => void;
  onTranslate: (msg: Message) => void;
  onVotePoll: (msg: Message, optId: string) => void;
  onClosePoll: (msg: Message) => void;
  onPreviewAttachment: (t: PreviewTarget) => void;
  onWatchAttachment?: (a: Attachment) => void;
  onToggleReaction: (msg: Message, em: string) => void;
  onOpenThread: (msg: Message, tid: string | null) => void;
  onToggleEmojiMenu: (msgId: string) => void;
  onReply: (msg: Message) => void;
  onToggleBookmark: (msg: Message) => void;
  onToggleRemindMenu: (msgId: string) => void;
  onSetReminder: (msg: Message, ms: number, lbl: string) => void;
  onForward: (msg: Message) => void;
  onTogglePin: (msg: Message) => void;
  onStartEdit: (msg: Message) => void;
  onReport: (msg: Message) => void;
  onDelete: (msg: Message) => void;
}) {
  return (
    <div ref={scrollParentRef} onScroll={onScroll} className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 relative">
      {isFetchingPreviousPage && (
        <div className="flex justify-center py-2">
          <FilmReelSpinner label="Loading earlier messages..." />
        </div>
      )}
      {hasPreviousPage && !isFetchingPreviousPage && (
        <div className="flex justify-center mb-4">
          <button
            type="button"
            onClick={onFetchPreviousPage}
            className="px-4 py-1.5 rounded-[6px] bg-raised hover:bg-high border border-white/[0.07] text-xs text-secondary hover:text-cream cursor-pointer"
          >
            Load older messages
          </button>
        </div>
      )}
      {isLoading ? (
        <MessageSkeletonList />
      ) : filteredMessages.length === 0 ? (
        <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-6">
          <div className="w-24 h-24 rounded-full overflow-hidden border border-white/[0.08] mb-4">
            <SafeImage src={STITCH_ASSETS.emptyCinema} alt="Empty channel" className="w-full h-full object-cover" />
          </div>
          <h2 className="font-display text-2xl font-bold text-cream">Nothing here yet</h2>
          <p className="text-[14px] text-secondary mt-1.5 max-w-sm">
            {searchQuery
              ? 'No messages matched your search.'
              : 'Say hello, drop a file, try /roll or /poll, or start a watch party.'}
          </p>
        </div>
      ) : (
        <div style={{ height: `${virtualizer.getTotalSize()}px`, width: '100%', position: 'relative' }}>
          {virtualizer.getVirtualItems().map((vItem) => {
            const row = virtualRows[vItem.index];
            if (!row) return null;
            return (
              <div
                key={row.id}
                data-index={vItem.index}
                ref={virtualizer.measureElement}
                style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${vItem.start}px)` }}
              >
                {row.kind === 'divider' ? (
                  <div className="flex items-center gap-3 my-4">
                    <div className="flex-1 h-px bg-white/[0.07]" />
                    <span className="text-xs font-mono text-muted px-2">{row.label}</span>
                    <div className="flex-1 h-px bg-white/[0.07]" />
                  </div>
                ) : (() => {
                  const msg = row.message;
                  const replyTarget = msg.replyToId ? allMessages.find((m) => m.id === msg.replyToId) : null;
                  const linkedThread = threads.find((t) => t.parentMessageId === msg.id);
                  const isOwn = msg.authorId === user?.id;
                  const isLastInDm = Boolean(dmConversation) && filteredMessages[filteredMessages.length - 1]?.id === msg.id;
                  const seenByOthers = isLastInDm && dmConversation?.readBy
                    ? Object.entries(dmConversation.readBy)
                        .filter(([uid, mid]) => uid !== user?.id && mid === msg.id)
                        .map(([uid]) => users.find((u) => u.id === uid)?.displayName || uid)
                    : [];
                  return (
                    <MessageRow
                      msg={msg}
                      grouped={row.grouped}
                      compactMode={compactMode}
                      author={users.find((u) => u.id === msg.authorId)}
                      replyTarget={replyTarget}
                      replyAuthor={replyTarget ? users.find((u) => u.id === replyTarget.authorId) : null}
                      linkedThread={linkedThread}
                      currentUser={user}
                      users={users}
                      customEmojis={customEmojis}
                      isOwn={isOwn}
                      canDelete={isOwn || Boolean(server && channel && can(user, server, channel, Permission.MANAGE_MESSAGES))}
                      canModeratePins={canModeratePins}
                      canReport={Boolean(server && !isOwn)}
                      isMentioned={Boolean(user && msg.mentions.includes(user.username))}
                      isBookmarked={bookmarkedIds.has(msg.id)}
                      seenByOthers={seenByOthers}
                      showReadReceipts={showReadReceipts}
                      translation={translations[msg.id]}
                      editing={editingId === msg.id}
                      editingText={editingText}
                      emojiMenuOpen={emojiMenuMessageId === msg.id}
                      remindMenuOpen={remindMenuMsgId === msg.id}
                      onOpenProfile={onOpenProfile}
                      onChangeEditingText={onChangeEditingText}
                      onSaveEdit={() => onSaveEdit(msg)}
                      onCancelEdit={onCancelEdit}
                      onRetrySend={() => onRetrySend(msg)}
                      onTranslate={() => onTranslate(msg)}
                      onVotePoll={(optId) => onVotePoll(msg, optId)}
                      onClosePoll={() => onClosePoll(msg)}
                      onPreviewAttachment={onPreviewAttachment}
                      onWatchAttachment={onWatchAttachment}
                      onToggleReaction={(em) => onToggleReaction(msg, em)}
                      onOpenThread={(tid) => onOpenThread(msg, tid)}
                      onToggleEmojiMenu={() => onToggleEmojiMenu(msg.id)}
                      onReply={() => onReply(msg)}
                      onToggleBookmark={() => onToggleBookmark(msg)}
                      onToggleRemindMenu={() => onToggleRemindMenu(msg.id)}
                      onSetReminder={(ms, lbl) => onSetReminder(msg, ms, lbl)}
                      onForward={() => onForward(msg)}
                      onTogglePin={() => onTogglePin(msg)}
                      onStartEdit={() => onStartEdit(msg)}
                      onReport={() => onReport(msg)}
                      onDelete={() => onDelete(msg)}
                    />
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}
      {showJumpBottom && (
        <button
          type="button"
          onClick={onJumpBottom}
          className="sticky bottom-3 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold shadow-lg inline-flex items-center gap-1.5 cursor-pointer z-20"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          {unreadBelowCount > 0 ? `${unreadBelowCount} new` : 'Jump to bottom'}
        </button>
      )}
    </div>
  );
}

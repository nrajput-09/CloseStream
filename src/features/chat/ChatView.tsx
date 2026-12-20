import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { UploadCloud } from 'lucide-react';
import { queryKeys, useBookmarks, useChannelMessages, useDMConversations, useKnownUsers, useServerEvents, useServers, useThreads } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { can, Permission } from '../../lib/permissions';
import { aiHelperProvider } from '../../lib/providers/aiHelperProvider';
import type { GifItem } from '../../lib/providers/gifProvider';
import { translateProvider } from '../../lib/providers/translateProvider';
import { realtime } from '../../lib/realtime';
import { commandRegistry } from '../../lib/slashCommands';
import { useAppStore } from '../../store/useAppStore';
import type { Attachment, Channel, CustomEmoji, DMConversation, Message, Server, User } from '../../types';
import type { PreviewTarget } from '../vault/SharedFilesDrawer';
import ChatComposer from './ChatComposer';
import ChatHeader from './ChatHeader';
import type { UploadQueueItem } from './chatHelpers';
import ChatMessageList from './ChatMessageList';
import ChatOverlays from './ChatOverlays';
import ProductivityDrawer from './ProductivityDrawer';
import ThreadPanel from './ThreadPanel';
import { useChatRows } from './useChatRows';
import { useMessageActions } from './useMessageActions';
import { useVoiceNote } from './useVoiceNote';

const EMPTY_TYPING_MAP: Record<string, { username: string; expiresAt: number }> = {};

export default function ChatView({
  channelId, server, channel, dmConversation, dmRecipient, onJoinDefaultVoice, onWatchVaultFile,
}: {
  channelId: string; server?: Server; channel?: Channel; dmConversation?: DMConversation; dmRecipient?: User;
  onJoinDefaultVoice?: (startUrl?: string) => void;
  onWatchVaultFile?: (file: { id: string; name: string; mimeType: string; url?: string }) => void;
}) {
  const user = useAppStore((s) => s.user);
  const preferences = useAppStore((s) => s.preferences);
  const typingMapRaw = useAppStore((s) => s.typingByChannel[channelId]);
  const typingMap = typingMapRaw ?? EMPTY_TYPING_MAP;
  const memberListOpen = useAppStore((s) => s.memberListOpen);
  const toggleMemberList = useAppStore((s) => s.toggleMemberList);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const openModal = useAppStore((s) => s.openModal);
  const pushToast = useAppStore((s) => s.pushToast);

  const { data: users = [] } = useKnownUsers();
  const { data: servers = [] } = useServers();
  const { data: dms = [] } = useDMConversations();
  const { data: bookmarks = [] } = useBookmarks();
  const { data: threads = [] } = useThreads(channelId);
  const { data: serverEvents = [] } = useServerEvents(server?.id);
  const { data: scheduledList = [] } = useQuery({ queryKey: queryKeys.scheduled, queryFn: () => api.listScheduledMessages(channelId), enabled: Boolean(user) });
  const qc = useQueryClient();
  const { data: pagesData, isLoading, fetchPreviousPage, hasPreviousPage, isFetchingPreviousPage } = useChannelMessages(channelId);

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);
  const [emojiMenuMessageId, setEmojiMenuMessageId] = useState<string | null>(null);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [slashSuggestionsOpen, setSlashSuggestionsOpen] = useState(false);
  const [gifPickerOpen, setGifPickerOpen] = useState(false);
  const [showJumpBottom, setShowJumpBottom] = useState(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);
  const [draggingOverChat, setDraggingOverChat] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [sideDrawer, setSideDrawer] = useState<'none' | 'threads' | 'board'>('none');
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [threadParentMsg, setThreadParentMsg] = useState<Message | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [pollMultiChoice, setPollMultiChoice] = useState(false);
  const [pollAnonymous, setPollAnonymous] = useState(false);
  const [pollMinutes, setPollMinutes] = useState<number>(0);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [scheduleAt, setScheduleAt] = useState(() => {
    const d = new Date(Date.now() + 30 * 60_000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [reportMsg, setReportMsg] = useState<Message | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [remindMenuMsgId, setRemindMenuMsgId] = useState<string | null>(null);
  const [translations, setTranslations] = useState<Record<string, { text: string; shown: boolean }>>({});
  const [aiCatchUpOpen, setAiCatchUpOpen] = useState(false);
  const [aiSmartRepliesOn, setAiSmartRepliesOn] = useState(false);

  const scrollParentRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const lastTypingSentRef = useRef<number>(0);
  const prevLengthRef = useRef<number>(0);

  const canSendRaw = server && channel ? can(user, server, channel, Permission.SEND_MESSAGES) : true;
  const isLocked = Boolean(channel?.locked && server && !can(user, server, channel, Permission.MANAGE_CHANNELS));
  const canSend = canSendRaw && !isLocked;
  const canModeratePins = server && channel ? can(user, server, channel, Permission.MANAGE_MESSAGES) : true;
  const customEmojis: CustomEmoji[] = server?.customEmojis || [];
  const bookmarkedIds = useMemo(() => new Set(bookmarks.map((b) => b.id)), [bookmarks]);

  const actions = useMessageActions({
    channelId, server, user, dmConversation, canSend, qc, draft, pendingAttachments, replyTo,
    setDraft, setPendingAttachments, setUploadQueue, setReplyTo, setMentionQuery,
    setSlashSuggestionsOpen, setPollQuestion, setPollOpen, onJoinDefaultVoice, pushToast,
  });
  const voiceNote = useVoiceNote({
    channelId, serverId: server?.id, canSend, pushToast,
    onSendAttachment: (att) => actions.sendMessage(undefined, undefined, [att]),
  });

  const allMessages = useMemo(() => {
    if (!pagesData) return [];
    const seen = new Set<string>();
    const flat: Message[] = [];
    for (const page of pagesData.pages) {
      for (const m of page.messages) {
        if (!seen.has(m.id)) { seen.add(m.id); flat.push(m); }
      }
    }
    return flat;
  }, [pagesData]);

  const { filteredMessages, pinnedMessages, virtualRows, mentionCandidates, nextEvent } = useChatRows({
    allMessages, searchQuery, mentionQuery, server, dmRecipient, users, serverEvents,
  });

  const virtualizer = useVirtualizer({
    count: virtualRows.length,
    getScrollElement: () => scrollParentRef.current,
    estimateSize: (idx) => (virtualRows[idx]?.kind === 'divider' ? 34 : 88),
    overscan: 8,
  });

  useEffect(() => {
    if (!dmConversation || !user || !preferences.dmReadReceipts || allMessages.length === 0) return;
    const latest = allMessages[allMessages.length - 1];
    if (dmConversation.readBy?.[user.id] === latest.id) return;
    void api.markDMRead(dmConversation.id, latest.id).then((updated) => {
      if (updated) {
        realtime.send('dm.read', { conversationId: dmConversation.id, userId: user.id, messageId: latest.id });
        qc.invalidateQueries({ queryKey: queryKeys.dms });
      }
    });
  }, [dmConversation, user, preferences.dmReadReceipts, allMessages, qc]);

  useEffect(() => {
    prevLengthRef.current = 0; setShowJumpBottom(false); setUnreadBelowCount(0); setReplyTo(null); setEditingId(null);
    setPinsOpen(false); setSideDrawer('none'); setActiveThreadId(null); setThreadParentMsg(null); setGifPickerOpen(false);
  }, [channelId]);

  useEffect(() => {
    if (virtualRows.length === 0 || !scrollParentRef.current) return;
    const el = scrollParentRef.current;
    const isInitial = prevLengthRef.current === 0;
    const grewAtEnd = virtualRows.length > prevLengthRef.current;
    prevLengthRef.current = virtualRows.length;
    if (isInitial || (grewAtEnd && el.scrollHeight - el.scrollTop - el.clientHeight < 180)) {
      requestAnimationFrame(() => virtualizer.scrollToIndex(virtualRows.length - 1, { align: 'end' }));
    } else if (grewAtEnd) {
      setUnreadBelowCount((c) => c + 1);
    }
  }, [virtualRows.length, virtualizer]);

  const handleScroll = async () => {
    const el = scrollParentRef.current;
    if (!el) return;
    const isFarUp = el.scrollHeight - el.scrollTop - el.clientHeight > 240;
    setShowJumpBottom(isFarUp);
    if (!isFarUp) setUnreadBelowCount(0);
    if (el.scrollTop < 90 && hasPreviousPage && !isFetchingPreviousPage) {
      const prevHeight = el.scrollHeight;
      await fetchPreviousPage();
      requestAnimationFrame(() => { el.scrollTop += el.scrollHeight - prevHeight; });
    }
  };

  const handleTogglePin = async (msg: Message) => {
    try {
      const updated = await api.updateMessage(channelId, msg.id, { pinned: !msg.pinned });
      actions.updateMessages((m) => (m.id === msg.id ? updated : m));
      realtime.send('message.update', { channelId, message: updated });
      pushToast({ title: updated.pinned ? 'Message pinned' : 'Message unpinned', tone: 'info' });
    } catch { pushToast({ title: 'Could not update pin', tone: 'error' }); }
  };

  const activeTypers = Object.entries(typingMap).filter(([uid, info]) => uid !== user?.id && info.expiresAt > Date.now()).map(([, info]) => info.username);
  const slashSuggestions = useMemo(() => (slashSuggestionsOpen && draft.startsWith('/') ? commandRegistry.filter(draft) : []), [slashSuggestionsOpen, draft]);
  const smartSuggestions = useMemo(() => (aiSmartRepliesOn ? aiHelperProvider.suggestReplies(allMessages.slice(-4)) : []), [aiSmartRepliesOn, allMessages]);
  const headerTitle = channel ? channel.name : dmConversation?.isGroup ? dmConversation.name || 'Group chat' : dmRecipient?.displayName || 'Direct message';
  const headerSubtitle = channel ? channel.topic : dmConversation?.isGroup ? `${dmConversation.participantIds.length} friends` : dmRecipient?.customStatus || `@${dmRecipient?.username || ''}`;

  return (
    <div className="flex-1 min-w-0 flex h-full overflow-hidden gap-2.5">
      <section
        aria-label={headerTitle}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDraggingOverChat(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDraggingOverChat(false); }}
        onDrop={(e) => { e.preventDefault(); setDraggingOverChat(false); const files = Array.from(e.dataTransfer.files); if (files.length) void actions.enqueueFiles(files); }}
        className="flex-1 min-w-0 bg-panel border border-white/[0.07] rounded-[12px] flex flex-col h-full overflow-hidden relative"
      >
        {draggingOverChat && (
          <div className="absolute inset-0 z-40 bg-base/95 border-2 border-dashed border-amber rounded-[12px] flex flex-col items-center justify-center gap-2 pointer-events-none">
            <UploadCloud className="w-10 h-10 text-amber" />
            <p className="text-xl font-semibold text-cream">Drop files to share</p>
            <p className="text-xs text-secondary">Videos, audio, images, or documents upload straight to #{headerTitle}</p>
          </div>
        )}

        <ChatHeader
          server={server} channel={channel} dmRecipient={dmRecipient}
          headerTitle={headerTitle} headerSubtitle={headerSubtitle}
          activeThreadCount={threads.filter((t) => !t.archived).length}
          pinnedMessages={pinnedMessages} nextEvent={nextEvent} sideDrawer={sideDrawer}
          pinsOpen={pinsOpen} searchOpen={searchOpen} searchQuery={searchQuery}
          matchCount={filteredMessages.length} memberListOpen={memberListOpen}
          canModeratePins={canModeratePins} users={users}
          onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
          onJoinDefaultVoice={onJoinDefaultVoice ? () => onJoinDefaultVoice() : undefined}
          onOpenAiCatchUp={() => setAiCatchUpOpen(true)}
          onToggleThreads={() => { setThreadParentMsg(null); setActiveThreadId(null); setSideDrawer(sideDrawer === 'threads' ? 'none' : 'threads'); }}
          onToggleBoard={() => setSideDrawer(sideDrawer === 'board' ? 'none' : 'board')}
          onOpenSaved={() => openModal({ type: 'saved-messages' })}
          onOpenVault={() => setVaultOpen(true)}
          onTogglePins={() => setPinsOpen((v) => !v)}
          onToggleSearch={() => { setSearchOpen((v) => !v); setSearchQuery(''); }}
          onChangeSearch={setSearchQuery} onToggleMemberList={toggleMemberList}
          onOpenEvents={() => server && openModal({ type: 'server-events', serverId: server.id })}
          onUnpin={(pm) => void handleTogglePin(pm)}
        />

        <ChatMessageList
          scrollParentRef={scrollParentRef} virtualRows={virtualRows} virtualizer={virtualizer}
          isLoading={isLoading} isFetchingPreviousPage={isFetchingPreviousPage} hasPreviousPage={hasPreviousPage}
          filteredMessages={filteredMessages} allMessages={allMessages} searchQuery={searchQuery}
          threads={threads} users={users} user={user} server={server} channel={channel}
          dmConversation={dmConversation} customEmojis={customEmojis}
          compactMode={preferences.compactMode} showReadReceipts={preferences.dmReadReceipts}
          bookmarkedIds={bookmarkedIds} canModeratePins={canModeratePins} translations={translations}
          editingId={editingId} editingText={editingText} emojiMenuMessageId={emojiMenuMessageId}
          remindMenuMsgId={remindMenuMsgId} showJumpBottom={showJumpBottom} unreadBelowCount={unreadBelowCount}
          onScroll={handleScroll} onFetchPreviousPage={() => fetchPreviousPage()}
          onJumpBottom={() => { if (virtualRows.length) virtualizer.scrollToIndex(virtualRows.length - 1, { align: 'end' }); setUnreadBelowCount(0); setShowJumpBottom(false); }}
          onOpenProfile={(uid) => openModal({ type: 'user-profile', userId: uid, serverId: server?.id })}
          onChangeEditingText={setEditingText}
          onSaveEdit={async (msg) => {
            const t = editingText.trim(); if (!t) return;
            try { const updated = await api.updateMessage(channelId, msg.id, { content: t }); setEditingId(null); actions.updateMessages((m) => (m.id === msg.id ? updated : m)); realtime.send('message.update', { channelId, message: updated }); }
            catch { pushToast({ title: 'Could not edit message', tone: 'error' }); }
          }}
          onCancelEdit={() => setEditingId(null)} onRetrySend={(msg) => void actions.sendMessage(msg)}
          onTranslate={async (msg) => {
            const ex = translations[msg.id];
            if (ex) { setTranslations((p) => ({ ...p, [msg.id]: { ...ex, shown: !ex.shown } })); return; }
            const res = await translateProvider.translate(msg.content, preferences.language === 'hi' ? 'hi' : 'en');
            setTranslations((p) => ({ ...p, [msg.id]: { text: res.translatedText, shown: true } }));
          }}
          onVotePoll={async (msg, optId) => {
            try { const u = await api.votePoll(channelId, msg.id, optId); actions.updateMessages((m) => (m.id === msg.id ? u : m)); realtime.send('poll.vote', { channelId, message: u }); }
            catch (err) { pushToast({ title: err instanceof Error ? err.message : 'Could not vote', tone: 'error' }); }
          }}
          onClosePoll={async (msg) => {
            try { const u = await api.closePoll(channelId, msg.id); actions.updateMessages((m) => (m.id === msg.id ? u : m)); realtime.send('poll.close', { channelId, message: u }); }
            catch { pushToast({ title: 'Could not close poll', tone: 'error' }); }
          }}
          onPreviewAttachment={(t) => setPreviewTarget(t)}
          onWatchAttachment={onWatchVaultFile ? (a) => onWatchVaultFile({ id: a.vaultFileId || a.id, name: a.name, mimeType: a.mimeType, url: a.url }) : undefined}
          onToggleReaction={async (msg, em) => {
            if (!user) return; setEmojiMenuMessageId(null);
            const already = msg.reactions.find((r) => r.emoji === em)?.userIds.includes(user.id);
            try { const u = await api.toggleReaction(channelId, msg.id, em, !already); actions.updateMessages((m) => (m.id === msg.id ? u : m)); realtime.send(already ? 'reaction.remove' : 'reaction.add', { channelId, messageId: msg.id, emoji: em, userId: user.id }); }
            catch { pushToast({ title: 'Could not react', tone: 'error' }); }
          }}
          onOpenThread={(msg, tid) => { setActiveThreadId(tid); setThreadParentMsg(msg); setSideDrawer('threads'); }}
          onToggleEmojiMenu={(mid) => setEmojiMenuMessageId(emojiMenuMessageId === mid ? null : mid)}
          onReply={(msg) => { setReplyTo(msg); composerRef.current?.focus(); }}
          onToggleBookmark={async (msg) => { const res = await api.toggleBookmark(msg.id); await qc.invalidateQueries({ queryKey: queryKeys.bookmarks }); pushToast({ title: res.bookmarked ? 'Saved' : 'Removed from saved', tone: 'info' }); }}
          onToggleRemindMenu={(mid) => setRemindMenuMsgId(remindMenuMsgId === mid ? null : mid)}
          onSetReminder={async (msg, ms, lbl) => { setRemindMenuMsgId(null); await api.createReminder({ channelId, messageId: msg.id, preview: msg.content.slice(0, 90) || 'Saved reminder', remindAt: new Date(Date.now() + ms).toISOString() }); pushToast({ title: `Reminder set for ${lbl}`, tone: 'success' }); }}
          onForward={(msg) => setForwardMsg(msg)} onTogglePin={(msg) => void handleTogglePin(msg)}
          onStartEdit={(msg) => { setEditingId(msg.id); setEditingText(msg.content); }} onReport={(msg) => setReportMsg(msg)}
          onDelete={async (msg) => {
            try { await api.deleteMessage(channelId, msg.id); actions.removeMessageFromCache(msg.id); realtime.send('message.delete', { channelId, messageId: msg.id }); }
            catch { pushToast({ title: 'Permission denied', tone: 'error' }); }
          }}
        />

        <ChatComposer
          channel={channel} dmRecipient={dmRecipient} canSend={canSend} isLocked={isLocked} draft={draft}
          scheduledCount={scheduledList.length} activeTypers={activeTypers}
          smartRepliesOn={aiSmartRepliesOn} smartSuggestions={smartSuggestions}
          slashSuggestions={slashSuggestions} mentionCandidates={mentionCandidates}
          replyTo={replyTo} users={users} uploadQueue={uploadQueue} pendingAttachments={pendingAttachments}
          gifPickerOpen={gifPickerOpen} customEmojis={customEmojis}
          recordingVoice={voiceNote.recordingVoice} recordingSec={voiceNote.recordingSec}
          recWaveform={voiceNote.recWaveform} recDragStartXRef={voiceNote.recDragStartXRef} composerRef={composerRef}
          onCancelNextScheduled={async () => { await api.deleteScheduledMessage(scheduledList[0].id); await qc.invalidateQueries({ queryKey: queryKeys.scheduled }); }}
          onDraftChange={(val) => {
            setDraft(val);
            const match = val.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
            setMentionQuery(match ? match[1] : null);
            setSlashSuggestionsOpen(val.startsWith('/') && !val.includes('\n'));
            if (user && val.trim().length > 0 && Date.now() - lastTypingSentRef.current > 2000) {
              lastTypingSentRef.current = Date.now();
              realtime.send('typing.start', { channelId, userId: user.id, username: user.displayName });
            }
          }}
          onPickSmartReply={(s) => { setDraft(s); composerRef.current?.focus(); }}
          onPickSlashCommand={(name) => { setDraft(`/${name} `); setSlashSuggestionsOpen(false); composerRef.current?.focus(); }}
          onInsertMention={(username) => { setDraft((d) => d.replace(/@([a-zA-Z0-9._-]*)$/, `@${username} `)); setMentionQuery(null); composerRef.current?.focus(); }}
          onCancelReply={() => setReplyTo(null)}
          onRetryUpload={(uq) => void actions.processSingleUpload(uq.id, uq.file)}
          onCancelUpload={actions.cancelUpload}
          onRemoveAttachment={(id) => setPendingAttachments((p) => p.filter((a) => a.id !== id))}
          onEnqueueFiles={(files) => void actions.enqueueFiles(files)}
          onOpenPoll={() => setPollOpen(true)}
          onOpenSlash={() => { setDraft('/'); setSlashSuggestionsOpen(true); composerRef.current?.focus(); }}
          onToggleSmartReplies={() => setAiSmartRepliesOn((v) => !v)}
          onToggleGifPicker={() => setGifPickerOpen((v) => !v)}
          onSelectGif={async (gif: GifItem) => { setGifPickerOpen(false); await actions.sendMessage(undefined, undefined, [{ id: `gif-${Date.now()}`, name: `${gif.title}.gif`, mimeType: 'image/gif', sizeBytes: 120_000, url: gif.url }]); }}
          onSelectSticker={async (label, emoji) => { setGifPickerOpen(false); const saved = await api.sendMessage(channelId, { content: `${emoji} **${label}**` }); realtime.send('message.create', { channelId, message: saved }); }}
          onSelectEmojiToken={(tok) => { setDraft((d) => `${d}${d && !d.endsWith(' ') ? ' ' : ''}${tok} `); setGifPickerOpen(false); composerRef.current?.focus(); }}
          onOpenSchedule={() => setScheduleOpen(true)}
          onStartVoice={(e) => void voiceNote.startVoiceRecording(e)}
          onStopVoice={(cancel) => void voiceNote.stopAndSendVoiceRecording(cancel)}
          onSend={() => void actions.sendMessage()}
        />

        <ChatOverlays
          channelId={channelId} channel={channel} server={server} servers={servers} dms={dms} users={users}
          currentUserId={user?.id} headerTitle={headerTitle} allMessages={allMessages} draft={draft}
          vaultOpen={vaultOpen} previewTarget={previewTarget} pollOpen={pollOpen} pollQuestion={pollQuestion}
          pollOptions={pollOptions} pollMultiChoice={pollMultiChoice} pollAnonymous={pollAnonymous} pollMinutes={pollMinutes}
          scheduleOpen={scheduleOpen} scheduleAt={scheduleAt} forwardMsg={forwardMsg} reportMsg={reportMsg}
          reportReason={reportReason} aiCatchUpOpen={aiCatchUpOpen}
          onCloseVault={() => setVaultOpen(false)} onWatchVaultFile={onWatchVaultFile}
          onClosePreview={() => setPreviewTarget(null)} onChangePollQuestion={setPollQuestion}
          onChangePollOptions={setPollOptions} onChangePollMultiChoice={setPollMultiChoice}
          onChangePollAnonymous={setPollAnonymous} onChangePollMinutes={setPollMinutes}
          onClosePoll={() => setPollOpen(false)}
          onSubmitPoll={async (poll) => {
            setPollOpen(false); setPollQuestion(''); setPollOptions(['', '']); setPollMultiChoice(false); setPollAnonymous(false); setPollMinutes(0);
            await actions.sendMessage(undefined, poll);
          }}
          onChangeScheduleAt={setScheduleAt} onCloseSchedule={() => setScheduleOpen(false)}
          onSubmitSchedule={async (e) => {
            e.preventDefault(); if (!draft.trim()) return;
            await api.scheduleMessage({ channelId, content: draft.trim(), sendAt: new Date(scheduleAt).toISOString() });
            setDraft(''); setScheduleOpen(false); await qc.invalidateQueries({ queryKey: queryKeys.scheduled });
            pushToast({ title: 'Message scheduled', tone: 'success' });
          }}
          onCloseForward={() => setForwardMsg(null)}
          onForwardTo={async (tid, lbl) => {
            if (!forwardMsg) return; const a = users.find((u) => u.id === forwardMsg.authorId);
            const saved = await api.sendMessage(tid, { content: forwardMsg.content, attachments: forwardMsg.attachments, forwardedFrom: { authorName: a?.displayName || forwardMsg.authorId, channelName: channel ? `#${channel.name}` : 'DM' } });
            realtime.send('message.create', { channelId: tid, message: saved }); setForwardMsg(null);
            pushToast({ title: `Forwarded to ${lbl}`, tone: 'success' });
          }}
          onChangeReportReason={setReportReason} onCloseReport={() => setReportMsg(null)}
          onSubmitReport={async (e) => {
            e.preventDefault(); if (!reportMsg || !server || !reportReason.trim()) return;
            await api.reportMessage({ serverId: server.id, channelId, messageId: reportMsg.id, reason: reportReason.trim() });
            setReportMsg(null); setReportReason(''); pushToast({ title: 'Report sent to moderators', tone: 'info' });
          }}
          onCloseAiCatchUp={() => setAiCatchUpOpen(false)}
          onSuggestMoviePoll={(titles) => { setPollQuestion('Which movie should we watch tonight?'); setPollOptions(titles); setPollOpen(true); }}
        />
      </section>

      {sideDrawer === 'threads' && <ThreadPanel channelId={channelId} server={server} activeThreadId={activeThreadId} parentMessage={threadParentMsg} onSelectThread={setActiveThreadId} onClose={() => setSideDrawer('none')} />}
      {sideDrawer === 'board' && <ProductivityDrawer channelId={channelId} channelName={headerTitle} onClose={() => setSideDrawer('none')} />}
    </div>
  );
}

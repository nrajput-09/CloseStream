import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Upload } from 'lucide-react';
import { useChannelMessages, useKnownUsers, useSharedFiles } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { extractYouTubeId } from '../../lib/sanitize';
import { extractTimestampMarkers } from '../../lib/watchSync';
import { useAppStore } from '../../store/useAppStore';
import type { Channel, Server, VoiceParticipant } from '../../types';
import SharedFilesDrawer from '../vault/SharedFilesDrawer';
import { useWatchPartyClock, useWatchPartyReactions, useWatchPartyVaultUrl } from './useWatchParty';
import { useWatchPartySession } from './useWatchPartySession';
import WatchPartyControls from './WatchPartyControls';
import WatchPartyHeader from './WatchPartyHeader';
import WatchPartyQueueDrawer from './WatchPartyQueueDrawer';
import WatchPartySetup from './WatchPartySetup';
import WatchPartySideChat from './WatchPartySideChat';
import WatchPartyStage from './WatchPartyStage';

const EMPTY_VOICE_PARTICIPANTS: VoiceParticipant[] = [];

export default function WatchPartyTheater({
  server,
  voiceChannel,
  onCloseTheater,
}: {
  server: Server;
  voiceChannel: Channel;
  onCloseTheater: () => void;
}) {
  const user = useAppStore((s) => s.user);
  const preferences = useAppStore((s) => s.preferences);
  const session = useAppStore((s) => s.watchPartyByChannel[voiceChannel.id]);
  const voiceParticipantsRaw = useAppStore((s) => s.voiceParticipantsByChannel[voiceChannel.id]);
  const voiceParticipants = voiceParticipantsRaw ?? EMPTY_VOICE_PARTICIPANTS;
  const setWatchParty = useAppStore((s) => s.setWatchParty);
  const openModal = useAppStore((s) => s.openModal);
  const pushToast = useAppStore((s) => s.pushToast);
  const qc = useQueryClient();
  const { data: users = [] } = useKnownUsers();
  const { data: vaultFiles = [] } = useSharedFiles({ serverId: server.id });
  const chatChannel = server.channels.find((c) => c.type === 'text' && c.name === 'movie-night') || server.channels.find((c) => c.type === 'text');
  const { data: chatPages } = useChannelMessages(chatChannel?.id);

  const [sideTab, setSideTab] = useState<'chat' | 'queue' | null>('chat');
  const [vaultOpen, setVaultOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [pinTimestamp, setPinTimestamp] = useState(false);
  const [volume, setVolume] = useState(80);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [captionMenuOpen, setCaptionMenuOpen] = useState(false);
  const [subtitleSize, setSubtitleSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [subtitleColor, setSubtitleColor] = useState('#F5EBDD');
  const [launcherOpen, setLauncherOpen] = useState(!session);
  const [launchMode, setLaunchMode] = useState<'video' | 'music'>('video');
  const [customTitle, setCustomTitle] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [queueUrlInput, setQueueUrlInput] = useState('');
  const [draggingVideo, setDraggingVideo] = useState(false);
  const [showFriendBubbles, setShowFriendBubbles] = useState(true);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const resolvedVaultVideoUrl = useWatchPartyVaultUrl(session?.vaultFileId);
  const { floatingEmojis, addLocalReaction } = useWatchPartyReactions(voiceChannel.id);
  const { localDisplaySec, setLocalDisplaySec } = useWatchPartyClock(session, videoRef, audioRef);
  const ctrl = useWatchPartySession({
    server, voiceChannel, user, session, launchMode, localDisplaySec, chatChannel, qc,
    setWatchParty, setLauncherOpen, setLocalDisplaySec, setCaptionsEnabled, addLocalReaction, pushToast,
  });

  // A friend may start the screening while this client has the launcher open.
  useEffect(() => {
    if (session) setLauncherOpen(false);
  }, [session?.id]);

  useEffect(() => {
    const mediaEl: HTMLMediaElement | null = session?.mode === 'music' ? audioRef.current : videoRef.current;
    if (mediaEl) { mediaEl.volume = muted ? 0 : volume / 100; mediaEl.playbackRate = playbackRate; }
  }, [volume, muted, playbackRate, session?.mode]);

  const prefersReducedMotion = preferences.reduceMotion || (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const companionMessages = useMemo(() => (chatPages?.pages.flatMap((p) => p.messages) || []).slice(-35), [chatPages]);
  const timestampMarkers = useMemo(() => extractTimestampMarkers(companionMessages), [companionMessages]);
  const hostUser = session ? users.find((u) => u.id === session.hostUserId) : null;
  const duration = session?.durationSec || 6730;
  const progressPct = Math.min(100, Math.max(0, (localDisplaySec / duration) * 100));
  const vaultVideos = vaultFiles.filter((f) => f.kind === 'video' || f.kind === 'audio');
  const activeVideoSrc = resolvedVaultVideoUrl || session?.videoUrl || '';
  const friendBubbles = voiceParticipants.length > 0 ? voiceParticipants : (session?.viewerIds || []).map((id) => ({ userId: id, channelId: voiceChannel.id, muted: false, deafened: false, cameraOn: false, screenSharing: false, speaking: false }));

  const handleLaunchCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const url = customUrl.trim();
    if (!url) {
      ctrl.startNewSession(customTitle || (launchMode === 'music' ? 'Midnight Vinyl Sessions' : 'Neon Rain (2025)'), '', 'featured', undefined, undefined, launchMode);
      return;
    }
    const ytId = extractYouTubeId(url);
    if (ytId) ctrl.startNewSession(customTitle || 'YouTube Video', `https://www.youtube.com/embed/${ytId}?autoplay=1&enablejsapi=1`, 'youtube', undefined, undefined, launchMode);
    else {
      const isAudio = /\.(mp3|wav|ogg|m4a)(\?|$)/i.test(url) || launchMode === 'music';
      ctrl.startNewSession(customTitle || (isAudio ? 'Audio Stream' : 'Video Stream'), url, 'direct', undefined, undefined, isAudio ? 'music' : 'video');
    }
  };

  return (
    <section
      aria-label="Watch Party Theater"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDraggingVideo(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDraggingVideo(false); }}
      onDrop={(e) => { e.preventDefault(); setDraggingVideo(false); const f = e.dataTransfer.files?.[0]; if (f) void ctrl.uploadAndWatchFile(f, false); }}
      className="flex-1 min-w-0 bg-base border border-white/[0.08] rounded-[12px] flex flex-col h-full overflow-hidden relative"
    >
      {draggingVideo && (
        <div className="absolute inset-0 z-40 bg-base/95 border-2 border-dashed border-amber rounded-[12px] flex flex-col items-center justify-center gap-2 pointer-events-none">
          <Upload className="w-10 h-10 text-amber" />
          <p className="text-xl font-semibold text-cream">Drop a video or audio file</p>
          <p className="text-xs text-secondary">Supports .mp4, .webm, .mov, .mp3, and .wav</p>
        </div>
      )}

      <WatchPartyHeader
        title={session?.title || 'Watch party'} viewerCount={session?.viewerIds.length || 1}
        queueCount={session?.queue?.length || 0} showFriendBubbles={showFriendBubbles} sideTab={sideTab}
        onBack={onCloseTheater} onOpenSchedule={() => openModal({ type: 'server-events', serverId: server.id })}
        onToggleFaces={() => setShowFriendBubbles((v) => !v)} onOpenVault={() => setVaultOpen(true)}
        onToggleLauncher={() => setLauncherOpen((v) => !v)}
        onToggleQueue={() => setSideTab(sideTab === 'queue' ? null : 'queue')}
        onToggleChat={() => setSideTab(sideTab === 'chat' ? null : 'chat')}
      />

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <div ref={stageRef} className="flex-1 min-w-0 p-4 sm:p-6 flex flex-col justify-center relative overflow-y-auto">
          {launcherOpen || !session ? (
            <WatchPartySetup
              hasSession={Boolean(session)} launchMode={launchMode} customTitle={customTitle} customUrl={customUrl} vaultVideos={vaultVideos}
              onChangeMode={setLaunchMode} onChangeTitle={setCustomTitle} onChangeUrl={setCustomUrl} onClose={() => setLauncherOpen(false)}
              onStartFeatured={() => ctrl.startNewSession(launchMode === 'music' ? 'Midnight Vinyl Sessions' : 'Neon Rain (2025)', '', 'featured', undefined, undefined, launchMode)}
              onStartVaultFile={(vf) => ctrl.startNewSession(vf.name.replace(/\.[^.]+$/, ''), vf.fallbackUrl || '', 'local', vf.id, undefined, vf.kind === 'audio' ? 'music' : 'video')}
              onSubmitCustom={handleLaunchCustom} onUploadFile={(f) => void ctrl.uploadAndWatchFile(f, false)}
            />
          ) : (
            <div className="relative z-10 flex flex-col gap-3 max-w-5xl mx-auto w-full">
              <WatchPartyStage
                session={session} activeVideoSrc={activeVideoSrc} localDisplaySec={localDisplaySec}
                captionsEnabled={captionsEnabled} subtitleSize={subtitleSize} subtitleColor={subtitleColor}
                showFriendBubbles={showFriendBubbles} friendBubbles={friendBubbles} users={users}
                floatingEmojis={floatingEmojis} prefersReducedMotion={prefersReducedMotion} isHost={ctrl.isHost}
                videoRef={videoRef} audioRef={audioRef} onPlayNext={ctrl.handlePlayNextFromQueue}
                onUpdateDuration={(d) => ctrl.saveAndBroadcast({ ...session, durationSec: d })}
              />
              <WatchPartyControls
                session={session} hostUser={hostUser} isHost={ctrl.isHost} canControl={ctrl.canControl}
                localDisplaySec={localDisplaySec} duration={duration} progressPct={progressPct}
                timestampMarkers={timestampMarkers} muted={muted} volume={volume} playbackRate={playbackRate}
                captionsEnabled={captionsEnabled} captionMenuOpen={captionMenuOpen}
                subtitleSize={subtitleSize} subtitleColor={subtitleColor}
                onPlayPause={ctrl.handlePlayPause} onSeek={ctrl.handleSeek} onPlayNext={ctrl.handlePlayNextFromQueue}
                onToggleMute={() => setMuted((v) => !v)} onChangeVolume={(v) => { setMuted(false); setVolume(v); }}
                onChangePlaybackRate={setPlaybackRate} onToggleCaptionMenu={() => setCaptionMenuOpen((v) => !v)}
                onToggleCaptionsEnabled={setCaptionsEnabled} onChangeSubtitleSize={setSubtitleSize}
                onChangeSubtitleColor={setSubtitleColor} onUploadSubtitle={(e) => void ctrl.handleSubtitleUpload(e)}
                onFireReaction={ctrl.fireReaction} onToggleHostOnly={ctrl.toggleHostOnly}
                onFullscreen={() => stageRef.current?.requestFullscreen?.().catch(() => {})}
                onStopParty={() => { setWatchParty(voiceChannel.id, null); void api.persistWatchParty(voiceChannel.id, null); realtime.send('watch.stop', { channelId: voiceChannel.id }); onCloseTheater(); }}
              />
            </div>
          )}
        </div>

        {sideTab === 'chat' && chatChannel && (
          <WatchPartySideChat
            channelName={chatChannel.name} messages={companionMessages} users={users}
            chatDraft={chatDraft} pinTimestamp={pinTimestamp} localDisplaySec={localDisplaySec}
            onChangeDraft={setChatDraft} onTogglePinTimestamp={() => setPinTimestamp((v) => !v)} onSeek={ctrl.handleSeek}
            onSubmit={(e) => { e.preventDefault(); const t = chatDraft; setChatDraft(''); setPinTimestamp(false); void ctrl.sendCompanionChat(t, pinTimestamp); }}
          />
        )}
        {sideTab === 'queue' && session && (
          <WatchPartyQueueDrawer
            queue={session.queue || []} users={users} currentUserId={user?.id} isHost={ctrl.isHost} canControl={ctrl.canControl}
            queueUrlInput={queueUrlInput} onChangeUrlInput={setQueueUrlInput}
            onAddUrl={(e) => { e.preventDefault(); ctrl.addQueueUrl(queueUrlInput); setQueueUrlInput(''); }}
            onUploadFile={(f) => void ctrl.uploadAndWatchFile(f, true)} onDragEnd={ctrl.handleQueueDragEnd}
            onVote={ctrl.handleVoteQueue}
            onPlayNow={(q) => ctrl.startNewSession(q.title, q.videoUrl, q.sourceType, q.vaultFileId, (session.queue || []).filter((x) => x.id !== q.id), q.mediaMode || 'video')}
            onRemove={ctrl.handleRemoveQueueItem}
          />
        )}
      </div>

      <SharedFilesDrawer
        open={vaultOpen} channelId={voiceChannel.id} serverId={server.id} onClose={() => setVaultOpen(false)}
        onWatchFile={(f) => ctrl.startNewSession(f.name.replace(/\.[^.]+$/, ''), f.fallbackUrl || '', 'local', f.id, undefined, f.kind === 'audio' ? 'music' : 'video')}
      />
    </section>
  );
}

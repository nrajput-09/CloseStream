import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import { useKnownUsers, useSoundboardClips } from '../../hooks/useQueries';
import { can, Permission } from '../../lib/permissions';
import { rtcAdapter, type MediaDeviceOption, type RtcMediaError } from '../../lib/rtc/adapter';
import { useAppStore } from '../../store/useAppStore';
import type { Channel, Server, VoiceParticipant } from '../../types';
import SharedFilesDrawer from '../vault/SharedFilesDrawer';
import StageParticipantTile from './StageParticipantTile';
import { useCallRecorder, useMicLevel } from './useCallRecorder';
import { useVoiceActions } from './useVoiceActions';
import VoiceControlsBar from './VoiceControlsBar';
import VoiceHeader from './VoiceHeader';
import { AudioSettingsPopover, ScreenSharePopover, SoundboardPopover, VirtualBgPopover } from './VoicePopovers';
import VoiceStage from './VoiceStage';

const EMPTY_VOICE_PARTICIPANTS: VoiceParticipant[] = [];

export default function VoiceLoungeView({
  server,
  channel,
  localStream,
  screenStream,
  remoteStreams,
  mediaError,
  onRetryMedia,
  onLeave,
  onOpenWatchParty,
  onWatchVaultFile,
}: {
  server: Server;
  channel: Channel;
  localStream: MediaStream | null;
  screenStream: MediaStream | null;
  remoteStreams: Record<string, MediaStream>;
  mediaError: RtcMediaError | null;
  onRetryMedia: () => void;
  onLeave: () => void;
  onOpenWatchParty: () => void;
  onWatchVaultFile?: (file: { id: string; name: string; mimeType: string; url?: string }) => void;
}) {
  const user = useAppStore((s) => s.user);
  const connectionStatus = useAppStore((s) => s.connectionStatus);
  const preferences = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const micMuted = useAppStore((s) => s.micMuted);
  const deafened = useAppStore((s) => s.deafened);
  const cameraOn = useAppStore((s) => s.cameraOn);
  const screenSharing = useAppStore((s) => s.screenSharing);
  const localSpeaking = useAppStore((s) => s.localSpeaking);
  const pttActive = useAppStore((s) => s.pttActive);
  const participantVolumes = useAppStore((s) => s.participantVolumes);
  const locallyMutedUsers = useAppStore((s) => s.locallyMutedUsers);
  const activeRecordingByChannel = useAppStore((s) => s.activeRecordingByChannel);
  const setMicMuted = useAppStore((s) => s.setMicMuted);
  const setDeafened = useAppStore((s) => s.setDeafened);
  const setCameraOn = useAppStore((s) => s.setCameraOn);
  const setScreenSharing = useAppStore((s) => s.setScreenSharing);
  const setChannelRecorder = useAppStore((s) => s.setChannelRecorder);
  const setParticipantVolume = useAppStore((s) => s.setParticipantVolume);
  const toggleLocallyMutedUser = useAppStore((s) => s.toggleLocallyMutedUser);
  const upsertVoiceParticipant = useAppStore((s) => s.upsertVoiceParticipant);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const openModal = useAppStore((s) => s.openModal);
  const pushToast = useAppStore((s) => s.pushToast);

  const participantsRaw = useAppStore((s) => s.voiceParticipantsByChannel[channel.id]);
  const participants = participantsRaw ?? EMPTY_VOICE_PARTICIPANTS;
  const watchParty = useAppStore((s) => s.watchPartyByChannel[channel.id]);
  const { data: users = [] } = useKnownUsers();
  const { data: customSoundClips = [] } = useSoundboardClips(server.id);

  const [focusedUserId, setFocusedUserId] = useState<string | null>(null);
  const [openPopover, setOpenPopover] = useState<'none' | 'devices' | 'share' | 'soundboard' | 'bg'>('none');
  const [volumePopoverUserId, setVolumePopoverUserId] = useState<string | null>(null);
  const [soundboardVolume, setSoundboardVolume] = useState(80);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [shareWithAudio, setShareWithAudio] = useState(true);
  const [shareQuality, setShareQuality] = useState<'crisp' | 'smooth'>('crisp');
  const [devices, setDevices] = useState<MediaDeviceOption[]>([]);
  const stageVideoRef = useRef<HTMLVideoElement>(null);

  const isStageChannel = channel.type === 'stage';
  const canModerateStage = can(user, server, channel, Permission.MODERATE_MEMBERS);
  const canUseSoundboard = can(user, server, channel, Permission.USE_SOUNDBOARD);
  const activeRecorders = activeRecordingByChannel[channel.id] || [];

  const micLevel = useMicLevel(localStream);
  const { isRecording, recordingSec, toggleRecording } = useCallRecorder({
    user, channel, localStream, screenStream, setChannelRecorder, pushToast,
  });
  const actions = useVoiceActions({
    user, channel, participants, micMuted, deafened, cameraOn, screenSharing, localSpeaking,
    isStageChannel, canModerateStage, canUseSoundboard, preferences, soundboardVolume,
    shareWithAudio, shareQuality, setMicMuted, setDeafened, setCameraOn, setScreenSharing,
    upsertVoiceParticipant, updatePreferences, closePopover: () => setOpenPopover('none'), pushToast,
  });

  useEffect(() => {
    if (openPopover !== 'devices') return;
    rtcAdapter.listDevices().then(setDevices).catch(() => {});
  }, [openPopover]);

  const handleRequestPiP = async () => {
    const vid = stageVideoRef.current;
    if (!vid || !document.pictureInPictureEnabled) {
      pushToast({ title: 'Picture-in-Picture is unavailable here', tone: 'info' });
      return;
    }
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await vid.requestPictureInPicture();
    } catch {
      pushToast({ title: 'Could not open Picture-in-Picture', tone: 'warning' });
    }
  };

  const activeSharer = participants.find((p) => p.screenSharing);
  const stageUserId = focusedUserId || activeSharer?.userId || null;
  const { stageSpeakers, stageAudience } = useMemo(() => {
    if (!isStageChannel) return { stageSpeakers: participants, stageAudience: [] as VoiceParticipant[] };
    const speakers: VoiceParticipant[] = [];
    const audience: VoiceParticipant[] = [];
    participants.forEach((p) => (p.isStageSpeaker || p.userId === server.ownerId ? speakers : audience).push(p));
    return { stageSpeakers: speakers, stageAudience: audience };
  }, [isStageChannel, participants, server.ownerId]);

  const myParticipant = participants.find((p) => p.userId === user?.id);
  const qualityLabel =
    connectionStatus === 'connected'
      ? { text: 'HD', color: 'text-online' }
      : connectionStatus === 'reconnecting'
        ? { text: 'Reconnecting', color: 'text-amber' }
        : { text: 'Offline', color: 'text-dnd' };

  const renderTile = (vp: VoiceParticipant, allowPromote: boolean) => {
    const isMe = vp.userId === user?.id;
    const stream = isMe ? (screenSharing && screenStream ? screenStream : cameraOn && localStream ? localStream : null) : remoteStreams[vp.userId] || null;
    return (
      <StageParticipantTile
        key={vp.userId} vp={vp} member={users.find((u) => u.id === vp.userId)}
        isMe={isMe} stream={stream} deafened={deafened}
        virtualBgMode={preferences.virtualBg} customBgUrl={preferences.customBgUrl}
        vol={participantVolumes[vp.userId] ?? 100}
        remoteMutedLocally={Boolean(locallyMutedUsers[vp.userId])}
        isFocused={focusedUserId === vp.userId}
        volumePopoverOpen={volumePopoverUserId === vp.userId}
        isStageChannel={isStageChannel} canModerateStage={canModerateStage} allowPromote={allowPromote}
        onToggleVolumePopover={() => setVolumePopoverUserId(volumePopoverUserId === vp.userId ? null : vp.userId)}
        onSetVolume={(v) => setParticipantVolume(vp.userId, v)}
        onToggleLocalMute={() => toggleLocallyMutedUser(vp.userId)}
        onToggleFocus={() => setFocusedUserId(focusedUserId === vp.userId ? null : vp.userId)}
        onStageUpdate={(patch) => actions.updateStageParticipant(vp, patch)}
      />
    );
  };

  return (
    <section aria-label={`${channel.name} Voice Room`} className="flex-1 min-w-0 bg-panel border border-white/[0.07] rounded-[12px] flex flex-col h-full overflow-hidden relative">
      <VoiceHeader
        server={server} channel={channel} participantCount={participants.length}
        isStageChannel={isStageChannel} qualityLabel={qualityLabel}
        pushToTalk={preferences.pushToTalk} pushToTalkKey={preferences.pushToTalkKey}
        pttActive={pttActive} myParticipant={myParticipant} watchParty={watchParty}
        onOpenMobileDrawer={() => setMobileDrawerOpen(true)}
        onToggleRaiseHand={() => myParticipant && actions.emitMyState({ raisedHand: !myParticipant.raisedHand })}
        onOpenVault={() => setVaultOpen(true)} onOpenWatchParty={onOpenWatchParty}
      />

      {connectionStatus !== 'connected' && (
        <div className="mx-4 sm:mx-6 mt-3 rounded-[12px] bg-coral/12 border border-coral/35 px-4 py-2.5 flex items-center gap-2 text-xs text-cream">
          <WifiOff className="w-4 h-4 text-coral shrink-0" />
          <span>{connectionStatus === 'reconnecting' ? 'Connection dropped — reconnecting audio and video.' : 'You are offline. Audio and video will resume when you reconnect.'}</span>
        </div>
      )}

      {activeRecorders.length > 0 && (
        <div className="mx-4 sm:mx-6 mt-3 rounded-[12px] bg-dnd/12 border border-dnd/35 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-cream">
          <span className="flex items-center gap-2 font-medium">
            <span className="w-2 h-2 rounded-full bg-dnd" />
            Recording in progress ({activeRecorders.length}). Everyone in the room is notified.
          </span>
          {isRecording && <span className="font-mono text-dnd font-semibold">{Math.floor(recordingSec / 60)}:{String(recordingSec % 60).padStart(2, '0')}</span>}
        </div>
      )}

      {mediaError && (
        <div className="mx-4 sm:mx-6 mt-3 rounded-[12px] bg-amber/12 border border-amber/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-cream">
            <AlertTriangle className="w-4 h-4 text-amber shrink-0" />
            <span>{mediaError.message}</span>
          </div>
          <button type="button" onClick={onRetryMedia} className="px-3 py-1.5 rounded-[6px] bg-amber text-base text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-28 flex flex-col gap-5">
        {stageUserId && (() => {
          const isMe = stageUserId === user?.id;
          const liveStream = isMe ? (screenSharing && screenStream ? screenStream : cameraOn && localStream ? localStream : null) : remoteStreams[stageUserId] || null;
          return (
            <VoiceStage
              stageUserId={stageUserId}
              stageParticipant={participants.find((p) => p.userId === stageUserId)}
              stageUser={users.find((u) => u.id === stageUserId)}
              isMe={isMe} liveStream={liveStream} stageVideoRef={stageVideoRef}
              deafened={deafened} locallyMuted={Boolean(locallyMutedUsers[stageUserId])}
              volume={(participantVolumes[stageUserId] ?? 100) / 100}
              virtualBgMode={isMe && !screenSharing ? preferences.virtualBg : 'none'}
              customBgUrl={preferences.customBgUrl}
              onRequestPiP={() => void handleRequestPiP()}
              onExitFocus={() => setFocusedUserId(null)}
            />
          );
        })()}

        {isStageChannel ? (
          <>
            <div>
              <p className="text-xs font-medium text-amber mb-3">Speakers ({stageSpeakers.length})</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">{stageSpeakers.map((vp) => renderTile(vp, false))}</div>
            </div>
            <div>
              <p className="text-xs font-medium text-muted mb-3">Audience ({stageAudience.length})</p>
              {stageAudience.length === 0 ? <p className="text-[13px] text-muted">No one in the audience yet.</p> : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">{stageAudience.map((vp) => renderTile(vp, true))}</div>
              )}
            </div>
          </>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">{participants.map((vp) => renderTile(vp, false))}</div>
        )}
      </div>

      {openPopover === 'share' && (
        <ScreenSharePopover shareWithAudio={shareWithAudio} shareQuality={shareQuality} onChangeWithAudio={setShareWithAudio} onChangeQuality={setShareQuality} onStart={() => void actions.startScreenShare()} onClose={() => setOpenPopover('none')} />
      )}
      {openPopover === 'soundboard' && (
        <SoundboardPopover soundboardVolume={soundboardVolume} onChangeVolume={setSoundboardVolume} canUseSoundboard={canUseSoundboard} customSoundClips={customSoundClips} canManageServer={can(user, server, null, Permission.MANAGE_SERVER)} onTrigger={actions.triggerSoundboard} onOpenSettings={() => { setOpenPopover('none'); openModal({ type: 'server-settings', serverId: server.id, tab: 'emojis' }); }} onClose={() => setOpenPopover('none')} />
      )}
      {openPopover === 'bg' && (
        <VirtualBgPopover preferences={preferences} onUpdatePreferences={updatePreferences} onUploadCustomBg={actions.uploadCustomBg} onClose={() => setOpenPopover('none')} />
      )}
      {openPopover === 'devices' && (
        <AudioSettingsPopover preferences={preferences} micLevel={micLevel} audioInputs={devices.filter((d) => d.kind === 'audioinput')} videoInputs={devices.filter((d) => d.kind === 'videoinput')} onUpdatePreferences={updatePreferences} onClose={() => setOpenPopover('none')} />
      )}

      <VoiceControlsBar
        micMuted={micMuted} deafened={deafened} cameraOn={cameraOn} screenSharing={screenSharing}
        virtualBgActive={preferences.virtualBg !== 'none'} bgMenuOpen={openPopover === 'bg'}
        soundboardOpen={openPopover === 'soundboard'} isRecording={isRecording}
        onToggleMic={actions.toggleMic} onToggleDeafen={actions.toggleDeafen}
        onToggleCamera={() => void actions.toggleCamera()}
        onToggleScreenShare={() => (screenSharing ? actions.stopScreenShare() : setOpenPopover((v) => (v === 'share' ? 'none' : 'share')))}
        onToggleBgMenu={() => setOpenPopover((v) => (v === 'bg' ? 'none' : 'bg'))}
        onToggleSoundboard={() => setOpenPopover((v) => (v === 'soundboard' ? 'none' : 'soundboard'))}
        onToggleRecording={() => void toggleRecording()}
        onToggleDevices={() => setOpenPopover((v) => (v === 'devices' ? 'none' : 'devices'))}
        onLeave={onLeave}
      />

      <SharedFilesDrawer open={vaultOpen} channelId={channel.id} serverId={server.id} onClose={() => setVaultOpen(false)} onWatchFile={(f) => onWatchVaultFile?.({ id: f.id, name: f.name, mimeType: f.mimeType, url: f.fallbackUrl })} />
    </section>
  );
}

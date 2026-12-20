import { useCallback, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { X } from 'lucide-react';
import OnboardingTour from '../../components/OnboardingTour';
import { OfflineBanner } from '../../components/ui/Primitives';
import { useIdlePresence } from '../../hooks/useIdlePresence';
import {
  useDMConversations,
  useKnownUsers,
  useServers,
} from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { STITCH_ASSETS } from '../../lib/mock/seed';
import { realtime } from '../../lib/realtime';
import { extractYouTubeId } from '../../lib/sanitize';
import { applyThemeTokens } from '../../lib/theme';
import { useAppStore } from '../../store/useAppStore';
import type { Channel, Server, ServerEvent, WatchPartySession } from '../../types';
import ChannelSidebar from '../channels/ChannelSidebar';
import ChatView from '../chat/ChatView';
import DMSidebar from '../dms/DMSidebar';
import FriendsView from '../friends/FriendsView';
import MemberList from '../members/MemberList';
import ServerRail from '../servers/ServerRail';
import VoiceLoungeView from '../voice/VoiceLoungeView';
import WatchPartyTheater from '../watchparty/WatchPartyTheater';
import { AppModals } from './AppModals';
import { MiniCallBar } from './MiniCallBar';
import { useAppRealtime } from './useAppRealtime';
import { useAppSchedulers } from './useAppSchedulers';
import { useVoiceConnection } from './useVoiceConnection';

export default function AppLayout({ mode }: { mode: 'friends' | 'dm' | 'channel' }) {
  const { serverId, channelId, conversationId } = useParams();
  const navigate = useNavigate();

  const user = useAppStore((s) => s.user);
  const preferences = useAppStore((s) => s.preferences);
  const mobileDrawerOpen = useAppStore((s) => s.mobileDrawerOpen);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const memberListOpen = useAppStore((s) => s.memberListOpen);
  const activeVoiceChannelId = useAppStore((s) => s.activeVoiceChannelId);
  const activeVoiceServerId = useAppStore((s) => s.activeVoiceServerId);
  const voiceViewActive = useAppStore((s) => s.voiceViewActive);
  const watchTheaterOpen = useAppStore((s) => s.watchTheaterOpen);
  const setVoiceViewActive = useAppStore((s) => s.setVoiceViewActive);
  const setWatchTheaterOpen = useAppStore((s) => s.setWatchTheaterOpen);
  const setVoiceParticipantsMap = useAppStore((s) => s.setVoiceParticipantsMap);
  const setWatchParty = useAppStore((s) => s.setWatchParty);
  const pushToast = useAppStore((s) => s.pushToast);

  const { data: servers = [] } = useServers();
  const { data: dms = [] } = useDMConversations();
  const { data: users = [] } = useKnownUsers();

  useIdlePresence();

  const isQuietHours = useCallback(() => {
    if (!preferences.notifScheduleEnabled) return false;
    const h = new Date().getHours();
    const start = preferences.dndStartHour;
    const end = preferences.dndEndHour;
    if (start === end) return false;
    return start < end ? h >= start && h < end : h >= start || h < end;
  }, [preferences.notifScheduleEnabled, preferences.dndStartHour, preferences.dndEndHour]);

  useEffect(() => {
    applyThemeTokens(preferences.theme, preferences.customAccentHex, preferences.fontScale);
  }, [preferences.theme, preferences.customAccentHex, preferences.fontScale]);

  useEffect(() => {
    api.getVoiceMap().then((map) => setVoiceParticipantsMap(map)).catch(() => {});
    api.getWatchParty('ch-wc-voice-lounge').then((wp) => {
      if (wp) setWatchParty('ch-wc-voice-lounge', wp);
    }).catch(() => {});
  }, [setVoiceParticipantsMap, setWatchParty]);

  useAppSchedulers(isQuietHours);
  useAppRealtime(isQuietHours);

  const activeServer = servers.find((s) => s.id === serverId);
  const activeChannel = activeServer?.channels.find((c) => c.id === channelId);
  const activeDm = dms.find((d) => d.id === conversationId);
  const activeDmRecipient = activeDm
    ? users.find((u) => u.id === activeDm.participantIds.find((pid) => pid !== user?.id))
    : undefined;

  const voiceServer = servers.find((s) => s.id === activeVoiceServerId);
  const voiceChannel = voiceServer?.channels.find((c) => c.id === activeVoiceChannelId);

  const {
    localStream,
    screenStream,
    remoteStreams,
    mediaError,
    joinVoiceChannel,
    leaveVoiceChannel,
  } = useVoiceConnection(isQuietHours, voiceChannel);

  const startWatchPartyFromUrl = useCallback(
    (srv: Server, voiceCh: Channel, rawUrl: string, customTitle?: string) => {
      if (!user) return;
      const existing = useAppStore.getState().watchPartyByChannel[voiceCh.id];
      const ytId = extractYouTubeId(rawUrl);
      const videoUrl = ytId
        ? `https://www.youtube.com/embed/${ytId}?enablejsapi=1&rel=0`
        : rawUrl;
      const sourceType = ytId ? 'youtube' : rawUrl ? 'direct' : 'featured';
      const title =
        customTitle ||
        (ytId ? 'YouTube watch party' : rawUrl ? 'Stream screening' : 'Watch party');

      const session: WatchPartySession = {
        id: existing?.id || `wp-${voiceCh.id}`,
        channelId: voiceCh.id,
        serverId: srv.id,
        hostUserId: user.id,
        title,
        videoUrl,
        sourceType,
        posterUrl: existing?.posterUrl || STITCH_ASSETS.cinemaStill,
        isPlaying: true,
        positionSec: 0,
        durationSec: 0,
        seq: (existing?.seq || 0) + 1,
        updatedAtMs: Date.now(),
        hostOnlyControls: existing?.hostOnlyControls ?? false,
        viewerIds: Array.from(new Set([...(existing?.viewerIds || []), user.id])),
        queue: existing?.queue || [],
      };

      setWatchParty(voiceCh.id, session);
      realtime.send('watch.start', { channelId: voiceCh.id, session });
      void api.persistWatchParty(voiceCh.id, session);

      if (activeVoiceChannelId === voiceCh.id) {
        setVoiceViewActive(true);
        setWatchTheaterOpen(true);
        navigate(`/app/server/${srv.id}/channel/${voiceCh.id}`);
      } else {
        void joinVoiceChannel(srv, voiceCh, true);
      }
    },
    [user, activeVoiceChannelId, setWatchParty, setVoiceViewActive, setWatchTheaterOpen, navigate, joinVoiceChannel]
  );

  const handleJoinFeaturedWatchParty = (startUrl?: string) => {
    const srv = servers[0];
    const vCh = srv?.channels.find((c) => c.type === 'voice' || c.type === 'stage');
    if (!srv || !vCh) return;
    if (startUrl) startWatchPartyFromUrl(srv, vCh, startUrl);
    else void joinVoiceChannel(srv, vCh, true);
  };

  const handleWatchVaultFile = useCallback(
    (targetServer: Server | undefined, file: { id: string; name: string; mimeType: string; url?: string }) => {
      if (!user) return;
      const srv = targetServer || servers[0];
      const voiceCh = srv?.channels.find((c) => c.type === 'voice' || c.type === 'stage');
      if (!srv || !voiceCh) {
        pushToast({
          title: 'No voice channel found',
          description: 'Create a voice channel first to start a watch party.',
          tone: 'warning',
        });
        return;
      }

      const existing = useAppStore.getState().watchPartyByChannel[voiceCh.id];
      const cleanTitle = file.name.replace(/\.[^.]+$/, '') || 'Uploaded file';
      const isAudio = file.mimeType.startsWith('audio/');
      const session: WatchPartySession = {
        id: existing?.id || `wp-${voiceCh.id}`,
        channelId: voiceCh.id,
        serverId: srv.id,
        hostUserId: user.id,
        title: cleanTitle,
        videoUrl: file.url || '',
        sourceType: 'local',
        mode: isAudio ? 'music' : 'video',
        vaultFileId: file.id,
        posterUrl: existing?.posterUrl || STITCH_ASSETS.cinemaStill,
        isPlaying: true,
        positionSec: 0,
        durationSec: 0,
        seq: (existing?.seq || 0) + 1,
        updatedAtMs: Date.now(),
        hostOnlyControls: existing?.hostOnlyControls ?? false,
        viewerIds: Array.from(new Set([...(existing?.viewerIds || []), user.id])),
        queue: existing?.queue || [],
      };

      setWatchParty(voiceCh.id, session);
      realtime.send('watch.start', { channelId: voiceCh.id, session });
      void api.persistWatchParty(voiceCh.id, session);

      if (activeVoiceChannelId === voiceCh.id) {
        setVoiceViewActive(true);
        setWatchTheaterOpen(true);
        navigate(`/app/server/${srv.id}/channel/${voiceCh.id}`);
      } else {
        void joinVoiceChannel(srv, voiceCh, true);
      }

      pushToast({ title: `Loaded "${cleanTitle}" in ${voiceCh.name}`, tone: 'success' });
    },
    [user, servers, activeVoiceChannelId, pushToast, setWatchParty, setVoiceViewActive, setWatchTheaterOpen, navigate, joinVoiceChannel]
  );

  const handleLaunchScheduledEvent = useCallback(
    (srv: Server, ev: ServerEvent) => {
      const voiceCh = srv.channels.find((c) => c.type === 'voice' || c.type === 'stage');
      if (!voiceCh) {
        pushToast({ title: 'Create a voice channel first to start events', tone: 'warning' });
        return;
      }
      if (ev.videoUrl) startWatchPartyFromUrl(srv, voiceCh, ev.videoUrl, ev.title);
      else void joinVoiceChannel(srv, voiceCh, true);
    },
    [pushToast, startWatchPartyFromUrl, joinVoiceChannel]
  );

  const renderMainContent = () => {
    if (voiceViewActive && voiceServer && voiceChannel) {
      if (watchTheaterOpen) {
        return (
          <WatchPartyTheater
            server={voiceServer}
            voiceChannel={voiceChannel}
            onCloseTheater={() => setWatchTheaterOpen(false)}
          />
        );
      }
      return (
        <VoiceLoungeView
          server={voiceServer}
          channel={voiceChannel}
          localStream={localStream}
          screenStream={screenStream}
          remoteStreams={remoteStreams}
          mediaError={mediaError}
          onRetryMedia={() => void joinVoiceChannel(voiceServer, voiceChannel, false)}
          onLeave={leaveVoiceChannel}
          onOpenWatchParty={() => setWatchTheaterOpen(true)}
          onWatchVaultFile={(file) => handleWatchVaultFile(voiceServer, file)}
        />
      );
    }

    if (mode === 'friends') {
      return <FriendsView onJoinFeaturedWatchParty={() => handleJoinFeaturedWatchParty()} />;
    }

    if (mode === 'dm' && activeDm) {
      return (
        <ChatView
          channelId={activeDm.id}
          dmConversation={activeDm}
          dmRecipient={activeDmRecipient}
          onJoinDefaultVoice={(startUrl) => handleJoinFeaturedWatchParty(startUrl)}
          onWatchVaultFile={(file) => handleWatchVaultFile(servers[0], file)}
        />
      );
    }

    if (mode === 'channel' && activeServer && activeChannel) {
      if (activeChannel.type === 'voice' || activeChannel.type === 'stage') {
        return (
          <VoiceLoungeView
            server={activeServer}
            channel={activeChannel}
            localStream={localStream}
            screenStream={screenStream}
            remoteStreams={remoteStreams}
            mediaError={mediaError}
            onRetryMedia={() => void joinVoiceChannel(activeServer, activeChannel, false)}
            onLeave={leaveVoiceChannel}
            onOpenWatchParty={() => {
              if (activeVoiceChannelId !== activeChannel.id) {
                void joinVoiceChannel(activeServer, activeChannel, true);
              } else {
                setVoiceViewActive(true);
                setWatchTheaterOpen(true);
              }
            }}
            onWatchVaultFile={(file) => handleWatchVaultFile(activeServer, file)}
          />
        );
      }

      const defaultVoice = activeServer.channels.find(
        (c) => c.type === 'voice' || c.type === 'stage'
      );
      return (
        <ChatView
          channelId={activeChannel.id}
          server={activeServer}
          channel={activeChannel}
          onJoinDefaultVoice={
            defaultVoice
              ? (startUrl) => {
                  if (startUrl) startWatchPartyFromUrl(activeServer, defaultVoice, startUrl);
                  else void joinVoiceChannel(activeServer, defaultVoice, true);
                }
              : undefined
          }
          onWatchVaultFile={(file) => handleWatchVaultFile(activeServer, file)}
        />
      );
    }

    return <FriendsView onJoinFeaturedWatchParty={() => handleJoinFeaturedWatchParty()} />;
  };

  return (
    <div
      className={`h-screen w-screen overflow-hidden bg-base text-cream cinema-vignette flex flex-col ${
        preferences.reduceMotion ? 'reduce-motion' : ''
      }`}
    >
      <OfflineBanner />

      <div className="flex-1 min-h-0 p-2 sm:p-3 flex gap-2 sm:gap-3 relative">
        <div className="hidden lg:flex h-full shrink-0 bg-panel border border-white/[0.07] rounded-[12px] overflow-hidden">
          <ServerRail />
          {mode === 'channel' && activeServer ? (
            <ChannelSidebar
              server={activeServer}
              activeChannelId={activeChannel?.id}
              onJoinVoice={(ch) => void joinVoiceChannel(activeServer, ch, false)}
            />
          ) : (
            <DMSidebar />
          )}
        </div>

        {mobileDrawerOpen && (
          <div
            className="lg:hidden fixed inset-0 z-50 bg-black/75 flex"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileDrawerOpen(false);
            }}
          >
            <div className="h-full p-2 flex gap-2 bg-base border-r border-white/[0.08] max-w-[92vw]">
              <div className="flex h-full bg-panel border border-white/[0.07] rounded-[12px] overflow-hidden">
                <ServerRail />
                {mode === 'channel' && activeServer ? (
                  <ChannelSidebar
                    server={activeServer}
                    activeChannelId={activeChannel?.id}
                    onJoinVoice={(ch) => void joinVoiceChannel(activeServer, ch, false)}
                  />
                ) : (
                  <DMSidebar />
                )}
              </div>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close navigation drawer"
                className="self-start w-8 h-8 rounded-[6px] bg-raised text-cream flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 min-w-0 flex flex-col h-full relative">
          {renderMainContent()}
          {activeVoiceChannelId && voiceChannel && voiceServer && !voiceViewActive && (
            <MiniCallBar
              voiceServer={voiceServer}
              voiceChannel={voiceChannel}
              onLeave={leaveVoiceChannel}
            />
          )}
        </main>

        {mode === 'channel' && activeServer && memberListOpen && !voiceViewActive && (
          <div className="hidden xl:flex h-full">
            <MemberList server={activeServer} />
          </div>
        )}
      </div>

      <AppModals
        servers={servers}
        activeServer={activeServer}
        onJoinVoice={(srv, ch) => void joinVoiceChannel(srv, ch, false)}
        onLaunchEvent={handleLaunchScheduledEvent}
      />

      <OnboardingTour />
    </div>
  );
}

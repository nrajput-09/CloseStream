import { useAppStore } from '../../store/useAppStore';
import type { Channel, Server, ServerEvent } from '../../types';
import { CreateChannelModal, EditChannelModal } from '../channels/ChannelModals';
import SavedMessagesModal from '../chat/SavedMessagesModal';
import EventsCalendarModal from '../events/EventsCalendarModal';
import CreateOrJoinServerModal from '../servers/CreateOrJoinServerModal';
import InviteModal from '../servers/InviteModal';
import ServerSettingsModal from '../servers/ServerSettingsModal';
import QuickSwitcherModal from '../settings/QuickSwitcherModal';
import UserSettingsModal from '../settings/UserSettingsModal';
import { CreateGroupDMModal } from '../social/CreateGroupDMModal';
import { DiscoverServersModal } from '../social/DiscoverServersModal';
import { LeaderboardModal } from '../social/LeaderboardModal';
import { OnboardingGateModal } from '../social/OnboardingGateModal';
import { UserProfileModal } from '../social/UserProfileModal';

export function AppModals({
  servers,
  activeServer,
  onJoinVoice,
  onLaunchEvent,
}: {
  servers: Server[];
  activeServer?: Server;
  onJoinVoice: (srv: Server, ch: Channel) => void;
  onLaunchEvent: (srv: Server, ev: ServerEvent) => void;
}) {
  const activeModal = useAppStore((s) => s.activeModal);
  const closeModal = useAppStore((s) => s.closeModal);

  const eventModalServer =
    activeModal?.type === 'server-events'
      ? servers.find((s) => s.id === activeModal.serverId) || activeServer || servers[0]
      : undefined;

  return (
    <>
      {activeModal?.type === 'create-server' && (
        <CreateOrJoinServerModal open onClose={closeModal} />
      )}
      {activeModal?.type === 'invite' && (
        <InviteModal open serverId={activeModal.serverId} onClose={closeModal} />
      )}
      {activeModal?.type === 'create-channel' && (
        <CreateChannelModal
          open
          serverId={activeModal.serverId}
          defaultType={activeModal.defaultType}
          onClose={closeModal}
        />
      )}
      {activeModal?.type === 'edit-channel' && (
        <EditChannelModal
          open
          serverId={activeModal.serverId}
          channelId={activeModal.channelId}
          onClose={closeModal}
        />
      )}
      {activeModal?.type === 'server-settings' && (
        <ServerSettingsModal
          open
          serverId={activeModal.serverId}
          initialTab={activeModal.tab}
          onClose={closeModal}
        />
      )}
      {activeModal?.type === 'user-settings' && (
        <UserSettingsModal
          open
          initialTab={activeModal.tab}
          onClose={closeModal}
        />
      )}
      {activeModal?.type === 'quick-switcher' && (
        <QuickSwitcherModal
          open
          onClose={closeModal}
          onSelectVoice={(sid, cid) => {
            const srv = servers.find((s) => s.id === sid);
            const ch = srv?.channels.find((c) => c.id === cid);
            if (srv && ch) onJoinVoice(srv, ch);
          }}
        />
      )}
      {activeModal?.type === 'discover-servers' && (
        <DiscoverServersModal open onClose={closeModal} />
      )}
      {activeModal?.type === 'server-events' && eventModalServer && (
        <EventsCalendarModal
          open
          server={eventModalServer}
          onClose={closeModal}
          onLaunchScreening={(ev) => {
            closeModal();
            onLaunchEvent(eventModalServer, ev);
          }}
        />
      )}
      {activeModal?.type === 'leaderboard' && (
        <LeaderboardModal open serverId={activeModal.serverId} onClose={closeModal} />
      )}
      {activeModal?.type === 'saved-messages' && (
        <SavedMessagesModal open onClose={closeModal} />
      )}
      {activeModal?.type === 'create-group-dm' && (
        <CreateGroupDMModal open onClose={closeModal} />
      )}
      {activeModal?.type === 'user-profile' && (
        <UserProfileModal
          open
          userId={activeModal.userId}
          serverId={activeModal.serverId}
          onClose={closeModal}
        />
      )}
      {activeModal?.type === 'onboarding-gate' && (
        <OnboardingGateModal open serverId={activeModal.serverId} onClose={closeModal} />
      )}
    </>
  );
}

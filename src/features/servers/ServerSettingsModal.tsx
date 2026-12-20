import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Modal } from '../../components/ui/Primitives';
import { queryKeys, useKnownUsers, useServers, useSoundboardClips } from '../../hooks/useQueries';
import { can, Permission } from '../../lib/permissions';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';
import { AnalyticsTab } from './settings/AnalyticsTab';
import { AuditLogTab } from './settings/AuditLogTab';
import { AutomodTab } from './settings/AutomodTab';
import { EmojisSoundboardTab } from './settings/EmojisSoundboardTab';
import { MembersTab } from './settings/MembersTab';
import { ModerationTab } from './settings/ModerationTab';
import { OnboardingTab } from './settings/OnboardingTab';
import { OverviewTab } from './settings/OverviewTab';
import { RolesTab } from './settings/RolesTab';
import { WebhooksTab } from './settings/WebhooksTab';

type Tab =
  | 'overview'
  | 'roles'
  | 'members'
  | 'invites'
  | 'emojis'
  | 'onboarding'
  | 'moderation'
  | 'automod'
  | 'audit'
  | 'analytics'
  | 'webhooks';

export default function ServerSettingsModal({
  open,
  serverId,
  initialTab = 'overview',
  onClose,
}: {
  open: boolean;
  serverId: string;
  initialTab?: Tab;
  onClose: () => void;
}) {
  const { data: servers = [] } = useServers();
  const { data: users = [] } = useKnownUsers();
  const { data: soundClips = [] } = useSoundboardClips(serverId);
  const user = useAppStore((s) => s.user);
  const openModal = useAppStore((s) => s.openModal);
  const qc = useQueryClient();

  const server = servers.find((s) => s.id === serverId);
  const [tab, setTab] = useState<Tab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  if (!server) return null;

  const isOwner = server.ownerId === user?.id;
  const canManageServer = can(user, server, null, Permission.MANAGE_SERVER);
  const canManageRoles = can(user, server, null, Permission.MANAGE_ROLES);
  const canModerate = can(user, server, null, Permission.MODERATE_MEMBERS);
  const canViewAudit = can(user, server, null, Permission.VIEW_AUDIT_LOG);

  const syncAfterMutation = async () => {
    await qc.invalidateQueries({ queryKey: queryKeys.servers });
    await qc.invalidateQueries({ queryKey: queryKeys.publicServers });
    await qc.invalidateQueries({ queryKey: queryKeys.soundboard(server.id) });
    realtime.send('server.sync', { serverId: server.id });
  };

  const resolveUserName = (uid: string) =>
    users.find((u) => u.id === uid)?.displayName || uid;

  const visibleTabs: Array<{ id: Tab; label: string; show: boolean }> = [
    { id: 'overview', label: 'Overview', show: true },
    { id: 'roles', label: 'Roles', show: true },
    { id: 'members', label: 'Members', show: true },
    { id: 'invites', label: 'Invites', show: true },
    { id: 'emojis', label: 'Emojis & sound', show: true },
    { id: 'onboarding', label: 'Onboarding', show: canManageServer },
    { id: 'moderation', label: 'Moderation', show: canModerate },
    { id: 'automod', label: 'AutoMod', show: canManageServer },
    { id: 'audit', label: 'Audit log', show: canViewAudit },
    { id: 'analytics', label: 'Analytics', show: isOwner || canManageServer },
    { id: 'webhooks', label: 'Webhooks', show: canManageServer },
  ];

  return (
    <Modal open={open} title={`${server.name} settings`} onClose={onClose} maxWidthClass="max-w-3xl">
      <div className="flex flex-wrap gap-1.5 mb-5 border-b border-white/[0.07] pb-3">
        {visibleTabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-[6px] text-xs font-medium transition-colors cursor-pointer ${
                tab === t.id
                  ? 'bg-amber/12 text-amber'
                  : 'text-secondary hover:text-cream hover:bg-raised'
              }`}
            >
              {t.label}
            </button>
          ))}
      </div>

      {tab === 'overview' && (
        <OverviewTab
          server={server}
          isOwner={isOwner}
          canManageServer={canManageServer}
          syncAfterMutation={syncAfterMutation}
          onClose={onClose}
        />
      )}
      {tab === 'roles' && (
        <RolesTab
          server={server}
          canManageRoles={canManageRoles}
          syncAfterMutation={syncAfterMutation}
        />
      )}
      {tab === 'members' && (
        <MembersTab
          server={server}
          users={users}
          canManageRoles={canManageRoles}
          canManageServer={canManageServer}
          canModerate={canModerate}
          syncAfterMutation={syncAfterMutation}
        />
      )}
      {tab === 'invites' && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-secondary">
            Manage invite codes or create a new link for friends.
          </p>
          <button
            type="button"
            onClick={() => openModal({ type: 'invite', serverId: server.id })}
            className="self-start px-5 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            Manage invites
          </button>
        </div>
      )}
      {tab === 'emojis' && (
        <EmojisSoundboardTab
          server={server}
          soundClips={soundClips}
          canManageServer={canManageServer}
          syncAfterMutation={syncAfterMutation}
        />
      )}
      {tab === 'onboarding' && (
        <OnboardingTab server={server} syncAfterMutation={syncAfterMutation} />
      )}
      {tab === 'moderation' && (
        <ModerationTab
          server={server}
          resolveUserName={resolveUserName}
          syncAfterMutation={syncAfterMutation}
        />
      )}
      {tab === 'automod' && <AutomodTab serverId={server.id} />}
      {tab === 'audit' && (
        <AuditLogTab serverId={server.id} resolveUserName={resolveUserName} />
      )}
      {tab === 'analytics' && <AnalyticsTab serverId={server.id} />}
      {tab === 'webhooks' && <WebhooksTab server={server} />}
    </Modal>
  );
}

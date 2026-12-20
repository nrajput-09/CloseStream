import { Clock, UserMinus } from 'lucide-react';
import { Avatar } from '../../../components/ui/Primitives';
import { api } from '../../../lib/api';
import { useAppStore } from '../../../store/useAppStore';
import type { Server, User } from '../../../types';

export function MembersTab({
  server,
  users,
  canManageRoles,
  canManageServer,
  canModerate,
  syncAfterMutation,
}: {
  server: Server;
  users: User[];
  canManageRoles: boolean;
  canManageServer: boolean;
  canModerate: boolean;
  syncAfterMutation: () => Promise<void>;
}) {
  const user = useAppStore((s) => s.user);
  const pushToast = useAppStore((s) => s.pushToast);

  const toggleMemberRole = async (targetUserId: string, roleId: string, currentRoleIds: string[]) => {
    if (!canManageRoles) return;
    const has = currentRoleIds.includes(roleId);
    const next = has ? currentRoleIds.filter((r) => r !== roleId) : [...currentRoleIds, roleId];
    try {
      await api.assignMemberRoles(server.id, targetUserId, next);
      await syncAfterMutation();
    } catch {
      pushToast({ title: 'Could not update member roles', tone: 'error' });
    }
  };

  const handleKick = async (targetUserId: string) => {
    try {
      await api.removeMember(server.id, targetUserId);
      await syncAfterMutation();
      pushToast({ title: 'Member removed', tone: 'info' });
    } catch {
      pushToast({ title: 'Cannot remove member', tone: 'error' });
    }
  };

  const assignableRoles = server.roles.filter((r) => !r.isDefault && !r.isOwner);

  return (
    <div className="flex flex-col gap-2 max-h-[55vh] overflow-y-auto">
      {server.members.map((m) => {
        const memberUser = users.find((u) => u.id === m.userId);
        if (!memberUser) return null;
        const isTimedOut = Boolean(m.timeoutUntil && new Date(m.timeoutUntil).getTime() > Date.now());
        return (
          <div
            key={m.userId}
            className="rounded-[6px] bg-raised border border-white/[0.06] p-3 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <Avatar
                src={memberUser.avatarUrl}
                alt={memberUser.displayName}
                presence={memberUser.presence}
                sizeClass="w-9 h-9"
              />
              <div>
                <p className="text-sm font-medium text-cream">
                  {m.nickname || memberUser.displayName}
                  {isTimedOut && <span className="ml-2 text-xs text-coral">Timed out</span>}
                </p>
                <p className="text-xs text-muted">@{memberUser.username}</p>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-1.5">
              {m.userId === server.ownerId && (
                <span className="text-xs font-medium text-amber mr-1">Owner</span>
              )}
              {assignableRoles.map((r) => {
                const active = m.roleIds.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={!canManageRoles}
                    onClick={() => void toggleMemberRole(m.userId, r.id, m.roleIds)}
                    className={`px-2.5 py-1 rounded-[6px] text-xs border transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber/15 border-amber/40 text-amber'
                        : 'bg-base border-white/[0.07] text-muted hover:text-cream'
                    }`}
                  >
                    {r.name}
                  </button>
                );
              })}
              {canModerate && m.userId !== server.ownerId && m.userId !== user?.id && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.timeoutMember(server.id, m.userId, isTimedOut ? 0 : 15, 'Moderator timeout');
                    await syncAfterMutation();
                    pushToast({
                      title: isTimedOut ? 'Timeout cleared' : 'Timed out for 15 minutes',
                      tone: 'info',
                    });
                  }}
                  title={isTimedOut ? 'Clear timeout' : 'Timeout 15m'}
                  className="p-1.5 rounded-[6px] hover:bg-amber/15 text-muted hover:text-amber cursor-pointer"
                >
                  <Clock className="w-4 h-4" />
                </button>
              )}
              {canManageServer && m.userId !== server.ownerId && m.userId !== user?.id && (
                <button
                  type="button"
                  onClick={() => void handleKick(m.userId)}
                  title="Remove member"
                  className="p-1.5 rounded-[6px] hover:bg-dnd/15 text-muted hover:text-dnd cursor-pointer"
                >
                  <UserMinus className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

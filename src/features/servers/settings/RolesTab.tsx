import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../../../lib/api';
import { ALL_PERMISSIONS, Permission, PERMISSION_METADATA } from '../../../lib/permissions';
import { useAppStore } from '../../../store/useAppStore';
import type { Server } from '../../../types';

export function RolesTab({
  server,
  canManageRoles,
  syncAfterMutation,
}: {
  server: Server;
  canManageRoles: boolean;
  syncAfterMutation: () => Promise<void>;
}) {
  const pushToast = useAppStore((s) => s.pushToast);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleColor, setNewRoleColor] = useState('#FFB347');

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    try {
      await api.createRole(server.id, {
        name: newRoleName.trim(),
        color: newRoleColor,
        permissions: Permission.VIEW_CHANNEL | Permission.SEND_MESSAGES | Permission.CONNECT_VOICE,
      });
      setNewRoleName('');
      await syncAfterMutation();
      pushToast({ title: 'Role created', tone: 'success' });
    } catch {
      pushToast({ title: 'Could not create role', tone: 'error' });
    }
  };

  const togglePerm = async (roleId: string, currentBits: number, flag: number) => {
    if (!canManageRoles) return;
    const nextBits = (currentBits & flag) === flag ? currentBits & ~flag : currentBits | flag;
    try {
      await api.updateRole(server.id, roleId, { permissions: nextBits });
      await syncAfterMutation();
    } catch {
      pushToast({ title: 'Could not update role permissions', tone: 'error' });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {canManageRoles && (
        <form onSubmit={handleCreateRole} className="flex flex-wrap gap-2 items-center">
          <input
            type="text"
            value={newRoleName}
            onChange={(e) => setNewRoleName(e.target.value)}
            placeholder="New role name"
            className="flex-1 min-w-[160px] rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-xs text-cream focus:border-amber focus:outline-none"
          />
          <input
            type="color"
            aria-label="Role color"
            value={newRoleColor}
            onChange={(e) => setNewRoleColor(e.target.value)}
            className="w-9 h-9 rounded-[6px] bg-raised border border-white/[0.08] p-1 cursor-pointer"
          />
          <button
            type="submit"
            className="px-4 py-2 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
          >
            Add role
          </button>
        </form>
      )}

      <div className="flex flex-col gap-3 max-h-[50vh] overflow-y-auto pr-1">
        {server.roles.map((role) => (
          <div
            key={role.id}
            className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: role.color }} />
                <span className="text-sm font-medium text-cream">{role.name}</span>
              </div>
              {canManageRoles && !role.isDefault && !role.isOwner && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteRole(server.id, role.id);
                    await syncAfterMutation();
                  }}
                  className="text-muted hover:text-dnd p-1 cursor-pointer"
                  aria-label={`Delete ${role.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-2">
              {ALL_PERMISSIONS.map((perm) => {
                const checked = (role.permissions & perm) === perm;
                return (
                  <label
                    key={perm}
                    className="flex items-center gap-2 text-xs text-secondary cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      disabled={!canManageRoles || role.isOwner}
                      checked={checked}
                      onChange={() => void togglePerm(role.id, role.permissions, perm)}
                      className="accent-amber"
                    />
                    <span>{PERMISSION_METADATA[perm].label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

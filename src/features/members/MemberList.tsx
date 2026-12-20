import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, Shield, Sparkles, UserCircle2 } from 'lucide-react';
import { Avatar, presenceLabel } from '../../components/ui/Primitives';
import { useKnownUsers } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import type { Role, Server, User } from '../../types';

export default function MemberList({ server }: { server: Server }) {
  const { data: users = [] } = useKnownUsers();
  const currentUser = useAppStore((s) => s.user);
  const openModal = useAppStore((s) => s.openModal);
  const pushToast = useAppStore((s) => s.pushToast);
  const navigate = useNavigate();

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  interface MemberDetail {
    user: User;
    nickname?: string;
    roles: Role[];
    topRole: Role | undefined;
  }

  const memberDetails = server.members
    .map((m): MemberDetail | null => {
      const u = m.userId === currentUser?.id ? currentUser : users.find((x) => x.id === m.userId);
      if (!u) return null;
      const memberRoles = server.roles
        .filter((r) => m.roleIds.includes(r.id))
        .sort((a, b) => b.position - a.position);
      const topRole: Role | undefined = memberRoles[0];
      return { user: u, nickname: m.nickname, roles: memberRoles, topRole };
    })
    .filter((item): item is MemberDetail => item !== null);

  const onlineGroups = new Map<
    string,
    { title: string; order: number; items: MemberDetail[] }
  >();
  const offlineItems: MemberDetail[] = [];

  for (const item of memberDetails) {
    if (item.user.presence === 'offline') {
      offlineItems.push(item);
      continue;
    }
    const key = item.topRole ? item.topRole.id : 'online-members';
    const title = item.topRole ? item.topRole.name : 'Lounge Members';
    const order = item.topRole ? item.topRole.position : 0;
    const grp = onlineGroups.get(key) || { title, order, items: [] };
    grp.items.push(item);
    onlineGroups.set(key, grp);
  }

  const sortedGroups = Array.from(onlineGroups.values()).sort((a, b) => b.order - a.order);

  const startDm = async (recipientId: string) => {
    setSelectedMemberId(null);
    if (recipientId === currentUser?.id) return;
    try {
      const dm = await api.getOrCreateDM(recipientId);
      navigate(`/app/dm/${dm.id}`);
    } catch {
      pushToast({ title: 'Could not open DM', tone: 'error' });
    }
  };

  return (
    <aside
      aria-label="Crew Members"
      className="w-[248px] shrink-0 bg-panel border border-white/[0.07] rounded-[12px] p-3 overflow-y-auto flex flex-col gap-5"
    >
      {sortedGroups.map((group) => (
        <section key={group.title}>
          <h3 className="px-2 mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
            {group.title} — {group.items.length}
          </h3>
          <div className="flex flex-col gap-1">
            {group.items.map(({ user: member, nickname, roles, topRole }) => {
              const open = selectedMemberId === member.id;
              const displayLabel = nickname || member.displayName;
              const activity = member.richPresence || member.customStatus;
              return (
                <div key={member.id} className="relative">
                  <button
                    type="button"
                    onClick={() => setSelectedMemberId(open ? null : member.id)}
                    className="w-full rounded-[12px] px-2 py-1.5 hover:bg-raised flex items-center gap-2.5 text-left transition-colors cursor-pointer"
                  >
                    <Avatar
                      src={member.avatarUrl}
                      alt={displayLabel}
                      presence={member.presence}
                      sizeClass="w-8 h-8"
                      roundedClass="rounded-[6px]"
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className="text-sm font-medium truncate"
                        style={{ color: topRole?.color || '#F5EBDD' }}
                      >
                        {displayLabel}
                      </p>
                      {activity && (
                        <p className="text-xs text-muted truncate flex items-center gap-1">
                          {member.richPresence && <Sparkles className="w-2.5 h-2.5 text-coral shrink-0" />}
                          <span className="truncate">{activity}</span>
                        </p>
                      )}
                    </div>
                  </button>

                  {open && (
                    <div className="mt-1.5 mb-2 rounded-[12px] bg-raised/95 border border-white/[0.09] p-3 shadow-xl shadow-black/60 flex flex-col gap-2.5">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          src={member.avatarUrl}
                          alt={displayLabel}
                          presence={member.presence}
                          sizeClass="w-10 h-10"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-cream truncate">{displayLabel}</p>
                          <p className="text-xs text-muted">
                            @{member.username} · {presenceLabel(member.presence)}
                          </p>
                        </div>
                      </div>
                      {member.richPresence && (
                        <p className="text-xs text-coral bg-base/50 rounded-[6px] px-2.5 py-1.5 flex items-center gap-1.5">
                          <Sparkles className="w-3 h-3 shrink-0" />
                          <span className="truncate">{member.richPresence}</span>
                        </p>
                      )}
                      {member.customStatus && (
                        <p className="text-xs text-secondary bg-base/50 rounded-[6px] px-2.5 py-1.5">
                          {member.customStatus}
                        </p>
                      )}
                      {roles.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {roles.map((r) => (
                            <span
                              key={r.id}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-base/70 border border-white/[0.07] text-xs font-semibold"
                              style={{ color: r.color }}
                            >
                              <Shield className="w-2.5 h-2.5" />
                              {r.name}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMemberId(null);
                            openModal({ type: 'user-profile', userId: member.id, serverId: server.id });
                          }}
                          className="w-full py-1.5 rounded-full bg-base/70 hover:bg-high border border-white/[0.08] text-cream text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <UserCircle2 className="w-3.5 h-3.5 text-amber" /> View Profile
                        </button>
                        {member.id !== currentUser?.id && (
                          <button
                            type="button"
                            onClick={() => startDm(member.id)}
                            className="w-full py-1.5 rounded-full bg-amber text-base text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" /> Message
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {offlineItems.length > 0 && (
        <section>
          <h3 className="px-2 mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
            Offline — {offlineItems.length}
          </h3>
          <div className="flex flex-col gap-1 opacity-65">
            {offlineItems.map(({ user: member, nickname }) => (
              <button
                key={member.id}
                type="button"
                onClick={() => openModal({ type: 'user-profile', userId: member.id, serverId: server.id })}
                className="w-full rounded-[12px] px-2 py-1.5 hover:bg-raised flex items-center gap-2.5 text-left cursor-pointer"
              >
                <Avatar
                  src={member.avatarUrl}
                  alt={nickname || member.displayName}
                  presence="offline"
                  sizeClass="w-8 h-8"
                  roundedClass="rounded-[6px]"
                />
                <span className="text-sm text-secondary truncate">{nickname || member.displayName}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </aside>
  );
}

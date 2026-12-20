import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import { useAppStore } from '../../../store/useAppStore';
import type { ModerationReport, Server } from '../../../types';

export function ModerationTab({
  server,
  resolveUserName,
  syncAfterMutation,
}: {
  server: Server;
  resolveUserName: (uid: string) => string;
  syncAfterMutation: () => Promise<void>;
}) {
  const pushToast = useAppStore((s) => s.pushToast);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [banReason, setBanReason] = useState('Repeated rule violations');

  useEffect(() => {
    api.listReports(server.id).then(setReports).catch(() => {});
  }, [server.id]);

  return (
    <div className="flex flex-col gap-5 max-h-[58vh] overflow-y-auto pr-1">
      <div>
        <h4 className="text-sm font-medium text-cream mb-3">Reports ({reports.length})</h4>
        {reports.length === 0 ? (
          <p className="text-xs text-muted">No flagged messages right now.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-[12px] bg-raised border border-white/[0.07] p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-cream">
                    {resolveUserName(rep.targetUserId)} · <span className="text-coral">{rep.reason}</span>
                  </span>
                  <span className="text-xs text-amber">{rep.status}</span>
                </div>
                <p className="text-xs text-secondary bg-base rounded-[6px] px-3 py-2">
                  &ldquo;{rep.messagePreview}&rdquo;
                </p>
                {rep.status === 'open' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.timeoutMember(server.id, rep.targetUserId, 15, rep.reason);
                        const updated = await api.resolveReport(rep.id, 'resolved');
                        setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
                        await syncAfterMutation();
                      }}
                      className="px-3 py-1 rounded-[6px] bg-amber/15 text-amber text-xs font-medium cursor-pointer"
                    >
                      Timeout 15m
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.banMember(server.id, rep.targetUserId, banReason || rep.reason);
                        const updated = await api.resolveReport(rep.id, 'resolved');
                        setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
                        await syncAfterMutation();
                      }}
                      className="px-3 py-1 rounded-[6px] bg-dnd/15 text-dnd text-xs font-medium cursor-pointer"
                    >
                      Ban
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const updated = await api.resolveReport(rep.id, 'dismissed');
                        setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
                      }}
                      className="px-3 py-1 rounded-[6px] bg-base text-muted text-xs cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div>
        <div className="flex items-center justify-between gap-2 mb-3">
          <h4 className="text-sm font-medium text-cream">Banned ({(server.bans || []).length})</h4>
          <input
            type="text"
            value={banReason}
            onChange={(e) => setBanReason(e.target.value)}
            placeholder="Default ban reason"
            className="rounded-[6px] bg-raised border border-white/[0.08] px-3 py-1 text-xs text-cream"
          />
        </div>
        {(server.bans || []).length === 0 ? (
          <p className="text-xs text-muted">No banned members.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {(server.bans || []).map((b) => (
              <div
                key={b.userId}
                className="rounded-[6px] bg-raised border border-white/[0.07] px-3 py-2 flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-medium text-cream">{resolveUserName(b.userId)}</span>
                  <span className="text-muted"> · {b.reason}</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await api.unbanMember(server.id, b.userId);
                    await syncAfterMutation();
                    pushToast({ title: 'Member unbanned', tone: 'info' });
                  }}
                  className="px-3 py-1 rounded-[6px] bg-base hover:bg-high text-amber text-xs font-medium cursor-pointer"
                >
                  Unban
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

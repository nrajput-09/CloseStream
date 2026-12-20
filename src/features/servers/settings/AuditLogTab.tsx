import { useEffect, useMemo, useState } from 'react';
import { api } from '../../../lib/api';
import type { AuditLogEntry } from '../../../types';

export function AuditLogTab({
  serverId,
  resolveUserName,
}: {
  serverId: string;
  resolveUserName: (uid: string) => string;
}) {
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditFilter, setAuditFilter] = useState('ALL');

  useEffect(() => {
    api.getAuditLogs(serverId).then(setAuditLogs).catch(() => {});
  }, [serverId]);

  const filteredLogs = useMemo(() => {
    if (auditFilter === 'ALL') return auditLogs;
    return auditLogs.filter((l) => l.action === auditFilter);
  }, [auditLogs, auditFilter]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-cream">Audit log</span>
        <select
          value={auditFilter}
          onChange={(e) => setAuditFilter(e.target.value)}
          className="rounded-[6px] bg-raised border border-white/[0.08] px-3 py-1.5 text-xs text-cream"
        >
          <option value="ALL">All actions</option>
          {Array.from(new Set(auditLogs.map((l) => l.action))).map((act) => (
            <option key={act} value={act}>
              {act}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-2 max-h-[52vh] overflow-y-auto pr-1">
        {filteredLogs.length === 0 ? (
          <p className="text-xs text-muted py-6 text-center">No entries yet.</p>
        ) : (
          filteredLogs.map((entry) => (
            <div
              key={entry.id}
              className="rounded-[6px] bg-raised border border-white/[0.06] px-3 py-2.5 flex items-start justify-between gap-3 text-xs"
            >
              <div>
                <span className="font-medium text-amber">{resolveUserName(entry.actorId)}</span>
                <span className="ml-2 font-mono text-secondary">{entry.action}</span>
                <p className="text-secondary mt-0.5">{entry.details}</p>
              </div>
              <span className="text-xs font-mono text-muted shrink-0">
                {new Date(entry.createdAt).toLocaleString()}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from 'react';
import { api } from '../../../lib/api';
import type { ServerAnalyticsSnapshot } from '../../../lib/mock/backend';

export function AnalyticsTab({ serverId }: { serverId: string }) {
  const [analytics, setAnalytics] = useState<ServerAnalyticsSnapshot | null>(null);

  useEffect(() => {
    api.getServerAnalytics(serverId).then(setAnalytics).catch(() => {});
  }, [serverId]);

  if (!analytics) return <p className="text-xs text-muted">Loading analytics...</p>;

  const max = Math.max(1, ...analytics.messagesPerDay.map((d) => d.count));

  return (
    <div className="flex flex-col gap-4 max-h-[58vh] overflow-y-auto pr-1">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          ['Messages', analytics.totalMessages],
          ['Members', analytics.memberCount],
          ['Voice mins', analytics.estimatedVoiceMinutes],
          ['Watch parties', analytics.watchPartyCount],
        ].map(([label, val]) => (
          <div key={String(label)} className="rounded-[12px] bg-raised border border-white/[0.07] p-3">
            <p className="text-xs text-muted">{label}</p>
            <p className="text-xl font-semibold text-cream mt-0.5">{val}</p>
          </div>
        ))}
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4">
        <p className="text-sm font-medium text-cream mb-3">Messages this week</p>
        <div className="grid grid-cols-7 gap-2 items-end h-28">
          {analytics.messagesPerDay.map((d) => (
            <div key={d.day} className="flex flex-col items-center gap-1.5 h-full justify-end">
              <div
                className="w-full rounded-t-[6px] bg-amber/75"
                style={{ height: `${Math.max(10, Math.round((d.count / max) * 100))}%` }}
                title={`${d.day}: ${d.count} messages`}
              />
              <span className="text-xs text-muted">{d.day}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4">
        <p className="text-sm font-medium text-cream mb-3">Hourly activity</p>
        <div className="grid grid-cols-12 gap-1.5">
          {analytics.activityByHour.map((count, hr) => {
            const opacity = count === 0 ? 0.1 : Math.min(0.9, 0.2 + count * 0.18);
            return (
              <div
                key={hr}
                title={`${hr}:00 — ${count} messages`}
                className="h-7 rounded-[6px] flex items-center justify-center text-xs text-cream font-mono border border-white/[0.05]"
                style={{ backgroundColor: `rgba(255, 179, 71, ${opacity})` }}
              >
                {hr}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

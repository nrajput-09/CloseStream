import { useState } from 'react';
import { useServers } from '../../../hooks/useQueries';
import { useAppStore } from '../../../store/useAppStore';
import { requestDesktopNotificationPermission } from '../../notifications/notificationHelper';

export function NotificationsTab() {
  const preferences = useAppStore((s) => s.preferences);
  const updatePreferences = useAppStore((s) => s.updatePreferences);
  const pushToast = useAppStore((s) => s.pushToast);
  const { data: servers = [] } = useServers();
  const [notifPerm, setNotifPerm] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-cream">Desktop notifications</p>
          <p className="text-xs text-secondary">
            Permission: <span className="text-amber">{notifPerm}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            const granted = await requestDesktopNotificationPermission();
            setNotifPerm(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported');
            updatePreferences({ desktopNotifications: granted });
            pushToast({
              title: granted ? 'Desktop notifications enabled' : 'Permission not granted',
              tone: granted ? 'success' : 'warning',
            });
          }}
          className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
        >
          Enable alerts
        </button>
      </div>

      <label className="flex items-center justify-between rounded-[12px] bg-raised border border-white/[0.07] p-4 cursor-pointer">
        <div>
          <p className="text-sm font-medium text-cream">Sound effects</p>
          <p className="text-xs text-secondary">Short chimes when joining voice or getting mentions</p>
        </div>
        <input
          type="checkbox"
          checked={preferences.soundEffects}
          onChange={(e) => updatePreferences({ soundEffects: e.target.checked })}
          className="accent-amber"
        />
      </label>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-3">
        <label className="flex items-center justify-between cursor-pointer">
          <div>
            <p className="text-sm font-medium text-cream">Quiet hours</p>
            <p className="text-xs text-secondary">Silence alerts automatically overnight</p>
          </div>
          <input
            type="checkbox"
            checked={preferences.notifScheduleEnabled}
            onChange={(e) => updatePreferences({ notifScheduleEnabled: e.target.checked })}
            className="accent-amber"
          />
        </label>
        {preferences.notifScheduleEnabled && (
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-xs text-muted block mb-1">Start hour (0–23)</label>
              <input
                type="number"
                min={0}
                max={23}
                value={preferences.dndStartHour}
                onChange={(e) => updatePreferences({ dndStartHour: Number(e.target.value) })}
                className="w-full rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-cream"
              />
            </div>
            <div>
              <label className="text-xs text-muted block mb-1">End hour (0–23)</label>
              <input
                type="number"
                min={0}
                max={23}
                value={preferences.dndEndHour}
                onChange={(e) => updatePreferences({ dndEndHour: Number(e.target.value) })}
                className="w-full rounded-[6px] bg-base border border-white/[0.08] px-3 py-1.5 text-cream"
              />
            </div>
          </div>
        )}
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-2">
        <p className="text-sm font-medium text-cream mb-1">Server mutes</p>
        {servers.map((srv) => {
          const mutedUntil = preferences.mutedServers[srv.id];
          const isMuted = Boolean(mutedUntil && mutedUntil > Date.now());
          return (
            <div key={srv.id} className="flex items-center justify-between text-xs py-1">
              <span className="text-secondary">{srv.name}</span>
              <select
                value={isMuted ? 'muted' : 'active'}
                onChange={(e) => {
                  const next = { ...preferences.mutedServers };
                  next[srv.id] =
                    e.target.value === 'muted' ? Date.now() + 24 * 60 * 60 * 1000 : null;
                  updatePreferences({ mutedServers: next });
                }}
                className="rounded-[6px] bg-base border border-white/[0.08] px-2.5 py-1 text-xs text-cream"
              >
                <option value="active">All alerts</option>
                <option value="muted">Mute 24 hours</option>
              </select>
            </div>
          );
        })}
      </div>
    </div>
  );
}

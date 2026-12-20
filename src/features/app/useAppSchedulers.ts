import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../hooks/useQueries';
import { api } from '../../lib/api';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';
import { showDesktopNotification } from '../notifications/notificationHelper';

export function useAppSchedulers(isQuietHours: () => boolean) {
  const qc = useQueryClient();
  const user = useAppStore((s) => s.user);
  const preferences = useAppStore((s) => s.preferences);
  const pushToast = useAppStore((s) => s.pushToast);
  const notifiedEventsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user) return;
    const tick = async () => {
      try {
        const sent = await api.dispatchDueScheduledMessages();
        if (sent.length > 0) {
          for (const m of sent) {
            qc.invalidateQueries({ queryKey: queryKeys.messages(m.channelId) });
            realtime.send('message.create', { channelId: m.channelId, message: m });
          }
          qc.invalidateQueries({ queryKey: queryKeys.scheduled });
          pushToast({
            title: `Sent ${sent.length} scheduled message${sent.length > 1 ? 's' : ''}`,
            tone: 'info',
          });
        }

        const reminders = await api.listReminders();
        const now = Date.now();
        for (const r of reminders) {
          if (!r.fired && new Date(r.remindAt).getTime() <= now) {
            pushToast({ title: 'Reminder', description: r.preview, tone: 'info' });
            if (!isQuietHours() && preferences.desktopNotifications) {
              showDesktopNotification('CloseStream Reminder', r.preview);
            }
            await api.markReminderFired(r.id);
            qc.invalidateQueries({ queryKey: queryKeys.reminders });
          }
        }

        const events = await api.listEvents();
        for (const ev of events) {
          const msUntil = new Date(ev.startAt).getTime() - now;
          const rsvp = ev.rsvps[user.id];
          const interested = ev.createdBy === user.id || rsvp === 'going' || rsvp === 'maybe';
          if (
            interested &&
            msUntil > 0 &&
            msUntil <= 10 * 60_000 &&
            !notifiedEventsRef.current.has(ev.id)
          ) {
            notifiedEventsRef.current.add(ev.id);
            pushToast({
              title: `${ev.title} starts soon`,
              description: 'Screening begins in under 10 minutes.',
              tone: 'info',
            });
            if (!isQuietHours() && preferences.desktopNotifications) {
              showDesktopNotification('Movie night starting soon', ev.title);
            }
          }
        }
      } catch {
        // Ignore periodic scheduler failures
      }
    };

    void tick();
    const id = window.setInterval(() => void tick(), 15_000);
    return () => window.clearInterval(id);
  }, [user, qc, pushToast, isQuietHours, preferences.desktopNotifications]);
}

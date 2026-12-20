import { useEffect, useRef } from 'react';
import { api } from '../lib/api';
import { realtime } from '../lib/realtime';
import { useAppStore } from '../store/useAppStore';

const IDLE_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * Automatically sets presence to "idle" after 5 minutes of inactivity
 * and restores "online" when user interacts again (unless set to DND/offline).
 */
export function useIdlePresence(): void {
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const autoIdledRef = useRef(false);

  useEffect(() => {
    if (!user) return;
    let timer: number | null = null;

    const resetTimer = () => {
      if (autoIdledRef.current && user.presence === 'idle') {
        autoIdledRef.current = false;
        api
          .updateMe({ presence: 'online' })
          .then((updated) => {
            setUser(updated);
            realtime.send('presence.update', {
              userId: updated.id,
              presence: updated.presence,
              customStatus: updated.customStatus,
            });
          })
          .catch(() => {});
      }

      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (user.presence === 'online') {
          autoIdledRef.current = true;
          api
            .updateMe({ presence: 'idle' })
            .then((updated) => {
              setUser(updated);
              realtime.send('presence.update', {
                userId: updated.id,
                presence: updated.presence,
                customStatus: updated.customStatus,
              });
            })
            .catch(() => {});
        }
      }, IDLE_TIMEOUT_MS);
    };

    const events = ['mousemove', 'keydown', 'pointerdown', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user, setUser]);
}

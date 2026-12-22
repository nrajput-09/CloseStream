import { useEffect, useState } from 'react';
import { getBlobFromVault } from '../../lib/mediaVault';
import { realtime } from '../../lib/realtime';
import { computeSyncedPositionSec, shouldCorrectDrift } from '../../lib/watchSync';
import type { WatchPartySession } from '../../types';
import type { FloatingEmoji } from './watchPartyUtils';

export function useWatchPartyVaultUrl(vaultFileId?: string): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!vaultFileId) {
      setUrl(null);
      return;
    }
    setUrl(null);
    let created: string | null = null;
    let cancelled = false;
    getBlobFromVault(vaultFileId).then((blob) => {
      if (cancelled || !blob) return;
      created = URL.createObjectURL(blob);
      setUrl(created);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [vaultFileId]);

  return url;
}

export function useWatchPartyReactions(channelId: string) {
  const [floatingEmojis, setFloatingEmojis] = useState<FloatingEmoji[]>([]);

  useEffect(() => {
    const unsub = realtime.on('watch.react', ({ channelId: cid, emoji, id }) => {
      if (cid !== channelId) return;
      const item: FloatingEmoji = { id, emoji, leftPct: 14 + Math.random() * 72 };
      setFloatingEmojis((prev) => [...prev.slice(-14), item]);
      window.setTimeout(() => {
        setFloatingEmojis((prev) => prev.filter((x) => x.id !== id));
      }, 2200);
    });
    return unsub;
  }, [channelId]);

  const addLocalReaction = (emoji: string, id: string) => {
    const item: FloatingEmoji = { id, emoji, leftPct: 14 + Math.random() * 72 };
    setFloatingEmojis((prev) => [...prev.slice(-14), item]);
    window.setTimeout(() => {
      setFloatingEmojis((prev) => prev.filter((x) => x.id !== id));
    }, 2200);
  };

  return { floatingEmojis, addLocalReaction };
}

export function useWatchPartyClock(
  session: WatchPartySession | undefined,
  videoRef: React.RefObject<HTMLVideoElement | null>,
  audioRef: React.RefObject<HTMLAudioElement | null>
) {
  const [localDisplaySec, setLocalDisplaySec] = useState(session?.positionSec ?? 0);

  useEffect(() => {
    if (!session) return;
    setLocalDisplaySec(computeSyncedPositionSec(session));

    const timer = window.setInterval(() => {
      const targetSec = computeSyncedPositionSec(session);
      setLocalDisplaySec(targetSec);

      const mediaEl: HTMLMediaElement | null =
        session.mode === 'music' ? audioRef.current : videoRef.current;
      if (mediaEl && session.sourceType !== 'featured' && session.sourceType !== 'youtube') {
        if (session.isPlaying && mediaEl.paused) {
          mediaEl.play().catch(() => {});
        } else if (!session.isPlaying && !mediaEl.paused) {
          mediaEl.pause();
        }
        if (shouldCorrectDrift(mediaEl.currentTime, targetSec)) {
          mediaEl.currentTime = targetSec;
        }
      }
    }, 350);

    return () => window.clearInterval(timer);
  }, [session, videoRef, audioRef]);

  return { localDisplaySec, setLocalDisplaySec };
}

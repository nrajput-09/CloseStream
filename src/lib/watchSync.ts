import type { Message, WatchPartySession, WatchQueueItem } from '../types';

export function getQueueScore(item: Pick<WatchQueueItem, 'upvotes' | 'downvotes'>): number {
  return (item.upvotes?.length || 0) - (item.downvotes?.length || 0);
}

/**
 * Sorts Watch Party queue items by net vote score descending while preserving relative order on ties.
 */
export function sortQueueByVotes(queue: WatchQueueItem[]): WatchQueueItem[] {
  return [...queue].sort((a, b) => getQueueScore(b) - getQueueScore(a));
}

export function voteOnQueueItem(
  queue: WatchQueueItem[],
  itemId: string,
  userId: string,
  direction: 'up' | 'down'
): WatchQueueItem[] {
  const updated = queue.map((item) => {
    if (item.id !== itemId) return item;
    const up = new Set(item.upvotes || []);
    const down = new Set(item.downvotes || []);

    if (direction === 'up') {
      if (up.has(userId)) {
        up.delete(userId);
      } else {
        up.add(userId);
        down.delete(userId);
      }
    } else {
      if (down.has(userId)) {
        down.delete(userId);
      } else {
        down.add(userId);
        up.delete(userId);
      }
    }
    return {
      ...item,
      upvotes: Array.from(up),
      downvotes: Array.from(down),
    };
  });
  return sortQueueByVotes(updated);
}

export function computeSyncedPositionSec(
  session: Pick<WatchPartySession, 'isPlaying' | 'positionSec' | 'updatedAtMs' | 'durationSec'>,
  nowMs = Date.now()
): number {
  const elapsed = session.isPlaying ? Math.max(0, (nowMs - session.updatedAtMs) / 1000) : 0;
  const maxSec = session.durationSec > 0 ? session.durationSec : 99999;
  return Math.min(maxSec, Math.max(0, session.positionSec + elapsed));
}

export function shouldCorrectDrift(
  localSec: number,
  targetSec: number,
  thresholdSec = 0.5
): boolean {
  return Math.abs(localSec - targetSec) > thresholdSec;
}

export function extractTimestampMarkers(messages: Message[]): Array<{
  messageId: string;
  authorId: string;
  sec: number;
  preview: string;
}> {
  return messages
    .filter((m) => typeof m.watchTimestampSec === 'number' && Number.isFinite(m.watchTimestampSec))
    .map((m) => ({
      messageId: m.id,
      authorId: m.authorId,
      sec: m.watchTimestampSec as number,
      preview: m.content.slice(0, 80),
    }));
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterMs: number;
  remaining: number;
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, number[]>();

  check(key: string, maxRequests: number, windowMs: number, now = Date.now()): RateLimitDecision {
    const list = (this.buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (list.length >= maxRequests) {
      const oldest = list[0];
      const retryAfterMs = Math.max(0, windowMs - (now - oldest));
      this.buckets.set(key, list);
      return { allowed: false, retryAfterMs, remaining: 0 };
    }
    list.push(now);
    this.buckets.set(key, list);
    return { allowed: true, retryAfterMs: 0, remaining: maxRequests - list.length };
  }

  clear(key?: string): void {
    if (key) this.buckets.delete(key);
    else this.buckets.clear();
  }
}

export const clientRateLimiter = new SlidingWindowRateLimiter();

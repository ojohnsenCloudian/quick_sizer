/** Counts failures per key in a time window. In memory: one server process, and a restart clearing it is fine. */
export class Limiter {
  private hits = new Map<string, { count: number; since: number }>();
  private readonly max: number;
  private readonly windowMs: number;
  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  /** Milliseconds until `key` may try again, or 0 when it isn't blocked. */
  blockedFor(key: string): number {
    const h = this.hits.get(key);
    if (!h) return 0;
    const left = h.since + this.windowMs - Date.now();
    if (left <= 0) {
      this.hits.delete(key);
      return 0;
    }
    return h.count >= this.max ? left : 0;
  }

  fail(key: string) {
    const now = Date.now();
    const h = this.hits.get(key);
    if (!h || now - h.since > this.windowMs) this.hits.set(key, { count: 1, since: now });
    else h.count += 1;
    if (this.hits.size > 10_000) for (const [k, v] of this.hits) if (now - v.since > this.windowMs) this.hits.delete(k);
  }

  clear(key: string) {
    this.hits.delete(key);
  }
}

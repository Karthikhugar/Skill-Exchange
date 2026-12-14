const WINDOW_MS = 60_000;
const MAX_REQUESTS = 30;

interface RateEntry {
  timestamps: number[];
}

const store = new Map<string, RateEntry>();

export function checkVerifyRateLimit(key: string): {
  allowed: boolean;
  retryAfterSec: number;
} {
  const now = Date.now();
  const entry = store.get(key) ?? { timestamps: [] };
  const recent = entry.timestamps.filter((t) => now - t < WINDOW_MS);

  if (recent.length >= MAX_REQUESTS) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
    store.set(key, { timestamps: recent });
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  store.set(key, { timestamps: recent });

  // Prevent unbounded growth
  if (store.size > 2000) {
    for (const [k, v] of store.entries()) {
      if (v.timestamps.every((t) => now - t >= WINDOW_MS)) {
        store.delete(k);
      }
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

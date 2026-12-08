type CacheEntry<T> = {
  value: T;
  storedAt: number;
  expiresAt: number;
};

const DEFAULT_TTL_MS = 60_000;
const store = new Map<string, CacheEntry<unknown>>();

export function getMemoryCache<T>(key: string): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.value as T;
}

export function setMemoryCache<T>(key: string, value: T, ttlMs: number = DEFAULT_TTL_MS): T {
  const now = Date.now();
  store.set(key, {
    value,
    storedAt: now,
    expiresAt: now + Math.max(1_000, ttlMs),
  });
  return value;
}

export function invalidateMemoryCache(prefix?: string): void {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) {
      store.delete(key);
    }
  }
}

export type POSAttemptLockRecord = {
  tabId: string;
  idempotencyKey: string;
  scopeKey: string;
  updatedAt: number;
};

export type POSAttemptClaimResult =
  | { status: 'acquired'; available: true; record: POSAttemptLockRecord }
  | { status: 'conflict'; available: true; ownerTabId: string; idempotencyKey: string }
  | { status: 'unavailable'; available: false };

const DEFAULT_TTL_MS = 10 * 60 * 1000;

export function createPOSTabId(): string {
  return globalThis.crypto?.randomUUID?.() || `tab-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function getLockStorageKey(organizationId: string, userId: string, resource: string) {
  return `visualcorp-pos-attempt-lock-v1:${organizationId}:${userId}:${resource}`;
}

export function claimPOSAttemptLock(params: {
  storage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined;
  organizationId: string;
  userId: string;
  resource: string;
  tabId: string;
  idempotencyKey: string;
  now?: number;
  ttlMs?: number;
}): POSAttemptClaimResult {
  const { storage, organizationId, userId, resource, tabId, idempotencyKey } = params;
  if (!storage) return { status: 'unavailable', available: false };
  const now = params.now ?? Date.now();
  const ttlMs = params.ttlMs ?? DEFAULT_TTL_MS;
  const key = getLockStorageKey(organizationId, userId, resource);
  try {
    const raw = storage.getItem(key);
    if (raw) {
      const existing = JSON.parse(raw) as Partial<POSAttemptLockRecord>;
      const isFresh = typeof existing.updatedAt === 'number' && now - existing.updatedAt < ttlMs;
      if (isFresh && existing.tabId && existing.tabId !== tabId && existing.idempotencyKey) {
        return {
          status: 'conflict',
          available: true,
          ownerTabId: existing.tabId,
          idempotencyKey: existing.idempotencyKey,
        };
      }
    }
    const record: POSAttemptLockRecord = {
      tabId,
      idempotencyKey,
      scopeKey: `${organizationId}:${userId}:${resource}`,
      updatedAt: now,
    };
    storage.setItem(key, JSON.stringify(record));
    const verified = JSON.parse(storage.getItem(key) || 'null') as Partial<POSAttemptLockRecord> | null;
    if (!verified || verified.tabId !== tabId || verified.idempotencyKey !== idempotencyKey) {
      return {
        status: 'conflict',
        available: true,
        ownerTabId: String(verified?.tabId || 'unknown'),
        idempotencyKey: String(verified?.idempotencyKey || ''),
      };
    }
    return { status: 'acquired', available: true, record };
  } catch {
    return { status: 'unavailable', available: false };
  }
}

export function releasePOSAttemptLock(params: {
  storage: Pick<Storage, 'getItem' | 'removeItem'> | null | undefined;
  organizationId: string;
  userId: string;
  resource: string;
  tabId: string;
  idempotencyKey?: string;
}): boolean {
  const { storage, organizationId, userId, resource, tabId, idempotencyKey } = params;
  if (!storage) return false;
  const key = getLockStorageKey(organizationId, userId, resource);
  try {
    const raw = storage.getItem(key);
    if (!raw) return true;
    const existing = JSON.parse(raw) as Partial<POSAttemptLockRecord>;
    if (existing.tabId !== tabId) return false;
    if (idempotencyKey && existing.idempotencyKey && existing.idempotencyKey !== idempotencyKey) return false;
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export type POSAssetManifestEntry = {
  id: string;
  kind: string;
  title?: string;
  url?: string;
  fileName?: string;
  fileSize?: number;
};

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function buildPOSAttemptContentSignature(input: {
  snapshot: unknown;
  clientBriefHtml: string;
  assets: readonly POSAssetManifestEntry[];
}): string {
  const normalizedAssets = input.assets.map((asset) => ({
    id: String(asset.id || ''),
    kind: String(asset.kind || ''),
    title: String(asset.title || ''),
    url: String(asset.url || ''),
    fileName: String(asset.fileName || ''),
    fileSize: Number(asset.fileSize || 0),
  }));
  return stableStringify({
    snapshot: input.snapshot,
    clientBriefHtml: String(input.clientBriefHtml || ''),
    assets: normalizedAssets,
  });
}

export function classifyPOSAttemptFailure(input: {
  hadPriorUncertainAttempt: boolean;
  isDefinitiveSqlError: boolean;
}): 'allow-edit' | 'keep-recovery' {
  if (input.hadPriorUncertainAttempt) return 'keep-recovery';
  return input.isDefinitiveSqlError ? 'allow-edit' : 'keep-recovery';
}

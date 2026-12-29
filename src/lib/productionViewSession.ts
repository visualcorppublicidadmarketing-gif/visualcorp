/** Session-only view preferences. Job/step selection is deliberately excluded. */
export type ProductionViewIdentity = { organizationId: string | null | undefined; userId: string | null | undefined; pathname: string };
export type ProductionViewSnapshot = { search: string; scrollX: number; scrollY: number };

const ALLOWED = new Set(['filter', 'area', 'q', 'fecha', 'view', 'tab', 'alcance', 'instalacion', 'anchor', 'tipo', 'vencidos', 'qf']);
const PREFIX = 'visualcorp:production-view:v1';

export function productionViewKey(identity: ProductionViewIdentity): string | null {
  if (!identity.organizationId || !identity.userId || !identity.pathname) return null;
  return [PREFIX, identity.organizationId, identity.userId, identity.pathname].map(encodeURIComponent).join(':');
}

export function productionViewSearch(search: string): string {
  const input = new URLSearchParams(search);
  const result = new URLSearchParams();
  input.forEach((value, key) => { if (ALLOWED.has(key)) result.append(key, value); });
  return result.toString();
}

export function readProductionView(storage: Storage | null, key: string | null): ProductionViewSnapshot | null {
  if (!storage || !key) return null;
  try {
    const value: unknown = JSON.parse(storage.getItem(key) || 'null');
    if (!value || typeof value !== 'object') return null;
    const data = value as Partial<ProductionViewSnapshot>;
    if (typeof data.search !== 'string' || typeof data.scrollX !== 'number' || typeof data.scrollY !== 'number' || !Number.isFinite(data.scrollX) || !Number.isFinite(data.scrollY)) return null;
    return { search: productionViewSearch(data.search), scrollX: Math.max(0, data.scrollX), scrollY: Math.max(0, data.scrollY) };
  } catch { return null; }
}

export function writeProductionView(storage: Storage | null, key: string | null, snapshot: ProductionViewSnapshot): void {
  if (!storage || !key) return;
  try {
    storage.setItem(key, JSON.stringify({ search: productionViewSearch(snapshot.search), scrollX: Math.max(0, snapshot.scrollX), scrollY: Math.max(0, snapshot.scrollY) }));
  } catch { /* Storage may be unavailable or full. Navigation must still work. */ }
}

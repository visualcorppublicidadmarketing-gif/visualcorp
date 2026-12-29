export type QueueSortBy =
  | 'recent'
  | 'priority'
  | 'due_asc'
  | 'due_desc'
  | 'customer_asc'
  | 'title_asc'
  | 'code_desc';

export type QueueGroupBy =
  | 'none'
  | 'date'
  | 'customer'
  | 'area'
  | 'status'
  | 'lot';

export type QueueMediaFilter = 'all' | 'with_media' | 'without_media';
export type QueueDateFilter = 'all' | 'today' | 'overdue' | 'upcoming' | 'undated';
export type QueueLotFilter = 'all' | 'with_lots' | 'quality_check' | 'ready_for_delivery';

export interface QueueFilterState {
  query: string;
  sortBy: QueueSortBy;
  groupBy: QueueGroupBy;
  mediaFilter: QueueMediaFilter;
  dateFilter: QueueDateFilter;
  lotFilter: QueueLotFilter;
  customerFilter: string;
}

export const DEFAULT_QUEUE_FILTER_STATE: QueueFilterState = {
  query: '',
  sortBy: 'recent',
  groupBy: 'none',
  mediaFilter: 'all',
  dateFilter: 'all',
  lotFilter: 'all',
  customerFilter: 'all',
};

/** Decode only supported queue preferences from a shared link. */
export function parseQueueFilters(raw: string | null): QueueFilterState {
  if (!raw || raw.length > 2000) return { ...DEFAULT_QUEUE_FILTER_STATE };
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (!value || typeof value !== 'object') return { ...DEFAULT_QUEUE_FILTER_STATE };
    const oneOf = <T extends string>(candidate: unknown, allowed: readonly T[], fallback: T): T =>
      typeof candidate === 'string' && allowed.includes(candidate as T) ? candidate as T : fallback;
    return {
      query: typeof value.query === 'string' ? value.query.slice(0, 200) : '',
      customerFilter: typeof value.customerFilter === 'string' ? value.customerFilter.slice(0, 200) : 'all',
      sortBy: oneOf(value.sortBy, ['recent','priority','due_asc','due_desc','customer_asc','title_asc','code_desc'], 'recent'),
      groupBy: oneOf(value.groupBy, ['none','date','customer','lot','area','status'], 'none'),
      mediaFilter: oneOf(value.mediaFilter, ['all','with_media','without_media'], 'all'),
      dateFilter: oneOf(value.dateFilter, ['all','today','overdue','upcoming','undated'], 'all'),
      lotFilter: oneOf(value.lotFilter, ['all','with_lots','quality_check','ready_for_delivery'], 'all'),
    };
  } catch { return { ...DEFAULT_QUEUE_FILTER_STATE }; }
}

export interface QueryableQueueItem {
  id: string;
  code: string;
  title: string;
  shortTitle?: string | null;
  customer: string;
  customerPhone?: string | null;
  dueAt: string | null;
  dueKey: string;
  createdAt?: string | null;
  status: string;
  statusLabel: string;
  areaName?: string;
  stageName?: string;
  ownerLabel: string;
  overdue: boolean;
  priorityScore?: number;
  materialBlocked?: boolean;
  balanceDue?: boolean;
  artworkLabel?: string;
  artMaterialCode?: string | null;
  artStatus?: string | null;
  instructions?: string;
  thumbUrl?: string | null;
  mediaItems?: Array<{ fileName?: string; caption?: string; areaLabel?: string }>;
  lotStatus?: string | null;
  hasLots?: boolean;
}

export interface QueueItemGroup<T> {
  key: string;
  label: string;
  items: T[];
}

function normalizeSearch(value: string | null | undefined): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasAnyMedia(item: QueryableQueueItem): boolean {
  return Boolean(item.thumbUrl) || Boolean(item.mediaItems && item.mediaItems.length > 0);
}

/**
 * Multi-token smart search (AND matching) across order code, customer, phone,
 * work title / advisor short title, area, stage, assignee, instructions,
 * material code, attached image filenames, and operational keywords.
 */
export function matchesSmartQueueQuery(
  item: QueryableQueueItem,
  rawQuery: string,
): boolean {
  const normalizedQuery = normalizeSearch(rawQuery);
  if (!normalizedQuery) return true;

  const tokens = normalizedQuery.split(' ').filter(Boolean);
  if (!tokens.length) return true;

  const mediaText = (item.mediaItems || [])
    .map((m) => `${m.fileName || ''} ${m.caption || ''} ${m.areaLabel || ''}`)
    .join(' ');

  const keywords: string[] = [];
  if (item.overdue) keywords.push('vencido atrasado');
  if (!item.dueKey) keywords.push('sin fecha');
  if (item.materialBlocked) keywords.push('material falta bloqueado');
  if (item.balanceDue) keywords.push('saldo pendiente deuda');
  if (item.hasLots || item.lotStatus) keywords.push(`lote ${item.lotStatus || ''}`);
  if (hasAnyMedia(item)) keywords.push('imagen foto adjunto arte');
  if (item.artStatus === 'printed') keywords.push('rip impreso');

  const compactDimensions = String(item.title || '')
    .toLowerCase()
    .replace(/\s*[×x]\s*/g, 'x');

  const haystack = normalizeSearch(
    [
      item.code,
      item.customer,
      item.customerPhone,
      item.title,
      item.shortTitle,
      compactDimensions,
      item.stageName,
      item.areaName,
      item.ownerLabel,
      item.statusLabel,
      item.instructions,
      item.artworkLabel,
      item.artMaterialCode,
      mediaText,
      keywords.join(' '),
    ].join(' '),
  );

  const rawCode = normalizeSearch(item.code).replace(/-/g, '');

  return tokens.every((token) => {
    if (haystack.includes(token)) return true;
    const compactToken = token.replace(/-/g, '');
    if (compactToken.length >= 3 && rawCode.includes(compactToken)) return true;
    return false;
  });
}

function compareDates(a: string | null | undefined, b: string | null | undefined, direction: 1 | -1): number {
  const aTime = a ? Date.parse(a) : Number.NaN;
  const bTime = b ? Date.parse(b) : Number.NaN;
  const aValid = Number.isFinite(aTime);
  const bValid = Number.isFinite(bTime);
  if (aValid && bValid) return (aTime - bTime) * direction;
  if (aValid) return -1;
  if (bValid) return 1;
  return 0;
}

export function sortQueueItems<T extends QueryableQueueItem>(
  items: T[],
  sortBy: QueueSortBy,
): T[] {
  const copy = [...items];
  copy.sort((a, b) => {
    switch (sortBy) {
      case 'recent': {
        const createdCmp = compareDates(a.createdAt, b.createdAt, -1);
        if (createdCmp !== 0) return createdCmp;
        return (b.code || '').localeCompare(a.code || '', 'es');
      }
      case 'priority': {
        const diff = (b.priorityScore || 0) - (a.priorityScore || 0);
        if (diff !== 0) return diff;
        return compareDates(a.dueAt, b.dueAt, 1);
      }
      case 'due_asc': {
        const dueCmp = compareDates(a.dueAt, b.dueAt, 1);
        if (dueCmp !== 0) return dueCmp;
        return compareDates(a.createdAt, b.createdAt, -1);
      }
      case 'due_desc': {
        const dueCmp = compareDates(a.dueAt, b.dueAt, -1);
        if (dueCmp !== 0) return dueCmp;
        return compareDates(a.createdAt, b.createdAt, -1);
      }
      case 'customer_asc': {
        const cmp = (a.customer || '').localeCompare(b.customer || '', 'es');
        if (cmp !== 0) return cmp;
        return compareDates(a.createdAt, b.createdAt, -1);
      }
      case 'title_asc': {
        const aTitle = a.shortTitle || a.title || '';
        const bTitle = b.shortTitle || b.title || '';
        return aTitle.localeCompare(bTitle, 'es');
      }
      case 'code_desc':
        return (b.code || '').localeCompare(a.code || '', 'es');
      default:
        return 0;
    }
  });
  return copy;
}

const LOT_GROUP_LABELS: Record<string, string> = {
  quality_check: 'Control de calidad',
  ready_for_delivery: 'Lista para entrega',
  scheduled: 'Entrega programada',
  in_production: 'En producción por lotes',
  delivered: 'Entregado',
  installed: 'Instalado',
  no_lot: 'Sin lotes parciales',
};

function groupInfoForItem(
  item: QueryableQueueItem,
  groupBy: QueueGroupBy,
  todayKey: string,
): { key: string; label: string } {
  switch (groupBy) {
    case 'date':
      if (!item.dueKey) return { key: 'z-undated', label: 'Sin fecha programada' };
      if (item.overdue) return { key: 'a-overdue', label: 'Vencidos' };
      if (item.dueKey === todayKey) return { key: 'b-today', label: 'Hoy' };
      return { key: `c-${item.dueKey}`, label: item.dueKey };
    case 'customer': {
      const label = (item.customer || 'Cliente por consultar').trim();
      return { key: normalizeSearch(label) || 'zzz', label };
    }
    case 'area': {
      const label = (item.areaName || 'Sin área').trim();
      return { key: normalizeSearch(label) || 'zzz', label };
    }
    case 'status':
      return { key: item.status || 'zzz', label: item.statusLabel || item.status || 'Estado' };
    case 'lot': {
      const lotKey = item.lotStatus || (item.hasLots ? 'in_production' : 'no_lot');
      return { key: lotKey, label: LOT_GROUP_LABELS[lotKey] || lotKey };
    }
    default:
      return { key: 'all', label: 'Todos' };
  }
}

export function filterSortAndGroupQueueItems<T extends QueryableQueueItem>(
  items: T[],
  state: QueueFilterState,
  todayKey: string,
): { filtered: T[]; groups: QueueItemGroup<T>[] } {
  const filtered = items.filter((item) => {
    if (!matchesSmartQueueQuery(item, state.query)) return false;

    if (state.mediaFilter === 'with_media' && !hasAnyMedia(item)) return false;
    if (state.mediaFilter === 'without_media' && hasAnyMedia(item)) return false;

    if (state.dateFilter === 'today' && item.dueKey !== todayKey) return false;
    if (state.dateFilter === 'overdue' && !item.overdue) return false;
    if (state.dateFilter === 'upcoming' && (!item.dueKey || item.dueKey <= todayKey)) return false;
    if (state.dateFilter === 'undated' && Boolean(item.dueKey)) return false;

    if (state.lotFilter === 'with_lots' && !item.hasLots && !item.lotStatus) return false;
    if (state.lotFilter === 'quality_check' && item.lotStatus !== 'quality_check') return false;
    if (state.lotFilter === 'ready_for_delivery' && item.lotStatus !== 'ready_for_delivery') return false;

    if (
      state.customerFilter &&
      state.customerFilter !== 'all' &&
      normalizeSearch(item.customer) !== normalizeSearch(state.customerFilter)
    ) {
      return false;
    }

    return true;
  });

  const sorted = sortQueueItems(filtered, state.sortBy);

  if (state.groupBy === 'none') {
    return { filtered: sorted, groups: [] };
  }

  const map = new Map<string, QueueItemGroup<T>>();
  for (const item of sorted) {
    const info = groupInfoForItem(item, state.groupBy, todayKey);
    const existing = map.get(info.key);
    if (existing) {
      existing.items.push(item);
    } else {
      map.set(info.key, { key: info.key, label: info.label, items: [item] });
    }
  }

  const groups = Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key, 'es'));
  return { filtered: sorted, groups };
}

export function extractUniqueCustomers(items: QueryableQueueItem[]): string[] {
  const seen = new Map<string, string>();
  for (const item of items) {
    const name = (item.customer || '').trim();
    if (!name || name === 'Cliente por consultar') continue;
    const key = normalizeSearch(name);
    if (key && !seen.has(key)) seen.set(key, name);
  }
  return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, 'es'));
}

export function countActiveQueueFilters(state: QueueFilterState): number {
  let count = 0;
  if (state.query.trim()) count += 1;
  if (state.mediaFilter !== 'all') count += 1;
  if (state.dateFilter !== 'all') count += 1;
  if (state.lotFilter !== 'all') count += 1;
  if (state.customerFilter !== 'all') count += 1;
  if (state.sortBy !== 'recent') count += 1;
  if (state.groupBy !== 'none') count += 1;
  return count;
}

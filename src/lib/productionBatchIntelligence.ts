/**
 * Pure intelligence helpers for Visual Corp production batches, smart RIP/TIFF
 * filename generation, order-code extraction, and bottleneck detection.
 */

export interface SmartPrintFilenameInput {
  materialCode?: string | null;
  title?: string | null;
  batchName?: string | null;
  customer?: string | null;
  widthCm?: number | string | null;
  heightCm?: number | string | null;
  advisorName?: string | null;
  quantity?: number | string | null;
  orderCode?: string | null;
}

export interface BatchJobLike {
  id: string;
  code: string;
  customer?: string | null;
  areaName?: string | null;
  status?: string | null;
  overdue?: boolean;
  materialBlocked?: boolean;
}

export interface OrderBatchSummary {
  batchCode: string;
  customer: string;
  totalJobs: number;
  completedJobs: number;
  pendingJobs: number;
  readyForFinalStep: boolean;
  blockingAreas: string[];
  hasOverdue: boolean;
}

export interface AreaBottleneckSummary {
  areaName: string;
  activeCount: number;
  overdueCount: number;
  blockedCount: number;
  severity: 'critical' | 'warning' | 'healthy';
}

const COMPLETED_STATUSES = new Set([
  'done',
  'completed',
  'delivered',
  'ready',
  'cancelled',
  'canceled',
  'finalizado',
  'completado',
  'entregado',
]);

function normalizeToken(value: string): string {
  return value
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstWord(value: string): string {
  const cleaned = normalizeToken(value);
  return cleaned.split(' ')[0] || '';
}

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Maps a product or material description to the short alias used by Control/RIP.
 */
export function inferMaterialAlias(text: string): string {
  const normalized = stripDiacritics(String(text || '').toLowerCase());
  if (!normalized) return '';
  if (normalized.includes('vinil transparente')) return 'vinil_tr';
  if (normalized.includes('vinil reflectivo') || normalized.includes('reflectivo')) return 'reflectivo';
  if (normalized.includes('vinil mate')) return 'vinil_mate';
  if (normalized.includes('vinil')) return 'vinil';
  if (normalized.includes('microperforado') || /\bmicro\b/.test(normalized)) return 'micro';
  if (normalized.includes('op mate') || normalized.includes('lona mate')) return 'op';
  if (normalized.includes('lona ec') || normalized.includes('lona 13') || normalized.includes('lona premium') || /\blona\b/.test(normalized)) return 'ec';
  if (normalized.includes('traslucida')) return 'traslucida';
  if (normalized.includes('tela sintetica') || /\btela\b/.test(normalized)) return 'tela';
  if (normalized.includes('arenado')) return 'arenado';
  if (normalized.includes('backlight')) return 'backlight';
  if (normalized.includes('dtf')) return 'dtf';
  if (normalized.includes('sublim')) return 'subli';
  if (normalized.includes('laser')) return 'laser';
  return '';
}

function extractDimensionsFromText(text: string): { widthCm: string; heightCm: string } | null {
  const match = String(text || '').match(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*cm/i);
  if (!match) return null;
  return {
    widthCm: match[1].replace(',', '.').replace(/\.0+$/, ''),
    heightCm: match[2].replace(',', '.').replace(/\.0+$/, ''),
  };
}

function extractQuantityFromText(text: string): number | null {
  const match = String(text || '').match(/(\d+)\s*(?:pieza|piezas|unid|unidades|pza|pzas)\b/i);
  if (!match) return null;
  const qty = Number(match[1]);
  return Number.isFinite(qty) && qty > 0 ? Math.round(qty) : null;
}

/**
 * Generates a standardized print/TIFF filename:
 * `[material] [nombre] [ancho]x[alto] [asesor] ([cantidad]v) ([codigo])`
 */
export function buildSmartPrintFilename(input: SmartPrintFilenameInput): string {
  const rawTitle = normalizeToken(String(input.title || ''));
  const rawBatch = normalizeToken(String(input.batchName || ''));
  const rawCustomer = normalizeToken(String(input.customer || ''));
  const explicitMaterial = normalizeToken(String(input.materialCode || '')).toLowerCase();
  const material = explicitMaterial || inferMaterialAlias(rawTitle);

  const dims =
    input.widthCm && input.heightCm
      ? {
          widthCm: String(input.widthCm).replace(',', '.').replace(/\.0+$/, ''),
          heightCm: String(input.heightCm).replace(',', '.').replace(/\.0+$/, ''),
        }
      : extractDimensionsFromText(rawTitle);

  const rawQty = input.quantity !== undefined && input.quantity !== null && input.quantity !== ''
    ? Math.max(1, Math.round(Number(input.quantity) || 1))
    : extractQuantityFromText(rawTitle);

  const customerFirst = rawCustomer && !/^cliente por consultar$/i.test(rawCustomer) && !/^venta de mostrador$/i.test(rawCustomer)
    ? firstWord(rawCustomer)
    : '';

  const baseNameSource = rawBatch || rawTitle.split('·')[0]?.trim() || '';
  const cleanedNameParts: string[] = [];
  if (customerFirst && !stripDiacritics(baseNameSource.toLowerCase()).includes(stripDiacritics(customerFirst.toLowerCase()))) {
    cleanedNameParts.push(customerFirst);
  }
  if (baseNameSource) {
    cleanedNameParts.push(baseNameSource);
  }
  const jobLabel = normalizeToken(cleanedNameParts.join(' ')).toLowerCase();

  const advisorRaw = String(input.advisorName || '').trim();
  const advisorFirst =
    advisorRaw && !/^sin responsable$/i.test(advisorRaw) && !/^por asignar$/i.test(advisorRaw)
      ? firstWord(advisorRaw).toLowerCase()
      : '';

  const codeMatch = String(input.orderCode || '').trim();
  const orderCode = codeMatch ? codeMatch.toUpperCase() : '';

  const parts: string[] = [];
  if (material) parts.push(material);
  if (jobLabel) parts.push(jobLabel);
  if (dims) parts.push(`${dims.widthCm}x${dims.heightCm}`);
  if (advisorFirst) parts.push(advisorFirst);
  if (rawQty && rawQty > 0) parts.push(`(${rawQty}v)`);
  if (orderCode) parts.push(`(${orderCode})`);

  return normalizeToken(parts.join(' '));
}

/**
 * Extracts a Visual Corp order code (e.g. VC-261224-C83CB3) from a TIFF/print filename.
 */
export function extractOrderCodeFromPrintFilename(filename: string): string | null {
  const match = String(filename || '').match(/\(?\b(VC-\d{6}-[A-Z0-9]{4,8})\b\)?/i);
  return match ? match[1].toUpperCase() : null;
}

/**
 * Groups production jobs by order code to track multi-item batch completion
 * before final steps such as installation or dispatch.
 */
export function groupJobsIntoOrderBatches(jobs: readonly BatchJobLike[]): OrderBatchSummary[] {
  const groups = new Map<string, BatchJobLike[]>();
  for (const job of jobs) {
    const key = String(job.code || '').trim().toUpperCase();
    if (!key) continue;
    const list = groups.get(key) || [];
    list.push(job);
    groups.set(key, list);
  }

  const summaries: OrderBatchSummary[] = [];
  for (const [batchCode, items] of groups.entries()) {
    let completedJobs = 0;
    let hasOverdue = false;
    const areaSet = new Set<string>();
    const customer = String(items.find((i) => i.customer && i.customer.trim())?.customer || 'Cliente por consultar').trim();

    for (const item of items) {
      const normalizedStatus = String(item.status || '').trim().toLowerCase();
      const isDone = COMPLETED_STATUSES.has(normalizedStatus);
      if (isDone) {
        completedJobs += 1;
      } else {
        if (item.overdue) hasOverdue = true;
        const area = String(item.areaName || '').trim();
        if (area) areaSet.add(area);
      }
    }

    const totalJobs = items.length;
    const pendingJobs = Math.max(0, totalJobs - completedJobs);
    summaries.push({
      batchCode,
      customer,
      totalJobs,
      completedJobs,
      pendingJobs,
      readyForFinalStep: pendingJobs === 0,
      blockingAreas: [...areaSet],
      hasOverdue,
    });
  }

  return summaries.sort((a, b) => {
    if (a.hasOverdue !== b.hasOverdue) return a.hasOverdue ? -1 : 1;
    if (a.pendingJobs !== b.pendingJobs) return b.pendingJobs - a.pendingJobs;
    return b.totalJobs - a.totalJobs;
  });
}

/**
 * Analyzes open jobs by area to highlight production bottlenecks.
 */
export function analyzeProductionBottlenecks(jobs: readonly BatchJobLike[]): AreaBottleneckSummary[] {
  const byArea = new Map<string, { activeCount: number; overdueCount: number; blockedCount: number }>();

  for (const job of jobs) {
    const normalizedStatus = String(job.status || '').trim().toLowerCase();
    if (COMPLETED_STATUSES.has(normalizedStatus)) continue;
    const areaName = String(job.areaName || 'Sin área').trim() || 'Sin área';
    const current = byArea.get(areaName) || { activeCount: 0, overdueCount: 0, blockedCount: 0 };
    current.activeCount += 1;
    if (job.overdue) current.overdueCount += 1;
    if (job.materialBlocked) current.blockedCount += 1;
    byArea.set(areaName, current);
  }

  const results: AreaBottleneckSummary[] = [];
  for (const [areaName, counts] of byArea.entries()) {
    let severity: AreaBottleneckSummary['severity'] = 'healthy';
    if (counts.overdueCount >= 2 || counts.activeCount >= 8) {
      severity = 'critical';
    } else if (counts.overdueCount >= 1 || counts.blockedCount >= 1 || counts.activeCount >= 5) {
      severity = 'warning';
    }
    results.push({ areaName, ...counts, severity });
  }

  const rank = { critical: 0, warning: 1, healthy: 2 };
  return results.sort((a, b) => {
    if (rank[a.severity] !== rank[b.severity]) return rank[a.severity] - rank[b.severity];
    if (b.overdueCount !== a.overdueCount) return b.overdueCount - a.overdueCount;
    return b.activeCount - a.activeCount;
  });
}

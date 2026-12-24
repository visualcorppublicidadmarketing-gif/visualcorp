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

const MATERIAL_ALIAS_NORMALIZATION: Record<string, string> = {
  vinil_tr: 'vntr',
  vinil_transparente: 'vntr',
  vinil_mate: 'vnm',
  reflectivo: 'vnr',
  vinil_reflectivo: 'vnr',
  vinil: 'vn',
  traslucida: 'tr',
  arenado: 'aren',
  backlight: 'back',
  subli: 'sub',
  sublimacion: 'sub',
  laser: 'las',
};

const IGNORED_OWNER_LABELS = new Set([
  'sin responsable',
  'por asignar',
  'a mi cargo',
  'responsable asignado',
  'equipo',
]);

const REDUNDANT_TITLE_WORDS = [
  /\bdise[ñn]ar\s+y\s+preparar\s+arte\b/gi,
  /\bpreparar\s+arte\b/gi,
  /\btejido\s+\d+\s*[x×]\s*\d+\b/gi,
  /\b\d+(?:[.,]\d+)?\s*(?:oz|gr|g|mm|cm)\b/gi,
  /\blona\b/gi,
  /\bvinil\b/gi,
  /\badhesiv[oa]\b/gi,
  /\btransparente\b/gi,
  /\breflectiv[oa]\b/gi,
  /\bmicroperforad[oa]\b/gi,
  /\btrasl[uú]cid[oa]\b/gi,
  /\bpremium\b/gi,
  /\bbrillante\b/gi,
  /\bmate\b/gi,
  /\best[aá]ndar\b/gi,
  /\bec\b/gi,
  /\bop\b/gi,
  /\bsint[eé]tic[oa]\b/gi,
  /\btela\b/gi,
  /\barenad[oa]\b/gi,
  /\bbacklight\b/gi,
  /\(\s*\)/g,
];

/**
 * Extracts the short unique suffix from a Visual Corp order code:
 * `VC-261224-AB8F85` → `AB8F85`.
 */
export function formatShortOrderCode(orderCode: string | null | undefined): string {
  const raw = String(orderCode || '').trim().toUpperCase();
  if (!raw) return '';
  const vcMatch = raw.match(/^VC-\d{6}-([A-Z0-9]{4,8})$/);
  if (vcMatch) return vcMatch[1];
  return raw.replace(/^VC-/, '');
}

/**
 * Maps a product or material description to the short alias used by Control/RIP.
 */
export function inferMaterialAlias(text: string): string {
  const normalized = stripDiacritics(String(text || '').toLowerCase());
  if (!normalized) return '';
  if (normalized.includes('vinil transparente')) return 'vntr';
  if (normalized.includes('vinil reflectivo') || normalized.includes('reflectivo')) return 'vnr';
  if (normalized.includes('vinil mate')) return 'vnm';
  if (normalized.includes('vinil')) return 'vn';
  if (normalized.includes('microperforado') || /\bmicro\b/.test(normalized)) return 'micro';
  if (normalized.includes('op mate') || normalized.includes('lona mate')) return 'op';
  if (normalized.includes('lona ec') || normalized.includes('lona 13') || normalized.includes('lona premium') || /\blona\b/.test(normalized)) return 'ec';
  if (normalized.includes('traslucida')) return 'tr';
  if (normalized.includes('tela sintetica') || /\btela\b/.test(normalized)) return 'tela';
  if (normalized.includes('arenado')) return 'aren';
  if (normalized.includes('backlight')) return 'back';
  if (normalized.includes('dtf')) return 'dtf';
  if (normalized.includes('sublim')) return 'sub';
  if (normalized.includes('laser')) return 'las';
  return '';
}

function normalizeMaterialAlias(explicit: string, fallbackTitle: string): string {
  const cleaned = stripDiacritics(String(explicit || '').trim().toLowerCase());
  if (cleaned) return MATERIAL_ALIAS_NORMALIZATION[cleaned] || cleaned;
  return inferMaterialAlias(fallbackTitle);
}

function stripRedundantMaterialWords(text: string): string {
  let out = stripDiacritics(text.toLowerCase());
  for (const pattern of REDUNDANT_TITLE_WORDS) {
    out = out.replace(pattern, ' ');
  }
  return out
    .replace(/[()[\]:,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
 * Generates a short, standardized print/TIFF filename:
 * `[material] [nombre?] [ancho]x[alto] [asesora?] ([cantidad]v) ([CODIGO_CORTO])`
 * Example: `ec spiderman 100x100 vicky (1v) (AB8F85)`
 */
export function buildSmartPrintFilename(input: SmartPrintFilenameInput): string {
  const rawTitle = normalizeToken(String(input.title || ''));
  const rawBatch = normalizeToken(String(input.batchName || ''));
  const rawCustomer = normalizeToken(String(input.customer || ''));
  const material = normalizeMaterialAlias(String(input.materialCode || ''), rawTitle);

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
    ? stripDiacritics(firstWord(rawCustomer).toLowerCase())
    : '';

  let jobLabel = '';
  if (rawBatch) {
    const cleanedBatch = stripDiacritics(rawBatch.toLowerCase()).slice(0, 24).trim();
    if (customerFirst && !cleanedBatch.includes(customerFirst)) {
      jobLabel = `${cleanedBatch} ${customerFirst}`.slice(0, 32).trim();
    } else {
      jobLabel = cleanedBatch;
    }
  } else {
    const titleCore = rawTitle.split('·')[0]?.trim() || '';
    const strippedCore = material ? stripRedundantMaterialWords(titleCore) : stripDiacritics(titleCore.toLowerCase());
    if (strippedCore && !/^demo\b/.test(strippedCore)) {
      jobLabel = [customerFirst, strippedCore].filter(Boolean).join(' ').slice(0, 24).trim();
    } else if (customerFirst) {
      jobLabel = customerFirst;
    }
  }

  const advisorRaw = stripDiacritics(String(input.advisorName || '').trim().toLowerCase());
  const advisorFirst =
    advisorRaw && !IGNORED_OWNER_LABELS.has(advisorRaw)
      ? firstWord(advisorRaw)
      : '';

  const shortCode = formatShortOrderCode(input.orderCode);

  const parts: string[] = [];
  if (material) parts.push(material);
  if (jobLabel) parts.push(jobLabel);
  if (dims) parts.push(`${dims.widthCm}x${dims.heightCm}`);
  if (advisorFirst) parts.push(advisorFirst);
  if (rawQty && rawQty > 0) parts.push(`(${rawQty}v)`);
  if (shortCode) parts.push(`(${shortCode})`);

  return normalizeToken(parts.join(' '));
}

/**
 * Extracts a Visual Corp order code from a TIFF/print filename, supporting both
 * full codes (`VC-261224-C83CB3`) and short suffix codes (`(C83CB3)` or `#C83CB3`).
 */
export function extractOrderCodeFromPrintFilename(filename: string): string | null {
  const raw = String(filename || '');
  const fullMatch = raw.match(/\(?\b(VC-\d{6}-[A-Z0-9]{4,8})\b\)?/i);
  if (fullMatch) return fullMatch[1].toUpperCase();
  const shortParenMatch = raw.match(/\(([A-Z0-9]{6})\)(?:\.[a-z0-9]+)?$/i);
  if (shortParenMatch && /[A-Z]/i.test(shortParenMatch[1]) && /\d/.test(shortParenMatch[1])) {
    return shortParenMatch[1].toUpperCase();
  }
  const hashMatch = raw.match(/#([A-Z0-9]{6})\b/i);
  if (hashMatch && /[A-Z]/i.test(hashMatch[1]) && /\d/.test(hashMatch[1])) {
    return hashMatch[1].toUpperCase();
  }
  return null;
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

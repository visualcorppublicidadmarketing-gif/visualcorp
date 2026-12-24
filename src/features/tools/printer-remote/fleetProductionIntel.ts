export type ConsumableKind = 'roll' | 'ink';

export interface ConsumableCatalogItem {
  id?: string;
  kind: ConsumableKind;
  itemKey: string;
  label: string;
  unit: string;
  currentQty: number;
  minThreshold: number;
  rollWidthCm: number | null;
  unitCost: number;
  updatedAt?: string | null;
  isPersisted?: boolean;
}

export interface ArtQueueLike {
  id?: string;
  file_key?: string;
  fileKey?: string;
  file_name?: string;
  fileName?: string;
  job_title?: string;
  jobTitle?: string;
  material_code?: string;
  materialCode?: string;
  material_label?: string;
  materialLabel?: string;
  width_cm?: number | null;
  widthCm?: number | null;
  height_cm?: number | null;
  heightCm?: number | null;
  copies?: number | null;
  total_sqm?: number | null;
  totalSqm?: number | null;
  advisor_name?: string | null;
  advisorName?: string | null;
  designer_name?: string | null;
  designerName?: string | null;
  customer_name?: string | null;
  customerName?: string | null;
  customer_phone?: string | null;
  customerPhone?: string | null;
  order_code?: string | null;
  orderCode?: string | null;
  sale_total?: number | null;
  saleTotal?: number | null;
  queue_date?: string | null;
  queueDate?: string | null;
  detected_at?: string | null;
  detectedAt?: string | null;
  printed_at?: string | null;
  printedAt?: string | null;
  delivery_time_text?: string | null;
  deliveryTimeText?: string | null;
  finish_tags?: string[] | null;
  finishTags?: string[] | null;
  is_urgent?: boolean | null;
  isUrgent?: boolean | null;
  status?: string | null;
  kanban_column?: string | null;
  kanbanColumn?: string | null;
  scheduled_start_at?: string | null;
  scheduledStartAt?: string | null;
  thumb_path?: string | null;
  thumbPath?: string | null;
  tiff_meta?: {
    inkEstimate?: {
      totalMl?: number;
      mlPerSqm?: number;
      coveragePct?: number;
      channelsMl?: { c?: number; m?: number; y?: number; k?: number };
    };
  } | null;
  tiffMeta?: {
    inkEstimate?: {
      totalMl?: number;
      mlPerSqm?: number;
      coveragePct?: number;
      channelsMl?: { c?: number; m?: number; y?: number; k?: number };
    };
  } | null;
}

export interface FleetPrintSessionLike {
  material_code?: string | null;
  total_sqm?: number | null;
  elapsed_seconds?: number | null;
  effective_sqm_per_hour?: number | null;
  started_at?: string | null;
  completed_at?: string | null;
}

// Neutral initial catalog: physical widths match standard workshop rolls; unit costs stay 0 until configured by Admin
export const DEFAULT_CONSUMABLES_CATALOG: ConsumableCatalogItem[] = [
  { kind: 'roll', itemKey: 'EC', label: 'EC · Lona económica', unit: 'm²', currentQty: 0, minThreshold: 30, rollWidthCm: 320, unitCost: 0 },
  { kind: 'roll', itemKey: 'VN', label: 'VN · Vinil adhesivo', unit: 'm²', currentQty: 0, minThreshold: 20, rollWidthCm: 152, unitCost: 0 },
  { kind: 'roll', itemKey: 'VN_LAM', label: 'VN LAM · Vinil laminado', unit: 'm²', currentQty: 0, minThreshold: 15, rollWidthCm: 152, unitCost: 0 },
  { kind: 'roll', itemKey: 'LC', label: 'LC · Lona mesh / clara', unit: 'm²', currentQty: 0, minThreshold: 20, rollWidthCm: 320, unitCost: 0 },
  { kind: 'roll', itemKey: 'BL', label: 'BL · Backlit translúcida', unit: 'm²', currentQty: 0, minThreshold: 15, rollWidthCm: 320, unitCost: 0 },
  { kind: 'roll', itemKey: 'TL', label: 'TL · Tela / Lienzo / Canvas', unit: 'm²', currentQty: 0, minThreshold: 10, rollWidthCm: 152, unitCost: 0 },
  { kind: 'ink', itemKey: 'INK_C', label: 'Tinta Cian (C)', unit: 'ml', currentQty: 0, minThreshold: 250, rollWidthCm: null, unitCost: 0 },
  { kind: 'ink', itemKey: 'INK_M', label: 'Tinta Magenta (M)', unit: 'ml', currentQty: 0, minThreshold: 250, rollWidthCm: null, unitCost: 0 },
  { kind: 'ink', itemKey: 'INK_Y', label: 'Tinta Amarilla (Y)', unit: 'ml', currentQty: 0, minThreshold: 250, rollWidthCm: null, unitCost: 0 },
  { kind: 'ink', itemKey: 'INK_K', label: 'Tinta Negra (K)', unit: 'ml', currentQty: 0, minThreshold: 250, rollWidthCm: null, unitCost: 0 },
];

export function normalizeMaterialItemKey(rawCode?: string | null): string {
  const clean = String(rawCode || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (!clean) return 'EC';
  if (clean === 'VN LAM' || clean === 'VN_LAM' || clean === 'VNLAM') return 'VN_LAM';
  return clean;
}

export function defaultRollWidthForMaterial(rawCode?: string | null): number {
  const key = normalizeMaterialItemKey(rawCode);
  const hit = DEFAULT_CONSUMABLES_CATALOG.find((c) => c.kind === 'roll' && c.itemKey === key);
  return hit?.rollWidthCm || 160;
}

export interface RollOversizedItem {
  fileName: string;
  jobTitle: string;
  widthCm: number;
  heightCm: number;
  exceedsByCm: number;
}

export interface RollNestingPlan {
  code: string;
  itemKey: string;
  rollWidthCm: number;
  count: number;
  copies: number;
  artSqm: number;
  linearMeters: number;
  rollSqm: number;
  efficiencyPct: number;
  wastePct: number;
  shelfCount: number;
  oversizedItems: RollOversizedItem[];
}

export function computeItemSqm(item: ArtQueueLike): number {
  const direct = Number(item.total_sqm ?? item.totalSqm ?? 0);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const w = Number(item.width_cm ?? item.widthCm ?? 0);
  const h = Number(item.height_cm ?? item.heightCm ?? 0);
  const copies = Math.max(1, Number(item.copies) || 1);
  if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
    return (w * h * copies) / 10000;
  }
  return 0;
}

function packShelfOriented(
  pieces: Array<{ fileName: string; jobTitle: string; w: number; h: number }>,
  rollWidthCm: number,
) {
  const placed: Array<{ fileName: string; jobTitle: string; w: number; h: number; useW: number; useH: number }> = [];
  const oversized: RollOversizedItem[] = [];
  const shelves: Array<{ heightCm: number; remWidth: number; items: unknown[] }> = [];

  const oriented = pieces.map((p) => {
    const fitsNormal = p.w <= rollWidthCm;
    const fitsRotated = p.h <= rollWidthCm;
    if (!fitsNormal && !fitsRotated) {
      return { ...p, fits: false, useW: p.w, useH: p.h };
    }
    if (fitsNormal && fitsRotated) {
      const rot = p.w < p.h;
      return { ...p, fits: true, useW: rot ? p.h : p.w, useH: rot ? p.w : p.h };
    }
    return fitsNormal
      ? { ...p, fits: true, useW: p.w, useH: p.h }
      : { ...p, fits: true, useW: p.h, useH: p.w };
  });

  oriented.sort((a, b) => (b.useH - a.useH) || (b.useW - a.useW));

  for (const pc of oriented) {
    if (!pc.fits) {
      oversized.push({
        fileName: pc.fileName,
        jobTitle: pc.jobTitle,
        widthCm: pc.w,
        heightCm: pc.h,
        exceedsByCm: Number((Math.min(pc.w, pc.h) - rollWidthCm).toFixed(1)),
      });
      continue;
    }

    let bestShelf: { heightCm: number; remWidth: number; items: unknown[] } | null = null;
    let minRem = Infinity;
    for (const sh of shelves) {
      if (sh.remWidth >= pc.useW && pc.useW > 0) {
        const rem = sh.remWidth - pc.useW;
        if (rem < minRem) {
          minRem = rem;
          bestShelf = sh;
        }
      }
    }

    if (bestShelf) {
      bestShelf.items.push(pc);
      bestShelf.remWidth -= pc.useW;
      bestShelf.heightCm = Math.max(bestShelf.heightCm, pc.useH);
    } else {
      shelves.push({
        heightCm: pc.useH,
        remWidth: rollWidthCm - pc.useW,
        items: [pc],
      });
    }
    placed.push(pc);
  }

  const totalLengthCm = shelves.reduce((acc, s) => acc + s.heightCm, 0);
  return { totalLengthCm, shelves, placed, oversized };
}

export function computeRollNestingPlan(
  pendingItems: ArtQueueLike[],
  { rollWidthsByMaterial = {} as Record<string, number> } = {},
): RollNestingPlan[] {
  const list = (Array.isArray(pendingItems) ? pendingItems : []).filter(
    (it) => it?.status !== 'printed' && it?.status !== 'archived',
  );
  const byMat = new Map<string, ArtQueueLike[]>();

  for (const item of list) {
    const matKey = normalizeMaterialItemKey(item?.material_code ?? item?.materialCode ?? 'OTRO');
    if (!byMat.has(matKey)) byMat.set(matKey, []);
    byMat.get(matKey)!.push(item);
  }

  const plans: RollNestingPlan[] = [];
  for (const [matKey, matItems] of byMat.entries()) {
    const customWidth = Number(rollWidthsByMaterial?.[matKey] || rollWidthsByMaterial?.[matKey.replace(/_/g, ' ')]);
    const rollWidthCm = Number.isFinite(customWidth) && customWidth >= 30
      ? customWidth
      : defaultRollWidthForMaterial(matKey);

    const pieces: Array<{ fileName: string; jobTitle: string; w: number; h: number }> = [];
    let totalCopies = 0;
    let artSqm = 0;

    for (const it of matItems) {
      const copies = Math.max(1, Math.min(40, Number(it?.copies) || 1));
      totalCopies += copies;
      const w = Number(it?.width_cm ?? it?.widthCm ?? 0);
      const h = Number(it?.height_cm ?? it?.heightCm ?? 0);
      artSqm += computeItemSqm(it);

      if (w > 0 && h > 0) {
        const fn = String(it.file_name ?? it.fileName ?? 'Arte');
        const jt = String(it.job_title ?? it.jobTitle ?? fn);
        for (let c = 0; c < copies; c += 1) {
          pieces.push({ fileName: fn, jobTitle: jt, w, h });
        }
      }
    }

    const packed = packShelfOriented(pieces, rollWidthCm);
    const linearMeters = Number((packed.totalLengthCm / 100).toFixed(2));
    const rollSqm = Number(((rollWidthCm / 100) * linearMeters).toFixed(2));
    const packedSqm = packed.placed.reduce((acc, p) => acc + ((p.useW * p.useH) / 10000), 0);
    const efficiencyPct = rollSqm > 0 ? Math.min(100, Number(((packedSqm / rollSqm) * 100).toFixed(1))) : 0;
    const wastePct = rollSqm > 0 ? Math.max(0, Number((100 - efficiencyPct).toFixed(1))) : 0;

    plans.push({
      code: matKey.replace(/_/g, ' '),
      itemKey: matKey,
      rollWidthCm,
      count: matItems.length,
      copies: totalCopies,
      artSqm: Number(artSqm.toFixed(2)),
      linearMeters,
      rollSqm,
      efficiencyPct,
      wastePct,
      shelfCount: packed.shelves.length,
      oversizedItems: packed.oversized,
    });
  }

  return plans.sort((a, b) => (b.artSqm - a.artSqm) || (b.count - a.count));
}

function normalizeTitleFingerprint(item: ArtQueueLike): string {
  return String(item?.job_title ?? item?.jobTitle ?? item?.file_name ?? item?.fileName ?? '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/\b(vn|ec|lc|bl|tl|vinil|lona|adhesivo|laminado|urgente|\d+\s*v)\b/gi, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s*[x×]\s*\d+(?:[.,]\d+)?\b/gi, ' ')
    .replace(/[^a-z0-9]+/gi, ' ')
    .trim();
}

export function resolveArtItemKey(item: ArtQueueLike): string {
  return String(item?.id ?? item?.file_key ?? item?.fileKey ?? item?.file_name ?? item?.fileName ?? '').trim();
}

export interface DuplicateAlert {
  signature: string;
  pendingItem: ArtQueueLike;
  previousItem: ArtQueueLike;
  previousWasPrinted: boolean;
  reason: string;
}

export function detectPotentialDuplicates(
  items: ArtQueueLike[],
  { windowHours = 48, nowMs = Date.now() } = {},
): { alerts: DuplicateAlert[]; byItemKey: Record<string, DuplicateAlert> } {
  const list = Array.isArray(items) ? items : [];
  const windowMs = Math.max(1, Number(windowHours) || 48) * 3600_000;
  const bySignature = new Map<string, ArtQueueLike[]>();
  const byItemKey: Record<string, DuplicateAlert> = {};
  const alerts: DuplicateAlert[] = [];

  for (const item of list) {
    const titleFp = normalizeTitleFingerprint(item);
    if (!titleFp || titleFp.length < 3) continue;
    const mat = normalizeMaterialItemKey(item?.material_code ?? item?.materialCode ?? 'OTRO');
    const w = Math.round(Number(item?.width_cm ?? item?.widthCm ?? 0));
    const h = Math.round(Number(item?.height_cm ?? item?.heightCm ?? 0));
    const sig = `${titleFp}::${mat}::${w}x${h}`;
    if (!bySignature.has(sig)) bySignature.set(sig, []);
    bySignature.get(sig)!.push(item);
  }

  for (const [sig, group] of bySignature.entries()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => {
      const ta = Date.parse(String(a?.printed_at ?? a?.printedAt ?? a?.detected_at ?? a?.detectedAt ?? '')) || 0;
      const tb = Date.parse(String(b?.printed_at ?? b?.printedAt ?? b?.detected_at ?? b?.detectedAt ?? '')) || 0;
      return ta - tb;
    });
    for (let i = 0; i < sorted.length; i += 1) {
      const current = sorted[i];
      if (current?.status === 'printed') continue;
      const curTs = Date.parse(String(current?.detected_at ?? current?.detectedAt ?? '')) || nowMs;
      const match = sorted.slice(0, i).reverse().find((prev) => {
        const prevTs = Date.parse(String(prev?.printed_at ?? prev?.printedAt ?? prev?.detected_at ?? prev?.detectedAt ?? '')) || 0;
        return prevTs > 0 && Math.abs(curTs - prevTs) <= windowMs;
      }) || sorted.find((_, idx) => idx !== i);
      if (!match) continue;

      const key = resolveArtItemKey(current);
      const refIso = String(match?.printed_at ?? match?.printedAt ?? match?.detected_at ?? match?.detectedAt ?? '');
      const info: DuplicateAlert = {
        signature: sig,
        pendingItem: current,
        previousItem: match,
        previousWasPrinted: match?.status === 'printed',
        reason: match?.status === 'printed'
          ? `Impreso recientemente (${refIso.slice(0, 16).replace('T', ' ')})`
          : 'Duplicado activo en cola',
      };
      if (key) byItemKey[key] = info;
      alerts.push(info);
    }
  }

  return { alerts, byItemKey };
}

export interface JobProductionCostResult {
  hasConfiguredCosts: boolean;
  materialCost: number;
  inkCost: number;
  machineCost: number;
  totalCost: number;
  saleTotal: number | null;
  marginUsd: number | null;
  marginPct: number | null;
}

export function computeJobProductionCost(
  item: ArtQueueLike,
  {
    stockMap = {} as Record<string, { unitCost?: number; unit_cost?: number }>,
    machineHourlyCost = 0,
    elapsedSeconds = 0,
  } = {},
): JobProductionCostResult {
  const matKey = normalizeMaterialItemKey(item?.material_code ?? item?.materialCode ?? 'EC');
  const sqm = computeItemSqm(item);
  const matRow = stockMap[matKey] || stockMap[matKey.replace(/_/g, ' ')] || null;
  const matUnitCost = Number(matRow?.unitCost ?? matRow?.unit_cost ?? 0);
  const materialCost = sqm > 0 && matUnitCost > 0 ? sqm * matUnitCost : 0;

  const ink = item?.tiff_meta?.inkEstimate || item?.tiffMeta?.inkEstimate || null;
  const chMl = ink?.channelsMl || null;
  let inkCost = 0;
  let usedConfiguredInkCost = false;
  const getInkPrice = (k: string) => Number(stockMap[k]?.unitCost ?? stockMap[k]?.unit_cost ?? 0);
  const cPrice = getInkPrice('INK_C');
  const mPrice = getInkPrice('INK_M');
  const yPrice = getInkPrice('INK_Y');
  const kPrice = getInkPrice('INK_K');
  if (cPrice > 0 || mPrice > 0 || yPrice > 0 || kPrice > 0) {
    usedConfiguredInkCost = true;
    if (chMl) {
      inkCost = (Number(chMl.c || 0) * cPrice)
        + (Number(chMl.m || 0) * mPrice)
        + (Number(chMl.y || 0) * yPrice)
        + (Number(chMl.k || 0) * kPrice);
    } else if (Number(ink?.totalMl) > 0) {
      const avgPrice = (cPrice + mPrice + yPrice + kPrice) / 4;
      inkCost = Number(ink!.totalMl) * avgPrice;
    }
  }

  const hrCost = Number(machineHourlyCost || 0);
  const machineCost = elapsedSeconds > 0 && hrCost > 0 ? (elapsedSeconds / 3600) * hrCost : 0;
  const totalCost = materialCost + inkCost + machineCost;
  const hasConfiguredCosts = matUnitCost > 0 || usedConfiguredInkCost || hrCost > 0;
  const saleTotal = Number(item?.sale_total ?? item?.saleTotal ?? 0);
  const marginUsd = saleTotal > 0 && totalCost > 0 ? Number((saleTotal - totalCost).toFixed(2)) : null;
  const marginPct = saleTotal > 0 && totalCost > 0 ? Number((((saleTotal - totalCost) / saleTotal) * 100).toFixed(1)) : null;

  return {
    hasConfiguredCosts,
    materialCost: Number(materialCost.toFixed(2)),
    inkCost: Number(inkCost.toFixed(2)),
    machineCost: Number(machineCost.toFixed(2)),
    totalCost: Number(totalCost.toFixed(2)),
    saleTotal: saleTotal > 0 ? Number(saleTotal.toFixed(2)) : null,
    marginUsd,
    marginPct,
  };
}

export function buildWhatsAppReadyUrl(item: ArtQueueLike, { branchName = 'Visual Corp' } = {}) {
  const title = String(item?.job_title ?? item?.jobTitle ?? item?.file_name ?? item?.fileName ?? 'tu trabajo').trim();
  const mat = String(item?.material_code ?? item?.materialCode ?? '').toUpperCase().replace(/_/g, ' ');
  const w = item?.width_cm ?? item?.widthCm;
  const h = item?.height_cm ?? item?.heightCm;
  const dims = w && h ? ` (${w}×${h} cm)` : '';
  const orderCode = item?.order_code ?? item?.orderCode;
  const orderBit = orderCode ? ` · Orden #${orderCode}` : '';
  const customerName = item?.customer_name ?? item?.customerName;
  const customer = customerName ? ` para ${customerName}` : '';
  const advisorName = item?.advisor_name ?? item?.advisorName;
  const advisor = advisorName ? ` (${advisorName})` : '';
  const message = `Hola, te confirmamos desde ${branchName} que el trabajo "${title}"${customer}${orderBit}${mat ? ` [${mat}${dims}]` : dims} ya salió de impresión y está listo${advisor}.`;

  const digits = String(item?.customer_phone ?? item?.customerPhone ?? '').replace(/\D+/g, '');
  let waPhone = '';
  if (digits.length === 10 && digits.startsWith('09')) {
    waPhone = `593${digits.slice(1)}`;
  } else if (digits.length === 9) {
    waPhone = `593${digits}`;
  } else if (digits.length >= 10) {
    waPhone = digits;
  }

  return {
    message,
    hasPhone: Boolean(waPhone),
    waUrl: waPhone ? `https://wa.me/${waPhone}?text=${encodeURIComponent(message)}` : '',
  };
}

export function evaluateQuoteRollFit({
  widthCm,
  heightCm,
  serviceLabel = '',
}: {
  widthCm: number;
  heightCm: number;
  serviceLabel?: string;
}): { fitsSingleRoll: boolean; targetRollCm: number; requiresSplice: boolean; label: string } | null {
  const w = Number(widthCm || 0);
  const h = Number(heightCm || 0);
  if (!(w > 0 && h > 0)) return null;
  const lower = String(serviceLabel || '').toLowerCase();
  const isVinilLike = /(vinil|adhesiv|microperfor|laminad|canvas|lienzo|dtf|sublim)/.test(lower);
  const targetRollCm = isVinilLike ? 152 : 320;
  const minSide = Math.min(w, h);
  const fitsSingleRoll = minSide <= targetRollCm;
  if (fitsSingleRoll) {
    return {
      fitsSingleRoll: true,
      targetRollCm,
      requiresSplice: false,
      label: `Cabe en 1 sola pieza sin empalme (rollo estándar ${(targetRollCm / 100).toFixed(2)} m)`,
    };
  }
  return {
    fitsSingleRoll: false,
    targetRollCm,
    requiresSplice: true,
    label: `Medida supera ${(targetRollCm / 100).toFixed(2)} m en ambos lados: requiere empalme o panelado en taller`,
  };
}

export function compareSemverSimple(aRaw?: string | null, bRaw?: string | null): number {
  const parse = (v?: string | null) => String(v || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const a = parse(aRaw);
  const b = parse(bRaw);
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
  }
  return 0;
}

const DAY_NAMES_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MONTH_NAMES_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toLocalDateKey(dateInput: Date | string | null | undefined): string {
  if (!dateInput) return '';
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseDateKeyLocal(dateKey: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || '').trim());
  if (!m) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function addDaysDateKey(dateKey: string, deltaDays: number): string {
  const d = parseDateKeyLocal(dateKey);
  d.setDate(d.getDate() + Number(deltaDays || 0));
  return toLocalDateKey(d);
}

export function shiftMonthDateKey(anchorDateKey: string, deltaMonths: number): string {
  const base = parseDateKeyLocal(anchorDateKey);
  const first = new Date(base.getFullYear(), base.getMonth() + Number(deltaMonths || 0), 1);
  const maxDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(base.getDate(), maxDay));
  return toLocalDateKey(first);
}

export function buildWeekDates(anchorDateKey: string) {
  const base = parseDateKeyLocal(anchorDateKey);
  const dow = base.getDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const monday = new Date(base.getFullYear(), base.getMonth(), base.getDate() + diffToMon);
  const todayKey = toLocalDateKey(new Date());
  const out = [];
  for (let i = 0; i < 7; i += 1) {
    const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const key = toLocalDateKey(d);
    out.push({
      dateKey: key,
      shortDay: DAY_NAMES_SHORT[d.getDay()],
      dayNum: d.getDate(),
      monthShort: MONTH_NAMES_SHORT[d.getMonth()],
      year: d.getFullYear(),
      isToday: key === todayKey,
      label: `${DAY_NAMES_SHORT[d.getDay()]} ${d.getDate()} ${MONTH_NAMES_SHORT[d.getMonth()]}`,
    });
  }
  return out;
}

export function buildMonthDates(anchorDateKey: string) {
  const base = parseDateKeyLocal(anchorDateKey);
  const year = base.getFullYear();
  const month = base.getMonth();
  const firstOfMonth = new Date(year, month, 1);
  const lastOfMonth = new Date(year, month + 1, 0);
  const startOffset = firstOfMonth.getDay() === 0 ? 6 : firstOfMonth.getDay() - 1;
  const cellCount = startOffset + lastOfMonth.getDate() > 35 ? 42 : 35;
  const gridStart = new Date(year, month, 1 - startOffset);
  const todayKey = toLocalDateKey(new Date());
  const out = [];
  for (let i = 0; i < cellCount; i += 1) {
    const d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    const key = toLocalDateKey(d);
    out.push({
      dateKey: key,
      dayNum: d.getDate(),
      monthShort: MONTH_NAMES_SHORT[d.getMonth()],
      year: d.getFullYear(),
      isCurrentMonth: d.getMonth() === month && d.getFullYear() === year,
      isToday: key === todayKey,
    });
  }
  return out;
}

export function parseDeliveryHourMinutes(rawText?: string | null): number | null {
  const text = String(rawText || '').trim();
  if (!text) return null;
  const m = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?\s*m\.?|p\.?\s*m\.?|am|pm|hrs?|h)?\b/i.exec(text);
  if (!m) return null;
  let hour = Number(m[1]);
  const min = m[2] !== undefined ? Number(m[2]) : 0;
  const meridiem = String(m[3] || '').replace(/[.\s]/g, '').toLowerCase();
  if (!Number.isInteger(hour) || !Number.isInteger(min) || min < 0 || min > 59) return null;
  if (meridiem.startsWith('p')) {
    if (hour < 1 || hour > 12) return null;
    if (hour < 12) hour += 12;
  } else if (meridiem.startsWith('a')) {
    if (hour < 1 || hour > 12) return null;
    if (hour === 12) hour = 0;
  } else {
    if (hour < 0 || hour > 23) return null;
    if (hour >= 1 && hour <= 7 && !meridiem) hour += 12;
  }
  return hour * 60 + min;
}

export function formatMinutesHHMM(totalMin: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMin || 0)));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

export interface CalendarEventItem<T extends ArtQueueLike = ArtQueueLike> {
  item: T;
  dateKey: string;
  startMin: number;
  durationMin: number;
  endMin: number;
  allDay: boolean;
  isOverduePinned: boolean;
  pinnedDateKey: string;
  timeOrigin: 'scheduled' | 'printed' | 'delivery' | 'arrival' | 'pending';
}

export function resolveArtCalendarEvent<T extends ArtQueueLike>(
  item: T,
  { timeAxis = 'smart' as 'smart' | 'arrival' | 'printed', todayKey = '' } = {},
): CalendarEventItem<T> {
  const effectiveToday = todayKey || toLocalDateKey(new Date());
  const detectedRaw = item?.detected_at ?? item?.detectedAt;
  const printedRaw = item?.printed_at ?? item?.printedAt;
  const scheduledRaw = item?.scheduled_start_at ?? item?.scheduledStartAt;
  const queueDateRaw = item?.queue_date ?? item?.queueDate ?? '';

  const detectedDate = detectedRaw ? new Date(detectedRaw) : null;
  const printedDate = printedRaw ? new Date(printedRaw) : null;
  const scheduledDate = scheduledRaw ? new Date(scheduledRaw) : null;

  const detectedKey = (detectedDate && !Number.isNaN(detectedDate.getTime()) ? toLocalDateKey(detectedDate) : '')
    || queueDateRaw
    || effectiveToday;
  const printedKey = printedDate && !Number.isNaN(printedDate.getTime()) ? toLocalDateKey(printedDate) : '';
  const hasValidScheduled = Boolean(scheduledDate && !Number.isNaN(scheduledDate.getTime()));

  const sqm = computeItemSqm(item);
  const durationMin = Math.max(25, Math.min(180, Math.round((sqm > 0 ? (sqm / 14) * 60 : 30))));

  let dateKey = detectedKey;
  let startMin = detectedDate && !Number.isNaN(detectedDate.getTime())
    ? detectedDate.getHours() * 60 + detectedDate.getMinutes()
    : 9 * 60;
  let allDay = false;
  let isOverduePinned = false;
  let timeOrigin: CalendarEventItem['timeOrigin'] = 'arrival';

  if (hasValidScheduled && scheduledDate && (timeAxis !== 'printed' || item?.status !== 'printed')) {
    dateKey = toLocalDateKey(scheduledDate) || detectedKey;
    startMin = scheduledDate.getHours() * 60 + scheduledDate.getMinutes();
    allDay = false;
    isOverduePinned = false;
    timeOrigin = 'scheduled';
  } else if (timeAxis === 'printed') {
    if (item?.status === 'printed' && printedDate && !Number.isNaN(printedDate.getTime())) {
      dateKey = printedKey;
      startMin = printedDate.getHours() * 60 + printedDate.getMinutes();
      timeOrigin = 'printed';
    } else {
      dateKey = item?.status !== 'printed' && detectedKey < effectiveToday ? effectiveToday : detectedKey;
      allDay = true;
      isOverduePinned = item?.status !== 'printed' && detectedKey < effectiveToday;
      timeOrigin = 'pending';
    }
  } else if (timeAxis === 'arrival') {
    dateKey = detectedKey;
    timeOrigin = 'arrival';
    if (item?.status !== 'printed' && detectedKey < effectiveToday) {
      isOverduePinned = true;
    }
  } else {
    if (item?.status === 'printed' && printedDate && !Number.isNaN(printedDate.getTime())) {
      dateKey = printedKey;
      startMin = printedDate.getHours() * 60 + printedDate.getMinutes();
      timeOrigin = 'printed';
    } else {
      const deliveryMin = parseDeliveryHourMinutes(item?.delivery_time_text ?? item?.deliveryTimeText);
      if (deliveryMin !== null) {
        startMin = deliveryMin;
        dateKey = detectedKey < effectiveToday ? effectiveToday : detectedKey;
        timeOrigin = 'delivery';
      } else {
        dateKey = detectedKey;
        timeOrigin = 'arrival';
      }
      if (item?.status !== 'printed' && detectedKey < effectiveToday) {
        isOverduePinned = true;
      }
    }
  }

  return {
    item,
    dateKey,
    startMin,
    durationMin,
    endMin: Math.min(24 * 60, startMin + durationMin),
    allDay,
    isOverduePinned,
    pinnedDateKey: isOverduePinned ? effectiveToday : '',
    timeOrigin,
  };
}

export function layoutOverlappingEvents<T extends { startMin: number; endMin: number; durationMin: number }>(
  events: T[],
): Array<T & { col: number; totalCols: number }> {
  if (!Array.isArray(events) || !events.length) return [];
  const sorted = [...events].sort((a, b) => (a.startMin - b.startMin) || (b.durationMin - a.durationMin));
  const result: Array<T & { col: number; totalCols: number }> = [];
  let cluster: T[] = [];
  let clusterMaxEnd = -1;

  const flush = () => {
    if (!cluster.length) return;
    const colEnds: number[] = [];
    const placed: Array<{ ev: T; col: number }> = [];
    for (const ev of cluster) {
      let col = colEnds.findIndex((endMin) => endMin <= ev.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(ev.endMin);
      } else {
        colEnds[col] = ev.endMin;
      }
      placed.push({ ev, col });
    }
    const totalCols = Math.max(1, colEnds.length);
    for (const p of placed) result.push({ ...p.ev, col: p.col, totalCols });
    cluster = [];
    clusterMaxEnd = -1;
  };

  for (const ev of sorted) {
    if (cluster.length && ev.startMin >= clusterMaxEnd) flush();
    cluster.push(ev);
    if (ev.endMin > clusterMaxEnd) clusterMaxEnd = ev.endMin;
  }
  flush();
  return result;
}

export interface KanbanColumnBucket<T extends ArtQueueLike = ArtQueueLike> {
  key: string;
  title: string;
  color: string;
  items: T[];
  totalSqm: number;
  totalCopies: number;
}

export function buildKanbanColumns<T extends ArtQueueLike>(
  items: T[],
  { groupBy = 'status' as 'status' | 'material' | 'advisor' | 'designer', localOverrides = {} as Record<string, string> } = {},
): KanbanColumnBucket<T>[] {
  const list = Array.isArray(items) ? items : [];
  if (groupBy === 'status') {
    const buckets: Array<{ key: string; title: string; color: string; items: T[] }> = [
      { key: 'urgent', title: '🔥 Urgentes / Rezagados', color: '#ef4444', items: [] },
      { key: 'pending', title: '📥 En Cola / Pendientes', color: '#009ee2', items: [] },
      { key: 'printing', title: '🖨️ Imprimiendo / En curso', color: '#22c55e', items: [] },
      { key: 'printed', title: '✅ Impresos (7 días)', color: '#a855f7', items: [] },
    ];
    const byKey = new Map(buckets.map((b) => [b.key, b]));

    for (const item of list) {
      const ik = resolveArtItemKey(item);
      const forced = (ik && localOverrides?.[ik]) || item?.kanban_column || item?.kanbanColumn || '';
      let colKey = 'pending';
      if (forced && byKey.has(forced)) {
        colKey = forced;
      } else if (item?.status === 'printed') {
        colKey = 'printed';
      } else if (item?.is_urgent || item?.isUrgent) {
        colKey = 'urgent';
      }
      byKey.get(colKey)!.items.push(item);
    }

    return buckets.map((b) => ({
      ...b,
      totalSqm: Number(b.items.reduce((s, it) => s + computeItemSqm(it), 0).toFixed(2)),
      totalCopies: b.items.reduce((s, it) => s + Math.max(1, Number(it.copies) || 1), 0),
    }));
  }

  const dyn = new Map<string, T[]>();
  for (const item of list) {
    let k = 'General';
    if (groupBy === 'material') {
      k = String(item?.material_code ?? item?.materialCode ?? 'OTRO').trim().toUpperCase().replace(/_/g, ' ') || 'OTRO';
    } else if (groupBy === 'advisor') {
      k = String(item?.advisor_name ?? item?.advisorName ?? 'Sin asesor').trim() || 'Sin asesor';
    } else if (groupBy === 'designer') {
      k = String(item?.designer_name ?? item?.designerName ?? 'Sin diseñador').trim() || 'Sin diseñador';
    }
    if (!dyn.has(k)) dyn.set(k, []);
    dyn.get(k)!.push(item);
  }

  return Array.from(dyn.entries())
    .map(([title, colItems]) => ({
      key: title,
      title,
      color: '#009ee2',
      items: colItems,
      totalSqm: Number(colItems.reduce((s, it) => s + computeItemSqm(it), 0).toFixed(2)),
      totalCopies: colItems.reduce((s, it) => s + Math.max(1, Number(it.copies) || 1), 0),
    }))
    .sort((a, b) => (b.totalSqm - a.totalSqm) || (b.items.length - a.items.length));
}

export interface MonthlyProductionSummary {
  totalJobs: number;
  printedJobs: number;
  pendingJobs: number;
  totalSqm: number;
  printedSqm: number;
  totalInkMl: number;
  sessionCount: number;
  avgSpeedSqmPerHour: number;
  configuredTotalCost: number;
  linkedSalesTotal: number;
  hasConfiguredCosts: boolean;
  byMaterial: Array<{ code: string; sqm: number; count: number; estimatedCost: number }>;
}

export function buildMonthlyProductionSummary(
  artRows: ArtQueueLike[],
  printSessions: FleetPrintSessionLike[],
  stockMap: Record<string, { unitCost?: number; unit_cost?: number }>,
): MonthlyProductionSummary {
  const rows = Array.isArray(artRows) ? artRows : [];
  const sessions = Array.isArray(printSessions) ? printSessions : [];
  const matMap = new Map<string, { code: string; sqm: number; count: number; estimatedCost: number }>();

  let printedJobs = 0;
  let pendingJobs = 0;
  let totalSqm = 0;
  let printedSqm = 0;
  let totalInkMl = 0;
  let configuredTotalCost = 0;
  let linkedSalesTotal = 0;
  let hasConfiguredCosts = false;

  for (const row of rows) {
    const sqm = computeItemSqm(row);
    const isPrinted = row.status === 'printed';
    if (isPrinted) {
      printedJobs += 1;
      printedSqm += sqm;
    } else if (row.status !== 'archived') {
      pendingJobs += 1;
    }
    totalSqm += sqm;

    const ink = row.tiff_meta?.inkEstimate || row.tiffMeta?.inkEstimate;
    if (Number(ink?.totalMl) > 0) totalInkMl += Number(ink!.totalMl);

    const costInfo = computeJobProductionCost(row, { stockMap });
    if (costInfo.hasConfiguredCosts) hasConfiguredCosts = true;
    configuredTotalCost += costInfo.totalCost;
    if (costInfo.saleTotal && costInfo.saleTotal > 0) linkedSalesTotal += costInfo.saleTotal;

    const code = normalizeMaterialItemKey(row.material_code ?? row.materialCode ?? 'OTRO');
    const prev = matMap.get(code) || { code: code.replace(/_/g, ' '), sqm: 0, count: 0, estimatedCost: 0 };
    prev.sqm += sqm;
    prev.count += 1;
    prev.estimatedCost += costInfo.totalCost;
    matMap.set(code, prev);
  }

  let speedSum = 0;
  let speedCount = 0;
  for (const s of sessions) {
    const sp = Number(s.effective_sqm_per_hour || 0);
    if (sp > 0) {
      speedSum += sp;
      speedCount += 1;
    }
  }

  return {
    totalJobs: rows.length,
    printedJobs,
    pendingJobs,
    totalSqm: Number(totalSqm.toFixed(2)),
    printedSqm: Number(printedSqm.toFixed(2)),
    totalInkMl: Number(totalInkMl.toFixed(1)),
    sessionCount: sessions.length,
    avgSpeedSqmPerHour: speedCount > 0 ? Number((speedSum / speedCount).toFixed(1)) : 0,
    configuredTotalCost: Number(configuredTotalCost.toFixed(2)),
    linkedSalesTotal: Number(linkedSalesTotal.toFixed(2)),
    hasConfiguredCosts,
    byMaterial: Array.from(matMap.values())
      .map((m) => ({
        ...m,
        sqm: Number(m.sqm.toFixed(2)),
        estimatedCost: Number(m.estimatedCost.toFixed(2)),
      }))
      .sort((a, b) => b.sqm - a.sqm),
  };
}

const WINDOWS_SID_RE = /^(?:O:)?S-1-\d+(?:-\d+)+$/i;
const WINDOWS_SYS_ACCOUNT_RE = /^(?:NT AUTHORITY|BUILTIN|SYSTEM)[\\/]/i;

/** Strips raw Windows SIDs (e.g. O:S-1-5-21-...) and system prefixes from designer/host tags. */
export function cleanDesignerName(
  raw: string | null | undefined,
  fallbackHost?: string | null,
): string {
  const candidate = String(raw || '').trim();
  if (candidate && !WINDOWS_SID_RE.test(candidate) && !WINDOWS_SYS_ACCOUNT_RE.test(candidate)) {
    return candidate;
  }
  const fb = String(fallbackHost || '').trim();
  if (fb && !WINDOWS_SID_RE.test(fb) && !WINDOWS_SYS_ACCOUNT_RE.test(fb)) {
    return fb;
  }
  return '';
}

const MATERIAL_COLOR_MAP: Record<string, string> = {
  EC: '#0ea5e9',
  VN: '#a855f7',
  LN: '#f59e0b',
  LG: '#10b981',
  BN: '#ef4444',
  CT: '#f97316',
  LASER: '#f97316',
  CORTE: '#f97316',
  SUB: '#ec4899',
  SB: '#ec4899',
  TAL: '#6366f1',
};

export function getMaterialColor(materialCode: string | null | undefined): string {
  const key = normalizeMaterialItemKey(materialCode || 'OTRO');
  for (const [prefix, hex] of Object.entries(MATERIAL_COLOR_MAP)) {
    if (key === prefix || key.startsWith(`${prefix}_`) || key.startsWith(prefix)) {
      return hex;
    }
  }
  return '#38bdf8';
}

const ES_MONTHS_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const ES_MONTHS_LONG = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const ES_DAYS_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

export function formatCalendarRangeLabel(
  anchorDateKey: string,
  mode: 'day' | 'week' | 'month',
): string {
  const anchor = parseDateKeyLocal(anchorDateKey);
  if (mode === 'month') {
    return `${ES_MONTHS_LONG[anchor.getMonth()] || ''} ${anchor.getFullYear()}`;
  }
  if (mode === 'day') {
    const dow = ES_DAYS_SHORT[anchor.getDay()] || '';
    const mon = ES_MONTHS_SHORT[anchor.getMonth()] || '';
    return `${dow} ${anchor.getDate()} ${mon} ${anchor.getFullYear()}`;
  }
  const weekDays = buildWeekDates(anchorDateKey);
  const first = parseDateKeyLocal(weekDays[0]?.dateKey || anchorDateKey);
  const last = parseDateKeyLocal(weekDays[weekDays.length - 1]?.dateKey || anchorDateKey);
  const m1 = ES_MONTHS_SHORT[first.getMonth()] || '';
  const m2 = ES_MONTHS_SHORT[last.getMonth()] || '';
  if (first.getFullYear() === last.getFullYear()) {
    return `${first.getDate()} ${m1} – ${last.getDate()} ${m2} ${last.getFullYear()}`;
  }
  return `${first.getDate()} ${m1} ${first.getFullYear()} – ${last.getDate()} ${m2} ${last.getFullYear()}`;
}

export interface ArtBucketMaterialBreakdown {
  code: string;
  label: string;
  color: string;
  count: number;
  copies: number;
  sqm: number;
  inkMl: number;
  pctSqm: number;
}

export interface ArtBucketSummary {
  count: number;
  totalCopies: number;
  totalSqm: number;
  totalInkMl: number;
  urgentCount: number;
  pendingCount: number;
  printedCount: number;
  byMaterial: ArtBucketMaterialBreakdown[];
}

export function summarizeArtBucket(items: ArtQueueLike[]): ArtBucketSummary {
  let totalCopies = 0;
  let totalSqm = 0;
  let totalInkMl = 0;
  let urgentCount = 0;
  let pendingCount = 0;
  let printedCount = 0;

  const matMap = new Map<string, Omit<ArtBucketMaterialBreakdown, 'pctSqm'>>();

  for (const row of items) {
    const copies = Math.max(1, Number(row.copies ?? 1) || 1);
    const sqm = computeItemSqm(row);
    const ink = row.tiff_meta?.inkEstimate || row.tiffMeta?.inkEstimate;
    const inkMl = Number(ink?.totalMl) > 0 ? Number(ink!.totalMl) : 0;
    const status = String(row.status || '').toLowerCase();
    const isUrgent = Boolean(row.is_urgent ?? row.isUrgent);

    totalCopies += copies;
    totalSqm += sqm;
    totalInkMl += inkMl;
    if (status === 'printed') printedCount += 1;
    else if (status !== 'archived') pendingCount += 1;
    if (isUrgent && status !== 'printed') urgentCount += 1;

    const code = normalizeMaterialItemKey(row.material_code ?? row.materialCode ?? 'OTRO');
    const displayLabel =
      String(row.material_label ?? row.materialLabel ?? '').trim() || code.replace(/_/g, ' ');
    const prev = matMap.get(code) || {
      code,
      label: displayLabel,
      color: getMaterialColor(code),
      count: 0,
      copies: 0,
      sqm: 0,
      inkMl: 0,
    };
    prev.count += 1;
    prev.copies += copies;
    prev.sqm += sqm;
    prev.inkMl += inkMl;
    matMap.set(code, prev);
  }

  const byMaterial: ArtBucketMaterialBreakdown[] = Array.from(matMap.values())
    .map((m) => ({
      ...m,
      sqm: Number(m.sqm.toFixed(2)),
      inkMl: Number(m.inkMl.toFixed(1)),
      pctSqm: totalSqm > 0 ? Math.round((m.sqm / totalSqm) * 100) : Math.round((m.count / Math.max(1, items.length)) * 100),
    }))
    .sort((a, b) => b.sqm - a.sqm || b.count - a.count);

  return {
    count: items.length,
    totalCopies,
    totalSqm: Number(totalSqm.toFixed(2)),
    totalInkMl: Number(totalInkMl.toFixed(1)),
    urgentCount,
    pendingCount,
    printedCount,
    byMaterial,
  };
}

function normalizeMatchText(value: string | null | undefined): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.(tif|tiff|prn|plt|eps|pdf|jpg|jpeg|png|webp)$/gi, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface ProductionJobMatchInput {
  id: string;
  job_code?: string | null;
  order_code?: string | null;
  title?: string | null;
  customer_name?: string | null;
}

/**
 * Matches Production Jobs with fleet_art_queue records by POS order_code,
 * normalized job_code/title, or strong token overlap, preferring printed or newest items.
 */
export function matchProductionJobsWithArtQueue<T extends ArtQueueLike>(
  jobs: ProductionJobMatchInput[],
  artRows: T[],
): Record<string, T> {
  const result: Record<string, T> = {};
  if (!jobs.length || !artRows.length) return result;

  const preparedArts = artRows.map((art) => {
    const orderKey = String(art.order_code ?? art.orderCode ?? '').trim().toLowerCase();
    const titleNorm = normalizeMatchText(art.job_title ?? art.jobTitle ?? art.file_name ?? art.fileName);
    const fileNorm = normalizeMatchText(art.file_name ?? art.fileName);
    const customerNorm = normalizeMatchText(art.customer_name ?? art.customerName);
    const isPrinted = String(art.status || '').toLowerCase() === 'printed';
    const ts = Date.parse(String(art.printed_at || art.printedAt || art.detected_at || art.detectedAt || '')) || 0;
    const tokens = new Set(titleNorm.split(' ').filter((w) => w.length >= 3));
    return { art, orderKey, titleNorm, fileNorm, customerNorm, isPrinted, ts, tokens };
  });

  for (const job of jobs) {
    const jOrder = String(job.order_code || '').trim().toLowerCase();
    const jOrderShort = jOrder.includes('-') ? jOrder.split('-').pop() || '' : '';
    const jCode = String(job.job_code || '').trim().toLowerCase();
    const jTitle = normalizeMatchText(job.title);
    const jCustomer = normalizeMatchText(job.customer_name);
    const jTokens = jTitle.split(' ').filter((w) => w.length >= 3);

    let bestScore = 0;
    let bestArt: T | null = null;
    let bestTs = 0;
    let bestPrinted = false;

    for (const candidate of preparedArts) {
      let score = 0;
      const candShort = candidate.orderKey.includes('-') ? candidate.orderKey.split('-').pop() || '' : candidate.orderKey;
      if (jOrder && candidate.orderKey && jOrder === candidate.orderKey) {
        score = 100;
      } else if (jOrderShort.length >= 6 && candShort === jOrderShort) {
        score = 96;
      } else if (jOrder && candidate.fileNorm.includes(jOrder)) {
        score = 85;
      } else if (jOrderShort.length >= 6 && candidate.fileNorm.includes(`(${jOrderShort})`)) {
        score = 82;
      } else if (jCode && (candidate.orderKey === jCode || candidate.fileNorm.includes(jCode))) {
        score = 80;
      } else if (jTitle && candidate.titleNorm && (candidate.titleNorm === jTitle || candidate.fileNorm === jTitle)) {
        score = 72;
      } else if (jTitle.length >= 5 && (candidate.titleNorm.includes(jTitle) || jTitle.includes(candidate.titleNorm))) {
        score = 55;
      } else if (jTokens.length >= 2) {
        let overlap = 0;
        for (const t of jTokens) {
          if (candidate.tokens.has(t) || candidate.fileNorm.includes(t)) overlap += 1;
        }
        if (overlap >= 2) {
          score = 30 + overlap * 8;
        }
      }

      if (score > 0 && jCustomer && candidate.customerNorm && candidate.customerNorm === jCustomer) {
        score += 12;
      }

      if (score < 38) continue;

      if (
        score > bestScore ||
        (score === bestScore && candidate.isPrinted && !bestPrinted) ||
        (score === bestScore && candidate.isPrinted === bestPrinted && candidate.ts > bestTs)
      ) {
        bestScore = score;
        bestArt = candidate.art;
        bestTs = candidate.ts;
        bestPrinted = candidate.isPrinted;
      }
    }

    if (bestArt) {
      result[job.id] = bestArt;
    }
  }

  return result;
}

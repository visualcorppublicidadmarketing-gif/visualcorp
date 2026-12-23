export type TraceabilityStageKey =
  | 'request'
  | 'quote'
  | 'sale'
  | 'production'
  | 'inventory_purchase'
  | 'finance';

export type TraceabilityLinkNode = {
  stage: TraceabilityStageKey;
  label: string;
  id: string | null;
  code: string | null;
  owner: string | null;
  linked: boolean;
  reenteredManually: boolean;
};

export type OrderTraceabilityInput = {
  requestId?: string | null;
  requestCode?: string | null;
  requestOwner?: string | null;
  quoteId?: string | null;
  quoteCode?: string | null;
  quoteOwner?: string | null;
  saleId?: string | null;
  saleCode?: string | null;
  saleOwner?: string | null;
  productionJobId?: string | null;
  productionJobCode?: string | null;
  productionOwner?: string | null;
  purchaseOrStockId?: string | null;
  purchaseOrStockCode?: string | null;
  purchaseOwner?: string | null;
  financeEntryId?: string | null;
  financeEntryCode?: string | null;
  financeOwner?: string | null;
  manualReentries?: Partial<Record<TraceabilityStageKey, boolean>>;
};

export function buildOrderTraceabilityGraph(input: OrderTraceabilityInput): {
  nodes: TraceabilityLinkNode[];
  linkedCount: number;
  missingOriginStages: TraceabilityStageKey[];
  manualReentryCount: number;
  complete: boolean;
} {
  const manual = input.manualReentries || {};
  const nodes: TraceabilityLinkNode[] = [
    { stage: 'request', label: 'Solicitud', id: input.requestId ?? null, code: input.requestCode ?? null, owner: input.requestOwner ?? null, linked: Boolean(input.requestId || input.requestCode), reenteredManually: Boolean(manual.request) },
    { stage: 'quote', label: 'Cotización', id: input.quoteId ?? null, code: input.quoteCode ?? null, owner: input.quoteOwner ?? null, linked: Boolean(input.quoteId || input.quoteCode), reenteredManually: Boolean(manual.quote) },
    { stage: 'sale', label: 'Venta', id: input.saleId ?? null, code: input.saleCode ?? null, owner: input.saleOwner ?? null, linked: Boolean(input.saleId || input.saleCode), reenteredManually: Boolean(manual.sale) },
    { stage: 'production', label: 'Producción', id: input.productionJobId ?? null, code: input.productionJobCode ?? null, owner: input.productionOwner ?? null, linked: Boolean(input.productionJobId || input.productionJobCode), reenteredManually: Boolean(manual.production) },
    { stage: 'inventory_purchase', label: 'Inventario / Compra', id: input.purchaseOrStockId ?? null, code: input.purchaseOrStockCode ?? null, owner: input.purchaseOwner ?? null, linked: Boolean(input.purchaseOrStockId || input.purchaseOrStockCode), reenteredManually: Boolean(manual.inventory_purchase) },
    { stage: 'finance', label: 'Finanzas', id: input.financeEntryId ?? null, code: input.financeEntryCode ?? null, owner: input.financeOwner ?? null, linked: Boolean(input.financeEntryId || input.financeEntryCode), reenteredManually: Boolean(manual.finance) },
  ];

  const linkedCount = nodes.filter((node) => node.linked).length;
  const missingOriginStages = nodes.filter((node) => !node.linked).map((node) => node.stage);
  const manualReentryCount = nodes.filter((node) => node.reenteredManually).length;

  return {
    nodes,
    linkedCount,
    missingOriginStages,
    manualReentryCount,
    complete: missingOriginStages.length === 0,
  };
}

export type ExecutiveExceptionKind =
  | 'discount'
  | 'stockout'
  | 'cash_variance'
  | 'overdue_job'
  | 'purchasing_mismatch';

export type ExecutiveExceptionItem = {
  id: string;
  kind: ExecutiveExceptionKind;
  title: string;
  sourceModule: string;
  severity: 'critical' | 'high' | 'medium';
  createdAt: string;
  resolvedAt?: string | null;
  targetPath?: string;
};

const SEVERITY_RANK: Record<ExecutiveExceptionItem['severity'], number> = {
  critical: 3,
  high: 2,
  medium: 1,
};

export function buildExecutiveExceptionsRadar(
  items: readonly ExecutiveExceptionItem[],
  nowIso?: string,
): Array<ExecutiveExceptionItem & { ageHours: number }> {
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  return items
    .filter((item) => !item.resolvedAt)
    .map((item) => {
      const createdMs = Date.parse(item.createdAt);
      const ageHours = Number.isFinite(createdMs) && Number.isFinite(nowMs)
        ? Math.max(0, Math.round(((nowMs - createdMs) / 3600000) * 10) / 10)
        : 0;
      return { ...item, ageHours };
    })
    .sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity] || b.ageHours - a.ageHours);
}

export function measureExceptionResolutionStats(items: readonly ExecutiveExceptionItem[]): {
  openCount: number;
  resolvedCount: number;
  averageResolutionHours: number | null;
  medianResolutionHours: number | null;
} {
  const openCount = items.filter((item) => !item.resolvedAt).length;
  const durations = items
    .filter((item) => Boolean(item.resolvedAt))
    .map((item) => {
      const start = Date.parse(item.createdAt);
      const end = Date.parse(String(item.resolvedAt));
      return Number.isFinite(start) && Number.isFinite(end) && end >= start
        ? (end - start) / 3600000
        : null;
    })
    .filter((value): value is number => value !== null)
    .sort((a, b) => a - b);

  if (durations.length === 0) {
    return { openCount, resolvedCount: 0, averageResolutionHours: null, medianResolutionHours: null };
  }

  const avg = durations.reduce((sum, hours) => sum + hours, 0) / durations.length;
  const mid = Math.floor(durations.length / 2);
  const median = durations.length % 2 === 0 ? (durations[mid - 1] + durations[mid]) / 2 : durations[mid];

  return {
    openCount,
    resolvedCount: durations.length,
    averageResolutionHours: Math.round(avg * 10) / 10,
    medianResolutionHours: Math.round(median * 10) / 10,
  };
}

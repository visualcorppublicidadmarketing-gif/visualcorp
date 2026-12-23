import { businessDate, cents } from './weeklyFinanceSummaryModel.ts';

export type RankingMetric = 'units' | 'revenue' | 'jobsRevenue' | 'margin';
export type RankingDirection = 'top' | 'lowest';

export type RankingSaleLineInput = {
  id: string;
  catalog_product_id?: string | null;
  variant_id?: string | null;
  sku_snapshot?: string | null;
  description_snapshot?: string | null;
  quantity?: number | string | null;
  unit_price?: number | string | null;
  line_total?: number | string | null;
  fulfilled_quantity?: number | string | null;
};

export type RankingSaleInput = {
  id: string;
  status?: string | null;
  branch_id?: string | null;
  advisor_id?: string | null;
  created_at: string;
  subtotal?: number | string | null;
  discount_total?: number | string | null;
  sale_lines?: RankingSaleLineInput[] | null;
};

export type RankingJobInput = {
  id: string;
  sale_id: string;
  sale_line_id: string;
  title?: string | null;
  workflow_code?: string | null;
  branch_id?: string | null;
  advisor_id?: string | null;
  status?: string | null;
  batch_count?: number | null;
};

export type RankingReturnInput = {
  kind?: string | null;
  sale_return_lines?: Array<{
    quantity?: number | string | null;
    disposition?: string | null;
    sale_lines?: RankingSaleLineInput | RankingSaleLineInput[] | null;
  }> | null;
};

export type RankingCostSnapshotInput = {
  sale_line_id: string;
  source_kind?: string | null;
  unit_cost_snapshot?: number | string | null;
  cost_total_snapshot?: number | string | null;
};

export type RankingItem = {
  key: string;
  label: string;
  subtitle: string;
  sku: string;
  units: number;
  salesCount: number;
  netRevenueCents: number;
  marginCents: number | null;
  marginRate: number | null;
  missingCost: boolean;
  negativeMargin: boolean;
  rank: number;
  isStar: boolean;
  isLowestRevenue: boolean;
};

export type RankingsResult = {
  items: RankingItem[];
  marginCoverage: {
    covered: number;
    total: number;
  };
};

function lineKey(line: RankingSaleLineInput): string | null {
  if (!line.catalog_product_id && !line.variant_id && !line.sku_snapshot) return null;
  return line.catalog_product_id || line.variant_id || line.sku_snapshot || line.description_snapshot || line.id;
}

function discountRateFor(sale: RankingSaleInput): number {
  const subtotal = Number(sale.subtotal || 0);
  if (subtotal <= 0) return 0;
  return Math.min(1, Math.max(0, Number(sale.discount_total || 0) / subtotal));
}

export function computeFinanceRankings(params: {
  sales: RankingSaleInput[];
  saleReturns?: RankingReturnInput[];
  saleLineCostSnapshots?: RankingCostSnapshotInput[];
  jobs?: RankingJobInput[];
  metric: RankingMetric;
  direction?: RankingDirection;
  startDate?: string;
  endDate?: string;
  branchId?: string;
  advisorId?: string;
  canViewProductMargins?: boolean;
  limit?: number;
}): RankingsResult {
  const {
    sales,
    saleReturns = [],
    saleLineCostSnapshots = [],
    jobs = [],
    metric,
    direction = 'top',
    canViewProductMargins = false,
    limit = 10,
  } = params;
  const branchId = params.branchId && params.branchId !== 'all' ? params.branchId : null;
  const advisorId = params.advisorId && params.advisorId !== 'all' ? params.advisorId : null;

  const returnsBySaleLine = new Map<string, number>();
  const returnedUnitsBySaleLine = new Map<string, number>();
  const restockedUnitsBySaleLine = new Map<string, number>();

  for (const saleReturn of saleReturns) {
    if (saleReturn.kind === 'cancellation') continue;
    for (const returnLine of saleReturn.sale_return_lines || []) {
      const saleLine = Array.isArray(returnLine.sale_lines) ? returnLine.sale_lines[0] : returnLine.sale_lines;
      if (!saleLine?.id) continue;
      const qty = Number(returnLine.quantity || 0);
      const unitPrice = Number(saleLine.unit_price || 0);
      returnsBySaleLine.set(saleLine.id, (returnsBySaleLine.get(saleLine.id) || 0) + qty * unitPrice);
      returnedUnitsBySaleLine.set(saleLine.id, (returnedUnitsBySaleLine.get(saleLine.id) || 0) + qty);
      if (returnLine.disposition === 'restock') {
        restockedUnitsBySaleLine.set(saleLine.id, (restockedUnitsBySaleLine.get(saleLine.id) || 0) + qty);
      }
    }
  }

  const costByLine = new Map(saleLineCostSnapshots.map((snap) => [snap.sale_line_id, snap]));

  const filteredSales = sales.filter((sale) => {
    if (sale.status && sale.status !== 'confirmed') return false;
    if (branchId && sale.branch_id !== branchId) return false;
    if (advisorId && (sale.advisor_id || 'unassigned') !== advisorId) return false;
    const date = businessDate(sale.created_at);
    if (params.startDate && date < params.startDate) return false;
    if (params.endDate && date > params.endDate) return false;
    return true;
  });

  const marginCoverage = { covered: 0, total: 0 };

  if (metric === 'jobsRevenue') {
    // Index sale lines by id from filtered sales so each job counts its line AT MOST ONCE.
    const lineLookup = new Map<string, {
      saleId: string;
      discountRate: number;
      line: RankingSaleLineInput;
      netRevenueCents: number;
      netUnits: number;
    }>();

    for (const sale of filteredSales) {
      const rate = discountRateFor(sale);
      for (const line of sale.sale_lines || []) {
        if (!line.id) continue;
        const grossLine = Number(line.line_total || 0);
        const returned = returnsBySaleLine.get(line.id) || 0;
        const net = Math.max(0, (grossLine - returned) * (1 - rate));
        const units = Math.max(0, Number(line.quantity || 0) - (returnedUnitsBySaleLine.get(line.id) || 0));
        lineLookup.set(line.id, {
          saleId: sale.id,
          discountRate: rate,
          line,
          netRevenueCents: cents(net),
          netUnits: units,
        });
      }
    }

    // Deduplicate by sale_line_id so multiple jobs/batches/stages for the same line count once.
    const seenLineIds = new Set<string>();
    const jobEntries: Omit<RankingItem, 'rank' | 'isStar' | 'isLowestRevenue'>[] = [];

    for (const job of jobs) {
      if (job.status === 'cancelled') continue;
      if (branchId && job.branch_id && job.branch_id !== branchId) continue;
      if (advisorId && job.advisor_id && job.advisor_id !== advisorId) continue;
      if (!job.sale_line_id || seenLineIds.has(job.sale_line_id)) continue;

      const lineInfo = lineLookup.get(job.sale_line_id);
      if (!lineInfo) continue;

      seenLineIds.add(job.sale_line_id);
      if (lineInfo.netUnits <= 0 && lineInfo.netRevenueCents <= 0) continue;

      const snap = canViewProductMargins ? costByLine.get(job.sale_line_id) : undefined;
      let marginCents: number | null = null;
      let marginRate: number | null = null;
      let missingCost = true;

      if (canViewProductMargins && snap && snap.source_kind === 'inventory_cost' && snap.unit_cost_snapshot != null && snap.cost_total_snapshot != null) {
        const fulfilled = Number(lineInfo.line.fulfilled_quantity || lineInfo.line.quantity || 0);
        const restocked = Math.min(fulfilled, restockedUnitsBySaleLine.get(job.sale_line_id) || 0);
        const netCostCents = Math.max(0, cents(snap.cost_total_snapshot) - cents(restocked * Number(snap.unit_cost_snapshot)));
        marginCents = lineInfo.netRevenueCents - netCostCents;
        marginRate = lineInfo.netRevenueCents > 0 ? marginCents / lineInfo.netRevenueCents : null;
        missingCost = false;
      }

      jobEntries.push({
        key: job.sale_line_id,
        label: (job.title || '').trim() || lineInfo.line.description_snapshot || 'Trabajo sin título',
        subtitle: job.workflow_code ? `Trabajo ${job.workflow_code}` : `Línea ${job.sale_line_id.slice(0, 8)}`,
        sku: lineInfo.line.sku_snapshot || '',
        units: lineInfo.netUnits,
        salesCount: 1,
        netRevenueCents: lineInfo.netRevenueCents,
        marginCents,
        marginRate,
        missingCost,
        negativeMargin: marginCents !== null && marginCents < 0,
      });
    }

    const sorted = jobEntries.sort((a, b) => (
      direction === 'lowest'
        ? a.netRevenueCents - b.netRevenueCents || a.units - b.units || a.key.localeCompare(b.key)
        : b.netRevenueCents - a.netRevenueCents || b.units - a.units || a.key.localeCompare(b.key)
    ));

    return {
      items: sorted.slice(0, limit).map((item, idx) => ({
        ...item,
        rank: idx + 1,
        isStar: direction === 'top' && idx < 3,
        isLowestRevenue: direction === 'lowest',
      })),
      marginCoverage,
    };
  }

  // Product-level aggregation for units, revenue, and margin.
  type Bucket = {
    key: string;
    label: string;
    sku: string;
    units: number;
    netRevenueCents: number;
    sales: Set<string>;
    marginCents: number;
    marginRevenueCents: number;
    marginLines: number;
    missingMarginLines: number;
  };

  const buckets = new Map<string, Bucket>();

  for (const sale of filteredSales) {
    const rate = discountRateFor(sale);
    for (const line of sale.sale_lines || []) {
      const key = lineKey(line);
      if (!key) continue;

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          key,
          label: (line.description_snapshot || '').trim() || 'Producto sin descripción',
          sku: line.sku_snapshot || '',
          units: 0,
          netRevenueCents: 0,
          sales: new Set<string>(),
          marginCents: 0,
          marginRevenueCents: 0,
          marginLines: 0,
          missingMarginLines: 0,
        };
        buckets.set(key, bucket);
      }

      const returnedValue = line.id ? (returnsBySaleLine.get(line.id) || 0) : 0;
      const returnedUnits = line.id ? (returnedUnitsBySaleLine.get(line.id) || 0) : 0;
      const lineNet = (Number(line.line_total || 0) - returnedValue) * (1 - rate);

      bucket.netRevenueCents += cents(lineNet);
      bucket.units += Number(line.quantity || 0) - returnedUnits;
      bucket.sales.add(String(sale.id));

      if (canViewProductMargins) {
        const fulfilled = Number(line.fulfilled_quantity || 0);
        if (fulfilled > 0) {
          marginCoverage.total += 1;
          const snap = line.id ? costByLine.get(line.id) : undefined;
          if (!snap || snap.source_kind !== 'inventory_cost' || snap.unit_cost_snapshot == null || snap.cost_total_snapshot == null) {
            bucket.missingMarginLines += 1;
          } else {
            marginCoverage.covered += 1;
            const returned = Math.min(fulfilled, returnedUnits);
            const restocked = Math.min(fulfilled, line.id ? (restockedUnitsBySaleLine.get(line.id) || 0) : 0);
            const netFulfilled = Math.max(0, fulfilled - returned);
            const netRevenue = cents(netFulfilled * Number(line.unit_price || 0) * (1 - rate));
            const netCost = Math.max(0, cents(snap.cost_total_snapshot) - cents(restocked * Number(snap.unit_cost_snapshot)));
            bucket.marginCents += netRevenue - netCost;
            bucket.marginRevenueCents += netRevenue;
            bucket.marginLines += 1;
          }
        }
      }
    }
  }

  let items = [...buckets.values()].map((bucket) => {
    const netRevenueCents = Math.max(0, bucket.netRevenueCents);
    const units = Math.max(0, bucket.units);
    const hasCompleteCost = canViewProductMargins && bucket.marginLines > 0 && bucket.missingMarginLines === 0;
    const marginCents = hasCompleteCost ? bucket.marginCents : null;
    const marginRate = hasCompleteCost && bucket.marginRevenueCents > 0
      ? bucket.marginCents / bucket.marginRevenueCents
      : null;

    return {
      key: bucket.key,
      label: bucket.label,
      subtitle: `${bucket.sales.size} ${bucket.sales.size === 1 ? 'venta' : 'ventas'}`,
      sku: bucket.sku,
      units,
      salesCount: bucket.sales.size,
      netRevenueCents,
      marginCents,
      marginRate,
      missingCost: !hasCompleteCost,
      negativeMargin: marginCents !== null && marginCents < 0,
    };
  });

  // Active items only (especially important for lowest revenue view).
  items = items.filter((item) => item.units > 0 || item.netRevenueCents > 0);

  if (metric === 'margin') {
    items = items.filter((item) => !item.missingCost && item.marginCents !== null);
  }

  items.sort((a, b) => {
    if (metric === 'units') {
      return direction === 'lowest'
        ? a.units - b.units || a.netRevenueCents - b.netRevenueCents || a.key.localeCompare(b.key)
        : b.units - a.units || b.netRevenueCents - a.netRevenueCents || a.key.localeCompare(b.key);
    }
    if (metric === 'margin') {
      const am = a.marginCents ?? 0;
      const bm = b.marginCents ?? 0;
      return direction === 'lowest'
        ? am - bm || a.netRevenueCents - b.netRevenueCents || a.key.localeCompare(b.key)
        : bm - am || b.netRevenueCents - a.netRevenueCents || a.key.localeCompare(b.key);
    }
    // revenue
    return direction === 'lowest'
      ? a.netRevenueCents - b.netRevenueCents || a.units - b.units || a.key.localeCompare(b.key)
      : b.netRevenueCents - a.netRevenueCents || b.units - a.units || a.key.localeCompare(b.key);
  });

  return {
    items: items.slice(0, limit).map((item, idx) => ({
      ...item,
      rank: idx + 1,
      isStar: direction === 'top' && idx < 3,
      isLowestRevenue: direction === 'lowest' && metric === 'revenue',
    })),
    marginCoverage,
  };
}

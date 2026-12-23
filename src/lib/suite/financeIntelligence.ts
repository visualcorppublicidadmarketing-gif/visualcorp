export type WeeklyCashEvent = { weekOffset: number; amount: number; label?: string };

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function projectWeeklyCashflow(input: {
  openingBalance: number;
  inflows: readonly WeeklyCashEvent[];
  outflows: readonly WeeklyCashEvent[];
  weeks?: number;
}): {
  weeks: Array<{ weekIndex: number; inflows: number; outflows: number; net: number; endingBalance: number; shortfall: boolean }>;
  shortfallWeeks: number[];
  lowestBalance: number;
} {
  const count = Math.max(1, Math.min(12, input.weeks ?? 4));
  let running = round2(Number(input.openingBalance) || 0);
  const buckets = [];
  const shortfallWeeks: number[] = [];
  let lowestBalance = running;

  for (let i = 0; i < count; i++) {
    const inf = round2(input.inflows.filter((e) => e.weekOffset === i).reduce((s, e) => s + Math.max(0, Number(e.amount) || 0), 0));
    const out = round2(input.outflows.filter((e) => e.weekOffset === i).reduce((s, e) => s + Math.max(0, Number(e.amount) || 0), 0));
    const net = round2(inf - out);
    running = round2(running + net);
    const shortfall = running < 0;
    if (shortfall) shortfallWeeks.push(i + 1);
    if (running < lowestBalance) lowestBalance = running;
    buckets.push({ weekIndex: i + 1, inflows: inf, outflows: out, net, endingBalance: running, shortfall });
  }

  return { weeks: buckets, shortfallWeeks, lowestBalance };
}

export function simulateFinancialScenario(input: {
  baseRevenue: number;
  baseExpenses: number;
  baseCollectionRate: number;
  revenueDeltaPct: number;
  expenseDeltaPct: number;
  collectionDeltaPct: number;
}): {
  baseNetCash: number;
  simulatedRevenue: number;
  simulatedExpenses: number;
  simulatedCollected: number;
  simulatedNetCash: number;
  netCashDelta: number;
} {
  const baseRevenue = Math.max(0, Number(input.baseRevenue) || 0);
  const baseExpenses = Math.max(0, Number(input.baseExpenses) || 0);
  const baseRate = Math.max(0, Math.min(1, Number(input.baseCollectionRate) || 0));

  const baseCollected = round2(baseRevenue * baseRate);
  const baseNetCash = round2(baseCollected - baseExpenses);

  const simulatedRevenue = round2(baseRevenue * (1 + (Number(input.revenueDeltaPct) || 0) / 100));
  const simulatedExpenses = round2(baseExpenses * (1 + (Number(input.expenseDeltaPct) || 0) / 100));
  const simRate = Math.max(0, Math.min(1, baseRate + (Number(input.collectionDeltaPct) || 0) / 100));
  const simulatedCollected = round2(simulatedRevenue * simRate);
  const simulatedNetCash = round2(simulatedCollected - simulatedExpenses);

  return {
    baseNetCash,
    simulatedRevenue,
    simulatedExpenses,
    simulatedCollected,
    simulatedNetCash,
    netCashDelta: round2(simulatedNetCash - baseNetCash),
  };
}

export function evaluateAreaBudgets(
  budgets: ReadonlyArray<{ area: string; planned: number; spent: number }>,
): Array<{ area: string; planned: number; spent: number; variance: number; executionPct: number; status: 'ok' | 'warning' | 'exceeded' }> {
  return budgets.map((row) => {
    const planned = Math.max(0, Number(row.planned) || 0);
    const spent = Math.max(0, Number(row.spent) || 0);
    const variance = round2(planned - spent);
    const executionPct = planned > 0 ? Math.round((spent / planned) * 1000) / 10 : (spent > 0 ? 100 : 0);
    const status: 'ok' | 'warning' | 'exceeded' = spent > planned ? 'exceeded' : executionPct >= 85 ? 'warning' : 'ok';
    return { area: row.area, planned: round2(planned), spent: round2(spent), variance, executionPct, status };
  });
}

export function reconcileFinancialMovements(
  records: ReadonlyArray<{ id: string; amount: number; reference?: string | null }>,
  receipts: ReadonlyArray<{ id: string; amount: number; reference?: string | null }>,
): {
  matchedCount: number;
  unmatchedRecords: Array<{ id: string; amount: number; reference?: string | null }>;
  unmatchedReceipts: Array<{ id: string; amount: number; reference?: string | null }>;
  discrepancyAmount: number;
} {
  const usedReceipts = new Set<string>();
  const unmatchedRecords: Array<{ id: string; amount: number; reference?: string | null }> = [];
  let matchedCount = 0;

  for (const record of records) {
    const ref = String(record.reference || '').trim().toLowerCase();
    const match = receipts.find((receipt) => {
      if (usedReceipts.has(receipt.id)) return false;
      const sameAmount = Math.abs(Number(receipt.amount) - Number(record.amount)) < 0.01;
      if (!sameAmount) return false;
      const receiptRef = String(receipt.reference || '').trim().toLowerCase();
      return ref && receiptRef ? ref === receiptRef : !ref && !receiptRef;
    });
    if (match) {
      usedReceipts.add(match.id);
      matchedCount += 1;
    } else {
      unmatchedRecords.push(record);
    }
  }

  const unmatchedReceipts = receipts.filter((receipt) => !usedReceipts.has(receipt.id));
  const recSum = unmatchedRecords.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const rcptSum = unmatchedReceipts.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  return {
    matchedCount,
    unmatchedRecords,
    unmatchedReceipts,
    discrepancyAmount: round2(recSum - rcptSum),
  };
}

export function rankCustomerProfitability(input: {
  canViewCosts: boolean;
  customers: ReadonlyArray<{ customerId: string; name: string; revenue: number; cost?: number | null; costsComplete: boolean }>;
}): {
  visible: boolean;
  rows: Array<{ customerId: string; name: string; revenue: number; marginAmount: number | null; marginPct: number | null; label: string }>;
} {
  if (!input.canViewCosts) {
    return { visible: false, rows: [] };
  }

  const rows = input.customers.map((customer) => {
    const revenue = round2(Math.max(0, Number(customer.revenue) || 0));
    if (!customer.costsComplete || customer.cost == null || !Number.isFinite(Number(customer.cost)) || revenue <= 0) {
      return { customerId: customer.customerId, name: customer.name, revenue, marginAmount: null, marginPct: null, label: 'Sin dato' };
    }
    const marginAmount = round2(revenue - Math.max(0, Number(customer.cost)));
    const marginPct = Math.round((marginAmount / revenue) * 1000) / 10;
    return {
      customerId: customer.customerId,
      name: customer.name,
      revenue,
      marginAmount,
      marginPct,
      label: `$${marginAmount.toFixed(2)} (${marginPct.toFixed(1)}%)`,
    };
  });

  rows.sort((a, b) => (b.marginAmount ?? -Infinity) - (a.marginAmount ?? -Infinity));
  return { visible: true, rows };
}

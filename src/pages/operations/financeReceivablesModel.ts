import { businessDate, cents } from './weeklyFinanceSummaryModel.ts';

export type AgingFilter = 'all' | '0-7' | '8-30' | '31+';

export type ReceivableSaleInput = {
  id: string;
  sale_code?: string | null;
  customer_id?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  branch_id?: string | null;
  branch_name?: string | null;
  advisor_id?: string | null;
  advisor_name?: string | null;
  created_at: string;
  adjusted_total: number | string;
  collected: number | string;
  balance: number | string;
  customer_credit?: number | string | null;
  returned_value?: number | string | null;
  settled_refund?: number | string | null;
  pending_refund?: number | string | null;
  last_payment_at?: string | null;
  due_date?: string | null;
};

export type ReceivableSaleRow = {
  id: string;
  saleCode: string;
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  branchId: string | null;
  branchName: string;
  advisorId: string | null;
  advisorName: string;
  createdAt: string;
  saleDate: string;
  adjustedTotalCents: number;
  collectedCents: number;
  balanceCents: number;
  creditBalanceCents: number;
  returnedValueCents: number;
  settledRefundCents: number;
  pendingRefundCents: number;
  lastPaymentAt: string | null;
  ageDays: number;
  dueDate: string | null;
  isPastDue: boolean;
};

export type CustomerReceivableGroup = {
  customerId: string;
  customerName: string;
  customerPhone: string | null;
  totalBalanceCents: number;
  creditBalanceCents: number;
  openOrdersCount: number;
  oldestSaleDate: string;
  agingDays: number;
  lastPaymentAt: string | null;
  branchIds: string[];
  advisorIds: string[];
  sales: ReceivableSaleRow[];
};

export type PermanentReceivablesResult = {
  customers: CustomerReceivableGroup[];
  unidentifiedSales: ReceivableSaleRow[];
  totalBalanceCents: number;
  totalCreditCents: number;
  identifiedBalanceCents: number;
  unidentifiedBalanceCents: number;
  openOrdersCount: number;
};

export function diffBusinessDays(fromDate: string, toDate: string): number {
  const from = Date.parse(`${fromDate}T12:00:00Z`);
  const to = Date.parse(`${toDate}T12:00:00Z`);
  if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
  return Math.max(0, Math.round((to - from) / 86_400_000));
}

export function matchesAgingFilter(ageDays: number, filter: AgingFilter): boolean {
  if (filter === 'all') return true;
  if (filter === '0-7') return ageDays >= 0 && ageDays <= 7;
  if (filter === '8-30') return ageDays >= 8 && ageDays <= 30;
  return ageDays >= 31;
}

function latestTimestamp(current: string | null, candidate: string | null): string | null {
  if (!candidate) return current;
  if (!current) return candidate;
  return Date.parse(candidate) > Date.parse(current) ? candidate : current;
}

export function groupPermanentReceivables(
  rows: ReceivableSaleInput[],
  options: {
    today?: string;
    branchId?: string;
    advisorId?: string;
    aging?: AgingFilter;
  } = {},
): PermanentReceivablesResult {
  const today = options.today || businessDate();
  const branchId = options.branchId && options.branchId !== 'all' ? options.branchId : null;
  const advisorId = options.advisorId && options.advisorId !== 'all' ? options.advisorId : null;
  const aging = options.aging || 'all';

  const normalized: ReceivableSaleRow[] = [];

  for (const row of rows) {
    if (branchId && row.branch_id !== branchId) continue;
    if (advisorId && (row.advisor_id || 'unassigned') !== advisorId) continue;

    const balanceCents = Math.max(0, cents(row.balance));
    const creditBalanceCents = Math.max(0, cents(row.customer_credit));
    if (balanceCents <= 0 && creditBalanceCents <= 0) continue;

    const saleDate = businessDate(row.created_at);
    const ageDays = diffBusinessDays(saleDate, today);
    const dueDate = row.due_date ? row.due_date.slice(0, 10) : null;

    normalized.push({
      id: row.id,
      saleCode: row.sale_code || row.id.slice(0, 8),
      customerId: row.customer_id || null,
      customerName: (row.customer_name || '').trim() || 'Cliente sin identificar',
      customerPhone: row.customer_phone || null,
      branchId: row.branch_id || null,
      branchName: row.branch_name || 'Sucursal',
      advisorId: row.advisor_id || null,
      advisorName: row.advisor_name || 'Sin asesora',
      createdAt: row.created_at,
      saleDate,
      adjustedTotalCents: Math.max(0, cents(row.adjusted_total)),
      collectedCents: Math.max(0, cents(row.collected)),
      balanceCents,
      creditBalanceCents,
      returnedValueCents: Math.max(0, cents(row.returned_value)),
      settledRefundCents: Math.max(0, cents(row.settled_refund)),
      pendingRefundCents: Math.max(0, cents(row.pending_refund)),
      lastPaymentAt: row.last_payment_at || null,
      ageDays,
      dueDate,
      isPastDue: Boolean(dueDate && balanceCents > 0 && today > dueDate),
    });
  }

  // Group strictly by customer_id. Never merge by name or phone automatically.
  const groups = new Map<string, CustomerReceivableGroup>();
  const unidentifiedSales: ReceivableSaleRow[] = [];

  for (const sale of normalized) {
    if (!sale.customerId) {
      if (matchesAgingFilter(sale.ageDays, aging)) {
        unidentifiedSales.push(sale);
      }
      continue;
    }

    let group = groups.get(sale.customerId);
    if (!group) {
      group = {
        customerId: sale.customerId,
        customerName: sale.customerName,
        customerPhone: sale.customerPhone,
        totalBalanceCents: 0,
        creditBalanceCents: 0,
        openOrdersCount: 0,
        oldestSaleDate: sale.saleDate,
        agingDays: sale.ageDays,
        lastPaymentAt: sale.lastPaymentAt,
        branchIds: [],
        advisorIds: [],
        sales: [],
      };
      groups.set(sale.customerId, group);
    }

    group.sales.push(sale);
    group.totalBalanceCents += sale.balanceCents;
    group.creditBalanceCents += sale.creditBalanceCents;
    if (sale.balanceCents > 0) group.openOrdersCount += 1;
    if (sale.saleDate < group.oldestSaleDate) {
      group.oldestSaleDate = sale.saleDate;
      group.agingDays = sale.ageDays;
    } else if (sale.saleDate === group.oldestSaleDate) {
      group.agingDays = Math.max(group.agingDays, sale.ageDays);
    }
    group.lastPaymentAt = latestTimestamp(group.lastPaymentAt, sale.lastPaymentAt);
    if (sale.branchId && !group.branchIds.includes(sale.branchId)) group.branchIds.push(sale.branchId);
    if (sale.advisorId && !group.advisorIds.includes(sale.advisorId)) group.advisorIds.push(sale.advisorId);
  }

  const customers = [...groups.values()]
    .filter((group) => matchesAgingFilter(group.agingDays, aging))
    .map((group) => ({
      ...group,
      sales: [...group.sales].sort((a, b) => (
        a.saleDate.localeCompare(b.saleDate)
        || b.balanceCents - a.balanceCents
        || a.id.localeCompare(b.id)
      )),
    }))
    .sort((a, b) => (
      b.totalBalanceCents - a.totalBalanceCents
      || a.oldestSaleDate.localeCompare(b.oldestSaleDate)
      || a.customerId.localeCompare(b.customerId)
    ));

  unidentifiedSales.sort((a, b) => (
    b.balanceCents - a.balanceCents
    || a.saleDate.localeCompare(b.saleDate)
    || a.id.localeCompare(b.id)
  ));

  const identifiedBalanceCents = customers.reduce((sum, item) => sum + item.totalBalanceCents, 0);
  const unidentifiedBalanceCents = unidentifiedSales.reduce((sum, item) => sum + item.balanceCents, 0);
  const totalCreditCents = customers.reduce((sum, item) => sum + item.creditBalanceCents, 0)
    + unidentifiedSales.reduce((sum, item) => sum + item.creditBalanceCents, 0);
  const openOrdersCount = customers.reduce((sum, item) => sum + item.openOrdersCount, 0)
    + unidentifiedSales.filter((sale) => sale.balanceCents > 0).length;

  return {
    customers,
    unidentifiedSales,
    totalBalanceCents: identifiedBalanceCents + unidentifiedBalanceCents,
    totalCreditCents,
    identifiedBalanceCents,
    unidentifiedBalanceCents,
    openOrdersCount,
  };
}

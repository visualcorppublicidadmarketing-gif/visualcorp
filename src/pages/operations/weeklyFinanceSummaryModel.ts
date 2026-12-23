export const FINANCE_TIME_ZONE = 'America/Guayaquil';

export const PAYMENT_METHODS = [
  { id: 'cash', label: 'Efectivo', color: '#17866f' },
  { id: 'transfer', label: 'Transferencia', color: '#3977c5' },
  { id: 'card', label: 'Tarjeta', color: '#8a59c4' },
  { id: 'cheque', label: 'Cheque', color: '#d08b31' },
  { id: 'other', label: 'Otros', color: '#718096' },
] as const;

export type PaymentMethodId = (typeof PAYMENT_METHODS)[number]['id'];

export function businessDate(value: string | Date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: FINANCE_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(value));
  const part = (type: string) => parts.find((item) => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function mondayOf(date: string) {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() - ((parsed.getUTCDay() + 6) % 7));
  return parsed.toISOString().slice(0, 10);
}

export function addDays(date: string, count: number) {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + count);
  return parsed.toISOString().slice(0, 10);
}

// Ecuador continental uses UTC-05:00. Querying this boundary keeps the
// database timestamp range aligned with the week shown in the interface.
export function businessDayBoundary(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 5)).toISOString();
}

export function cents(value: number | string | null | undefined) {
  return Math.round(Number(value || 0) * 100);
}

type WeeklySaleAttribution = {
  status: string;
  total: number | string;
  created_at: string;
};

type WeeklyRefundSettlementAttribution = {
  amount: number | string;
  settled_at: string;
};

function isInBusinessWeek(value: string, weekStart: string) {
  const date = businessDate(value);
  return date >= weekStart && date < addDays(weekStart, 7);
}

export function summarizeWeeklyAttribution(
  sales: WeeklySaleAttribution[],
  refundSettlements: WeeklyRefundSettlementAttribution[],
  weekStart: string,
) {
  const weeklySales = sales.filter((sale) => (
    sale.status === 'confirmed' && isInBusinessWeek(sale.created_at, weekStart)
  ));
  const weeklyRefunds = refundSettlements.filter((refund) => (
    isInBusinessWeek(refund.settled_at, weekStart)
  ));

  return {
    salesCents: weeklySales.reduce((sum, sale) => sum + cents(sale.total), 0),
    saleCount: weeklySales.length,
    refundsCents: weeklyRefunds.reduce((sum, refund) => sum + cents(refund.amount), 0),
    refundCount: weeklyRefunds.length,
  };
}

export function normalizePaymentMethod(value: string | null | undefined): PaymentMethodId {
  const method = String(value || '').trim().toLowerCase();
  if (method === 'cash' || method === 'transfer' || method === 'card' || method === 'cheque') return method;
  if (method === 'check') return 'cheque';
  return 'other';
}

export function weekdayLabel(date: string, options: Intl.DateTimeFormatOptions = { weekday: 'long' }) {
  return new Intl.DateTimeFormat('es-EC', { ...options, timeZone: FINANCE_TIME_ZONE })
    .format(new Date(`${date}T12:00:00Z`));
}

export function dateLabel(date: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat('es-EC', { ...options, timeZone: FINANCE_TIME_ZONE })
    .format(new Date(`${date}T12:00:00Z`));
}

export type WeeklyReconciliationSale = {
  id: string;
  status: string;
  total: number | string;
  created_at: string;
};

export type WeeklyReconciliationPayment = {
  sale_id: string;
  amount: number | string;
  created_at: string;
};

export type WeeklyReconciliationAdjustment = {
  sale_id?: string;
  /** Signed cents or currency impact on receivables. Negative reduces debt (returns/cancellations). Positive restores debt (settled refund cash paid back). */
  amount: number | string;
  occurred_at: string;
  kind: 'return' | 'refund_settlement' | 'cancellation' | 'adjustment';
};

export type WeeklyReconciliationSummary = {
  openingBalanceCents: number;
  newObligationsCents: number;
  paymentsCollectedCents: number;
  adjustmentsCents: number;
  closingBalanceCents: number;
  creditBalanceCents: number;
  reconciliationPending: boolean;
  reconciliationReason: string | null;
};

/**
 * Computes weekly receivables reconciliation strictly from dated events.
 * Sales keep their original date; payments are counted in the week collected;
 * credits (overpayments) are reported separately from debt.
 */
export function summarizeWeeklyReconciliation(params: {
  sales: WeeklyReconciliationSale[];
  payments: WeeklyReconciliationPayment[];
  adjustments?: WeeklyReconciliationAdjustment[];
  weekStart: string;
  historyComplete?: boolean;
  historyGapReason?: string | null;
}): WeeklyReconciliationSummary {
  const { sales, payments, adjustments = [], weekStart } = params;
  const weekEnd = addDays(weekStart, 7);
  const historyComplete = params.historyComplete !== false;

  const balanceBySale = new Map<string, number>();
  const addToSale = (saleId: string, deltaCents: number) => {
    balanceBySale.set(saleId, (balanceBySale.get(saleId) || 0) + deltaCents);
  };

  let newObligationsCents = 0;
  let paymentsCollectedCents = 0;
  let adjustmentsCents = 0;

  const sumNetDebtAndCredit = () => {
    let debt = 0;
    let credit = 0;
    balanceBySale.forEach((value) => {
      if (value > 0) debt += value;
      else if (value < 0) credit += Math.abs(value);
    });
    return { debt, credit };
  };

  // Accumulate everything strictly BEFORE weekStart for opening balance.
  for (const sale of sales) {
    if (sale.status !== 'confirmed') continue;
    const date = businessDate(sale.created_at);
    if (date < weekStart) {
      addToSale(sale.id, cents(sale.total));
    }
  }
  for (const payment of payments) {
    const date = businessDate(payment.created_at);
    if (date < weekStart) {
      addToSale(payment.sale_id, -cents(payment.amount));
    }
  }
  for (const adj of adjustments) {
    const date = businessDate(adj.occurred_at);
    if (date < weekStart && adj.sale_id) {
      const impact = adj.kind === 'refund_settlement' ? cents(adj.amount) : -Math.abs(cents(adj.amount));
      addToSale(adj.sale_id, impact);
    }
  }

  const opening = sumNetDebtAndCredit();

  // Accumulate events INSIDE [weekStart, weekEnd).
  for (const sale of sales) {
    if (sale.status !== 'confirmed') continue;
    const date = businessDate(sale.created_at);
    if (date >= weekStart && date < weekEnd) {
      const amount = cents(sale.total);
      newObligationsCents += amount;
      addToSale(sale.id, amount);
    }
  }
  for (const payment of payments) {
    const date = businessDate(payment.created_at);
    if (date >= weekStart && date < weekEnd) {
      const amount = cents(payment.amount);
      paymentsCollectedCents += amount;
      addToSale(payment.sale_id, -amount);
    }
  }
  for (const adj of adjustments) {
    const date = businessDate(adj.occurred_at);
    if (date >= weekStart && date < weekEnd) {
      const impact = adj.kind === 'refund_settlement' ? cents(adj.amount) : -Math.abs(cents(adj.amount));
      adjustmentsCents += impact;
      if (adj.sale_id) addToSale(adj.sale_id, impact);
    }
  }

  const closing = sumNetDebtAndCredit();

  return {
    openingBalanceCents: opening.debt,
    newObligationsCents,
    paymentsCollectedCents,
    adjustmentsCents,
    closingBalanceCents: closing.debt,
    creditBalanceCents: closing.credit,
    reconciliationPending: !historyComplete,
    reconciliationReason: !historyComplete
      ? (params.historyGapReason || 'Faltan movimientos históricos anteriores a esta semana; el saldo inicial requiere conciliación.')
      : null,
  };
}

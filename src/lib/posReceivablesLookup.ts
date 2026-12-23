export type POSReceivableSummary = {
  items: Record<string, any>[];
  totalBalance: number;
  count: number;
  transferNote: string;
};

const normalize = (value: unknown) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export function getSaleBalanceDue(sale: Record<string, any>): number {
  if (sale.balance_due != null && Number.isFinite(Number(sale.balance_due))) {
    return Math.max(0, Math.round((Number(sale.balance_due) + Number.EPSILON) * 100) / 100);
  }
  if (sale.balance != null && Number.isFinite(Number(sale.balance))) {
    return Math.max(0, Math.round((Number(sale.balance) + Number.EPSILON) * 100) / 100);
  }
  const total = Number(sale.total) || 0;
  const paid = Number(sale.paid_total ?? sale.paid ?? sale.amountPaid ?? 0) || 0;
  return Math.max(0, Math.round((total - paid + Number.EPSILON) * 100) / 100);
}

export function filterPOSReceivables(
  sales: readonly Record<string, any>[],
  query = '',
): POSReceivableSummary {
  const needle = normalize(query);
  const items = sales
    .filter((sale) => {
      const status = String(sale.status || '').toLowerCase();
      if (status === 'void' || status === 'cancelled' || status === 'canceled' || status === 'refunded') {
        return false;
      }
      const balance = getSaleBalanceDue(sale);
      if (balance <= 0) return false;
      if (!needle) return true;
      const haystack = normalize([
        sale.sale_code,
        sale.code,
        sale.customer_name,
        sale.customer,
        sale.branch_name,
        sale.branch_code,
      ].join(' '));
      return haystack.includes(needle);
    })
    .map((sale) => ({ ...sale, balance_due: getSaleBalanceDue(sale) }));

  const totalBalance = Math.round(
    (items.reduce((sum, item) => sum + item.balance_due, 0) + Number.EPSILON) * 100,
  ) / 100;

  return {
    items,
    totalBalance,
    count: items.length,
    transferNote: 'Un comprobante de transferencia no implica confirmación bancaria automática.',
  };
}

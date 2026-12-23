import { getSaleBalanceDue } from './posReceivablesLookup.ts';

export type POSDeliveryEligibility = {
  eligible: boolean;
  statusLabel: string;
  pendingItemsCount: number;
  balanceDue: number;
  warningNote: string;
};

export function summarizePOSDeliveryEligibility(
  sale: Record<string, any>,
  options: { canDeliver: boolean },
): POSDeliveryEligibility {
  const status = String(sale.status || '').toLowerCase();
  const isCancelled = status === 'void' || status === 'cancelled' || status === 'canceled' || status === 'refunded';
  const lines = Array.isArray(sale.lines) ? sale.lines : Array.isArray(sale.sale_lines) ? sale.sale_lines : [];
  const pendingItemsCount = lines.length
    ? lines.filter((line: any) => {
      const qty = Number(line.quantity) || 0;
      const delivered = Number(line.delivered_quantity ?? line.fulfilled_quantity ?? 0) || 0;
      return qty > delivered;
    }).length
    : (sale.delivery_status === 'delivered' ? 0 : 1);

  const balanceDue = getSaleBalanceDue(sale);
  const eligible = options.canDeliver && !isCancelled && pendingItemsCount > 0;

  const statusLabel = isCancelled
    ? 'Venta anulada o devuelta'
    : !options.canDeliver
      ? 'Sin permiso de entrega'
      : pendingItemsCount === 0
        ? 'Entregada por completo'
        : balanceDue > 0
          ? 'Pendiente de entrega con saldo'
          : 'Lista para entrega';

  return {
    eligible,
    statusLabel,
    pendingItemsCount,
    balanceDue,
    warningNote: 'Registrar una entrega parcial no genera un cobro ni marca como entregado lo pendiente.',
  };
}

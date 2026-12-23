export type POSParkedBranchGroup = {
  branchId: string;
  branchName: string;
  orders: Record<string, any>[];
  totalAmount: number;
};

export function groupParkedOrdersByBranch(
  orders: readonly Record<string, any>[],
  branchNames: Record<string, string>,
): POSParkedBranchGroup[] {
  const groups = new Map<string, POSParkedBranchGroup>();
  for (const order of orders) {
    const branchId = String(order.branch_id || 'sin-sucursal');
    const branchName = branchNames[branchId] || String(order.branch_name || 'Sucursal');
    const existing = groups.get(branchId);
    const amount = Number(order.total) || 0;
    if (existing) {
      existing.orders.push(order);
      existing.totalAmount = Math.round((existing.totalAmount + amount + Number.EPSILON) * 100) / 100;
    } else {
      groups.set(branchId, {
        branchId,
        branchName,
        orders: [order],
        totalAmount: Math.round((amount + Number.EPSILON) * 100) / 100,
      });
    }
  }
  return [...groups.values()].sort((a, b) => a.branchName.localeCompare(b.branchName, 'es'));
}

export function detectParkedOrderConflict(input: {
  loadedUpdatedAt?: string | null;
  latestUpdatedAt?: string | null;
  currentUserId?: string | null;
  updatedBy?: string | null;
}): { hasConflict: boolean; message: string | null } {
  const loaded = String(input.loadedUpdatedAt || '').trim();
  const latest = String(input.latestUpdatedAt || '').trim();
  if (!loaded || !latest || loaded === latest) {
    return { hasConflict: false, message: null };
  }
  const byOther = Boolean(input.updatedBy && input.currentUserId && input.updatedBy !== input.currentUserId);
  return {
    hasConflict: true,
    message: byOther
      ? 'Otro usuario modificó esta orden en espera. Revisa antes de sobrescribirla.'
      : 'Esta orden cambió en otra ventana. Recarga la versión reciente antes de guardar.',
  };
}

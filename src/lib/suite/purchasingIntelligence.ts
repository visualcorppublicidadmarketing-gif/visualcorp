export function consolidateMaterialRequests(
  requests: ReadonlyArray<{ id: string; materialName: string; unit: string; quantity: number; status?: string }>,
): Array<{ key: string; materialName: string; unit: string; totalQuantity: number; sourceIds: string[] }> {
  const groups = new Map<string, { key: string; materialName: string; unit: string; totalQuantity: number; sourceIds: string[] }>();
  for (const req of requests) {
    const status = String(req.status || 'pending').toLowerCase();
    if (status === 'cancelled' || status === 'canceled' || status === 'received' || status === 'done') continue;
    const mat = String(req.materialName || '').trim();
    const unit = String(req.unit || 'u.').trim();
    const qty = Number(req.quantity) || 0;
    if (!mat || qty <= 0) continue;
    const key = `${mat.toLowerCase()}::${unit.toLowerCase()}`;
    const existing = groups.get(key);
    if (existing) {
      existing.totalQuantity = Math.round((existing.totalQuantity + qty + Number.EPSILON) * 10000) / 10000;
      existing.sourceIds.push(req.id);
    } else {
      groups.set(key, { key, materialName: mat, unit, totalQuantity: qty, sourceIds: [req.id] });
    }
  }
  return [...groups.values()].sort((a, b) => b.sourceIds.length - a.sourceIds.length || a.materialName.localeCompare(b.materialName, 'es'));
}

export function compareSuppliers(
  quotes: ReadonlyArray<{ supplierId: string; name: string; unitPrice: number; deliveryDays: number; qualityScore: number }>,
): Array<{ supplierId: string; name: string; unitPrice: number; deliveryDays: number; qualityScore: number; totalScore: number; recommended: boolean }> {
  if (!quotes.length) return [];
  const minPrice = Math.min(...quotes.map((q) => Math.max(0.0001, q.unitPrice)));
  const minDays = Math.min(...quotes.map((q) => Math.max(0.5, q.deliveryDays)));

  const scored = quotes.map((q) => {
    const priceScore = (minPrice / Math.max(0.0001, q.unitPrice)) * 50;
    const deliveryScore = (minDays / Math.max(0.5, q.deliveryDays)) * 25;
    const qualityPart = Math.max(0, Math.min(100, q.qualityScore)) * 0.25;
    const totalScore = Math.round((priceScore + deliveryScore + qualityPart) * 10) / 10;
    return { ...q, totalScore, recommended: false };
  }).sort((a, b) => b.totalScore - a.totalScore);

  if (scored[0]) scored[0].recommended = true;
  return scored;
}

export function validateThreeWayMatch(input: {
  poQty: number;
  poUnitPrice: number;
  receivedQty: number;
  invoicedQty: number;
  invoicedUnitPrice: number;
  tolerancePct?: number;
}): {
  matched: boolean;
  authorizePayment: boolean;
  discrepancies: string[];
} {
  const tolerance = Math.max(0, input.tolerancePct ?? 0);
  const discrepancies: string[] = [];

  if (input.invoicedQty > input.receivedQty) {
    discrepancies.push(`Cantidad facturada (${input.invoicedQty}) supera la recibida (${input.receivedQty}).`);
  }
  if (input.receivedQty > input.poQty) {
    discrepancies.push(`Cantidad recibida (${input.receivedQty}) supera la ordenada (${input.poQty}).`);
  }
  const maxAllowedPrice = input.poUnitPrice * (1 + tolerance / 100);
  if (input.invoicedUnitPrice > maxAllowedPrice + 0.0001) {
    discrepancies.push(`Precio facturado ($${input.invoicedUnitPrice.toFixed(2)}) supera el precio de orden ($${input.poUnitPrice.toFixed(2)}).`);
  }

  return {
    matched: discrepancies.length === 0,
    authorizePayment: discrepancies.length === 0,
    discrepancies,
  };
}

export function rankPendingPurchasesByJobImpact(
  purchases: ReadonlyArray<{ id: string; materialName: string; impactedJobsCount: number; earliestDueAt?: string | null; urgent?: boolean }>,
): Array<{ id: string; materialName: string; impactedJobsCount: number; earliestDueAt?: string | null; urgent?: boolean; priority: 'alta' | 'media' | 'normal' }> {
  return [...purchases]
    .map((item) => ({
      ...item,
      priority: (item.urgent || item.impactedJobsCount >= 3
        ? 'alta'
        : item.impactedJobsCount >= 1
          ? 'media'
          : 'normal') as 'alta' | 'media' | 'normal',
    }))
    .sort((a, b) => {
      if (Boolean(b.urgent) !== Boolean(a.urgent)) return b.urgent ? 1 : -1;
      if (b.impactedJobsCount !== a.impactedJobsCount) return b.impactedJobsCount - a.impactedJobsCount;
      const aDue = a.earliestDueAt ? Date.parse(a.earliestDueAt) : Infinity;
      const bDue = b.earliestDueAt ? Date.parse(b.earliestDueAt) : Infinity;
      return aDue - bDue;
    });
}

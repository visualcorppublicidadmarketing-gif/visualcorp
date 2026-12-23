export type POSMarginVisibilityResult =
  | { visible: false }
  | { visible: true; marginAmount: number | null; marginPercent: number | null; label: string };

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function resolvePOSMarginSummary(input: {
  canViewCosts: boolean;
  revenue: number;
  totalCost: number | null | undefined;
  costsComplete: boolean;
}): POSMarginVisibilityResult {
  if (!input.canViewCosts) {
    return { visible: false };
  }

  if (
    !input.costsComplete
    || input.totalCost == null
    || !Number.isFinite(Number(input.totalCost))
    || !Number.isFinite(Number(input.revenue))
    || Number(input.revenue) <= 0
  ) {
    return {
      visible: true,
      marginAmount: null,
      marginPercent: null,
      label: 'Sin dato',
    };
  }

  const revenue = Number(input.revenue);
  const cost = Math.max(0, Number(input.totalCost));
  const marginAmount = round2(revenue - cost);
  const marginPercent = round2((marginAmount / revenue) * 100);
  return {
    visible: true,
    marginAmount,
    marginPercent,
    label: `$${marginAmount.toFixed(2)} (${marginPercent.toFixed(1)}%)`,
  };
}

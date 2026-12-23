export type MaterialStockInput = {
  materialId: string;
  name: string;
  unit: string;
  onHandQty: number;
  reservedQty: number;
  minBufferQty?: number;
};

export type MaterialRequirementInput = {
  materialId: string;
  requiredQty: number;
  jobCode?: string;
};

export type MaterialReadinessItem = {
  materialId: string;
  name: string;
  unit: string;
  onHandQty: number;
  reservedQty: number;
  availableQty: number;
  requiredQty: number;
  shortageQty: number;
  suggestedPurchaseQty: number;
  status: 'ok' | 'low' | 'shortage';
};

export type MaterialReadinessSummary = {
  items: MaterialReadinessItem[];
  shortageCount: number;
  lowCount: number;
  readyToProduce: boolean;
};

export function evaluateMaterialReadiness(params: {
  materials: MaterialStockInput[];
  upcomingRequirements: MaterialRequirementInput[];
}): MaterialReadinessSummary {
  const demandByMaterial = new Map<string, number>();
  for (const req of params.upcomingRequirements) {
    if (req.requiredQty <= 0) continue;
    demandByMaterial.set(req.materialId, (demandByMaterial.get(req.materialId) || 0) + req.requiredQty);
  }

  const items: MaterialReadinessItem[] = params.materials.map((mat) => {
    const onHandQty = Math.max(0, Number(mat.onHandQty || 0));
    const reservedQty = Math.max(0, Number(mat.reservedQty || 0));
    const availableQty = Math.max(0, onHandQty - reservedQty);
    const requiredQty = Math.max(0, demandByMaterial.get(mat.materialId) || 0);
    const minBufferQty = Math.max(0, Number(mat.minBufferQty || 0));
    const shortageQty = Math.max(0, requiredQty - availableQty);
    const suggestedPurchaseQty = shortageQty > 0
      ? Number((shortageQty + minBufferQty).toFixed(2))
      : 0;
    const status: 'ok' | 'low' | 'shortage' = shortageQty > 0
      ? 'shortage'
      : availableQty - requiredQty <= minBufferQty && minBufferQty > 0
        ? 'low'
        : 'ok';

    return {
      materialId: mat.materialId,
      name: mat.name,
      unit: mat.unit,
      onHandQty,
      reservedQty,
      availableQty: Number(availableQty.toFixed(2)),
      requiredQty: Number(requiredQty.toFixed(2)),
      shortageQty: Number(shortageQty.toFixed(2)),
      suggestedPurchaseQty,
      status,
    };
  });

  const shortageCount = items.filter((item) => item.status === 'shortage').length;
  const lowCount = items.filter((item) => item.status === 'low').length;

  return {
    items: items.sort((a, b) => {
      const rank = { shortage: 0, low: 1, ok: 2 };
      return rank[a.status] - rank[b.status] || b.shortageQty - a.shortageQty || a.name.localeCompare(b.name, 'es');
    }),
    shortageCount,
    lowCount,
    readyToProduce: shortageCount === 0,
  };
}

export type JobProfitabilityInput = {
  soldNetCents: number | null;
  materialCostCents: number | null;
  wasteCostCents?: number | null;
  extraCostCents?: number | null;
  hasCompleteCosts: boolean;
};

export type JobProfitabilitySummary = {
  soldNetCents: number | null;
  materialCostCents: number;
  wasteCostCents: number;
  extraCostCents: number;
  totalCostCents: number | null;
  marginCents: number | null;
  marginRate: number | null;
  wasteRatio: number | null;
  missingCost: boolean;
  negativeMargin: boolean;
};

export function evaluateJobProfitability(input: JobProfitabilityInput): JobProfitabilitySummary {
  const materialCostCents = Math.max(0, Math.round(input.materialCostCents ?? 0));
  const wasteCostCents = Math.max(0, Math.round(input.wasteCostCents ?? 0));
  const extraCostCents = Math.max(0, Math.round(input.extraCostCents ?? 0));

  if (!input.hasCompleteCosts || input.soldNetCents === null || input.materialCostCents === null) {
    return {
      soldNetCents: input.soldNetCents,
      materialCostCents,
      wasteCostCents,
      extraCostCents,
      totalCostCents: null,
      marginCents: null,
      marginRate: null,
      wasteRatio: null,
      missingCost: true,
      negativeMargin: false,
    };
  }

  const totalCostCents = materialCostCents + wasteCostCents + extraCostCents;
  const marginCents = Math.round(input.soldNetCents) - totalCostCents;
  const marginRate = input.soldNetCents > 0 ? marginCents / input.soldNetCents : null;
  const wasteRatio = totalCostCents > 0 ? wasteCostCents / totalCostCents : 0;

  return {
    soldNetCents: Math.round(input.soldNetCents),
    materialCostCents,
    wasteCostCents,
    extraCostCents,
    totalCostCents,
    marginCents,
    marginRate,
    wasteRatio,
    missingCost: false,
    negativeMargin: marginCents < 0,
  };
}

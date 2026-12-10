export type LabelMaterialId = 'vinil_normal' | 'vinil_laminado';
export type LabelSheetKind = 'full' | 'half' | 'quarter' | 'custom';

export const DESIGN_SUGGESTED_FEE = 5;
export const DESIGN_COMPLEXITY_NOTE =
  'Valor referencial desde $5 (varía según complejidad: sticker de logo simple, etiqueta de cumpleaños o etiqueta profesional de producto).';

export const LABEL_CATALOG_REFS: Record<
  LabelMaterialId,
  {
    full: { id: string; sku: string; name: string };
    half: { id: string; sku: string; name: string };
  }
> = {
  vinil_normal: {
    full: {
      id: 'etiquetas_vinil_normal_plancha',
      sku: 'SV221',
      name: 'Etiquetas en Vinil Normal — Plancha (90 × 90 cm)',
    },
    half: {
      id: 'etiquetas_vinil_normal_media_plancha',
      sku: 'SV222',
      name: 'Etiquetas en Vinil Normal — Media Plancha (90 × 45 cm)',
    },
  },
  vinil_laminado: {
    full: {
      id: 'etiquetas_vinil_laminado_plancha',
      sku: 'SV223',
      name: 'Etiquetas en Vinil Normal + Laminación — Plancha (90 × 90 cm)',
    },
    half: {
      id: 'etiquetas_vinil_laminado_media_plancha',
      sku: 'SV224',
      name: 'Etiquetas en Vinil Normal + Laminación — Media Plancha (90 × 45 cm)',
    },
  },
};

export type LabelMaterialPricing = {
  id: LabelMaterialId;
  label: string;
  shortLabel: string;
  description: string;
  fullSheetPrice: number;
  halfSheetPrice: number;
  tier3PlusPrice: number;
  tier10PlusPrice: number;
};

export const LABEL_PRICING: Record<LabelMaterialId, LabelMaterialPricing> = {
  vinil_normal: {
    id: 'vinil_normal',
    label: 'Vinil Normal',
    shortLabel: 'Vinil Normal',
    description: 'Adhesivo blanco o transparente con troquelado incluido. Ideal para empaques, vasos, cajas y stickers.',
    fullSheetPrice: 15,
    halfSheetPrice: 8,
    tier3PlusPrice: 12,
    tier10PlusPrice: 8,
  },
  vinil_laminado: {
    id: 'vinil_laminado',
    label: 'Vinil Normal + Laminación',
    shortLabel: 'Vinil + Laminación',
    description: 'Protección extra contra roce, agua y rayos UV. Recomendado para envases refrigerados o uso frecuente.',
    fullSheetPrice: 20,
    halfSheetPrice: 10,
    tier3PlusPrice: 15,
    tier10PlusPrice: 12,
  },
};

export function getFullSheetUnitPrice(material: LabelMaterialId, fullSheets: number): number {
  const pricing = LABEL_PRICING[material];
  if (fullSheets >= 10) return pricing.tier10PlusPrice;
  if (fullSheets >= 3) return pricing.tier3PlusPrice;
  return pricing.fullSheetPrice;
}

export function getFullSheetTierLabel(fullSheets: number): string {
  if (fullSheets >= 10) return 'Escala 10+ planchas';
  if (fullSheets >= 3) return 'Escala 3+ planchas';
  return 'Tarifa base (1–2 planchas)';
}

export function calculateLabelSheetOrderPrice(params: {
  material: LabelMaterialId;
  fullSheets: number;
  halfSheets: number;
  includeDesign?: boolean;
}) {
  const pricing = LABEL_PRICING[params.material];
  const fullQty = Math.max(0, Math.floor(params.fullSheets));
  const halfQty = Math.max(0, Math.floor(params.halfSheets));
  const fullUnitPrice = fullQty > 0 ? getFullSheetUnitPrice(params.material, fullQty) : pricing.fullSheetPrice;
  const fullSubtotal = fullQty * fullUnitPrice;
  const halfSubtotal = halfQty * pricing.halfSheetPrice;
  const designTotal = params.includeDesign ? DESIGN_SUGGESTED_FEE : 0;
  const materialTotal = fullSubtotal + halfSubtotal;
  return {
    fullSheets: fullQty,
    halfSheets: halfQty,
    fullUnitPrice,
    halfUnitPrice: pricing.halfSheetPrice,
    fullSubtotal,
    halfSubtotal,
    materialTotal,
    designTotal,
    total: materialTotal + designTotal,
    tierLabel: fullQty > 0 ? getFullSheetTierLabel(fullQty) : 'Media plancha',
  };
}

export type OptimalSheetBreakdown = {
  fullSheets: number;
  halfSheets: number;
  totalLabelsProduced: number;
  surplusLabels: number;
  materialTotal: number;
  fullUnitPrice: number;
  halfUnitPrice: number;
  tierLabel: string;
  usedHalfCombo: boolean;
};

export function findOptimalSheetCombination(
  material: LabelMaterialId,
  targetLabels: number,
  labelsPerFullSheet: number,
  labelsPerHalfSheet: number,
): OptimalSheetBreakdown | null {
  if (!Number.isFinite(targetLabels) || targetLabels <= 0 || labelsPerFullSheet <= 0) {
    return null;
  }

  const target = Math.ceil(targetLabels);
  const fullOnlyCount = Math.ceil(target / labelsPerFullSheet);
  const fullOnlyPrice = calculateLabelSheetOrderPrice({
    material,
    fullSheets: fullOnlyCount,
    halfSheets: 0,
  });

  let best: OptimalSheetBreakdown = {
    fullSheets: fullOnlyCount,
    halfSheets: 0,
    totalLabelsProduced: fullOnlyCount * labelsPerFullSheet,
    surplusLabels: fullOnlyCount * labelsPerFullSheet - target,
    materialTotal: fullOnlyPrice.materialTotal,
    fullUnitPrice: fullOnlyPrice.fullUnitPrice,
    halfUnitPrice: fullOnlyPrice.halfUnitPrice,
    tierLabel: fullOnlyPrice.tierLabel,
    usedHalfCombo: false,
  };

  if (labelsPerHalfSheet > 0) {
    const baseFull = Math.max(0, fullOnlyCount - 1);
    const remaining = Math.max(0, target - baseFull * labelsPerFullSheet);
    if (remaining > 0 && remaining <= labelsPerHalfSheet) {
      const comboPrice = calculateLabelSheetOrderPrice({
        material,
        fullSheets: baseFull,
        halfSheets: 1,
      });
      if (comboPrice.materialTotal < best.materialTotal) {
        const produced = baseFull * labelsPerFullSheet + labelsPerHalfSheet;
        best = {
          fullSheets: baseFull,
          halfSheets: 1,
          totalLabelsProduced: produced,
          surplusLabels: produced - target,
          materialTotal: comboPrice.materialTotal,
          fullUnitPrice: comboPrice.fullUnitPrice,
          halfUnitPrice: comboPrice.halfUnitPrice,
          tierLabel: comboPrice.tierLabel,
          usedHalfCombo: true,
        };
      }
    }
  }

  return best;
}

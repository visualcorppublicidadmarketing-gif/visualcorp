import { calculatePOSLine, formatPOSLineDescription, type POSPriceTier } from './posPricing.ts';

export type POSSiblingLineOverrides = {
  newKey: string;
  quantity?: number;
  widthCm?: number;
  heightCm?: number;
  tier?: POSPriceTier;
  optionChoice?: string;
  finishing?: Record<string, unknown>;
  nameSuffix?: string;
};

export function createPOSSiblingLine<T extends Record<string, any>>(
  sourceLine: T,
  product: Record<string, any> | null | undefined,
  overrides: POSSiblingLineOverrides,
): T {
  const nextMode: 'quantity' | 'area' = sourceLine.mode === 'area' ? 'area' : 'quantity';
  const nextQuantity = Math.max(1, Math.round(Number(overrides.quantity ?? sourceLine.quantity) || 1));
  const nextWidthCm = nextMode === 'area' ? Number(overrides.widthCm ?? sourceLine.widthCm ?? 0) : null;
  const nextHeightCm = nextMode === 'area' ? Number(overrides.heightCm ?? sourceLine.heightCm ?? 0) : null;
  const nextTier: POSPriceTier = overrides.tier
    ?? (sourceLine.pricingTier === 'instalacion' || sourceLine.pricingTier === 'corporativo' ? sourceLine.pricingTier : 'pvp');
  const nextOptionChoice = overrides.optionChoice ?? sourceLine.optionChoice ?? '';
  const nextFinishing = overrides.finishing ? { ...overrides.finishing } : (sourceLine.finishing ? { ...sourceLine.finishing } : undefined);
  const nextName = overrides.nameSuffix ? `${sourceLine.name} · ${overrides.nameSuffix}` : String(sourceLine.name || '');

  const clone: Record<string, any> = {
    ...sourceLine,
    key: overrides.newKey,
    name: nextName,
    quantity: nextQuantity,
    widthCm: nextWidthCm,
    heightCm: nextHeightCm,
    pricingTier: nextTier,
    optionChoice: nextOptionChoice,
    ...(nextFinishing ? { finishing: nextFinishing } : {}),
  };

  if (product && !sourceLine.customUnitPriceApplied) {
    const calc = calculatePOSLine({
      product,
      mode: nextMode,
      quantity: nextQuantity,
      widthCm: nextWidthCm ?? undefined,
      heightCm: nextHeightCm ?? undefined,
      tier: nextTier,
      optionChoice: nextOptionChoice,
      lineDiscountPercent: Number(sourceLine.lineDiscountPercent || 0),
    });

    if (calc) {
      clone.billingQuantity = calc.billedQuantity;
      clone.unit = calc.unit;
      clone.unitPrice = calc.unitPrice;
      clone.baseUnitPrice = calc.baseUnitPrice;
      clone.total = calc.total;
      clone.areaPerPiece = nextMode === 'area' ? calc.areaPerPiece : null;
      clone.areaTotal = nextMode === 'area' ? calc.areaTotal : null;
      clone.description = formatPOSLineDescription({
        name: nextName,
        mode: nextMode,
        quantity: nextQuantity,
        unit: calc.unit,
        unitPrice: calc.unitPrice,
        pricingTierLabel: sourceLine.pricingTierLabel,
        widthCm: nextWidthCm ?? undefined,
        heightCm: nextHeightCm ?? undefined,
        areaPerPiece: nextMode === 'area' ? calc.areaPerPiece : undefined,
        areaTotal: nextMode === 'area' ? calc.areaTotal : undefined,
        optionChoice: nextOptionChoice || undefined,
        lineDiscountPercent: Number(sourceLine.lineDiscountPercent || 0) || undefined,
      });
    }
  } else if (nextMode === 'area' && nextWidthCm && nextHeightCm) {
    const areaPerPiece = Math.round(((nextWidthCm * nextHeightCm) / 10000 + Number.EPSILON) * 10000) / 10000;
    const areaTotal = Math.round((areaPerPiece * nextQuantity + Number.EPSILON) * 10000) / 10000;
    const unitPrice = Number(sourceLine.unitPrice) || 0;
    clone.areaPerPiece = areaPerPiece;
    clone.areaTotal = areaTotal;
    clone.billingQuantity = areaTotal;
    clone.total = Math.round((areaTotal * unitPrice + Number.EPSILON) * 100) / 100;
  } else {
    const unitPrice = Number(sourceLine.unitPrice) || 0;
    clone.billingQuantity = nextQuantity;
    clone.total = Math.round((nextQuantity * unitPrice + Number.EPSILON) * 100) / 100;
  }

  return clone as T;
}

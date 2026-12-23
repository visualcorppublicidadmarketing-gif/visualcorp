import { getApplicableTier, getQuoteBasis } from './quotePricing.ts';

export type POSPriceExplanationInput = {
  product: Record<string, any> | null | undefined;
  mode: 'quantity' | 'area';
  quantity: number;
  widthCm?: number;
  heightCm?: number;
  tier: string;
  optionChoice?: string;
  unitPrice: number;
  billedQuantity: number;
  unit: string;
  customUnitPriceApplied?: boolean;
};

export type POSPriceExplanationData = {
  billedLabel: string;
  tierLabel: string;
  unitPriceLabel: string;
  isCustomPrice: boolean;
  nextTierHint: string | null;
};

const formatUsd = (value: number) =>
  `$${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const positiveNumber = (value: unknown): number | null => {
  const amount = Number(value);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

function resolveTierRate(
  product: Record<string, any>,
  tierRow: Record<string, any>,
  tier: string,
  optionChoice: string,
): number | null {
  if (tier === 'instalacion') return positiveNumber(tierRow.install_unit_price);
  if (tier === 'corporativo') return positiveNumber(tierRow.corporate_unit_price);
  if (optionChoice) {
    if (!product.customOptions?.quantity_pricing) return null;
    const match = Array.isArray(tierRow.option_prices)
      ? tierRow.option_prices.find((option: any) => option?.option === optionChoice)
      : null;
    return positiveNumber(match?.price);
  }
  return positiveNumber(tierRow.unit_price);
}

export function describePOSPriceExplanation(input: POSPriceExplanationInput): POSPriceExplanationData {
  const {
    product,
    mode,
    quantity,
    widthCm,
    heightCm,
    tier,
    optionChoice = '',
    unitPrice,
    billedQuantity,
    unit,
    customUnitPriceApplied,
  } = input;

  const tierNames: Record<string, string> = {
    pvp: 'Normal',
    normal: 'Normal',
    instalacion: 'Instalación',
    installation: 'Instalación',
    corporativo: 'Corporativo',
    corporate: 'Corporativo',
  };

  const area = mode === 'area' && Number(widthCm) > 0 && Number(heightCm) > 0
    ? (Number(widthCm) * Number(heightCm)) / 10000
    : 0;

  const basis = product
    ? getQuoteBasis({ ...product, mode }, { quantity, area })
    : (mode === 'area' ? billedQuantity : quantity);

  const safeUnit = unit || (mode === 'area' ? 'm²' : 'unidad');
  const billedLabel = `${Number(billedQuantity || 0).toLocaleString('es-EC', { maximumFractionDigits: 4 })} ${safeUnit}`;
  const unitPriceLabel = `${formatUsd(unitPrice)} / ${safeUnit}`;

  if (customUnitPriceApplied) {
    return {
      billedLabel,
      tierLabel: 'Precio acordado',
      unitPriceLabel,
      isCustomPrice: true,
      nextTierHint: null,
    };
  }

  const applicableTier = product ? getApplicableTier(product, basis) : null;
  const activeRangeLabel = applicableTier
    ? (applicableTier.label
      || (applicableTier.max_qty != null && applicableTier.max_qty !== applicableTier.min_qty
        ? `Tramo ${applicableTier.min_qty}–${applicableTier.max_qty}`
        : `Desde ${applicableTier.min_qty}`))
    : null;

  const isTotalBasis = product?.priceBasis === 'total'
    || (tier === 'pvp' && ['SV170', 'SV171', 'SV173', 'SV174'].includes(product?.sku) && !product?.customOptions?.quantity_pricing);
  const sortedTiers = Array.isArray(product?.tiers)
    ? [...product.tiers]
      .map((row) => ({ ...row, min_qty: Number(row?.min_qty) }))
      .filter((row) => Number.isFinite(row.min_qty) && row.min_qty > basis)
      .sort((a, b) => a.min_qty - b.min_qty)
    : [];

  let nextTierHint: string | null = null;
  if (product && !isTotalBasis) {
    for (const candidate of sortedTiers) {
      if (candidate.max_qty != null && Number(candidate.max_qty) < candidate.min_qty) continue;
      const candidateRate = resolveTierRate(product, candidate, tier, optionChoice);
      if (candidateRate === null) continue;
      if (applicableTier && Number(applicableTier.min_qty) === candidate.min_qty) continue;
      if (candidateRate >= unitPrice) continue;
      const missing = Math.max(0, Number((candidate.min_qty - basis).toFixed(4)));
      if (missing <= 0) continue;
      nextTierHint = `Desde ${candidate.min_qty} ${safeUnit}: ${formatUsd(candidateRate)} / ${safeUnit} (faltan ${missing})`;
      break;
    }
  }

  return {
    billedLabel,
    tierLabel: activeRangeLabel || tierNames[tier] || 'Normal',
    unitPriceLabel,
    isCustomPrice: false,
    nextTierHint,
  };
}

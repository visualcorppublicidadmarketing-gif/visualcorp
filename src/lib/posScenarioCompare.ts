import { calculatePOSLine, type POSPriceTier } from './posPricing.ts';

export type POSQuoteScenarioInput = {
  id: string;
  label: string;
  mode: 'quantity' | 'area';
  quantity: number;
  widthCm?: number;
  heightCm?: number;
  tier: POSPriceTier;
  optionChoice?: string;
};

export type POSQuoteScenarioResult = {
  id: string;
  label: string;
  mode: 'quantity' | 'area';
  quantity: number;
  widthCm?: number;
  heightCm?: number;
  tier: POSPriceTier;
  optionChoice?: string;
  valid: boolean;
  unitPrice: number | null;
  billedQuantity: number | null;
  unit: string;
  total: number | null;
  deltaFromBaseline: number | null;
};

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function canApplyScenarioToDraft(input: { lockedAcceptedQuote: boolean }): boolean {
  return !input.lockedAcceptedQuote;
}

export function evaluatePOSQuoteScenarios(
  product: Record<string, any> | null | undefined,
  scenarios: readonly POSQuoteScenarioInput[],
): POSQuoteScenarioResult[] {
  const limited = scenarios.slice(0, 3);
  const rawResults = limited.map((scenario) => {
    const calc = product
      ? calculatePOSLine({
        product,
        mode: scenario.mode,
        quantity: scenario.quantity,
        widthCm: scenario.widthCm,
        heightCm: scenario.heightCm,
        tier: scenario.tier,
        optionChoice: scenario.optionChoice || '',
      })
      : null;

    if (!calc) {
      return {
        ...scenario,
        valid: false,
        unitPrice: null,
        billedQuantity: null,
        unit: scenario.mode === 'area' ? 'm²' : String(product?.unit || 'unidad'),
        total: null,
        deltaFromBaseline: null,
      };
    }

    return {
      ...scenario,
      valid: true,
      unitPrice: calc.baseUnitPrice,
      billedQuantity: calc.billedQuantity,
      unit: calc.unit,
      total: calc.total,
      deltaFromBaseline: null as number | null,
    };
  });

  const baseline = rawResults.find((item) => item.valid && item.total !== null)?.total ?? null;
  return rawResults.map((item) => ({
    ...item,
    deltaFromBaseline: item.valid && item.total !== null && baseline !== null
      ? roundMoney(item.total - baseline)
      : null,
  }));
}

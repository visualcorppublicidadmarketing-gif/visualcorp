import React, { useMemo, useState } from 'react';
import { Columns3 } from 'lucide-react';
import {
  canApplyScenarioToDraft,
  evaluatePOSQuoteScenarios,
  type POSQuoteScenarioInput,
  type POSQuoteScenarioResult,
} from '../../../lib/posScenarioCompare.ts';
import type { POSPriceTier } from '../../../lib/posPricing.ts';

export type POSQuoteScenarioCompareProps = {
  product: Record<string, any>;
  mode: 'quantity' | 'area';
  baseQuantity: number;
  baseWidthCm?: number;
  baseHeightCm?: number;
  tier: POSPriceTier;
  optionChoice?: string;
  lockedAcceptedQuote: boolean;
  onApplyScenario: (scenario: POSQuoteScenarioResult) => void;
};

const formatUsd = (value: number) =>
  `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function POSQuoteScenarioCompare({
  product,
  mode,
  baseQuantity,
  baseWidthCm,
  baseHeightCm,
  tier,
  optionChoice,
  lockedAcceptedQuote,
  onApplyScenario,
}: POSQuoteScenarioCompareProps) {
  const [altQtyA, setAltQtyA] = useState(String(Math.max(1, baseQuantity)));
  const [altQtyB, setAltQtyB] = useState(String(Math.max(2, baseQuantity * 2)));
  const [altQtyC, setAltQtyC] = useState(String(Math.max(5, baseQuantity * 5)));

  const scenarios = useMemo<POSQuoteScenarioInput[]>(() => [
    {
      id: 'scenario-a',
      label: 'Opción A',
      mode,
      quantity: Math.max(1, Math.round(Number(altQtyA) || baseQuantity || 1)),
      widthCm: mode === 'area' ? baseWidthCm : undefined,
      heightCm: mode === 'area' ? baseHeightCm : undefined,
      tier,
      optionChoice,
    },
    {
      id: 'scenario-b',
      label: 'Opción B',
      mode,
      quantity: Math.max(1, Math.round(Number(altQtyB) || 2)),
      widthCm: mode === 'area' ? baseWidthCm : undefined,
      heightCm: mode === 'area' ? baseHeightCm : undefined,
      tier,
      optionChoice,
    },
    {
      id: 'scenario-c',
      label: 'Opción C',
      mode,
      quantity: Math.max(1, Math.round(Number(altQtyC) || 5)),
      widthCm: mode === 'area' ? baseWidthCm : undefined,
      heightCm: mode === 'area' ? baseHeightCm : undefined,
      tier,
      optionChoice,
    },
  ], [mode, altQtyA, altQtyB, altQtyC, baseQuantity, baseWidthCm, baseHeightCm, tier, optionChoice]);

  const evaluated = useMemo(() => evaluatePOSQuoteScenarios(product, scenarios), [product, scenarios]);
  const canApply = canApplyScenarioToDraft({ lockedAcceptedQuote });

  return (
    <details className="pos-mini-disclosure">
      <summary>
        <Columns3 size={13} strokeWidth={1.6} aria-hidden="true" />
        <span>Comparar 3 opciones de cantidad</span>
      </summary>
      <div className="pos-scenario-body">
        {lockedAcceptedQuote && (
          <p className="pos-inline-hint">Esta cotización ya fue aceptada; comparar no altera el precio aprobado.</p>
        )}
        <div className="pos-scenario-grid">
          {evaluated.map((item, idx) => {
            const value = idx === 0 ? altQtyA : idx === 1 ? altQtyB : altQtyC;
            const setValue = idx === 0 ? setAltQtyA : idx === 1 ? setAltQtyB : setAltQtyC;
            return (
              <div className="pos-scenario-card" key={item.id}>
                <label>
                  <span>{item.label}</span>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={value}
                    onChange={(event) => setValue(event.target.value)}
                    aria-label={`Cantidad para ${item.label}`}
                  />
                </label>
                {item.valid && item.total !== null ? (
                  <>
                    <strong className="tabular-num">{formatUsd(item.total)}</strong>
                    <small className="tabular-num">
                      {item.unitPrice !== null ? `${formatUsd(item.unitPrice)} / ${item.unit}` : item.unit}
                    </small>
                    {item.deltaFromBaseline !== null && idx > 0 && (
                      <small className="tabular-num">
                        {item.deltaFromBaseline >= 0 ? `+${formatUsd(item.deltaFromBaseline)}` : formatUsd(item.deltaFromBaseline)} vs A
                      </small>
                    )}
                    <button
                      type="button"
                      className="button button-outline"
                      disabled={!canApply}
                      onClick={() => onApplyScenario(item)}
                    >
                      Usar cantidad
                    </button>
                  </>
                ) : (
                  <small>Sin tarifa válida para esta cantidad</small>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </details>
  );
}

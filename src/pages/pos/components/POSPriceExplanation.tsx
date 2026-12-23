import React from 'react';
import { Tag } from 'lucide-react';
import {
  describePOSPriceExplanation,
  type POSPriceExplanationData,
  type POSPriceExplanationInput,
} from '../../../lib/posPriceExplanation.ts';

export type { POSPriceExplanationData, POSPriceExplanationInput };
export { describePOSPriceExplanation };

export function POSPriceExplanation(props: POSPriceExplanationInput) {
  const data = describePOSPriceExplanation(props);
  return (
    <div className="pos-price-explanation" role="note" aria-label="Explicación de precio y escala">
      <span className="pos-price-explanation-main">
        <Tag size={12} strokeWidth={1.5} aria-hidden="true" />
        <strong>{data.tierLabel}</strong>
        <span>{data.billedLabel}</span>
        <span className="tabular-num">{data.unitPriceLabel}</span>
      </span>
      {data.isCustomPrice && (
        <small className="pos-price-explanation-note">Precio acordado manualmente sobre la tarifa de catálogo</small>
      )}
      {data.nextTierHint && (
        <small className="pos-price-explanation-tier">{data.nextTierHint}</small>
      )}
    </div>
  );
}

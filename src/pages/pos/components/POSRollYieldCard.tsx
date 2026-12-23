import React, { useMemo, useState } from 'react';
import { Ruler } from 'lucide-react';
import { calculatePOSRollYield } from '../../../lib/posRollYield.ts';

export type POSRollYieldCardProps = {
  pieceWidthCm: number;
  pieceHeightCm: number;
  quantity: number;
};

export function POSRollYieldCard({ pieceWidthCm, pieceHeightCm, quantity }: POSRollYieldCardProps) {
  const [rollWidthCm, setRollWidthCm] = useState('152');
  const [marginCm, setMarginCm] = useState('1');
  const [gapCm, setGapCm] = useState('0.5');

  const result = useMemo(
    () => calculatePOSRollYield({
      pieceWidthCm,
      pieceHeightCm,
      quantity,
      rollWidthCm: Number(rollWidthCm) || 0,
      marginCm: Number(marginCm) || 0,
      gapCm: Number(gapCm) || 0,
    }),
    [pieceWidthCm, pieceHeightCm, quantity, rollWidthCm, marginCm, gapCm],
  );

  return (
    <details className="pos-mini-disclosure">
      <summary>
        <Ruler size={13} strokeWidth={1.6} aria-hidden="true" />
        <span>Estimador orientativo de rollo</span>
      </summary>
      <div className="pos-roll-yield-body">
        <div className="pos-roll-yield-inputs">
          <label>
            <span>Ancho rollo (cm)</span>
            <input type="number" min={1} step={1} value={rollWidthCm} onChange={(e) => setRollWidthCm(e.target.value)} />
          </label>
          <label>
            <span>Margen (cm)</span>
            <input type="number" min={0} step={0.5} value={marginCm} onChange={(e) => setMarginCm(e.target.value)} />
          </label>
          <label>
            <span>Separación (cm)</span>
            <input type="number" min={0} step={0.5} value={gapCm} onChange={(e) => setGapCm(e.target.value)} />
          </label>
        </div>
        {result.isValid ? (
          <div className="pos-roll-yield-metrics">
            <span><strong>{result.linearMeters.toFixed(2)} m</strong> lineales</span>
            <span><strong>{result.piecesPerRow}</strong> por fila ({result.orientation === 'rotated' ? 'rotada 90°' : 'normal'})</span>
            <span><strong>{result.yieldPercent.toFixed(1)}%</strong> aprovechamiento</span>
            <span><strong>{result.wastePercent.toFixed(1)}%</strong> sobrante</span>
          </div>
        ) : (
          <p className="pos-inline-hint">{result.note}</p>
        )}
        <small className="pos-inline-disclaimer">{result.note}</small>
      </div>
    </details>
  );
}

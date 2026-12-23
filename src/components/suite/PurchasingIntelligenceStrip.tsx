import React, { useMemo, useState } from 'react';
import { FileCheck2, Layers } from 'lucide-react';
import {
  consolidateMaterialRequests,
  validateThreeWayMatch,
} from '../../lib/suite/purchasingIntelligence.ts';
import './suite-intelligence.css';

export function PurchasingIntelligenceStrip({
  requests = [],
}: {
  requests?: Array<{ id: string; materialName: string; unit: string; quantity: number; status?: string }>;
}) {
  const [poQty, setPoQty] = useState('10');
  const [recQty, setRecQty] = useState('10');
  const [invQty, setInvQty] = useState('10');
  const [poPrice, setPoPrice] = useState('12');
  const [invPrice, setInvPrice] = useState('12');

  const consolidated = useMemo(() => consolidateMaterialRequests(requests), [requests]);
  const threeWay = useMemo(
    () => validateThreeWayMatch({
      poQty: Number(poQty) || 0,
      poUnitPrice: Number(poPrice) || 0,
      receivedQty: Number(recQty) || 0,
      invoicedQty: Number(invQty) || 0,
      invoicedUnitPrice: Number(invPrice) || 0,
    }),
    [poQty, recQty, invQty, poPrice, invPrice],
  );

  return (
    <details className="vc-intel-strip">
      <summary>
        <Layers size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Consolidación de compras y control 3 vías</span>
        <span className={`vc-intel-badge${threeWay.matched ? ' is-ok' : ' is-danger'}`}>
          {threeWay.matched ? 'Sin diferencias' : 'Revisar factura'}
        </span>
      </summary>
      <div className="vc-intel-grid">
        <div className="vc-intel-card">
          <h4><Layers size={13} aria-hidden="true" /> Necesidades consolidadas</h4>
          {consolidated.length === 0 ? (
            <p className="vc-intel-muted">Sin solicitudes abiertas para agrupar.</p>
          ) : (
            <ul className="vc-intel-list">
              {consolidated.slice(0, 5).map((item) => (
                <li key={item.key}>
                  <span>{item.materialName} ({item.sourceIds.length} sol.)</span>
                  <strong className="vc-intel-result">{item.totalQuantity} {item.unit}</strong>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="vc-intel-card">
          <h4><FileCheck2 size={13} aria-hidden="true" /> Orden vs recepción vs factura</h4>
          <div className="vc-intel-controls">
            <label><span>Cant. OC</span><input type="number" min={0} value={poQty} onChange={(e) => setPoQty(e.target.value)} /></label>
            <label><span>Cant. Recib.</span><input type="number" min={0} value={recQty} onChange={(e) => setRecQty(e.target.value)} /></label>
            <label><span>Cant. Fact.</span><input type="number" min={0} value={invQty} onChange={(e) => setInvQty(e.target.value)} /></label>
            <label><span>$ OC</span><input type="number" min={0} step="0.01" value={poPrice} onChange={(e) => setPoPrice(e.target.value)} /></label>
            <label><span>$ Factura</span><input type="number" min={0} step="0.01" value={invPrice} onChange={(e) => setInvPrice(e.target.value)} /></label>
          </div>
          {threeWay.matched ? (
            <p className="vc-intel-muted">Coincide: pago listo para autorización.</p>
          ) : (
            <p className="vc-intel-muted">{threeWay.discrepancies.join(' ')}</p>
          )}
        </div>
      </div>
    </details>
  );
}

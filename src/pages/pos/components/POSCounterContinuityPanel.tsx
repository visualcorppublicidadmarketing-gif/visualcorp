import React, { useMemo, useState } from 'react';
import { Banknote, Pin, Search, ShieldCheck, TrendingUp, Truck } from 'lucide-react';
import { filterPOSReceivables } from '../../../lib/posReceivablesLookup.ts';
import { summarizePOSDeliveryEligibility } from '../../../lib/posCounterDelivery.ts';
import { buildPOSShiftCloseSummary } from '../../../lib/posShiftCloseSummary.ts';
import { resolvePOSMarginSummary } from '../../../lib/posMarginVisibility.ts';
import { computePOSFrequentProducts } from '../../../lib/posFrequentSuggestions.ts';

export type POSCounterContinuityPanelProps = {
  sales: Record<string, any>[];
  catalogProducts: Record<string, any>[];
  branchId: string;
  favoriteIds: string[];
  canDeliver: boolean;
  canViewCosts: boolean;
  onCollectBalance: (sale: Record<string, any>) => void;
  onPinFavorite: (productId: string) => void;
};

const formatUsd = (value: number) =>
  `$${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function POSCounterContinuityPanel({
  sales,
  catalogProducts,
  branchId,
  favoriteIds,
  canDeliver,
  canViewCosts,
  onCollectBalance,
  onPinFavorite,
}: POSCounterContinuityPanelProps) {
  const [receivableQuery, setReceivableQuery] = useState('');

  const receivables = useMemo(() => filterPOSReceivables(sales, receivableQuery), [sales, receivableQuery]);
  const shiftSummary = useMemo(
    () => buildPOSShiftCloseSummary({ sessionSales: sales, priorSaleCollections: [] }),
    [sales],
  );
  const suggestions = useMemo(
    () => computePOSFrequentProducts({ sales, catalogProducts, branchId, favoriteIds, limit: 4 }),
    [sales, catalogProducts, branchId, favoriteIds],
  );
  const margin = useMemo(
    () => resolvePOSMarginSummary({
      canViewCosts,
      revenue: shiftSummary.newSalesTotal,
      totalCost: null,
      costsComplete: false,
    }),
    [canViewCosts, shiftSummary.newSalesTotal],
  );

  return (
    <details className="pos-continuity-panel">
      <summary>
        <ShieldCheck size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Continuidad y control de mostrador</span>
        {receivables.count > 0 && (
          <span className="pos-continuity-badge tabular-num">
            {receivables.count} con saldo ({formatUsd(receivables.totalBalance)})
          </span>
        )}
      </summary>

      <div className="pos-continuity-grid">
        <section className="pos-continuity-card" aria-label="Cobro de saldos pendientes">
          <div className="pos-continuity-head">
            <Banknote size={14} aria-hidden="true" />
            <strong>Saldos anteriores</strong>
          </div>
          <div className="pos-continuity-search">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              value={receivableQuery}
              onChange={(event) => setReceivableQuery(event.target.value)}
              placeholder="Buscar venta o cliente con saldo…"
              aria-label="Buscar ventas con saldo pendiente"
            />
          </div>
          {receivables.items.length === 0 ? (
            <p className="pos-inline-hint">Sin saldos pendientes en la vista actual.</p>
          ) : (
            <ul className="pos-continuity-list">
              {receivables.items.slice(0, 5).map((sale) => {
                const delivery = summarizePOSDeliveryEligibility(sale, { canDeliver });
                return (
                  <li key={sale.id}>
                    <div className="pos-continuity-row-meta">
                      <strong>{sale.customer_name || sale.customer || 'Cliente'}</strong>
                      <small>{sale.sale_code || sale.code || 'Venta'} · {delivery.statusLabel}</small>
                    </div>
                    <div className="pos-continuity-row-actions">
                      <span className="tabular-num">{formatUsd(sale.balance_due)}</span>
                      <button type="button" className="button button-outline" onClick={() => onCollectBalance(sale)}>
                        Abonar
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <small className="pos-inline-disclaimer">{receivables.transferNote}</small>
        </section>

        <section className="pos-continuity-card" aria-label="Resumen de turno y entregas">
          <div className="pos-continuity-head">
            <Truck size={14} aria-hidden="true" />
            <strong>Resumen de turno</strong>
          </div>
          <div className="pos-continuity-metrics">
            <span>Ventas del día: <strong className="tabular-num">{shiftSummary.newSalesCount} ({formatUsd(shiftSummary.newSalesTotal)})</strong></span>
            <span>Cobros de ventas anteriores: <strong className="tabular-num">{shiftSummary.priorCollectionsCount} ({formatUsd(shiftSummary.priorCollectionsTotal)})</strong></span>
            {margin.visible && (
              <span>Rentabilidad estimada: <strong>{margin.label}</strong></span>
            )}
          </div>
          <small className="pos-inline-disclaimer">
            Registrar una entrega parcial no genera un cobro ni marca como entregado lo pendiente.
          </small>
        </section>

        {suggestions.length > 0 && (
          <section className="pos-continuity-card" aria-label="Sugerencias de favoritos por frecuencia">
            <div className="pos-continuity-head">
              <TrendingUp size={14} aria-hidden="true" />
              <strong>Sugeridos en esta sucursal</strong>
            </div>
            <ul className="pos-continuity-list">
              {suggestions.map((item) => (
                <li key={item.productId}>
                  <div className="pos-continuity-row-meta">
                    <strong>{item.name}</strong>
                    <small>{item.salesCount} venta(s) recientes</small>
                  </div>
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => onPinFavorite(item.productId)}
                  >
                    <Pin size={12} aria-hidden="true" /> Fijar
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </details>
  );
}

import React, { useMemo, useState } from 'react';
import { Calculator, TrendingUp } from 'lucide-react';
import {
  projectWeeklyCashflow,
  rankCustomerProfitability,
  simulateFinancialScenario,
} from '../../lib/suite/financeIntelligence.ts';
import './suite-intelligence.css';

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function FinanceIntelligenceStrip({
  openingBalance = 0,
  baseRevenue = 0,
  baseExpenses = 0,
  canViewCosts = false,
}: {
  openingBalance?: number;
  baseRevenue?: number;
  baseExpenses?: number;
  canViewCosts?: boolean;
}) {
  const [revDelta, setRevDelta] = useState('10');
  const [expDelta, setExpDelta] = useState('0');
  const [colDelta, setColDelta] = useState('5');

  const cashflow = useMemo(
    () => projectWeeklyCashflow({
      openingBalance,
      inflows: [{ weekOffset: 0, amount: baseRevenue * 0.25 }],
      outflows: [{ weekOffset: 0, amount: baseExpenses * 0.25 }],
      weeks: 4,
    }),
    [openingBalance, baseRevenue, baseExpenses],
  );

  const sim = useMemo(
    () => simulateFinancialScenario({
      baseRevenue,
      baseExpenses,
      baseCollectionRate: 0.85,
      revenueDeltaPct: Number(revDelta) || 0,
      expenseDeltaPct: Number(expDelta) || 0,
      collectionDeltaPct: Number(colDelta) || 0,
    }),
    [baseRevenue, baseExpenses, revDelta, expDelta, colDelta],
  );

  const profitability = useMemo(
    () => rankCustomerProfitability({ canViewCosts, customers: [] }),
    [canViewCosts],
  );

  return (
    <details className="vc-intel-strip">
      <summary>
        <TrendingUp size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Simulador financiero y proyección de caja</span>
        {cashflow.shortfallWeeks.length > 0 && (
          <span className="vc-intel-badge is-danger">
            Posible faltante sem. {cashflow.shortfallWeeks.join(', ')}
          </span>
        )}
      </summary>
      <div className="vc-intel-grid">
        <div className="vc-intel-card">
          <h4><Calculator size={13} aria-hidden="true" /> Simulador de escenarios</h4>
          <div className="vc-intel-controls">
            <label>
              <span>Ventas (%)</span>
              <input type="number" value={revDelta} onChange={(e) => setRevDelta(e.target.value)} />
            </label>
            <label>
              <span>Gastos (%)</span>
              <input type="number" value={expDelta} onChange={(e) => setExpDelta(e.target.value)} />
            </label>
            <label>
              <span>Cobro (%)</span>
              <input type="number" value={colDelta} onChange={(e) => setColDelta(e.target.value)} />
            </label>
          </div>
          <span>Flujo neto simulado: <strong className="vc-intel-result">{usd(sim.simulatedNetCash)}</strong></span>
          <small className="vc-intel-muted">
            Variación vs base: {sim.netCashDelta >= 0 ? `+${usd(sim.netCashDelta)}` : usd(sim.netCashDelta)}
          </small>
        </div>

        <div className="vc-intel-card">
          <h4><TrendingUp size={13} aria-hidden="true" /> Proyección 4 semanas</h4>
          <ul className="vc-intel-list">
            {cashflow.weeks.map((week) => (
              <li key={week.weekIndex}>
                <span>Semana {week.weekIndex}</span>
                <strong className="vc-intel-result">{usd(week.endingBalance)}</strong>
              </li>
            ))}
          </ul>
        </div>

        {profitability.visible && (
          <div className="vc-intel-card">
            <h4>Rentabilidad por cliente</h4>
            <p className="vc-intel-muted">
              Se muestra únicamente cuando existen costos completos registrados por orden y permiso de Finanzas.
            </p>
          </div>
        )}
      </div>
    </details>
  );
}

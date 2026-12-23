import { ArrowUpRight, Layers, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  evaluateJobProfitability,
  type MaterialReadinessItem,
} from './materialReadinessAndProfitModel';
import './job-readiness-profit.css';

const money = (cents: number) => new Intl.NumberFormat('es-EC', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(cents / 100);

type Props = {
  materialName?: string | null;
  readinessItems?: MaterialReadinessItem[];
  canViewCosts: boolean;
  soldNetCents?: number | null;
  materialCostCents?: number | null;
  wasteCostCents?: number | null;
  extraCostCents?: number | null;
  hasCompleteCosts?: boolean;
};

export function JobReadinessAndProfitPanel({
  materialName,
  readinessItems = [],
  canViewCosts,
  soldNetCents = null,
  materialCostCents = null,
  wasteCostCents = 0,
  extraCostCents = 0,
  hasCompleteCosts = false,
}: Props) {
  const shortages = readinessItems.filter((item) => item.status === 'shortage');
  const profit = canViewCosts
    ? evaluateJobProfitability({
      soldNetCents,
      materialCostCents,
      wasteCostCents,
      extraCostCents,
      hasCompleteCosts,
    })
    : null;

  if (!materialName && !readinessItems.length && !canViewCosts) return null;

  return (
    <section className="job-rp" aria-label="Materiales y rentabilidad del trabajo">
      <div className="job-rp-card">
        <div className="job-rp-head">
          <Layers size={15} strokeWidth={1.6} aria-hidden="true" />
          <h4>Materiales antes de producir</h4>
        </div>
        {readinessItems.length > 0 ? (
          <ul className="job-rp-list">
            {readinessItems.map((item) => (
              <li key={item.materialId} className={`is-${item.status}`}>
                <span>
                  <b>{item.name}</b>
                  <small>
                    Disponible {item.availableQty} {item.unit} · Requerido {item.requiredQty} {item.unit}
                  </small>
                </span>
                <strong>
                  {item.status === 'shortage'
                    ? `Faltan ${item.shortageQty} ${item.unit}`
                    : item.status === 'low'
                      ? 'Stock ajustado'
                      : 'Disponible'}
                </strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="job-rp-note">
            {materialName
              ? `Material registrado: ${materialName}. Verifica existencias y reservas en inventario antes de iniciar.`
              : 'Sin lista de materiales vinculada a este trabajo.'}
          </p>
        )}
        {shortages.length > 0 && (
          <Link className="job-rp-link" to="/operaciones/compras">
            Preparar solicitud de compra <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
          </Link>
        )}
      </div>

      {canViewCosts && profit && (
        <div className="job-rp-card">
          <div className="job-rp-head">
            <TrendingUp size={15} strokeWidth={1.6} aria-hidden="true" />
            <h4>Rentabilidad del trabajo</h4>
          </div>
          {profit.missingCost ? (
            <p className="job-rp-note">Sin dato de costo completo para calcular el margen real de este trabajo.</p>
          ) : (
            <dl className="job-rp-metrics">
              <div>
                <dt>Vendido neto</dt>
                <dd>{profit.soldNetCents !== null ? money(profit.soldNetCents) : '—'}</dd>
              </div>
              <div>
                <dt>Materiales y costos</dt>
                <dd>{profit.totalCostCents !== null ? money(profit.totalCostCents) : '—'}</dd>
              </div>
              <div>
                <dt>Merma</dt>
                <dd>{money(profit.wasteCostCents)}</dd>
              </div>
              <div className={profit.negativeMargin ? 'is-loss' : 'is-gain'}>
                <dt>{profit.negativeMargin ? 'Margen negativo' : 'Margen bruto'}</dt>
                <dd>
                  {profit.marginCents !== null ? money(profit.marginCents) : '—'}
                  {profit.marginRate !== null && (
                    <small>{Math.round(profit.marginRate * 100)}%</small>
                  )}
                </dd>
              </div>
            </dl>
          )}
        </div>
      )}
    </section>
  );
}

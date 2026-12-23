import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Clock, GitBranch } from 'lucide-react';
import {
  buildExecutiveExceptionsRadar,
  measureExceptionResolutionStats,
  type ExecutiveExceptionItem,
} from '../../lib/suite/crossModuleBackbone.ts';
import './suite-intelligence.css';

export function CrossModuleExceptionsPanel({
  exceptions = [],
  linkedOrdersCount = 0,
}: {
  exceptions?: ExecutiveExceptionItem[];
  linkedOrdersCount?: number;
}) {
  const open = useMemo(() => buildExecutiveExceptionsRadar(exceptions), [exceptions]);
  const stats = useMemo(() => measureExceptionResolutionStats(exceptions), [exceptions]);

  return (
    <details className="vc-intel-strip">
      <summary>
        <AlertTriangle size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Radar de excepciones y trazabilidad transversal</span>
        <span className={`vc-intel-badge${open.length > 0 ? ' is-warning' : ' is-ok'}`}>
          {open.length} abiertas
        </span>
      </summary>
      <div className="vc-intel-grid">
        <div className="vc-intel-card">
          <h4><GitBranch size={13} aria-hidden="true" /> Columna vertebral</h4>
          <p className="vc-intel-muted">
            Flujo único: Solicitud → Cotización → Venta → Producción → Inventario/Compra → Finanzas.
          </p>
          <span className="vc-intel-result">{linkedOrdersCount} órdenes enlazadas sin doble registro</span>
        </div>
        <div className="vc-intel-card">
          <h4><Clock size={13} aria-hidden="true" /> Tiempo de resolución</h4>
          <span>
            Promedio:{' '}
            <strong className="vc-intel-result">
              {stats.averageResolutionHours !== null ? `${stats.averageResolutionHours} h` : 'Sin dato'}
            </strong>
          </span>
          <span>
            Mediana:{' '}
            <strong className="vc-intel-result">
              {stats.medianResolutionHours !== null ? `${stats.medianResolutionHours} h` : 'Sin dato'}
            </strong>
          </span>
        </div>
        <div className="vc-intel-card">
          <h4><AlertTriangle size={13} aria-hidden="true" /> Pendientes por prioridad</h4>
          {open.length === 0 ? (
            <p className="vc-intel-muted">Sin excepciones críticas abiertas en este momento.</p>
          ) : (
            <ul className="vc-intel-list">
              {open.slice(0, 4).map((item) => (
                <li key={item.id}>
                  <span>{item.title} ({item.ageHours} h)</span>
                  {item.targetPath && (
                    <Link className="vc-intel-link" to={item.targetPath}>Abrir</Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </details>
  );
}

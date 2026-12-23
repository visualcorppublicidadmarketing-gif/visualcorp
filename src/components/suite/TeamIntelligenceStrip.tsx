import React, { useMemo } from 'react';
import { CalendarClock, Scale } from 'lucide-react';
import {
  detectResourceScheduleConflicts,
  suggestWorkloadRebalance,
} from '../../lib/suite/teamIntelligence.ts';
import './suite-intelligence.css';

export function TeamIntelligenceStrip({
  bookings = [],
  areaLoads = [],
}: {
  bookings?: Array<{ id: string; resourceId: string; startIso: string; endIso: string }>;
  areaLoads?: Array<{ area: string; loadPct: number }>;
}) {
  const conflicts = useMemo(() => detectResourceScheduleConflicts(bookings), [bookings]);
  const rebalance = useMemo(() => suggestWorkloadRebalance(areaLoads), [areaLoads]);

  return (
    <details className="vc-intel-strip">
      <summary>
        <CalendarClock size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Cobertura de turnos, conflictos y carga por área</span>
        {conflicts.length > 0 && (
          <span className="vc-intel-badge is-danger">{conflicts.length} traslape(s)</span>
        )}
      </summary>
      <div className="vc-intel-grid">
        <div className="vc-intel-card">
          <h4><CalendarClock size={13} aria-hidden="true" /> Conflictos de agenda</h4>
          <p className="vc-intel-muted">
            {conflicts.length === 0
              ? 'No hay traslapes detectados entre personas, equipos ni instalaciones.'
              : `${conflicts.length} conflicto(s) de horario requieren revisión.`}
          </p>
        </div>
        <div className="vc-intel-card">
          <h4><Scale size={13} aria-hidden="true" /> Balanceo sugerido</h4>
          {rebalance.length === 0 ? (
            <p className="vc-intel-muted">Sin áreas sobrecargadas (&gt;85%) con holgura disponible.</p>
          ) : (
            <ul className="vc-intel-list">
              {rebalance.map((item) => (
                <li key={`${item.fromArea}-${item.toArea}`}>
                  <span>{item.fromArea} → {item.toArea}</span>
                  <strong>{item.suggestedTransferPct}%</strong>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </details>
  );
}

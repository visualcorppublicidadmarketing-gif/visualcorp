import React, { useMemo, useState } from 'react';
import { CheckSquare, Timer } from 'lucide-react';
import {
  evaluateFirstPieceGate,
  simulateUrgentOrderImpact,
} from '../../lib/suite/productionIntelligence.ts';
import './suite-intelligence.css';

export function ProductionIntelligenceStrip({
  queue = [],
}: {
  queue?: Array<{ id: string; code: string; estimatedHours: number; dueDayOffset: number }>;
}) {
  const [urgentHours, setUrgentHours] = useState('4');
  const [dailyHours, setDailyHours] = useState('8');
  const [dimOk, setDimOk] = useState(false);
  const [colorOk, setColorOk] = useState(false);
  const [finishOk, setFinishOk] = useState(false);
  const [approvedBy, setApprovedBy] = useState('');

  const impact = useMemo(
    () => simulateUrgentOrderImpact({
      queue,
      urgentHours: Number(urgentHours) || 0,
      dailyCapacityHours: Number(dailyHours) || 8,
    }),
    [queue, urgentHours, dailyHours],
  );
  const firstPiece = useMemo(
    () => evaluateFirstPieceGate({ dimensionsOk: dimOk, colorOk, finishOk, approvedBy }),
    [dimOk, colorOk, finishOk, approvedBy],
  );

  return (
    <details className="vc-intel-strip">
      <summary>
        <Timer size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Simulador de urgentes y control de primera pieza</span>
        {impact.totalDelayedCount > 0 && (
          <span className="vc-intel-badge is-warning">{impact.totalDelayedCount} afectados</span>
        )}
      </summary>
      <div className="vc-intel-grid">
        <div className="vc-intel-card">
          <h4><Timer size={13} aria-hidden="true" /> Impacto de trabajo urgente</h4>
          <div className="vc-intel-controls">
            <label><span>Horas urgentes</span><input type="number" min={0} value={urgentHours} onChange={(e) => setUrgentHours(e.target.value)} /></label>
            <label><span>Capacidad / día (h)</span><input type="number" min={1} value={dailyHours} onChange={(e) => setDailyHours(e.target.value)} /></label>
          </div>
          {impact.totalDelayedCount === 0 ? (
            <p className="vc-intel-muted">Sin entregas desplazadas en la cola actual.</p>
          ) : (
            <ul className="vc-intel-list">
              {impact.affectedJobs.slice(0, 4).map((job) => (
                <li key={job.id}>
                  <span>{job.code}</span>
                  <strong>+{job.delayDays} día(s)</strong>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="vc-intel-card">
          <h4><CheckSquare size={13} aria-hidden="true" /> Control de primera pieza</h4>
          <label><input type="checkbox" checked={dimOk} onChange={(e) => setDimOk(e.target.checked)} /> Medidas correctas</label>
          <label><input type="checkbox" checked={colorOk} onChange={(e) => setColorOk(e.target.checked)} /> Color aprobado</label>
          <label><input type="checkbox" checked={finishOk} onChange={(e) => setFinishOk(e.target.checked)} /> Acabado confirmado</label>
          <div className="vc-intel-controls">
            <label><span>Aprobado por</span><input type="text" value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} placeholder="Nombre del responsable" /></label>
          </div>
          <p className="vc-intel-muted">
            {firstPiece.releaseBatch ? 'Lote liberado para producción completa.' : firstPiece.pendingItems[0]}
          </p>
        </div>
      </div>
    </details>
  );
}

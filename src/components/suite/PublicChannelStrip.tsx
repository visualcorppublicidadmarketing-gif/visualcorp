import React, { useMemo } from 'react';
import { Globe2 } from 'lucide-react';
import { buildPublicOrderTrackingSummary } from '../../lib/suite/publicChannelIntelligence.ts';
import './suite-intelligence.css';

export function PublicChannelStrip({
  order,
}: {
  order?: Record<string, any> | null;
}) {
  const tracking = useMemo(
    () => (order ? buildPublicOrderTrackingSummary(order) : null),
    [order],
  );

  if (!tracking) return null;

  return (
    <details className="vc-intel-strip" open>
      <summary>
        <Globe2 size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Seguimiento autorizado · {tracking.code}</span>
        <span className="vc-intel-badge is-ok">{tracking.publicStage}</span>
      </summary>
      <div className="vc-intel-grid">
        {tracking.milestones.map((step) => (
          <div className="vc-intel-card" key={step.label}>
            <strong>{step.done ? 'Completado' : 'Pendiente'}</strong>
            <span className="vc-intel-muted">{step.label}</span>
          </div>
        ))}
      </div>
    </details>
  );
}

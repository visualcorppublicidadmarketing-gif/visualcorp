import React, { useMemo, useState } from 'react';
import { Percent, Users, UserX } from 'lucide-react';
import {
  detectInactiveCustomers,
  evaluateCommercialDiscountException,
  findDuplicateCustomerCandidates,
  summarizeLostSaleReasons,
} from '../../lib/suite/crmIntelligence.ts';
import './suite-intelligence.css';

export function CRMIntelligenceStrip({
  customers = [],
  sales = [],
  lostQuotes = [],
  userRole = '',
}: {
  customers?: Record<string, any>[];
  sales?: Record<string, any>[];
  lostQuotes?: Array<{ lostReason?: string | null; amount?: number }>;
  userRole?: string;
}) {
  const [discountPct, setDiscountPct] = useState('12');
  const [discountReason, setDiscountReason] = useState('');
  const [dupQuery, setDupQuery] = useState('');

  const inactive = useMemo(() => detectInactiveCustomers(customers, sales, 45), [customers, sales]);
  const lostSummary = useMemo(() => summarizeLostSaleReasons(lostQuotes), [lostQuotes]);
  const discountEval = useMemo(
    () => evaluateCommercialDiscountException({
      discountPercent: Number(discountPct) || 0,
      maxAutoPercent: 10,
      reason: discountReason,
      approverRole: userRole,
    }),
    [discountPct, discountReason, userRole],
  );
  const duplicates = useMemo(
    () => (dupQuery.trim().length >= 3
      ? findDuplicateCustomerCandidates({ fullName: dupQuery, phone: dupQuery, email: dupQuery }, customers)
      : []),
    [dupQuery, customers],
  );

  return (
    <details className="vc-intel-strip">
      <summary>
        <Users size={14} strokeWidth={1.6} aria-hidden="true" />
        <span>Inteligencia comercial CRM</span>
        {inactive.length > 0 && (
          <span className="vc-intel-badge is-warning">{inactive.length} por recuperar</span>
        )}
      </summary>
      <div className="vc-intel-grid">
        <div className="vc-intel-card">
          <h4><UserX size={13} aria-hidden="true" /> Recuperación y pérdidas</h4>
          <span>Habituales inactivos (&gt;45 días): <strong>{inactive.length}</strong></span>
          <span>
            Motivo principal de pérdida:{' '}
            <strong>{lostSummary.topReason || 'Sin registros'}</strong>
          </span>
          {inactive.slice(0, 2).map((c) => (
            <small key={c.customerId} className="vc-intel-muted">{c.name} · {c.daysInactive} días</small>
          ))}
        </div>

        <div className="vc-intel-card">
          <h4><Percent size={13} aria-hidden="true" /> Excepción de descuento</h4>
          <div className="vc-intel-controls">
            <label>
              <span>Descuento (%)</span>
              <input type="number" min={0} max={60} value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} />
            </label>
            <label>
              <span>Motivo</span>
              <input type="text" value={discountReason} onChange={(e) => setDiscountReason(e.target.value)} placeholder="Volumen, fidelidad…" />
            </label>
          </div>
          <p className="vc-intel-muted">{discountEval.message}</p>
        </div>

        <div className="vc-intel-card">
          <h4><Users size={13} aria-hidden="true" /> Verificar duplicado</h4>
          <div className="vc-intel-controls">
            <label>
              <span>Nombre, teléfono o correo</span>
              <input type="search" value={dupQuery} onChange={(e) => setDupQuery(e.target.value)} placeholder="Buscar coincidencias…" />
            </label>
          </div>
          {duplicates.length > 0 ? (
            <ul className="vc-intel-list">
              {duplicates.slice(0, 3).map((d) => (
                <li key={d.id}>
                  <span>{d.name}</span>
                  <small className="vc-intel-muted">{d.matchedBy.join(', ')}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="vc-intel-muted">{dupQuery.trim().length >= 3 ? 'Sin coincidencias.' : 'Escribe al menos 3 caracteres.'}</p>
          )}
        </div>
      </div>
    </details>
  );
}

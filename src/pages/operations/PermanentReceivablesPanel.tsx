import React, { useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, ChevronRight, CreditCard, LoaderCircle, X } from 'lucide-react';
import { supabase } from '../../lib/supabaseClient';
import {
  groupPermanentReceivables,
  type AgingFilter,
  type ReceivableSaleInput,
  type ReceivableSaleRow,
} from './financeReceivablesModel';
import { PAYMENT_METHODS, type PaymentMethodId } from './weeklyFinanceSummaryModel';
import './permanent-receivables-panel.css';

const money = (cents: number) => new Intl.NumberFormat('es-EC', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format((cents || 0) / 100);

const formatDateTime = (value: string | null) => {
  if (!value) return 'Sin abonos';
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: 'America/Guayaquil',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
};

type Props = {
  rows: ReceivableSaleInput[];
  today: string;
  branchId: string;
  advisorId: string;
  canSeeCrm: boolean;
  canRecordPayment: boolean;
  onPaymentRecorded?: () => void;
  sourceNote?: string;
};

type PaymentDraft = {
  sale: ReceivableSaleRow;
  amount: string;
  method: PaymentMethodId;
  reference: string;
  note: string;
  idempotencyKey: string;
};

const AGING_OPTIONS: Array<{ id: AgingFilter; label: string }> = [
  { id: 'all', label: 'Todas' },
  { id: '0-7', label: '0–7 días' },
  { id: '8-30', label: '8–30 días' },
  { id: '31+', label: '31+ días' },
];

export function PermanentReceivablesPanel({
  rows,
  today,
  branchId,
  advisorId,
  canSeeCrm,
  canRecordPayment,
  onPaymentRecorded,
  sourceNote,
}: Props) {
  const [aging, setAging] = useState<AgingFilter>('all');
  const [expandedCustomerId, setExpandedCustomerId] = useState<string | null>(null);
  const [paymentDraft, setPaymentDraft] = useState<PaymentDraft | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  const grouped = useMemo(() => groupPermanentReceivables(rows, {
    today,
    branchId,
    advisorId,
    aging,
  }), [rows, today, branchId, advisorId, aging]);

  const openPaymentModal = (sale: ReceivableSaleRow) => {
    setSubmitError('');
    setSubmitSuccess('');
    const key = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? `finance-pay-${crypto.randomUUID()}`
      : `finance-pay-${sale.id}-${Date.now()}`;
    setPaymentDraft({
      sale,
      amount: (sale.balanceCents / 100).toFixed(2),
      method: 'transfer',
      reference: '',
      note: '',
      idempotencyKey: key,
    });
  };

  const handleRecordPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!paymentDraft || !supabase) return;
    const numericAmount = Number(paymentDraft.amount.replace(',', '.'));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setSubmitError('Ingresa un importe mayor a cero.');
      return;
    }
    if (Math.round(numericAmount * 100) > paymentDraft.sale.balanceCents) {
      setSubmitError('El abono supera el saldo pendiente de la venta.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      const { error } = await supabase.rpc('record_sale_payment', {
        p_idempotency_key: paymentDraft.idempotencyKey,
        p_sale_id: paymentDraft.sale.id,
        p_method: paymentDraft.method,
        p_amount: Number(numericAmount.toFixed(2)),
        p_reference: paymentDraft.reference.trim(),
        p_note: paymentDraft.note.trim(),
      });
      if (error) throw error;
      setSubmitSuccess(`Abono de ${money(Math.round(numericAmount * 100))} registrado en ${paymentDraft.sale.saleCode}.`);
      setPaymentDraft(null);
      onPaymentRecorded?.();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'No se pudo registrar el abono.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="panel perm-receivables" aria-labelledby="perm-receivables-title">
      <div className="perm-receivables-head">
        <div>
          <h2 id="perm-receivables-title">Cartera permanente por cliente</h2>
          <p className="perm-receivables-sub">
            Saldos acumulados de cualquier semana hasta quedar pagados o ajustados. Los clientes nunca se fusionan por nombre o teléfono.
          </p>
        </div>
        <div className="perm-receivables-filters" role="group" aria-label="Filtrar por antigüedad">
          {AGING_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              className={aging === option.id ? 'is-active' : ''}
              aria-pressed={aging === option.id}
              onClick={() => setAging(option.id)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="perm-receivables-summary">
        <article>
          <span>Deuda total visible</span>
          <b>{money(grouped.totalBalanceCents)}</b>
          <small>{grouped.openOrdersCount} órdenes abiertas</small>
        </article>
        <article>
          <span>Clientes identificados</span>
          <b>{grouped.customers.length}</b>
          <small>{money(grouped.identifiedBalanceCents)}</small>
        </article>
        <article>
          <span>Sin cliente identificado</span>
          <b>{grouped.unidentifiedSales.length}</b>
          <small>{money(grouped.unidentifiedBalanceCents)}</small>
        </article>
        {grouped.totalCreditCents > 0 && (
          <article>
            <span>Saldos a favor</span>
            <b>{money(grouped.totalCreditCents)}</b>
            <small>Separados de la deuda</small>
          </article>
        )}
      </div>

      {submitSuccess && (
        <p className="perm-receivables-feedback is-ok" role="status">{submitSuccess}</p>
      )}
      {sourceNote && (
        <p className="perm-receivables-note">{sourceNote}</p>
      )}

      {grouped.customers.length > 0 ? (
        <div className="table-wrap perm-receivables-table-wrap">
          <table className="perm-receivables-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th className="is-num">Órdenes</th>
                <th>Más antigua</th>
                <th className="is-num">Días</th>
                <th>Último abono</th>
                <th className="is-num">Saldo</th>
                <th className="is-action">Acción</th>
              </tr>
            </thead>
            <tbody>
              {grouped.customers.map((group) => {
                const isExpanded = expandedCustomerId === group.customerId;
                return (
                  <React.Fragment key={group.customerId}>
                    <tr className={isExpanded ? 'is-expanded' : ''}>
                      <td>
                        <button
                          type="button"
                          className="perm-receivables-expand"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedCustomerId(isExpanded ? null : group.customerId)}
                        >
                          {isExpanded ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
                          <span>
                            <b>{group.customerName}</b>
                            {group.customerPhone && <small>{group.customerPhone}</small>}
                          </span>
                        </button>
                      </td>
                      <td className="is-num">{group.openOrdersCount}</td>
                      <td className="is-mono">{group.oldestSaleDate}</td>
                      <td className={`is-num ${group.agingDays > 30 ? 'is-aged' : ''}`}>{group.agingDays}</td>
                      <td className="is-muted">{formatDateTime(group.lastPaymentAt)}</td>
                      <td className="is-num is-strong">
                        {money(group.totalBalanceCents)}
                        {group.creditBalanceCents > 0 && (
                          <small className="perm-receivables-credit">A favor {money(group.creditBalanceCents)}</small>
                        )}
                      </td>
                      <td className="is-action">
                        <div className="perm-receivables-row-actions">
                          {canSeeCrm && (
                            <a
                              className="perm-receivables-link"
                              href={`/operaciones/clientes?cliente=${encodeURIComponent(group.customerId)}`}
                            >
                              CRM <ArrowUpRight size={13} aria-hidden="true" />
                            </a>
                          )}
                          <button
                            type="button"
                            className="perm-receivables-btn"
                            onClick={() => setExpandedCustomerId(isExpanded ? null : group.customerId)}
                          >
                            {isExpanded ? 'Ocultar' : 'Ver ventas'}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr className="perm-receivables-detail-row">
                        <td colSpan={7}>
                          <div className="perm-receivables-sales-list">
                            {group.sales.map((sale) => (
                              <div key={sale.id} className="perm-receivables-sale-item">
                                <div>
                                  <b>{sale.saleCode}</b>
                                  <span>{sale.saleDate} · {sale.advisorName} · {sale.branchName}</span>
                                </div>
                                <div className="perm-receivables-sale-figures">
                                  <span>Cobrado {money(sale.collectedCents)} de {money(sale.adjustedTotalCents)}</span>
                                  <strong>{sale.balanceCents > 0 ? money(sale.balanceCents) : `A favor ${money(sale.creditBalanceCents)}`}</strong>
                                </div>
                                <div className="perm-receivables-sale-actions">
                                  <span className={`perm-receivables-age ${sale.ageDays > 30 ? 'is-aged' : ''}`}>
                                    {sale.ageDays} d
                                  </span>
                                  {canRecordPayment && sale.balanceCents > 0 && (
                                    <button
                                      type="button"
                                      className="perm-receivables-pay-btn"
                                      onClick={() => openPaymentModal(sale)}
                                    >
                                      <CreditCard size={14} aria-hidden="true" /> Registrar abono
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="perm-receivables-empty">No hay clientes identificados con deuda para este filtro.</p>
      )}

      {grouped.unidentifiedSales.length > 0 && (
        <div className="perm-receivables-unidentified">
          <h3>Cola de revisión: ventas sin cliente identificado</h3>
          <div className="table-wrap">
            <table className="perm-receivables-table">
              <thead>
                <tr>
                  <th>Venta</th>
                  <th>Fecha</th>
                  <th className="is-num">Días</th>
                  <th>Asesora / sucursal</th>
                  <th className="is-num">Saldo</th>
                  <th className="is-action">Acción</th>
                </tr>
              </thead>
              <tbody>
                {grouped.unidentifiedSales.map((sale) => (
                  <tr key={sale.id}>
                    <td><b>{sale.saleCode}</b></td>
                    <td className="is-mono">{sale.saleDate}</td>
                    <td className={`is-num ${sale.ageDays > 30 ? 'is-aged' : ''}`}>{sale.ageDays}</td>
                    <td className="is-muted">{sale.advisorName} · {sale.branchName}</td>
                    <td className="is-num is-strong">{money(sale.balanceCents)}</td>
                    <td className="is-action">
                      {canRecordPayment && sale.balanceCents > 0 && (
                        <button
                          type="button"
                          className="perm-receivables-pay-btn"
                          onClick={() => openPaymentModal(sale)}
                        >
                          <CreditCard size={14} aria-hidden="true" /> Registrar abono
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {paymentDraft && (
        <div className="perm-receivables-modal-backdrop">
          <form
            className="perm-receivables-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="perm-pay-modal-title"
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !submitting) setPaymentDraft(null);
            }}
            onSubmit={handleRecordPayment}
          >
            <div className="perm-receivables-modal-head">
              <div>
                <h3 id="perm-pay-modal-title">Registrar abono</h3>
                <p>{paymentDraft.sale.saleCode} · {paymentDraft.sale.customerName} · Saldo {money(paymentDraft.sale.balanceCents)}</p>
              </div>
              <button
                type="button"
                className="perm-receivables-close"
                aria-label="Cerrar"
                disabled={submitting}
                onClick={() => setPaymentDraft(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>

            <div className="perm-receivables-form-grid">
              <label>
                <span>Importe (USD)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={(paymentDraft.sale.balanceCents / 100).toFixed(2)}
                  required
                  value={paymentDraft.amount}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, amount: e.target.value })}
                />
              </label>
              <label>
                <span>Medio de pago</span>
                <select
                  value={paymentDraft.method}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, method: e.target.value as PaymentMethodId })}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.id} value={m.id}>{m.label}</option>
                  ))}
                </select>
              </label>
              <label className="is-full">
                <span>Referencia (opcional)</span>
                <input
                  type="text"
                  maxLength={200}
                  value={paymentDraft.reference}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, reference: e.target.value })}
                  placeholder="Número de comprobante"
                />
              </label>
              <label className="is-full">
                <span>Nota (opcional)</span>
                <input
                  type="text"
                  maxLength={300}
                  value={paymentDraft.note}
                  onChange={(e) => setPaymentDraft({ ...paymentDraft, note: e.target.value })}
                />
              </label>
            </div>

            {submitError && <p className="perm-receivables-feedback is-err" role="alert">{submitError}</p>}

            <div className="perm-receivables-modal-actions">
              <button type="button" className="button button-outline" disabled={submitting} onClick={() => setPaymentDraft(null)}>
                Cancelar
              </button>
              <button type="submit" className="button button-primary" disabled={submitting}>
                {submitting && <LoaderCircle size={14} className="spin" aria-hidden="true" />}
                Confirmar abono
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}

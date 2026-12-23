import React, { useId, useState } from 'react';
import { ChevronDown, ChevronUp, FileText, ShoppingCart, Store, Wallet } from 'lucide-react';

export type POSCounterContextBarProps = {
  mode: 'sale' | 'quote';
  branchLabel: string;
  cashStatusLabel: string;
  totalLabel: string;
  defaultExpanded?: boolean;
  children?: React.ReactNode;
};

export function POSCounterContextBar({
  mode,
  branchLabel,
  cashStatusLabel,
  totalLabel,
  defaultExpanded = false,
  children,
}: POSCounterContextBarProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const panelId = useId();
  const isQuote = mode === 'quote';

  return (
    <section
      className={`pos-context-bar${isQuote ? ' is-quote' : ''}`}
      aria-label="Contexto operativo del mostrador"
    >
      <div className="pos-context-bar-summary">
        <div className="pos-context-chip-group">
          <span className={`pos-context-mode-pill${isQuote ? ' is-quote' : ' is-sale'}`}>
            {isQuote ? <FileText size={13} strokeWidth={1.5} aria-hidden="true" /> : <ShoppingCart size={13} strokeWidth={1.5} aria-hidden="true" />}
            {isQuote ? 'Cotización' : 'Venta POS'}
          </span>
          <span className="pos-context-item">
            <Store size={13} strokeWidth={1.5} aria-hidden="true" />
            <span>{branchLabel}</span>
          </span>
          <span className="pos-context-item">
            <Wallet size={13} strokeWidth={1.5} aria-hidden="true" />
            <span>{cashStatusLabel}</span>
          </span>
        </div>

        <div className="pos-context-bar-right">
          <strong className="pos-context-total tabular-num" aria-label={`Total actual ${totalLabel}`}>
            {totalLabel}
          </strong>
          {children && (
            <button
              type="button"
              className="pos-context-toggle"
              aria-expanded={expanded}
              aria-controls={panelId}
              onClick={() => setExpanded((current) => !current)}
            >
              <span>{expanded ? 'Ocultar contexto' : 'Ver caja y métricas'}</span>
              {expanded ? <ChevronUp size={14} strokeWidth={1.5} aria-hidden="true" /> : <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />}
            </button>
          )}
        </div>
      </div>

      {children && (
        <div id={panelId} className="pos-context-bar-details" hidden={!expanded}>
          {children}
        </div>
      )}
    </section>
  );
}

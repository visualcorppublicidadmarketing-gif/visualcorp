import { ArrowRight, CheckCircle2, CreditCard, Factory, PackageCheck, Palette } from 'lucide-react';
import type { OrderBlockSummary, OrderCommandSummary, OrderSectionId } from './orderNextActionModel';
import './order-command-header.css';

const SECTION_ICON: Record<OrderSectionId, typeof CreditCard> = {
  payment: CreditCard,
  design: Palette,
  production: Factory,
  delivery: PackageCheck,
};

type Props = {
  summary: OrderCommandSummary;
  onAction: (section: OrderSectionId) => void;
};

export function OrderCommandHeader({ summary, onAction }: Props) {
  const { nextAction } = summary;
  return (
    <section className="order-command" aria-label={`Resumen del pedido ${summary.orderCode}`}>
      <div className="order-command-head">
        <div>
          <strong className="order-command-code">Pedido {summary.orderCode}</strong>
          <span className="order-command-meta">
            {summary.customerName}
            {summary.advisorName ? ` · ${summary.advisorName}` : ''}
            {summary.dueAt ? ` · Entrega ${summary.dueAt.slice(0, 10)}` : ''}
          </span>
        </div>
        {summary.isOverdue && <span className="order-command-overdue">Plazo vencido</span>}
      </div>

      <div className="order-command-grid" role="list" aria-label="Estado por etapa del pedido">
        {summary.blocks.map((block: OrderBlockSummary) => {
          const Icon = SECTION_ICON[block.section];
          return (
            <div key={block.section} className={`order-command-row is-${block.tone}`} role="listitem">
              <div className="order-command-row-label">
                <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                <span>{block.label}</span>
              </div>
              <div className="order-command-row-state">
                <b>{block.statusText}</b>
                <small>{block.detailText}</small>
              </div>
              <div className="order-command-row-action">
                {block.actionLabel && block.permitted ? (
                  <button
                    type="button"
                    className="order-command-link-btn"
                    onClick={() => onAction(block.section)}
                  >
                    {block.actionLabel}
                  </button>
                ) : (
                  <span className="order-command-muted">—</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="order-command-next">
        <div className="order-command-next-copy">
          {nextAction.id === 'none' ? (
            <CheckCircle2 size={16} strokeWidth={1.75} className="is-done" aria-hidden="true" />
          ) : (
            <ArrowRight size={16} strokeWidth={1.75} className="is-next" aria-hidden="true" />
          )}
          <div>
            <span>Siguiente acción</span>
            <b>{nextAction.label}</b>
            <small>{nextAction.reason}</small>
          </div>
        </div>
        {nextAction.targetSection && nextAction.permitted && (
          <button
            type="button"
            className="order-command-cta"
            onClick={() => onAction(nextAction.targetSection!)}
          >
            {nextAction.label}
          </button>
        )}
      </div>
    </section>
  );
}

import { useState } from 'react';
import { Check, Copy, FileCheck2, MessageSquareText, RotateCcw } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  buildCustomerFollowUpDraft,
  evaluateArtworkPreflight,
  type FollowUpKind,
} from './operationsWorkflowHelpers';
import './order-quick-workflow-bar.css';

type Props = {
  jobId: string;
  orderCode: string;
  customerName?: string | null;
  hasFile: boolean;
  widthCm?: number | null;
  heightCm?: number | null;
  revision?: number | null;
  approvalRequired: boolean;
  approvalStatus?: string | null;
  balanceCents?: number | null;
};

const FOLLOW_UP_OPTIONS: Array<{ id: FollowUpKind; label: string }> = [
  { id: 'art_approval', label: 'Aprobar arte' },
  { id: 'ready_for_pickup', label: 'Listo para entregar' },
  { id: 'delivered_thanks', label: 'Post-entrega' },
  { id: 'reorder_check', label: 'Recompra' },
];

export function OrderQuickWorkflowBar({
  jobId,
  orderCode,
  customerName,
  hasFile,
  widthCm,
  heightCm,
  revision,
  approvalRequired,
  approvalStatus,
  balanceCents,
}: Props) {
  const [draftOpen, setDraftOpen] = useState(false);
  const [followUpKind, setFollowUpKind] = useState<FollowUpKind>('ready_for_pickup');
  const [copied, setCopied] = useState(false);

  const preflight = evaluateArtworkPreflight({
    hasFile,
    widthCm,
    heightCm,
    revision,
    approvalRequired,
    approvalStatus,
  });

  const draftText = buildCustomerFollowUpDraft({
    kind: followUpKind,
    customerName,
    orderCode,
    balanceCents,
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(draftText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="order-qwb" aria-label="Revisión de arte y acciones rápidas">
      <div className="order-qwb-row">
        <div className={`order-qwb-preflight ${preflight.readyForProduction ? 'is-ok' : 'is-warn'}`}>
          <FileCheck2 size={15} strokeWidth={1.6} aria-hidden="true" />
          <div>
            <b>
              {preflight.readyForProduction ? 'Arte listo para producir' : 'Revisión de arte pendiente'}
              {' · '}{preflight.revisionLabel}
            </b>
            {!preflight.readyForProduction && (
              <small>{preflight.missingItems.join(' · ')}</small>
            )}
          </div>
        </div>

        <div className="order-qwb-actions">
          <Link className="order-qwb-btn" to={`/operaciones/pos?reorden=${encodeURIComponent(jobId)}`}>
            <RotateCcw size={14} strokeWidth={1.6} aria-hidden="true" /> Repetir pedido
          </Link>
          <button
            type="button"
            className="order-qwb-btn"
            aria-expanded={draftOpen}
            onClick={() => setDraftOpen((prev) => !prev)}
          >
            <MessageSquareText size={14} strokeWidth={1.6} aria-hidden="true" /> Aviso al cliente
          </button>
        </div>
      </div>

      {draftOpen && (
        <div className="order-qwb-draft">
          <div className="order-qwb-draft-tabs" role="group" aria-label="Tipo de aviso">
            {FOLLOW_UP_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={followUpKind === opt.id ? 'is-active' : ''}
                aria-pressed={followUpKind === opt.id}
                onClick={() => setFollowUpKind(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="order-qwb-draft-text">{draftText}</p>
          <div className="order-qwb-draft-foot">
            <small>Borrador para revisión humana; no se envía automáticamente.</small>
            <button type="button" className="order-qwb-btn" onClick={() => void handleCopy()}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copied ? 'Copiado' : 'Copiar texto'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/AuthProvider';
import {
  DESIGN_STATUS_LABELS, changeDesignWorkflow, localDateTime, resolveProductionPermissions,
  type DesignStatus, type DesignWorkflowJob, type ProductionJobEvent,
} from '../../lib/productionHub';
import { useDesignStatusShortcuts } from './useDesignStatusShortcuts';
import './design-workflow.css';

type Props = {
  job: DesignWorkflowJob;
  events?: ProductionJobEvent[];
  onChange?: () => void;
  mayRequestInformation?: boolean;
  unassigned?: boolean;
};

export function DesignWorkflowPanel({ job, events = [], onChange, mayRequestInformation, unassigned }: Props) {
  const auth = useAuth();
  const { designGroups, hasPermission, user } = auth;
  const [snapshot, setSnapshot] = useState({ status: job.design_status, revision: job.design_revision });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [undoRevision, setUndoRevision] = useState<number | null>(null);
  const [reason, setReason] = useState('');
  const pending = useRef(false);
  useEffect(() => {
    setSnapshot(previous => previous.revision > job.design_revision ? previous : {
      status: job.design_status, revision: job.design_revision,
    });
  }, [job.design_status, job.design_revision]);
  const group = designGroups.filter(item => item.id === job.design_group_id);
  const coordinator = resolveProductionPermissions(auth).canCoordinate && hasPermission('workshop', 'edit', job.branch_id);
  const advisor = group.some(item => item.role === 'advisor') && hasPermission('sales', 'edit', job.branch_id);
  const designer = group.some(item => item.role === 'designer') && hasPermission('workshop', 'edit', job.branch_id);
  const latest = events.find(event => event.event_type === 'design_status_changed');
  const mayUndo = undoRevision === snapshot.revision || (latest?.created_by === user?.id && latest?.details?.undo === false &&
    latest?.details?.revision === snapshot.revision);
  const canTake = designer && unassigned && snapshot.status === 1;
  const mayChange = (status: DesignStatus) => (coordinator || advisor || (designer && status < 3)) &&
    (status === snapshot.status + 1 || (canTake && status === 1) || (snapshot.status === 1 && status === 0));

  const apply = async (status?: DesignStatus, undo = false, message = '') => {
    if (pending.current || (status !== undefined && !mayChange(status))) return;
    const taking = status === 1 && canTake;
    pending.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await changeDesignWorkflow(job.id, snapshot.revision, status, message, undo);
      setSnapshot(result);
      if (message) {
        setReason('');
        setNotice('Aviso enviado al asesor responsable.');
      } else {
        if (!taking) setUndoRevision(undo ? null : result.revision);
        setNotice(taking ? 'Diseño asignado a ti.' : undo ? 'Cambio deshecho.' : 'Estado guardado.');
      }
      onChange?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar el cambio.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  };
  const onKeyDown = useDesignStatusShortcuts(status => void apply(status));
  if (!job.design_entered_at) return null;

  return (
    <section className="design-workflow" aria-label="Flujo de Diseño" onKeyDown={onKeyDown}>
      <div className="design-workflow-heading">
        <strong>Diseño · {DESIGN_STATUS_LABELS[snapshot.status]}</strong>
        {group[0] && <span className="design-workflow-group">{group[0].name}</span>}
      </div>
      {(advisor || designer || coordinator) && (
        <div className="design-workflow-controls" role="group" aria-label="Atajos de Diseño. Usa 0 a 4 con el foco en este grupo">
          {DESIGN_STATUS_LABELS.map((label, number) => {
            const status = number as DesignStatus;
            return <button key={number} type="button" className="button button-outline"
              aria-disabled={busy || !mayChange(status)} aria-keyshortcuts={String(number)}
              aria-pressed={snapshot.status === status} onClick={() => void apply(status)}>
              <kbd>{number}</kbd> {label}
            </button>;
          })}
          {canTake && <button type="button" className="button button-outline" disabled={busy} onClick={() => void apply(1)}>Tomar diseño</button>}
          {mayUndo && <button type="button" className="button button-outline" disabled={busy} onClick={() => void apply(undefined, true)}>Deshacer</button>}
        </div>
      )}
      {mayRequestInformation && (designer || coordinator) && (
        <form className="design-workflow-request" onSubmit={event => {
          event.preventDefault();
          if (reason.trim().length >= 3) void apply(undefined, false, reason.trim());
        }}>
          <label>Información o archivo faltante
            <textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={500} rows={2} />
          </label>
          <button type="submit" className="button button-outline" disabled={busy || reason.trim().length < 3}>Avisar al asesor</button>
        </form>
      )}
      <div className={`design-workflow-feedback${busy ? ' is-pending' : ''}${notice ? ' is-success' : ''}`}
        role="status" aria-live="polite" aria-atomic="true">
        {busy ? 'Guardando…' : notice}
      </div>
      {error && <div className="design-workflow-feedback is-error" role="alert">{error}</div>}
      {latest && <small className="design-workflow-audit">Último cambio · {String(latest.details?.actor_name || (latest.created_by === user?.id ? 'Tú' : latest.created_by || 'Sistema'))} · {localDateTime(latest.created_at)}</small>}
    </section>
  );
}

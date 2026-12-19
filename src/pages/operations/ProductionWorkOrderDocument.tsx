import { DocumentImageModal } from '../../components/DocumentImageModal';
import { getWorkOrderDisplayTitle, SPEC_LABELS, STEP_STATUS_LABELS, stamp, type ProductionJob, type ProductionStep } from '../../lib/productionHub';

const presentValue = (value: unknown): string => {
  if (value == null || value === '') return 'Por definir';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  if (Array.isArray(value)) return value.map(presentValue).join(' · ');
  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, part]) => `${SPEC_LABELS[key] || key.replaceAll('_', ' ')}: ${presentValue(part)}`)
      .join(' · ');
  }
  return String(value);
};

const humanKey = (key: string) =>
  SPEC_LABELS[key] || key.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());


export function ProductionWorkOrderDocument({ job, steps, onClose }: { job: ProductionJob; steps: ProductionStep[]; onClose: () => void }) {
  return (
        <DocumentImageModal title="Orden de trabajo" code={job.sale_code ? job.sale_code + " · " + job.id.slice(0, 8) : job.id} onClose={onClose}>
          <section><h2>{getWorkOrderDisplayTitle(job)}</h2><dl>
            <div><dt>Cliente</dt><dd>{job.customer_name || 'Por consultar'}</dd></div>
            <div><dt>Teléfono</dt><dd>{job.customer_phone || 'Por consultar'}</dd></div>
            <div><dt>Producto</dt><dd>{job.catalog_product?.name || job.title}</dd></div>
            <div><dt>Sucursal</dt><dd>{job.branch?.name || 'Por consultar'}</dd></div>
            <div><dt>Fecha prevista</dt><dd>{stamp(job.due_at)}</dd></div>
            <div><dt>Estado</dt><dd>{({open:'En curso',needs_review:'Revisión técnica',completed:'Terminado',cancelled:'Cancelado'} as Record<string,string>)[job.status] || job.status}</dd></div>
            <div><dt>Versión técnica</dt><dd>{job.spec_version}</dd></div>
            <div><dt>Asesoría</dt><dd>{job.advisor_name || 'Por consultar'}</dd></div>
            <div><dt>Archivo de arte</dt><dd>{job.artwork_reference || 'Por definir'}</dd></div>
          </dl></section>
          <section><h2>Especificaciones técnicas</h2><dl>
            {Object.entries(job.specifications || {}).map(([key, value]) => <div key={key}><dt>{humanKey(key)}</dt><dd>{presentValue(value)}</dd></div>)}
          </dl></section>
          <section><h2>Etapas de producción</h2><div className="table-wrap"><table><thead><tr><th>Etapa</th><th>Responsable / fecha</th><th>Estado / notas</th></tr></thead><tbody>
            {steps.map(step => <tr key={step.id}><td>{step.title}</td><td>{step.assigned_name || 'Por asignar'} · {stamp(step.due_at)}</td><td>{STEP_STATUS_LABELS[step.status] || step.status}{step.notes && <p>{step.notes}</p>}</td></tr>)}
          </tbody></table></div></section>
          {job.fulfillment_note && <section><h2>Indicaciones de entrega</h2><p>{job.fulfillment_note}</p></section>}
          <p className="doc-footnote">Orden técnica de producción · {job.id}</p>
        </DocumentImageModal>
  );
}

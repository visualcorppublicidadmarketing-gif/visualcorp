import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, PackageCheck, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { DesignWorkflowPanel } from './DesignWorkflowPanel';
import { PRODUCTION_CHANGED_EVENT, currentStage, useDesignQueueUpdates, type DesignWorkflowJob, type ProductionJobEvent } from '../../lib/productionHub';
import { resolveOrderCommandSummary, type OrderDesignStatus } from './orderNextActionModel';
import './advisor-jobs.css';

const SharedJobDetail = lazy(() => import('./ProductionJobDetailSheet'));


const PAGE_SIZE = 30;
const timeZone = 'America/Guayaquil';
const dayKey = (value: string | Date) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
const dayLabel = (value?: string | null) => value ? new Intl.DateTimeFormat('es-EC', { timeZone, dateStyle: 'medium' }).format(new Date(value)) : 'Por acordar';
const statusLabels: Record<string, string> = {
  waiting: 'En espera', queued: 'En cola', ready: 'Lista para iniciar', in_progress: 'En proceso',
  blocked: 'Necesita atención', open: 'En seguimiento', needs_review: 'Revisión necesaria',
  completed: 'Completado', cancelled: 'Cancelado',
};
const areaSlugs: Record<string, string> = {
  ASE: 'asesoria', ASESORIA: 'asesoria', DIS: 'diseno', DES: 'diseno', DISENO: 'diseno',
  IMP: 'impresion', SUB: 'sublimacion', LAS: 'laser', TAL: 'taller', NEO: 'taller',
};

type Job = DesignWorkflowJob & {
  id: string; organization_id: string; branch_id: string; sale_id: string; sale_line_id: string;
  advisor_id: string; workflow_code: string | null; sale_code: string | null; customer_name: string | null;
  customer_phone: string | null; title: string; specifications: Record<string, unknown> | null;
  spec_version: number; status: string; due_at: string | null; created_at: string; updated_at: string;
};
type Step = {
  id: string; job_id: string; step_key: string; step_order: number; title: string; status: string;
  area_id: string | null; assigned_to: string | null; due_at: string | null;
  areas?: { name?: string; code?: string } | null;
};
type Props = { delegatedAdvisorId?: string | null; advisorId: string; advisorName?: string; weekStart: string; weekEnd: string; refreshKey?: number; };

function textValue(value: unknown) { return typeof value === 'string' ? value.trim() : ''; }
function displayValue(value: unknown) { return typeof value === 'number' && Number.isFinite(value) ? String(value) : textValue(value); }
function isClosed(status: string) { return status === 'completed' || status === 'cancelled'; }
export function AdvisorJobsSection({ advisorId, delegatedAdvisorId, advisorName, weekStart, weekEnd, refreshKey = 0 }: Props) {
  const { organizationId, user, hasPermission } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [stepsByJob, setStepsByJob] = useState<Record<string, Step[]>>({});
  const [eventsByJob, setEventsByJob] = useState<Record<string, ProductionJobEvent[]>>({});
  const [hasMore, setHasMore] = useState(false);
  const [counts, setCounts] = useState({ active: 0, due: 0, all: 0 });
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [designNotices, setDesignNotices] = useState<Array<{ id: number; job_id: string; message: string }>>([]);
  const [filter, setFilter] = useState<'active' | 'due' | 'all' | 'design'>('active');
  const [detailJobId, setDetailJobId] = useState<string | null>(null);
  const [detailStepId, setDetailStepId] = useState<string | null>(null);
  const [detailFocus, setDetailFocus] = useState<'default' | 'delivery'>('default');
  const requestId = useRef(0);
  const canOpenArea = hasPermission('workshop', 'view');

  const loadJobs = useCallback(async (offset = 0, background = false) => {
    if (!supabase || !organizationId || !advisorId) return;
    const activeRequest = ++requestId.current;
    if (offset === 0 && !background) { setLoading(true); setJobs([]); setStepsByJob({}); setEventsByJob({}); }
    if (offset > 0) setLoadingMore(true);
    setError('');
    try {
      const end = `${weekEnd}T23:59:59.999999-05:00`;
      const scope = delegatedAdvisorId && advisorId === user?.id
        ? `advisor_id.eq.${advisorId},and(advisor_id.eq.${delegatedAdvisorId},created_by.eq.${advisorId})`
        : `advisor_id.eq.${advisorId}`;
      const countJobs = () => supabase!.from('production_jobs').select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId).or(scope);
      let query = supabase.from('production_jobs')
        .select('id,organization_id,branch_id,sale_id,sale_line_id,advisor_id,workflow_code,sale_code,customer_name,customer_phone,title,specifications,spec_version,status,due_at,created_at,updated_at,design_group_id,design_entered_at,design_status,design_revision')
        .eq('organization_id', organizationId).or(scope);
      if (filter === 'design') {
        query = query.gte('design_entered_at', `${weekStart}T00:00:00-05:00`)
          .lte('design_entered_at', end);
      } else if (filter === 'active' || filter === 'due') {
        query = query.not('status', 'in', '(completed,cancelled)');
        if (filter === 'due') query = query.or(`status.eq.needs_review,due_at.lte.${end}`);
      }
      const [{ data: page, error: jobsError }, allCount, activeCount, dueCount] = await Promise.all([query
        .order('updated_at', { ascending: false }).order('id', { ascending: false })
        .range(offset, offset + PAGE_SIZE - 1), countJobs(),
        countJobs().not('status', 'in', '(completed,cancelled)'),
        countJobs().not('status', 'in', '(completed,cancelled)').or(`status.eq.needs_review,due_at.lte.${end}`),
      ]);
      if (jobsError) throw jobsError;
      if (allCount.error || activeCount.error || dueCount.error) throw allCount.error || activeCount.error || dueCount.error;
      if (activeRequest !== requestId.current) return;
      setCounts({ all: allCount.count || 0, active: activeCount.count || 0, due: dueCount.count || 0 });
      const nextJobs = (page || []) as Job[];
      let nextSteps: Step[] = [];
      let nextEvents: ProductionJobEvent[] = [];
      if (nextJobs.length) {
        const jobIds = nextJobs.map(job => job.id);
        const [stepsResult, eventsResult] = await Promise.all([
          supabase.from('production_job_steps')
            .select('id,job_id,step_key,step_order,title,status,area_id,assigned_to,due_at,areas(name,code)')
            .eq('organization_id', organizationId).in('job_id', jobIds)
            .order('step_order', { ascending: true }),
          supabase.from('production_job_events')
            .select('id,job_id,step_id,event_type,details,created_by,created_at')
            .eq('organization_id', organizationId).in('job_id', jobIds)
            .eq('event_type', 'design_status_changed')
            .order('created_at', { ascending: false }),
        ]);
        if (stepsResult.error) throw stepsResult.error;
        if (eventsResult.error) throw eventsResult.error;
        if (activeRequest !== requestId.current) return;
        nextSteps = (stepsResult.data || []) as unknown as Step[];
        nextEvents = (eventsResult.data || []) as ProductionJobEvent[];
      }
      const grouped: Record<string, Step[]> = {};
      nextSteps.forEach(step => { (grouped[step.job_id] ||= []).push(step); });
      const groupedEvents: Record<string, ProductionJobEvent[]> = {};
      nextEvents.forEach(event => { (groupedEvents[event.job_id] ||= []).push(event); });
      setJobs(current => offset === 0 ? nextJobs : [...current, ...nextJobs.filter(job => !current.some(existing => existing.id === job.id))]);
      setStepsByJob(current => offset === 0 ? grouped : { ...current, ...grouped });
      setEventsByJob(current => offset === 0 ? groupedEvents : { ...current, ...groupedEvents });
      setHasMore(nextJobs.length === PAGE_SIZE);
    } catch (cause) {
      if (activeRequest === requestId.current) setError(cause instanceof Error ? cause.message : 'No se pudieron consultar los trabajos.');
    } finally {
      if (activeRequest === requestId.current) { setLoading(false); setLoadingMore(false); }
    }
  }, [organizationId, advisorId, delegatedAdvisorId, user?.id, filter, weekStart, weekEnd]);

  useEffect(() => {
    requestId.current += 1;
    setDetailJobId(null); setDetailStepId(null); setCounts({active:0,due:0,all:0}); setError(''); setJobs([]); setStepsByJob({}); setEventsByJob({}); setHasMore(false);
    if (advisorId) void loadJobs();
    return () => { requestId.current += 1; };
  }, [advisorId, loadJobs, refreshKey]);

  useEffect(() => {
    const client = supabase;
    if (!client || !user?.id || user.id !== advisorId || !organizationId) {
      setDesignNotices([]);
      return;
    }
    let active = true;
    const fetchNotices = async () => {
      const { data } = await client.from('production_notifications').select('id,job_id,message')
        .eq('organization_id', organizationId).eq('recipient_user_id', advisorId)
        .eq('notification_type', 'design_information_missing').is('read_at', null)
        .order('created_at', { ascending: false }).limit(30);
      if (active) setDesignNotices(data || []);
    };
    void fetchNotices();
    const channel = client.channel('advisor-design-notices-' + advisorId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'production_notifications',
        filter: 'recipient_user_id=eq.' + advisorId }, () => void fetchNotices()).subscribe();
    return () => { active = false; void client.removeChannel(channel); };
  }, [advisorId, organizationId, refreshKey, user?.id]);

  useDesignQueueUpdates(advisorId ? organizationId : null, () => void loadJobs(0, true));
  useEffect(() => {
    if (!advisorId) return;
    const reload = () => void loadJobs(0, true);
    window.addEventListener(PRODUCTION_CHANGED_EVENT, reload);
    window.addEventListener('focus', reload);
    return () => {
      window.removeEventListener(PRODUCTION_CHANGED_EVENT, reload);
      window.removeEventListener('focus', reload);
    };
  }, [advisorId, loadJobs]);

  const visibleJobs = jobs;
  const { active: activeCount, due: dueCount } = counts;
  const thisWeekLabel = `${dayLabel(`${weekStart}T12:00:00-05:00`)} – ${dayLabel(`${weekEnd}T12:00:00-05:00`)}`;

  return <section className="panel advisor-jobs" aria-labelledby="advisor-jobs-title">
    <header className="advisor-jobs-head">
      <div><span className="eyebrow">TRABAJOS · {advisorName || 'ASESORÍA'}</span><h2 id="advisor-jobs-title">Seguimiento de trabajos</h2><p>Consulta el avance y añade cambios de instrucciones para el equipo. Las ventas confirmadas conservan sus importes originales.</p></div>
      {advisorId && <button type="button" className="button button-outline" onClick={() => void loadJobs()} disabled={loading || loadingMore}><RefreshCw size={15}/> Actualizar</button>}
    </header>
    {designNotices.length > 0 && <ul className="advisor-jobs-alert" aria-label="Avisos de Diseño">
      {designNotices.map(item => <li key={item.id}>
        <strong>Falta información</strong> · {item.message}{' '}
        <Link to={`/operaciones/trabajos/asesoria?trabajo=${item.job_id}`}>Abrir ficha</Link>{' '}
        <button type="button" onClick={async () => {
          const response = await supabase?.rpc('mark_production_notification_read', { p_notification_id: item.id });
          if (response?.error) setError(response.error.message);
          else setDesignNotices(current => current.filter(notice => notice.id !== item.id));
        }}>Marcar leído</button>
      </li>)}
    </ul>}
    {!advisorId ? <div className="advisor-jobs-empty">Selecciona <b>Por asesora</b> o una caja para consultar sus trabajos.</div> : <>
      <div className="advisor-jobs-toolbar"><div className="advisor-jobs-filters" role="group" aria-label="Filtrar trabajos"><button type="button" aria-pressed={filter === 'active'} onClick={() => setFilter('active')}>En seguimiento <b>{activeCount}</b></button><button type="button" aria-pressed={filter === 'due'} onClick={() => setFilter('due')}>Por atender <b>{dueCount}</b></button><button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>Todos <b>{counts.all}</b></button></div><button type="button" className="button button-outline" aria-pressed={filter === 'design'} onClick={() => setFilter('design')}>Ingresos de Diseño</button><small>Semana {thisWeekLabel}</small></div>
      {error && <div className="advisor-jobs-alert" role="alert">{error} <button type="button" onClick={() => void loadJobs()}>Actualizar</button></div>}
      {loading ? <div className="advisor-jobs-empty" role="status">Cargando trabajos del asesor…</div> : !error && visibleJobs.length === 0 ? <div className="advisor-jobs-empty">{jobs.length === 0 ? 'Aún no hay trabajos vinculados a las ventas de esta persona.' : 'No hay trabajos para este filtro.'}</div> : <div className="advisor-jobs-list">{visibleJobs.map(job => {
        const stages = stepsByJob[job.id] || [];
        const step = currentStage(stages);
        const spec = job.specifications || {};
        const completed = stages.filter(item => item.status === 'completed').length;
        const overdue = Boolean(job.due_at && !isClosed(job.status) && dayKey(job.due_at) < dayKey(new Date()));
        const areaSlug = step?.areas?.code ? areaSlugs[step.areas.code.toUpperCase()] : undefined;
        const nonCancelled = stages.filter(item => item.status !== 'cancelled');
        const hasBlocked = stages.some(item => item.status === 'blocked');
        const designStatus: OrderDesignStatus = !job.design_entered_at
          ? 'none'
          : job.design_status === 3 || job.design_status === 4
            ? 'approved'
            : job.design_status === 2
              ? 'awaiting_review'
              : 'in_design';
        const command = resolveOrderCommandSummary({
          id: job.id,
          orderCode: job.sale_code || job.workflow_code || 'Trabajo',
          customerName: job.customer_name,
          dueAt: job.due_at,
          isOverdue: overdue,
          payment: { canCollect: true },
          design: { status: designStatus, canApprove: true, canDeliverArt: false },
          production: {
            status: hasBlocked ? 'blocked' : job.status,
            currentStageTitle: step?.title || null,
            currentAreaName: step?.areas?.name || null,
            completedSteps: completed,
            totalSteps: nonCancelled.length,
            blocked: hasBlocked,
            canAdvance: canOpenArea,
          },
          delivery: { dueAt: job.due_at, isOverdue: overdue, canDeliver: true },
        });
        return <article className="advisor-job" data-status={job.status} key={job.id}>
          <div className="advisor-job-main"><div className="advisor-job-top"><span className="advisor-job-code">{job.sale_code || job.workflow_code || 'Trabajo'}</span><span className="advisor-job-status">{statusLabels[job.status] || job.status}</span>{overdue && <span className="advisor-job-overdue">Plazo vencido</span>}</div><h3>{job.title}</h3><p className="advisor-job-customer">{job.customer_name || 'Cliente pendiente'}{job.customer_phone && <> · <a href={`tel:${job.customer_phone.replace(/[^+\d]/g, '')}`}>{job.customer_phone}</a></>}</p><div className="advisor-job-specs">{displayValue(spec.width_cm) && displayValue(spec.height_cm) && <span>Medidas <b>{displayValue(spec.width_cm)} × {displayValue(spec.height_cm)} cm</b></span>}{textValue(spec.material) && <span>Material <b>{textValue(spec.material)}</b></span>}{textValue(spec.finish) && <span>Acabado <b>{textValue(spec.finish)}</b></span>}{spec.site_visit_required === true && <span>Visita de medidas requerida</span>}{spec.installation_required === true && <span>Incluye instalación</span>}</div>{textValue(spec.description) && <p className="advisor-job-description">{textValue(spec.description)}</p>}</div>
          <div className="advisor-job-progress"><div><span>Etapa actual</span><b>{step?.title || 'Sin etapas configuradas'}</b><small>{step?.areas?.name || 'Área por asignar'} · {step ? statusLabels[step.status] || step.status : 'Ruta por revisar'}</small></div><div><span>Avance</span><b>{completed} / {nonCancelled.length}</b><small>etapas completadas</small></div><div><span>Siguiente acción</span><b className={overdue ? 'is-overdue' : ''}>{command.nextAction.label}</b><small>{dayLabel(job.due_at)}</small></div></div>
          <div className="advisor-job-actions">
            {job.status !== 'cancelled' && (
              <button
                type="button"
                className="button button-primary advisor-job-deliver-btn"
                onClick={() => {
                  setDetailJobId(job.id);
                  setDetailStepId(null);
                  setDetailFocus('delivery');
                }}
              >
                <PackageCheck size={15} aria-hidden="true" /> Registrar entrega
              </button>
            )}
            <button
              type="button"
              className="button button-outline"
              onClick={() => {
                setDetailJobId(job.id);
                setDetailStepId(null);
                setDetailFocus('default');
              }}
            >
              Ver ficha e instrucciones <ArrowUpRight size={14} aria-hidden="true" />
            </button>
            {canOpenArea && areaSlug && (
              <Link
                className="advisor-job-area-link"
                to={`/operaciones/trabajos/${areaSlug}?trabajo=${encodeURIComponent(job.id)}`}
              >
                Abrir {step?.areas?.name || 'área'} <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            )}
          </div>
          {job.design_entered_at && <DesignWorkflowPanel key={job.id} job={job} events={eventsByJob[job.id] || []} />}

        </article>;
      })}</div>}
      {hasMore && <div className="advisor-jobs-more"><span>Mostrando {jobs.length} trabajos recientes.</span><button type="button" className="button button-outline" disabled={loadingMore || loading} onClick={() => void loadJobs(jobs.length)}>{loadingMore ? 'Cargando…' : 'Cargar más trabajos'}</button></div>}
    </>}
    {detailJobId && <Suspense fallback={<p role="status">Cargando ficha compartida…</p>}><SharedJobDetail open jobId={detailJobId} stepId={detailStepId} contextAreaCode="ASE" initialFocus={detailFocus} onClose={() => { setDetailJobId(null); setDetailFocus('default'); }} onChanged={() => loadJobs(0, true)} onSelectStep={setDetailStepId}/></Suspense>}
  </section>;
}

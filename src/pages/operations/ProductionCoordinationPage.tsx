import { ProductionIntelligenceStrip } from '../../components/suite/ProductionIntelligenceStrip';
import { analyzeProductionBottlenecks, groupJobsIntoOrderBatches } from '../../lib/productionBatchIntelligence';
/**
 * Visual Corp Suite — Production Coordination Page (Fase 2.3)
 *
 * Centro de coordinación de producción (/operaciones/coordinacion-trabajos).
 * Vista unificada de Diseño, Asesoría, Impresión, Sublimación, Corte láser y Taller.
 * Integrada con ProductionJobDetailSheet (apertura in-situ sin pérdida de contexto),
 * sistema de 7 vistas (ProductionQueueViews), sincronización con useProductionSync,
 * convivencia con órdenes heredadas y Chatter 360°.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock3,
  ExternalLink,
  FolderOpen,
  Layers,
  MessageSquare,
  PackageCheck,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Workflow,
} from 'lucide-react';
import { AppFrame } from '../../app/layout';
import { useAuth } from '../../auth/AuthProvider';
import { useProductionViewSession } from '../../hooks/useProductionViewSession';
import { EmptyState } from '../../components/feedback';
import { ChatterDrawer360 } from '../../components/ui/ChatterDrawer360';
import { ProductionWorkspaceHeader } from '../../components/ui/ProductionWorkspaceHeader';
import { supabase } from '../../lib/supabaseClient';
import {
  type AreaCode,
  type CoordinationListItem,
  type LegacyProductionOrder,
  type ProductionJob,
  type ProductionQueueViewMode,
  type ProductionStep,
  type StepStatus,
  AREA_CODE_TO_SLUG,
  PRODUCTION_AREA_CONFIG,
  PRODUCTION_AREA_LIST,
  STEP_STATUS_LABELS,
  currentStage,
  dayKey,
  getGlobalProductionUiPrefs,
  getSharedProductionViewMode,
  isDateOverdue,
  isStepOpen,
  priorityDetails,
  productionArtworkLabel,
  resolveProductionPermissions,
  safeDate,
  setGlobalProductionUiPrefs,
  setProductionViewMode,
  stamp,
  todayKey,
  useProductionSync,
  useDesignQueueUpdates,
} from '../../lib/productionHub';
import { ProductionJobDetailSheet } from './ProductionJobDetailSheet';
import {
  ProductionQueueSkeleton,
  ProductionSyncNotice,
} from './ProductionQueueComponents';
import {
  ProductionQueueViews,
  type ProductionQueueViewItem,
} from './ProductionQueueViews';
import { AreaAutomationBar, useLinkedArtQueue } from './AreaAutomationBar';
import { toast } from 'sonner';
import {
  type ProductionJobMediaItem,
  deleteProductionJobMedia,
  uploadProductionJobImages,
  useProductionJobMediaBatch,
} from '../../lib/productionJobMedia';

import './production-coordination.css';
import './production-coordination-desk.css';

type CoordinationFilter =
  | 'all'
  | 'attention'
  | 'blocked'
  | 'overdue'
  | 'files'
  | 'quality'
  | 'delivery'
  | 'balance';

const FILTERS: Array<{ key: CoordinationFilter; label: string }> = [
  { key: 'all', label: 'Todos los trabajos' },
  { key: 'attention', label: 'Requieren atención' },
  { key: 'blocked', label: 'Bloqueados' },
  { key: 'overdue', label: 'Vencidos' },
  { key: 'files', label: 'Archivos pendientes' },
  { key: 'quality', label: 'Calidad' },
  { key: 'delivery', label: 'Entrega' },
  { key: 'balance', label: 'Saldo pendiente' },
];

const VALID_COORDINATION_FILTERS = new Set<CoordinationFilter>([
  'all',
  'attention',
  'blocked',
  'overdue',
  'files',
  'quality',
  'delivery',
  'balance',
]);

const VALID_VIEW_MODES = new Set<ProductionQueueViewMode>([
  'summary',
  'cards',
  'list',
  'table',
  'icons',
  'kanban',
  'day',
  'week',
  'month',
]);

const PAGE_SIZE = 50;

export function ProductionCoordinationPage() {
  const auth = useAuth();
  const { organizationId } = auth;
  const permissions = resolveProductionPermissions(auth);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Permiso de acceso
  const canView = permissions.canViewSales || permissions.canViewWorkshop;

  // Parámetros de URL
  const rawFilter = searchParams.get('filter');
  const activeFilter: CoordinationFilter =
    rawFilter && VALID_COORDINATION_FILTERS.has(rawFilter as CoordinationFilter)
      ? (rawFilter as CoordinationFilter)
      : 'all';

  const areaFilter = searchParams.get('area') || 'all';
  const searchQuery = searchParams.get('q') || '';
  const dateParam = searchParams.get('fecha') || undefined;
  const selectedDate = dateParam || todayKey();

  const selectedJobId = searchParams.get('trabajo') || searchParams.get('job') || null;
  const selectedStepId = searchParams.get('paso') || null;

  // Persistencia de modo de vista
  const viewParam = searchParams.get('view') as ProductionQueueViewMode | null;
  const storedMode = getSharedProductionViewMode('coordinacion');
  const activeViewMode: ProductionQueueViewMode =
    viewParam && VALID_VIEW_MODES.has(viewParam) ? viewParam : storedMode;

  // Estados de datos
  const requestVersion = useRef(0);
  const [jobs, setJobs] = useState<ProductionJob[]>([]);
  const [steps, setSteps] = useState<ProductionStep[]>([]);
  const [legacyOrders, setLegacyOrders] = useState<LegacyProductionOrder[]>([]);
  const [page, setPage] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [serverCounts, setServerCounts] = useState<Record<CoordinationFilter, number>>({ all: 0, attention: 0, blocked: 0, overdue: 0, files: 0, quality: 0, delivery: 0, balance: 0 });
  const queryKey = JSON.stringify([organizationId, auth.user?.id, auth.branchScopes, auth.designGroups, searchQuery, areaFilter, activeFilter]);
  const currentQuery = useRef(queryKey);
  currentQuery.current = queryKey;
  const loadedKeyRef = useRef<string | null>(null);
  const loadedPageRef = useRef(0);
  const [loadedQueryKey, setLoadedQueryKey] = useState<string | null>(null);
  const hasLoaded = Boolean(organizationId && loadedQueryKey === queryKey);
  const [loading, setLoading] = useState(true);
  useProductionViewSession({ organizationId, userId: auth.user?.id, ready: hasLoaded && !loading });
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [balanceUnavailable, setBalanceUnavailable] = useState(false);
  const artByJobId = useLinkedArtQueue(organizationId, jobs);
  const mediaByJobId = useProductionJobMediaBatch(
    organizationId,
    jobs,
    auth.user?.id,
    permissions.canCoordinate,
  );

  const handleUploadCardMedia = useCallback(
    async (viewItem: ProductionQueueViewItem<CoordinationListItem>, files: File[]) => {
      if (!auth.user || !organizationId || !viewItem.jobId) return;
      const toastId = toast.loading(
        files.length === 1 ? 'Subiendo imagen…' : `Subiendo ${files.length} imágenes…`,
      );
      try {
        await uploadProductionJobImages({
          organizationId,
          jobId: viewItem.jobId,
          stepId: viewItem.original.currentStep?.id || null,
          areaCode: 'COORD',
          files,
          user: auth.user,
          canCoordinate: permissions.canCoordinate,
        });
        toast.success(
          files.length === 1
            ? 'Imagen agregada · visible en todas las áreas'
            : `${files.length} imágenes agregadas · visibles en todas las áreas`,
          { id: toastId },
        );
      } catch (cause) {
        toast.error(cause instanceof Error ? cause.message : 'No pudimos subir la imagen.', { id: toastId });
      }
    },
    [auth.user, organizationId, permissions.canCoordinate],
  );

  const handleDeleteCardMedia = useCallback(
    async (_viewItem: ProductionQueueViewItem<CoordinationListItem>, media: ProductionJobMediaItem) => {
      try {
        await deleteProductionJobMedia(media);
        toast.success('Imagen eliminada.');
      } catch (cause) {
        toast.error(cause instanceof Error ? cause.message : 'No pudimos eliminar la imagen.');
      }
    },
    [],
  );

  // Chatter Drawer
  const [chatterTarget, setChatterTarget] = useState<{
    recordId: string;
    recordTitle: string;
    recordSubtitle: string;
    recordStage: string;
    metadata?: { saleId: string; orderCode: string | null };
  } | null>(null);

  // Carga de página con paginación
  const loadPage = useCallback(
    async (nextPage: number, replace: boolean) => {
      if (!supabase || !organizationId || !canView) return false;
      const request = ++requestVersion.current;
      if (replace) {
        if (loadedKeyRef.current !== queryKey) setLoading(true);
      } else setLoadingMore(true);
      setError('');

      try {
        // Refresh every already-loaded page together so a background update keeps
        // the user's place in a long queue.
        const throughPage = replace && nextPage === 0 && loadedKeyRef.current === queryKey
          ? loadedPageRef.current : nextPage;
        const pageNumbers = replace && nextPage === 0
          ? Array.from({ length: throughPage + 1 }, (_, index) => index) : [nextPage];
        const boardResults = await Promise.all(pageNumbers.map((pageNumber) =>
          supabase!.rpc('list_production_coordination_jobs_filtered', {
            p_organization_id: organizationId,
            p_limit: PAGE_SIZE,
            p_offset: pageNumber * PAGE_SIZE,
            p_search: searchQuery,
            p_area: areaFilter,
            p_filter: activeFilter,
          })
        ));
        for (const result of boardResults) if (result.error) throw result.error;
        const boardResult = boardResults[0];

        const board = (boardResult.data || { total: 0, items: [] }) as {
          total: number;
          counts: Record<CoordinationFilter, number>;
          balance_unavailable: boolean;
          items: Array<{
            source: 'job' | 'legacy';
            job?: ProductionJob;
            steps?: ProductionStep[];
            order?: LegacyProductionOrder;
          }>;
        };

        board.items = boardResults.flatMap((result) => (result.data?.items || []) as typeof board.items);

        const pageJobs = board.items
          .filter((item) => item.source === 'job' && item.job)
          .map((item) => item.job!) as ProductionJob[];

        const pageSteps = board.items
          .filter((item) => item.source === 'job')
          .flatMap((item) => item.steps || []) as ProductionStep[];

        const pageLegacy = board.items
          .filter((item) => item.source === 'legacy' && item.order)
          .map((item) => item.order!) as LegacyProductionOrder[];

        if (request !== requestVersion.current || currentQuery.current !== queryKey) return false;
        loadedKeyRef.current = queryKey;
        loadedPageRef.current = throughPage;
        setJobs((current) => (replace ? pageJobs : [...current, ...pageJobs]));
        setSteps((current) => (replace ? pageSteps : [...current, ...pageSteps]));
        setLegacyOrders((current) =>
          replace ? pageLegacy : [...current, ...pageLegacy]
        );
        setTotalCount(board.total || 0);
        setServerCounts(board.counts);
        setLoadedQueryKey(queryKey);
        setBalanceUnavailable(board.balance_unavailable);
        setPage(throughPage);
        return true;
      } catch (cause) {
        if (request !== requestVersion.current || currentQuery.current !== queryKey) return false;
        setError(
          cause instanceof Error
            ? cause.message
            : 'No se pudo cargar la coordinación de trabajos.'
        );
        return false;
      } finally {
        if (request === requestVersion.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [canView, organizationId, searchQuery, areaFilter, activeFilter, queryKey]
  );

  // useProductionSync para revalidación automática
  const { refreshing, isStale, triggerRefresh, markSynced } = useProductionSync({
    onRefresh: async () => {
      if (!await loadPage(0, true)) throw new Error('No se pudo sincronizar la coordinación.');
    },
    staleAfterMs: 120000,
  });

  useDesignQueueUpdates(canView ? organizationId : null, () => void triggerRefresh());

  useEffect(() => {
    let active = true;
    void loadPage(0, true).then((success) => { if (active && success) markSynced(); });
    return () => { active = false; };
  }, [loadPage, markSynced]);

  // Manejadores de URL y filtros
  const handleFilterChange = (filterKey: CoordinationFilter) => {
    const next = new URLSearchParams(searchParams);
    if (filterKey === 'all') next.delete('filter');
    else next.set('filter', filterKey);
    setSearchParams(next);
  };

  const handleAreaFilterChange = (code: string) => {
    const next = new URLSearchParams(searchParams);
    if (code === 'all') next.delete('area');
    else next.set('area', code);
    setSearchParams(next);
  };

  const handleSearchChange = (val: string) => {
    const next = new URLSearchParams(searchParams);
    if (!val.trim()) next.delete('q');
    else next.set('q', val);
    setSearchParams(next);
  };

  const handleViewModeChange = (mode: ProductionQueueViewMode) => {
    setProductionViewMode('coordinacion', mode);
    const next = new URLSearchParams(searchParams);
    next.set('view', mode);
    setSearchParams(next);
  };

  const handleSelectDate = (dateKey: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('fecha', dateKey);
    setSearchParams(next);
  };

  // Abrir Ficha Unificada in-situ
  const handleOpenItem = (viewItem: ProductionQueueViewItem<CoordinationListItem>) => {
    const item = viewItem.original;
    if (item.source === 'legacy') {
      if (item.order?.can_open_detail) {
        navigate('/operaciones/flujos?tab=production');
      }
      return;
    }
    if (!item.job) return;

    const next = new URLSearchParams(searchParams);
    next.set('trabajo', item.job.id);
    if (item.currentStep) {
      next.set('paso', item.currentStep.id);
    } else {
      next.delete('paso');
    }
    setSearchParams(next);
  };

  const closeJobDetail = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('trabajo');
    next.delete('job');
    next.delete('paso');
    setSearchParams(next);
  };

  const chooseStep = (stepId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('paso', stepId);
    setSearchParams(next);
  };

  // Construcción de ítems consolidados de trabajos modernos
  const jobItems = useMemo<CoordinationListItem[]>(() => {
    return jobs.map((job) => {
      const jobSteps = steps
        .filter((step) => step.job_id === job.id)
        .sort((a, b) => a.step_order - b.step_order);
      const current = currentStage(jobSteps);
      return {
        source: 'job',
        job,
        steps: jobSteps,
        currentStep: current,
      };
    });
  }, [jobs, steps]);

  // The filtered RPC returns the authoritative result set and counters.
  const visibleJobs = jobItems;
  const visibleLegacy = legacyOrders;

  // Mapeo unificado a ProductionQueueViewItem para las 7 vistas
  const queueViewItems = useMemo<ProductionQueueViewItem<CoordinationListItem>[]>(() => {
    const mappedJobs: ProductionQueueViewItem<CoordinationListItem>[] = visibleJobs.map(
      (item) => {
        const job = item.job!;
        const current = item.currentStep;
        const dueAt = current?.due_at || job.fulfillment_due_at || job.due_at;
        const status =
          (current?.status as StepStatus) ||
          (['ready_for_delivery', 'scheduled'].includes(job.fulfillment_status || '')
            ? 'completed'
            : job.status === 'completed'
            ? 'completed'
            : 'waiting');

        const stepAreaCode =
          ((current?.area as { code?: string } | undefined)?.code ||
            current?.area_code ||
            'ASE') as AreaCode;
        const areaConfig =
          PRODUCTION_AREA_CONFIG[AREA_CODE_TO_SLUG[stepAreaCode] || 'asesoria'];

        const priority = priorityDetails({
          step: current,
          job,
        });

        const completedSteps = (item.steps || []).filter(
          (s) => s.status === 'completed'
        ).length;
        const totalSteps = item.steps?.length || 0;
        const linkedArt = artByJobId[job.id];

        return {
          id: job.id,
          title: job.title,
          code: job.sale_code || 'PEDIDO',
          customer: job.customer_name || 'Cliente por consultar',
          dueAt,
          dueKey: dayKey(dueAt),
          status,
          statusLabel: STEP_STATUS_LABELS[status] || status,
          ownerLabel: current?.assigned_to
            ? current.assigned_to === auth.user?.id
              ? 'A mi cargo'
              : current.assigned_name || 'Responsable asignado'
            : 'Sin responsable',
          overdue: isDateOverdue(dueAt),
          original: item,
          materialBlocked: job.material_blocked,
          artworkLabel: productionArtworkLabel(job),
          instructions: current?.notes || String(job.specifications?.description || ''),
          stageName: current?.title || job.title,
          areaName: areaConfig?.title || 'Coordinación',
          balanceDue: Boolean(job.balance_due),
          priorityScore: priority.score,
          priorityReason: priority.reason,
          progressCompleted: completedSteps,
          progressTotal: totalSteps,
          canAct: true,
          kanbanStep: current && permissions.canCoordinate && auth.hasPermission('workshop', 'edit', job.branch_id)
            ? { id: current.id, updatedAt: current.updated_at, handoffPending: current.handoff_status === 'pending',
                design: stepAreaCode === 'DIS' ? { jobId: job.id, revision: job.design_revision } : undefined }
            : undefined,
          actionLabel: 'Ver ficha',
          thumbUrl: linkedArt?.thumbUrl ?? null,
          artStatus: linkedArt?.artStatus ?? null,
          artSqm: linkedArt?.artSqm ?? null,
          artInkMl: linkedArt?.artInkMl ?? null,
          artMaterialCode: linkedArt?.artMaterialCode ?? null,
          artPrintedAt: linkedArt?.artPrintedAt ?? null,
          customerPhone: linkedArt?.customerPhone ?? null,
          jobId: job.id,
          saleId: job.sale_id,
          shortTitle: job.short_title ?? null,
          advisorName: job.advisor_name ?? null,
          createdAt: job.created_at,
          lotStatus: job.fulfillment_status || null,
          hasLots: Boolean(job.lot_summary && job.lot_summary.total > 0),
          mediaItems: mediaByJobId[job.id] || [],
          onOpenChatter: () =>
            setChatterTarget({
              recordId: job.id,
              metadata: { saleId: job.sale_id, orderCode: job.sale_code },
              recordTitle: job.title,
              recordSubtitle: `${current?.area_name || stepAreaCode} · ${job.sale_code || job.id.slice(0, 8)}`,
              recordStage: STEP_STATUS_LABELS[status] || status,
            }),
          clientPortalHref: `/seguimiento/${encodeURIComponent(job.sale_code || job.id.slice(0, 8))}`,
          goToAreaHref: `/operaciones/trabajos/${AREA_CODE_TO_SLUG[stepAreaCode] || 'asesoria'}?trabajo=${encodeURIComponent(job.id)}${current ? `&paso=${encodeURIComponent(current.id)}` : ''}`,
        };
      }
    );

    const mappedLegacy: ProductionQueueViewItem<CoordinationListItem>[] = visibleLegacy.map(
      (order) => {
        const status: StepStatus =
          order.status === 'queued'
            ? 'ready'
            : order.status === 'quality_review'
            ? 'in_progress'
            : order.status === 'blocked'
            ? 'blocked'
            : order.status === 'completed'
            ? 'completed'
            : 'waiting';

        return {
          id: `legacy-${order.id}`,
          title: `[Heredada] ${order.title}`,
          code: order.order_code,
          customer: order.area_name || 'Orden interna',
          dueAt: order.due_at,
          dueKey: dayKey(order.due_at),
          status,
          statusLabel:
            order.status === 'blocked'
              ? 'Bloqueada'
              : order.status === 'quality_review'
              ? 'Control de calidad'
              : order.status === 'ready'
              ? 'Lista para iniciar'
              : order.status === 'queued'
              ? 'En espera'
              : order.status,
          ownerLabel: order.assigned_name || (order.assigned ? 'Responsable asignado' : 'Sin responsable'),
          overdue: isDateOverdue(order.due_at),
          original: {
            source: 'legacy' as const,
            order,
          },
          stageName: order.next_step || 'Flujo legado',
          areaName: order.area_name || 'Taller',
          balanceDue: false,
          priorityScore: 20,
          priorityReason: 'Orden heredada en transición',
          canAct: Boolean(order.can_open_detail),
          actionLabel: 'Abrir en flujos',
          isLegacy: true,
          onOpenChatter: () =>
            setChatterTarget({
              recordId: order.order_code,
              recordTitle: order.title,
              recordSubtitle: `Orden interna · ${order.area_name || 'Taller'}`,
              recordStage: order.status,
            }),
        };
      }
    );

    return [...mappedJobs, ...mappedLegacy];
  }, [visibleJobs, visibleLegacy, auth.user?.id, auth.hasPermission, permissions.canCoordinate, artByJobId, mediaByJobId]);

  const coordAutomationData = useMemo(() => {
    const pendingHandoffStepIds: string[] = [];
    const readyToStartStepIds: string[] = [];
    const printedToCompleteSteps: Array<{ stepId: string; title: string }> = [];
    const readyToNotifyJobs: Array<{ title: string; code: string; customer: string; phone?: string | null }> = [];

    for (const item of visibleJobs) {
      const job = item.job;
      if (!job) continue;
      const cur = item.currentStep;
      const linked = artByJobId[job.id];
      const curAreaCode = (cur?.area as { code?: string } | undefined)?.code || cur?.area_code;
      if (cur && isStepOpen(cur.status)) {
        if (cur.status === 'ready' && cur.handoff_status === 'pending') {
          pendingHandoffStepIds.push(cur.id);
        } else if (cur.status === 'ready' && curAreaCode !== 'DIS') {
          readyToStartStepIds.push(cur.id);
        }
        if (curAreaCode === 'IMP' && linked?.artStatus === 'printed' && (cur.status === 'in_progress' || cur.status === 'ready')) {
          printedToCompleteSteps.push({ stepId: cur.id, title: job.title });
        }
      }
      if (
        linked?.artStatus === 'printed' ||
        ['ready_for_delivery', 'scheduled'].includes(job.fulfillment_status || '')
      ) {
        readyToNotifyJobs.push({
          title: job.title,
          code: job.sale_code || 'PEDIDO',
          customer: job.customer_name || 'Cliente',
          phone: linked?.customerPhone || null,
        });
      }
    }
    return { pendingHandoffStepIds, readyToStartStepIds, printedToCompleteSteps, readyToNotifyJobs };
  }, [visibleJobs, artByJobId]);

  // Los contadores abarcan todos los resultados de búsqueda y área.
  const { attention: attentionCount, quality: qualityCount, delivery: deliveryCount } = serverCounts;
  const filterCount = (key: CoordinationFilter) => hasLoaded ? serverCounts[key] : '—';

  if (!canView) {
    return (
      <AppFrame area="operations">
        <main className="pc-page">
          <EmptyState
            icon={ClipboardList}
            title="Acceso restringido"
            text="Tu perfil no tiene acceso a la coordinación de trabajos."
          />
        </main>
      </AppFrame>
    );
  }

  // Área de contexto del trabajo seleccionado en el Sheet
  const selectedJobObj = jobs.find((j) => j.id === selectedJobId) || null;
  const selectedJobSteps = steps.filter((s) => s.job_id === selectedJobId);
  const selectedCurrentStep = currentStage(selectedJobSteps);
  const selectedAreaCode =
    ((selectedCurrentStep?.area as { code?: string } | undefined)?.code ||
      selectedCurrentStep?.area_code ||
      null) as AreaCode | null;

  return (
    <AppFrame area="operations">
      <main className="pc-page production-workspace">
        <ProductionWorkspaceHeader
          className="pc-desk-heading"
          title="Coordinación de trabajos"
          description="Consulta la etapa, el responsable y la entrega de cada trabajo."
          actions={<button
            className="button pc-desk-refresh"
            type="button"
            onClick={() => void triggerRefresh()}
            disabled={loading || refreshing}
          >
            <RefreshCw size={16} className={loading || refreshing ? 'animate-spin' : ''} />
            {refreshing ? 'Actualizando…' : 'Actualizar'}
          </button>}
          tools={
          <nav className="pc-desk-tools" aria-label="Herramientas de producción">
              <Link className="button button-outline" to="/operaciones/kiosk">
                <Radio size={15} /> Kiosk
              </Link>
              <Link className="button button-outline" to="/operaciones/automatizaciones">
                <Workflow size={15} /> Autopilot
              </Link>
              <Link className="button button-outline" to="/operaciones/archivos">
                <FolderOpen size={15} /> Vault de artes
              </Link>
              <Link className="button button-outline" to="/seguimiento">
                <ShieldCheck size={15} /> Portal aprobación
              </Link>
          </nav>
          }
        />
        <ProductionIntelligenceStrip />

        {/* Resumen métrico superior */}
        <section className="pc-summary" aria-label="Resumen del trabajo cargado">
          <div>
            <span>
              <ClipboardList size={15} /> En curso
            </span>
            <b>{filterCount('all')}</b>
          </div>
          <div data-tone="amber">
            <span>
              <AlertTriangle size={15} /> Atención
            </span>
            <b>{hasLoaded ? attentionCount : '—'}</b>
          </div>
          <div data-tone="violet">
            <span>
              <ShieldCheck size={15} /> Calidad
            </span>
            <b>{hasLoaded ? qualityCount : '—'}</b>
          </div>
          <div data-tone="green">
            <span>
              <CheckCircle2 size={15} /> Listos para entrega
            </span>
            <b>{hasLoaded ? deliveryCount : '—'}</b>
          </div>
        </section>

        {/* Notificación de datos desactualizados */}
        <ProductionSyncNotice
          isStale={isStale}
          refreshing={refreshing}
          onRefresh={() => void triggerRefresh()}
        />

        {/* Barra de Controles: Búsqueda y Filtro de Área */}
        <section className="pc-controls" aria-label="Filtros de trabajos">
          <label className="pc-work-search">
            <Search size={15} />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Buscar trabajo"
              title="Busca por referencia, artículo, cliente o etapa"
              aria-label="Buscar trabajo"
            />
          </label>
          <label className="pc-area-filter">
            Área
            <select
              value={areaFilter}
              onChange={(e) => handleAreaFilterChange(e.target.value)}
            >
              <option value="all">Todas las áreas</option>
              {PRODUCTION_AREA_LIST.map((entry) => (
                <option key={entry.code} value={entry.code}>
                  {entry.title}
                </option>
              ))}
            </select>
          </label>
        </section>

        {/* Pestañas de estado operativo */}
        <div className="pc-filter-row" role="group" aria-label="Estado de trabajos">
          {FILTERS.map((item) => (
            <button
              type="button"
              key={item.key}
              className={activeFilter === item.key ? 'is-active' : ''}
              aria-pressed={activeFilter === item.key}
              onClick={() => handleFilterChange(item.key)}
            >
              {item.label}
              <span>{filterCount(item.key)}</span>
            </button>
          ))}
        </div>

        {/* Sección de aviso para órdenes heredadas si existen en la vista */}
        {hasLoaded && visibleLegacy.length > 0 && (
          <aside
            className="pc-legacy-notice"
            role="note"
          >
            <div className="pc-legacy-message">
              <Layers size={16} aria-hidden="true" />
              <span>
                Convivencia operativa: {visibleLegacy.length}{' '}
                {visibleLegacy.length === 1 ? 'orden heredada' : 'órdenes heredadas'} en
                transición desde el sistema de flujos anterior.
              </span>
            </div>
            <Link
              className="button button-outline"
              to="/operaciones/flujos?tab=production"
            >
              Ver en flujos <ExternalLink size={13} />
            </Link>
          </aside>
        )}

        {/* Advertencias y errores */}
        {error && (
          <div className="pc-error" role="alert">
            {error}
            <button
              type="button"
              className="button button-outline"
              onClick={() => void triggerRefresh()}
            >
              Reintentar
            </button>
          </div>
        )}

        {balanceUnavailable && (
          <div className="pc-balance-warning" role="status">
            <AlertTriangle size={15} /> Los trabajos están cargados, pero no se pudo
            verificar el saldo de algunos pedidos. Actualiza la vista para reintentar.
          </div>
        )}

        {/* Acceso rápido por área y automatizaciones en lote */}
        {!loading && hasLoaded && (
          <AreaAutomationBar
            pendingHandoffStepIds={coordAutomationData.pendingHandoffStepIds}
            readyToStartStepIds={coordAutomationData.readyToStartStepIds}
            printedToCompleteSteps={coordAutomationData.printedToCompleteSteps}
            readyToNotifyJobs={coordAutomationData.readyToNotifyJobs}
            canAct={permissions.canCoordinate || permissions.canViewWorkshop}
            onChanged={() => triggerRefresh()}
          />
        )}

        {/* Radar de lotes multi-artículo y cuellos de botella por área */}
        {!loading && hasLoaded && queueViewItems.length > 0 && (() => {
          const orderBatches = groupJobsIntoOrderBatches(queueViewItems).filter((b) => b.totalJobs > 1 && b.pendingJobs > 0);
          const bottlenecks = analyzeProductionBottlenecks(queueViewItems);
          const topBottleneck = bottlenecks.find((b) => b.severity !== 'healthy') || null;
          if (!orderBatches.length && !topBottleneck) return null;
          return (
            <details className="coord-batch-bottleneck-panel">
              <summary className="coord-batch-bottleneck-summary">
                <span className="coord-batch-bottleneck-title">
                  <AlertTriangle size={14} aria-hidden="true" />
                  Lotes pendientes ({orderBatches.length})
                  {topBottleneck ? ` · Cuello de botella: ${topBottleneck.areaName}` : ' · Flujo estable'}
                </span>
                <span className="coord-batch-bottleneck-hint">Ver detalle</span>
              </summary>
              <div className="coord-batch-bottleneck-body">
                {orderBatches.length > 0 && (
                  <div className="coord-batch-list">
                    {orderBatches.slice(0, 6).map((batch) => (
                      <div className="coord-batch-card" key={batch.batchCode}>
                        <div>
                          <b>{batch.batchCode}</b> · {batch.customer}
                        </div>
                        <small>
                          {batch.completedJobs}/{batch.totalJobs} listos
                          {batch.blockingAreas.length > 0 ? ` · Faltan en ${batch.blockingAreas.join(', ')}` : ''}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
                {bottlenecks.length > 0 && (
                  <div className="coord-bottleneck-grid">
                    {bottlenecks.slice(0, 6).map((area) => (
                      <div className={`coord-bottleneck-card is-${area.severity}`} key={area.areaName}>
                        <b>{area.areaName}</b>
                        <small>
                          {area.activeCount} activos
                          {area.overdueCount > 0 ? ` · ${area.overdueCount} venc.` : ''}
                          {area.blockedCount > 0 ? ` · ${area.blockedCount} bloq.` : ''}
                        </small>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </details>
          );
        })()}

        {/* Vistas unificadas de cola de producción */}
        {loading && (!hasLoaded || !queueViewItems.length) ? (
          <ProductionQueueSkeleton />
        ) : hasLoaded ? (
          <ProductionQueueViews
            areaSlug="coordinacion"
            areaName="Coordinación de trabajos"
            items={queueViewItems}
            today={todayKey()}
            loading={loading}
            mode={activeViewMode}
            onModeChange={handleViewModeChange}
            storageScope="coordinacion"
            overviewVariant="compact"
            emptyState={<div className="pc-empty">No hay coincidencias entre los trabajos cargados para los filtros seleccionados.</div>}
            anchorDate={searchParams.get('anchor') || undefined}
            onAnchorChange={(date) => {
              const next = new URLSearchParams(searchParams);
              next.set('anchor', date);
              setSearchParams(next, { replace: true });
            }}
            selectedDate={selectedDate}
            onSelectDate={handleSelectDate}
            onOpenItem={handleOpenItem}
            onOpen={handleOpenItem}
            onUploadMedia={handleUploadCardMedia}
            onDeleteMedia={handleDeleteCardMedia}
          />
        ) : null}

        {/* Botón Cargar Más */}
        {hasLoaded && jobs.length + legacyOrders.length < totalCount && (
          <div className="pc-more">
            <button
              className="button button-outline"
              type="button"
              disabled={loadingMore}
              onClick={() => void loadPage(page + 1, false)}
            >
              {loadingMore ? 'Cargando…' : 'Cargar más trabajos'}{' '}
              <ArrowRight size={14} />
            </button>
            <span>
              {jobs.length + legacyOrders.length} de {totalCount}
            </span>
          </div>
        )}

        {/* Ficha Unificada de Trabajo de Producción in-situ (Fase 2.1) */}
        <ProductionJobDetailSheet
          open={Boolean(selectedJobId)}
          jobId={selectedJobId}
          stepId={selectedStepId}
          contextAreaCode={selectedAreaCode}
          onClose={closeJobDetail}
          onChanged={async () => {
            await triggerRefresh();
          }}
          onSelectStep={chooseStep}
        />

        {/* Drawer Chatter 360 */}
        {chatterTarget && (
          <ChatterDrawer360
            open={Boolean(chatterTarget)}
            onClose={() => setChatterTarget(null)}
            recordType="job"
            metadata={chatterTarget.metadata}
            recordId={chatterTarget.recordId}
            recordTitle={chatterTarget.recordTitle}
            recordSubtitle={chatterTarget.recordSubtitle}
            recordStage={chatterTarget.recordStage}
          />
        )}
      </main>
    </AppFrame>
  );
}

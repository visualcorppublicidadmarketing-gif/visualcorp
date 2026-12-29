import { GoogleMapsPreview } from '../../components/commercial/GoogleMapsPreview';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpDown,
  CalendarCheck2,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleDashed,
  Clock,
  Columns3,
  Copy,
  Droplet,
  Grid2x2,
  ImagePlus,
  LayoutGrid,
  List as ListIcon,
  MessageSquare,
  Search,
  Table as TableIcon,
  X,
  Clock3,
  UserRound,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Building2,
  Layers,
} from 'lucide-react';
import {
  DEFAULT_QUEUE_FILTER_STATE,
  parseQueueFilters,
  type QueueDateFilter,
  type QueueFilterState,
  type QueueGroupBy,
  type QueueLotFilter,
  type QueueMediaFilter,
  type QueueSortBy,
  countActiveQueueFilters,
  extractUniqueCustomers,
  filterSortAndGroupQueueItems,
} from '../../lib/productionQueueQuery';
import { toast } from 'sonner';
import { useAuth } from '../../auth/AuthProvider';
import { ToggleGroup, usePrompt } from '../../components/ui/OperationalKit';
import { getKanbanTransitions, type KanbanTransition } from '../../lib/productionKanban';
import { supabase } from '../../lib/supabaseClient';
import { changeDesignWorkflow, emitProductionChanged } from '../../lib/productionHub';
import {
  type ProductionJobMediaItem,
  extractClipboardImages,
  mergeJobMediaItems,
  parseWorkOrderTitle,
} from '../../lib/productionJobMediaModel';
import { buildSmartPrintFilename } from '../../lib/productionBatchIntelligence';
import { ProductionMediaLightbox } from './ProductionMediaLightbox';
import './production-media.css';
import {
  KANBAN_STATUS_COLUMNS,
  getProductionViewMode,
  setProductionViewMode,
  setSharedProductionViewMode,
  priorityDetails,
  safeDate,
  todayKey,
  stamp,
  type ProductionQueueViewMode,
  type StepStatus,
} from '../../lib/productionHub';
import { ProductionStageProgress, ProductionQueueSkeleton } from './ProductionQueueComponents';
import './production-queue-views.css';

export type ProductionQueueViewItem<T = unknown> = {
  id: string;
  title: string;
  code: string;
  customer: string;
  dueAt: string | null;
  dueKey: string;
  status: string;
  statusLabel: string;
  designStatusLabel?: string;
  ownerLabel: string;
  overdue: boolean;
  original: T;

  // Campos opcionales de enriquecimiento para vistas consolidadas (tabla, lista, kanban, tarjetas):
  stageName?: string;
  areaName?: string;
  balanceDue?: boolean;
  balanceWarning?: boolean;
  priorityScore?: number;
  priorityReason?: string;
  progressCompleted?: number;
  progressTotal?: number;
  canAct?: boolean;
  actionLabel?: string;
  secondaryActionLabel?: string;
  materialBlocked?: boolean;
  artworkLabel?: string;
  instructions?: string;
  thumbUrl?: string | null;
  artStatus?: string | null;
  artSqm?: number | null;
  artInkMl?: number | null;
  artMaterialCode?: string | null;
  artPrintedAt?: string | null;
  customerPhone?: string | null;
  // Campos unificados para imágenes compartidas y acciones de Coordinación:
  jobId?: string | null;
  saleId?: string | null;
  shortTitle?: string | null;
  advisorName?: string | null;
  createdAt?: string | null;
  lotStatus?: string | null;
  hasLots?: boolean;
  mediaItems?: ProductionJobMediaItem[];
  onOpenChatter?: () => void;
  clientPortalHref?: string | null;
  goToAreaHref?: string | null;
  isLegacy?: boolean;
  kanbanStep?: { id: string; updatedAt: string; handoffPending: boolean; design?: { jobId: string; revision: number } };

};

export type ProductionQueueViewsProps<T = unknown> = {
  overviewVariant?: 'default' | 'compact';
  areaSlug?: string;
  areaName: string;
  items: ProductionQueueViewItem<T>[];
  today?: string;
  renderCard?: (item: ProductionQueueViewItem<T>, compact?: boolean) => ReactNode;
  emptyState?: ReactNode;
  onOpen?: (item: ProductionQueueViewItem<T>) => void;
  onOpenItem?: (item: ProductionQueueViewItem<T>) => void;
  onStepAction?: (item: ProductionQueueViewItem<T>, actionKey?: string) => void;
  onUploadMedia?: (item: ProductionQueueViewItem<T>, files: File[]) => Promise<void> | void;
  onDeleteMedia?: (item: ProductionQueueViewItem<T>, media: ProductionJobMediaItem) => Promise<void> | void;
  busyId?: string | null;
  canAct?: boolean | ((item: ProductionQueueViewItem<T>) => boolean);
  loading?: boolean;

  // Persistencia de modo de vista (controlada o local)
  mode?: ProductionQueueViewMode;
  onModeChange?: (mode: ProductionQueueViewMode) => void;
  storageScope?: string;

  // Sincronización de fecha de agenda (mes y semana)
  anchorDate?: string;
  onAnchorChange?: (dateKey: string) => void;
  selectedDate?: string;
  onSelectDate?: (dateKey: string) => void;
};

export type Props<T = unknown> = ProductionQueueViewsProps<T>;

function DesignStatusBadge({ label }: { label?: string }) {
  return label ? (
    <span className="pj-design-status" aria-label={`Estado de Diseño: ${label}`}>
      Diseño: {label}
    </span>
  ) : null;
}

const TIME_ZONE = 'America/Guayaquil';

const MODES: { id: ProductionQueueViewMode; label: string; icon: typeof CalendarDays }[] = [
  { id: 'summary', label: 'Resumen', icon: CalendarCheck2 },
  { id: 'cards', label: 'Tarjetas', icon: LayoutGrid },
  { id: 'list', label: 'Lista', icon: ListIcon },
  { id: 'table', label: 'Tabla', icon: TableIcon },
  { id: 'icons', label: 'Iconos', icon: Grid2x2 },
  { id: 'kanban', label: 'Kanban', icon: Columns3 },
  { id: 'day', label: 'Día', icon: Clock },
  { id: 'week', label: 'Semana', icon: CalendarRange },
  { id: 'month', label: 'Mes', icon: CalendarDays },
];

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const keyForDate = (value: Date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
    .formatToParts(value)
    .reduce<Record<string, string>>((result, part) => {
      result[part.type] = part.value;
      return result;
    }, {});
  return `${parts.year}-${parts.month}-${parts.day}`;
};

const dateFromKey = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 12));
};

const addDays = (key: string, amount: number) => {
  const date = dateFromKey(key);
  date.setUTCDate(date.getUTCDate() + amount);
  return keyForDate(date);
};

const addMonths = (key: string, amount: number) => {
  const date = dateFromKey(key);
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return keyForDate(date);
};

const mondayOf = (key: string) => {
  const weekday = dateFromKey(key).getUTCDay();
  return addDays(key, -((weekday + 6) % 7));
};

const formatMonth = (key: string) =>
  new Intl.DateTimeFormat('es-EC', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(dateFromKey(key));

const formatDay = (
  key: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
) =>
  new Intl.DateTimeFormat('es-EC', { ...options, timeZone: 'UTC' }).format(
    dateFromKey(key)
  );

const formatLongDay = (key: string) =>
  new Intl.DateTimeFormat('es-EC', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(dateFromKey(key));

const formatTime = (value: string) => {
  const date = safeDate(value);
  if (!date) return '';
  return new Intl.DateTimeFormat('es-EC', {
    timeZone: TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
};

const validMode = (value: string | null): value is ProductionQueueViewMode =>
  MODES.some((mode) => mode.id === value);

function extractStageName<T>(item: ProductionQueueViewItem<T>): string {
  if (item.stageName) return item.stageName;
  const original = item.original as Record<string, unknown> | null;
  if (!original) return item.statusLabel || 'Por iniciar';
  const step = original.step as { title?: string } | undefined;
  if (step?.title) return step.title;
  const currentStep = original.currentStep as { title?: string } | undefined;
  if (currentStep?.title) return currentStep.title;
  const current = original.current as { title?: string } | undefined;
  if (current?.title) return current.title;
  const order = original.order as { next_step?: string } | undefined;
  if (order?.next_step) return order.next_step;
  const job = original.job as { workflow_code?: string } | undefined;
  if (job?.workflow_code === 'none') return 'Entrega directa';
  return item.statusLabel || 'Por iniciar';
}

function extractAreaName<T>(item: ProductionQueueViewItem<T>, fallbackAreaName: string): string {
  if (item.areaName) return item.areaName;
  const original = item.original as Record<string, unknown> | null;
  if (!original) return fallbackAreaName;
  const step = original.step as { area?: { name?: string }; area_name?: string } | undefined;
  if (step?.area?.name) return step.area.name;
  if (step?.area_name) return step.area_name;
  const current = original.current as { area_name?: string } | undefined;
  if (current?.area_name) return current.area_name;
  const order = original.order as { area_name?: string } | undefined;
  if (order?.area_name) return order.area_name;
  return fallbackAreaName;
}

function extractBalanceStatus<T>(item: ProductionQueueViewItem<T>): {
  balanceDue: boolean;
  label: string;
  warning: boolean;
} {
  if (typeof item.balanceDue === 'boolean') {
    return {
      balanceDue: item.balanceDue,
      label: item.balanceDue ? 'Saldo pendiente' : 'Al día',
      warning: item.balanceDue,
    };
  }
  const original = item.original as Record<string, unknown> | null;
  const job = original?.job as { balance_due?: boolean } | undefined;
  if (job?.balance_due !== undefined) {
    const isDue = Boolean(job.balance_due);
    return {
      balanceDue: isDue,
      label: isDue ? 'Saldo pendiente' : 'Al día',
      warning: isDue,
    };
  }
  const order = original?.order as { balance_due?: boolean } | undefined;
  if (order?.balance_due !== undefined) {
    const isDue = Boolean(order.balance_due);
    return {
      balanceDue: isDue,
      label: isDue ? 'Saldo pendiente' : 'Al día',
      warning: isDue,
    };
  }
  if (item.balanceWarning) {
    return {
      balanceDue: false,
      label: 'Por verificar',
      warning: true,
    };
  }
  return {
    balanceDue: false,
    label: 'Al día',
    warning: false,
  };
}

function extractPriority<T>(item: ProductionQueueViewItem<T>): { score: number; reason: string } {
  if (typeof item.priorityScore === 'number') {
    return {
      score: item.priorityScore,
      reason: item.priorityReason || 'Prioridad heurística operativa',
    };
  }
  if (item.original && typeof item.original === 'object') {
    return priorityDetails(item.original as Record<string, unknown>);
  }
  return { score: 0, reason: 'Sin acción pendiente' };
}

function extractProgress<T>(item: ProductionQueueViewItem<T>): { completed: number; total: number } | null {
  if (typeof item.progressTotal === 'number' && item.progressTotal > 0) {
    return {
      completed: item.progressCompleted || 0,
      total: item.progressTotal,
    };
  }
  const original = item.original as Record<string, unknown> | null;
  const steps = original?.steps as Array<{ status: string }> | undefined;
  if (Array.isArray(steps) && steps.length > 0) {
    const completed = steps.filter((s) => s.status === 'completed').length;
    return { completed, total: steps.length };
  }
  return null;
}

function isItemActionable<T>(
  item: ProductionQueueViewItem<T>,
  canActProp?: boolean | ((item: ProductionQueueViewItem<T>) => boolean)
): boolean {
  if (typeof item.canAct === 'boolean') return item.canAct;
  if (typeof canActProp === 'function') return canActProp(item);
  if (typeof canActProp === 'boolean') return canActProp;
  return true;
}

function QueueSignals<T>({ item }: { item: ProductionQueueViewItem<T> }) {
  if (!item.materialBlocked && !item.artworkLabel && !item.instructions) return null;
  return <div className="production-job-signals">
    {item.materialBlocked && (
      <span
        className="production-material-badge"
        title="Faltante de stock o solicitud de compra abierta en bodega. No impide diseñar ni revisar arte; confirmar material antes de producir."
      >
        <AlertTriangle size={12} /> Falta material
      </span>
    )}
    {item.artworkLabel && <span className="production-file-badge">{item.artworkLabel}</span>}
    {item.instructions && <p>{item.instructions}</p>}
  </div>;
}

export function DefaultQueueCard<T>({
  item,
  compact = false,
  kanbanPreview = false,
  kanbanControls,
  areaName,
  onOpen,
  onStepAction,
  onUploadMedia,
  onOpenMedia,
  busyId,
  canAct,
}: {
  item: ProductionQueueViewItem<T>;
  compact?: boolean;
  kanbanPreview?: boolean;
  kanbanControls?: { moves: KanbanTransition[]; moving: boolean; disabled: boolean; onMove: (target: string) => void; onDragStart: (event: React.DragEvent<HTMLElement>) => void; onDragEnd: () => void };
  areaName: string;
  onOpen: (item: ProductionQueueViewItem<T>) => void;
  onStepAction?: (item: ProductionQueueViewItem<T>, actionKey?: string) => void;
  onUploadMedia?: (item: ProductionQueueViewItem<T>, files: File[]) => Promise<void> | void;
  onOpenMedia?: (item: ProductionQueueViewItem<T>, mediaItems: ProductionJobMediaItem[], initialIndex: number) => void;
  busyId?: string | null;
  canAct?: boolean | ((item: ProductionQueueViewItem<T>) => boolean);
}) {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingHere, setUploadingHere] = useState(false);
  const [copiedTiff, setCopiedTiff] = useState(false);

  const sessionFirstName = useMemo(() => {
    const meta = (user?.user_metadata || {}) as Record<string, unknown>;
    const raw = String(meta.full_name || meta.name || '').trim();
    return raw ? raw.split(/\s+/)[0] : '';
  }, [user]);

  const smartTiffName = useMemo(() => {
    const advisorCandidate =
      item.advisorName ||
      (item.ownerLabel === 'A mi cargo' ? sessionFirstName : item.ownerLabel);
    return buildSmartPrintFilename({
      materialCode: item.artMaterialCode || undefined,
      batchName: item.shortTitle || undefined,
      title: item.title,
      customer: item.customer,
      advisorName: advisorCandidate,
      orderCode: item.code,
    });
  }, [item.advisorName, item.ownerLabel, item.artMaterialCode, item.shortTitle, item.title, item.customer, item.code, sessionFirstName]);

  const priority = extractPriority(item);
  const progress = extractProgress(item);
  const stage = extractStageName(item);
  const area = extractAreaName(item, areaName);
  const balance = extractBalanceStatus(item);
  const isBusy = busyId === item.id;
  const canActItem = isItemActionable(item, canAct);
  const parsed = useMemo(() => parseWorkOrderTitle(item.title, stage), [item.title, stage]);
  const original = item.original as any;
  const job = original?.job || original?.order || original;
  const installation = job?.specifications?.installation_specs || {};
  const locationUrl = String(installation.maps_url || job?.specifications?.installation_maps_url || '');
  const locationAddress = String(installation.address || job?.specifications?.installation_address || '');

  const cardMedia = useMemo(
    () =>
      mergeJobMediaItems({
        uploaded: item.mediaItems,
        ripThumbUrl: item.thumbUrl,
        ripMaterialCode: item.artMaterialCode,
        ripStatus: item.artStatus,
        jobTitle: parsed.headline,
      }),
    [item.mediaItems, item.thumbUrl, item.artMaterialCode, item.artStatus, parsed.headline],
  );

  const canAddMedia = Boolean(onUploadMedia && item.jobId && !item.isLegacy);

  const handleFiles = async (files: File[]) => {
    if (!onUploadMedia || !files.length || uploadingHere) return;
    setUploadingHere(true);
    try {
      await onUploadMedia(item, files);
    } finally {
      setUploadingHere(false);
    }
  };

  const nextActionKey =
    item.status === 'ready'
      ? 'start'
      : item.status === 'in_progress'
      ? 'complete'
      : item.status === 'blocked'
      ? 'unblock'
      : undefined;

  const nextActionLabel =
    item.actionLabel ||
    (item.status === 'ready'
      ? 'Iniciar etapa'
      : item.status === 'in_progress'
      ? 'Completar etapa'
      : item.status === 'blocked'
      ? 'Reanudar'
      : null);

  if (kanbanPreview) {
    const title = item.shortTitle || parsed.headline;
    const image = cardMedia[0]?.url;
    const moves = kanbanControls?.moves || [];
    return (
      <article className="pj-kanban-card" data-moving={kanbanControls?.moving || undefined}
        draggable={kanbanControls ? moves.length > 0 && !kanbanControls.disabled : undefined}
        onDragStart={kanbanControls?.onDragStart} onDragEnd={kanbanControls?.onDragEnd}>
        <button type="button" className="pj-kanban-card-open" onClick={() => onOpen(item)} aria-label={`Abrir ficha ${item.code}: ${title}`}>
          <span className="pj-kanban-card-code">{item.code}</span>
          {image && <img src={image} alt="" loading="lazy" />}
          <strong>{title}</strong>
          <span className="pj-kanban-card-customer">{item.customer}</span>
          {item.dueKey && <span className="pj-kanban-card-date" data-overdue={item.overdue}>{item.dueKey}</span>}
          {item.materialBlocked && <span className="pj-kanban-card-warning">Falta material</span>}
        </button>
        {kanbanControls && moves.length > 0 && <label className="pj-kanban-card-move">
          <span>Mover etapa</span>
          <select aria-label={`Mover ${item.code}`} value="" disabled={kanbanControls.disabled} onChange={(event) => kanbanControls.onMove(event.target.value)}>
            <option value="">Mover…</option>
            {moves.map(move => <option key={move.target} value={move.target}>{KANBAN_STATUS_COLUMNS.find(column => column.key === move.target)?.label}</option>)}
          </select>
        </label>}
      </article>
    );
  }

  const visibleThumbs = cardMedia.slice(0, compact ? 2 : 4);
  const extraCount = Math.max(0, cardMedia.length - visibleThumbs.length);

  return (
    <article
      className={`pj-card${item.overdue ? ' is-overdue' : ''}${compact ? ' pj-card--compact' : ''}`}
      data-state={item.status}
      tabIndex={canAddMedia ? 0 : undefined}
      onPaste={(event) => {
        if (!canAddMedia) return;
        const images = extractClipboardImages(event.clipboardData);
        if (!images.length) return;
        event.preventDefault();
        toast.info(`Agregando ${images.length === 1 ? 'imagen pegada' : `${images.length} imágenes pegadas`}…`);
        void handleFiles(images);
      }}
    >
      <div className={`pj-card-layout${compact ? ' is-compact' : ''}`}>
        <div className="pj-card-main">
          <div className="pj-card-top">
            <span className="pj-card-code">{item.code}</span>
            <span className="pj-status" data-state={item.status} aria-label={`Estado de la etapa: ${item.statusLabel}`}>
              {item.status === 'blocked' ? (
                <CircleAlert size={12} />
              ) : item.status === 'completed' ? (
                <CheckCircle2 size={12} />
              ) : (
                <Clock3 size={12} />
              )}{' '}
              {item.statusLabel}
            </span>
            <DesignStatusBadge label={item.designStatusLabel} />
            {priority.score > 0 && (
              <span
                className="pj-priority"
                title="Referencia técnica de cola operativa (no representa cotización comercial ni margen)"
                aria-label={`Prioridad operativa heurística ${priority.score}: ${priority.reason}`}
              >
                P{priority.score} · {priority.reason}
              </span>
            )}
          </div>

          <h2 title={item.title}>{parsed.headline}</h2>

          {parsed.specs.length > 0 && (
            <div className="pj-card-specs" aria-label="Especificaciones del trabajo">
              {parsed.specs.slice(0, compact ? 3 : 6).map((spec) => (
                <span key={spec} className="pj-card-spec-chip">
                  {spec}
                </span>
              ))}
            </div>
          )}

          {(locationUrl || locationAddress) && (
            <details className="pj-card-location">
              <summary>Ver mapa</summary>
              <GoogleMapsPreview url={locationUrl} address={/^https?:\/\//i.test(locationAddress) ? '' : locationAddress} />
            </details>
          )}

          {(item.artStatus || Number(item.artSqm) > 0 || Number(item.artInkMl) > 0 || item.artMaterialCode) && (
            <div className="pj-card-art-pills">
              {item.artStatus === 'printed' ? (
                <span className="pj-art-pill is-printed">RIP impreso</span>
              ) : item.artStatus ? (
                <span className="pj-art-pill is-queue">En cola RIP</span>
              ) : null}
              {item.artMaterialCode && (
                <span className="pj-art-pill">{item.artMaterialCode.toUpperCase().replace(/_/g, ' ')}</span>
              )}
              {Number(item.artSqm) > 0 && (
                <span className="pj-art-pill">{Number(item.artSqm).toFixed(2)} m²</span>
              )}
              {Number(item.artInkMl) > 0 && (
                <span className="pj-art-pill">
                  <Droplet size={12} /> ~{Math.round(Number(item.artInkMl))} ml
                </span>
              )}
            </div>
          )}

          <QueueSignals item={item} />

          <div className="pj-card-meta">
            <span>
              <UserRound size={13} />
              {item.customer}
            </span>
            <span>
              <CalendarClock size={13} />
              {item.overdue ? (
                <b className="is-late">
                  Vencido · {item.dueAt ? stamp(item.dueAt) : 'Sin fecha'}
                </b>
              ) : item.dueAt ? (
                stamp(item.dueAt)
              ) : (
                'Sin fecha programada'
              )}
            </span>
            <span>
              <Building2 size={13} />
              {area}
            </span>
            <span>
              <Layers size={13} />
              {stage}
            </span>
            <span>{item.ownerLabel}</span>
            {balance.balanceDue && (
              <span className="pj-balance-badge is-due">
                <AlertTriangle size={11} /> Saldo pendiente
              </span>
            )}
          </div>

          {!compact && progress && (
            <ProductionStageProgress
              completed={progress.completed}
              total={progress.total}
              title={parsed.headline}
            />
          )}
        </div>

        {(cardMedia.length > 0 || canAddMedia) && (
          <div className="pj-card-media-zone" aria-label="Imágenes compartidas de la orden">
            <div className="pj-card-media-strip">
              {visibleThumbs.map((media, idx) => (
                <button
                  key={media.id}
                  type="button"
                  className="pj-card-thumb-btn"
                  title={`${media.areaLabel} · Clic para ampliar`}
                  aria-label={`Abrir imagen ${idx + 1} (${media.areaLabel})`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onOpenMedia?.(item, cardMedia, idx);
                  }}
                >
                  <img src={media.url} alt={media.caption || media.fileName} loading="lazy" />
                  {extraCount > 0 && idx === visibleThumbs.length - 1 && (
                    <span className="pj-card-thumb-more">+{extraCount}</span>
                  )}
                </button>
              ))}
              {canAddMedia && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    hidden
                    onChange={(event) => {
                      const files = Array.from(event.target.files || []);
                      event.target.value = '';
                      if (files.length) void handleFiles(files);
                    }}
                  />
                  <button
                    type="button"
                    className={`pj-card-add-media-btn${compact ? ' is-compact' : ''}`}
                    disabled={uploadingHere}
                    title="Subir imagen o pegar con Ctrl + V (visible para todas las áreas)"
                    onClick={(event) => {
                      event.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                  >
                    {uploadingHere ? <Loader2 size={14} className="pj-spin" /> : <ImagePlus size={14} />}
                    <span>{cardMedia.length === 0 ? '+ Imagen' : '+'}</span>
                  </button>
                </>
              )}
            </div>
            {!compact && canAddMedia && cardMedia.length === 0 && (
              <span className="pj-card-media-hint">Clic o Ctrl + V aquí</span>
            )}
          </div>
        )}
      </div>

      <div className="pj-card-footer">
        <div className="pj-card-footer-left">
          {!compact && (
            <button
              type="button"
              className="button button-outline pj-card-quick-action"
              title={smartTiffName ? `Copiar TIFF: ${smartTiffName}` : 'Copiar nombre corto para TIFF / RIP'}
              onClick={(event) => {
                event.stopPropagation();
                if (!smartTiffName) {
                  toast.error('No se pudo generar el nombre del archivo.');
                  return;
                }
                const markCopied = () => {
                  setCopiedTiff(true);
                  window.setTimeout(() => setCopiedTiff(false), 1800);
                };
                if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                  void navigator.clipboard.writeText(smartTiffName).then(
                    () => {
                      markCopied();
                      toast.success(`Copiado: ${smartTiffName}`);
                    },
                    () => toast.info(`Nombre TIFF: ${smartTiffName}`),
                  );
                } else {
                  toast.info(`Nombre TIFF: ${smartTiffName}`);
                }
              }}
            >
              {copiedTiff ? <Check size={13} /> : <Copy size={13} />} {copiedTiff ? 'Copiado' : 'Copiar TIFF'}
            </button>
          )}
          {item.onOpenChatter && !compact && (
            <button
              type="button"
              className="button button-outline pj-card-quick-action"
              onClick={(event) => {
                event.stopPropagation();
                item.onOpenChatter?.();
              }}
            >
              <MessageSquare size={13} /> Chatter
            </button>
          )}
          {item.clientPortalHref && !compact && (
            <Link
              className="button button-outline pj-card-quick-action"
              to={item.clientPortalHref}
              onClick={(event) => event.stopPropagation()}
            >
              Portal cliente
            </Link>
          )}
          {item.goToAreaHref && !compact && (
            <Link
              className="button button-outline pj-card-quick-action"
              to={item.goToAreaHref}
              onClick={(event) => event.stopPropagation()}
            >
              Ir al área
            </Link>
          )}
        </div>
        <div className="pj-card-footer-right">
          {onStepAction && canActItem && nextActionLabel && nextActionKey && (
            <button
              type="button"
              className="button button-outline pj-card-quick-action"
              disabled={isBusy}
              onClick={(e) => {
                e.stopPropagation();
                onStepAction(item, nextActionKey);
              }}
            >
              {isBusy ? <Loader2 size={13} className="pj-spin" /> : nextActionLabel}
            </button>
          )}
          <button
            type="button"
            className="pj-card-action"
            onClick={() => onOpen(item)}
            aria-label={`Ver ficha de ${parsed.headline}`}
          >
            Ver ficha <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </article>
  );
}

export function ProductionQueueViews<T>({
  emptyState,
  overviewVariant = 'default',
  areaSlug,
  areaName,
  items,
  today = todayKey(),
  renderCard,
  onOpen,
  onOpenItem,
  onStepAction,
  onUploadMedia,
  onDeleteMedia,
  busyId,
  canAct,
  loading = false,
  mode: controlledMode,
  onModeChange,
  storageScope,
  anchorDate,
  onAnchorChange,
  selectedDate: controlledSelectedDate,
  onSelectDate,
}: ProductionQueueViewsProps<T>) {
  const effectiveScope = storageScope || (areaSlug ? `area:${areaSlug}` : 'coordinacion');
  const fallbackSlug = areaSlug || '';

  const resolveInitialMode = (): ProductionQueueViewMode => {
    const fromScope = getProductionViewMode(effectiveScope, 'cards');
    if (fromScope !== 'cards') return fromScope;
    if (fallbackSlug && fallbackSlug !== effectiveScope) {
      const fromSlug = getProductionViewMode(fallbackSlug, 'cards');
      if (fromSlug !== 'cards') {
        setProductionViewMode(effectiveScope, fromSlug);
        return fromSlug;
      }
    }
    return fromScope;
  };

  const [internalMode, setInternalMode] = useState<ProductionQueueViewMode>(() =>
    controlledMode || resolveInitialMode()
  );
  const validAnchor = anchorDate && /^\d{4}-\d{2}-\d{2}$/.test(anchorDate)
    && !Number.isNaN(Date.parse(anchorDate)) ? anchorDate : undefined;
  const [anchorDay, setAnchorDay] = useState(() => validAnchor || keyForDate(new Date()));
  useEffect(() => {
    setAnchorDay(validAnchor || keyForDate(new Date()));
  }, [validAnchor]);
  const [internalSelectedDay, setInternalSelectedDay] = useState('');
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  const [queueSearchParams, setQueueSearchParams] = useSearchParams();
  const filterState = useMemo(() => parseQueueFilters(queueSearchParams.get('qf')), [queueSearchParams]);
  const setFilterState = (update: QueueFilterState | ((previous: QueueFilterState) => QueueFilterState)) => {
    const nextState = typeof update === 'function' ? update(filterState) : update;
    const next = new URLSearchParams(queueSearchParams);
    if (JSON.stringify(nextState) === JSON.stringify(DEFAULT_QUEUE_FILTER_STATE)) next.delete('qf');
    else next.set('qf', JSON.stringify(nextState));
    setQueueSearchParams(next, { replace: true });
  };
  const [lightboxState, setLightboxState] = useState<{
    item: ProductionQueueViewItem<T>;
    mediaItems: ProductionJobMediaItem[];
    initialIndex: number;
  } | null>(null);
  const [lightboxUploading, setLightboxUploading] = useState(false);

  // Mantener sincronizada la lista de imágenes del visor abierto cuando se sube o elimina
  useEffect(() => {
    setLightboxState((prev) => {
      if (!prev) return null;
      const latestItem = items.find((entry) => entry.id === prev.item.id);
      if (!latestItem) return prev;
      const merged = mergeJobMediaItems({
        uploaded: latestItem.mediaItems,
        ripThumbUrl: latestItem.thumbUrl,
        ripMaterialCode: latestItem.artMaterialCode,
        ripStatus: latestItem.artStatus,
        jobTitle: parseWorkOrderTitle(latestItem.title, latestItem.stageName).headline,
      });
      if (merged.length === prev.mediaItems.length && merged.every((m, i) => m.id === prev.mediaItems[i]?.id)) {
        return prev;
      }
      return {
        ...prev,
        item: latestItem,
        mediaItems: merged,
        initialIndex: Math.max(0, Math.min(prev.initialIndex, Math.max(0, merged.length - 1))),
      };
    });
  }, [items]);

  useEffect(() => {
    if (controlledMode) return;
    setInternalMode(resolveInitialMode());
  }, [effectiveScope, fallbackSlug, controlledMode]);

  const activeMode: ProductionQueueViewMode = controlledMode || internalMode;
  const askBlockReason = usePrompt();
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);
  const draggedItemRef = useRef<string | null>(null);
  const [dropColumn, setDropColumn] = useState<string | null>(null);
  const [movingItemId, setMovingItemId] = useState<string | null>(null);
  const movingRef = useRef(false);
  const transitionsFor = (item: ProductionQueueViewItem<T>) =>
    item.kanbanStep && !item.isLegacy
      ? getKanbanTransitions(item.status, Boolean(item.kanbanStep.design)) : [];
  const moveKanbanItem = async (item: ProductionQueueViewItem<T>, target: string) => {
    const transition = transitionsFor(item).find((entry) => entry.target === target);
    const step = item.kanbanStep;
    if (!transition || !step || !supabase || movingRef.current) return;
    movingRef.current = true;
    setMovingItemId(item.id);
    try {
      let note = '';
      if (transition.action === 'block') {
        const reason = await askBlockReason({
          title: 'Bloquear etapa', label: 'Motivo del bloqueo', required: true,
          minLength: 3, confirmLabel: 'Bloquear',
        });
        if (!reason?.trim()) return;
        note = reason.trim();
      }
      if (step.design) {
        const status = transition.action === 'start' ? 1 : transition.action === 'complete' ? 2 : 0;
        await changeDesignWorkflow(step.design.jobId, step.design.revision, status);
      } else {
        if (transition.action === 'start' && step.handoffPending) {
          const { error } = await supabase.rpc('receive_production_job_step', { p_step_id: step.id, p_note: '' });
          if (error) throw error;
        }
        const { error } = transition.action === 'return'
          ? await supabase.rpc('return_production_job_step', {
              p_step_id: step.id, p_expected_updated_at: step.updatedAt,
            })
          : await supabase.rpc('transition_production_job_step', {
              p_step_id: step.id, p_action: transition.action, p_note: note, p_assigned_to: null,
            });
        if (error) throw error;
        emitProductionChanged();
      }
      toast.success('Etapa actualizada');
    } catch (cause) {
      emitProductionChanged();
      toast.error(cause && typeof cause === 'object' && 'message' in cause ? String(cause.message) : 'No se pudo mover el trabajo.');
    } finally {
      movingRef.current = false;
      setMovingItemId(null);
    }
  };

  const { organizationId: viewOrganizationId, user: viewUser } = useAuth();
  const scrollKey = viewOrganizationId && viewUser?.id
    ? ['vc:production-queue-scroll:v1', viewOrganizationId, viewUser.id, effectiveScope, activeMode].map(encodeURIComponent).join(':')
    : null;
  const restoreQueueScroll = useCallback((element: HTMLDivElement | null) => {
    if (!element || !scrollKey) return;
    try {
      const saved = JSON.parse(window.sessionStorage.getItem(scrollKey) || 'null') as { x?: number; y?: number } | null;
      if (saved) {
        element.scrollLeft = Number.isFinite(saved.x) ? Math.max(0, saved.x || 0) : 0;
        element.scrollTop = Number.isFinite(saved.y) ? Math.max(0, saved.y || 0) : 0;
      }
    } catch { /* Storage is optional. */ }
  }, [scrollKey]);
  const saveQueueScroll = (event: React.UIEvent<HTMLDivElement>) => {
    if (!scrollKey) return;
    try {
      window.sessionStorage.setItem(scrollKey, JSON.stringify({ x: event.currentTarget.scrollLeft, y: event.currentTarget.scrollTop }));
    } catch { /* Storage is optional. */ }
  };
  const activeSelectedDay =
    controlledSelectedDate !== undefined ? controlledSelectedDate : internalSelectedDay;

  const handleSelectDay = (key: string) => {
    const nextKey = activeSelectedDay === key ? '' : key;
    if (onSelectDate) {
      onSelectDate(nextKey);
    } else {
      setInternalSelectedDay(nextKey);
    }
  };

  const handleOpen = (item: ProductionQueueViewItem<T>) => {
    if (onOpenItem) {
      onOpenItem(item);
    } else if (onOpen) {
      onOpen(item);
    }
  };

  const setView = (next: ProductionQueueViewMode) => {
    if (!controlledMode) {
      setInternalMode(next);
    }
    setProductionViewMode(effectiveScope, next);
    setSharedProductionViewMode(next);
    if (fallbackSlug && fallbackSlug !== effectiveScope) {
      setProductionViewMode(fallbackSlug, next);
    }
    onModeChange?.(next);
  };

  const monthStart = `${anchorDay.slice(0, 7)}-01`;
  const monthGridStart = addDays(monthStart, -((dateFromKey(monthStart).getUTCDay() + 6) % 7));
  const monthDays = useMemo(
    () => Array.from({ length: 42 }, (_, index) => addDays(monthGridStart, index)),
    [monthGridStart]
  );
  const weekStart = mondayOf(anchorDay);
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart]
  );

  const uniqueCustomers = useMemo(() => extractUniqueCustomers(items), [items]);
  const activeFilterCount = useMemo(() => countActiveQueueFilters(filterState), [filterState]);
  const { filtered: queriedItems, groups: itemGroups } = useMemo(
    () => filterSortAndGroupQueueItems(items, filterState, today),
    [items, filterState, today],
  );

  const itemsByDate = useMemo(() => {
    const grouped = new Map<string, ProductionQueueViewItem<T>[]>();
    for (const item of queriedItems) {
      if (!item.dueKey) continue;
      const current = grouped.get(item.dueKey) || [];
      current.push(item);
      grouped.set(item.dueKey, current);
    }
    return grouped;
  }, [queriedItems]);

  const undatedItems = useMemo(() => queriedItems.filter((item) => !item.dueKey), [queriedItems]);
  const selectedItems = activeSelectedDay ? itemsByDate.get(activeSelectedDay) || [] : [];
  const calendarDays =
    activeMode === 'month'
      ? monthDays.filter((key) => key.slice(0, 7) === anchorDay.slice(0, 7))
      : activeMode === 'day'
        ? [anchorDay]
        : weekDays;
  const periodItems = useMemo(
    () => calendarDays.flatMap((key) => itemsByDate.get(key) || []),
    [calendarDays, itemsByDate]
  );

  const scheduledCount = queriedItems.filter((item) => item.dueKey).length;
  const overdueCount = queriedItems.filter((item) => item.overdue).length;
  const blockedCount = queriedItems.filter((item) => item.status === 'blocked').length;

  const dateRangeLabel =
    activeMode === 'month'
      ? formatMonth(anchorDay)
      : activeMode === 'day'
        ? formatLongDay(anchorDay)
        : `${formatDay(weekStart)} – ${formatDay(weekDays[6], {
            day: 'numeric',
            month: 'short',
            year: weekDays[6].slice(0, 4) !== weekStart.slice(0, 4) ? 'numeric' : undefined,
          })}`;

  const moveAnchor = (amount: number) => {
    const next = activeMode === 'month'
      ? addMonths(anchorDay, amount)
      : activeMode === 'day'
        ? addDays(anchorDay, amount)
        : addDays(anchorDay, amount * 7);
    setAnchorDay(next);
    onAnchorChange?.(next);
    if (!controlledSelectedDate) {
      setInternalSelectedDay('');
    }
  };

  const renderCardItem = (item: ProductionQueueViewItem<T>, compact = false) => {
    if (renderCard) {
      return renderCard(item, compact);
    }
    return (
      <DefaultQueueCard
        item={item}
        compact={compact}
        areaName={areaName}
        onOpen={handleOpen}
        onStepAction={onStepAction}
        onUploadMedia={onUploadMedia}
        onOpenMedia={(targetItem, mediaItems, initialIndex) =>
          setLightboxState({ item: targetItem, mediaItems, initialIndex })
        }
        busyId={busyId}
        canAct={canAct}
      />
    );
  };

  const dateEvents = (key: string, limit: number) => {
    const dayItems = itemsByDate.get(key) || [];
    return (
      <div className="pj-calendar-events">
        {dayItems.slice(0, limit).map((item) => (
          <button
            className="pj-calendar-event"
            data-state={item.status}
            data-overdue={item.overdue || undefined}
            key={item.id}
            title={`${item.code} · ${item.title} · ${item.customer}`}
            type="button"
            onClick={() => handleOpen(item)}
          >
            <span className="pj-calendar-event-code">{item.code}</span>
            <span className="pj-calendar-event-title">{item.title}</span>
          </button>
        ))}
        {dayItems.length > limit && (
          <button
            className="pj-calendar-more"
            type="button"
            onClick={() => handleSelectDay(key)}
          >
            +{dayItems.length - limit} más
          </button>
        )}
      </div>
    );
  };

  const visibleSummaryItems = summaryExpanded ? queriedItems : queriedItems.slice(0, 12);

  return (
    <section className="pj-queue-views" aria-label={`Vistas de trabajo de ${areaName}`}>
      <section
        className={`pj-view-overview${overviewVariant === 'compact' ? ' is-compact' : ''}`}
        aria-label="Resumen de la cola filtrada"
        aria-busy={loading}
      >
        <div className="pj-view-overview-heading">
          <span>{overviewVariant === 'compact' ? 'En esta página' : 'Resumen de esta vista'}</span>
          <b>
            {items.length} {items.length === 1 ? 'trabajo' : 'trabajos'}
          </b>
          {overviewVariant !== 'compact' && <small>Los indicadores responden al filtro actual.</small>}
        </div>
        <div className="pj-view-stats">
          <article className="pj-view-stat">
            <span>
              <CalendarCheck2 size={15} />
              Programados
            </span>
            <b>{scheduledCount}</b>
          </article>
          <article className="pj-view-stat">
            <span>
              <CircleDashed size={15} />
              Sin fecha
            </span>
            <b>{undatedItems.length}</b>
          </article>
          <article className="pj-view-stat is-overdue">
            <span>
              <CalendarClock size={15} />
              Vencidos
            </span>
            <b>{overdueCount}</b>
          </article>
          <article className="pj-view-stat is-blocked">
            <span>
              <CircleAlert size={15} />
              Bloqueados
            </span>
            <b>{blockedCount}</b>
          </article>
        </div>
      </section>

      <div className="pj-view-toolbar">
        <div className="pj-view-switcher">
          <ToggleGroup
            label="Cambiar vista de trabajos"
            value={activeMode}
            onValueChange={(value) => {
              if (validMode(value)) setView(value);
            }}
            options={MODES.map(({ id, label, icon: ModeIcon }) => ({
              value: id,
              label: (
                <>
                  <ModeIcon size={14} />
                  <span>{label}</span>
                </>
              ),
            }))}
          />
        </div>
        {(activeMode === 'month' || activeMode === 'week' || activeMode === 'day') && (
          <div
            className="pj-view-navigation"
            aria-label={`Navegación del calendario por ${
              activeMode === 'month' ? 'mes' : activeMode === 'day' ? 'día' : 'semana'
            }`}
          >
            <button
              type="button"
              className="pj-view-nav-button"
              aria-label={activeMode === 'month' ? 'Mes anterior' : activeMode === 'day' ? 'Día anterior' : 'Semana anterior'}
              onClick={() => moveAnchor(-1)}
            >
              <ChevronLeft size={16} />
            </button>
            <b aria-live="polite">{dateRangeLabel}</b>
            <button
              type="button"
              className="pj-view-nav-button"
              aria-label={activeMode === 'month' ? 'Mes siguiente' : activeMode === 'day' ? 'Día siguiente' : 'Semana siguiente'}
              onClick={() => moveAnchor(1)}
            >
              <ChevronRight size={16} />
            </button>
            <button
              type="button"
              className="pj-view-today"
              onClick={() => {
                setAnchorDay(today);
                onAnchorChange?.(today);
                if (!controlledSelectedDate) setInternalSelectedDay('');
              }}
            >
              Hoy
            </button>
          </div>
        )}
      </div>

      {/* Barra compartida: Buscador inteligente, filtros, orden y agrupación */}
      <section className="pj-smart-controls" aria-label="Buscar, ordenar y agrupar trabajos">
        <div className="pj-smart-row">
          <div className="pj-smart-search">
            <Search size={15} className="pj-smart-search-icon" aria-hidden="true" />
            <input
              type="search"
              aria-label="Filtrar y buscar en la cola"
              value={filterState.query}
              onChange={(event) =>
                setFilterState((prev) => ({ ...prev, query: event.target.value }))
              }
              placeholder="Buscar por código (VC-...), cliente, trabajo, material o imagen"
            />
            {filterState.query && (
              <button
                type="button"
                className="pj-smart-clear-btn"
                aria-label="Limpiar búsqueda de la cola"
                onClick={() => setFilterState((prev) => ({ ...prev, query: '' }))}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <label className="pj-smart-select-wrap">
            <ArrowUpDown size={13} aria-hidden="true" />
            <span>Ordenar</span>
            <select
              value={filterState.sortBy}
              onChange={(event) =>
                setFilterState((prev) => ({ ...prev, sortBy: event.target.value as QueueSortBy }))
              }
            >
              <option value="recent">Más recientes</option>
              <option value="priority">Prioridad</option>
              <option value="due_asc">Fecha límite próxima</option>
              <option value="due_desc">Fecha límite lejana</option>
              <option value="customer_asc">Cliente (A–Z)</option>
              <option value="title_asc">Nombre (A–Z)</option>
              <option value="code_desc">Código</option>
            </select>
          </label>

          <label className="pj-smart-select-wrap">
            <Layers size={13} aria-hidden="true" />
            <span>Agrupar</span>
            <select
              value={filterState.groupBy}
              onChange={(event) =>
                setFilterState((prev) => ({ ...prev, groupBy: event.target.value as QueueGroupBy }))
              }
            >
              <option value="none">Sin agrupar</option>
              <option value="date">Por fecha</option>
              <option value="customer">Por cliente</option>
              <option value="lot">Por lote / entrega</option>
              <option value="area">Por área</option>
              <option value="status">Por estado</option>
            </select>
          </label>

          {uniqueCustomers.length > 1 && (
            <label className="pj-smart-select-wrap">
              <UserRound size={13} aria-hidden="true" />
              <span>Cliente</span>
              <select
                value={filterState.customerFilter}
                onChange={(event) =>
                  setFilterState((prev) => ({ ...prev, customerFilter: event.target.value }))
                }
              >
                <option value="all">Todos ({uniqueCustomers.length})</option>
                {uniqueCustomers.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="pj-smart-chips">
          {(
            [
              ['mediaFilter', 'with_media', 'Con imagen'],
              ['mediaFilter', 'without_media', 'Sin imagen'],
            ] as Array<['mediaFilter', QueueMediaFilter, string]>
          ).map(([field, value, label]) => {
            const pressed = filterState[field] === value;
            return (
              <button
                key={label}
                type="button"
                className="pj-smart-chip"
                aria-pressed={pressed}
                onClick={() =>
                  setFilterState((prev) => ({
                    ...prev,
                    [field]: prev[field] === value ? 'all' : value,
                  }))
                }
              >
                {label}
              </button>
            );
          })}
          {(
            [
              ['dateFilter', 'today', 'Hoy'],
              ['dateFilter', 'overdue', 'Vencidos'],
              ['dateFilter', 'undated', 'Sin fecha'],
            ] as Array<['dateFilter', QueueDateFilter, string]>
          ).map(([field, value, label]) => {
            const pressed = filterState[field] === value;
            return (
              <button
                key={label}
                type="button"
                className="pj-smart-chip"
                aria-pressed={pressed}
                onClick={() =>
                  setFilterState((prev) => ({
                    ...prev,
                    [field]: prev[field] === value ? 'all' : value,
                  }))
                }
              >
                {label}
              </button>
            );
          })}
          {(
            [
              ['lotFilter', 'with_lots', 'Con lotes'],
              ['lotFilter', 'quality_check', 'En calidad'],
              ['lotFilter', 'ready_for_delivery', 'Lista entrega'],
            ] as Array<['lotFilter', QueueLotFilter, string]>
          ).map(([field, value, label]) => {
            const pressed = filterState[field] === value;
            return (
              <button
                key={label}
                type="button"
                className="pj-smart-chip"
                aria-pressed={pressed}
                onClick={() =>
                  setFilterState((prev) => ({
                    ...prev,
                    [field]: prev[field] === value ? 'all' : value,
                  }))
                }
              >
                {label}
              </button>
            );
          })}
          <span className="pj-smart-counter">
            {queriedItems.length} de {items.length}
          </span>
          {activeFilterCount > 0 && (
            <button
              type="button"
              className="pj-smart-reset"
              onClick={() => setFilterState(DEFAULT_QUEUE_FILTER_STATE)}
            >
              Limpiar ({activeFilterCount})
            </button>
          )}
        </div>
      </section>

      {loading && <ProductionQueueSkeleton />}

      {!loading && !items.length && emptyState && !['kanban', 'day', 'week', 'month'].includes(activeMode) && emptyState}
      {!loading && (items.length > 0 || !emptyState || ['kanban', 'day', 'week', 'month'].includes(activeMode)) && (
        <>
          {/* 1. MODO RESUMEN (summary): Muestra resumen operativo + TODOS los trabajos filtrados sin truncar silenciosamente */}
          {activeMode === 'summary' && (
            <div className="pj-summary-view" aria-label={`Resumen de trabajos de ${areaName}`}>
              {filterState.groupBy !== 'none' ? (
                <div className="pj-grouped-lists">
                  {itemGroups.map((group) => (
                    <section key={group.key} className="pj-group-block" aria-label={`${group.label}: ${group.items.length}`}>
                      <header className="pj-group-header">
                        <h3>{group.label}</h3>
                        <span>{group.items.length}</span>
                      </header>
                      <div className="pj-list">
                        {group.items.map((item) => (
                          <div key={item.id}>{renderCardItem(item, true)}</div>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <>
                  <section className="pj-list">
                    {visibleSummaryItems.map((item) => (
                      <div key={item.id}>{renderCardItem(item, true)}</div>
                    ))}
                  </section>

                  {queriedItems.length > 12 && (
                    <div className="pj-summary-pagination">
                      <span>
                        Mostrando{' '}
                        <b>
                          {visibleSummaryItems.length} de {queriedItems.length}
                        </b>{' '}
                        trabajos filtrados.
                      </span>
                      <button
                        type="button"
                        className="button button-outline pj-summary-expand"
                        onClick={() => setSummaryExpanded((expanded) => !expanded)}
                      >
                        {summaryExpanded
                          ? 'Mostrar primeros 12 trabajos'
                          : `Mostrar todos (${queriedItems.length})`}
                      </button>
                    </div>
                  )}
                </>
              )}

              {!queriedItems.length && (
                <p className="pj-period-empty" role="status">
                  No hay trabajos que coincidan con la búsqueda o filtros seleccionados.
                </p>
              )}
            </div>
          )}

          {/* 2. MODO TARJETAS (cards): Tarjetas detalladas con prioridad heurística, motivo y progreso */}
          {activeMode === 'cards' && (
            filterState.groupBy !== 'none' && itemGroups.length > 0 ? (
              <div className="pj-grouped-lists" aria-label={`Trabajos de ${areaName} agrupados`}>
                {itemGroups.map((group) => (
                  <section key={group.key} className="pj-group-block" aria-label={`${group.label}: ${group.items.length}`}>
                    <header className="pj-group-header">
                      <h3>{group.label}</h3>
                      <span>{group.items.length}</span>
                    </header>
                    <div className="pj-list">
                      {group.items.map((item) => (
                        <div key={item.id}>{renderCardItem(item, false)}</div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <section className="pj-list" aria-label={`Trabajos de ${areaName} en tarjetas`}>
                {queriedItems.map((item) => (
                  <div key={item.id}>{renderCardItem(item, false)}</div>
                ))}
                {!queriedItems.length && (
                  <p className="pj-period-empty" role="status">
                    No hay trabajos que coincidan con la búsqueda o filtros seleccionados.
                  </p>
                )}
              </section>
            )
          )}

          {/* 3. MODO LISTA (list): Lista compacta de alta legibilidad en formato filas escaneables */}
          {activeMode === 'list' && (
            <section className="pj-list-view" aria-label={`Trabajos de ${areaName} en lista`}>
              <div className="pj-list-view-head" role="row">
                <span>Trabajo</span>
                <span>Cliente / Área</span>
                <span>Estado</span>
                <span>Responsable</span>
                <span>Fecha límite</span>
                <span className="sr-only">Acciones</span>
              </div>
              <div className="pj-list-view-body">
                {queriedItems.map((item) => (
                  <article
                    className="pj-list-view-row"
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleOpen(item)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleOpen(item);
                      }
                    }}
                    aria-label={`Abrir ${item.code}: ${item.title}`}
                  >
                    <div className="pj-list-view-work">
                      <b>{item.code}</b>
                      <strong>{item.title}</strong>
                      <small>{extractStageName(item)}</small>
                      <QueueSignals item={item} />
                    </div>
                    <div className="pj-list-view-client">
                      <span>{item.customer}</span>
                      <small>{extractAreaName(item, areaName)}</small>
                    </div>
                    <div className="pj-status-stack pj-list-view-status-stack" aria-label="Estados del trabajo">
                      <span className="pj-status" data-state={item.status} aria-label={`Etapa: ${item.statusLabel}`}>
                        {item.statusLabel}
                      </span>
                      <DesignStatusBadge label={item.designStatusLabel} />
                    </div>
                    <span className="pj-list-view-owner">{item.ownerLabel}</span>
                    <span className={`pj-list-view-due${item.overdue ? ' is-late' : ''}`}>
                      {item.dueKey ? (
                        <>
                          {formatDay(item.dueKey, {
                            weekday: 'short',
                            day: 'numeric',
                            month: 'short',
                          })}
                          {item.dueAt && <> · {formatTime(item.dueAt)}</>}
                        </>
                      ) : (
                        'Sin fecha'
                      )}
                    </span>
                    <div className="pj-list-view-arrow">
                      <button
                        type="button"
                        className="pj-table-open"
                        aria-label={`Abrir ${item.code}: ${item.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpen(item);
                        }}
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </article>
                ))}
                {!queriedItems.length && (
                  <p className="pj-period-empty" role="status">
                    No hay trabajos en lista para mostrar.
                  </p>
                )}
              </div>
            </section>
          )}

          {/* 4. MODO TABLA (table): Tabla completa con columnas reales envuelta en .table-wrap */}
          {activeMode === 'table' && (
            <div
              className="table-wrap pj-table-scroll"
              ref={restoreQueueScroll}
              onScroll={saveQueueScroll}
              tabIndex={0}
              aria-label={`Tabla de trabajos de ${areaName}`}
            >
              <table className="pj-jobs-table">
                <thead>
                  <tr>
                    <th scope="col">Trabajo</th>
                    <th scope="col">Cliente</th>
                    <th scope="col">Etapa</th>
                    <th scope="col">Área</th>
                    <th scope="col">Responsable</th>
                    <th scope="col">Estado</th>
                    <th scope="col">Entrega</th>
                    <th scope="col">Saldo</th>
                    <th scope="col" className="pj-th-actions">
                      Acciones
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {queriedItems.map((item) => {
                    const stage = extractStageName(item);
                    const area = extractAreaName(item, areaName);
                    const balance = extractBalanceStatus(item);
                    const isBusy = busyId === item.id;
                    const canActItem = isItemActionable(item, canAct);
                    const nextActionKey =
                      item.status === 'ready'
                        ? 'start'
                        : item.status === 'in_progress'
                        ? 'complete'
                        : item.status === 'blocked'
                        ? 'unblock'
                        : undefined;

                    return (
                      <tr key={item.id} onClick={() => handleOpen(item)}>
                        <td>
                          <span className="pj-list-view-work">
                            <b>{item.code}</b>
                            <strong>{item.title}</strong>
                          </span>
                        </td>
                        <td>
                          <span className="pj-table-customer" title={item.customer}>
                            {item.customer}
                          </span>
                        </td>
                        <td>
                          <span className="pj-table-stage" title={stage}>
                            {stage}
                          </span>
                        </td>
                        <td>
                          <span className="pj-table-area">{area}</span>
                        </td>
                        <td className="pj-list-view-owner">
                          <span>{item.ownerLabel}</span>
                          <QueueSignals item={item} />
                        </td>
                        <td>
                          <div className="pj-status-stack" aria-label="Estados del trabajo">
                            <span className="pj-status" data-state={item.status} aria-label={`Etapa: ${item.statusLabel}`}>
                              {item.statusLabel}
                            </span>
                            <DesignStatusBadge label={item.designStatusLabel} />
                          </div>
                        </td>
                        <td className={item.overdue ? 'is-late' : ''}>
                          {item.dueKey ? (
                            <>
                              <b>{formatDay(item.dueKey, { day: 'numeric', month: 'short' })}</b>
                              {item.dueAt && <small> · {formatTime(item.dueAt)}</small>}
                            </>
                          ) : (
                            <span className="pj-muted-text">Sin fecha</span>
                          )}
                        </td>
                        <td>
                          {balance.balanceDue ? (
                            <span
                              className="pj-balance-badge is-due"
                              title="Saldo pendiente de cobro en ventas/caja"
                            >
                              <AlertTriangle size={11} /> Pendiente
                            </span>
                          ) : balance.warning ? (
                            <span className="pj-balance-badge is-warn" title="Saldo por verificar">
                              Por verificar
                            </span>
                          ) : (
                            <span className="pj-balance-badge is-ok">Al día</span>
                          )}
                        </td>
                        <td
                          className="pj-table-actions-cell"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="pj-table-action-group">
                            {onStepAction && canActItem && nextActionKey && (
                              <button
                                type="button"
                                className="pj-btn-action"
                                disabled={isBusy}
                                onClick={() => onStepAction(item, nextActionKey)}
                                title={
                                  nextActionKey === 'start'
                                    ? 'Iniciar etapa'
                                    : nextActionKey === 'complete'
                                    ? 'Completar etapa'
                                    : 'Reanudar'
                                }
                              >
                                {isBusy ? (
                                  <Loader2 size={13} className="pj-spin" />
                                ) : nextActionKey === 'start' ? (
                                  'Iniciar'
                                ) : nextActionKey === 'complete' ? (
                                  'Completar'
                                ) : (
                                  'Reanudar'
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              className="pj-table-open"
                              aria-label={`Abrir ${item.code}: ${item.title}`}
                              onClick={() => handleOpen(item)}
                            >
                              <ChevronRight size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {queriedItems.length === 0 && (
                    <tr>
                      <td colSpan={9} className="pj-empty-cell" role="status">
                        No hay trabajos que coincidan con la selección actual.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* 4B. MODO ICONOS (icons): Mosaico visual con miniaturas WebP y estado operativo */}
          {activeMode === 'icons' && (
            <section className="pj-icons-grid" aria-label={`Mosaico visual de ${areaName}`}>
              {queriedItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`pj-icon-tile${item.overdue ? ' is-overdue' : ''}`}
                  data-state={item.status}
                  onClick={() => handleOpen(item)}
                >
                  <div className="pj-icon-tile-media">
                    {item.thumbUrl ? (
                      <img src={item.thumbUrl} alt={item.title} loading="lazy" />
                    ) : (
                      <span className="pj-icon-tile-monogram">{item.code || '#'}</span>
                    )}
                    <span className="pj-icon-tile-badge" data-state={item.status}>
                      {item.statusLabel}
                    </span>
                  </div>
                  <div className="pj-icon-tile-body">
                    <strong>{item.title}</strong>
                    <small>
                      {[
                        item.code,
                        item.customer,
                        item.artMaterialCode ? item.artMaterialCode.toUpperCase() : null,
                        item.artStatus === 'printed' ? 'Impreso RIP' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </div>
                </button>
              ))}
              {!queriedItems.length && (
                <p className="pj-period-empty" style={{ gridColumn: '1 / -1' }}>
                  No hay trabajos para mostrar en mosaico.
                </p>
              )}
            </section>
          )}

          {/* 5. MODO KANBAN (kanban): Usa exactamente KANBAN_STATUS_COLUMNS (6 columnas reales) */}
          {activeMode === 'kanban' && (
            <div
              className="pj-kanban-scroll"
              ref={restoreQueueScroll}
              onScroll={saveQueueScroll}
              tabIndex={0}
              aria-label={`Tablero kanban de ${areaName}`}
            >
              <section
                className="pj-kanban"
                aria-label={`Trabajos de ${areaName} agrupados por etapa`}
              >
                {KANBAN_STATUS_COLUMNS.map((column) => {
                  const columnItems = queriedItems.filter((item) => item.status === column.key);
                  return (
                    <section
                      className="pj-kanban-column"
                      data-state={column.key}
                      key={column.key}
                      aria-label={`${column.label}: ${columnItems.length}`}
                      data-drop-active={dropColumn === column.key || undefined}
                      data-drop-valid={Boolean(draggedItemId && queriedItems.some(item => item.id === draggedItemId && transitionsFor(item).some(move => move.target === column.key))) || undefined}
                      onDragOver={(event) => {
                        if (draggedItemRef.current && queriedItems.some(item => item.id === draggedItemRef.current && transitionsFor(item).some(move => move.target === column.key))) {
                          event.preventDefault();
                          event.dataTransfer.dropEffect = 'move';
                          setDropColumn(column.key);
                        }
                      }}
                      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropColumn(null); }}
                      onDrop={(event) => {
                        event.preventDefault();
                        const item = queriedItems.find(entry => entry.id === draggedItemRef.current);
                        draggedItemRef.current = null;
                        setDraggedItemId(null);
                        setDropColumn(null);
                        if (item) void moveKanbanItem(item, column.key);
                      }}
                    >
                      <header>
                        <h3>{column.label}</h3>
                        <span title={`${columnItems.length} trabajos`}>{columnItems.length}</span>
                      </header>
                      <small className="pj-kanban-col-desc">{column.description}</small>
                      <div className="pj-kanban-column-items">
                        {columnItems.map((item) => {
                          return <DefaultQueueCard key={item.id} item={item} areaName={areaName} kanbanPreview onOpen={handleOpen}
                            kanbanControls={{
                              moves: transitionsFor(item), moving: movingItemId === item.id, disabled: Boolean(movingItemId),
                              onMove: target => void moveKanbanItem(item, target),
                              onDragStart: event => {
                                event.dataTransfer.effectAllowed = 'move';
                                event.dataTransfer.setData('text/plain', item.id);
                                draggedItemRef.current = item.id;
                                setDraggedItemId(item.id);
                              },
                              onDragEnd: () => { draggedItemRef.current = null; setDraggedItemId(null); setDropColumn(null); },
                            }} />;
                        })}
                        {columnItems.length === 0 && (
                          <p className="pj-kanban-empty">Sin trabajos en esta etapa.</p>
                        )}
                      </div>
                    </section>
                  );
                })}
              </section>
            </div>
          )}

          {/* 6B. MODO DÍA HORARIO (day): Agenda por horas 07:00–20:00 */}
          {activeMode === 'day' && (() => {
            const dayItems = itemsByDate.get(anchorDay) || [];
            const hours = Array.from({ length: 14 }, (_, idx) => idx + 7);
            const nowHour = new Date().getHours();
            const byHour = new Map<number, ProductionQueueViewItem<T>[]>();
            for (const it of dayItems) {
              const dt = it.dueAt ? safeDate(it.dueAt) : null;
              const h = dt ? Math.min(20, Math.max(7, dt.getHours())) : 9;
              const list = byHour.get(h) || [];
              list.push(it);
              byHour.set(h, list);
            }
            return (
              <div className="pj-day-schedule" aria-label={`Agenda horaria de ${dateRangeLabel}`}>
                <div className="pj-day-schedule-head">
                  <strong>
                    {dayItems.length} trabajo(s) programado(s) para{' '}
                    {formatDay(anchorDay, { weekday: 'long', day: 'numeric', month: 'short' })}
                  </strong>
                  {undatedItems.length > 0 && (
                    <span>+{undatedItems.length} sin fecha programada abajo</span>
                  )}
                </div>
                <div className="pj-day-schedule-rows">
                  {hours.map((h) => {
                    const slotItems = byHour.get(h) || [];
                    const isNow = anchorDay === today && nowHour === h;
                    return (
                      <div key={h} className={`pj-day-hour-row${isNow ? ' is-now' : ''}`}>
                        <div className="pj-day-hour-label">
                          {String(h).padStart(2, '0')}:00
                        </div>
                        <div className="pj-day-hour-lane">
                          {slotItems.length > 0 ? (
                            slotItems.map((it) => (
                              <button
                                key={it.id}
                                type="button"
                                className="pj-day-slot-card"
                                data-state={it.status}
                                onClick={() => handleOpen(it)}
                              >
                                {it.thumbUrl && (
                                  <img src={it.thumbUrl} alt="" className="pj-day-slot-thumb" loading="lazy" />
                                )}
                                <span className="pj-day-slot-copy">
                                  <b>{it.title}</b>
                                  <small>
                                    {it.code} · {it.customer}
                                    {it.artStatus === 'printed' ? ' · RIP Impreso' : ''}
                                  </small>
                                </span>
                                <span className="pj-status" data-state={it.status}>
                                  {it.statusLabel}
                                </span>
                              </button>
                            ))
                          ) : (
                            <span className="pj-day-hour-empty" />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {undatedItems.length > 0 && (
                  <details className="pj-undated" open>
                    <summary>
                      <span>Sin fecha programada</span>
                      <b>{undatedItems.length}</b>
                    </summary>
                    <p>Estos trabajos siguen visibles aquí hasta que se defina una fecha para su etapa o entrega.</p>
                    <div className="pj-calendar-selection-items">
                      {undatedItems.map((item) => (
                        <div key={item.id}>{renderCardItem(item, true)}</div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            );
          })()}

          {/* 6 y 7. MODOS AGENDA (month & week): Calendario de agenda sincronizado con selección y bandeja sin fecha */}
          {(activeMode === 'month' || activeMode === 'week') && (
            <>
              <div className="pj-calendar-legend" aria-live="polite">
                <span>{periodItems.length} en este periodo</span>
                <span>{undatedItems.length} sin fecha</span>
                <span>{overdueCount} vencidos</span>
              </div>
              {periodItems.length === 0 && (
                <p className="pj-period-empty">
                  No hay trabajos programados para este{' '}
                  {activeMode === 'month' ? 'mes' : 'semana'}. Los trabajos sin fecha siguen
                  disponibles abajo.
                </p>
              )}
              <div
                className="pj-calendar-scroll"
              ref={restoreQueueScroll}
              onScroll={saveQueueScroll}
                tabIndex={0}
                aria-label={`Calendario de ${areaName}`}
              >
                <div className={`pj-calendar-grid pj-calendar-grid--${activeMode}`}>
                  <div className="pj-calendar-weekdays">
                    {WEEKDAYS.map((day) => (
                      <span key={day}>{day}</span>
                    ))}
                  </div>
                  <div className="pj-calendar-days">
                    {(activeMode === 'month' ? monthDays : weekDays).map((key) => {
                      const count = itemsByDate.get(key)?.length || 0;
                      const isOutside =
                        activeMode === 'month' && key.slice(0, 7) !== anchorDay.slice(0, 7);
                      const isDaySelected = key === activeSelectedDay;
                      return (
                        <article
                          className={`pj-calendar-day${isOutside ? ' is-outside' : ''}${
                            key === today ? ' is-today' : ''
                          }${isDaySelected ? ' is-selected' : ''}`}
                          key={key}
                        >
                          <div className="pj-calendar-day-head">
                            {activeMode === 'week' && (
                              <span className="pj-calendar-weekday">
                                {WEEKDAYS[(dateFromKey(key).getUTCDay() + 6) % 7]}
                              </span>
                            )}
                            <button
                              type="button"
                              className="pj-calendar-date"
                              aria-pressed={isDaySelected}
                              aria-label={`Ver trabajos del ${formatLongDay(key)}`}
                              onClick={() => handleSelectDay(key)}
                            >
                              {Number(key.slice(-2))}
                            </button>
                            {count > 0 && (
                              <span
                                className="pj-calendar-count"
                                aria-label={`${count} trabajos`}
                              >
                                {count}
                              </span>
                            )}
                          </div>
                          {dateEvents(key, activeMode === 'month' ? 2 : 4)}
                        </article>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Versión móvil de agenda */}
              <div className="pj-calendar-agenda" aria-label={`Agenda móvil de ${areaName}`}>
                {calendarDays
                  .filter((key) => (itemsByDate.get(key)?.length || 0) > 0 || key === today)
                  .map((key) => {
                    const dayItems = itemsByDate.get(key) || [];
                    const isDaySelected = key === activeSelectedDay;
                    return (
                      <article
                        className={`pj-agenda-day${key === today ? ' is-today' : ''}`}
                        key={key}
                      >
                        <button
                          type="button"
                          className="pj-agenda-day-heading"
                          aria-pressed={isDaySelected}
                          onClick={() => handleSelectDay(key)}
                        >
                          <span>
                            <b>
                              {formatDay(key, {
                                weekday: 'long',
                                day: 'numeric',
                                month: 'long',
                              })}
                            </b>
                            {key === today && <small>Hoy</small>}
                          </span>
                          <span className="pj-agenda-day-count">{dayItems.length}</span>
                        </button>
                        {dayItems.length ? (
                          <div className="pj-agenda-items">
                            {dayItems.map((item) => (
                              <button
                                className="pj-agenda-item"
                                data-state={item.status}
                                data-overdue={item.overdue || undefined}
                                key={item.id}
                                type="button"
                                onClick={() => handleOpen(item)}
                              >
                                <span className="pj-agenda-item-copy">
                                  <b>{item.title}</b>
                                  <small>
                                    {item.code} · {item.customer}{item.designStatusLabel ? ` · Diseño: ${item.designStatusLabel}` : ''}
                                  </small>
                                </span>
                                <span className="pj-agenda-item-meta">
                                  {item.dueAt ? formatTime(item.dueAt) : item.statusLabel}
                                  <ChevronRight size={14} />
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <p className="pj-agenda-day-empty">
                            No hay trabajos programados para este día.
                          </p>
                        )}
                      </article>
                    );
                  })}
                {calendarDays.every((key) => (itemsByDate.get(key)?.length || 0) === 0) && (
                  <p className="pj-period-empty">No hay trabajos programados en este periodo.</p>
                )}
              </div>

              {/* Ficha desplegable de día seleccionado */}
              {activeSelectedDay && (
                <section className="pj-calendar-selection" aria-live="polite">
                  <div className="pj-calendar-selection-head">
                    <div>
                      <span className="pj-calendar-eyebrow">Día seleccionado</span>
                      <h3>{formatLongDay(activeSelectedDay)}</h3>
                    </div>
                    <button
                      type="button"
                      aria-label="Cerrar trabajos del día"
                      onClick={() => handleSelectDay(activeSelectedDay)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  {selectedItems.length ? (
                    <div className="pj-calendar-selection-items">
                      {selectedItems.map((item) => (
                        <div key={item.id}>{renderCardItem(item, true)}</div>
                      ))}
                    </div>
                  ) : (
                    <p>No hay trabajos con fecha para este día.</p>
                  )}
                </section>
              )}

              {/* Bandeja de trabajos sin fecha programada */}
              {undatedItems.length > 0 && (
                <details className="pj-undated" open>
                  <summary>
                    <span>Sin fecha programada</span>
                    <b>{undatedItems.length}</b>
                  </summary>
                  <p>
                    Estos trabajos siguen visibles aquí hasta que se defina una fecha para su
                    etapa o entrega.
                  </p>
                  <div className="pj-calendar-selection-items">
                    {undatedItems.map((item) => (
                      <div key={item.id}>{renderCardItem(item, true)}</div>
                    ))}
                  </div>
                </details>
              )}
            </>
          )}
        </>
      )}

      {lightboxState && (
        <ProductionMediaLightbox
          open={Boolean(lightboxState)}
          items={lightboxState.mediaItems}
          initialIndex={lightboxState.initialIndex}
          title={parseWorkOrderTitle(lightboxState.item.title, lightboxState.item.stageName).headline}
          uploading={lightboxUploading}
          onClose={() => setLightboxState(null)}
          onUploadFiles={
            onUploadMedia && lightboxState.item.jobId && !lightboxState.item.isLegacy
              ? async (files) => {
                  setLightboxUploading(true);
                  try {
                    await onUploadMedia(lightboxState.item, files);
                  } finally {
                    setLightboxUploading(false);
                  }
                }
              : undefined
          }
          onDeleteItem={
            onDeleteMedia
              ? async (media) => {
                  await onDeleteMedia(lightboxState.item, media);
                  setLightboxState((prev) => {
                    if (!prev) return null;
                    const nextItems = prev.mediaItems.filter((entry) => entry.id !== media.id);
                    return nextItems.length ? { ...prev, mediaItems: nextItems } : null;
                  });
                }
              : undefined
          }
        />
      )}
    </section>
  );
}

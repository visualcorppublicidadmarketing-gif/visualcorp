import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Columns3,
  FileImage,
  Grid2x2,
  Layers,
  LayoutGrid,
  List,
  Maximize2,
  MessageCircle,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  User,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../lib/supabaseClient';
import { extractOrderCodeFromPrintFilename } from '../../../lib/productionBatchIntelligence';
import { getMemoryCache, invalidateMemoryCache, setMemoryCache } from '../../../lib/memoryCache';
import { FleetConsumablesAndCostPanel } from './FleetConsumablesAndCostPanel';
import {
  type ArtQueueLike,
  type ConsumableCatalogItem,
  addDaysDateKey,
  buildKanbanColumns,
  buildMonthDates,
  buildWeekDates,
  buildWhatsAppReadyUrl,
  cleanDesignerName,
  computeItemSqm,
  computeJobProductionCost,
  computeRollNestingPlan,
  detectPotentialDuplicates,
  formatCalendarRangeLabel,
  formatMinutesHHMM,
  getMaterialColor,
  layoutOverlappingEvents,
  resolveArtCalendarEvent,
  resolveArtItemKey,
  shiftMonthDateKey,
  summarizeArtBucket,
  toLocalDateKey,
} from './fleetProductionIntel';
import './fleet-production-ops.css';

export interface ArtQueueRow {
  id: string;
  organization_id: string;
  branch_id: string;
  queue_date: string;
  share_key: string;
  file_key: string;
  file_name: string;
  file_ext: string;
  file_size_bytes: number;
  detected_at: string;
  printed_at: string | null;
  printed_folder: string;
  material_code: string;
  material_label: string;
  job_title: string;
  width_cm: number | null;
  height_cm: number | null;
  copies: number;
  total_sqm: number | null;
  advisor_name: string;
  designer_name: string;
  source_hostname: string;
  is_urgent: boolean;
  delivery_time_text: string;
  finish_tags: string[];
  status: 'pending' | 'processing' | 'ready' | 'failed' | 'printed' | 'archived';
  thumb_path: string | null;
  worker_hostname: string;
  last_error: string;
  order_code?: string | null;
  sale_id?: string | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  payment_status?: string | null;
  sale_total?: number | null;
  sale_paid?: number | null;
  sale_balance?: number | null;
  preflight_warnings?: string[] | null;
  kanban_column?: string | null;
  scheduled_start_at?: string | null;
  tiff_meta?: ArtQueueLike['tiff_meta'];
}

interface ArtNotificationRow {
  id: number;
  art_queue_id: string | null;
  notification_type: string;
  advisor_name: string;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
}

interface ArtQueuePanelProps {
  userId?: string;
  organizationId?: string;
  branchId?: string;
}

type ScopeMode = 'pending' | 'printed' | 'all';
type ViewMode = 'cards' | 'list' | 'table' | 'icons' | 'calendar' | 'kanban';
type CalMode = 'day' | 'week' | 'month';
type CalAxis = 'smart' | 'arrival' | 'printed';
type KanbanGroupMode = 'status' | 'material' | 'advisor' | 'designer';
type OpsTab = 'nesting' | 'stock' | 'duplicates';
type SortMode = 'priority' | 'oldest' | 'newest' | 'sqm' | 'heaviest' | 'material' | 'advisor' | 'designer';
type GroupMode = 'none' | 'material' | 'advisor' | 'designer' | 'urgency' | 'date';
type UrgencyFilter = 'all' | 'urgent' | 'wait_2h' | 'wait_24h';

function formatFileSizeMb(bytes: number): string {
  const num = Number(bytes || 0);
  if (!Number.isFinite(num) || num <= 0) return '—';
  if (num < 1024 * 1024) return `${Math.max(1, Math.round(num / 1024))} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function formatArrivalTime(iso: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Intl.DateTimeFormat('es-EC', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Guayaquil',
  }).format(new Date(ms));
}

function todayGuayaquilKey(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Guayaquil',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function computeWaitingInfo(row: ArtQueueRow, nowMs: number) {
  if (row.status === 'printed' || row.status === 'archived') {
    return { minutes: 0, label: '', level: 'normal' as const };
  }
  const ms = Date.parse(row.detected_at);
  if (!Number.isFinite(ms)) {
    return { minutes: 0, label: '', level: row.is_urgent ? ('urgent' as const) : ('normal' as const) };
  }
  const mins = Math.max(0, Math.floor((nowMs - ms) / 60000));
  let label = `${mins}m`;
  if (mins >= 1440) {
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    label = h > 0 ? `${d}d ${h}h` : `${d}d`;
  } else if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const rem = mins % 60;
    label = rem > 0 ? `${h}h ${rem}m` : `${h}h`;
  }
  const level = row.is_urgent
    ? ('urgent' as const)
    : mins >= 1440
      ? ('overdue' as const)
      : mins >= 240
        ? ('critical' as const)
        : mins >= 120
          ? ('attention' as const)
          : ('normal' as const);
  return { minutes: mins, label, level };
}

function buildWhatsAppUrl(phone: string | null | undefined, item: ArtQueueRow): string {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  const e164 =
    digits.startsWith('0') && digits.length === 10
      ? `593${digits.slice(1)}`
      : digits.length === 9
        ? `593${digits}`
        : digits;
  const msg = encodeURIComponent(
    `Hola ${item.customer_name || ''}, te saludamos de Visual Corp sobre tu orden ${item.order_code || item.job_title || ''}.`
  );
  return `https://wa.me/${e164}?text=${msg}`;
}

function statusBadgeMeta(status: ArtQueueRow['status']): { label: string; className: string } {
  switch (status) {
    case 'printed':
      return { label: 'Impreso', className: 'is-ready' };
    case 'ready':
      return { label: 'Miniatura WebP', className: 'is-ready' };
    case 'processing':
      return { label: 'Procesando PC', className: 'is-processing' };
    case 'failed':
      return { label: 'Error lectura', className: 'is-failed' };
    default:
      return { label: 'En cola', className: 'is-pending' };
  }
}

export function ArtQueuePanel({ organizationId, branchId, userId }: ArtQueuePanelProps) {
  const cacheKey = `art-queue-v3:${userId || 'session'}:${organizationId || 'all'}:${branchId || 'all'}`;
  const [rows, setRows] = useState<ArtQueueRow[]>(() => getMemoryCache<ArtQueueRow[]>(cacheKey) || []);
  const [notifications, setNotifications] = useState<ArtNotificationRow[]>([]);
  const [loading, setLoading] = useState(() => !getMemoryCache<ArtQueueRow[]>(cacheKey));
  const [error, setError] = useState('');

  const [scope, setScope] = useState<ScopeMode>('pending');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = window.localStorage.getItem('vc_suite_art_view_mode');
      return saved === 'list' || saved === 'table' || saved === 'icons' || saved === 'calendar' || saved === 'kanban'
        ? saved
        : 'cards';
    } catch {
      return 'cards';
    }
  });
  const [calMode, setCalMode] = useState<CalMode>('week');
  const [calAnchorDate, setCalAnchorDate] = useState<string>(() => todayGuayaquilKey());
  const [calAxis, setCalAxis] = useState<CalAxis>('smart');
  const [kanbanGroup, setKanbanGroup] = useState<KanbanGroupMode>('status');
  const [kanbanOverrides, setKanbanOverrides] = useState<Record<string, string>>({});
  const [opsOpen, setOpsOpen] = useState(false);
  const [opsTab, setOpsTab] = useState<OpsTab>('nesting');
  const [stockMap, setStockMap] = useState<Record<string, ConsumableCatalogItem>>({});
  const [rollWidths, setRollWidths] = useState<Record<string, number>>({});
  const [draggedArtKey, setDraggedArtKey] = useState<string>('');
  const [alertsCollapsed, setAlertsCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('vc_suite_art_alerts_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [search, setSearch] = useState('');
  const [materialFilter, setMaterialFilter] = useState('all');
  const [advisorFilter, setAdvisorFilter] = useState('all');
  const [designerFilter, setDesignerFilter] = useState('all');
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>('all');
  const [onlyToday, setOnlyToday] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('priority');
  const [groupBy, setGroupBy] = useState<GroupMode>('none');

  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [retryingId, setRetryingId] = useState('');
  const [zoomItem, setZoomItem] = useState<{ row: ArtQueueRow; url: string } | null>(null);
  const signedCacheRef = useRef<Map<string, string>>(new Map());
  const thumbErrorRetriedRef = useRef<Set<string>>(new Set());

  const persistViewMode = (next: ViewMode) => {
    setViewMode(next);
    try {
      window.localStorage.setItem('vc_suite_art_view_mode', next);
    } catch {
      // Ignore storage errors
    }
  };

  const signSingleThumb = useCallback(async (thumbPath: string, forceRefresh = false): Promise<string> => {
    if (!supabase || !thumbPath) return '';
    if (!forceRefresh && signedCacheRef.current.has(thumbPath)) {
      return signedCacheRef.current.get(thumbPath) || '';
    }
    const { data } = await supabase.storage
      .from('art-queue-thumbs')
      .createSignedUrl(thumbPath, 3600);
    if (data?.signedUrl) {
      signedCacheRef.current.set(thumbPath, data.signedUrl);
      setThumbUrls((prev) => ({ ...prev, [thumbPath]: data.signedUrl }));
      return data.signedUrl;
    }
    return '';
  }, []);

  const hydrateThumbs = useCallback(async (items: ArtQueueRow[]) => {
    if (!supabase) return;
    const missing = items.filter(
      (item) => item.thumb_path && !signedCacheRef.current.has(item.thumb_path),
    );
    if (!missing.length) return;

    for (let offset = 0; offset < Math.min(missing.length, 120); offset += 24) {
      const slice = missing.slice(offset, offset + 24);
      const updates: Record<string, string> = {};
      await Promise.all(
        slice.map(async (item) => {
          if (!item.thumb_path || !supabase) return;
          const { data } = await supabase.storage
            .from('art-queue-thumbs')
            .createSignedUrl(item.thumb_path, 3600);
          if (data?.signedUrl) {
            signedCacheRef.current.set(item.thumb_path, data.signedUrl);
            updates[item.thumb_path] = data.signedUrl;
          }
        }),
      );
      if (Object.keys(updates).length) {
        setThumbUrls((prev) => ({ ...prev, ...updates }));
      }
    }
  }, []);

  const loadQueue = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      setError('Sin conexión con Supabase.');
      return;
    }
    const cachedRows = getMemoryCache<ArtQueueRow[]>(cacheKey);
    if (cachedRows && cachedRows.length > 0) {
      setRows(cachedRows);
      setLoading(false);
      void hydrateThumbs(cachedRows);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const cutoff7dIso = new Date(Date.now() - 7 * 86400000).toISOString();
      let query = supabase
        .from('directory_fleet_art_queue')
        .select(
          'id,organization_id,branch_id,queue_date,share_key,file_key,file_name,file_ext,file_size_bytes,detected_at,printed_at,printed_folder,material_code,material_label,job_title,width_cm,height_cm,copies,total_sqm,advisor_name,designer_name,source_hostname,is_urgent,delivery_time_text,finish_tags,status,thumb_path,worker_hostname,last_error,order_code,sale_id,customer_name,customer_phone,payment_status,sale_total,sale_paid,sale_balance,preflight_warnings,kanban_column,scheduled_start_at,tiff_meta',
        )
        .or(`status.in.(pending,processing,ready,failed),and(status.eq.printed,printed_at.gte.${cutoff7dIso})`)
        .order('is_urgent', { ascending: false })
        .order('detected_at', { ascending: false })
        .limit(250);

      if (organizationId) query = query.eq('organization_id', organizationId);
      if (branchId) query = query.eq('branch_id', branchId);

      let notifQuery = supabase
        .from('directory_fleet_art_notifications')
        .select('id,art_queue_id,notification_type,advisor_name,title,message,created_at,read_at')
        .is('read_at', null)
        .order('created_at', { ascending: false })
        .limit(20);
      if (organizationId) notifQuery = notifQuery.eq('organization_id', organizationId);
      if (branchId) notifQuery = notifQuery.eq('branch_id', branchId);

      const [{ data, error: queryError }, { data: notifData }] = await Promise.all([query, notifQuery]);
      if (queryError) throw queryError;
      const list = (Array.isArray(data) ? data : []).map((r: any) => ({
        ...r,
        order_code: r.order_code || extractOrderCodeFromPrintFilename(String(r.file_name || '')),
        finish_tags: Array.isArray(r.finish_tags) ? r.finish_tags : [],
        preflight_warnings: Array.isArray(r.preflight_warnings) ? r.preflight_warnings : [],
        printed_folder: r.printed_folder || '',
        delivery_time_text: r.delivery_time_text || '',
        is_urgent: Boolean(r.is_urgent),
      })) as ArtQueueRow[];
      setMemoryCache(cacheKey, list, 45_000);
      setRows(list);
      setNotifications(Array.isArray(notifData) ? (notifData as ArtNotificationRow[]) : []);
      void hydrateThumbs(list);
    } catch (err: any) {
      setError(err?.message || 'No se pudo cargar la cola de artes.');
    } finally {
      setLoading(false);
    }
  }, [cacheKey, organizationId, branchId, hydrateThumbs]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (!supabase) return undefined;
    const channel = supabase
      .channel(`vc-art-queue-${branchId || 'all'}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fleet_art_queue' }, () => {
        invalidateMemoryCache('art-queue-v2:');
        void loadQueue();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fleet_art_notifications' }, () => {
        void loadQueue();
      })
      .subscribe();
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [branchId, loadQueue]);

  const pendingRows = useMemo(
    () => rows.filter((r) => r.status !== 'printed' && r.status !== 'archived'),
    [rows],
  );
  const printedRows = useMemo(
    () => rows.filter((r) => r.status === 'printed'),
    [rows],
  );

  const advisors = useMemo(
    () => [...new Set(rows.map((r) => r.advisor_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [rows],
  );
  const designers = useMemo(
    () =>
      [...new Set(rows.map((r) => cleanDesignerName(r.designer_name)).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [rows],
  );
  const materials = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rows) {
      if (r.material_code) {
        map.set(r.material_code, `${r.material_code.toUpperCase().replace(/_/g, ' ')} · ${r.material_label || r.material_code}`);
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  }, [rows]);

  const urgentAlerts = useMemo(() => {
    const nowMs = Date.now();
    return pendingRows.filter((row) => {
      const wait = computeWaitingInfo(row, nowMs);
      return row.is_urgent || wait.level === 'overdue' || wait.level === 'critical';
    });
  }, [pendingRows]);

  const handleMarkNotificationsRead = useCallback(async () => {
    if (!supabase || !notifications.length) return;
    const ids = notifications.map((n) => n.id);
    await supabase
      .from('fleet_art_notifications')
      .update({ read_at: new Date().toISOString() })
      .in('id', ids);
    setNotifications([]);
  }, [notifications]);

  const handleUpdateArtSchedule = useCallback(async (
    item: ArtQueueRow,
    patch: { kanban_column?: string | null; scheduled_start_at?: string | null },
  ) => {
    if (!supabase || !item?.id) return;
    const prevRows = rows;
    setRows((current) => current.map((r) => (r.id === item.id ? { ...r, ...patch } : r)));
    invalidateMemoryCache('art-queue-v2:');
    const { error: updErr } = await supabase
      .from('fleet_art_queue')
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq('id', item.id);
    if (updErr) {
      setRows(prevRows);
      toast.error(updErr.message || 'No se pudo sincronizar el cambio en Supabase.');
    } else {
      toast.success(
        patch.scheduled_start_at !== undefined
          ? `Horario guardado para "${item.job_title || item.file_name}".`
          : `Columna Kanban actualizada en tiempo real.`,
      );
    }
  }, [rows]);

  const handleNotifyReady = useCallback(async (item: ArtQueueRow) => {
    const res = buildWhatsAppReadyUrl(item);
    if (res.message && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(res.message).catch(() => {});
    }
    if (res.hasPhone && res.waUrl) {
      window.open(res.waUrl, '_blank', 'noopener,noreferrer');
      toast.success('WhatsApp abierto y mensaje copiado.');
    } else {
      toast.info('Mensaje de trabajo listo copiado al portapapeles.');
    }
  }, []);

  const handleRetryJob = useCallback(async (jobId: string) => {
    if (!supabase || !jobId || retryingId) return;
    setRetryingId(jobId);
    setError('');
    invalidateMemoryCache('art-queue-v2:');
    try {
      const { error: retryErr } = await supabase
        .from('fleet_art_queue')
        .update({
          status: 'pending',
          attempts: 0,
          last_error: '',
          lease_expires_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', jobId);
      if (retryErr) throw retryErr;
      await loadQueue();
    } catch (err: any) {
      setError(err?.message || 'No se pudo reencolar el archivo para reintento.');
    } finally {
      setRetryingId('');
    }
  }, [loadQueue, retryingId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const todayKey = todayGuayaquilKey();
    const nowMs = Date.now();
    const scoped = scope === 'pending' ? pendingRows : scope === 'printed' ? printedRows : rows;

    return scoped
      .filter((row) => {
        if (onlyToday) {
          const effDate = row.status === 'printed' && row.printed_at
            ? (toLocalDateKey(row.printed_at) || row.queue_date)
            : (row.queue_date || toLocalDateKey(row.detected_at));
          if (effDate && effDate !== todayKey) return false;
        }
        if (materialFilter !== 'all' && row.material_code !== materialFilter) return false;
        if (advisorFilter !== 'all' && row.advisor_name !== advisorFilter) return false;
        if (designerFilter !== 'all' && cleanDesignerName(row.designer_name) !== designerFilter) return false;
        if (urgencyFilter !== 'all') {
          const w = computeWaitingInfo(row, nowMs);
          if (urgencyFilter === 'urgent' && !row.is_urgent) return false;
          if (urgencyFilter === 'wait_2h' && w.minutes < 120) return false;
          if (urgencyFilter === 'wait_24h' && w.minutes < 1440) return false;
        }
        if (!q) return true;
        const haystack = [
          row.file_name,
          row.job_title,
          row.order_code,
          row.customer_name,
          row.payment_status,
          row.material_code,
          row.material_label,
          row.advisor_name,
          row.designer_name,
          row.source_hostname,
          row.printed_folder,
          row.delivery_time_text,
          ...(row.preflight_warnings || []),
          ...(row.finish_tags || []),
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        if (sortBy === 'priority') {
          const urgDiff = Number(Boolean(b.is_urgent)) - Number(Boolean(a.is_urgent));
          if (urgDiff !== 0) return urgDiff;
          if (scope === 'printed') {
            return Date.parse(b.printed_at || b.detected_at) - Date.parse(a.printed_at || a.detected_at);
          }
          return Date.parse(a.detected_at) - Date.parse(b.detected_at);
        }
        if (sortBy === 'oldest') return Date.parse(a.detected_at) - Date.parse(b.detected_at);
        if (sortBy === 'sqm') return Number(b.total_sqm || 0) - Number(a.total_sqm || 0);
        if (sortBy === 'heaviest') return Number(b.file_size_bytes || 0) - Number(a.file_size_bytes || 0);
        if (sortBy === 'material') return (a.material_label || 'zzz').localeCompare(b.material_label || 'zzz', 'es');
        if (sortBy === 'advisor') return (a.advisor_name || 'zzz').localeCompare(b.advisor_name || 'zzz', 'es');
        if (sortBy === 'designer') {
          return (cleanDesignerName(a.designer_name) || 'zzz').localeCompare(
            cleanDesignerName(b.designer_name) || 'zzz',
            'es',
          );
        }
        return Date.parse(b.printed_at || b.detected_at) - Date.parse(a.printed_at || a.detected_at);
      });
  }, [rows, pendingRows, printedRows, scope, onlyToday, materialFilter, advisorFilter, designerFilter, urgencyFilter, search, sortBy]);

  const nestingPlans = useMemo(
    () => computeRollNestingPlan(pendingRows, { rollWidthsByMaterial: rollWidths }),
    [pendingRows, rollWidths],
  );
  const duplicatesInfo = useMemo(
    () => detectPotentialDuplicates(rows, { windowHours: 48 }),
    [rows],
  );
  const bucketSummary = useMemo(() => summarizeArtBucket(filtered), [filtered]);

  const grouped = useMemo(() => {
    if (groupBy === 'none') return [{ label: '', items: filtered }];
    const nowMs = Date.now();
    const map = new Map<string, ArtQueueRow[]>();
    for (const item of filtered) {
      let key = 'Todos';
      if (groupBy === 'material') {
        key = item.material_label || item.material_code?.toUpperCase() || 'Sin especificar';
      } else if (groupBy === 'advisor') {
        key = item.advisor_name ? `Asesor: ${item.advisor_name}` : 'Sin asesor';
      } else if (groupBy === 'designer') {
        const cleaned = cleanDesignerName(item.designer_name);
        key = cleaned ? `Diseño: ${cleaned}` : 'Sin diseñador';
      } else if (groupBy === 'urgency') {
        const w = computeWaitingInfo(item, nowMs);
        key = item.status === 'printed'
          ? 'Ya impresos (7 días)'
          : item.is_urgent
            ? 'URGENTES'
            : w.level === 'overdue'
              ? 'Rezagados (+24h)'
              : w.level === 'critical' || w.level === 'attention'
                ? 'Con demora (+2h)'
                : 'Cola normal';
      } else if (groupBy === 'date') {
        key = item.status === 'printed'
          ? `Impreso ${(item.printed_at || item.queue_date || '').slice(0, 10)}`
          : `Cola ${item.queue_date || item.detected_at.slice(0, 10)}`;
      }
      const list = map.get(key) || [];
      list.push(item);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([label, items]) => ({ label, items }));
  }, [filtered, groupBy]);

  const renderInkBar = (item: ArtQueueRow) => {
    const est = item.tiff_meta?.inkEstimate;
    if (!est || !(Number(est.totalMl) > 0)) return null;
    const ch = est.channelsMl || {};
    const c = Math.max(0, Number(ch.c || 0));
    const m = Math.max(0, Number(ch.m || 0));
    const y = Math.max(0, Number(ch.y || 0));
    const k = Math.max(0, Number(ch.k || 0));
    const sum = c + m + y + k;
    return (
      <div className="vc-art-ink-wrap">
        {sum > 0 && (
          <div className="vc-art-ink-bar" aria-label="Distribución de tinta CMYK">
            {c > 0 && <span className="vc-art-ink-c" style={{ width: `${(c / sum) * 100}%` }} title={`Cyan: ${c.toFixed(1)} ml`} />}
            {m > 0 && <span className="vc-art-ink-m" style={{ width: `${(m / sum) * 100}%` }} title={`Magenta: ${m.toFixed(1)} ml`} />}
            {y > 0 && <span className="vc-art-ink-y" style={{ width: `${(y / sum) * 100}%` }} title={`Yellow: ${y.toFixed(1)} ml`} />}
            {k > 0 && <span className="vc-art-ink-k" style={{ width: `${(k / sum) * 100}%` }} title={`Black: ${k.toFixed(1)} ml`} />}
          </div>
        )}
        <span className="vc-art-ink-caption">
          💧 ~{Number(est.totalMl).toFixed(1)} ml
          {est.mlPerSqm ? ` (${Number(est.mlPerSqm).toFixed(2)} ml/m²)` : ''}
          {sum > 0 && est.coveragePct !== undefined ? '' : ''}
        </span>
      </div>
    );
  };

  const getSignedUrl = (item: ArtQueueRow) =>
    item.thumb_path ? thumbUrls[item.thumb_path] || signedCacheRef.current.get(item.thumb_path) || '' : '';

  const renderThumbBox = (item: ArtQueueRow, compact = false) => {
    const signedUrl = getSignedUrl(item);
    const badge = statusBadgeMeta(item.status);
    if (!signedUrl) {
      return compact ? (
        <div className="vc-pr-art-table-thumb" title={item.last_error || badge.label}>
          <FileImage size={16} aria-hidden="true" />
        </div>
      ) : (
        <div className="vc-pr-art-thumb-placeholder">
          <FileImage size={26} aria-hidden="true" />
          <span>{badge.label}</span>
        </div>
      );
    }

    const onImgError = () => {
      if (!item.thumb_path || thumbErrorRetriedRef.current.has(item.thumb_path)) return;
      thumbErrorRetriedRef.current.add(item.thumb_path);
      void signSingleThumb(item.thumb_path, true);
    };

    if (compact) {
      return (
        <button
          type="button"
          className="vc-pr-art-table-thumb"
          onClick={() => setZoomItem({ row: item, url: signedUrl })}
          title="Ampliar miniatura WebP"
        >
          <img src={signedUrl} alt={item.job_title || item.file_name} loading="lazy" onError={onImgError} />
        </button>
      );
    }

    return (
      <button
        type="button"
        className="vc-pr-art-thumb-btn"
        onClick={() => setZoomItem({ row: item, url: signedUrl })}
        title="Ampliar miniatura WebP"
      >
        <img src={signedUrl} alt={item.job_title || item.file_name} loading="lazy" onError={onImgError} />
        <span className="vc-pr-art-zoom-badge">
          <Maximize2 size={12} aria-hidden="true" />
        </span>
      </button>
    );
  };

  return (
    <div className="vc-pr-art-panel">
      {(urgentAlerts.length > 0 || notifications.length > 0) && (
        <section className="vc-pr-art-alerts" aria-label="Alertas de cola e impresiones">
          <div className="vc-pr-art-alerts-head">
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <Bell size={15} aria-hidden="true" />
              <span>
                {urgentAlerts.length} urgentes o con demora · {notifications.length} avisos nuevos
              </span>
            </strong>
            <div className="vc-pr-art-alerts-actions">
              {notifications.length > 0 && (
                <button
                  type="button"
                  className="vc-pr-glass-btn"
                  onClick={() => void handleMarkNotificationsRead()}
                >
                  Marcar avisos leídos
                </button>
              )}
              <button
                type="button"
                className="vc-pr-glass-btn"
                aria-expanded={!alertsCollapsed}
                onClick={() => {
                  const next = !alertsCollapsed;
                  setAlertsCollapsed(next);
                  try {
                    window.localStorage.setItem('vc_suite_art_alerts_collapsed', next ? '1' : '0');
                  } catch {
                    // Ignore storage errors
                  }
                }}
              >
                {alertsCollapsed ? 'Expandir ▸' : 'Minimizar ▾'}
              </button>
            </div>
          </div>
          {!alertsCollapsed && (
            <div className="vc-pr-art-alerts-list">
              {urgentAlerts.slice(0, 5).map((u) => {
                const wait = computeWaitingInfo(u, Date.now());
                return (
                  <span key={u.id} className="vc-pr-art-alert-chip">
                    <AlertTriangle size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />
                    {u.is_urgent ? 'URGENTE' : `Esperando ${wait.label}`}: {u.job_title || u.file_name}
                    {u.advisor_name ? ` (${u.advisor_name})` : ''}
                  </span>
                );
              })}
              {notifications.slice(0, 4).map((n) => (
                <span key={n.id} className="vc-pr-art-alert-chip">
                  {n.title} · {n.message}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="vc-pr-glass-card">
        <div className="vc-pr-card-head">
          <div className="vc-pr-card-title-row">
            <span className="vc-pr-card-icon" aria-hidden="true">
              <FileImage size={18} />
            </span>
            <div>
              <h3>Cola de Artes e Historial Semanal (WebP)</h3>
              <small>
                {pendingRows.length} pendientes en raíz · {printedRows.length} impresos (últimos 7 días)
              </small>
            </div>
          </div>

          <button
            type="button"
            className="vc-pr-glass-btn"
            onClick={() => void loadQueue()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'vc-pr-spin-slow' : ''} aria-hidden="true" />
            <span>{loading ? 'Actualizando…' : 'Actualizar'}</span>
          </button>
        </div>

        <div className="vc-art-summary-strip" aria-label="Resumen en vista de Cola de Artes">
          <div className="vc-art-summary-card">
            <span>Artes en vista</span>
            <strong>{bucketSummary.count}</strong>
            <small>
              {bucketSummary.urgentCount > 0 ? `${bucketSummary.urgentCount} urgente(s)` : `${bucketSummary.pendingCount} pend. · ${bucketSummary.printedCount} imp.`}
            </small>
          </div>
          <div className="vc-art-summary-card">
            <span>Copias totales</span>
            <strong>{bucketSummary.totalCopies}V</strong>
            <small>{scope === 'printed' ? 'Últimos 7 días' : 'En cola filtrada'}</small>
          </div>
          <div className="vc-art-summary-card">
            <span>Área estimada</span>
            <strong>{bucketSummary.totalSqm.toFixed(2)} m²</strong>
            <small>{bucketSummary.totalInkMl > 0 ? `💧 ~${bucketSummary.totalInkMl.toFixed(0)} ml tinta CMYK` : 'Cálculo directo WebP'}</small>
          </div>
          <div className="vc-art-summary-card">
            <span>Por material (clic filtra)</span>
            <div className="vc-art-mat-stacked-bar">
              {bucketSummary.byMaterial.slice(0, 6).map((mat) => (
                <button
                  key={mat.code}
                  type="button"
                  className="vc-art-mat-seg"
                  style={{ width: `${Math.max(8, mat.pctSqm)}%`, background: mat.color }}
                  title={`${mat.label}: ${mat.count} trab. · ${mat.sqm} m²`}
                  onClick={() => setMaterialFilter((cur) => (cur.toUpperCase() === mat.code ? 'all' : mat.code))}
                />
              ))}
            </div>
            <div className="vc-art-mat-chips">
              {bucketSummary.byMaterial.slice(0, 4).map((mat) => (
                <button
                  key={mat.code}
                  type="button"
                  className={`vc-art-mat-chip ${materialFilter.toUpperCase() === mat.code ? 'is-active' : ''}`}
                  onClick={() => setMaterialFilter((cur) => (cur.toUpperCase() === mat.code ? 'all' : mat.code))}
                >
                  <span className="vc-art-mat-dot" style={{ background: mat.color }} />
                  <span>{mat.code}: {mat.count} · {mat.sqm}m²</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="vc-pr-art-scope-bar">
          <div className="vc-pr-art-segmented" role="tablist" aria-label="Alcance de Cola de Artes">
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'pending'}
              className={`vc-pr-art-seg-btn ${scope === 'pending' ? 'is-active' : ''}`}
              onClick={() => setScope('pending')}
            >
              Pendientes ({pendingRows.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'printed'}
              className={`vc-pr-art-seg-btn ${scope === 'printed' ? 'is-active' : ''}`}
              onClick={() => setScope('printed')}
            >
              Impresos 7 días ({printedRows.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scope === 'all'}
              className={`vc-pr-art-seg-btn ${scope === 'all' ? 'is-active' : ''}`}
              onClick={() => setScope('all')}
            >
              Todos ({rows.length})
            </button>
          </div>

          <div className="vc-pr-art-segmented" role="group" aria-label="Modo de visualización">
            <button
              type="button"
              className={`vc-pr-art-seg-btn ${viewMode === 'cards' ? 'is-active' : ''}`}
              onClick={() => persistViewMode('cards')}
            >
              <LayoutGrid size={13} aria-hidden="true" /> Tarjetas
            </button>
            <button
              type="button"
              className={`vc-pr-art-seg-btn ${viewMode === 'list' ? 'is-active' : ''}`}
              onClick={() => persistViewMode('list')}
            >
              <List size={13} aria-hidden="true" /> Lista
            </button>
            <button
              type="button"
              className={`vc-pr-art-seg-btn ${viewMode === 'table' ? 'is-active' : ''}`}
              onClick={() => persistViewMode('table')}
            >
              <Table2 size={13} aria-hidden="true" /> Tabla
            </button>
            <button
              type="button"
              className={`vc-pr-art-seg-btn ${viewMode === 'icons' ? 'is-active' : ''}`}
              onClick={() => persistViewMode('icons')}
            >
              <Grid2x2 size={13} aria-hidden="true" /> Iconos
            </button>
            <button
              type="button"
              className={`vc-pr-art-seg-btn ${viewMode === 'calendar' ? 'is-active' : ''}`}
              onClick={() => persistViewMode('calendar')}
            >
              <Calendar size={13} aria-hidden="true" /> Calendario
            </button>
            <button
              type="button"
              className={`vc-pr-art-seg-btn ${viewMode === 'kanban' ? 'is-active' : ''}`}
              onClick={() => persistViewMode('kanban')}
            >
              <Columns3 size={13} aria-hidden="true" /> Kanban
            </button>
          </div>
        </div>

        <div className="vc-ops-box">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Layers size={15} aria-hidden="true" />
              <strong style={{ fontSize: 13 }}>Asistente de Rollos, Stock CMYK y Duplicados 48h</strong>
              {duplicatesInfo.alerts.length > 0 && (
                <span className="vc-pr-art-tag is-overdue">⚠ {duplicatesInfo.alerts.length} posible(s) duplicado(s)</span>
              )}
            </div>
            <button type="button" className="vc-pr-glass-btn" onClick={() => setOpsOpen((v) => !v)}>
              {opsOpen ? 'Ocultar asistente' : 'Abrir asistente'}
            </button>
          </div>

          {opsOpen && (
            <div style={{ marginTop: 12 }}>
              <div className="vc-ops-tabs">
                <button type="button" className={`vc-pr-art-seg-btn ${opsTab === 'nesting' ? 'is-active' : ''}`} onClick={() => setOpsTab('nesting')}>
                  Rollos y Aprovechamiento ({nestingPlans.length})
                </button>
                <button type="button" className={`vc-pr-art-seg-btn ${opsTab === 'stock' ? 'is-active' : ''}`} onClick={() => setOpsTab('stock')}>
                  Stock y Costos CMYK
                </button>
                <button type="button" className={`vc-pr-art-seg-btn ${opsTab === 'duplicates' ? 'is-active' : ''}`} onClick={() => setOpsTab('duplicates')}>
                  Duplicados 48h ({duplicatesInfo.alerts.length})
                </button>
              </div>

              {opsTab === 'nesting' && (
                <div className="vc-ops-nesting-grid">
                  {nestingPlans.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 12.5, color: '#94a3b8' }}>Sin artes pendientes con medidas válidas para anidar en rollo.</p>
                  ) : nestingPlans.map((p) => (
                    <div key={p.itemKey} className="vc-ops-nesting-card">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>{p.code} ({p.count} trab. · {p.copies}V)</strong>
                        <select
                          className="vc-pr-art-select"
                          aria-label={`Ancho rollo ${p.code}`}
                          value={Math.round(p.rollWidthCm)}
                          onChange={(e) => setRollWidths((prev) => ({ ...prev, [p.itemKey]: Number(e.target.value) }))}
                        >
                          {[152, 160, 180, 220, 320].map((wCm) => (
                            <option key={wCm} value={wCm}>Rollo {(wCm / 100).toFixed(2)} m</option>
                          ))}
                        </select>
                      </div>
                      <div style={{ fontSize: 12, color: '#cbd5e1', display: 'flex', flexWrap: 'wrap', gap: '4px 10px' }}>
                        <span>Lineal: <strong>{p.linearMeters.toFixed(2)} m</strong></span>
                        <span>Área: <strong>{p.artSqm.toFixed(2)} m²</strong></span>
                        <span>Aprovechamiento: <strong>{p.efficiencyPct}%</strong></span>
                      </div>
                      {p.oversizedItems.length > 0 && (
                        <small style={{ color: '#fbbf24' }}>
                          ⚠ {p.oversizedItems.length} archivo(s) superan {(p.rollWidthCm / 100).toFixed(2)} m
                        </small>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {opsTab === 'stock' && (
                <FleetConsumablesAndCostPanel
                  organizationId={organizationId}
                  branchId={branchId}
                  mode="workshop"
                  onStockChange={setStockMap}
                />
              )}

              {opsTab === 'duplicates' && (
                <div style={{ display: 'grid', gap: 8 }}>
                  {duplicatesInfo.alerts.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 12.5, color: '#94a3b8' }}>Sin duplicados detectados en las últimas 48h.</p>
                  ) : duplicatesInfo.alerts.map((al, idx) => (
                    <div key={idx} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.35)', fontSize: 12.5 }}>
                      <span>
                        <strong>{al.pendingItem.job_title || al.pendingItem.file_name}</strong> · {al.reason}
                      </span>
                      <span className="vc-pr-art-tag is-overdue">Revisar antes de reimprimir</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="vc-pr-art-filters">
          <div className="vc-pr-printer-search vc-pr-art-search">
            <Search size={14} className="vc-pr-printer-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="vc-pr-printer-search-input"
              placeholder="Buscar trabajo, material, acabado, carpeta, asesor…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="vc-pr-art-select"
            aria-label="Ordenar cola de artes"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
          >
            <option value="priority">Urgentes y espera</option>
            <option value="oldest">Más tiempo esperando</option>
            <option value="newest">Más reciente primero</option>
            <option value="sqm">Área (m²): mayor</option>
            <option value="heaviest">Peso: mayor primero</option>
            <option value="material">Material (A-Z)</option>
            <option value="advisor">Asesor (A-Z)</option>
            <option value="designer">Diseñador (A-Z)</option>
          </select>

          <select
            className="vc-pr-art-select"
            aria-label="Agrupar artes"
            value={groupBy}
            onChange={(e) => setGroupBy(e.target.value as GroupMode)}
          >
            <option value="none">Sin agrupar</option>
            <option value="material">Agrupar: Material</option>
            <option value="advisor">Agrupar: Asesor</option>
            <option value="designer">Agrupar: Diseñador</option>
            <option value="urgency">Agrupar: Urgencia</option>
            <option value="date">Agrupar: Día</option>
          </select>

          <select
            className="vc-pr-art-select"
            aria-label="Filtrar por urgencia"
            value={urgencyFilter}
            onChange={(e) => setUrgencyFilter(e.target.value as UrgencyFilter)}
          >
            <option value="all">Toda prioridad</option>
            <option value="urgent">Solo urgentes</option>
            <option value="wait_2h">Esperando +2h</option>
            <option value="wait_24h">Rezagados +24h</option>
          </select>

          <select
            className="vc-pr-art-select"
            aria-label="Filtrar por material"
            value={materialFilter}
            onChange={(e) => setMaterialFilter(e.target.value)}
          >
            <option value="all">Material: Todos</option>
            {materials.map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>

          <select
            className="vc-pr-art-select"
            aria-label="Filtrar por asesor"
            value={advisorFilter}
            onChange={(e) => setAdvisorFilter(e.target.value)}
          >
            <option value="all">Asesor: Todos</option>
            {advisors.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <select
            className="vc-pr-art-select"
            aria-label="Filtrar por diseñador"
            value={designerFilter}
            onChange={(e) => setDesignerFilter(e.target.value)}
          >
            <option value="all">Diseñador: Todos</option>
            {designers.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>

          <label className="vc-pr-art-check-label">
            <input
              type="checkbox"
              checked={onlyToday}
              onChange={(e) => setOnlyToday(e.target.checked)}
            />
            <span>Solo hoy</span>
          </label>
        </div>

        {error && (
          <p className="vc-pr-art-error" role="alert">
            {error}
          </p>
        )}

        {!loading && filtered.length === 0 ? (
          <div className="vc-pr-art-empty">
            <Sparkles size={24} aria-hidden="true" />
            <p>
              {scope === 'printed'
                ? 'No hay trabajos impresos en los últimos 7 días que coincidan con los filtros.'
                : rows.length === 0
                  ? 'Sin archivos pendientes en New Artes Finales en este momento.'
                  : 'Ningún archivo coincide con los filtros actuales.'}
            </p>
          </div>
        ) : viewMode === 'calendar' ? (
          <div className="vc-art-cal-shell">
            <div className="vc-art-cal-toolbar">
              <div className="vc-art-cal-nav-group">
                <button type="button" className="vc-pr-glass-btn" onClick={() => setCalAnchorDate(todayGuayaquilKey())}>Hoy</button>
                <button
                  type="button"
                  className="vc-pr-glass-btn"
                  aria-label="Periodo anterior"
                  onClick={() => setCalAnchorDate((d) => (calMode === 'month' ? shiftMonthDateKey(d, -1) : addDaysDateKey(d, calMode === 'day' ? -1 : -7)))}
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className="vc-pr-glass-btn"
                  aria-label="Periodo siguiente"
                  onClick={() => setCalAnchorDate((d) => (calMode === 'month' ? shiftMonthDateKey(d, 1) : addDaysDateKey(d, calMode === 'day' ? 1 : 7)))}
                >
                  <ChevronRight size={14} />
                </button>
                <strong style={{ fontSize: 13 }}>{formatCalendarRangeLabel(calAnchorDate, calMode)}</strong>
              </div>
              <div className="vc-art-cal-right-controls">
                <div className="vc-pr-art-segmented">
                  {([['day', 'Diaria'], ['week', 'Semanal'], ['month', 'Mensual']] as [CalMode, string][]).map(([mVal, mLbl]) => (
                    <button key={mVal} type="button" className={`vc-pr-art-seg-btn ${calMode === mVal ? 'is-active' : ''}`} onClick={() => setCalMode(mVal)}>
                      {mLbl}
                    </button>
                  ))}
                </div>
                <select className="vc-pr-art-select" aria-label="Eje calendario" value={calAxis} onChange={(e) => setCalAxis(e.target.value as CalAxis)}>
                  <option value="smart">Entrega / Programado</option>
                  <option value="arrival">Llegada</option>
                  <option value="printed">Hora impresa</option>
                </select>
              </div>
            </div>

            {(() => {
              const todayKey = todayGuayaquilKey();
              const resolved = filtered.map((it) => resolveArtCalendarEvent(it, { timeAxis: calAxis, todayKey }));
              const nowParts = new Date();
              const nowMinutes = nowParts.getHours() * 60 + nowParts.getMinutes();

              const renderPeriodBar = (periodItems: ArtQueueRow[], labelPrefix: string) => {
                const pSum = summarizeArtBucket(periodItems);
                return (
                  <div className="vc-art-cal-period-summary">
                    <strong>
                      {labelPrefix}: {pSum.count} trab. · {pSum.totalCopies}V · {pSum.totalSqm.toFixed(2)} m²
                      {pSum.totalInkMl > 0 ? ` · 💧 ~${Math.round(pSum.totalInkMl)}ml` : ''}
                    </strong>
                    {pSum.byMaterial.slice(0, 5).map((m) => (
                      <span key={m.code} className="vc-pr-art-tag">
                        {m.code}: {m.count} ({m.sqm.toFixed(2)} m²)
                      </span>
                    ))}
                  </div>
                );
              };

              if (calMode === 'month') {
                const cells = buildMonthDates(calAnchorDate);
                const cellSet = new Set(cells.filter((c) => c.isCurrentMonth).map((c) => c.dateKey));
                const monthItems = resolved.filter((ev) => cellSet.has(ev.dateKey) || (ev.pinnedDateKey && cellSet.has(ev.pinnedDateKey))).map((e) => e.item);
                return (
                  <>
                    {renderPeriodBar(monthItems, 'Mes visible')}
                    <div className="vc-art-cal-grid-wrap">
                      <div className="vc-art-cal-month-dow-row">
                        {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((dName) => (
                          <div key={dName} className="vc-art-cal-month-dow">{dName}</div>
                        ))}
                      </div>
                      <div className="vc-art-cal-month-grid">
                        {cells.map((cell) => {
                          const dayEvs = resolved.filter((ev) => ev.dateKey === cell.dateKey || ev.pinnedDateKey === cell.dateKey);
                          const daySqm = dayEvs.reduce((s, e) => s + computeItemSqm(e.item), 0);
                          return (
                            <div key={cell.dateKey} className={`vc-art-cal-month-cell ${cell.isCurrentMonth ? '' : 'is-outside'} ${cell.isToday ? 'is-today' : ''}`}>
                              <button type="button" className="vc-art-cal-month-cell-head" onClick={() => { setCalAnchorDate(cell.dateKey); setCalMode('day'); }}>
                                <span>{cell.dayNum} {cell.dayNum === 1 ? cell.monthShort : ''}</span>
                                {dayEvs.length > 0 && <span style={{ fontSize: 10, color: '#0ea5e9' }}>{dayEvs.length} · {daySqm.toFixed(1)}m²</span>}
                              </button>
                              {dayEvs.slice(0, 3).map((ev) => {
                                const thumb = getSignedUrl(ev.item);
                                return (
                                  <button
                                    key={ev.item.id}
                                    type="button"
                                    className="vc-art-cal-month-chip"
                                    style={{ borderLeftColor: getMaterialColor(ev.item.material_code) }}
                                    onClick={() => {
                                      if (thumb) setZoomItem({ row: ev.item, url: thumb });
                                    }}
                                  >
                                    {thumb && <img src={thumb} alt="" className="vc-art-cal-thumb" style={{ width: 16, height: 16 }} loading="lazy" />}
                                    <span style={{ color: '#0ea5e9', fontWeight: 700 }}>{formatMinutesHHMM(ev.startMin)}</span>
                                    <span>{ev.item.job_title || ev.item.file_name}</span>
                                  </button>
                                );
                              })}
                              {dayEvs.length > 3 && (
                                <button type="button" className="vc-pr-glass-btn" style={{ fontSize: 10.5, padding: '2px 6px' }} onClick={() => { setCalAnchorDate(cell.dateKey); setCalMode('day'); }}>
                                  +{dayEvs.length - 3} más
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </>
                );
              }

              const days = calMode === 'day'
                ? [{ dateKey: calAnchorDate, label: formatCalendarRangeLabel(calAnchorDate, 'day'), isToday: calAnchorDate === todayKey }]
                : buildWeekDates(calAnchorDate);
              const visibleDaySet = new Set(days.map((d) => d.dateKey));
              const periodItems = resolved
                .filter((ev) => visibleDaySet.has(ev.dateKey) || (ev.pinnedDateKey && visibleDaySet.has(ev.pinnedDateKey)))
                .map((e) => e.item);
              const hours = Array.from({ length: 14 }, (_, idx) => idx + 7);
              const pxPerHour = 58;
              const colTemplate = calMode === 'day' ? '56px minmax(0, 1fr)' : '56px repeat(7, minmax(150px, 1fr))';
              const showNowLine = nowMinutes >= 7 * 60 && nowMinutes <= 21 * 60;
              const nowTopPx = ((nowMinutes - 7 * 60) / 60) * pxPerHour;
              return (
                <>
                  {renderPeriodBar(periodItems, calMode === 'day' ? 'Día visible' : 'Semana visible')}
                  <div className="vc-art-cal-grid-wrap">
                    <div className="vc-art-cal-header-row" style={{ gridTemplateColumns: colTemplate }}>
                      <div className="vc-art-cal-gutter-head" style={{ padding: 7 }}>Hora</div>
                      {days.map((d) => {
                        const dItems = resolved
                          .filter((ev) => ev.dateKey === d.dateKey || ev.pinnedDateKey === d.dateKey)
                          .map((e) => e.item);
                        const dSqm = dItems.reduce((s, it) => s + computeItemSqm(it), 0);
                        return (
                          <button
                            key={d.dateKey}
                            type="button"
                            className={`vc-art-cal-day-head ${d.isToday ? 'is-today' : ''}`}
                            onClick={() => { setCalAnchorDate(d.dateKey); setCalMode('day'); }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
                              <strong>{d.label}</strong>
                              <span style={{ fontSize: 10.5, opacity: 0.78 }}>
                                {dItems.length > 0 ? `${dItems.length} · ${dSqm.toFixed(1)}m²` : 'Libre'}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="vc-art-cal-body-grid" style={{ gridTemplateColumns: colTemplate }}>
                      <div className="vc-art-cal-hours-col" style={{ height: hours.length * pxPerHour }}>
                        {hours.map((h) => (
                          <div key={h} className="vc-art-cal-hour-label" style={{ height: pxPerHour }}>{String(h).padStart(2, '0')}:00</div>
                        ))}
                      </div>
                      {days.map((d) => {
                        const dayEvs = layoutOverlappingEvents(
                          resolved.filter((ev) => !ev.allDay && (ev.dateKey === d.dateKey || ev.pinnedDateKey === d.dateKey)),
                        );
                        return (
                          <div key={d.dateKey} className="vc-art-cal-day-col" style={{ height: hours.length * pxPerHour }}>
                            {d.isToday && showNowLine && (
                              <div className="vc-art-cal-now-line" style={{ top: nowTopPx }} title="Hora actual" />
                            )}
                            {hours.map((h) => (
                              <div
                                key={h}
                                className="vc-art-cal-hour-slot"
                                style={{ height: pxPerHour }}
                                onDragOver={(ev) => { ev.preventDefault(); ev.currentTarget.classList.add('is-drop-target'); }}
                                onDragLeave={(ev) => ev.currentTarget.classList.remove('is-drop-target')}
                                onDrop={(ev) => {
                                  ev.preventDefault();
                                  ev.currentTarget.classList.remove('is-drop-target');
                                  const targetKey = ev.dataTransfer.getData('text/plain') || draggedArtKey;
                                  const match = filtered.find((r) => resolveArtItemKey(r) === targetKey);
                                  setDraggedArtKey('');
                                  if (!match) return;
                                  const [yy, mm, dd] = d.dateKey.split('-').map(Number);
                                  const iso = new Date(yy, (mm || 1) - 1, dd || 1, h, 0, 0).toISOString();
                                  void handleUpdateArtSchedule(match, { scheduled_start_at: iso });
                                }}
                              />
                            ))}
                            {dayEvs.map((ev) => {
                              const topPx = Math.max(0, ((ev.startMin - 7 * 60) / 60) * pxPerHour);
                              const heightPx = Math.max(58, (ev.durationMin / 60) * pxPerHour - 2);
                              const colPct = 100 / ev.totalCols;
                              const ik = resolveArtItemKey(ev.item);
                              const thumb = getSignedUrl(ev.item);
                              const matColor = getMaterialColor(ev.item.material_code);
                              return (
                                <article
                                  key={ev.item.id}
                                  draggable
                                  onDragStart={(dragEv) => { setDraggedArtKey(ik); dragEv.dataTransfer.setData('text/plain', ik); }}
                                  onClick={() => { if (thumb) setZoomItem({ row: ev.item, url: thumb }); }}
                                  className={`vc-art-cal-event ${ev.item.status === 'printed' ? 'is-printed' : ''} ${ev.item.is_urgent && ev.item.status !== 'printed' ? 'is-urgent' : ''}`}
                                  style={{
                                    top: topPx,
                                    height: heightPx,
                                    left: `calc(${(ev.col * colPct).toFixed(2)}% + 2px)`,
                                    width: `calc(${colPct.toFixed(2)}% - 4px)`,
                                    borderLeftColor: matColor,
                                  }}
                                  title={`${ev.item.file_name} (Arrastra para reprogramar hora)`}
                                >
                                  <div className="vc-art-cal-event-head">
                                    {thumb && <img src={thumb} alt="" className="vc-art-cal-thumb" loading="lazy" />}
                                    <div style={{ minWidth: 0, display: 'grid' }}>
                                      <strong>{ev.item.job_title || ev.item.file_name}</strong>
                                      <small>{formatMinutesHHMM(ev.startMin)} · {computeItemSqm(ev.item).toFixed(2)} m²</small>
                                    </div>
                                  </div>
                                  {heightPx >= 64 && (
                                    <div className="vc-art-cal-event-tags">
                                      {ev.item.material_code && <span className="vc-pr-art-tag is-mat">{ev.item.material_code.toUpperCase()}</span>}
                                      {ev.item.advisor_name && <span className="vc-pr-art-tag">{ev.item.advisor_name}</span>}
                                    </div>
                                  )}
                                </article>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              );
            })()}
          </div>
        ) : viewMode === 'kanban' ? (
          <div className="vc-art-kanban-shell">
            <div className="vc-art-kanban-toolbar">
              <div className="vc-art-cal-nav-group">
                <select className="vc-pr-art-select" aria-label="Agrupación Kanban" value={kanbanGroup} onChange={(e) => setKanbanGroup(e.target.value as KanbanGroupMode)}>
                  <option value="status">Tablero por Estado (Sincronizado en Nube)</option>
                  <option value="material">Tablero por Material</option>
                  <option value="advisor">Tablero por Asesor</option>
                  <option value="designer">Tablero por Diseñador</option>
                </select>
                <span style={{ fontSize: 12, color: '#94a3b8' }}>
                  {kanbanGroup === 'status' ? 'Arrastra tarjetas entre columnas; se sincroniza con Visual Corp Control.' : ''}
                </span>
              </div>
            </div>
            <div className="vc-art-kanban-board">
              {buildKanbanColumns(filtered, { groupBy: kanbanGroup, localOverrides: kanbanOverrides }).map((col) => (
                <section
                  key={col.key}
                  className="vc-art-kanban-col"
                  onDragOver={(ev) => {
                    if (kanbanGroup !== 'status') return;
                    ev.preventDefault();
                    ev.currentTarget.classList.add('is-dragover');
                  }}
                  onDragLeave={(ev) => ev.currentTarget.classList.remove('is-dragover')}
                  onDrop={(ev) => {
                    ev.currentTarget.classList.remove('is-dragover');
                    if (kanbanGroup !== 'status') return;
                    ev.preventDefault();
                    const key = ev.dataTransfer.getData('text/plain') || draggedArtKey;
                    setDraggedArtKey('');
                    const match = filtered.find((r) => resolveArtItemKey(r) === key);
                    if (!match) return;
                    setKanbanOverrides((prev) => ({ ...prev, [key]: col.key }));
                    void handleUpdateArtSchedule(match, { kanban_column: col.key });
                  }}
                >
                  <header className="vc-art-kanban-col-head" style={{ borderTopColor: col.color }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <strong style={{ fontSize: 12.5 }}>{col.title}</strong>
                      <span className="vc-pr-art-tag">{col.items.length}</span>
                    </div>
                    <small style={{ color: '#94a3b8', fontSize: 11 }}>{col.totalSqm.toFixed(2)} m² · {col.totalCopies}V</small>
                  </header>
                  <div className="vc-art-kanban-col-body">
                    {col.items.length === 0 ? (
                      <div className="vc-art-kanban-empty">
                        Suelta aquí un arte o sin elementos.
                      </div>
                    ) : col.items.map((item) => {
                      const ik = resolveArtItemKey(item);
                      const costInfo = computeJobProductionCost(item, { stockMap });
                      const thumb = getSignedUrl(item);
                      return (
                        <article
                          key={item.id}
                          draggable={kanbanGroup === 'status'}
                          onDragStart={(ev) => { setDraggedArtKey(ik); ev.dataTransfer.setData('text/plain', ik); }}
                          className={`vc-art-kanban-card ${item.is_urgent && item.status !== 'printed' ? 'is-urgent' : ''}`}
                          style={{ borderLeftColor: getMaterialColor(item.material_code) }}
                        >
                          <div className="vc-art-kanban-card-top">
                            {thumb && (
                              <img
                                src={thumb}
                                alt={item.job_title || item.file_name}
                                className="vc-art-kanban-thumb"
                                loading="lazy"
                                onClick={() => setZoomItem({ row: item, url: thumb })}
                              />
                            )}
                            <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 3 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'flex-start' }}>
                                <strong
                                  style={{ fontSize: 12.5, cursor: thumb ? 'pointer' : 'default', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                                  onClick={() => { if (thumb) setZoomItem({ row: item, url: thumb }); }}
                                >
                                  {item.job_title || item.file_name}
                                </strong>
                                {item.material_code && <span className="vc-pr-art-tag is-mat">{item.material_code.toUpperCase()}</span>}
                              </div>
                              <small style={{ color: '#94a3b8', fontSize: 11 }}>
                                {item.width_cm && item.height_cm ? `${item.width_cm}×${item.height_cm} cm · ` : ''}{item.copies || 1}V · {item.advisor_name || 'Sin asesor'}
                              </small>
                            </div>
                          </div>
                          {costInfo.hasConfiguredCosts && costInfo.totalCost > 0 && (
                            <span className="vc-pr-art-tag is-printed" style={{ alignSelf: 'flex-start' }}>
                              Costo ~${costInfo.totalCost.toFixed(2)}{costInfo.marginUsd !== null ? ` · Margen ${costInfo.marginUsd >= 0 ? '+' : ''}$${costInfo.marginUsd.toFixed(2)}` : ''}
                            </span>
                          )}
                          {item.status === 'printed' && (
                            <button type="button" className="vc-pr-glass-btn" style={{ fontSize: 11, padding: '3px 8px' }} onClick={() => void handleNotifyReady(item)}>
                              <MessageCircle size={12} aria-hidden="true" /> Avisar listo
                            </button>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.label || 'all'} className="vc-pr-art-group">
              {group.label && (
                <h4 className="vc-pr-art-group-title">
                  {group.label} ({group.items.length})
                </h4>
              )}

              {viewMode === 'list' && (
                <div className="vc-art-list">
                  {group.items.map((item) => {
                    const wait = computeWaitingInfo(item, Date.now());
                    const needsRetry = !item.thumb_path || item.status === 'failed';
                    const designer = cleanDesignerName(item.designer_name, item.source_hostname) || '—';
                    return (
                      <article
                        key={item.id}
                        className={`vc-art-list-row ${item.is_urgent && item.status !== 'printed' ? 'is-urgent' : ''}`}
                      >
                        {renderThumbBox(item, true)}
                        <div style={{ minWidth: 0, display: 'grid', gap: 3 }}>
                          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                            <strong style={{ fontSize: 13 }}>{item.job_title || item.file_name}</strong>
                            {item.order_code && <span className="vc-pr-art-tag is-pos-order">#{item.order_code}</span>}
                            {item.material_code && <span className="vc-pr-art-tag is-mat">{item.material_code.toUpperCase().replace(/_/g, ' ')}</span>}
                            {item.status === 'printed' ? (
                              <span className="vc-pr-art-tag is-printed">Impreso {formatArrivalTime(item.printed_at || item.detected_at)}</span>
                            ) : item.is_urgent ? (
                              <span className="vc-pr-art-tag is-urgent">URGENTE · {wait.label}</span>
                            ) : (
                              <span className="vc-pr-art-tag">Espera {wait.label || 'ahora'}</span>
                            )}
                          </div>
                          <small className="vc-pr-art-filename">
                            {[
                              item.customer_name || null,
                              item.width_cm && item.height_cm ? `${item.width_cm}×${item.height_cm} cm (${item.copies || 1}V)` : null,
                              item.total_sqm ? `${item.total_sqm} m²` : null,
                              item.advisor_name ? `Asesor: ${item.advisor_name}` : null,
                              `Diseño: ${designer}`,
                            ].filter(Boolean).join(' · ')}
                          </small>
                        </div>
                        <div style={{ minWidth: 120 }}>{renderInkBar(item)}</div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {item.status === 'printed' && (
                            <button type="button" className="vc-pr-glass-btn" style={{ minHeight: 32, padding: '0 9px', fontSize: 11.5 }} onClick={() => void handleNotifyReady(item)}>
                              <MessageCircle size={12} aria-hidden="true" /> Avisar
                            </button>
                          )}
                          {needsRetry && (
                            <button type="button" className="vc-pr-glass-btn" style={{ minHeight: 32, padding: '0 9px', fontSize: 11.5 }} disabled={retryingId === item.id} onClick={() => void handleRetryJob(item.id)}>
                              Regenerar
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}

              {viewMode === 'table' && (
                <div className="table-wrap">
                  <table className="vc-pr-art-table">
                    <thead>
                      <tr>
                        <th>Miniatura</th>
                        <th>Trabajo</th>
                        <th>Material y medidas</th>
                        <th>Asesor / Diseño</th>
                        <th>Estado / Espera</th>
                        <th>Acción</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((item) => {
                        const wait = computeWaitingInfo(item, Date.now());
                        const needsRetry = !item.thumb_path || item.status === 'failed';
                        return (
                          <tr key={item.id}>
                            <td>{renderThumbBox(item, true)}</td>
                            <td>
                              <strong>{item.job_title || item.file_name}</strong>
                              <div className="vc-pr-art-filename">
                                {[
                                  item.order_code ? `#${item.order_code}` : null,
                                  item.customer_name || null,
                                  item.file_name,
                                  formatFileSizeMb(item.file_size_bytes),
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            </td>
                            <td>
                              <div>{item.material_label || item.material_code?.toUpperCase() || 'Sin especificar'}</div>
                              <small style={{ color: '#94a3b8' }}>
                                {item.width_cm && item.height_cm ? `${item.width_cm}×${item.height_cm} cm (${item.copies || 1}V)` : 'Sin medida'}
                                {item.total_sqm ? ` · ${item.total_sqm} m²` : ''}
                              </small>
                            </td>
                            <td>
                              <div>{item.advisor_name || 'Sin asesor'}</div>
                              <small style={{ color: '#94a3b8' }}>{cleanDesignerName(item.designer_name, item.source_hostname) || '—'}</small>
                            </td>
                            <td>
                              {item.status === 'printed' ? (
                                <span className="vc-pr-art-tag is-printed">
                                  Impreso {formatArrivalTime(item.printed_at || item.detected_at)}
                                  {item.printed_folder ? ` · ${item.printed_folder}` : ''}
                                </span>
                              ) : item.is_urgent ? (
                                <span className="vc-pr-art-tag is-urgent">URGENTE · {wait.label}</span>
                              ) : (
                                <span className={`vc-pr-art-tag ${wait.level === 'overdue' ? 'is-urgent' : wait.level === 'critical' ? 'is-overdue' : ''}`}>
                                  Esperando {wait.label || 'ahora'}
                                </span>
                              )}
                            </td>
                            <td>
                              {needsRetry && (
                                <button
                                  type="button"
                                  className="vc-pr-glass-btn"
                                  disabled={retryingId === item.id}
                                  onClick={() => void handleRetryJob(item.id)}
                                >
                                  Regenerar
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {viewMode === 'icons' && (
                <div className="vc-pr-art-icons">
                  {group.items.map((item) => {
                    const wait = computeWaitingInfo(item, Date.now());
                    return (
                      <article
                        key={item.id}
                        className={`vc-pr-art-icon-tile ${item.is_urgent && item.status !== 'printed' ? 'is-urgent' : ''}`}
                      >
                        <div className="vc-pr-art-thumb-wrap">{renderThumbBox(item, false)}</div>
                        <h4 className="vc-pr-art-filename" style={{ color: '#f8fafc', fontSize: 12.5 }} title={item.file_name}>
                          {item.job_title || item.file_name}
                        </h4>
                        <small className="vc-pr-art-filename">
                          {[
                            item.order_code ? `#${item.order_code}` : null,
                            item.material_code ? item.material_code.toUpperCase().replace(/_/g, ' ') : null,
                            item.width_cm && item.height_cm ? `${item.width_cm}×${item.height_cm}` : null,
                            item.advisor_name || null,
                            item.status === 'printed' ? 'Impreso' : item.is_urgent ? 'URG' : wait.label,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </article>
                    );
                  })}
                </div>
              )}

              {viewMode === 'cards' && (
                <div className="vc-pr-art-grid">
                  {group.items.map((item) => {
                    const badge = statusBadgeMeta(item.status);
                    const wait = computeWaitingInfo(item, Date.now());
                    const sizeText =
                      item.width_cm && item.height_cm
                        ? `${item.width_cm}×${item.height_cm} cm`
                        : 'Sin medida';
                    const canRetry = !item.thumb_path || item.status === 'failed';

                    return (
                      <article
                        key={item.id}
                        className={`vc-pr-art-card ${item.is_urgent && item.status !== 'printed' ? 'is-urgent' : ''} ${item.status === 'printed' ? 'is-printed' : ''}`}
                      >
                        <div className="vc-pr-art-thumb-wrap">
                          {renderThumbBox(item, false)}
                          <span className={`vc-pr-art-status ${badge.className}`}>{badge.label}</span>
                        </div>

                        <div className="vc-pr-art-body">
                          <h4 title={item.file_name}>{item.job_title || item.file_name}</h4>
                          <small className="vc-pr-art-filename" title={item.file_name}>
                            {item.file_name}
                          </small>

                          {renderInkBar(item)}

                          <div className="vc-pr-art-tags">
                            {item.status === 'printed' ? (
                              <span className="vc-pr-art-tag is-printed">
                                Impreso{item.printed_folder ? ` · ${item.printed_folder}` : ''}
                              </span>
                            ) : item.is_urgent ? (
                              <span className="vc-pr-art-tag is-urgent">URGENTE</span>
                            ) : wait.level === 'overdue' ? (
                              <span className="vc-pr-art-tag is-urgent">Rezagado · {wait.label}</span>
                            ) : wait.level === 'critical' || wait.level === 'attention' ? (
                              <span className="vc-pr-art-tag is-overdue">Esperando {wait.label}</span>
                            ) : null}

                            {item.order_code && (
                              <button
                                type="button"
                                className="vc-pr-art-tag is-pos-order"
                                title="Clic para copiar código de orden POS"
                                onClick={() => void navigator.clipboard?.writeText?.(item.order_code || '')}
                              >
                                #{item.order_code}
                              </button>
                            )}
                            {item.customer_name && (
                              <span className="vc-pr-art-tag">Cliente: {item.customer_name}</span>
                            )}
                            {item.payment_status === 'paid' && (
                              <span className="vc-pr-art-tag is-printed">POS Pagado</span>
                            )}
                            {item.payment_status === 'partial' && (
                              <span className="vc-pr-art-tag is-overdue">
                                Abono · Debe ${Number(item.sale_balance || 0).toFixed(2)}
                              </span>
                            )}
                            {item.payment_status === 'unpaid' && (
                              <span className="vc-pr-art-tag is-urgent">
                                Sin abono · ${Number(item.sale_balance || 0).toFixed(2)}
                              </span>
                            )}
                            {item.material_code && (
                              <span className="vc-pr-art-tag is-mat">
                                {item.material_code.toUpperCase().replace(/_/g, ' ')}
                                {item.material_label ? ` · ${item.material_label}` : ''}
                              </span>
                            )}
                            <span className="vc-pr-art-tag">{sizeText}</span>
                            <span className="vc-pr-art-tag">{item.copies || 1}V</span>
                            {item.total_sqm ? <span className="vc-pr-art-tag">{item.total_sqm} m²</span> : null}
                            <span className="vc-pr-art-tag">{formatFileSizeMb(item.file_size_bytes)}</span>
                            {item.delivery_time_text && (
                              <span className="vc-pr-art-tag is-time">Entrega {item.delivery_time_text}</span>
                            )}
                            {item.finish_tags.slice(0, 3).map((ft) => (
                              <span key={ft} className="vc-pr-art-tag is-finish">
                                {ft}
                              </span>
                            ))}
                            {(item.preflight_warnings || []).slice(0, 3).map((warn) => (
                              <span key={warn} className="vc-pr-art-tag is-overdue">
                                ⚠ {warn}
                              </span>
                            ))}
                            {item.tiff_meta?.inkEstimate?.totalMl ? (
                              <span className="vc-pr-art-tag">
                                💧 ~{Number(item.tiff_meta.inkEstimate.totalMl).toFixed(0)} ml CMYK
                              </span>
                            ) : null}
                            {item.status !== 'printed' && duplicatesInfo.byItemKey[resolveArtItemKey(item)] && (
                              <span className="vc-pr-art-tag is-overdue">
                                ⚠ Posible duplicado 48h
                              </span>
                            )}
                            {(() => {
                              const cInfo = computeJobProductionCost(item, { stockMap });
                              if (!cInfo.hasConfiguredCosts || cInfo.totalCost <= 0) return null;
                              return (
                                <span className="vc-pr-art-tag is-printed">
                                  Costo ~${cInfo.totalCost.toFixed(2)}
                                  {cInfo.marginUsd !== null ? ` · Margen ${cInfo.marginUsd >= 0 ? '+' : ''}$${cInfo.marginUsd.toFixed(2)}` : ''}
                                </span>
                              );
                            })()}
                          </div>

                          <div className="vc-pr-art-meta">
                            <span>
                              <User size={12} aria-hidden="true" /> Asesor: {item.advisor_name || 'Sin asignar'}
                            </span>
                            <span>
                              Diseño: {cleanDesignerName(item.designer_name, item.source_hostname) || 'Sin tag'}
                            </span>
                            <span>
                              {item.status === 'printed'
                                ? `Impreso ${formatArrivalTime(item.printed_at || item.detected_at)}`
                                : `Llegó ${formatArrivalTime(item.detected_at)}`}
                              {item.worker_hostname ? ` · WebP: ${item.worker_hostname}` : ''}
                            </span>
                            {item.status === 'printed' && (
                              <button
                                type="button"
                                className="vc-pr-glass-btn"
                                style={{ fontSize: 11.5, padding: '4px 9px' }}
                                onClick={() => void handleNotifyReady(item)}
                              >
                                <MessageCircle size={12} aria-hidden="true" /> Avisar listo
                              </button>
                            )}
                            {item.customer_phone && buildWhatsAppUrl(item.customer_phone, item) && (
                              <a
                                href={buildWhatsAppUrl(item.customer_phone, item)}
                                target="_blank"
                                rel="noreferrer"
                                className="vc-pr-glass-btn"
                                style={{ textDecoration: 'none', fontSize: 11.5, padding: '4px 9px' }}
                              >
                                WhatsApp cliente
                              </a>
                            )}
                          </div>

                          {canRetry && (
                            <div className="vc-pr-art-failed-row">
                              {item.last_error && (
                                <small className="vc-pr-art-failed-reason" title={item.last_error}>
                                  {item.last_error}
                                </small>
                              )}
                              <button
                                type="button"
                                className="vc-pr-glass-btn vc-pr-art-retry-btn"
                                disabled={retryingId === item.id}
                                onClick={() => void handleRetryJob(item.id)}
                              >
                                <RefreshCw size={12} className={retryingId === item.id ? 'vc-pr-spin-slow' : ''} aria-hidden="true" />
                                <span>{retryingId === item.id ? 'Reencolando…' : 'Regenerar miniatura'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          ))
        )}
      </section>

      {zoomItem && (
        <div
          className="vc-pr-art-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`Vista previa de ${zoomItem.row.file_name}`}
          onClick={() => setZoomItem(null)}
        >
          <div className="vc-pr-art-lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="vc-pr-art-lightbox-head">
              <div>
                <strong>{zoomItem.row.job_title || zoomItem.row.file_name}</strong>
                <small>
                  {zoomItem.row.order_code ? `#${zoomItem.row.order_code} · ` : ''}
                  {zoomItem.row.customer_name ? `Cliente: ${zoomItem.row.customer_name} · ` : ''}
                  {zoomItem.row.file_name} · {formatFileSizeMb(zoomItem.row.file_size_bytes)} ·{' '}
                  {zoomItem.row.advisor_name || 'Sin asesor'}
                  {zoomItem.row.printed_folder ? ` · Carpeta: ${zoomItem.row.printed_folder}` : ''}
                </small>
              </div>
              <button
                type="button"
                className="vc-pr-glass-btn"
                onClick={() => setZoomItem(null)}
                aria-label="Cerrar vista previa"
              >
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <img src={zoomItem.url} alt={zoomItem.row.file_name} className="vc-pr-art-lightbox-img" />
          </div>
        </div>
      )}
    </div>
  );
}

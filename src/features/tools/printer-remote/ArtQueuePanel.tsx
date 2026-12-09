import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  FileImage,
  Grid2x2,
  LayoutGrid,
  Maximize2,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  User,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabaseClient';
import { getMemoryCache, invalidateMemoryCache, setMemoryCache } from '../../../lib/memoryCache';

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
  organizationId?: string;
  branchId?: string;
}

type ScopeMode = 'pending' | 'printed' | 'all';
type ViewMode = 'cards' | 'table' | 'icons';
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

export function ArtQueuePanel({ organizationId, branchId }: ArtQueuePanelProps) {
  const cacheKey = `art-queue-v2:${organizationId || 'all'}:${branchId || 'all'}`;
  const [rows, setRows] = useState<ArtQueueRow[]>(() => getMemoryCache<ArtQueueRow[]>(cacheKey) || []);
  const [notifications, setNotifications] = useState<ArtNotificationRow[]>([]);
  const [loading, setLoading] = useState(() => !getMemoryCache<ArtQueueRow[]>(cacheKey));
  const [error, setError] = useState('');

  const [scope, setScope] = useState<ScopeMode>('pending');
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = window.localStorage.getItem('vc_suite_art_view_mode');
      return saved === 'table' || saved === 'icons' ? saved : 'cards';
    } catch {
      return 'cards';
    }
  });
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
        .from('fleet_art_queue')
        .select(
          'id,organization_id,branch_id,queue_date,share_key,file_key,file_name,file_ext,file_size_bytes,detected_at,printed_at,printed_folder,material_code,material_label,job_title,width_cm,height_cm,copies,total_sqm,advisor_name,designer_name,source_hostname,is_urgent,delivery_time_text,finish_tags,status,thumb_path,worker_hostname,last_error,order_code,sale_id,customer_name,customer_phone,payment_status,sale_total,sale_paid,sale_balance,preflight_warnings',
        )
        .or(`status.in.(pending,processing,ready,failed),and(status.eq.printed,printed_at.gte.${cutoff7dIso})`)
        .order('is_urgent', { ascending: false })
        .order('detected_at', { ascending: false })
        .limit(250);

      if (organizationId) query = query.eq('organization_id', organizationId);
      if (branchId) query = query.eq('branch_id', branchId);

      let notifQuery = supabase
        .from('fleet_art_notifications')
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
    () => [...new Set(rows.map((r) => r.designer_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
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
        if (onlyToday && row.queue_date !== todayKey) return false;
        if (materialFilter !== 'all' && row.material_code !== materialFilter) return false;
        if (advisorFilter !== 'all' && row.advisor_name !== advisorFilter) return false;
        if (designerFilter !== 'all' && row.designer_name !== designerFilter) return false;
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
        if (sortBy === 'designer') return (a.designer_name || 'zzz').localeCompare(b.designer_name || 'zzz', 'es');
        return Date.parse(b.printed_at || b.detected_at) - Date.parse(a.printed_at || a.detected_at);
      });
  }, [rows, pendingRows, printedRows, scope, onlyToday, materialFilter, advisorFilter, designerFilter, urgencyFilter, search, sortBy]);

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
        key = item.designer_name ? `Diseño: ${item.designer_name}` : 'Sin diseñador';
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
          </div>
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

          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#cbd5e1' }}>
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
        ) : (
          grouped.map((group) => (
            <div key={group.label || 'all'} className="vc-pr-art-group">
              {group.label && (
                <h4 className="vc-pr-art-group-title">
                  {group.label} ({group.items.length})
                </h4>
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
                              <small style={{ color: '#94a3b8' }}>{item.designer_name || item.source_hostname || '—'}</small>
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
                          </div>

                          <div className="vc-pr-art-meta">
                            <span>
                              <User size={12} aria-hidden="true" /> Asesor: {item.advisor_name || 'Sin asignar'}
                            </span>
                            <span>
                              Diseño: {item.designer_name || item.source_hostname || 'Sin tag'}
                            </span>
                            <span>
                              {item.status === 'printed'
                                ? `Impreso ${formatArrivalTime(item.printed_at || item.detected_at)}`
                                : `Llegó ${formatArrivalTime(item.detected_at)}`}
                              {item.worker_hostname ? ` · WebP: ${item.worker_hostname}` : ''}
                            </span>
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

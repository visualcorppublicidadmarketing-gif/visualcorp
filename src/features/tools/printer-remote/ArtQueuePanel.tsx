import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FileImage,
  Maximize2,
  RefreshCw,
  Search,
  Sparkles,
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
  status: 'pending' | 'processing' | 'ready' | 'failed' | 'archived';
  thumb_path: string | null;
  worker_hostname: string;
  last_error: string;
}

interface ArtQueuePanelProps {
  organizationId?: string;
  branchId?: string;
}

function formatFileSizeMb(bytes: number): string {
  const num = Number(bytes || 0);
  if (!Number.isFinite(num) || num <= 0) return '—';
  if (num < 1024 * 1024) return `${Math.max(1, Math.round(num / 1024))} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function formatArrivalTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Intl.DateTimeFormat('es-EC', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Guayaquil',
  }).format(new Date(ms));
}

function statusBadgeMeta(status: ArtQueueRow['status']): { label: string; className: string } {
  switch (status) {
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
  const cacheKey = `art-queue:${organizationId || 'all'}:${branchId || 'all'}`;
  const [rows, setRows] = useState<ArtQueueRow[]>(() => getMemoryCache<ArtQueueRow[]>(cacheKey) || []);
  const [loading, setLoading] = useState(() => !getMemoryCache<ArtQueueRow[]>(cacheKey));
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [materialFilter, setMaterialFilter] = useState('all');
  const [advisorFilter, setAdvisorFilter] = useState('all');
  const [designerFilter, setDesignerFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'newest' | 'heaviest'>('newest');
  const [thumbUrls, setThumbUrls] = useState<Record<string, string>>({});
  const [retryingId, setRetryingId] = useState<string>('');
  const [zoomItem, setZoomItem] = useState<{ row: ArtQueueRow; url: string } | null>(null);
  const signedCacheRef = useRef<Map<string, string>>(new Map());

  const hydrateThumbs = useCallback(async (items: ArtQueueRow[]) => {
    if (!supabase) return;
    const missing = items.filter(
      (item) => item.thumb_path && !signedCacheRef.current.has(item.thumb_path),
    );
    if (!missing.length) return;

    const updates: Record<string, string> = {};
    await Promise.all(
      missing.slice(0, 24).map(async (item) => {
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
      let query = supabase
        .from('fleet_art_queue')
        .select(
          'id,organization_id,branch_id,queue_date,share_key,file_key,file_name,file_ext,file_size_bytes,detected_at,material_code,material_label,job_title,width_cm,height_cm,copies,total_sqm,advisor_name,designer_name,source_hostname,status,thumb_path,worker_hostname,last_error',
        )
        .neq('status', 'archived')
        .order('detected_at', { ascending: false })
        .limit(120);

      if (organizationId) query = query.eq('organization_id', organizationId);
      if (branchId) query = query.eq('branch_id', branchId);

      const { data, error: queryError } = await query;
      if (queryError) throw queryError;
      const list = Array.isArray(data) ? (data as ArtQueueRow[]) : [];
      setMemoryCache(cacheKey, list, 60_000);
      setRows(list);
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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'fleet_art_queue' },
        () => {
          void loadQueue();
        },
      )
      .subscribe();
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [branchId, loadQueue]);

  const advisors = useMemo(
    () => [...new Set(rows.map((r) => r.advisor_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [rows],
  );
  const designers = useMemo(
    () => [...new Set(rows.map((r) => r.designer_name).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [rows],
  );
  const materials = useMemo(
    () => [...new Set(rows.map((r) => r.material_code).filter(Boolean))].sort(),
    [rows],
  );

  const handleRetryJob = useCallback(async (jobId: string) => {
    if (!supabase || !jobId || retryingId) return;
    setRetryingId(jobId);
    setError('');
    invalidateMemoryCache('art-queue:');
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
    return rows
      .filter((row) => {
        if (materialFilter !== 'all' && row.material_code !== materialFilter) return false;
        if (advisorFilter !== 'all' && row.advisor_name !== advisorFilter) return false;
        if (designerFilter !== 'all' && row.designer_name !== designerFilter) return false;
        if (!q) return true;
        const haystack = `${row.file_name} ${row.job_title} ${row.material_code} ${row.material_label} ${row.advisor_name} ${row.designer_name} ${row.source_hostname}`.toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => {
        if (sortBy === 'heaviest') {
          return Number(b.file_size_bytes || 0) - Number(a.file_size_bytes || 0);
        }
        return Date.parse(b.detected_at) - Date.parse(a.detected_at);
      });
  }, [rows, search, materialFilter, advisorFilter, designerFilter, sortBy]);

  return (
    <div className="vc-pr-art-panel">
      <section className="vc-pr-glass-card">
        <div className="vc-pr-card-head">
          <div className="vc-pr-card-title-row">
            <span className="vc-pr-card-icon" aria-hidden="true">
              <FileImage size={18} />
            </span>
            <div>
              <h3>Cola de Artes Finales (WebP en tiempo real)</h3>
              <small>
                {rows.length} {rows.length === 1 ? 'trabajo activo hoy' : 'trabajos activos hoy'} · Vista rápida con caché diaria y etiquetas automáticas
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

        <div className="vc-pr-art-filters">
          <div className="vc-pr-printer-search vc-pr-art-search">
            <Search size={14} className="vc-pr-printer-search-icon" aria-hidden="true" />
            <input
              type="search"
              className="vc-pr-printer-search-input"
              placeholder="Buscar trabajo, archivo, medida, asesor, diseñador…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="vc-pr-art-select"
            aria-label="Filtrar por material"
            value={materialFilter}
            onChange={(e) => setMaterialFilter(e.target.value)}
          >
            <option value="all">Material: Todos</option>
            {materials.map((code) => (
              <option key={code} value={code}>
                {code.toUpperCase()}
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

          <select
            className="vc-pr-art-select"
            aria-label="Ordenar cola de artes"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value === 'heaviest' ? 'heaviest' : 'newest')}
          >
            <option value="newest">Más reciente primero</option>
            <option value="heaviest">Más pesado primero</option>
          </select>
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
              {rows.length === 0
                ? 'Sin archivos pendientes en New Artes Finales en este momento.'
                : 'Ningún archivo coincide con los filtros actuales.'}
            </p>
          </div>
        ) : (
          <div className="vc-pr-art-grid">
            {filtered.map((item) => {
              const signedUrl = item.thumb_path
                ? thumbUrls[item.thumb_path] || signedCacheRef.current.get(item.thumb_path) || ''
                : '';
              const badge = statusBadgeMeta(item.status);
              const sizeText =
                item.width_cm && item.height_cm
                  ? `${item.width_cm}×${item.height_cm} cm`
                  : 'Sin medida';

              return (
                <article key={item.id} className="vc-pr-art-card">
                  <div className="vc-pr-art-thumb-wrap">
                    {signedUrl ? (
                      <button
                        type="button"
                        className="vc-pr-art-thumb-btn"
                        onClick={() => setZoomItem({ row: item, url: signedUrl })}
                        title="Ampliar miniatura WebP"
                      >
                        <img
                          src={signedUrl}
                          alt={item.job_title || item.file_name}
                          loading="lazy"
                        />
                        <span className="vc-pr-art-zoom-badge">
                          <Maximize2 size={12} aria-hidden="true" />
                        </span>
                      </button>
                    ) : (
                      <div className="vc-pr-art-thumb-placeholder">
                        <FileImage size={26} aria-hidden="true" />
                        <span>{badge.label}</span>
                      </div>
                    )}
                    <span className={`vc-pr-art-status ${badge.className}`}>{badge.label}</span>
                  </div>

                  <div className="vc-pr-art-body">
                    <h4 title={item.file_name}>{item.job_title || item.file_name}</h4>
                    <small className="vc-pr-art-filename" title={item.file_name}>
                      {item.file_name}
                    </small>

                    <div className="vc-pr-art-tags">
                      {item.material_code && (
                        <span className="vc-pr-art-tag is-mat">
                          {item.material_code.toUpperCase()}
                        </span>
                      )}
                      <span className="vc-pr-art-tag">{sizeText}</span>
                      <span className="vc-pr-art-tag">{item.copies || 1}V</span>
                      <span className="vc-pr-art-tag">{formatFileSizeMb(item.file_size_bytes)}</span>
                    </div>

                    <div className="vc-pr-art-meta">
                      <span>
                        <User size={12} aria-hidden="true" /> Asesor: {item.advisor_name || 'Sin asignar'}
                      </span>
                      <span>
                        Diseño: {item.designer_name || item.source_hostname || 'Sin tag'}
                      </span>
                      <span>
                        Llegó {formatArrivalTime(item.detected_at)}
                        {item.worker_hostname ? ` · WebP: ${item.worker_hostname}` : ''}
                      </span>
                    </div>

                    {item.status === 'failed' && (
                      <div className="vc-pr-art-failed-row">
                        <small className="vc-pr-art-failed-reason" title={item.last_error || 'Error al generar miniatura WebP'}>
                          {item.last_error || 'No se pudo leer este archivo en el primer intento.'}
                        </small>
                        <button
                          type="button"
                          className="vc-pr-glass-btn vc-pr-art-retry-btn"
                          disabled={retryingId === item.id}
                          onClick={() => void handleRetryJob(item.id)}
                        >
                          <RefreshCw size={12} className={retryingId === item.id ? 'vc-pr-spin-slow' : ''} aria-hidden="true" />
                          <span>{retryingId === item.id ? 'Reencolando…' : 'Reintentar'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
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
                  {zoomItem.row.file_name} · {formatFileSizeMb(zoomItem.row.file_size_bytes)} ·{' '}
                  {zoomItem.row.advisor_name || 'Sin asesor'}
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

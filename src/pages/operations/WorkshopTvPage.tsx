import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  FolderOpen,
  HardDrive,
  Maximize2,
  MessageSquare,
  Minimize2,
  Monitor,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import './workshop-tv.css';

interface BranchRow {
  id: string;
  name: string;
  code: string;
}

interface DeviceRow {
  id: string;
  display_name: string;
  status: string;
  last_seen_at: string | null;
}

interface TelemetryRow {
  device_id: string;
  hostname: string;
  lan_ip: string | null;
  tailscale_ip: string | null;
  tailscale_online: boolean;
  cpu_percent: number;
  ram_percent: number;
  ram_used_mb: number;
  ram_total_mb: number;
  disk_free_gb: number | null;
  disk_total_gb: number | null;
  disk_free_percent: number | null;
  bridge_version: string | null;
  mounted_drives: Array<{ letter?: string; uncPath?: string; status?: string }> | null;
  updated_at: string;
}

interface MessageRow {
  id: string;
  sender_type: 'staff' | 'device';
  sender_name: string;
  priority: 'normal' | 'urgent';
  body: string;
  created_at: string;
}

interface HotFolderRow {
  id: string;
  device_id: string;
  folder_label: string;
  file_name: string;
  file_ext: string;
  file_size_bytes: number;
  detected_order_code: string | null;
  status: 'detected' | 'printing' | 'done' | 'dismissed';
  created_at: string;
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString('es-EC', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatShortTime(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function WorkshopTvPage() {
  const { organizationId, hasPermission } = useAuth();
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [branchId, setBranchId] = useState('');
  const [devices, setDevices] = useState<DeviceRow[]>([]);
  const [telemetry, setTelemetry] = useState<TelemetryRow[]>([]);
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [hotfolders, setHotfolders] = useState<HotFolderRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [clockText, setClockText] = useState(() => formatClock(new Date()));
  const [isFullscreen, setIsFullscreen] = useState(false);

  const viewableBranches = useMemo(
    () => branches.filter((b) => hasPermission('printer_remote', 'view', b.id)),
    [branches, hasPermission],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockText(formatClock(new Date()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    if (!supabase || !organizationId) return;
    let cancelled = false;
    supabase
      .from('branches')
      .select('id,name,code')
      .eq('organization_id', organizationId)
      .order('name', { ascending: true })
      .then(({ data }) => {
        if (cancelled || !Array.isArray(data)) return;
        const rows = data as BranchRow[];
        setBranches(rows);
        const preferred = rows.find((b) => hasPermission('printer_remote', 'view', b.id)) || rows[0];
        if (preferred) {
          setBranchId((curr) => (rows.some((r) => r.id === curr) ? curr : preferred.id));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [hasPermission, organizationId]);

  const loadSnapshot = useCallback(async () => {
    if (!supabase || !organizationId || !branchId) return;
    if (!hasPermission('printer_remote', 'view', branchId)) return;
    setLoading(true);
    try {
      const [devRes, telRes, msgRes, hfRes] = await Promise.all([
        supabase
          .from('printer_controller_devices')
          .select('id,display_name,status,last_seen_at')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .eq('device_type', 'windows_bridge')
          .eq('status', 'active')
          .order('display_name', { ascending: true }),
        supabase
          .from('fleet_device_telemetry')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId),
        supabase
          .from('fleet_messages')
          .select('id,sender_type,sender_name,priority,body,created_at')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false })
          .limit(10),
        supabase
          .from('fleet_hotfolder_events')
          .select('id,device_id,folder_label,file_name,file_ext,file_size_bytes,detected_order_code,status,created_at')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .neq('status', 'dismissed')
          .order('created_at', { ascending: false })
          .limit(12),
      ]);

      setDevices((devRes.data || []) as DeviceRow[]);
      setTelemetry((telRes.data || []) as TelemetryRow[]);
      setMessages((msgRes.data || []) as MessageRow[]);
      setHotfolders((hfRes.data || []) as HotFolderRow[]);
    } finally {
      setLoading(false);
    }
  }, [branchId, hasPermission, organizationId]);

  useEffect(() => {
    void loadSnapshot();
    const timer = window.setInterval(() => {
      void loadSnapshot();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [loadSnapshot]);

  const telemetryByDevice = useMemo(() => {
    const map = new Map<string, TelemetryRow>();
    for (const row of telemetry) map.set(row.device_id, row);
    return map;
  }, [telemetry]);

  const deviceNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of devices) map.set(d.id, d.display_name);
    return map;
  }, [devices]);

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on browsers without user gesture support
    }
  }

  return (
    <div className="vc-tv-shell">
      <header className="vc-tv-topbar">
        <div className="vc-tv-brand">
          <Link to="/operaciones/herramientas/control-impresora" className="vc-tv-back">
            <ArrowLeft size={16} />
            <span>Panel</span>
          </Link>
          <div className="vc-tv-title-group">
            <h1>Visual Corp · Taller en vivo</h1>
            <p>Estaciones conectadas, discos y cola de producción</p>
          </div>
        </div>

        <div className="vc-tv-controls">
          {viewableBranches.length > 0 && (
            <select
              aria-label="Sucursal"
              className="vc-tv-select"
              value={branchId}
              onChange={(e) => setBranchId(e.target.value)}
            >
              {viewableBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          )}
          <div className="vc-tv-clock" aria-label="Hora local">
            {clockText}
          </div>
          <button
            type="button"
            className="vc-tv-btn"
            onClick={() => void loadSnapshot()}
            disabled={loading}
            title="Actualizar ahora"
          >
            <RefreshCw size={15} className={loading ? 'is-spin' : ''} />
            <span>Actualizar</span>
          </button>
          <button type="button" className="vc-tv-btn is-accent" onClick={() => void toggleFullscreen()}>
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
            <span>{isFullscreen ? 'Salir pantalla' : 'Pantalla completa'}</span>
          </button>
        </div>
      </header>

      <main className="vc-tv-layout">
        <section className="vc-tv-panel" aria-label="Estaciones activas">
          <div className="vc-tv-panel-head">
            <div className="vc-tv-panel-title">
              <Activity size={18} />
              <h2>Estaciones Windows</h2>
            </div>
            <span className="vc-tv-count">{devices.length} activas</span>
          </div>

          <div className="vc-tv-station-grid">
            {devices.map((dev) => {
              const tel = telemetryByDevice.get(dev.id);
              const fresh = Boolean(
                tel?.updated_at && Date.now() - new Date(tel.updated_at).getTime() < 3 * 60_000,
              );
              const lowDisk = typeof tel?.disk_free_percent === 'number' && tel.disk_free_percent < 15;
              const drives = Array.isArray(tel?.mounted_drives) ? tel.mounted_drives : [];
              return (
                <article key={dev.id} className={`vc-tv-station ${fresh ? 'is-online' : ''} ${lowDisk ? 'is-warn' : ''}`}>
                  <div className="vc-tv-station-head">
                    <div className="vc-tv-station-name">
                      <Monitor size={17} />
                      <strong>{dev.display_name}</strong>
                    </div>
                    <span className={`vc-tv-pill ${fresh ? 'is-green' : 'is-muted'}`}>
                      {tel ? (fresh ? 'En línea' : 'Sin señal') : 'Pendiente v2.10+'}
                    </span>
                  </div>

                  <div className="vc-tv-net-row">
                    <span>LAN: {tel?.lan_ip || tel?.hostname || '—'}</span>
                    <span className={tel?.tailscale_online ? 'is-cyan' : ''}>
                      Tailscale: {tel?.tailscale_ip || (tel?.tailscale_online ? 'OK' : 'Offline')}
                    </span>
                  </div>

                  {tel ? (
                    <div className="vc-tv-metrics">
                      <div className="vc-tv-metric">
                        <span>CPU</span>
                        <strong>{tel.cpu_percent}%</strong>
                      </div>
                      <div className="vc-tv-metric">
                        <span>RAM</span>
                        <strong>{tel.ram_percent}%</strong>
                      </div>
                      <div className="vc-tv-metric">
                        <span>Disco C:</span>
                        <strong className={lowDisk ? 'is-danger-text' : ''}>
                          {typeof tel.disk_free_gb === 'number'
                            ? `${tel.disk_free_gb} GB (${tel.disk_free_percent ?? '—'}%)`
                            : '—'}
                        </strong>
                      </div>
                    </div>
                  ) : (
                    <p className="vc-tv-muted">Último contacto: {formatShortTime(dev.last_seen_at)}</p>
                  )}

                  <div className="vc-tv-station-foot">
                    <span>
                      <HardDrive size={13} />{' '}
                      {drives.length ? drives.map((d) => d.letter || '?').join(', ') : 'Sin discos SMB montados'}
                    </span>
                    {tel?.bridge_version && <code>v{tel.bridge_version}</code>}
                  </div>
                </article>
              );
            })}
            {!devices.length && (
              <div className="vc-tv-empty">No hay estaciones Windows activas en esta sucursal.</div>
            )}
          </div>
        </section>

        <div className="vc-tv-side">
          <section className="vc-tv-panel" aria-label="Cola Hot Folders">
            <div className="vc-tv-panel-head">
              <div className="vc-tv-panel-title">
                <FolderOpen size={18} />
                <h2>Hot Folders (Diseño → RIP)</h2>
              </div>
              <span className="vc-tv-count">{hotfolders.length} archivos</span>
            </div>
            <div className="vc-tv-feed">
              {hotfolders.map((hf) => (
                <article key={hf.id} className="vc-tv-feed-item">
                  <div className="vc-tv-feed-top">
                    <strong>{hf.file_name}</strong>
                    <div className="vc-tv-feed-meta">
                      {hf.detected_order_code && <span className="vc-tv-pill is-cyan">{hf.detected_order_code}</span>}
                      <span className={`vc-tv-pill is-${hf.status === 'printing' ? 'cyan' : hf.status === 'done' ? 'green' : 'amber'}`}>
                        {hf.status === 'printing' ? 'Imprimiendo' : hf.status === 'done' ? 'Listo' : 'Nuevo'}
                      </span>
                    </div>
                  </div>
                  <small>
                    {deviceNameById.get(hf.device_id) || 'PC'} · {hf.folder_label} · {formatFileSize(hf.file_size_bytes)} · {formatShortTime(hf.created_at)}
                  </small>
                </article>
              ))}
              {!hotfolders.length && (
                <div className="vc-tv-empty">Sin archivos nuevos en carpetas vigiladas.</div>
              )}
            </div>
          </section>

          <section className="vc-tv-panel" aria-label="Mensajes del taller">
            <div className="vc-tv-panel-head">
              <div className="vc-tv-panel-title">
                <MessageSquare size={18} />
                <h2>Avisos del taller</h2>
              </div>
              <span className="vc-tv-count">{messages.length}</span>
            </div>
            <div className="vc-tv-feed">
              {messages.map((m) => (
                <article key={m.id} className={`vc-tv-feed-item ${m.priority === 'urgent' ? 'is-urgent' : ''}`}>
                  <div className="vc-tv-feed-top">
                    <strong>{m.sender_name}</strong>
                    <div className="vc-tv-feed-meta">
                      {m.priority === 'urgent' && <span className="vc-tv-pill is-red">Urgente</span>}
                      <small>{formatShortTime(m.created_at)}</small>
                    </div>
                  </div>
                  <p>{m.body}</p>
                </article>
              ))}
              {!messages.length && (
                <div className="vc-tv-empty">Sin avisos recientes.</div>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

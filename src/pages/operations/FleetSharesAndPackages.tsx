import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Ban,
  FolderKanban,
  FolderOpen,
  HardDrive,
  Lock,
  MessageSquare,
  Monitor,
  Package,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
} from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog } from '../../components/ui/DialogSystem';
import { supabase } from '../../lib/supabaseClient';

export interface FleetDeviceSummary {
  id: string;
  display_name: string;
  status: 'pending' | 'active' | 'revoked';
  device_type: 'windows_bridge' | 'android_controller';
  last_seen_at: string | null;
}

export interface FleetSharesAndPackagesProps {
  organizationId: string;
  branchId: string;
  windowsDevices: FleetDeviceSummary[];
  canControl: boolean;
  canManage: boolean;
  senderName: string;
}

type ApprovedPackageId =
  | 'powershell7'
  | 'tailscale'
  | 'anydesk'
  | 'parsec'
  | 'raycast'
  | 'rclone'
  | '7zip'
  | 'notepadpp'
  | 'chrome'
  | 'custom_app';

type PackageRequestStatus = 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled';

interface FleetNetworkShareRow {
  id: string;
  organization_id: string;
  branch_id: string;
  host_device_id: string | null;
  name: string;
  share_name: string;
  default_letter: string;
  lan_host: string | null;
  tailscale_host: string | null;
  access_mode: 'ro' | 'rw';
  auto_mount: boolean;
  active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface FleetPackageRequestRow {
  id: string;
  organization_id: string;
  branch_id: string;
  target_device_id: string;
  package_id: ApprovedPackageId;
  custom_app_id: string | null;
  status: PackageRequestStatus;
  result_message: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

interface FleetDeviceTelemetryRow {
  device_id: string;
  organization_id: string;
  branch_id: string;
  hostname: string;
  lan_ip: string | null;
  tailscale_ip: string | null;
  tailscale_online: boolean;
  tailnet_name: string | null;
  cpu_percent: number;
  ram_percent: number;
  ram_used_mb: number;
  ram_total_mb: number;
  disk_free_gb: number | null;
  disk_total_gb: number | null;
  disk_free_percent: number | null;
  uptime_seconds: number;
  bridge_version: string | null;
  mounted_drives: Array<{ letter?: string; uncPath?: string; status?: string }> | null;
  updated_at: string;
}

interface FleetMessageRow {
  id: string;
  organization_id: string;
  branch_id: string;
  sender_type: 'staff' | 'device';
  sender_name: string;
  sender_device_id: string | null;
  target_device_id: string | null;
  priority: 'normal' | 'urgent';
  body: string;
  created_at: string;
}

interface FleetHotFolderEventRow {
  id: string;
  device_id: string;
  folder_label: string;
  file_name: string;
  file_ext: string;
  file_size_bytes: number;
  status: 'detected' | 'printing' | 'done' | 'dismissed';
  created_at: string;
}

interface FleetCustomAppRow {
  id: string;
  name: string;
  version: string;
  download_url: string;
  sha256: string;
  silent_args: string;
  active: boolean;
  created_at: string;
}

const APPROVED_PACKAGES: readonly {
  id: Exclude<ApprovedPackageId, 'custom_app'>;
  name: string;
  wingetId: string;
  category: string;
  description: string;
}[] = [
  { id: 'powershell7', name: 'PowerShell 7', wingetId: 'Microsoft.PowerShell', category: 'Sistema', description: 'Consola moderna Windows.' },
  { id: 'tailscale', name: 'Tailscale VPN', wingetId: 'Tailscale.Tailscale', category: 'Red', description: 'Red cifrada oficina + remoto.' },
  { id: 'anydesk', name: 'AnyDesk', wingetId: 'AnyDesk.AnyDesk', category: 'Remoto', description: 'Soporte remoto ligero.' },
  { id: 'parsec', name: 'Parsec', wingetId: 'Parsec.Parsec', category: 'Remoto', description: 'Control remoto baja latencia.' },
  { id: 'raycast', name: 'Raycast', wingetId: 'Raycast.Raycast', category: 'Productividad', description: 'Lanzador rápido.' },
  { id: 'rclone', name: 'Rclone', wingetId: 'Rclone.Rclone', category: 'Red', description: 'Montaje/sincronización WebDAV.' },
  { id: '7zip', name: '7-Zip', wingetId: '7zip.7zip', category: 'Utilidades', description: 'Compresor de archivos pesados.' },
  { id: 'notepadpp', name: 'Notepad++', wingetId: 'Notepad++.Notepad++', category: 'Utilidades', description: 'Editor rápido de logs.' },
  { id: 'chrome', name: 'Google Chrome', wingetId: 'Google.Chrome', category: 'Navegador', description: 'Navegador para Suite y PWA.' },
];

const DRIVE_LETTERS = Array.from({ length: 22 }, (_, i) => `${String.fromCharCode(69 + i)}:`);
const HOST_PATTERN = /^[A-Za-z0-9._-]{1,120}$/;
const SHARE_PATTERN = /^[A-Za-z0-9._ -]{1,80}(\\[A-Za-z0-9._ -]{1,80})*$/;
const SHA256_PATTERN = /^[a-fA-F0-9]{64}$/;

const STATUS_META: Record<PackageRequestStatus, { label: string; className: string }> = {
  queued: { label: 'En cola', className: 'status-queued' },
  running: { label: 'Instalando', className: 'status-running' },
  succeeded: { label: 'Instalado', className: 'status-succeeded' },
  failed: { label: 'Error', className: 'status-failed' },
  cancelled: { label: 'Cancelado', className: 'is-muted' },
};

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-EC', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function formatUptime(sec: number | null | undefined): string {
  const s = Number(sec || 0);
  if (!Number.isFinite(s) || s <= 0) return '—';
  const hours = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
}

function isFreshTelemetry(updatedAt: string | null | undefined): boolean {
  if (!updatedAt) return false;
  const ts = new Date(updatedAt).getTime();
  return Number.isFinite(ts) && Date.now() - ts < 3 * 60_000;
}

function normalizeHostInput(raw: string): string | null {
  const cleaned = raw.trim().replace(/^\\+/, '').replace(/\\+$/, '');
  return cleaned || null;
}

function normalizeShareInput(raw: string): string {
  return raw.trim().replace(/\//g, '\\').replace(/^\\+/, '').replace(/\\+$/, '');
}

export function FleetSharesAndPackages({
  organizationId,
  branchId,
  windowsDevices,
  canControl,
  canManage,
  senderName,
}: FleetSharesAndPackagesProps) {
  const [shares, setShares] = useState<FleetNetworkShareRow[]>([]);
  const [requests, setRequests] = useState<FleetPackageRequestRow[]>([]);
  const [telemetryRows, setTelemetryRows] = useState<FleetDeviceTelemetryRow[]>([]);
  const [messages, setMessages] = useState<FleetMessageRow[]>([]);
  const [hotfolders, setHotfolders] = useState<FleetHotFolderEventRow[]>([]);
  const [customApps, setCustomApps] = useState<FleetCustomAppRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Form state: SMB Share
  const [shareNameInput, setShareNameInput] = useState('');
  const [sharePathInput, setSharePathInput] = useState('');
  const [defaultLetter, setDefaultLetter] = useState('Z:');
  const [hostDeviceId, setHostDeviceId] = useState('');
  const [lanHost, setLanHost] = useState('');
  const [tailscaleHost, setTailscaleHost] = useState('');
  const [accessMode, setAccessMode] = useState<'ro' | 'rw'>('ro');
  const [autoMount, setAutoMount] = useState(true);
  const [shareNotes, setShareNotes] = useState('');
  const [savingShare, setSavingShare] = useState(false);

  // Confirm delete dialog
  const [shareToDelete, setShareToDelete] = useState<FleetNetworkShareRow | null>(null);

  // Form state: Package Request
  const activeWindowsDevices = useMemo(
    () => windowsDevices.filter((d) => d.status === 'active'),
    [windowsDevices],
  );
  const [targetDeviceId, setTargetDeviceId] = useState('');
  const [selectedPackageId, setSelectedPackageId] = useState<Exclude<ApprovedPackageId, 'custom_app'>>('7zip');
  const [submittingPkg, setSubmittingPkg] = useState(false);

  // Form state: Custom App (SHA-256)
  const [appName, setAppName] = useState('');
  const [appVersion, setAppVersion] = useState('1.0.0');
  const [appUrl, setAppUrl] = useState('');
  const [appSha256, setAppSha256] = useState('');
  const [appSilentArgs, setAppSilentArgs] = useState('/S');
  const [savingApp, setSavingApp] = useState(false);

  // Form state: Fleet Chat Message
  const [msgTargetDeviceId, setMsgTargetDeviceId] = useState('');
  const [msgPriority, setMsgPriority] = useState<'normal' | 'urgent'>('normal');
  const [msgBody, setMsgBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  useEffect(() => {
    if (!activeWindowsDevices.length) {
      setTargetDeviceId('');
      return;
    }
    if (!targetDeviceId || !activeWindowsDevices.some((d) => d.id === targetDeviceId)) {
      setTargetDeviceId(activeWindowsDevices[0].id);
    }
  }, [activeWindowsDevices, targetDeviceId]);

  const deviceNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const dev of windowsDevices) map.set(dev.id, dev.display_name);
    return map;
  }, [windowsDevices]);

  const telemetryByDeviceId = useMemo(() => {
    const map = new Map<string, FleetDeviceTelemetryRow>();
    for (const row of telemetryRows) map.set(row.device_id, row);
    return map;
  }, [telemetryRows]);

  const customAppById = useMemo(() => {
    const map = new Map<string, FleetCustomAppRow>();
    for (const app of customApps) map.set(app.id, app);
    return map;
  }, [customApps]);

  const packageById = useMemo(() => {
    const map = new Map<Exclude<ApprovedPackageId, 'custom_app'>, (typeof APPROVED_PACKAGES)[number]>();
    for (const pkg of APPROVED_PACKAGES) map.set(pkg.id, pkg);
    return map;
  }, []);

  const loadData = useCallback(async () => {
    if (!supabase || !organizationId || !branchId) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const [sharesRes, reqsRes, telemetryRes, messagesRes, hotRes, appsRes] = await Promise.all([
        supabase
          .from('fleet_network_shares')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('default_letter', { ascending: true })
          .order('created_at', { ascending: false }),
        supabase
          .from('fleet_package_requests')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false })
          .limit(35),
        supabase
          .from('fleet_device_telemetry')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('updated_at', { ascending: false }),
        supabase
          .from('fleet_messages')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false })
          .limit(25),
        supabase
          .from('fleet_hotfolder_events')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .neq('status', 'dismissed')
          .order('created_at', { ascending: false })
          .limit(20),
        supabase
          .from('fleet_custom_apps')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false }),
      ]);

      if (sharesRes.error) throw sharesRes.error;
      if (reqsRes.error) throw reqsRes.error;
      if (telemetryRes.error) throw telemetryRes.error;
      if (messagesRes.error) throw messagesRes.error;
      if (hotRes.error) throw hotRes.error;
      if (appsRes.error) throw appsRes.error;

      setShares((sharesRes.data || []) as FleetNetworkShareRow[]);
      setRequests((reqsRes.data || []) as FleetPackageRequestRow[]);
      setTelemetryRows((telemetryRes.data || []) as FleetDeviceTelemetryRow[]);
      setMessages((messagesRes.data || []) as FleetMessageRow[]);
      setHotfolders((hotRes.data || []) as FleetHotFolderEventRow[]);
      setCustomApps((appsRes.data || []) as FleetCustomAppRow[]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar Red y Paquetes.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [branchId, organizationId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  function applyDeviceAsSmbHost(device: FleetDeviceSummary, tel: FleetDeviceTelemetryRow | undefined) {
    setHostDeviceId(device.id);
    if (tel?.lan_ip) {
      setLanHost(tel.lan_ip);
    } else if (tel?.hostname) {
      setLanHost(tel.hostname);
    }
    if (tel?.tailscale_ip) {
      setTailscaleHost(tel.tailscale_ip);
    }
    if (!shareNameInput.trim()) {
      setShareNameInput(`Carpeta · ${device.display_name}`);
    }
    toast.success(`Datos de "${device.display_name}" cargados en el formulario SMB.`);
  }

  async function handleCreateShare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canManage) return;

    const cleanName = shareNameInput.trim();
    const cleanShare = normalizeShareInput(sharePathInput);
    const cleanLan = normalizeHostInput(lanHost);
    const cleanTs = normalizeHostInput(tailscaleHost);
    const cleanNotes = shareNotes.trim() || null;

    if (cleanName.length < 1 || cleanName.length > 80) {
      toast.error('Ingresa un nombre visible entre 1 y 80 caracteres.');
      return;
    }
    if (!SHARE_PATTERN.test(cleanShare)) {
      toast.error('Carpeta compartida inválida. Usa el nombre compartido sin barras iniciales (ej. Diseno).');
      return;
    }
    if (!cleanLan && !cleanTs) {
      toast.error('Define al menos un host de oficina (LAN) o un host/IP de Tailscale.');
      return;
    }
    if (cleanLan && !HOST_PATTERN.test(cleanLan)) {
      toast.error('Host/IP LAN inválido (solo letras, números, punto o guion).');
      return;
    }
    if (cleanTs && !HOST_PATTERN.test(cleanTs)) {
      toast.error('Host/IP Tailscale inválido (solo letras, números, punto o guion).');
      return;
    }

    setSavingShare(true);
    try {
      const { error } = await supabase.from('fleet_network_shares').insert({
        organization_id: organizationId,
        branch_id: branchId,
        host_device_id: hostDeviceId || null,
        name: cleanName,
        share_name: cleanShare,
        default_letter: defaultLetter,
        lan_host: cleanLan,
        tailscale_host: cleanTs,
        access_mode: accessMode,
        auto_mount: autoMount,
        active: true,
        notes: cleanNotes,
      });
      if (error) throw error;

      toast.success(`Recurso ${defaultLetter} guardado en Supabase.`);
      setShareNameInput('');
      setSharePathInput('');
      setLanHost('');
      setTailscaleHost('');
      setShareNotes('');
      setAccessMode('ro');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo registrar el recurso SMB.');
    } finally {
      setSavingShare(false);
    }
  }

  async function toggleShareActive(row: FleetNetworkShareRow) {
    if (!supabase || !canManage) return;
    setBusyId(row.id);
    try {
      const { error } = await supabase
        .from('fleet_network_shares')
        .update({ active: !row.active })
        .eq('id', row.id);
      if (error) throw error;
      toast.success(!row.active ? 'Recurso activado.' : 'Recurso pausado.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo actualizar el estado.');
    } finally {
      setBusyId(null);
    }
  }

  async function toggleShareMode(row: FleetNetworkShareRow) {
    if (!supabase || !canManage) return;
    const nextMode = row.access_mode === 'ro' ? 'rw' : 'ro';
    setBusyId(row.id);
    try {
      const { error } = await supabase
        .from('fleet_network_shares')
        .update({ access_mode: nextMode })
        .eq('id', row.id);
      if (error) throw error;
      toast.success(`Modo actualizado a ${nextMode === 'ro' ? 'Solo lectura (RO)' : 'Lectura y escritura (RW)'}.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo cambiar el modo.');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDeleteShare() {
    if (!supabase || !canManage || !shareToDelete) return;
    const target = shareToDelete;
    setShareToDelete(null);
    setBusyId(target.id);
    try {
      const { error } = await supabase.from('fleet_network_shares').delete().eq('id', target.id);
      if (error) throw error;
      toast.success(`Recurso "${target.name}" eliminado.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar el recurso.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleQueuePackage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canManage || !targetDeviceId) return;

    const pkg = packageById.get(selectedPackageId);
    if (!pkg) {
      toast.error('Paquete fuera de la lista permitida.');
      return;
    }

    setSubmittingPkg(true);
    try {
      const { error } = await supabase.from('fleet_package_requests').insert({
        organization_id: organizationId,
        branch_id: branchId,
        target_device_id: targetDeviceId,
        package_id: pkg.id,
        custom_app_id: null,
        status: 'queued',
      });
      if (error) throw error;

      toast.success(`Solicitud de ${pkg.name} enviada a ${deviceNameById.get(targetDeviceId) || 'la PC'}.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo encolar el paquete.');
    } finally {
      setSubmittingPkg(false);
    }
  }

  async function handleCreateCustomApp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canManage) return;

    const cleanName = appName.trim();
    const cleanVer = appVersion.trim();
    const cleanUrl = appUrl.trim();
    const cleanSha = appSha256.trim().toLowerCase();
    const cleanArgs = appSilentArgs.trim() || '/S';

    if (!cleanName || !cleanVer) {
      toast.error('Nombre y versión son obligatorios.');
      return;
    }
    if (!cleanUrl.startsWith('https://')) {
      toast.error('La URL del instalador debe usar HTTPS.');
      return;
    }
    if (!SHA256_PATTERN.test(cleanSha)) {
      toast.error('El SHA-256 debe tener exactamente 64 caracteres hexadecimales.');
      return;
    }

    setSavingApp(true);
    try {
      const { error } = await supabase.from('fleet_custom_apps').insert({
        organization_id: organizationId,
        branch_id: branchId,
        name: cleanName,
        version: cleanVer,
        download_url: cleanUrl,
        sha256: cleanSha,
        silent_args: cleanArgs,
        active: true,
      });
      if (error) throw error;
      toast.success(`App "${cleanName} v${cleanVer}" registrada con firma SHA-256.`);
      setAppName('');
      setAppUrl('');
      setAppSha256('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo registrar la app propia.');
    } finally {
      setSavingApp(false);
    }
  }

  async function deployCustomApp(appRow: FleetCustomAppRow) {
    if (!supabase || !canManage || !targetDeviceId) {
      toast.error('Selecciona una PC destino activa arriba en Despliegue de paquetes.');
      return;
    }
    setBusyId(appRow.id);
    try {
      const { error } = await supabase.from('fleet_package_requests').insert({
        organization_id: organizationId,
        branch_id: branchId,
        target_device_id: targetDeviceId,
        package_id: 'custom_app',
        custom_app_id: appRow.id,
        status: 'queued',
      });
      if (error) throw error;
      toast.success(`Instalador verificado "${appRow.name}" enviado a ${deviceNameById.get(targetDeviceId) || 'la PC'}.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo encolar la app propia.');
    } finally {
      setBusyId(null);
    }
  }

  async function deleteCustomApp(appRow: FleetCustomAppRow) {
    if (!supabase || !canManage) return;
    setBusyId(appRow.id);
    try {
      const { error } = await supabase.from('fleet_custom_apps').delete().eq('id', appRow.id);
      if (error) throw error;
      toast.success(`App "${appRow.name}" eliminada.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar la app.');
    } finally {
      setBusyId(null);
    }
  }

  async function updateHotfolderStatus(
    row: FleetHotFolderEventRow,
    status: 'printing' | 'done' | 'dismissed',
  ) {
    if (!supabase || (!canControl && !canManage)) return;
    setBusyId(row.id);
    try {
      const { error } = await supabase
        .from('fleet_hotfolder_events')
        .update({ status })
        .eq('id', row.id);
      if (error) throw error;
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo actualizar el archivo.');
    } finally {
      setBusyId(null);
    }
  }

  async function cancelPackageRequest(reqRow: FleetPackageRequestRow) {
    if (!supabase || !canManage || reqRow.status !== 'queued') return;
    setBusyId(reqRow.id);
    try {
      const { error } = await supabase
        .from('fleet_package_requests')
        .update({
          status: 'cancelled',
          completed_at: new Date().toISOString(),
          result_message: 'Cancelado desde el panel web.',
        })
        .eq('id', reqRow.id)
        .eq('status', 'queued');
      if (error) throw error;
      toast.success('Solicitud cancelada.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo cancelar la solicitud.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendFleetMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || (!canControl && !canManage)) return;

    const cleanBody = msgBody.trim();
    if (cleanBody.length < 1 || cleanBody.length > 500) {
      toast.error('Escribe un mensaje de 1 a 500 caracteres.');
      return;
    }

    setSendingMsg(true);
    try {
      const { error } = await supabase.from('fleet_messages').insert({
        organization_id: organizationId,
        branch_id: branchId,
        sender_type: 'staff',
        sender_name: senderName || 'Panel Web',
        target_device_id: msgTargetDeviceId || null,
        priority: msgPriority,
        body: cleanBody,
      });
      if (error) throw error;

      toast.success(
        msgTargetDeviceId
          ? `Mensaje enviado a ${deviceNameById.get(msgTargetDeviceId) || 'la PC'}.`
          : 'Aviso enviado a toda la sucursal.',
      );
      setMsgBody('');
      setMsgPriority('normal');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo enviar el mensaje.');
    } finally {
      setSendingMsg(false);
    }
  }

  async function deleteFleetMessage(messageRow: FleetMessageRow) {
    if (!supabase || !canManage) return;
    setBusyId(messageRow.id);
    try {
      const { error } = await supabase.from('fleet_messages').delete().eq('id', messageRow.id);
      if (error) throw error;
      toast.success('Mensaje eliminado.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar el mensaje.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="vc-pr-fleet-net-stack">
      <div className="vc-pr-fleet-alert is-info">
        <ShieldCheck size={17} />
        <span>
          <strong>Plano de control seguro:</strong> Supabase guarda únicamente rutas SMB, métricas resumidas, Hot Folders
          y mensajería (<code>RO</code> por defecto). Las contraseñas SMB nunca suben a la nube y tus apps propias exigen{' '}
          <code>HTTPS + SHA-256</code>.
        </span>
        <button
          type="button"
          className="vc-pr-fleet-small"
          onClick={() => void loadData()}
          disabled={loading}
          title="Recargar datos"
        >
          <RefreshCw size={13} className={loading ? 'is-spinning' : ''} /> Sincronizar
        </button>
      </div>

      {errorMsg && (
        <div className="vc-pr-fleet-alert is-error">
          <span>{errorMsg}</span>
        </div>
      )}

      {/* MONITOR EN VIVO DE PCS (LAN / TAILSCALE / CPU / RAM / DISCO C:) */}
      <section className="vc-pr-fleet-card">
        <div className="vc-pr-fleet-card-title vc-pr-fleet-card-title-row">
          <div className="vc-pr-fleet-card-title-main">
            <Activity size={19} />
            <div>
              <h3>Monitor de red y disco en vivo (LAN · Tailscale · CPU/RAM · C:)</h3>
              <p>
                Cada PC con Bridge reporta IP local, IP Tailscale, CPU, RAM, espacio libre en <code>C:</code> y discos
                montados. Usa <strong>«Usar como host SMB»</strong> para evitar copiar IPs.
              </p>
            </div>
          </div>
          <span className="vc-pr-fleet-pill">{activeWindowsDevices.length} PCs activas</span>
        </div>

        {activeWindowsDevices.length > 0 ? (
          <div className="vc-pr-fleet-live-grid">
            {activeWindowsDevices.map((dev) => {
              const tel = telemetryByDeviceId.get(dev.id);
              const fresh = isFreshTelemetry(tel?.updated_at);
              const drives = Array.isArray(tel?.mounted_drives) ? tel.mounted_drives : [];
              const lowDisk = typeof tel?.disk_free_percent === 'number' && tel.disk_free_percent < 15;
              const diskUsedPercent =
                typeof tel?.disk_free_percent === 'number' ? Math.max(0, Math.min(100, 100 - tel.disk_free_percent)) : null;

              return (
                <article key={dev.id} className="vc-pr-fleet-live-card">
                  <div className="vc-pr-fleet-live-head">
                    <div className="vc-pr-fleet-live-title">
                      <Monitor size={15} />
                      <strong>{dev.display_name}</strong>
                    </div>
                    <div className="vc-pr-fleet-net-actions">
                      {tel?.bridge_version && <span className="vc-pr-fleet-pill is-web">v{tel.bridge_version}</span>}
                      <span className={`vc-pr-fleet-pill ${fresh ? 'is-online' : 'is-muted'}`}>
                        {tel ? (fresh ? 'En línea' : 'Sin señal reciente') : 'Esperando v2.10+'}
                      </span>
                    </div>
                  </div>

                  <div className="vc-pr-fleet-live-meta">
                    <span>
                      <Wifi size={12} /> LAN: <code>{tel?.lan_ip || tel?.hostname || '—'}</code>
                    </span>
                    <span>
                      Tailscale:{' '}
                      <code className={tel?.tailscale_online ? 'is-ts-on' : ''}>
                        {tel?.tailscale_ip || (tel?.tailscale_online ? 'Conectado' : 'No detectado')}
                      </code>
                    </span>
                  </div>

                  {tel ? (
                    <>
                      <div className="vc-pr-fleet-bars">
                        <div className="vc-pr-fleet-bar-item">
                          <div className="vc-pr-fleet-bar-label">
                            <span>CPU</span>
                            <strong>{tel.cpu_percent}%</strong>
                          </div>
                          <div className="vc-pr-fleet-bar-track">
                            <span style={{ width: `${Math.min(100, Math.max(0, tel.cpu_percent))}%` }} />
                          </div>
                        </div>
                        <div className="vc-pr-fleet-bar-item">
                          <div className="vc-pr-fleet-bar-label">
                            <span>
                              RAM ({tel.ram_used_mb}/{tel.ram_total_mb} MB)
                            </span>
                            <strong>{tel.ram_percent}%</strong>
                          </div>
                          <div className="vc-pr-fleet-bar-track is-ram">
                            <span style={{ width: `${Math.min(100, Math.max(0, tel.ram_percent))}%` }} />
                          </div>
                        </div>
                        {diskUsedPercent !== null && (
                          <div className="vc-pr-fleet-bar-item">
                            <div className="vc-pr-fleet-bar-label">
                              <span>
                                Disco C: {tel.disk_free_gb ?? '—'} GB libres ({tel.disk_free_percent}%)
                              </span>
                              <strong className={lowDisk ? 'is-low-disk' : ''}>
                                {lowDisk ? 'Espacio bajo' : `${diskUsedPercent}% usado`}
                              </strong>
                            </div>
                            <div className={`vc-pr-fleet-bar-track ${lowDisk ? 'is-disk-warn' : 'is-disk'}`}>
                              <span style={{ width: `${diskUsedPercent}%` }} />
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="vc-pr-fleet-live-foot">
                        <small>
                          Uptime: {formatUptime(tel.uptime_seconds)} · Unidades:{' '}
                          {drives.length ? drives.map((d) => d.letter || '?').join(', ') : 'ninguna montada'}
                        </small>
                        {canManage && (tel.lan_ip || tel.tailscale_ip || tel.hostname) && (
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            onClick={() => applyDeviceAsSmbHost(dev, tel)}
                          >
                            Usar como host SMB
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="vc-pr-fleet-note">
                      Último heartbeat clásico: {formatDateTime(dev.last_seen_at)}. Actualiza este equipo a Bridge{' '}
                      <code>v2.11.0</code> para ver IP Tailscale, CPU/RAM, Disco C: y Hot Folders.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="vc-pr-fleet-note">No hay PCs Windows activas emparejadas en esta sucursal.</p>
        )}
      </section>

      <div className="vc-pr-fleet-grid">
        {/* TARJETA 1: DISCOS COMPARTIDOS SMB MULTI-PC */}
        <section className="vc-pr-fleet-card">
          <div className="vc-pr-fleet-card-title vc-pr-fleet-card-title-row">
            <div className="vc-pr-fleet-card-title-main">
              <HardDrive size={19} />
              <div>
                <h3>Discos compartidos SMB (Multi-PC · Oficina + Tailscale)</h3>
                <p>
                  Bridge intenta primero la ruta local <code>LAN</code> y cambia a <code>Tailscale</code> en remoto.
                </p>
              </div>
            </div>
            <span className="vc-pr-fleet-pill">{shares.length} recursos</span>
          </div>

          <div className="vc-pr-fleet-table-wrap table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Recurso / Letra</th>
                  <th>PC anfitriona y rutas</th>
                  <th>Modo</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {shares.map((share) => {
                  const hostLabel = share.host_device_id
                    ? deviceNameById.get(share.host_device_id) || 'PC asignada'
                    : 'PC / Servidor externo';
                  const lanUnc = share.lan_host ? `\\\\${share.lan_host}\\${share.share_name}` : '—';
                  const tsUnc = share.tailscale_host ? `\\\\${share.tailscale_host}\\${share.share_name}` : '—';
                  const isBusy = busyId === share.id;
                  return (
                    <tr key={share.id}>
                      <td>
                        <strong>
                          {share.default_letter} · {share.name}
                        </strong>
                        <small>{share.auto_mount ? 'Auto-montaje activo' : 'Montaje manual'}</small>
                      </td>
                      <td>
                        <strong>{hostLabel}</strong>
                        <small>LAN: {lanUnc}</small>
                        <small>TS: {tsUnc}</small>
                      </td>
                      <td>
                        <span className={`vc-pr-fleet-pill ${share.access_mode === 'ro' ? 'is-web' : 'status-queued'}`}>
                          {share.access_mode === 'ro' ? 'Solo lectura' : 'Lectura/Escritura'}
                        </span>
                      </td>
                      <td>
                        <span className={`vc-pr-fleet-pill ${share.active ? 'is-online' : 'is-muted'}`}>
                          {share.active ? 'Activo' : 'Pausado'}
                        </span>
                      </td>
                      <td>
                        <div className="vc-pr-fleet-net-actions">
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            disabled={!canManage || isBusy}
                            onClick={() => void toggleShareMode(share)}
                          >
                            <Lock size={12} /> {share.access_mode.toUpperCase()}
                          </button>
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            disabled={!canManage || isBusy}
                            onClick={() => void toggleShareActive(share)}
                          >
                            {share.active ? 'Pausar' : 'Activar'}
                          </button>
                          <button
                            type="button"
                            className="vc-pr-fleet-icon-btn is-danger"
                            disabled={!canManage || isBusy}
                            onClick={() => setShareToDelete(share)}
                            aria-label={`Eliminar recurso ${share.name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!shares.length && (
                  <tr>
                    <td colSpan={5} className="vc-pr-fleet-empty-cell">
                      {loading
                        ? 'Cargando recursos compartidos…'
                        : 'Aún no hay discos compartidos registrados en esta sucursal.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {canManage && (
            <form className="vc-pr-fleet-form" onSubmit={(e) => void handleCreateShare(e)}>
              <h4>Registrar carpeta compartida en una PC</h4>
              <div className="vc-pr-fleet-form-grid">
                <label>
                  <span>Nombre visible *</span>
                  <input
                    required
                    maxLength={80}
                    value={shareNameInput}
                    onChange={(e) => setShareNameInput(e.target.value)}
                    placeholder="Ej. Artes Diseño · PC1"
                  />
                </label>
                <label>
                  <span>Letra en Windows *</span>
                  <select value={defaultLetter} onChange={(e) => setDefaultLetter(e.target.value)}>
                    {DRIVE_LETTERS.map((letter) => (
                      <option key={letter} value={letter}>
                        {letter}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>PC puente anfitriona (opcional)</span>
                  <select value={hostDeviceId} onChange={(e) => setHostDeviceId(e.target.value)}>
                    <option value="">Servidor / PC externa</option>
                    {windowsDevices.map((dev) => (
                      <option key={dev.id} value={dev.id}>
                        {dev.display_name} ({dev.status})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Nombre de recurso compartido *</span>
                  <input
                    required
                    maxLength={80}
                    value={sharePathInput}
                    onChange={(e) => setSharePathInput(e.target.value)}
                    placeholder="Ej. Diseno o Trabajos\Impresion"
                  />
                </label>
                <label>
                  <span>Host o IP en oficina (LAN)</span>
                  <input
                    maxLength={120}
                    value={lanHost}
                    onChange={(e) => setLanHost(e.target.value)}
                    placeholder="Ej. 192.168.1.50 o DISENO1"
                  />
                </label>
                <label>
                  <span>Host o IP Tailscale (remoto)</span>
                  <input
                    maxLength={120}
                    value={tailscaleHost}
                    onChange={(e) => setTailscaleHost(e.target.value)}
                    placeholder="Ej. 100.80.12.5"
                  />
                </label>
                <label>
                  <span>Permiso sugerido</span>
                  <select
                    value={accessMode}
                    onChange={(e) => setAccessMode(e.target.value === 'rw' ? 'rw' : 'ro')}
                  >
                    <option value="ro">Solo lectura (RO · Recomendado)</option>
                    <option value="rw">Lectura y escritura (RW)</option>
                  </select>
                </label>
                <label className="vc-pr-fleet-check">
                  <input
                    type="checkbox"
                    checked={autoMount}
                    onChange={(e) => setAutoMount(e.target.checked)}
                  />
                  <span>Auto-montar al conectar Bridge</span>
                </label>
                <label className="is-wide">
                  <span>Notas operativas (sin contraseñas)</span>
                  <input
                    maxLength={240}
                    value={shareNotes}
                    onChange={(e) => setShareNotes(e.target.value)}
                    placeholder="Ej. Solo carpetas aprobadas para producción."
                  />
                </label>
              </div>
              <button type="submit" className="vc-pr-fleet-primary" disabled={savingShare}>
                <FolderKanban size={15} />
                <span>{savingShare ? 'Guardando…' : 'Guardar recurso SMB'}</span>
              </button>
            </form>
          )}
        </section>

        {/* TARJETA 2: DESPLIEGUE DE PAQUETES Y APPS PROPIAS SHA-256 */}
        <section className="vc-pr-fleet-card">
          <div className="vc-pr-fleet-card-title vc-pr-fleet-card-title-row">
            <div className="vc-pr-fleet-card-title-main">
              <Package size={19} />
              <div>
                <h3>Despliegue de paquetes (WinGet) y Apps Propias</h3>
                <p>
                  Envía instalaciones silenciosas a una PC activa mediante WinGet o instaladores propios verificados por{' '}
                  <code>SHA-256</code>.
                </p>
              </div>
            </div>
            <span className="vc-pr-fleet-pill">{activeWindowsDevices.length} PCs activas</span>
          </div>

          {canManage ? (
            <form className="vc-pr-fleet-form" onSubmit={(e) => void handleQueuePackage(e)}>
              <div className="vc-pr-fleet-form-grid">
                <label>
                  <span>PC Windows destino *</span>
                  <select
                    required
                    value={targetDeviceId}
                    onChange={(e) => setTargetDeviceId(e.target.value)}
                    disabled={!activeWindowsDevices.length}
                  >
                    {!activeWindowsDevices.length && <option value="">Sin PCs activas en esta sucursal</option>}
                    {activeWindowsDevices.map((dev) => (
                      <option key={dev.id} value={dev.id}>
                        {dev.display_name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Paquete WinGet aprobado *</span>
                  <select
                    required
                    value={selectedPackageId}
                    onChange={(e) =>
                      setSelectedPackageId(e.target.value as Exclude<ApprovedPackageId, 'custom_app'>)
                    }
                  >
                    {APPROVED_PACKAGES.map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.name} ({pkg.category}) · {pkg.wingetId}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button
                type="submit"
                className="vc-pr-fleet-primary"
                disabled={submittingPkg || !activeWindowsDevices.length}
              >
                <Plus size={15} />
                <span>{submittingPkg ? 'Enviando solicitud…' : 'Enviar solicitud WinGet'}</span>
              </button>
            </form>
          ) : (
            <p className="vc-pr-fleet-note">
              Necesitas permiso de administración en la sucursal para enviar instalaciones remotas.
            </p>
          )}

          <div className="vc-pr-fleet-table-wrap table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>PC destino</th>
                  <th>Paquete / App</th>
                  <th>Estado</th>
                  <th>Resultado</th>
                  <th>Acción</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((reqRow) => {
                  const isCustom = reqRow.package_id === 'custom_app' && reqRow.custom_app_id;
                  const customApp = isCustom ? customAppById.get(reqRow.custom_app_id!) : undefined;
                  const pkgMeta = reqRow.package_id !== 'custom_app' ? packageById.get(reqRow.package_id) : undefined;
                  const statusMeta = STATUS_META[reqRow.status] || { label: reqRow.status, className: '' };
                  const isBusy = busyId === reqRow.id;
                  return (
                    <tr key={reqRow.id}>
                      <td>{formatDateTime(reqRow.created_at)}</td>
                      <td>
                        <strong>{deviceNameById.get(reqRow.target_device_id) || reqRow.target_device_id.slice(0, 8)}</strong>
                      </td>
                      <td>
                        <strong>{customApp ? `${customApp.name} v${customApp.version}` : pkgMeta?.name || reqRow.package_id}</strong>
                        <small>{customApp ? 'App Propia · SHA-256' : pkgMeta?.wingetId || reqRow.package_id}</small>
                      </td>
                      <td>
                        <span className={`vc-pr-fleet-pill ${statusMeta.className}`}>{statusMeta.label}</span>
                      </td>
                      <td>{reqRow.result_message || (reqRow.completed_at ? formatDateTime(reqRow.completed_at) : '—')}</td>
                      <td>
                        {reqRow.status === 'queued' && canManage ? (
                          <button
                            type="button"
                            className="vc-pr-fleet-small is-danger"
                            disabled={isBusy}
                            onClick={() => void cancelPackageRequest(reqRow)}
                          >
                            <Ban size={12} /> Cancelar
                          </button>
                        ) : (
                          <span className="vc-pr-fleet-note">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!requests.length && (
                  <tr>
                    <td colSpan={6} className="vc-pr-fleet-empty-cell">
                      {loading ? 'Cargando cola de paquetes…' : 'No hay solicitudes de instalación registradas.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="vc-pr-fleet-form">
            <h4>Catálogo de Apps Propias Visual Corp (HTTPS + SHA-256)</h4>
            <div className="vc-pr-fleet-custom-apps-list">
              {customApps.map((app) => (
                <article key={app.id} className="vc-pr-fleet-custom-app-row">
                  <div>
                    <strong>
                      {app.name} v{app.version}
                    </strong>
                    <small>SHA-256: {app.sha256.slice(0, 16)}…</small>
                  </div>
                  {canManage && (
                    <div className="vc-pr-fleet-net-actions">
                      <button
                        type="button"
                        className="vc-pr-fleet-small"
                        disabled={busyId === app.id || !targetDeviceId}
                        onClick={() => void deployCustomApp(app)}
                      >
                        <Sparkles size={12} /> Desplegar a PC
                      </button>
                      <button
                        type="button"
                        className="vc-pr-fleet-icon-btn is-danger"
                        disabled={busyId === app.id}
                        onClick={() => void deleteCustomApp(app)}
                        aria-label={`Eliminar ${app.name}`}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </article>
              ))}
              {!customApps.length && (
                <p className="vc-pr-fleet-note">
                  Registra aquí ejecutables internos alojados en HTTPS con su hash SHA-256 para distribuirlos en 1 clic.
                </p>
              )}
            </div>

            {canManage && (
              <form className="vc-pr-fleet-form-grid" onSubmit={(e) => void handleCreateCustomApp(e)}>
                <label>
                  <span>Nombre de la app *</span>
                  <input
                    required
                    maxLength={80}
                    value={appName}
                    onChange={(e) => setAppName(e.target.value)}
                    placeholder="Ej. Visor Cotizador Desktop"
                  />
                </label>
                <label>
                  <span>Versión *</span>
                  <input
                    required
                    maxLength={32}
                    value={appVersion}
                    onChange={(e) => setAppVersion(e.target.value)}
                    placeholder="1.0.0"
                  />
                </label>
                <label className="is-wide">
                  <span>URL HTTPS del instalador (.exe / .msi) *</span>
                  <input
                    required
                    type="url"
                    value={appUrl}
                    onChange={(e) => setAppUrl(e.target.value)}
                    placeholder="https://github.com/visualcorppublicidadmarketing-gif/.../Setup.exe"
                  />
                </label>
                <label className="is-wide">
                  <span>Hash SHA-256 (64 hex obligatorios) *</span>
                  <input
                    required
                    minLength={64}
                    maxLength={64}
                    value={appSha256}
                    onChange={(e) => setAppSha256(e.target.value)}
                    placeholder="64 caracteres hexadecimales del archivo"
                  />
                </label>
                <label>
                  <span>Flags silenciosos</span>
                  <input
                    maxLength={120}
                    value={appSilentArgs}
                    onChange={(e) => setAppSilentArgs(e.target.value)}
                    placeholder="/S"
                  />
                </label>
                <div className="vc-pr-fleet-form-actions">
                  <button type="submit" className="vc-pr-fleet-small" disabled={savingApp}>
                    <Plus size={13} /> {savingApp ? 'Guardando…' : 'Registrar app SHA-256'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      </div>

      {/* HOT FOLDERS + MENSAJERÍA DEL TALLER */}
      <div className="vc-pr-fleet-grid">
        <section className="vc-pr-fleet-card">
          <div className="vc-pr-fleet-card-title vc-pr-fleet-card-title-row">
            <div className="vc-pr-fleet-card-title-main">
              <FolderOpen size={19} />
              <div>
                <h3>Hot Folders (Diseño → RIP)</h3>
                <p>
                  Archivos nuevos detectados por Bridge <code>v2.11.0+</code> en las carpetas vigiladas de cada PC.
                </p>
              </div>
            </div>
            <span className="vc-pr-fleet-pill">{hotfolders.length} activos</span>
          </div>

          <div className="vc-pr-fleet-msg-list">
            {hotfolders.map((hf) => {
              const isBusy = busyId === hf.id;
              return (
                <article key={hf.id} className="vc-pr-fleet-msg-item">
                  <div className="vc-pr-fleet-msg-head">
                    <div className="vc-pr-fleet-net-actions">
                      <strong>{hf.file_name}</strong>
                      <span
                        className={`vc-pr-fleet-pill ${
                          hf.status === 'printing'
                            ? 'status-running'
                            : hf.status === 'done'
                              ? 'status-succeeded'
                              : 'status-queued'
                        }`}
                      >
                        {hf.status === 'printing' ? 'Imprimiendo' : hf.status === 'done' ? 'Listo' : 'Detectado'}
                      </span>
                    </div>
                    <small>{formatDateTime(hf.created_at)}</small>
                  </div>
                  <div className="vc-pr-fleet-live-foot">
                    <small>
                      {deviceNameById.get(hf.device_id) || 'PC'} · {hf.folder_label} · {formatFileSize(hf.file_size_bytes)}
                    </small>
                    {(canControl || canManage) && (
                      <div className="vc-pr-fleet-net-actions">
                        {hf.status !== 'printing' && (
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            disabled={isBusy}
                            onClick={() => void updateHotfolderStatus(hf, 'printing')}
                          >
                            Imprimiendo
                          </button>
                        )}
                        {hf.status !== 'done' && (
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            disabled={isBusy}
                            onClick={() => void updateHotfolderStatus(hf, 'done')}
                          >
                            Listo
                          </button>
                        )}
                        <button
                          type="button"
                          className="vc-pr-fleet-small is-danger"
                          disabled={isBusy}
                          onClick={() => void updateHotfolderStatus(hf, 'dismissed')}
                        >
                          Ocultar
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
            {!hotfolders.length && (
              <p className="vc-pr-fleet-note">
                No hay archivos nuevos reportados desde Hot Folders todavía. Configura tus carpetas en Bridge{' '}
                <code>v2.11.0</code>.
              </p>
            )}
          </div>
        </section>

        <section className="vc-pr-fleet-card">
          <div className="vc-pr-fleet-card-title vc-pr-fleet-card-title-row">
            <div className="vc-pr-fleet-card-title-main">
              <MessageSquare size={19} />
              <div>
                <h3>Mensajería del taller (Web ↔ Bridge Windows)</h3>
                <p>Avisos instantáneos a toda la sucursal o a una PC específica.</p>
              </div>
            </div>
            <span className="vc-pr-fleet-pill">{messages.length} mensajes</span>
          </div>

          {(canControl || canManage) && (
            <form className="vc-pr-fleet-form" onSubmit={(e) => void handleSendFleetMessage(e)}>
              <div className="vc-pr-fleet-form-grid">
                <label>
                  <span>Destinatario</span>
                  <select value={msgTargetDeviceId} onChange={(e) => setMsgTargetDeviceId(e.target.value)}>
                    <option value="">Toda la sucursal (broadcast)</option>
                    {activeWindowsDevices.map((dev) => (
                      <option key={dev.id} value={dev.id}>
                        Solo {dev.display_name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Prioridad</span>
                  <select
                    value={msgPriority}
                    onChange={(e) => setMsgPriority(e.target.value === 'urgent' ? 'urgent' : 'normal')}
                  >
                    <option value="normal">Normal</option>
                    <option value="urgent">Urgente (notificación Windows + voz)</option>
                  </select>
                </label>
                <label className="is-wide">
                  <span>Mensaje (máx. 500 caracteres) *</span>
                  <input
                    required
                    maxLength={500}
                    value={msgBody}
                    onChange={(e) => setMsgBody(e.target.value)}
                    placeholder="Ej. Cambiar lona 13oz antes de enviar la siguiente orden."
                  />
                </label>
              </div>
              <button type="submit" className="vc-pr-fleet-primary" disabled={sendingMsg}>
                <Send size={15} />
                <span>{sendingMsg ? 'Enviando…' : 'Enviar mensaje al taller'}</span>
              </button>
            </form>
          )}

          <div className="vc-pr-fleet-msg-list">
            {messages.map((msg) => {
              const targetLabel = msg.target_device_id
                ? `Para ${deviceNameById.get(msg.target_device_id) || 'PC específica'}`
                : 'Toda la sucursal';
              const isBusy = busyId === msg.id;
              return (
                <article key={msg.id} className={`vc-pr-fleet-msg-item ${msg.priority === 'urgent' ? 'is-urgent' : ''}`}>
                  <div className="vc-pr-fleet-msg-head">
                    <div className="vc-pr-fleet-net-actions">
                      <strong>{msg.sender_name}</strong>
                      <span className={`vc-pr-fleet-pill ${msg.sender_type === 'staff' ? 'is-web' : 'is-android'}`}>
                        {msg.sender_type === 'staff' ? 'Web' : 'Bridge PC'}
                      </span>
                      <span className="vc-pr-fleet-pill is-muted">{targetLabel}</span>
                      {msg.priority === 'urgent' && <span className="vc-pr-fleet-pill status-failed">Urgente</span>}
                    </div>
                    <div className="vc-pr-fleet-net-actions">
                      <small>{formatDateTime(msg.created_at)}</small>
                      {canManage && (
                        <button
                          type="button"
                          className="vc-pr-fleet-icon-btn is-danger"
                          disabled={isBusy}
                          onClick={() => void deleteFleetMessage(msg)}
                          aria-label="Eliminar mensaje"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                  <p>{msg.body}</p>
                </article>
              );
            })}
            {!messages.length && (
              <p className="vc-pr-fleet-note">
                {loading ? 'Cargando mensajes del taller…' : 'Todavía no hay mensajes registrados en esta sucursal.'}
              </p>
            )}
          </div>
        </section>
      </div>

      <AlertDialog
        open={Boolean(shareToDelete)}
        onOpenChange={(open) => {
          if (!open) setShareToDelete(null);
        }}
        title="¿Eliminar recurso compartido?"
        description={
          shareToDelete
            ? `Se eliminará "${shareToDelete.name}" (${shareToDelete.default_letter}) del catálogo de Supabase.`
            : ''
        }
        confirmLabel="Eliminar recurso"
        cancelLabel="Cancelar"
        tone="danger"
        onConfirm={() => void confirmDeleteShare()}
      />
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Activity,
  Ban,
  CheckCircle2,
  FolderKanban,
  FolderOpen,
  HardDrive,
  KeyRound,
  Lock,
  MessageSquare,
  Monitor,
  Package,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  UserCheck,
  Wifi,
} from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog } from '../../components/ui/DialogSystem';
import { supabase, supabasePublicConfig } from '../../lib/supabaseClient';
import {
  formatDeviceLabel,
  REMOTE_SCRIPT_PRESETS,
  STATION_ROLE_LABELS,
  VISUAL_CORP_TEAM,
} from '../../lib/fleetTeamDirectory';

export interface FleetDeviceSummary {
  id: string;
  display_name: string;
  assigned_person?: string | null;
  assigned_area?: string | null;
  station_role?: string | null;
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
  detected_order_code: string | null;
  matched_job_id: string | null;
  status: 'detected' | 'printing' | 'done' | 'dismissed';
  file_modified_at?: string | null;
  filename_measure?: string | null;
  printexp_measure?: string | null;
  operator_status?: OperatorConfirmState | null;
  operator_confirmed_at?: string | null;
  operator_confirmed_by?: string | null;
  created_at: string;
}

interface RemoteWFileEntry {
  name: string;
  relPath: string;
  sizeBytes: number;
  modifiedAt: string;
  detectedOrderCode?: string | null;
  filenameMeasure?: string | null;
}

function isMissingHotfolderExtColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const msg = String(e.message || '');
  return (
    e.code === '42703' ||
    e.code === 'PGRST204' ||
    /file_modified_at|filename_measure|printexp_measure|operator_status|operator_confirmed/i.test(msg)
  );
}

type PrintTicketType = 'qr_label' | 'pos_receipt' | 'work_order';
type PrintTicketStatus = 'queued' | 'printing' | 'printed' | 'failed' | 'cancelled';

interface FleetPrintTicketRow {
  id: string;
  target_device_id: string;
  ticket_type: PrintTicketType;
  order_code: string;
  title: string;
  subtitle: string | null;
  qr_url: string | null;
  copies: number;
  printer_name: string | null;
  status: PrintTicketStatus;
  result_message: string | null;
  created_at: string;
  completed_at: string | null;
}

interface FleetRemoteScriptRow {
  id: string;
  organization_id: string;
  branch_id: string | null;
  target_device_id: string;
  title: string;
  shell: 'powershell' | 'cmd';
  script_body: string;
  run_as_admin: boolean;
  timeout_seconds: number;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'timeout' | 'cancelled';
  exit_code: number | null;
  stdout_log: string | null;
  stderr_log: string | null;
  requested_by_name: string | null;
  started_at: string | null;
  finished_at: string | null;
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

const PRINT_STATUS_META: Record<PrintTicketStatus, { label: string; className: string }> = {
  queued: { label: 'En cola', className: 'status-queued' },
  printing: { label: 'Imprimiendo', className: 'status-running' },
  printed: { label: 'Impreso', className: 'status-succeeded' },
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

function extractMeasureFromFilename(filename: string): string | null {
  const match = String(filename || '').match(/(?:^|[^0-9])(\d{1,4}(?:[.,]\d{1,2})?)\s*[xX×]\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(cm|mm|m)?(?:[^A-Za-z0-9]|$)/);
  if (!match) return null;
  const unit = match[3] ? ` ${match[3].toLowerCase()}` : '';
  return `${match[1]} × ${match[2]}${unit}`;
}

function extractOrderCodeFromName(filename: string): string {
  const match = String(filename || '').match(/(?:^|[^A-Za-z0-9])((?:ORD|VIS|PED|OT|JOB)[-_]?\d{3,10})(?=[^A-Za-z0-9]|$)/i);
  return match ? match[1].toUpperCase() : '';
}

type OperatorConfirmState = 'pending' | 'confirmed_ok' | 'reprint' | 'canceled';

interface LocalTiffIntakeMeta {
  fileDateIso?: string;
  filenameMeasure?: string | null;
  printExpMeasure?: string | null;
  operatorConfirm?: OperatorConfirmState;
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
  const [printTickets, setPrintTickets] = useState<FleetPrintTicketRow[]>([]);
  const [remoteScripts, setRemoteScripts] = useState<FleetRemoteScriptRow[]>([]);
  const [deviceAssignments, setDeviceAssignments] = useState<
    Record<string, { display_name?: string; assigned_person?: string | null; assigned_area?: string | null; station_role?: string | null }>
  >({});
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

  const enrichedWindowsDevices = useMemo(
    () =>
      windowsDevices.map((d) => {
        const over = deviceAssignments[d.id];
        return over
          ? {
              ...d,
              display_name: over.display_name || d.display_name,
              assigned_person: over.assigned_person !== undefined ? over.assigned_person : d.assigned_person,
              assigned_area: over.assigned_area !== undefined ? over.assigned_area : d.assigned_area,
              station_role: over.station_role !== undefined ? over.station_role : d.station_role,
            }
          : d;
      }),
    [windowsDevices, deviceAssignments],
  );
  const activeWindowsDevices = useMemo(
    () => enrichedWindowsDevices.filter((d) => d.status === 'active'),
    [enrichedWindowsDevices],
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
  const [appInstallMode, setAppInstallMode] = useState<'silent' | 'interactive' | 'custom'>('silent');
  const [uploadingInstaller, setUploadingInstaller] = useState(false);
  const [savingApp, setSavingApp] = useState(false);

  // Edit Share inline state
  const [editingShareId, setEditingShareId] = useState<string | null>(null);
  const [editShareName, setEditShareName] = useState('');
  const [editShareLetter, setEditShareLetter] = useState('W:');
  const [editShareLan, setEditShareLan] = useState('');
  const [editShareTs, setEditShareTs] = useState('');
  const [savingEditShare, setSavingEditShare] = useState(false);

  // Remote Office PIN & Auto-Tailscale admin state
  const [pinStatus, setPinStatus] = useState<{
    configured: boolean;
    enabled: boolean;
    autoEnrollEnabled?: boolean;
    indefinite?: boolean;
    oauthTag?: string | null;
    tailnetDnsSuffix?: string | null;
    configuredAt?: string | null;
    expiresAt?: string | null;
    hasAuthKey?: boolean;
    devices: Array<{
      deviceId: string;
      displayName: string;
      assignedPerson?: string | null;
      assignedArea?: string | null;
      stationRole?: string | null;
      branchId: string;
      status: string;
      lastSeenAt: string | null;
      approved: boolean;
      approvedAt: string | null;
    }>;
  } | null>(null);
  const [pinLoading, setPinLoading] = useState(false);
  const [pinSaving, setPinSaving] = useState(false);
  const [pinSuffix, setPinSuffix] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [pinAuthKey, setPinAuthKey] = useState('');
  const [pinIndefinite, setPinIndefinite] = useState(true);
  const [pinExpiresDays, setPinExpiresDays] = useState(85);
  const [pinOauthTag, setPinOauthTag] = useState('tag:visualcorp');
  const [pinEnabled, setPinEnabled] = useState(true);
  const [pinAutoEnrollEnabled, setPinAutoEnrollEnabled] = useState(true);

  // Person/Area assignment editor per device
  const [assignDeviceId, setAssignDeviceId] = useState<string | null>(null);
  const [assignTeamId, setAssignTeamId] = useState('');
  const [assignPerson, setAssignPerson] = useState('');
  const [assignDisplayName, setAssignDisplayName] = useState('');
  const [assignArea, setAssignArea] = useState('');
  const [assignRole, setAssignRole] = useState('ventas_atencion');
  const [savingAssign, setSavingAssign] = useState(false);

  // Remote PowerShell / CMD Console state
  const [scriptTargetDeviceId, setScriptTargetDeviceId] = useState('');
  const [scriptSendAll, setScriptSendAll] = useState(false);
  const [scriptTitle, setScriptTitle] = useState(REMOTE_SCRIPT_PRESETS[0]?.title || 'Reparar mouse y dispositivos HID / USB');
  const [scriptShell, setScriptShell] = useState<'powershell' | 'cmd'>('powershell');
  const [scriptRunAsAdmin, setScriptRunAsAdmin] = useState(true);
  const [scriptTimeoutSec, setScriptTimeoutSec] = useState(120);
  const [scriptBody, setScriptBody] = useState(REMOTE_SCRIPT_PRESETS[0]?.scriptBody || '');
  const [submittingScript, setSubmittingScript] = useState(false);

  // Form state: Fleet Chat Message
  const [msgTargetDeviceId, setMsgTargetDeviceId] = useState('');
  const [msgPriority, setMsgPriority] = useState<'normal' | 'urgent'>('normal');
  const [msgBody, setMsgBody] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  // Form state: Direct Print Tickets
  const [ticketType, setTicketType] = useState<PrintTicketType>('qr_label');
  const [ticketOrderCode, setTicketOrderCode] = useState('');
  const [ticketTitle, setTicketTitle] = useState('');
  const [ticketSubtitle, setTicketSubtitle] = useState('');
  const [ticketPrinterName, setTicketPrinterName] = useState('');
  const [ticketCopies, setTicketCopies] = useState(1);
  const [submittingTicket, setSubmittingTicket] = useState(false);

  // Entrada de TIFF desde W: (NEW ARTES FINALES) con medidas separadas y confirmación de operador
  const [tiffFileName, setTiffFileName] = useState('');
  const [tiffFileSize, setTiffFileSize] = useState<number>(0);
  const [tiffFileDateIso, setTiffFileDateIso] = useState('');
  const [tiffFilenameMeasure, setTiffFilenameMeasure] = useState('');
  const [tiffPrintExpMeasure, setTiffPrintExpMeasure] = useState('');
  const [tiffOrderCode, setTiffOrderCode] = useState('');
  const [submittingTiff, setSubmittingTiff] = useState(false);
  const [hotfolderExtMissing, setHotfolderExtMissing] = useState(false);
  const [browsingWFiles, setBrowsingWFiles] = useState(false);
  const [wFilesList, setWFilesList] = useState<RemoteWFileEntry[]>([]);
  const [wBrowseMessage, setWBrowseMessage] = useState('');
  const [tiffMetaById, setTiffMetaById] = useState<Record<string, LocalTiffIntakeMeta>>(() => {
    try {
      const raw = localStorage.getItem('vc_tiff_intake_meta_v1');
      return raw ? (JSON.parse(raw) as Record<string, LocalTiffIntakeMeta>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (!activeWindowsDevices.length) {
      setTargetDeviceId('');
      setScriptTargetDeviceId('');
      return;
    }
    if (!targetDeviceId || !activeWindowsDevices.some((d) => d.id === targetDeviceId)) {
      setTargetDeviceId(activeWindowsDevices[0].id);
    }
    if (!scriptTargetDeviceId || !activeWindowsDevices.some((d) => d.id === scriptTargetDeviceId)) {
      setScriptTargetDeviceId(activeWindowsDevices[0].id);
    }
  }, [activeWindowsDevices, targetDeviceId, scriptTargetDeviceId]);

  const deviceNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const dev of enrichedWindowsDevices) map.set(dev.id, formatDeviceLabel(dev));
    return map;
  }, [enrichedWindowsDevices]);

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
      const [sharesRes, reqsRes, telemetryRes, messagesRes, hotRes, appsRes, ticketsRes, scriptsRes, devsRes] = await Promise.all([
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
        supabase
          .from('fleet_print_tickets')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false })
          .limit(20),
        supabase
          .from('fleet_remote_scripts')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('printer_controller_devices')
          .select('id, display_name, assigned_person, assigned_area, station_role')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .eq('device_type', 'windows_bridge')
          .is('revoked_at', null),
      ]);

      if (sharesRes.error) throw sharesRes.error;
      if (reqsRes.error) throw reqsRes.error;
      if (telemetryRes.error) throw telemetryRes.error;
      if (messagesRes.error) throw messagesRes.error;
      if (hotRes.error) throw hotRes.error;
      if (appsRes.error) throw appsRes.error;
      if (ticketsRes.error) throw ticketsRes.error;

      setShares((sharesRes.data || []) as FleetNetworkShareRow[]);
      setRequests((reqsRes.data || []) as FleetPackageRequestRow[]);
      setTelemetryRows((telemetryRes.data || []) as FleetDeviceTelemetryRow[]);
      setMessages((messagesRes.data || []) as FleetMessageRow[]);
      setHotfolders((hotRes.data || []) as FleetHotFolderEventRow[]);
      setCustomApps((appsRes.data || []) as FleetCustomAppRow[]);
      setPrintTickets((ticketsRes.data || []) as FleetPrintTicketRow[]);
      if (!scriptsRes.error) {
        setRemoteScripts((scriptsRes.data || []) as FleetRemoteScriptRow[]);
      }
      if (!devsRes.error && Array.isArray(devsRes.data)) {
        const nextAssign: Record<string, { display_name?: string; assigned_person?: string | null; assigned_area?: string | null; station_role?: string | null }> = {};
        for (const row of devsRes.data as Array<{
          id: string;
          display_name: string;
          assigned_person?: string | null;
          assigned_area?: string | null;
          station_role?: string | null;
        }>) {
          nextAssign[row.id] = {
            display_name: row.display_name,
            assigned_person: row.assigned_person ?? null,
            assigned_area: row.assigned_area ?? null,
            station_role: row.station_role ?? null,
          };
        }
        setDeviceAssignments(nextAssign);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar Red y Paquetes.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [branchId, organizationId]);

  const callTailscalePinAdmin = useCallback(
    async (action: string, payload: Record<string, unknown> = {}) => {
      if (!supabase || !supabasePublicConfig.url || !supabasePublicConfig.key || !organizationId) {
        return null;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token || '';
      if (!accessToken) return null;

      const res = await fetch(`${supabasePublicConfig.url}/functions/v1/fleet-tailscale-pin`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: supabasePublicConfig.key,
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ action, organizationId, ...payload }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || `HTTP ${res.status}`);
      }
      return json;
    },
    [organizationId],
  );

  const loadPinStatus = useCallback(async () => {
    if (!canManage || !organizationId) return;
    setPinLoading(true);
    try {
      const data = await callTailscalePinAdmin('admin_status');
      if (data && typeof data === 'object') {
        setPinStatus(data);
        if (typeof data.tailnetDnsSuffix === 'string' && data.tailnetDnsSuffix) {
          setPinSuffix(data.tailnetDnsSuffix);
        }
        setPinIndefinite(data.indefinite !== false);
        if (typeof data.oauthTag === 'string' && data.oauthTag) {
          setPinOauthTag(data.oauthTag);
        }
        if (typeof data.enabled === 'boolean') {
          setPinEnabled(data.enabled);
        }
        if (typeof data.autoEnrollEnabled === 'boolean') {
          setPinAutoEnrollEnabled(data.autoEnrollEnabled);
        }
      }
    } catch {
      // Non-fatal while user completes session or if offline
    } finally {
      setPinLoading(false);
    }
  }, [canManage, organizationId, callTailscalePinAdmin]);

  useEffect(() => {
    void loadPinStatus();
  }, [loadPinStatus]);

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

  async function handleQueuePackageAll() {
    if (!supabase || !canManage || !activeWindowsDevices.length) return;
    const pkg = packageById.get(selectedPackageId);
    if (!pkg) return;
    setSubmittingPkg(true);
    try {
      const rows = activeWindowsDevices.map((dev) => ({
        organization_id: organizationId,
        branch_id: branchId,
        target_device_id: dev.id,
        package_id: pkg.id,
        custom_app_id: null,
        status: 'queued',
      }));
      const { error } = await supabase.from('fleet_package_requests').insert(rows);
      if (error) throw error;
      toast.success(`${pkg.name} enviado a ${rows.length} PC(s) activas.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo encolar a toda la flota.');
    } finally {
      setSubmittingPkg(false);
    }
  }

  async function handleSaveEditShare(event: FormEvent<HTMLFormElement>, share: FleetNetworkShareRow) {
    event.preventDefault();
    if (!supabase || !canManage) return;
    const cleanName = editShareName.trim() || share.name;
    const cleanLan = normalizeHostInput(editShareLan);
    const cleanTs = normalizeHostInput(editShareTs);
    if (!cleanLan && !cleanTs) {
      toast.error('Ingresa al menos un host/IP LAN o Tailscale.');
      return;
    }
    setSavingEditShare(true);
    try {
      const { error } = await supabase
        .from('fleet_network_shares')
        .update({
          name: cleanName,
          default_letter: editShareLetter,
          lan_host: cleanLan,
          tailscale_host: cleanTs,
          updated_at: new Date().toISOString(),
        })
        .eq('id', share.id);
      if (error) throw error;
      toast.success(`Rutas actualizadas para ${editShareLetter} · ${cleanName}.`);
      setEditingShareId(null);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo actualizar el disco compartido.');
    } finally {
      setSavingEditShare(false);
    }
  }

  async function handleInstallerFileSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !supabase || !organizationId) return;
    const ext = file.name.toLowerCase().endsWith('.msi') ? '.msi' : file.name.toLowerCase().endsWith('.exe') ? '.exe' : '';
    if (!ext) {
      toast.error('Selecciona un instalador .exe o .msi.');
      return;
    }
    if (file.size > 150 * 1024 * 1024) {
      toast.error('El archivo supera el límite de 150 MB.');
      return;
    }
    setUploadingInstaller(true);
    try {
      const buffer = await file.arrayBuffer();
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      const shaHex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '-');
      const objectPath = `${organizationId}/${Date.now()}-${safeFileName}`;

      const { error: uploadErr } = await supabase.storage
        .from('fleet-installers')
        .upload(objectPath, file, { upsert: false });
      if (uploadErr) throw uploadErr;

      const { data: pubData } = supabase.storage.from('fleet-installers').getPublicUrl(objectPath);
      if (!pubData?.publicUrl) throw new Error('No se obtuvo URL pública del instalador.');

      if (!appName.trim()) {
        setAppName(file.name.replace(/\.(exe|msi)$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, 80));
      }
      setAppUrl(pubData.publicUrl);
      setAppSha256(shaHex);
      toast.success(`Instalador subido y SHA-256 calculado automáticamente.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo subir el paquete instalador.');
    } finally {
      setUploadingInstaller(false);
    }
  }

  async function handleSavePinConfig(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;
    const cleanSuffix = pinSuffix.trim().toLowerCase().replace(/\.$/, '');
    if (!cleanSuffix) {
      toast.error('Ingresa el sufijo MagicDNS de Tailscale (ej. tail12345.ts.net).');
      return;
    }
    const cleanPin = pinCode.trim();
    if (!pinStatus?.configured && !/^\d{6}$/.test(cleanPin)) {
      toast.error('Define un PIN de 6 dígitos para activar la conexión.');
      return;
    }
    if (cleanPin && !/^\d{6}$/.test(cleanPin)) {
      toast.error('El PIN debe tener exactamente 6 dígitos numéricos.');
      return;
    }
    const cleanKey = pinAuthKey.trim();
    if (!pinStatus?.hasAuthKey && !cleanKey) {
      toast.error('Pega tu Tailscale Auth Key (tskey-auth-...) u OAuth Secret (tskey-client-...) por primera vez.');
      return;
    }

    setPinSaving(true);
    try {
      const next = await callTailscalePinAdmin('admin_configure', {
        tailnetDnsSuffix: cleanSuffix,
        pin: cleanPin || undefined,
        authKey: cleanKey || undefined,
        expiresDays: pinIndefinite ? 0 : pinExpiresDays,
        oauthTag: pinOauthTag.trim() || 'tag:visualcorp',
        enabled: pinEnabled,
        autoEnrollEnabled: pinAutoEnrollEnabled,
      });
      if (next && typeof next === 'object') setPinStatus(next);
      setPinCode('');
      setPinAuthKey('');
      toast.success('Configuración de PIN de Oficina Remota guardada y PCs activas aprobadas.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar el PIN.');
    } finally {
      setPinSaving(false);
    }
  }

  async function handleTogglePinApproval(deviceId?: string, approved = true) {
    if (!canManage) return;
    setPinSaving(true);
    try {
      const action = deviceId ? 'admin_approve_device' : 'admin_approve_all';
      const next = await callTailscalePinAdmin(action, {
        ...(deviceId ? { deviceId } : {}),
        approved,
      });
      if (next && typeof next === 'object') setPinStatus(next);
      toast.success(deviceId ? (approved ? 'PC aprobada para PIN.' : 'Permiso de PIN revocado.') : 'Todas las PCs activas aprobadas.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo actualizar aprobación de PIN.');
    } finally {
      setPinSaving(false);
    }
  }

  function startAssignDevice(dev: FleetDeviceSummary) {
    setAssignDeviceId(dev.id);
    const currentPerson = dev.assigned_person || '';
    const hit = VISUAL_CORP_TEAM.find((m) => m.name.toLowerCase() === currentPerson.toLowerCase());
    setAssignTeamId(hit ? hit.id : '');
    setAssignPerson(currentPerson);
    setAssignDisplayName(dev.display_name || '');
    setAssignArea(dev.assigned_area || hit?.area || '');
    setAssignRole(dev.station_role || hit?.usageRole || 'ventas_atencion');
  }

  function handleSelectAssignTeamMember(memberId: string) {
    setAssignTeamId(memberId);
    const member = VISUAL_CORP_TEAM.find((m) => m.id === memberId);
    if (!member) return;
    setAssignPerson(member.name);
    setAssignArea(member.area);
    setAssignRole(member.usageRole);
    if (!assignDisplayName.trim() || /^(DESKTOP|LAPTOP|WIN|PC)-/i.test(assignDisplayName.trim())) {
      setAssignDisplayName(`PC ${member.name}`);
    }
  }

  async function handleSaveDeviceAssignment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canManage || !assignDeviceId) return;
    setSavingAssign(true);
    try {
      const { data, error } = await supabase.rpc('update_printer_device_assignment', {
        p_device_id: assignDeviceId,
        p_display_name: assignDisplayName.trim() || null,
        p_assigned_person: assignPerson.trim() || null,
        p_assigned_area: assignArea.trim() || null,
        p_station_role: assignRole || null,
      });
      if (error || !data?.ok) {
        toast.error(error?.message || data?.error || 'No se pudo asignar la persona a esta PC.');
        return;
      }
      setDeviceAssignments((prev) => ({
        ...prev,
        [assignDeviceId]: {
          display_name: data.displayName || assignDisplayName.trim(),
          assigned_person: data.assignedPerson ?? null,
          assigned_area: data.assignedArea ?? null,
          station_role: data.stationRole ?? null,
        },
      }));
      setAssignDeviceId(null);
      toast.success('Persona y área asignadas a la computadora.');
      void loadPinStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error guardando asignación.');
    } finally {
      setSavingAssign(false);
    }
  }

  function handleApplyScriptPreset(presetId: string) {
    const preset = REMOTE_SCRIPT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setScriptTitle(preset.title);
    setScriptShell(preset.shell);
    setScriptRunAsAdmin(preset.runAsAdmin);
    setScriptBody(preset.scriptBody);
  }

  async function handleSendRemoteScript(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canManage) return;
    const targets = scriptSendAll
      ? activeWindowsDevices
      : activeWindowsDevices.filter((d) => d.id === scriptTargetDeviceId);
    if (!targets.length) {
      toast.error('Selecciona una PC activa de destino.');
      return;
    }
    const cleanTitle = scriptTitle.trim() || 'Comando remoto de administración';
    const cleanBody = scriptBody.trim();
    if (!cleanBody) {
      toast.error('Escribe o pega el código PowerShell/CMD antes de enviar.');
      return;
    }
    setSubmittingScript(true);
    try {
      const rows = targets.map((dev) => ({
        organization_id: organizationId,
        branch_id: branchId,
        target_device_id: dev.id,
        title: cleanTitle,
        shell: scriptShell,
        script_body: cleanBody,
        run_as_admin: scriptRunAsAdmin,
        timeout_seconds: Math.max(10, Math.min(600, Number(scriptTimeoutSec) || 120)),
        status: 'pending',
        requested_by_name: senderName || 'Admin Web',
      }));
      const { error } = await supabase.from('fleet_remote_scripts').insert(rows);
      if (error) throw error;
      toast.success(
        targets.length > 1
          ? `Script enviado a ${targets.length} PCs activas.`
          : `Script enviado a ${formatDeviceLabel(targets[0])}.`,
      );
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo encolar el script remoto.');
    } finally {
      setSubmittingScript(false);
    }
  }

  async function handleCreateCustomApp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !canManage) return;

    const cleanName = appName.trim();
    const cleanVer = appVersion.trim();
    const cleanUrl = appUrl.trim();
    const cleanSha = appSha256.trim().toLowerCase();
    const cleanArgs =
      appInstallMode === 'interactive'
        ? '--interactive'
        : appInstallMode === 'silent'
          ? '/S'
          : appSilentArgs.trim() || '/S';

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

  async function deployCustomAppAll(appRow: FleetCustomAppRow) {
    if (!supabase || !canManage || !activeWindowsDevices.length) return;
    setBusyId(appRow.id);
    try {
      const rows = activeWindowsDevices.map((dev) => ({
        organization_id: organizationId,
        branch_id: branchId,
        target_device_id: dev.id,
        package_id: 'custom_app',
        custom_app_id: appRow.id,
        status: 'queued',
      }));
      const { error } = await supabase.from('fleet_package_requests').insert(rows);
      if (error) throw error;
      toast.success(`"${appRow.name}" enviado a ${rows.length} PC(s) activas.`);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo enviar a todas las PCs.');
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

  async function handleIntakeTiff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || (!canControl && !canManage) || !targetDeviceId) return;
    const cleanFile = tiffFileName.trim();
    if (!cleanFile) {
      toast.error('Selecciona un archivo TIFF/PRT desde W: o escribe su nombre.');
      return;
    }
    const cleanOrder = tiffOrderCode.trim().toUpperCase().slice(0, 64) || null;
    setSubmittingTiff(true);
    try {
      let matchedJobId: string | null = null;
      if (cleanOrder) {
        const { data: matched } = await supabase
          .from('production_jobs')
          .select('id')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .ilike('sale_code', cleanOrder)
          .limit(1)
          .maybeSingle();
        if (matched?.id) matchedJobId = String(matched.id);
      }
      const cleanFilenameMeasure = tiffFilenameMeasure.trim() || extractMeasureFromFilename(cleanFile) || null;
      const cleanPrintExpMeasure = tiffPrintExpMeasure.trim() || null;

      const baseRow = {
        organization_id: organizationId,
        branch_id: branchId,
        device_id: targetDeviceId,
        folder_label: 'W: NEW ARTES FINALES',
        file_name: cleanFile,
        file_size_bytes: tiffFileSize || 0,
        detected_order_code: cleanOrder,
        matched_job_id: matchedJobId,
        status: 'detected' as const,
      };

      let insertedId: string | null = null;
      const extAttempt = await supabase
        .from('fleet_hotfolder_events')
        .insert({
          ...baseRow,
          file_modified_at: tiffFileDateIso || null,
          filename_measure: cleanFilenameMeasure,
          printexp_measure: cleanPrintExpMeasure,
          operator_status: 'pending',
        })
        .select('id')
        .maybeSingle();

      if (extAttempt.error && isMissingHotfolderExtColumnError(extAttempt.error)) {
        setHotfolderExtMissing(true);
        const fallbackAttempt = await supabase
          .from('fleet_hotfolder_events')
          .insert(baseRow)
          .select('id')
          .maybeSingle();
        if (fallbackAttempt.error) throw fallbackAttempt.error;
        insertedId = fallbackAttempt.data?.id ? String(fallbackAttempt.data.id) : null;
      } else if (extAttempt.error) {
        throw extAttempt.error;
      } else {
        setHotfolderExtMissing(false);
        insertedId = extAttempt.data?.id ? String(extAttempt.data.id) : null;
      }

      const metaKey = insertedId || cleanFile;
      const nextMeta: Record<string, LocalTiffIntakeMeta> = {
        ...tiffMetaById,
        [metaKey]: {
          fileDateIso: tiffFileDateIso || undefined,
          filenameMeasure: cleanFilenameMeasure,
          printExpMeasure: cleanPrintExpMeasure,
          operatorConfirm: 'pending',
        },
      };
      setTiffMetaById(nextMeta);
      try {
        localStorage.setItem('vc_tiff_intake_meta_v1', JSON.stringify(nextMeta));
      } catch {
        // Ignore storage errors
      }

      toast.success(
        matchedJobId
          ? `Archivo "${cleanFile}" registrado y vinculado a orden ${cleanOrder}.`
          : `Archivo "${cleanFile}" registrado en la cola del taller.`,
      );
      setTiffFileName('');
      setTiffFileSize(0);
      setTiffFileDateIso('');
      setTiffFilenameMeasure('');
      setTiffPrintExpMeasure('');
      setTiffOrderCode('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo registrar el archivo TIFF.');
    } finally {
      setSubmittingTiff(false);
    }
  }

  async function setOperatorConfirmation(rowId: string, fileName: string, state: OperatorConfirmState) {
    const existing = tiffMetaById[rowId] || {};
    const nextMeta: Record<string, LocalTiffIntakeMeta> = {
      ...tiffMetaById,
      [rowId]: {
        ...existing,
        filenameMeasure: existing.filenameMeasure ?? extractMeasureFromFilename(fileName),
        operatorConfirm: state,
      },
    };
    setTiffMetaById(nextMeta);
    try {
      localStorage.setItem('vc_tiff_intake_meta_v1', JSON.stringify(nextMeta));
    } catch {
      // Ignore storage errors
    }

    if (supabase) {
      const { error } = await supabase
        .from('fleet_hotfolder_events')
        .update({
          operator_status: state,
          operator_confirmed_at: new Date().toISOString(),
          operator_confirmed_by: senderName || 'Operador',
        })
        .eq('id', rowId);
      if (error && isMissingHotfolderExtColumnError(error)) {
        setHotfolderExtMissing(true);
      } else if (!error) {
        setHotfolderExtMissing(false);
        await loadData();
      }
    }

    const labels: Record<OperatorConfirmState, string> = {
      pending: 'Pendiente de confirmar',
      confirmed_ok: 'Confirmado: salió bien',
      reprint: 'Marcado para reimpresión',
      canceled: 'Intento cancelado',
    };
    toast.success(`${fileName}: ${labels[state]}`);
  }

  async function handleBrowseWFiles() {
    if (!supabase || !organizationId || !branchId || !targetDeviceId || browsingWFiles) return;
    setBrowsingWFiles(true);
    setWBrowseMessage('Consultando últimos 30 archivos en W:\\...');
    const commandId = `wlist-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const topic = `printer-control:${organizationId}:${branchId}`;
    const channel = supabase.channel(topic);

    try {
      const result = await new Promise<{ ok: boolean; message?: string; files?: RemoteWFileEntry[] }>((resolve) => {
        let settled = false;
        const finish = (res: { ok: boolean; message?: string; files?: RemoteWFileEntry[] }) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timer);
          resolve(res);
        };
        const timer = window.setTimeout(() => {
          finish({ ok: false, message: 'Tiempo agotado: verifica que la PC tenga Bridge v2.14.0+ conectado.' });
        }, 12_000);

        channel
          .on('broadcast', { event: 'ack' }, ({ payload }) => {
            if (!payload || payload.commandId !== commandId) return;
            finish({
              ok: Boolean(payload.ok),
              message: typeof payload.message === 'string' ? payload.message : undefined,
              files: Array.isArray(payload.files) ? (payload.files as RemoteWFileEntry[]) : [],
            });
          })
          .subscribe(async (status) => {
            if (status === 'SUBSCRIBED') {
              await channel.send({
                type: 'broadcast',
                event: 'command',
                payload: {
                  id: commandId,
                  action: 'list_w_files',
                  source: 'web',
                  sentAt: new Date().toISOString(),
                  organizationId,
                  branchId,
                  deviceId: targetDeviceId,
                  dirPath: 'W:\\',
                  limit: 30,
                  operatorName: senderName || 'Taller',
                },
              });
            }
          });
      });

      if (result.ok) {
        setWFilesList(result.files || []);
        setWBrowseMessage(result.message || `${(result.files || []).length} archivo(s) listados.`);
      } else {
        setWBrowseMessage(result.message || 'No se pudo listar W:\\.');
        toast.error(result.message || 'No se pudo listar W:\\.');
      }
    } finally {
      await supabase.removeChannel(channel).catch(() => {});
      setBrowsingWFiles(false);
    }
  }

  async function markOrderReadyFromHotfolder(row: FleetHotFolderEventRow) {
    if (!supabase || (!canControl && !canManage)) return;
    setBusyId(row.id);
    try {
      let jobId = row.matched_job_id;
      if (!jobId && row.detected_order_code) {
        const { data: matched } = await supabase
          .from('production_jobs')
          .select('id')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .ilike('sale_code', row.detected_order_code)
          .limit(1)
          .maybeSingle();
        if (matched?.id) {
          jobId = String(matched.id);
        }
      }

      await supabase
        .from('fleet_hotfolder_events')
        .update({
          status: 'done',
          matched_job_id: jobId || null,
        })
        .eq('id', row.id);

      let jobUpdated = false;
      if (jobId) {
        const { error: jobErr } = await supabase
          .from('production_jobs')
          .update({
            fulfillment_status: 'ready_for_delivery',
            fulfillment_at: new Date().toISOString(),
          })
          .eq('id', jobId);
        jobUpdated = !jobErr;
      }

      const labelRef = row.detected_order_code ? `Orden ${row.detected_order_code}` : row.file_name;
      await supabase.from('fleet_messages').insert({
        organization_id: organizationId,
        branch_id: branchId,
        sender_type: 'staff',
        sender_name: senderName || 'Taller',
        target_device_id: null,
        priority: 'normal',
        body: `${labelRef} marcada como lista para retiro${jobUpdated ? ' (actualizada en Producción)' : ''}.`,
      });

      toast.success(
        jobUpdated
          ? `${labelRef} actualizada en Producción y avisada al equipo.`
          : `${labelRef} marcada lista y avisada al equipo.`,
      );
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo marcar la orden como lista.');
    } finally {
      setBusyId(null);
    }
  }

  async function handlePrintTicket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || (!canControl && !canManage) || !targetDeviceId) return;

    const cleanTitle = ticketTitle.trim();
    const cleanCode = ticketOrderCode.trim().slice(0, 64);
    const cleanSubtitle = ticketSubtitle.trim().slice(0, 240) || null;
    const cleanPrinter = ticketPrinterName.trim().slice(0, 120) || null;
    if (!cleanTitle) {
      toast.error('Ingresa un título o nombre de cliente para la etiqueta.');
      return;
    }

    const qrUrl = cleanCode
      ? `https://visualcorp-suite.vercel.app/seguimiento?codigo=${encodeURIComponent(cleanCode)}`
      : 'https://visualcorp-suite.vercel.app/seguimiento';

    setSubmittingTicket(true);
    try {
      const { error } = await supabase.from('fleet_print_tickets').insert({
        organization_id: organizationId,
        branch_id: branchId,
        target_device_id: targetDeviceId,
        ticket_type: ticketType,
        order_code: cleanCode,
        title: cleanTitle,
        subtitle: cleanSubtitle,
        qr_url: qrUrl,
        copies: Math.min(10, Math.max(1, Number(ticketCopies) || 1)),
        printer_name: cleanPrinter,
        status: 'queued',
      });
      if (error) throw error;

      toast.success(`Etiqueta enviada a imprimir en ${deviceNameById.get(targetDeviceId) || 'la PC'}.`);
      setTicketTitle('');
      setTicketSubtitle('');
      setTicketOrderCode('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo enviar la etiqueta a imprimir.');
    } finally {
      setSubmittingTicket(false);
    }
  }

  async function cancelPrintTicket(row: FleetPrintTicketRow) {
    if (!supabase || (!canControl && !canManage) || row.status !== 'queued') return;
    setBusyId(row.id);
    try {
      const { error } = await supabase
        .from('fleet_print_tickets')
        .update({
          status: 'cancelled',
          completed_at: new Date().toISOString(),
          result_message: 'Cancelado desde la web.',
        })
        .eq('id', row.id)
        .eq('status', 'queued');
      if (error) throw error;
      toast.success('Impresión cancelada.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo cancelar.');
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

      {/* PIN DE OFICINA REMOTA (TAILSCALE) */}
      {canManage && (
        <section className="vc-pr-fleet-card">
          <div className="vc-pr-fleet-card-title vc-pr-fleet-card-title-row">
            <div className="vc-pr-fleet-card-title-main">
              <KeyRound size={19} />
              <div>
                <h3>PIN de Oficina Remota (Tailscale 1-Clic)</h3>
                <p>
                  Configura el PIN de 6 dígitos y aprueba tus PCs Windows para que cualquier equipo remoto se conecte sin copiar llaves ni abrir navegador.
                </p>
              </div>
            </div>
            <div className="vc-pr-fleet-net-actions">
              <span className={`vc-pr-fleet-pill ${pinStatus?.configured && pinStatus?.enabled ? 'is-online' : 'is-muted'}`}>
                {pinLoading
                  ? 'Consultando…'
                  : pinStatus?.configured
                    ? pinStatus.enabled
                      ? `Activo · ${pinStatus.tailnetDnsSuffix}${pinStatus.indefinite ? ' · Sin vencimiento' : ''}`
                      : 'Pausado'
                    : 'Sin configurar'}
              </span>
              {pinStatus?.devices?.length ? (
                <button
                  type="button"
                  className="vc-pr-fleet-small"
                  disabled={pinSaving}
                  onClick={() => void handleTogglePinApproval(undefined, true)}
                >
                  <CheckCircle2 size={13} /> Aprobar todas las PCs
                </button>
              ) : null}
            </div>
          </div>

          <form className="vc-pr-fleet-form" onSubmit={(e) => void handleSavePinConfig(e)}>
            <div className="vc-pr-fleet-form-grid">
              <label>
                <span>Sufijo Tailnet MagicDNS (*.ts.net) *</span>
                <input
                  required
                  value={pinSuffix}
                  onChange={(e) => setPinSuffix(e.target.value)}
                  placeholder="Ej. tail12345.ts.net"
                />
              </label>
              <label>
                <span>{pinStatus?.configured ? 'Nuevo PIN (6 dígitos, vacío = conservar)' : 'PIN de 6 dígitos *'}</span>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D+/g, '').slice(0, 6))}
                  placeholder="Ej. 482910"
                />
              </label>
              <label className="is-wide">
                <span>
                  {pinStatus?.hasAuthKey
                    ? 'Nueva Auth Key / OAuth Secret (vacío = conservar actual en Vault)'
                    : 'Tailscale Auth Key o OAuth Secret (tskey-auth-... / tskey-client-...) *'}
                </span>
                <input
                  type="password"
                  value={pinAuthKey}
                  onChange={(e) => setPinAuthKey(e.target.value)}
                  placeholder="tskey-client-... (OAuth sin vencimiento) o tskey-auth-... (Reusable)"
                />
              </label>
              {pinAuthKey.trim().startsWith('tskey-client-') ? (
                <label className="is-wide">
                  <span>Tag OAuth (para tskey-client-...)</span>
                  <input
                    value={pinOauthTag}
                    onChange={(e) => setPinOauthTag(e.target.value)}
                    placeholder="tag:visualcorp"
                  />
                </label>
              ) : null}
              <label className="vc-pr-fleet-check">
                <input
                  type="checkbox"
                  checked={pinIndefinite}
                  onChange={(e) => setPinIndefinite(e.target.checked)}
                />
                <span>Vigencia indefinida (sin vencimiento en la Suite)</span>
              </label>
              <label className="vc-pr-fleet-check">
                <input
                  type="checkbox"
                  checked={pinEnabled}
                  onChange={(e) => setPinEnabled(e.target.checked)}
                />
                <span>Servicio de PIN habilitado</span>
              </label>
              {!pinIndefinite ? (
                <label>
                  <span>Vigencia temporal (días)</span>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={pinExpiresDays}
                    onChange={(e) => setPinExpiresDays(Math.max(1, Math.min(3650, Number(e.target.value) || 85)))}
                  />
                </label>
              ) : null}
              <label className="vc-pr-fleet-check is-wide">
                <input
                  type="checkbox"
                  checked={pinAutoEnrollEnabled}
                  onChange={(e) => setPinAutoEnrollEnabled(e.target.checked)}
                />
                <span>Conexión automática de flota (Tailscale se conecta solo en todas las PCs sin pedir PIN)</span>
              </label>
            </div>
            <button type="submit" className="vc-pr-fleet-primary" disabled={pinSaving}>
              <KeyRound size={15} />
              <span>{pinSaving ? 'Guardando en Vault…' : 'Guardar PIN y aprobar PCs'}</span>
            </button>
          </form>

          {pinStatus?.devices?.length ? (
            <div className="vc-pr-fleet-custom-apps-list">
              {pinStatus.devices.map((d) => (
                <article key={d.deviceId} className="vc-pr-fleet-custom-app-row">
                  <div>
                    <strong>{d.displayName}</strong>
                    <small>
                      {d.status === 'active' ? 'PC activa' : d.status} · {d.approved ? 'Autorizada para PIN' : 'Pendiente de aprobación'}
                    </small>
                  </div>
                  <div className="vc-pr-fleet-net-actions">
                    <span className={`vc-pr-fleet-pill ${d.approved ? 'is-online' : 'is-muted'}`}>
                      {d.approved ? 'Aprobada' : 'Sin aprobar'}
                    </span>
                    <button
                      type="button"
                      className="vc-pr-fleet-small"
                      disabled={pinSaving}
                      onClick={() => void handleTogglePinApproval(d.deviceId, !d.approved)}
                    >
                      {d.approved ? 'Revocar' : 'Aprobar'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </section>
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
                      <div>
                        <strong>{dev.display_name}</strong>
                        <div className="vc-pr-fleet-person-row">
                          <span className={`vc-pr-fleet-person-pill ${dev.assigned_person ? '' : 'is-unassigned'}`}>
                            <UserCheck size={11} />
                            {dev.assigned_person
                              ? `${dev.assigned_person} · ${STATION_ROLE_LABELS[dev.station_role || ''] || dev.assigned_area || 'Asignado'}`
                              : 'Sin persona asignada'}
                          </span>
                          {canManage && (
                            <button
                              type="button"
                              className="vc-pr-fleet-tiny-link"
                              onClick={() => (assignDeviceId === dev.id ? setAssignDeviceId(null) : startAssignDevice(dev))}
                            >
                              {assignDeviceId === dev.id ? 'Cerrar' : 'Asignar persona'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="vc-pr-fleet-net-actions">
                      {tel?.bridge_version && <span className="vc-pr-fleet-pill is-web">v{tel.bridge_version}</span>}
                      <span className={`vc-pr-fleet-pill ${fresh ? 'is-online' : 'is-muted'}`}>
                        {tel ? (fresh ? 'En línea' : 'Sin señal reciente') : 'Esperando v2.19+'}
                      </span>
                    </div>
                  </div>

                  {assignDeviceId === dev.id && canManage && (
                    <form className="vc-pr-fleet-assign-box" onSubmit={(e) => void handleSaveDeviceAssignment(e)}>
                      <label>
                        <span>Integrante Visual Corp (rápido)</span>
                        <select value={assignTeamId} onChange={(e) => handleSelectAssignTeamMember(e.target.value)}>
                          <option value="">-- Elegir o escribir manualmente --</option>
                          {VISUAL_CORP_TEAM.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.name} · {m.roleTitle}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Persona asignada</span>
                        <input
                          value={assignPerson}
                          onChange={(e) => setAssignPerson(e.target.value)}
                          placeholder="Ej. Karla, Vicky, Billy..."
                        />
                      </label>
                      <label>
                        <span>Nombre de PC</span>
                        <input
                          value={assignDisplayName}
                          onChange={(e) => setAssignDisplayName(e.target.value)}
                          placeholder="Ej. PC Ventas Karla"
                        />
                      </label>
                      <label>
                        <span>Tipo / Área de estación</span>
                        <select value={assignRole} onChange={(e) => setAssignRole(e.target.value)}>
                          {Object.entries(STATION_ROLE_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="vc-pr-fleet-assign-actions">
                        <button type="submit" className="vc-pr-fleet-small is-primary" disabled={savingAssign}>
                          {savingAssign ? 'Guardando…' : 'Guardar asignación'}
                        </button>
                        <button type="button" className="vc-pr-fleet-small" onClick={() => setAssignDeviceId(null)}>
                          Cancelar
                        </button>
                      </div>
                    </form>
                  )}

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
                          {canManage && (
                            <button
                              type="button"
                              className="vc-pr-fleet-small"
                              disabled={isBusy}
                              onClick={() => {
                                if (editingShareId === share.id) {
                                  setEditingShareId(null);
                                } else {
                                  setEditingShareId(share.id);
                                  setEditShareName(share.name);
                                  setEditShareLetter(share.default_letter || 'W:');
                                  setEditShareLan(share.lan_host || '');
                                  setEditShareTs(share.tailscale_host || '');
                                }
                              }}
                            >
                              <Pencil size={12} /> {editingShareId === share.id ? 'Cerrar' : 'Editar IPs'}
                            </button>
                          )}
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
                {editingShareId && (() => {
                  const target = shares.find((s) => s.id === editingShareId);
                  if (!target) return null;
                  return (
                    <tr className="vc-pr-fleet-edit-row">
                      <td colSpan={5}>
                        <form className="vc-pr-fleet-form" onSubmit={(e) => void handleSaveEditShare(e, target)}>
                          <div className="vc-pr-fleet-form-grid">
                            <label>
                              <span>Nombre visible</span>
                              <input value={editShareName} onChange={(e) => setEditShareName(e.target.value)} maxLength={80} />
                            </label>
                            <label>
                              <span>Letra Windows</span>
                              <select value={editShareLetter} onChange={(e) => setEditShareLetter(e.target.value)}>
                                {DRIVE_LETTERS.map((letter) => (
                                  <option key={letter} value={letter}>{letter}</option>
                                ))}
                              </select>
                            </label>
                            <label>
                              <span>IP / Host LAN</span>
                              <input value={editShareLan} onChange={(e) => setEditShareLan(e.target.value)} placeholder="Ej. 192.168.1.50" />
                            </label>
                            <label>
                              <span>IP Tailscale (100.x.x.x)</span>
                              <input value={editShareTs} onChange={(e) => setEditShareTs(e.target.value)} placeholder="Ej. 100.83.139.23" />
                            </label>
                          </div>
                          {telemetryRows.length > 0 && (
                            <div className="vc-pr-fleet-quick-hosts">
                              <small>Autocompletar IP de PC conectada:</small>
                              {telemetryRows.map((t) => (
                                <button
                                  key={t.device_id}
                                  type="button"
                                  className="vc-pr-fleet-small"
                                  onClick={() => {
                                    if (t.lan_ip) setEditShareLan(t.lan_ip);
                                    if (t.tailscale_ip) setEditShareTs(t.tailscale_ip);
                                  }}
                                >
                                  {t.hostname || deviceNameById.get(t.device_id) || 'PC'} ({t.lan_ip || '--'}{t.tailscale_ip ? ` · ${t.tailscale_ip}` : ''})
                                </button>
                              ))}
                            </div>
                          )}
                          <div className="vc-pr-fleet-net-actions">
                            <button type="submit" className="vc-pr-fleet-small" disabled={savingEditShare}>
                              {savingEditShare ? 'Guardando…' : 'Guardar rutas'}
                            </button>
                            <button type="button" className="vc-pr-fleet-small" onClick={() => setEditingShareId(null)}>
                              Cancelar
                            </button>
                          </div>
                        </form>
                      </td>
                    </tr>
                  );
                })()}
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
                        {formatDeviceLabel(dev)}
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
              <div className="vc-pr-fleet-net-actions">
                <button
                  type="submit"
                  className="vc-pr-fleet-primary"
                  disabled={submittingPkg || !activeWindowsDevices.length}
                >
                  <Plus size={15} />
                  <span>{submittingPkg ? 'Enviando solicitud…' : 'Enviar a PC seleccionada'}</span>
                </button>
                <button
                  type="button"
                  className="vc-pr-fleet-small"
                  disabled={submittingPkg || activeWindowsDevices.length < 2}
                  onClick={() => void handleQueuePackageAll()}
                >
                  <Send size={13} /> Enviar a todas ({activeWindowsDevices.length})
                </button>
              </div>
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
                      {activeWindowsDevices.length > 1 && (
                        <button
                          type="button"
                          className="vc-pr-fleet-small"
                          disabled={busyId === app.id}
                          onClick={() => void deployCustomAppAll(app)}
                        >
                          <Send size={12} /> A todas ({activeWindowsDevices.length})
                        </button>
                      )}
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
                <label className="is-wide vc-pr-fleet-upload-box">
                  <span>Subir paquete autoejecutable (.exe / .msi) desde tu PC (calcula SHA-256 automático)</span>
                  <div className="vc-pr-fleet-net-actions">
                    <label className="vc-pr-fleet-small vc-pr-fleet-file-trigger">
                      <Upload size={13} />
                      <span>{uploadingInstaller ? 'Subiendo y calculando SHA-256…' : 'Elegir archivo .exe o .msi'}</span>
                      <input
                        type="file"
                        accept=".exe,.msi"
                        disabled={uploadingInstaller}
                        onChange={(e) => void handleInstallerFileSelect(e)}
                        style={{ display: 'none' }}
                      />
                    </label>
                    {appSha256 && <small>SHA-256 listo: {appSha256.slice(0, 16)}…</small>}
                  </div>
                </label>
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
                  <span>Modo de ejecución</span>
                  <select
                    value={appInstallMode}
                    onChange={(e) => {
                      const mode = e.target.value as 'silent' | 'interactive' | 'custom';
                      setAppInstallMode(mode);
                      if (mode === 'silent') setAppSilentArgs('/S');
                      else if (mode === 'interactive') setAppSilentArgs('--interactive');
                    }}
                  >
                    <option value="silent">Silencioso (/S o /qn)</option>
                    <option value="interactive">Interactivo (muestra ventana)</option>
                    <option value="custom">Flags personalizados</option>
                  </select>
                </label>
                {appInstallMode === 'custom' && (
                  <label>
                    <span>Flags personalizados</span>
                    <input
                      maxLength={120}
                      value={appSilentArgs}
                      onChange={(e) => setAppSilentArgs(e.target.value)}
                      placeholder="/S"
                    />
                  </label>
                )}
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

          {(canControl || canManage) && (
            <div className="vc-pr-fleet-form">
              <div className="vc-pr-fleet-net-actions">
                <button
                  type="button"
                  className="vc-pr-fleet-small"
                  disabled={browsingWFiles || !targetDeviceId}
                  onClick={() => void handleBrowseWFiles()}
                >
                  <FolderOpen size={13} /> {browsingWFiles ? 'Explorando W:\\…' : 'Explorar W: en vivo (últimos 30)'}
                </button>
                {wBrowseMessage && <small className="vc-pr-fleet-note">{wBrowseMessage}</small>}
              </div>
              {hotfolderExtMissing && (
                <p className="vc-pr-fleet-note">
                  Guardado en modo compatible local (aplica la migración <code>20261205110000</code> en Supabase para compartir medidas y confirmaciones entre todas las PCs).
                </p>
              )}
              {wFilesList.length > 0 && (
                <div className="vc-pr-fleet-table-wrap table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Archivo en W:</th>
                        <th>Fecha</th>
                        <th>Medida</th>
                        <th>Acción</th>
                      </tr>
                    </thead>
                    <tbody>
                      {wFilesList.map((item) => (
                        <tr key={item.relPath}>
                          <td>
                            <strong>{item.name}</strong>
                            <small>{formatFileSize(item.sizeBytes)}</small>
                          </td>
                          <td>{formatDateTime(item.modifiedAt)}</td>
                          <td>{item.filenameMeasure || '—'}</td>
                          <td>
                            <button
                              type="button"
                              className="vc-pr-fleet-small"
                              onClick={() => {
                                setTiffFileName(item.name);
                                setTiffFileSize(item.sizeBytes || 0);
                                setTiffFileDateIso(item.modifiedAt || '');
                                setTiffFilenameMeasure(item.filenameMeasure || extractMeasureFromFilename(item.name) || '');
                                setTiffOrderCode(item.detectedOrderCode || extractOrderCodeFromName(item.name));
                                toast.success(`Archivo "${item.name}" cargado en el formulario.`);
                              }}
                            >
                              Usar
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {(canControl || canManage) && (
            <form className="vc-pr-fleet-form" onSubmit={(e) => void handleIntakeTiff(e)}>
              <div className="vc-pr-fleet-form-grid">
                <label>
                  <span>Archivo TIFF / PRT desde W:</span>
                  <input
                    type="file"
                    accept=".tif,.tiff,.prt,.prn,.pdf"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setTiffFileName(file.name);
                      setTiffFileSize(file.size || 0);
                      setTiffFileDateIso(file.lastModified ? new Date(file.lastModified).toISOString() : '');
                      setTiffFilenameMeasure(extractMeasureFromFilename(file.name) || '');
                      setTiffOrderCode((prev) => prev || extractOrderCodeFromName(file.name));
                    }}
                  />
                </label>
                <label>
                  <span>Nombre / ruta seleccionada</span>
                  <input
                    type="text"
                    value={tiffFileName}
                    onChange={(e) => {
                      setTiffFileName(e.target.value);
                      if (!tiffFilenameMeasure) {
                        setTiffFilenameMeasure(extractMeasureFromFilename(e.target.value) || '');
                      }
                    }}
                    placeholder="Ej: ORD-1042_Lona_615x123.tif"
                  />
                </label>
                <label>
                  <span>Orden de producción</span>
                  <input
                    type="text"
                    value={tiffOrderCode}
                    onChange={(e) => setTiffOrderCode(e.target.value)}
                    placeholder="Ej: ORD-1042"
                  />
                </label>
                <label>
                  <span>Medida en nombre (referencia)</span>
                  <input
                    type="text"
                    value={tiffFilenameMeasure}
                    onChange={(e) => setTiffFilenameMeasure(e.target.value)}
                    placeholder="Detectada del nombre"
                  />
                </label>
                <label>
                  <span>Medida real PrintExp (separada)</span>
                  <input
                    type="text"
                    value={tiffPrintExpMeasure}
                    onChange={(e) => setTiffPrintExpMeasure(e.target.value)}
                    placeholder="Ej: 610 × 120 cm (si difiere)"
                  />
                </label>
                <label>
                  <span>PC / Estación destino</span>
                  <select value={targetDeviceId} onChange={(e) => setTargetDeviceId(e.target.value)}>
                    {activeWindowsDevices.map((dev) => (
                      <option key={dev.id} value={dev.id}>
                        {formatDeviceLabel(dev)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {tiffFileDateIso && (
                <p className="vc-pr-fleet-note">
                  Fecha del archivo: <strong>{formatDateTime(tiffFileDateIso)}</strong> · {formatFileSize(tiffFileSize)}
                </p>
              )}
              <div className="vc-pr-fleet-form-actions">
                <button type="submit" className="vc-pr-fleet-primary" disabled={submittingTiff || !activeWindowsDevices.length}>
                  <Plus size={14} /> {submittingTiff ? 'Registrando…' : 'Registrar entrada desde W:'}
                </button>
              </div>
            </form>
          )}

          <div className="vc-pr-fleet-msg-list">
            {hotfolders.map((hf) => {
              const isBusy = busyId === hf.id;
              const meta = tiffMetaById[hf.id] || {};
              const nameMeasure = hf.filename_measure ?? meta.filenameMeasure ?? extractMeasureFromFilename(hf.file_name);
              const ripMeasure = hf.printexp_measure ?? meta.printExpMeasure ?? null;
              const measuresDiffer = Boolean(nameMeasure && ripMeasure && nameMeasure.toLowerCase() !== ripMeasure.toLowerCase());
              const opState: OperatorConfirmState = (hf.operator_status as OperatorConfirmState | undefined) || meta.operatorConfirm || 'pending';
              return (
                <article key={hf.id} className="vc-pr-fleet-msg-item">
                  <div className="vc-pr-fleet-msg-head">
                    <div className="vc-pr-fleet-net-actions">
                      <strong>{hf.file_name}</strong>
                      {hf.detected_order_code && (
                        <span className="vc-pr-fleet-pill is-web">{hf.detected_order_code}</span>
                      )}
                      <span
                        className={`vc-pr-fleet-pill ${
                          hf.status === 'printing'
                            ? 'status-running'
                            : hf.status === 'done'
                              ? 'status-succeeded'
                              : 'status-queued'
                        }`}
                      >
                        {hf.status === 'printing'
                          ? 'PrintExp: Imprimiendo'
                          : hf.status === 'done'
                            ? 'PrintExp indica terminado'
                            : 'En cola'}
                      </span>
                      <span
                        className={`vc-pr-fleet-pill ${
                          opState === 'confirmed_ok'
                            ? 'status-succeeded'
                            : opState === 'reprint'
                              ? 'status-running'
                              : opState === 'canceled'
                                ? 'status-failed'
                                : 'status-queued'
                        }`}
                      >
                        {opState === 'confirmed_ok'
                          ? 'Operador: Salió bien'
                          : opState === 'reprint'
                            ? 'Reimpresión'
                            : opState === 'canceled'
                              ? 'Cancelado'
                              : 'Pendiente confirmar'}
                      </span>
                    </div>
                    <small>{formatDateTime(hf.file_modified_at || meta.fileDateIso || hf.created_at)}</small>
                  </div>
                  {(nameMeasure || ripMeasure) && (
                    <div className="vc-pr-fleet-net-actions">
                      {nameMeasure && <small>Nombre: {nameMeasure}</small>}
                      {ripMeasure && <small>· PrintExp: {ripMeasure}</small>}
                      {measuresDiffer && <span className="vc-pr-fleet-pill is-warning">Medidas difieren</span>}
                    </div>
                  )}
                  <div className="vc-pr-fleet-live-foot">
                    <small>
                      {deviceNameById.get(hf.device_id) || 'PC'} · {hf.folder_label} · {formatFileSize(hf.file_size_bytes)}
                    </small>
                    {(canControl || canManage) && (
                      <div className="vc-pr-fleet-net-actions">
                        {opState !== 'confirmed_ok' && (
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            onClick={() => setOperatorConfirmation(hf.id, hf.file_name, 'confirmed_ok')}
                          >
                            Confirmar OK
                          </button>
                        )}
                        {opState !== 'reprint' && (
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            onClick={() => setOperatorConfirmation(hf.id, hf.file_name, 'reprint')}
                          >
                            Reimprimir
                          </button>
                        )}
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
                            onClick={() => void markOrderReadyFromHotfolder(hf)}
                            title="Marca el archivo listo, actualiza la orden coincidente en Producción y avisa al equipo"
                          >
                            Orden lista para retiro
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
                        Solo {formatDeviceLabel(dev)}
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

      {/* IMPRESIÓN DIRECTA DE ETIQUETAS QR / COMANDAS / TICKETS POS */}
      <section className="vc-pr-fleet-card">
        <div className="vc-pr-fleet-card-title vc-pr-fleet-card-title-row">
          <div className="vc-pr-fleet-card-title-main">
            <QrCode size={19} />
            <div>
              <h3>Impresión directa de Etiquetas QR y Comandas (Bridge v2.12.0+)</h3>
              <p>
                Envía etiquetas con código QR de seguimiento o tickets silenciosos directamente a la impresora de una PC
                conectada, sin diálogos del navegador.
              </p>
            </div>
          </div>
          <span className="vc-pr-fleet-pill">{printTickets.length} etiquetas</span>
        </div>

        {(canControl || canManage) && (
          <form className="vc-pr-fleet-form" onSubmit={(e) => void handlePrintTicket(e)}>
            <div className="vc-pr-fleet-form-grid">
              <label>
                <span>PC con impresora *</span>
                <select
                  required
                  value={targetDeviceId}
                  onChange={(e) => setTargetDeviceId(e.target.value)}
                  disabled={!activeWindowsDevices.length}
                >
                  {!activeWindowsDevices.length && <option value="">Sin PCs activas</option>}
                  {activeWindowsDevices.map((dev) => (
                    <option key={dev.id} value={dev.id}>
                      {dev.display_name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Formato</span>
                <select
                  value={ticketType}
                  onChange={(e) => setTicketType(e.target.value as PrintTicketType)}
                >
                  <option value="qr_label">Etiqueta QR de entrega</option>
                  <option value="work_order">Comanda de producción</option>
                  <option value="pos_receipt">Recibo POS compacto</option>
                </select>
              </label>
              <label>
                <span>Código de orden (QR automático)</span>
                <input
                  maxLength={64}
                  value={ticketOrderCode}
                  onChange={(e) => setTicketOrderCode(e.target.value)}
                  placeholder="Ej. ORD-1042 o VTA-2026-009"
                />
              </label>
              <label>
                <span>Cliente / Título *</span>
                <input
                  required
                  maxLength={120}
                  value={ticketTitle}
                  onChange={(e) => setTicketTitle(e.target.value)}
                  placeholder="Ej. Juan Pérez · Lona 3x2m"
                />
              </label>
              <label>
                <span>Detalle / Nota</span>
                <input
                  maxLength={240}
                  value={ticketSubtitle}
                  onChange={(e) => setTicketSubtitle(e.target.value)}
                  placeholder="Ej. Ojetillos cada 50cm · Retiro 16h00"
                />
              </label>
              <label>
                <span>Copias / Impresora Windows (opcional)</span>
                <div className="vc-pr-fleet-net-actions">
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={ticketCopies}
                    onChange={(e) => setTicketCopies(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                    style={{ width: '74px' }}
                    aria-label="Copias"
                  />
                  <input
                    maxLength={120}
                    value={ticketPrinterName}
                    onChange={(e) => setTicketPrinterName(e.target.value)}
                    placeholder="Predeterminada (o nombre exacto)"
                  />
                </div>
              </label>
            </div>
            <button
              type="submit"
              className="vc-pr-fleet-primary"
              disabled={submittingTicket || !activeWindowsDevices.length}
            >
              <Printer size={15} />
              <span>{submittingTicket ? 'Enviando…' : 'Imprimir directo en PC'}</span>
            </button>
          </form>
        )}

        <div className="vc-pr-fleet-table-wrap table-wrap">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>PC</th>
                <th>Orden / Etiqueta</th>
                <th>Copias</th>
                <th>Estado</th>
                <th>Acción</th>
              </tr>
            </thead>
            <tbody>
              {printTickets.map((t) => {
                const statusMeta = PRINT_STATUS_META[t.status] || { label: t.status, className: '' };
                const isBusy = busyId === t.id;
                return (
                  <tr key={t.id}>
                    <td>{formatDateTime(t.created_at)}</td>
                    <td>
                      <strong>{deviceNameById.get(t.target_device_id) || t.target_device_id.slice(0, 8)}</strong>
                    </td>
                    <td>
                      <strong>
                        {t.order_code ? `${t.order_code} · ` : ''}
                        {t.title}
                      </strong>
                      <small>{t.result_message || t.subtitle || t.ticket_type}</small>
                    </td>
                    <td>{t.copies}</td>
                    <td>
                      <span className={`vc-pr-fleet-pill ${statusMeta.className}`}>{statusMeta.label}</span>
                    </td>
                    <td>
                      {t.status === 'queued' && (canControl || canManage) ? (
                        <button
                          type="button"
                          className="vc-pr-fleet-small is-danger"
                          disabled={isBusy}
                          onClick={() => void cancelPrintTicket(t)}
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
              {!printTickets.length && (
                <tr>
                  <td colSpan={6} className="vc-pr-fleet-empty-cell">
                    {loading ? 'Cargando etiquetas…' : 'No hay tickets ni etiquetas en cola.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* CONSOLA REMOTA POWERSHELL / CMD COMO ADMINISTRADOR */}
      {canManage && (
        <section className="vc-pr-fleet-card">
          <div className="vc-pr-fleet-card-title vc-pr-fleet-card-title-row">
            <div className="vc-pr-fleet-card-title-main">
              <Terminal size={19} />
              <div>
                <h3>Consola Remota (PowerShell y CMD como Administrador)</h3>
                <p>
                  Envía scripts completos o soluciones puntuales (reparar mouse/USB, optimizar Windows, reiniciar cola de impresión o red) a una computadora específica sin interrumpir a las demás.
                </p>
              </div>
            </div>
            <button type="button" className="vc-pr-fleet-small" onClick={() => void loadData()} disabled={loading}>
              <RefreshCw size={13} /> Actualizar salidas
            </button>
          </div>

          <div className="vc-pr-fleet-console-presets">
            {REMOTE_SCRIPT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                className="vc-pr-fleet-small"
                onClick={() => handleApplyScriptPreset(preset.id)}
              >
                <Sparkles size={12} /> {preset.label}
              </button>
            ))}
          </div>

          <form className="vc-pr-fleet-form" onSubmit={(e) => void handleSendRemoteScript(e)}>
            <div className="vc-pr-fleet-form-grid">
              <label>
                <span>Computadora destino</span>
                <select
                  value={scriptTargetDeviceId}
                  disabled={scriptSendAll || !activeWindowsDevices.length}
                  onChange={(e) => setScriptTargetDeviceId(e.target.value)}
                >
                  {!activeWindowsDevices.length && <option value="">Sin PCs activas</option>}
                  {activeWindowsDevices.map((dev) => (
                    <option key={dev.id} value={dev.id}>
                      {formatDeviceLabel(dev)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Motor de comandos</span>
                <select
                  value={scriptShell}
                  onChange={(e) => setScriptShell(e.target.value === 'cmd' ? 'cmd' : 'powershell')}
                >
                  <option value="powershell">PowerShell (.ps1)</option>
                  <option value="cmd">CMD Símbolo del sistema (.cmd)</option>
                </select>
              </label>
              <label>
                <span>Título / motivo</span>
                <input
                  required
                  maxLength={120}
                  value={scriptTitle}
                  onChange={(e) => setScriptTitle(e.target.value)}
                  placeholder="Ej. Reparar mouse USB de Karla"
                />
              </label>
              <label>
                <span>Timeout (segundos)</span>
                <input
                  type="number"
                  min={10}
                  max={600}
                  value={scriptTimeoutSec}
                  onChange={(e) => setScriptTimeoutSec(Number(e.target.value) || 120)}
                />
              </label>
              <label className="vc-pr-fleet-check">
                <input
                  type="checkbox"
                  checked={scriptRunAsAdmin}
                  onChange={(e) => setScriptRunAsAdmin(e.target.checked)}
                />
                <span>Ejecutar como Administrador (elevado)</span>
              </label>
              <label className="vc-pr-fleet-check">
                <input
                  type="checkbox"
                  checked={scriptSendAll}
                  onChange={(e) => setScriptSendAll(e.target.checked)}
                />
                <span>Enviar a todas las PCs activas ({activeWindowsDevices.length})</span>
              </label>
              <label className="is-wide">
                <span>Código PowerShell o CMD completo</span>
                <textarea
                  rows={6}
                  required
                  className="vc-pr-fleet-code-area"
                  value={scriptBody}
                  onChange={(e) => setScriptBody(e.target.value)}
                  placeholder="Pega aquí tus comandos PowerShell o CMD..."
                />
              </label>
            </div>
            <button
              type="submit"
              className="vc-pr-fleet-primary"
              disabled={submittingScript || !activeWindowsDevices.length}
            >
              <Terminal size={15} />
              <span>{submittingScript ? 'Enviando script…' : scriptSendAll ? 'Enviar script a toda la flota' : 'Enviar script a esta PC'}</span>
            </button>
          </form>

          <div className="vc-pr-fleet-table-wrap table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>PC / Persona</th>
                  <th>Script / Motor</th>
                  <th>Estado</th>
                  <th>Salida (stdout / stderr)</th>
                </tr>
              </thead>
              <tbody>
                {remoteScripts.map((sc) => (
                  <tr key={sc.id}>
                    <td>{formatDateTime(sc.created_at)}</td>
                    <td>
                      <strong>{deviceNameById.get(sc.target_device_id) || sc.target_device_id.slice(0, 8)}</strong>
                    </td>
                    <td>
                      <strong>{sc.title}</strong>
                      <small>
                        {sc.shell.toUpperCase()} {sc.run_as_admin ? '· Admin' : '· Usuario'}
                        {sc.exit_code !== null && sc.exit_code !== undefined ? ` · exit ${sc.exit_code}` : ''}
                      </small>
                    </td>
                    <td>
                      <span
                        className={`vc-pr-fleet-pill ${
                          sc.status === 'completed'
                            ? 'is-online'
                            : sc.status === 'failed' || sc.status === 'timeout'
                              ? 'is-danger'
                              : 'is-muted'
                        }`}
                      >
                        {sc.status}
                      </span>
                    </td>
                    <td>
                      {sc.stdout_log || sc.stderr_log ? (
                        <details className="vc-pr-fleet-script-log">
                          <summary>Ver salida</summary>
                          <pre>
                            {[sc.stdout_log, sc.stderr_log ? `[STDERR]\n${sc.stderr_log}` : ''].filter(Boolean).join('\n')}
                          </pre>
                        </details>
                      ) : (
                        <span className="vc-pr-fleet-note">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                {!remoteScripts.length && (
                  <tr>
                    <td colSpan={5} className="vc-pr-fleet-empty-cell">
                      No se han enviado scripts remotos todavía.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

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

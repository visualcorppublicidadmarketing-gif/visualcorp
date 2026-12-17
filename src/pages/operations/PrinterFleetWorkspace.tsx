import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  Ban,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  FileText,
  History,
  LifeBuoy,
  Link2,
  Monitor,
  Moon,
  Network,
  Pencil,
  Plus,
  Power,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Save,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Ticket,
  Trash2,
  Zap,
} from 'lucide-react';
import { toast } from 'sonner';
import { AlertDialog, Dialog } from '../../components/ui/DialogSystem';
import { useAuth } from '../../auth/AuthProvider';
import { supabase, supabasePublicConfig } from '../../lib/supabaseClient';
import {
  PrinterRemoteControl,
  type FleetDeviceHealthSummary,
  type FleetDeviceTelemetrySummary,
} from '../../features/tools/printer-remote/PrinterRemoteControl';
import {
  encodeSetupPayload,
  type PrinterAction,
} from '../../features/tools/printer-remote/protocol';
import { FleetSharesAndPackages } from './FleetSharesAndPackages';
import { compareSemverSimple } from '../../features/tools/printer-remote/fleetProductionIntel';
import './printer-fleet-workspace.css';
import './printer-fleet-theme.css';
import '../../features/tools/printer-remote/fleet-production-ops.css';

type Branch = { id: string; name: string; code: string };
type Asset = {
  id: string;
  asset_code: string;
  name: string;
  equipment_type: string;
  branch_id: string;
  manufacturer?: string;
  model?: string;
  status?: string;
  location?: string;
};
type Target = {
  id: string;
  branch_id: string;
  printer_asset_id: string;
  bridge_device_id: string | null;
  active: boolean;
};
type Device = {
  id: string;
  branch_id: string;
  device_type: 'windows_bridge' | 'android_controller';
  display_name: string;
  status: 'pending' | 'active' | 'revoked';
  created_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
};
type PairingCode = {
  id: string;
  device_type: 'windows_bridge' | 'android_controller';
  printer_asset_id: string | null;
  created_at: string;
  expires_at: string;
  attempt_count: number;
  consumed_at: string | null;
  revoked_at: string | null;
};
type ProgramProfile = {
  id: string;
  target_id: string;
  profile_key: string;
  display_name: string;
  program_key: string;
  target_process_name: string;
  target_window_title: string;
  target_executable_path: string;
  settings: Record<string, unknown>;
  active: boolean;
};
type TriggerBinding = {
  id: string;
  target_id: string;
  program_profile_id: string;
  trigger_key: string;
  action_type: string;
  action_payload: Record<string, unknown>;
  enabled: boolean;
  requires_confirmation: boolean;
};
type CommandRow = {
  id: string;
  printer_asset_id: string;
  device_id: string;
  action_key: string;
  source: string;
  status: string;
  created_at: string;
  acknowledged_at: string | null;
  error_message: string | null;
};

type HealthGrade = 'optimo' | 'bueno' | 'requiere_mejora' | 'obsoleto';
type ComponentGradeLevel = 'optimo' | 'aceptable' | 'atencion' | 'critico';
type HardwareFilter = 'all' | 'needs_action' | 'healthy';
type PageTab = 'control' | 'equipos' | 'hardware' | 'red' | 'soporte' | 'programas' | 'historial';
type TicketCategory = 'impresion' | 'hardware' | 'red' | 'software' | 'general';
type TicketSeverity = 'alta' | 'media' | 'baja';
type TicketStatus = 'abierto' | 'en_proceso' | 'resuelto';
type TicketFilter = 'all' | TicketStatus;
type UsageRole =
  | 'diseno_grafico'
  | 'diseno_3d_video'
  | 'impresion_rip'
  | 'corte_cnc_laser'
  | 'ventas_atencion'
  | 'administracion'
  | 'taller_produccion'
  | 'general';

interface AiIssueItem {
  component: string;
  status: 'bien' | 'atencion' | 'critico';
  detail: string;
}

interface AiShoppingItem {
  priority: 'alta' | 'media' | 'baja';
  component: string;
  item: string;
  reason: string;
}

interface HardwareDiagnosticRow {
  id: string;
  organization_id: string;
  branch_id: string;
  device_id: string;
  hostname: string;
  usage_role: UsageRole;
  usage_notes: string;
  hardware_fingerprint: string;
  previous_hardware_fingerprint: string | null;
  hardware_changed_at: string | null;
  hardware_change_summary: unknown[];
  overall_score: number;
  health_grade: HealthGrade;
  needs_upgrade: boolean;
  summary: string;
  component_grades: Record<string, unknown>;
  recommendations: unknown[];
  hardware_snapshot: Record<string, unknown>;
  ai_review_pending: boolean;
  ai_verdict: HealthGrade | null;
  ai_score: number | null;
  ai_summary: string | null;
  ai_issues: unknown[];
  ai_shopping_list: unknown[];
  ai_model: string | null;
  ai_analyzed_at: string | null;
  mac_addresses?: string[] | null;
  lan_ip?: string | null;
  collected_at: string;
  updated_at: string;
}

interface SupportTicketRow {
  id: string;
  organization_id: string;
  branch_id: string;
  device_id: string | null;
  hostname: string;
  category: TicketCategory;
  severity: TicketSeverity;
  title: string;
  description: string;
  status: TicketStatus;
  resolution_notes: string;
  diagnostic_snapshot: Record<string, unknown>;
  screenshot_data_url: string | null;
  reported_by_name: string;
  reported_by_user: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

interface HardwareAuditHistoryRow {
  id: string;
  device_id: string;
  usage_role: string;
  hardware_fingerprint: string;
  change_summary: unknown[];
  overall_score: number;
  health_grade: HealthGrade;
  recorded_at: string;
}

interface ComponentBreakdown {
  key: 'cpu' | 'ram' | 'gpu' | 'motherboard' | 'disks' | 'network';
  label: string;
  grade: ComponentGradeLevel;
  spec: string;
}

interface HardwareRecommendation {
  severity: 'alta' | 'media' | 'baja';
  component: string;
  reason: string;
  suggestedPurchase: string;
}

interface HostHealthEntry {
  deviceId: string;
  device: Device | null;
  diagnostic: HardwareDiagnosticRow | null;
  displayName: string;
  assignedAssets: Asset[];
  primaryTarget: Target | null;
  signal: { tone: 'online' | 'recent' | 'offline' | 'idle'; label: string };
  components: ComponentBreakdown[];
  recommendations: HardwareRecommendation[];
  changeSummary: string[];
  aiIssues: AiIssueItem[];
  aiShoppingList: AiShoppingItem[];
  history: HardwareAuditHistoryRow[];
}

const DEVICE_TYPE_LABELS = {
  windows_bridge: 'Puente Windows',
  android_controller: 'Controlador Android',
} as const;

const EQUIPMENT_TYPE_OPTIONS = [
  'Impresora',
  'Plotter de corte',
  'Cortadora láser',
  'Impresora DTF / Sublimación',
  'CNC',
  'Pantalla / Kiosco',
] as const;

const TICKET_CATEGORY_LABELS: Record<TicketCategory, string> = {
  impresion: 'Impresión',
  hardware: 'Hardware',
  red: 'Red',
  software: 'Software',
  general: 'General',
};

const TICKET_SEVERITY_LABELS: Record<TicketSeverity, string> = {
  alta: 'Alta',
  media: 'Media',
  baja: 'Baja',
};

const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  abierto: 'Abierto',
  en_proceso: 'En proceso',
  resuelto: 'Resuelto',
};

const USAGE_ROLES: Array<{ value: UsageRole; label: string }> = [
  { value: 'diseno_grafico', label: 'Diseño Gráfico y Vectorial' },
  { value: 'diseno_3d_video', label: 'Diseño 3D / Video / Render' },
  { value: 'impresion_rip', label: 'Impresión Gran Formato / RIP' },
  { value: 'corte_cnc_laser', label: 'Corte Láser / CNC / Plotter' },
  { value: 'ventas_atencion', label: 'Ventas / Atención al Cliente' },
  { value: 'administracion', label: 'Administración / Contabilidad' },
  { value: 'taller_produccion', label: 'Producción / Taller' },
  { value: 'general', label: 'Oficina / Uso General' },
];

const USAGE_ROLE_LABELS: Record<UsageRole, string> = Object.fromEntries(
  USAGE_ROLES.map((item) => [item.value, item.label]),
) as Record<UsageRole, string>;

const TRIGGER_ACTIONS = ['play', 'pause_resume', 'cancel', 'macro', 'sequence'] as const;

const HEALTH_GRADE_META: Record<HealthGrade, { label: string; toneClass: string }> = {
  optimo: { label: 'Óptimo', toneClass: 'is-optimo' },
  bueno: { label: 'Bueno', toneClass: 'is-bueno' },
  requiere_mejora: { label: 'Requiere mejora', toneClass: 'is-mejora' },
  obsoleto: { label: 'Obsoleto', toneClass: 'is-obsoleto' },
};

const COMPONENT_GRADE_LABELS: Record<ComponentGradeLevel, string> = {
  optimo: 'Óptimo',
  aceptable: 'Aceptable',
  atencion: 'Atención',
  critico: 'Crítico',
};

const COMPONENT_SPECS: Array<{
  key: ComponentBreakdown['key'];
  label: string;
  gradeKeys: string[];
  snapshotKeys: string[];
}> = [
  { key: 'cpu', label: 'CPU', gradeKeys: ['cpu', 'processor', 'procesador'], snapshotKeys: ['cpu', 'cpuModel', 'processor'] },
  { key: 'ram', label: 'RAM', gradeKeys: ['ram', 'memory', 'memoria'], snapshotKeys: ['ram', 'memory', 'ramSummary'] },
  { key: 'gpu', label: 'GPU', gradeKeys: ['gpu', 'graphics', 'video', 'grafica'], snapshotKeys: ['gpu', 'gpuName', 'graphics'] },
  {
    key: 'motherboard',
    label: 'Placa madre',
    gradeKeys: ['motherboard', 'board', 'mainboard', 'placa_madre', 'placa'],
    snapshotKeys: ['motherboard', 'board', 'mainboard'],
  },
  {
    key: 'disks',
    label: 'Discos',
    gradeKeys: ['disks', 'disk', 'storage', 'drives', 'discos', 'almacenamiento'],
    snapshotKeys: ['disks', 'storage', 'diskSummary', 'drives'],
  },
  {
    key: 'network',
    label: 'Red',
    gradeKeys: ['network', 'net', 'nic', 'red'],
    snapshotKeys: ['network', 'nic', 'networkSummary'],
  },
];

function createPairingCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const random = crypto.getRandomValues(new Uint8Array(24));
  const body = Array.from(random, (value) => alphabet[value % alphabet.length]).join('');
  return `VC-${body.slice(0, 8)}-${body.slice(8, 16)}-${body.slice(16)}`;
}

async function digestPairingCode(code: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

function safeProfileKey(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function timeLabel(value: string | null | undefined): string {
  if (!value) return 'Sin actividad registrada';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('es-EC', { dateStyle: 'medium', timeStyle: 'short' });
}

function getDeviceSignal(lastSeenAt: string | null | undefined): {
  tone: 'online' | 'recent' | 'offline' | 'idle';
  label: string;
} {
  if (!lastSeenAt) return { tone: 'idle', label: 'Sin actividad' };
  const ts = new Date(lastSeenAt).getTime();
  if (Number.isNaN(ts)) return { tone: 'idle', label: 'Sin actividad' };
  const ageMs = Date.now() - ts;
  if (ageMs < 3 * 60_000) return { tone: 'online', label: 'En línea' };
  if (ageMs < 30 * 60_000) return { tone: 'recent', label: 'Reciente' };
  return { tone: 'offline', label: 'Sin señal' };
}

function isMissingDiagnosticsTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    (msg.includes('device_hardware_diagnostics') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

function isMissingDiagnosticNetworkColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    ((msg.includes('mac_addresses') || msg.includes('lan_ip')) && (msg.includes('column') || msg.includes('schema cache')))
  );
}

function isMissingTicketsTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === 'PGRST205' ||
    (msg.includes('pc_support_tickets') && (msg.includes('does not exist') || msg.includes('schema cache')))
  );
}

function normalizeMacAddresses(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const list: string[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      list.push(item.trim());
    }
  }
  return list;
}

function extractFreedMb(ackPayload: unknown): number | null {
  if (!ackPayload || typeof ackPayload !== 'object' || Array.isArray(ackPayload)) return null;
  const obj = ackPayload as Record<string, unknown>;
  const mbKeys = ['freedMb', 'freed_mb', 'freedMB', 'liberatedMb', 'cleanedMb', 'mbFreed'];
  for (const key of mbKeys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val * 10) / 10;
    if (typeof val === 'string' && val.trim() && Number.isFinite(Number(val))) {
      return Math.round(Number(val) * 10) / 10;
    }
  }
  const bytesVal = obj.freedBytes ?? obj.freed_bytes;
  if (typeof bytesVal === 'number' && Number.isFinite(bytesVal)) {
    return Math.round((bytesVal / (1024 * 1024)) * 10) / 10;
  }
  return null;
}

function extractAckMessage(ackPayload: unknown): string {
  if (!ackPayload || typeof ackPayload !== 'object' || Array.isArray(ackPayload)) return '';
  const obj = ackPayload as Record<string, unknown>;
  return typeof obj.message === 'string' ? obj.message.trim() : '';
}

function normalizeComponentGrade(raw: unknown): ComponentGradeLevel {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'optimo' || val === 'optimal' || val === 'excellent') return 'optimo';
  if (val === 'aceptable' || val === 'acceptable' || val === 'bueno' || val === 'good' || val === 'ok') return 'aceptable';
  if (val === 'atencion' || val === 'warning' || val === 'warn' || val === 'requiere_mejora' || val === 'fair') return 'atencion';
  if (val === 'critico' || val === 'critical' || val === 'obsoleto' || val === 'malo' || val === 'bad' || val === 'poor') return 'critico';
  return 'aceptable';
}

function extractSnapshotText(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
  if (Array.isArray(raw)) {
    const parts = raw.map(extractSnapshotText).filter(Boolean);
    return parts.slice(0, 2).join(' · ');
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const candidate =
      obj.summary ??
      obj.spec ??
      obj.detail ??
      obj.model ??
      obj.name ??
      obj.label ??
      obj.description;
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    const totalGb = typeof obj.totalGb === 'number' ? `${obj.totalGb} GB` : '';
    const type = typeof obj.type === 'string' ? obj.type : '';
    const speed = typeof obj.speedMhz === 'number' ? `${obj.speedMhz} MHz` : typeof obj.linkSpeedMbps === 'number' ? `${obj.linkSpeedMbps} Mbps` : '';
    return [totalGb, type, speed].filter(Boolean).join(' · ');
  }
  return '';
}

function parseComponentBreakdowns(
  componentGrades: Record<string, unknown> | null | undefined,
  snapshot: Record<string, unknown> | null | undefined,
): ComponentBreakdown[] {
  const gradesObj = componentGrades && typeof componentGrades === 'object' ? componentGrades : {};
  const snapObj = snapshot && typeof snapshot === 'object' ? snapshot : {};

  return COMPONENT_SPECS.map((specDef) => {
    let rawGradeEntry: unknown;
    for (const k of specDef.gradeKeys) {
      if (k in gradesObj && gradesObj[k] != null) {
        rawGradeEntry = gradesObj[k];
        break;
      }
    }

    let grade: ComponentGradeLevel = 'aceptable';
    let specText = '';

    if (typeof rawGradeEntry === 'string') {
      grade = normalizeComponentGrade(rawGradeEntry);
    } else if (rawGradeEntry && typeof rawGradeEntry === 'object') {
      const entry = rawGradeEntry as Record<string, unknown>;
      grade = normalizeComponentGrade(entry.grade ?? entry.status ?? entry.level);
      specText = extractSnapshotText(entry.spec ?? entry.summary ?? entry.detail ?? entry.model ?? entry.label ?? entry.reason);
    }

    if (!specText) {
      for (const sk of specDef.snapshotKeys) {
        if (sk in snapObj && snapObj[sk] != null) {
          specText = extractSnapshotText(snapObj[sk]);
          if (specText) break;
        }
      }
    }

    return {
      key: specDef.key,
      label: specDef.label,
      grade,
      spec: specText || 'Sin detalle',
    };
  });
}

function parseRecommendations(rawList: unknown): HardwareRecommendation[] {
  if (!Array.isArray(rawList)) return [];
  const weight: Record<HardwareRecommendation['severity'], number> = { alta: 0, media: 1, baja: 2 };
  const parsed: HardwareRecommendation[] = [];

  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const rawSev = String(rec.severity ?? rec.priority ?? 'media').trim().toLowerCase();
    const severity: HardwareRecommendation['severity'] =
      rawSev === 'alta' || rawSev === 'high' || rawSev === 'critica' || rawSev === 'critical'
        ? 'alta'
        : rawSev === 'baja' || rawSev === 'low'
          ? 'baja'
          : 'media';
    const component = String(rec.component ?? rec.area ?? rec.title ?? 'Hardware').trim();
    const reason = String(rec.reason ?? rec.motivo ?? rec.detail ?? rec.description ?? '').trim();
    const suggestedPurchase = String(
      rec.suggestedPurchase ?? rec.suggested_purchase ?? rec.compra_sugerida ?? rec.purchase ?? rec.recommendation ?? rec.action ?? '',
    ).trim();

    if (!component && !reason && !suggestedPurchase) continue;
    parsed.push({
      severity,
      component: component || 'Componente',
      reason: reason || 'Mejora recomendada por auditoría de PC.',
      suggestedPurchase: suggestedPurchase || 'Evaluar reemplazo o ampliación compatible.',
    });
  }

  return parsed.sort((a, b) => weight[a.severity] - weight[b.severity]);
}

function normalizeUsageRole(raw: unknown): UsageRole {
  const val = typeof raw === 'string' ? raw.trim() : '';
  return val in USAGE_ROLE_LABELS ? (val as UsageRole) : 'impresion_rip';
}

function parseChangeSummary(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => (typeof item === 'string' ? item.trim() : item && typeof item === 'object' ? JSON.stringify(item) : ''))
    .filter(Boolean);
}

function parseAiIssues(raw: unknown): AiIssueItem[] {
  if (!Array.isArray(raw)) return [];
  const list: AiIssueItem[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      list.push({ component: 'General', status: 'atencion', detail: item.trim() });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawStatus = String(obj.status ?? obj.severity ?? 'atencion').trim().toLowerCase();
    const status: AiIssueItem['status'] =
      rawStatus === 'bien' || rawStatus === 'ok' || rawStatus === 'optimo' || rawStatus === 'bueno'
        ? 'bien'
        : rawStatus === 'critico' || rawStatus === 'critical' || rawStatus === 'alta'
          ? 'critico'
          : 'atencion';
    const component = String(obj.component ?? obj.area ?? 'Hardware').trim();
    const detail = String(obj.detail ?? obj.reason ?? obj.message ?? '').trim();
    if (detail) list.push({ component: component || 'Hardware', status, detail });
  }
  return list;
}

function parseAiShoppingList(raw: unknown): AiShoppingItem[] {
  if (!Array.isArray(raw)) return [];
  const weight: Record<AiShoppingItem['priority'], number> = { alta: 0, media: 1, baja: 2 };
  const list: AiShoppingItem[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      list.push({ priority: 'media', component: 'Hardware', item: item.trim(), reason: 'Mejora recomendada por IA.' });
      continue;
    }
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const rawPri = String(obj.priority ?? obj.severity ?? 'media').trim().toLowerCase();
    const priority: AiShoppingItem['priority'] =
      rawPri === 'alta' || rawPri === 'high' ? 'alta' : rawPri === 'baja' || rawPri === 'low' ? 'baja' : 'media';
    const component = String(obj.component ?? obj.area ?? 'Hardware').trim();
    const buyItem = String(obj.item ?? obj.suggestedPurchase ?? obj.purchase ?? '').trim();
    const reason = String(obj.reason ?? obj.motivo ?? obj.detail ?? '').trim();
    if (buyItem) {
      list.push({ priority, component: component || 'Hardware', item: buyItem, reason: reason || 'Recomendado por análisis IA.' });
    }
  }
  return list.sort((a, b) => weight[a.priority] - weight[b.priority]);
}

function buildExternalAiPrompt(entry: HostHealthEntry, role: UsageRole, notes: string): string {
  const diag = entry.diagnostic;
  const roleLabel = USAGE_ROLE_LABELS[role] ?? role;
  const lines = [
    `Analiza esta PC del taller/oficina de Visual Corp según su rol de uso real:`,
    `- Equipo: ${entry.displayName}`,
    `- Rol asignado: ${roleLabel} (${role})`,
    `- Notas de uso: ${notes.trim() || 'Sin notas adicionales'}`,
    `- Impresoras asignadas: ${entry.assignedAssets.length ? entry.assignedAssets.map((a) => a.name).join(', ') : 'Ninguna'}`,
  ];
  if (diag) {
    lines.push(`- Puntaje base agente: ${diag.overall_score}/100 (${diag.health_grade})`);
    if (entry.changeSummary.length) {
      lines.push(`- Cambios recientes de hardware: ${entry.changeSummary.join('; ')}`);
    }
    lines.push(`- Componentes detectados:`);
    for (const c of entry.components) {
      lines.push(`  * ${c.label} (${c.grade}): ${c.spec}`);
    }
    lines.push(`- Snapshot técnico: ${JSON.stringify(diag.hardware_snapshot)}`);
  }
  lines.push(
    '',
    'Indica en español: 1) Veredicto (óptimo, bueno, requiere mejora u obsoleto) y puntaje /100, 2) Qué componentes están bien y cuáles tienen cuello de botella para ese rol, 3) Lista exacta de compras/mejoras ordenadas por prioridad.',
  );
  return lines.join('\n');
}

async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export function PrinterFleetWorkspace() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { organizationId, user, hasPermission } = useAuth();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [tab, setTab] = useState<PageTab>('control');
  const approveSessionId = searchParams.get('aprobar_pc')?.trim() || '';
  const approveShortCode = searchParams.get('codigo')?.trim().toUpperCase() || '';
  const [approveBranchId, setApproveBranchId] = useState('');
  const [approvePrinterId, setApprovePrinterId] = useState('');
  const [approveBranchAssets, setApproveBranchAssets] = useState<Asset[]>([]);
  const [approvingQr, setApprovingQr] = useState(false);
  const [approveQrError, setApproveQrError] = useState('');
  const [assets, setAssets] = useState<Asset[]>([]);
  const [targets, setTargets] = useState<Target[]>([]);
  const [devices, setDevices] = useState<Device[]>([]);
  const [pairings, setPairings] = useState<PairingCode[]>([]);
  const [profiles, setProfiles] = useState<ProgramProfile[]>([]);
  const [triggers, setTriggers] = useState<TriggerBinding[]>([]);
  const [commands, setCommands] = useState<CommandRow[]>([]);
  const [diagnostics, setDiagnostics] = useState<HardwareDiagnosticRow[]>([]);
  const [auditHistory, setAuditHistory] = useState<HardwareAuditHistoryRow[]>([]);
  const [diagnosticsSchemaMissing, setDiagnosticsSchemaMissing] = useState(false);
  const [latestBridgeVersion, setLatestBridgeVersion] = useState<string>('');
  const [massUpdatingFleet, setMassUpdatingFleet] = useState(false);
  const [hardwareFilter, setHardwareFilter] = useState<HardwareFilter>('all');
  const [auditingDeviceId, setAuditingDeviceId] = useState<string | null>(null);
  const [runningHostAction, setRunningHostAction] = useState<{
    deviceId: string;
    action: 'pc_cleanup' | 'pc_power' | 'wake_lan';
  } | null>(null);
  const [analyzingDeviceIds, setAnalyzingDeviceIds] = useState<Record<string, boolean>>({});
  const [batchAnalyzing, setBatchAnalyzing] = useState(false);
  const [savingUsageDeviceId, setSavingUsageDeviceId] = useState<string | null>(null);
  const [usageDrafts, setUsageDrafts] = useState<Record<string, { role: UsageRole; notes: string }>>({});
  const [supportTickets, setSupportTickets] = useState<SupportTicketRow[]>([]);
  const [ticketsSchemaMissing, setTicketsSchemaMissing] = useState(false);
  const [ticketFilter, setTicketFilter] = useState<TicketFilter>('all');
  const [ticketNoteDrafts, setTicketNoteDrafts] = useState<Record<string, string>>({});
  const [updatingTicketId, setUpdatingTicketId] = useState<string | null>(null);
  const [newTicketModalOpen, setNewTicketModalOpen] = useState(false);
  const [creatingTicket, setCreatingTicket] = useState(false);
  const [newTicketForm, setNewTicketForm] = useState<{
    deviceId: string;
    hostname: string;
    category: TicketCategory;
    severity: TicketSeverity;
    title: string;
    description: string;
    screenshotDataUrl: string;
  }>({
    deviceId: '',
    hostname: '',
    category: 'general',
    severity: 'media',
    title: '',
    description: '',
    screenshotDataUrl: '',
  });
  const [selectedPrinterId, setSelectedPrinterId] = useState('');
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [deviceType, setDeviceType] = useState<'windows_bridge' | 'android_controller'>('windows_bridge');
  const [activePairingCode, setActivePairingCode] = useState('');
  const [pairingPrinterId, setPairingPrinterId] = useState('');
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<{
    title: string;
    description: string;
    tone?: 'danger' | 'warning';
    destructive?: boolean;
    confirmLabel?: string;
    action: () => Promise<void>;
  } | null>(null);
  const [assetForm, setAssetForm] = useState({
    assetCode: '',
    name: '',
    equipmentType: 'Impresora',
    manufacturer: '',
    model: '',
    location: '',
  });
  const [editingAssetId, setEditingAssetId] = useState('');
  const [profileForm, setProfileForm] = useState({ name: '', programKey: '', processName: '', windowTitle: '', executablePath: '' });
  const [triggerForm, setTriggerForm] = useState({ profileId: '', key: '', action: 'play', payload: '{}', requiresConfirmation: false });

  const canViewBranch = useCallback(
    (targetBranchId: string) => {
      if (!targetBranchId) return false;
      return hasPermission('printer_remote', 'view', targetBranchId);
    },
    [hasPermission],
  );

  const canManageBranch = useCallback(
    (targetBranchId: string) => {
      if (!targetBranchId) return false;
      return hasPermission('printer_remote', 'manage', targetBranchId);
    },
    [hasPermission],
  );

  const canView = useMemo(() => canViewBranch(branchId), [branchId, canViewBranch]);
  const canManage = useMemo(() => canManageBranch(branchId), [branchId, canManageBranch]);
  const canManageApproveBranch = useMemo(
    () => canManageBranch(approveBranchId),
    [approveBranchId, canManageBranch],
  );

  const canControl = useMemo(() => {
    if (!branchId) return false;
    return hasPermission('printer_remote', 'edit', branchId);
  }, [branchId, hasPermission]);

  const viewableBranches = useMemo(
    () => branches.filter((branch) => canViewBranch(branch.id)),
    [branches, canViewBranch],
  );

  const activeAssets = useMemo(() => assets.filter((asset) => asset.status !== 'Retirado'), [assets]);
  const selectedAsset = useMemo(() => activeAssets.find((asset) => asset.id === selectedPrinterId) ?? null, [activeAssets, selectedPrinterId]);
  const selectedTarget = useMemo(
    () => targets.find((target) => target.printer_asset_id === selectedPrinterId && target.active) ?? null,
    [targets, selectedPrinterId],
  );
  const targetIdByPrinterAssetId = useMemo(() => {
    const map: Record<string, string> = {};
    for (const target of targets) {
      if (target.active && target.printer_asset_id) {
        map[target.printer_asset_id] = target.id;
      }
    }
    return map;
  }, [targets]);
  const pairingTarget = useMemo(
    () => targets.find((target) => target.printer_asset_id === pairingPrinterId && target.active) ?? null,
    [pairingPrinterId, targets],
  );
  const activeBridges = useMemo(
    () => devices.filter((device) => device.device_type === 'windows_bridge' && device.status === 'active'),
    [devices],
  );
  const windowsDevices = useMemo(
    () => devices.filter((device) => device.device_type === 'windows_bridge'),
    [devices],
  );
  const androidDevices = useMemo(
    () => devices.filter((device) => device.device_type === 'android_controller'),
    [devices],
  );
  const revokedDevices = useMemo(
    () => devices.filter((device) => device.status === 'revoked'),
    [devices],
  );

  const diagnosticByDeviceId = useMemo(() => {
    const map = new Map<string, HardwareDiagnosticRow>();
    for (const row of diagnostics) {
      map.set(row.device_id, row);
    }
    return map;
  }, [diagnostics]);

  const historyByDeviceId = useMemo(() => {
    const map = new Map<string, HardwareAuditHistoryRow[]>();
    for (const row of auditHistory) {
      const list = map.get(row.device_id) ?? [];
      list.push(row);
      map.set(row.device_id, list);
    }
    return map;
  }, [auditHistory]);

  const hostHealthEntries = useMemo<HostHealthEntry[]>(() => {
    const seenIds = new Set<string>();
    const entries: HostHealthEntry[] = [];

    const buildEntry = (device: Device | null, diag: HardwareDiagnosticRow | null): HostHealthEntry => {
      const deviceId = device?.id ?? diag?.device_id ?? '';
      const deviceTargets = targets.filter((t) => t.active && t.bridge_device_id === deviceId);
      const assignedAssets = deviceTargets
        .map((t) => activeAssets.find((a) => a.id === t.printer_asset_id))
        .filter((a): a is Asset => Boolean(a));
      return {
        deviceId,
        device,
        diagnostic: diag,
        displayName: diag?.hostname || device?.display_name || 'PC Host',
        assignedAssets,
        primaryTarget: deviceTargets[0] ?? null,
        signal: getDeviceSignal(device?.last_seen_at),
        components: diag ? parseComponentBreakdowns(diag.component_grades, diag.hardware_snapshot) : [],
        recommendations: diag ? parseRecommendations(diag.recommendations) : [],
        changeSummary: diag ? parseChangeSummary(diag.hardware_change_summary) : [],
        aiIssues: diag ? parseAiIssues(diag.ai_issues) : [],
        aiShoppingList: diag ? parseAiShoppingList(diag.ai_shopping_list) : [],
        history: historyByDeviceId.get(deviceId) ?? [],
      };
    };

    for (const bridge of activeBridges) {
      seenIds.add(bridge.id);
      entries.push(buildEntry(bridge, diagnosticByDeviceId.get(bridge.id) ?? null));
    }

    for (const diag of diagnostics) {
      if (seenIds.has(diag.device_id)) continue;
      const dev = devices.find((d) => d.id === diag.device_id) ?? null;
      if (dev?.status === 'revoked') continue;
      entries.push(buildEntry(dev, diag));
    }

    return entries;
  }, [activeAssets, activeBridges, devices, diagnosticByDeviceId, diagnostics, historyByDeviceId, targets]);

  const pendingAiEntries = useMemo(
    () => hostHealthEntries.filter((entry) => Boolean(entry.diagnostic?.ai_review_pending)),
    [hostHealthEntries],
  );

  const hardwareKpis = useMemo(() => {
    const audited = hostHealthEntries.filter((e) => Boolean(e.diagnostic));
    const healthy = audited.filter((e) => {
      const grade = e.diagnostic?.ai_verdict ?? e.diagnostic?.health_grade;
      return grade === 'optimo' || grade === 'bueno';
    }).length;
    const needsImprovement = audited.filter(
      (e) => (e.diagnostic?.ai_verdict ?? e.diagnostic?.health_grade) === 'requiere_mejora',
    ).length;
    const obsolete = audited.filter(
      (e) => (e.diagnostic?.ai_verdict ?? e.diagnostic?.health_grade) === 'obsoleto',
    ).length;
    return {
      totalHosts: hostHealthEntries.length,
      auditedCount: audited.length,
      healthy,
      needsImprovement,
      obsolete,
      pendingAi: pendingAiEntries.length,
    };
  }, [hostHealthEntries, pendingAiEntries.length]);

  const filteredHostHealth = useMemo(() => {
    if (hardwareFilter === 'needs_action') {
      return hostHealthEntries.filter((entry) => {
        if (!entry.diagnostic) return false;
        const effectiveGrade = entry.diagnostic.ai_verdict ?? entry.diagnostic.health_grade;
        return (
          entry.diagnostic.needs_upgrade ||
          effectiveGrade === 'requiere_mejora' ||
          effectiveGrade === 'obsoleto' ||
          entry.recommendations.length > 0 ||
          entry.aiShoppingList.length > 0
        );
      });
    }
    if (hardwareFilter === 'healthy') {
      return hostHealthEntries.filter((entry) => {
        if (!entry.diagnostic) return false;
        const effectiveGrade = entry.diagnostic.ai_verdict ?? entry.diagnostic.health_grade;
        return effectiveGrade === 'optimo' || effectiveGrade === 'bueno';
      });
    }
    return hostHealthEntries;
  }, [hardwareFilter, hostHealthEntries]);

  const [fleetTelemetryByDeviceId, setFleetTelemetryByDeviceId] = useState<Record<string, FleetDeviceTelemetrySummary>>({});

  const fleetHealthByDeviceId = useMemo<Record<string, FleetDeviceHealthSummary>>(() => {
    const map: Record<string, FleetDeviceHealthSummary> = {};
    for (const diag of diagnostics) {
      const effectiveGrade = diag.ai_verdict ?? diag.health_grade;
      const effectiveScore = diag.ai_score ?? diag.overall_score;
      map[diag.device_id] = {
        healthGrade: effectiveGrade,
        overallScore: effectiveScore,
        needsUpgrade: diag.needs_upgrade,
      };
    }
    return map;
  }, [diagnostics]);

  const ticketCounts = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let resolved = 0;
    for (const ticket of supportTickets) {
      if (ticket.status === 'abierto') open += 1;
      else if (ticket.status === 'en_proceso') inProgress += 1;
      else if (ticket.status === 'resuelto') resolved += 1;
    }
    return {
      total: supportTickets.length,
      open,
      inProgress,
      resolved,
      active: open + inProgress,
    };
  }, [supportTickets]);

  const filteredSupportTickets = useMemo(() => {
    if (ticketFilter === 'all') return supportTickets;
    return supportTickets.filter((ticket) => ticket.status === ticketFilter);
  }, [supportTickets, ticketFilter]);

  const onlineWolRelayHosts = useMemo(
    () =>
      hostHealthEntries.filter(
        (entry) =>
          entry.device?.status === 'active' &&
          entry.signal.tone === 'online' &&
          Boolean(entry.primaryTarget),
      ),
    [hostHealthEntries],
  );
  const profilesForSelectedTarget = useMemo(
    () => profiles.filter((profile) => profile.target_id === selectedTarget?.id),
    [profiles, selectedTarget?.id],
  );
  const currentProfile = useMemo(
    () => profilesForSelectedTarget.find((profile) => profile.id === selectedProfileId) ?? profilesForSelectedTarget[0] ?? null,
    [profilesForSelectedTarget, selectedProfileId],
  );
  const selectedTriggerProfileId = profilesForSelectedTarget.some((profile) => profile.id === triggerForm.profileId)
    ? triggerForm.profileId
    : currentProfile?.id ?? '';
  useEffect(() => {
    let active = true;
    void fetch('https://api.github.com/repos/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((rel: { tag_name?: string } | null) => {
        if (!active || !rel?.tag_name) return;
        setLatestBridgeVersion(String(rel.tag_name).replace(/^v/i, '').trim());
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const fleetRipAlerts = useMemo(() => {
    const out: Array<{ host: string; category: string; message: string }> = [];
    for (const tel of Object.values(fleetTelemetryByDeviceId)) {
      if (Array.isArray(tel.ripAlertSummary) && tel.ripAlertSummary.length > 0) {
        const top = tel.ripAlertSummary[0];
        if (top?.message) {
          out.push({
            host: tel.hostname || tel.deviceId.slice(0, 8),
            category: top.category || 'RIP',
            message: top.message,
          });
        }
      }
    }
    return out;
  }, [fleetTelemetryByDeviceId]);

  const outdatedOnlineTargets = useMemo(() => {
    if (!latestBridgeVersion) return [];
    const nowMs = Date.now();
    return targets.filter((t) => {
      if (!t.active || !t.bridge_device_id) return false;
      const tel = fleetTelemetryByDeviceId[t.bridge_device_id];
      const ts = tel?.updatedAt ? Date.parse(tel.updatedAt) : 0;
      if (!ts || nowMs - ts > 3 * 60_000) return false;
      if (!tel?.bridgeVersion) return false;
      return compareSemverSimple(tel.bridgeVersion, latestBridgeVersion) < 0;
    });
  }, [targets, fleetTelemetryByDeviceId, latestBridgeVersion]);

  const profileTriggers = useMemo(
    () => triggers.filter((trigger) => trigger.program_profile_id === currentProfile?.id && trigger.enabled),
    [currentProfile, triggers],
  );

  const refreshBranches = useCallback(async () => {
    if (!supabase || !organizationId) return;
    const { data, error: queryError } = await supabase
      .from('branches')
      .select('id,name,code')
      .eq('organization_id', organizationId)
      .eq('active', true)
      .order('name');
    if (queryError) throw queryError;
    const isVisualCorp = (branch: Branch) =>
      (branch.code ?? '').trim().toUpperCase() === 'VIS' || /visual\s*corp/i.test(branch.name ?? '');
    const rows = ([...(data ?? [])] as Branch[]).sort((a, b) => {
      const aPri = isVisualCorp(a) ? 0 : 1;
      const bPri = isVisualCorp(b) ? 0 : 1;
      if (aPri !== bPri) return aPri - bPri;
      return (a.name ?? '').localeCompare(b.name ?? '', 'es', { sensitivity: 'base' });
    });
    setBranches(rows);
    const accessibleRows = rows.filter((row) => canViewBranch(row.id));
    const preferredRows = accessibleRows.length > 0 ? accessibleRows : rows;
    setBranchId((current) => (preferredRows.some((row) => row.id === current) ? current : preferredRows[0]?.id ?? ''));
  }, [canViewBranch, organizationId]);

  const refreshWorkspace = useCallback(async () => {
    if (!supabase || !organizationId || !branchId || !canView) return;
    setRefreshing(true);
    setError('');
    try {
      const [
        assetResult,
        targetResult,
        deviceResult,
        pairingResult,
        profileResult,
        triggerResult,
        commandResult,
        diagResult,
        historyResult,
        ticketsResult,
        fleetTelemetryResult,
      ] = await Promise.all([
        supabase
          .from('equipment_assets')
          .select('id,asset_code,name,equipment_type,branch_id,manufacturer,model,status,location')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .or(
            [
              'equipment_type.ilike.%impresor%',
              'equipment_type.ilike.%plotter%',
              'equipment_type.ilike.%laser%',
              'equipment_type.ilike.%láser%',
              'equipment_type.ilike.%cnc%',
              'equipment_type.ilike.%dtf%',
              'equipment_type.ilike.%corte%',
              'equipment_type.ilike.%sublimacion%',
              'equipment_type.ilike.%sublimación%',
              'equipment_type.ilike.%pantalla%',
              'equipment_type.ilike.%kiosco%',
            ].join(','),
          )
          .order('name'),
        supabase
          .from('printer_control_targets')
          .select('id,branch_id,printer_asset_id,bridge_device_id,active')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false }),
        supabase
          .from('printer_controller_devices')
          .select('id,branch_id,device_type,display_name,assigned_person,assigned_area,station_role,status,created_at,last_seen_at,revoked_at')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false }),
        supabase
          .from('printer_pairing_codes')
          .select('id,device_type,printer_asset_id,created_at,expires_at,attempt_count,consumed_at,revoked_at')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false })
          .limit(20),
        supabase
          .from('printer_program_profiles')
          .select('id,target_id,profile_key,display_name,program_key,target_process_name,target_window_title,target_executable_path,settings,active')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .eq('active', true)
          .order('display_name'),
        supabase
          .from('printer_trigger_bindings')
          .select('id,target_id,program_profile_id,trigger_key,action_type,action_payload,enabled,requires_confirmation')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .eq('enabled', true)
          .order('trigger_key'),
        supabase
          .from('printer_remote_commands')
          .select('id,printer_asset_id,device_id,action_key,source,status,created_at,acknowledged_at,error_message')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false })
          .limit(80),
        supabase
          .from('device_hardware_diagnostics')
          .select(
            'id,organization_id,branch_id,device_id,hostname,usage_role,usage_notes,hardware_fingerprint,previous_hardware_fingerprint,hardware_changed_at,hardware_change_summary,overall_score,health_grade,needs_upgrade,summary,component_grades,recommendations,hardware_snapshot,ai_review_pending,ai_verdict,ai_score,ai_summary,ai_issues,ai_shopping_list,ai_model,ai_analyzed_at,mac_addresses,lan_ip,collected_at,updated_at',
          )
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('overall_score', { ascending: true }),
        supabase
          .from('device_hardware_audit_history')
          .select('id,device_id,usage_role,hardware_fingerprint,change_summary,overall_score,health_grade,recorded_at')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('recorded_at', { ascending: false })
          .limit(40),
        supabase
          .from('pc_support_tickets')
          .select(
            'id,organization_id,branch_id,device_id,hostname,category,severity,title,description,status,resolution_notes,diagnostic_snapshot,screenshot_data_url,reported_by_name,reported_by_user,resolved_by,resolved_at,created_at,updated_at',
          )
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('created_at', { ascending: false })
          .limit(80),
        supabase
          .from('fleet_device_telemetry')
          .select('device_id,hostname,disk_free_percent,mounted_drives,bridge_version,tailscale_online,rip_alerts_count,rip_alert_summary,daily_printed_sqm,updated_at')
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId),
      ]);

      const coreFailed = [
        assetResult,
        targetResult,
        deviceResult,
        pairingResult,
        profileResult,
        triggerResult,
        commandResult,
      ].find((result) => result.error);
      if (coreFailed?.error) throw coreFailed.error;

      let resolvedDiagError = diagResult.error;
      let resolvedDiagData = diagResult.data as HardwareDiagnosticRow[] | null;

      if (resolvedDiagError && isMissingDiagnosticNetworkColumnError(resolvedDiagError)) {
        const fallbackDiag = await supabase
          .from('device_hardware_diagnostics')
          .select(
            'id,organization_id,branch_id,device_id,hostname,usage_role,usage_notes,hardware_fingerprint,previous_hardware_fingerprint,hardware_changed_at,hardware_change_summary,overall_score,health_grade,needs_upgrade,summary,component_grades,recommendations,hardware_snapshot,ai_review_pending,ai_verdict,ai_score,ai_summary,ai_issues,ai_shopping_list,ai_model,ai_analyzed_at,collected_at,updated_at',
          )
          .eq('organization_id', organizationId)
          .eq('branch_id', branchId)
          .order('overall_score', { ascending: true });
        resolvedDiagError = fallbackDiag.error;
        resolvedDiagData = fallbackDiag.data as HardwareDiagnosticRow[] | null;
      }

      if (resolvedDiagError) {
        if (isMissingDiagnosticsTableError(resolvedDiagError)) {
          setDiagnosticsSchemaMissing(true);
          setDiagnostics([]);
        } else {
          setDiagnosticsSchemaMissing(false);
          setDiagnostics([]);
        }
      } else {
        setDiagnosticsSchemaMissing(false);
        const rows = (resolvedDiagData ?? []).map((row) => ({
          ...row,
          usage_role: normalizeUsageRole(row.usage_role),
          usage_notes: typeof row.usage_notes === 'string' ? row.usage_notes : '',
          hardware_change_summary: Array.isArray(row.hardware_change_summary) ? row.hardware_change_summary : [],
          ai_issues: Array.isArray(row.ai_issues) ? row.ai_issues : [],
          ai_shopping_list: Array.isArray(row.ai_shopping_list) ? row.ai_shopping_list : [],
          mac_addresses: normalizeMacAddresses(row.mac_addresses),
          lan_ip: typeof row.lan_ip === 'string' && row.lan_ip.trim() ? row.lan_ip.trim() : null,
        }));
        setDiagnostics(rows);
        setUsageDrafts((prev) => {
          const next = { ...prev };
          for (const row of rows) {
            next[row.device_id] = {
              role: normalizeUsageRole(row.usage_role),
              notes: row.usage_notes || '',
            };
          }
          return next;
        });
      }

      if (!historyResult.error && Array.isArray(historyResult.data)) {
        setAuditHistory(historyResult.data as HardwareAuditHistoryRow[]);
      } else {
        setAuditHistory([]);
      }

      if (ticketsResult.error) {
        setTicketsSchemaMissing(isMissingTicketsTableError(ticketsResult.error));
        setSupportTickets([]);
      } else {
        setTicketsSchemaMissing(false);
        const ticketRows = ((ticketsResult.data ?? []) as SupportTicketRow[]).map((ticket) => ({
          ...ticket,
          description: typeof ticket.description === 'string' ? ticket.description : '',
          resolution_notes: typeof ticket.resolution_notes === 'string' ? ticket.resolution_notes : '',
          diagnostic_snapshot:
            ticket.diagnostic_snapshot && typeof ticket.diagnostic_snapshot === 'object' && !Array.isArray(ticket.diagnostic_snapshot)
              ? ticket.diagnostic_snapshot
              : {},
        }));
        setSupportTickets(ticketRows);
        setTicketNoteDrafts((prev) => {
          const next = { ...prev };
          for (const ticket of ticketRows) {
            if (!(ticket.id in next)) {
              next[ticket.id] = ticket.resolution_notes;
            }
          }
          return next;
        });
      }

      const nextAssets = (assetResult.data ?? []) as Asset[];
      const nextTargets = (targetResult.data ?? []) as Target[];
      const nextProfiles = (profileResult.data ?? []) as ProgramProfile[];
      if (!fleetTelemetryResult.error && Array.isArray(fleetTelemetryResult.data)) {
        const telMap: Record<string, FleetDeviceTelemetrySummary> = {};
        for (const row of fleetTelemetryResult.data as Array<{
          device_id: string;
          hostname?: string | null;
          disk_free_percent?: number | null;
          mounted_drives?: Array<{ letter?: string; uncPath?: string; status?: string }> | null;
          bridge_version?: string | null;
          tailscale_online?: boolean | null;
          rip_alerts_count?: number | null;
          rip_alert_summary?: Array<{ category?: string; severity?: string; message?: string }> | null;
          daily_printed_sqm?: number | null;
          updated_at?: string | null;
        }>) {
          if (!row?.device_id) continue;
          telMap[row.device_id] = {
            deviceId: row.device_id,
            hostname: row.hostname ?? null,
            diskFreePercent: typeof row.disk_free_percent === 'number' ? row.disk_free_percent : null,
            mountedDrives: Array.isArray(row.mounted_drives) ? row.mounted_drives : [],
            bridgeVersion: row.bridge_version ?? null,
            tailscaleOnline: row.tailscale_online ?? null,
            ripAlertsCount: typeof row.rip_alerts_count === 'number' ? row.rip_alerts_count : null,
            ripAlertSummary: Array.isArray(row.rip_alert_summary) ? row.rip_alert_summary : [],
            dailyPrintedSqm: typeof row.daily_printed_sqm === 'number' ? row.daily_printed_sqm : null,
            updatedAt: row.updated_at ?? null,
          };
        }
        setFleetTelemetryByDeviceId(telMap);
      } else {
        setFleetTelemetryByDeviceId({});
      }
      setAssets(nextAssets);
      setTargets(nextTargets);
      setDevices((deviceResult.data ?? []) as Device[]);
      setPairings((pairingResult.data ?? []) as PairingCode[]);
      setProfiles(nextProfiles);
      setTriggers((triggerResult.data ?? []) as TriggerBinding[]);
      setCommands((commandResult.data ?? []) as CommandRow[]);
      const nextActiveAssets = nextAssets.filter((asset) => asset.status !== 'Retirado');
      setSelectedPrinterId((current) => (nextActiveAssets.some((asset) => asset.id === current) ? current : nextActiveAssets[0]?.id ?? ''));
      setSelectedProfileId((current) => (nextProfiles.some((profile) => profile.id === current) ? current : nextProfiles[0]?.id ?? ''));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar el registro de control.');
    } finally {
      setRefreshing(false);
    }
  }, [branchId, canView, organizationId]);

  const handleTriggerMassFleetUpdate = useCallback(async () => {
    if (!supabase || !organizationId || !branchId || !user?.id || !outdatedOnlineTargets.length) return;
    setMassUpdatingFleet(true);
    try {
      const expiresAt = new Date(Date.now() + 90_000).toISOString();
      const rowsToInsert = outdatedOnlineTargets.map((t) => ({
        organization_id: organizationId,
        branch_id: branchId,
        target_id: t.id,
        printer_asset_id: t.printer_asset_id,
        device_id: t.bridge_device_id,
        controller_device_id: null,
        requested_by: user.id,
        source: 'web',
        action_key: 'trigger_update',
        payload: { requestedFrom: 'visualcorp-suite-fleet', targetVersion: latestBridgeVersion },
        status: 'queued',
        expires_at: expiresAt,
      }));
      const { error: insErr } = await supabase.from('printer_remote_commands').insert(rowsToInsert);
      if (insErr) throw insErr;
      toast.success(`Actualización remota enviada a ${rowsToInsert.length} equipo(s) desactualizado(s).`);
      await refreshWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo enviar actualización masiva.');
    } finally {
      setMassUpdatingFleet(false);
    }
  }, [organizationId, branchId, user?.id, outdatedOnlineTargets, latestBridgeVersion, refreshWorkspace]);

  useEffect(() => {
    let alive = true;
    if (!supabase || !organizationId) return;
    void refreshBranches().catch((reason) => {
      if (alive) setError(reason instanceof Error ? reason.message : 'No se pudieron cargar las sucursales.');
    });
    return () => {
      alive = false;
    };
  }, [organizationId, refreshBranches]);

  useEffect(() => {
    void refreshWorkspace();
  }, [refreshWorkspace]);

  useEffect(() => {
    if (currentProfile?.id && selectedProfileId !== currentProfile.id) setSelectedProfileId(currentProfile.id);
  }, [currentProfile?.id, selectedProfileId]);

  useEffect(() => {
    if (pairingPrinterId && !assets.some((asset) => asset.id === pairingPrinterId && asset.status !== 'Retirado')) setPairingPrinterId('');
  }, [assets, pairingPrinterId]);

  useEffect(() => {
    if (!approveSessionId) return;
    setApproveQrError('');
    setApprovePrinterId('');
    setApproveBranchId((current) => {
      if (current && branches.some((branch) => branch.id === current)) return current;
      if (branchId && branches.some((branch) => branch.id === branchId)) return branchId;
      return branches[0]?.id ?? '';
    });
  }, [approveSessionId, branchId, branches]);

  useEffect(() => {
    let alive = true;
    if (!approveSessionId || !supabase || !organizationId || !approveBranchId) {
      setApproveBranchAssets([]);
      return;
    }
    if (approveBranchId === branchId) {
      setApproveBranchAssets(activeAssets);
      return;
    }
    void supabase
      .from('equipment_assets')
      .select('id,asset_code,name,equipment_type,branch_id,manufacturer,model,status,location')
      .eq('organization_id', organizationId)
      .eq('branch_id', approveBranchId)
      .or(
        [
          'equipment_type.ilike.%impresor%',
          'equipment_type.ilike.%plotter%',
          'equipment_type.ilike.%laser%',
          'equipment_type.ilike.%láser%',
          'equipment_type.ilike.%cnc%',
          'equipment_type.ilike.%dtf%',
          'equipment_type.ilike.%corte%',
          'equipment_type.ilike.%sublimacion%',
          'equipment_type.ilike.%sublimación%',
          'equipment_type.ilike.%pantalla%',
          'equipment_type.ilike.%kiosco%',
        ].join(','),
      )
      .order('name')
      .then(({ data }) => {
        if (!alive) return;
        const rows = ((data ?? []) as Asset[]).filter((asset) => asset.status !== 'Retirado');
        setApproveBranchAssets(rows);
        setApprovePrinterId((current) => (rows.some((asset) => asset.id === current) ? current : ''));
      });
    return () => {
      alive = false;
    };
  }, [activeAssets, approveBranchId, approveSessionId, branchId, organizationId]);

  const ensureTarget = useCallback(
    async (printerId: string) => {
      if (!supabase || !organizationId || !branchId || !user?.id) throw new Error('Falta la sesión de usuario o la sucursal.');
      const existing = targets.find((target) => target.printer_asset_id === printerId && target.active);
      if (existing) return existing;
      const historical = targets.find((target) => target.printer_asset_id === printerId && !target.active);
      if (historical) {
        const { data, error: restoreError } = await supabase
          .from('printer_control_targets')
          .update({ bridge_device_id: null, active: true })
          .eq('id', historical.id)
          .select('id,branch_id,printer_asset_id,bridge_device_id,active')
          .single();
        if (restoreError) throw restoreError;
        await refreshWorkspace();
        return data as Target;
      }
      const { data, error: insertError } = await supabase
        .from('printer_control_targets')
        .insert({
          organization_id: organizationId,
          branch_id: branchId,
          printer_asset_id: printerId,
          bridge_device_id: null,
          active: true,
          created_by: user.id,
        })
        .select('id,branch_id,printer_asset_id,bridge_device_id,active')
        .single();
      if (insertError) throw insertError;
      await refreshWorkspace();
      return data as Target;
    },
    [branchId, organizationId, refreshWorkspace, targets, user?.id],
  );

  const saveAsset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !organizationId || !branchId || !user?.id || !canManage || !assetForm.assetCode.trim() || !assetForm.name.trim()) return;
    if (editingAssetId && !assets.some((asset) => asset.id === editingAssetId && asset.branch_id === branchId)) {
      setError('La impresora que editabas ya no pertenece a la sucursal activa. Vuelve a seleccionarla antes de guardar.');
      cancelAssetEdit();
      return;
    }
    setBusy(true);
    setError('');
    const assetDetails = {
      asset_code: assetForm.assetCode.trim().toUpperCase(),
      name: assetForm.name.trim(),
      manufacturer: assetForm.manufacturer.trim(),
      model: assetForm.model.trim(),
      location: assetForm.location.trim(),
    };
    let saveError: { message: string } | null = null;
    let savedId = editingAssetId;
    if (editingAssetId) {
      const { error: updateError } = await supabase.rpc('update_printer_control_asset_metadata', {
        p_asset_id: editingAssetId,
        p_asset_code: assetDetails.asset_code,
        p_name: assetDetails.name,
        p_manufacturer: assetDetails.manufacturer,
        p_model: assetDetails.model,
        p_location: assetDetails.location,
      });
      saveError = updateError;
    } else {
      const { data, error: insertError } = await supabase
        .from('equipment_assets')
        .insert({
          organization_id: organizationId,
          branch_id: branchId,
          ...assetDetails,
          equipment_type: assetForm.equipmentType || 'Impresora',
          status: 'Por verificar',
          condition: 'Sin revisar',
          notes: 'Activo agregado desde Control de taller y equipos. Confirmar ficha técnica e instalación.',
          created_by: user.id,
        })
        .select('id')
        .single();
      saveError = insertError;
      savedId = data?.id || '';
    }
    setBusy(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    const wasEditing = Boolean(editingAssetId);
    setEditingAssetId('');
    setAssetForm({ assetCode: '', name: '', equipmentType: 'Impresora', manufacturer: '', model: '', location: '' });
    await refreshWorkspace();
    if (savedId) setSelectedPrinterId(savedId);
    toast.success(wasEditing ? 'Ficha de equipo actualizada.' : 'Equipo agregado al registro de activos.');
  };

  const editAsset = (asset: Asset) => {
    setEditingAssetId(asset.id);
    setAssetForm({
      assetCode: asset.asset_code,
      name: asset.name,
      equipmentType: asset.equipment_type || 'Impresora',
      manufacturer: asset.manufacturer || '',
      model: asset.model || '',
      location: asset.location || '',
    });
  };

  const cancelAssetEdit = () => {
    setEditingAssetId('');
    setAssetForm({ assetCode: '', name: '', equipmentType: 'Impresora', manufacturer: '', model: '', location: '' });
  };

  const retireAsset = async (asset: Asset) => {
    if (!supabase || !canManage) return;
    const { error: retireError } = await supabase.rpc('retire_printer_control_asset', { p_asset_id: asset.id });
    if (retireError) { setError(retireError.message); return; }
    setConfirm(null);
    if (selectedPrinterId === asset.id) setSelectedPrinterId('');
    if (editingAssetId === asset.id) cancelAssetEdit();
    if (pairingPrinterId === asset.id) setActivePairingCode('');
    await refreshWorkspace();
    toast.success('Impresora retirada; su ficha y su historial se conservaron.');
  };

  const restoreAsset = async (asset: Asset) => {
    if (!supabase || !canManage) return;
    setBusy(true);
    const { error: restoreError } = await supabase.rpc('restore_printer_control_asset', { p_asset_id: asset.id });
    setBusy(false);
    if (restoreError) { setError(restoreError.message); return; }
    await refreshWorkspace();
    toast.success('Impresora reactivada como «Por verificar». Asigna su puente cuando confirmes el equipo.');
  };

  const createPairing = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !organizationId || !branchId || !user?.id || !canManage) return;
    const printerId = deviceType === 'windows_bridge' && pairingPrinterId ? pairingPrinterId : null;
    setBusy(true);
    setError('');
    try {
      if (printerId) {
        if (assets.some((asset) => asset.id === printerId && asset.status === 'Retirado')) {
          throw new Error('Esta impresora está retirada. Reactívala antes de vincular un puente.');
        }
        const linked = targets.find((target) => target.printer_asset_id === printerId && target.active && target.bridge_device_id);
        if (linked && !devices.some((device) => device.id === linked.bridge_device_id && device.device_type === 'windows_bridge')) {
          throw new Error('Esta impresora conserva un vínculo sin registro de dispositivo. Libéralo antes de emparejar otra PC.');
        }
        await ensureTarget(printerId);
      }
      const code = createPairingCode();
      const codeDigest = await digestPairingCode(code);
      const { error: insertError } = await supabase.from('printer_pairing_codes').insert({
        organization_id: organizationId,
        branch_id: branchId,
        printer_asset_id: printerId,
        device_type: deviceType,
        code_digest: codeDigest,
        issued_by: user.id,
      });
      if (insertError) throw insertError;
      setActivePairingCode(code);
      setPairingPrinterId(printerId ?? '');
      await refreshWorkspace();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo emitir el código de emparejamiento.');
    } finally {
      setBusy(false);
    }
  };

  const revokePairing = async (pairing: PairingCode) => {
    if (!supabase || !canManage) return;
    const { error: updateError } = await supabase.from('printer_pairing_codes').update({ revoked_at: new Date().toISOString() }).eq('id', pairing.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    await refreshWorkspace();
  };

  const revokeDevice = async (device: Device) => {
    if (!supabase || !canManage) return;
    const { error: updateError } = await supabase
      .from('printer_controller_devices')
      .update({ status: 'revoked', revoked_at: new Date().toISOString() })
      .eq('id', device.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setConfirm(null);
    await refreshWorkspace();
    toast.success('Dispositivo revocado. El acceso se bloquea en la autorización de sucursal.');
  };

  const invokeDeleteDevice = async (deviceId: string): Promise<string | null> => {
    if (!supabase) return 'Supabase no está configurado.';
    const { error: rpcError } = await supabase.rpc('delete_printer_controller_device', {
      p_device_id: deviceId,
    });
    if (!rpcError) return null;
    const msg = String(rpcError.message || '');
    const missingRpc = /delete_printer_controller_device|schema cache|does not exist/i.test(msg);
    if (!missingRpc) return msg || 'No se pudo eliminar el dispositivo.';

    const { data, error: fnError } = await supabase.functions.invoke('printer-device-qr-auth', {
      body: { action: 'delete_device', deviceId },
    });
    if (fnError) {
      const fnBodyErr = typeof (data as Record<string, unknown> | null)?.error === 'string'
        ? String((data as Record<string, unknown>).error)
        : '';
      return fnBodyErr || fnError.message || 'No se pudo eliminar el dispositivo.';
    }
    if (data && typeof data === 'object' && (data as Record<string, unknown>).ok === false) {
      return String((data as Record<string, unknown>).error || 'No se pudo eliminar el dispositivo.');
    }
    return null;
  };

  const deleteDevice = async (device: Device) => {
    if (!supabase || !canManage) return;
    setError('');
    const deleteError = await invokeDeleteDevice(device.id);
    if (deleteError) {
      setError(deleteError);
      toast.error(deleteError);
      return;
    }
    setConfirm(null);
    await refreshWorkspace();
    toast.success(`Dispositivo «${device.display_name}» eliminado permanentemente.`);
  };

  const deleteAllRevokedDevices = async () => {
    if (!supabase || !canManage || revokedDevices.length === 0) return;
    setError('');
    const targetsToDelete = [...revokedDevices];
    for (const device of targetsToDelete) {
      const deleteError = await invokeDeleteDevice(device.id);
      if (deleteError) {
        setError(deleteError);
        toast.error(`Error al eliminar ${device.display_name}: ${deleteError}`);
        await refreshWorkspace();
        return;
      }
    }
    setConfirm(null);
    await refreshWorkspace();
    toast.success(
      targetsToDelete.length === 1
        ? 'Se eliminó 1 dispositivo revocado.'
        : `Se eliminaron ${targetsToDelete.length} dispositivos revocados.`,
    );
  };

  const clearApproveQrParams = useCallback(() => {
    setApproveQrError('');
    setApprovePrinterId('');
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('aprobar_pc');
        next.delete('codigo');
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  const handleApproveQrDevice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !organizationId || !approveSessionId || !approveBranchId) return;
    if (!canManageApproveBranch) {
      setApproveQrError('No tienes permiso para aprobar equipos en la sucursal seleccionada.');
      return;
    }
    setApprovingQr(true);
    setApproveQrError('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('printer-device-qr-auth', {
        body: {
          action: 'approve',
          sessionId: approveSessionId,
          shortCode: approveShortCode || undefined,
          organizationId,
          branchId: approveBranchId,
          printerAssetId: approvePrinterId || undefined,
        },
      });
      if (invokeError) {
        let message = invokeError.message || 'No se pudo aprobar la PC.';
        const ctx = (invokeError as { context?: Response }).context;
        if (ctx && typeof ctx.json === 'function') {
          try {
            const payload = (await ctx.json()) as { error?: string };
            if (payload?.error) message = payload.error;
          } catch {
            /* Keep fallback error message. */
          }
        }
        throw new Error(message);
      }
      const payload = data as { ok?: boolean; error?: string } | null;
      if (!payload?.ok) {
        throw new Error(payload?.error || 'No se pudo aprobar la PC.');
      }
      toast.success('PC aprobada. Se conectará automáticamente en unos segundos.');
      const targetBranch = approveBranchId;
      clearApproveQrParams();
      if (targetBranch && targetBranch !== branchId) {
        setBranchId(targetBranch);
      } else {
        await refreshWorkspace();
      }
    } catch (reason) {
      setApproveQrError(reason instanceof Error ? reason.message : 'No se pudo aprobar la PC.');
    } finally {
      setApprovingQr(false);
    }
  };

  const releaseBridge = async (target: Target) => {
    if (!supabase || !canManage || !target.bridge_device_id) return;
    const { error: updateError } = await supabase.from('printer_control_targets').update({ bridge_device_id: null }).eq('id', target.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    setConfirm(null);
    await refreshWorkspace();
  };

  const createProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !organizationId || !branchId || !user?.id || !canManage || !selectedPrinterId || !profileForm.name.trim() || !profileForm.programKey.trim()) return;
    setBusy(true);
    setError('');
    const profileKey = safeProfileKey(profileForm.programKey);
    if (!profileKey) {
      setBusy(false);
      setError('La clave debe incluir letras o números.');
      return;
    }
    try {
      const target = selectedTarget ?? (await ensureTarget(selectedPrinterId));
      const { data, error: insertError } = await supabase
        .from('printer_program_profiles')
        .insert({
          organization_id: organizationId,
          branch_id: branchId,
          target_id: target.id,
          profile_key: profileKey,
          display_name: profileForm.name.trim(),
          program_key: profileForm.programKey.trim(),
          target_process_name: profileForm.processName.trim(),
          target_window_title: profileForm.windowTitle.trim(),
          target_executable_path: profileForm.executablePath.trim(),
          settings: {},
          created_by: user.id,
        })
        .select('id')
        .single();
      if (insertError) throw insertError;
      setProfileForm({ name: '', programKey: '', processName: '', windowTitle: '', executablePath: '' });
      await refreshWorkspace();
      if (data?.id) setSelectedProfileId(data.id);
      toast.success('Perfil de programa guardado.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el perfil de programa.');
    } finally {
      setBusy(false);
    }
  };

  const createTrigger = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const triggerProfileId = selectedTriggerProfileId;
    if (!supabase || !organizationId || !branchId || !user?.id || !canManage || !selectedPrinterId || !triggerProfileId || !triggerForm.key.trim()) return;
    let actionPayload: Record<string, unknown>;
    try {
      const parsed = JSON.parse(triggerForm.payload) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('El payload debe ser un objeto JSON.');
      actionPayload = parsed as Record<string, unknown>;
      if (new TextEncoder().encode(JSON.stringify(actionPayload)).length > 16_000) {
        throw new Error('Los datos del trigger superan el límite de 16 KB.');
      }
      if ((triggerForm.action === 'macro' || triggerForm.action === 'sequence') && (typeof actionPayload.target !== 'string' || !actionPayload.target.trim())) {
        throw new Error('Para una macro o secuencia, indica el ID calibrado de ese botón en la PC puente.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Payload JSON inválido.');
      return;
    }
    setBusy(true);
    setError('');
    const triggerKey = safeProfileKey(triggerForm.key);
    if (!triggerKey) {
      setBusy(false);
      setError('La clave del trigger debe incluir letras o números.');
      return;
    }
    try {
      const target = selectedTarget ?? (await ensureTarget(selectedPrinterId));
      const { error: insertError } = await supabase.from('printer_trigger_bindings').insert({
        organization_id: organizationId,
        branch_id: branchId,
        target_id: target.id,
        program_profile_id: triggerProfileId,
        trigger_key: triggerKey,
        action_type: triggerForm.action,
        action_payload: actionPayload,
        enabled: true,
        requires_confirmation: triggerForm.requiresConfirmation,
        created_by: user.id,
      });
      if (insertError) throw insertError;
      setTriggerForm((current) => ({ ...current, key: '', payload: '{}', requiresConfirmation: false }));
      await refreshWorkspace();
      toast.success('Trigger agregado al perfil.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo guardar el trigger.');
    } finally {
      setBusy(false);
    }
  };

  const assignBridge = async (printerId: string, deviceId: string) => {
    if (!supabase || !canManage || !branchId) return;
    const existing = targets.find((target) => target.printer_asset_id === printerId && target.active);
    if (!existing && !deviceId) return;
    if (existing?.bridge_device_id === (deviceId || null)) return;
    const apply = async () => {
      setBusy(true);
      try {
        const target = existing ?? (await ensureTarget(printerId));
        const { error: updateError } = await supabase
          .from('printer_control_targets')
          .update({ bridge_device_id: deviceId || null })
          .eq('id', target.id);
        if (updateError) throw updateError;
        setConfirm(null);
        await refreshWorkspace();
        toast.success(deviceId ? 'Puente asignado a la impresora.' : 'Puente desvinculado.');
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : 'No se pudo asignar el puente.');
      } finally {
        setBusy(false);
      }
    };
    if (existing?.bridge_device_id) {
      const asset = assets.find((row) => row.id === printerId);
      const deviceName = devices.find((device) => device.id === existing.bridge_device_id)?.display_name || 'puente actual';
      setConfirm({
        title: deviceId ? 'Reasignar puente' : 'Desvincular puente',
        description: deviceId
          ? `La impresora ${asset?.name || ''} cambiará de ${deviceName} al puente seleccionado.`
          : `La impresora ${asset?.name || ''} dejará de recibir órdenes remotas desde ${deviceName}.`,
        action: apply,
      });
      return;
    }
    await apply();
  };

  const disableTrigger = async (trigger: TriggerBinding) => {
    if (!supabase || !canManage) return;
    const { error: updateError } = await supabase.from('printer_trigger_bindings').update({ enabled: false }).eq('id', trigger.id);
    if (updateError) {
      setError(updateError.message);
      return;
    }
    await refreshWorkspace();
  };

  const dispatchHostRemoteCommand = useCallback(
    async ({
      relayDeviceId,
      relayTarget,
      actionKey,
      extraPayload = {},
      startNotice,
      queuedNotice,
      migrationHint,
      pollAttempts = 12,
      onSucceeded,
    }: {
      relayDeviceId: string;
      relayTarget: Target | null;
      actionKey: PrinterAction;
      extraPayload?: Record<string, unknown>;
      startNotice: string;
      queuedNotice: string;
      migrationHint: string;
      pollAttempts?: number;
      onSucceeded?: (ackPayload: unknown) => string;
    }): Promise<boolean> => {
      if (!supabase || !organizationId || !branchId || !user?.id) return false;
      if (!relayTarget) {
        toast.error('Asigna al menos un equipo a esta PC puente en Equipos y dispositivos.');
        return false;
      }
      if (!canControl) {
        toast.error('Tu perfil no tiene permiso para enviar acciones remotas a PCs.');
        return false;
      }

      const client = supabase;
      const commandId = crypto.randomUUID();
      const sentAt = new Date().toISOString();

      try {
        const { error: insertError } = await client.from('printer_remote_commands').insert({
          id: commandId,
          organization_id: organizationId,
          branch_id: branchId,
          target_id: relayTarget.id,
          printer_asset_id: relayTarget.printer_asset_id,
          device_id: relayDeviceId,
          controller_device_id: null,
          program_profile_id: null,
          trigger_id: null,
          requested_by: user.id,
          source: 'web',
          action_key: actionKey,
          payload: {
            id: commandId,
            action: actionKey,
            source: 'web',
            sentAt,
            organizationId,
            branchId,
            deviceId: relayDeviceId,
            targetPrinterId: relayTarget.printer_asset_id,
            targetId: relayTarget.id,
            ...extraPayload,
          },
          status: 'queued',
          expires_at: new Date(Date.now() + 2 * 60_000).toISOString(),
        });

        if (insertError) throw insertError;

        const topic = `printer-control:${organizationId}:${branchId}`;
        const existingChannel = client.getChannels().find((c) => c.topic === `realtime:${topic}`);
        if (existingChannel) {
          await existingChannel.send({
            type: 'broadcast',
            event: 'command',
            payload: { commandId },
          });
        } else {
          const tempChannel = client.channel(topic, {
            config: { private: true, broadcast: { self: false } },
          });
          await new Promise<void>((resolve) => {
            const timeout = window.setTimeout(() => resolve(), 2500);
            tempChannel.subscribe(async (status) => {
              if (status === 'SUBSCRIBED') {
                window.clearTimeout(timeout);
                try {
                  await tempChannel.send({
                    type: 'broadcast',
                    event: 'command',
                    payload: { commandId },
                  });
                } finally {
                  resolve();
                }
              } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                window.clearTimeout(timeout);
                resolve();
              }
            });
          });
          await client.removeChannel(tempChannel);
        }

        toast.info(startNotice);

        let completed = false;
        let succeeded = false;
        for (let attempt = 0; attempt < pollAttempts; attempt += 1) {
          await new Promise((r) => window.setTimeout(r, 1250));
          const { data: cmdRow } = await client
            .from('printer_remote_commands')
            .select('status,ack_payload,error_message')
            .eq('id', commandId)
            .maybeSingle();
          if (cmdRow && (cmdRow.status === 'succeeded' || cmdRow.status === 'failed')) {
            completed = true;
            if (cmdRow.status === 'succeeded') {
              succeeded = true;
              const successMsg = onSucceeded
                ? onSucceeded(cmdRow.ack_payload)
                : extractAckMessage(cmdRow.ack_payload) || 'Acción completada en la PC puente.';
              toast.success(successMsg);
            } else {
              toast.error(cmdRow.error_message || 'La PC puente reportó un error al ejecutar la acción.');
            }
            break;
          }
        }
        await refreshWorkspace();
        if (!completed) {
          toast.info(queuedNotice);
        }
        return succeeded || !completed;
      } catch (reason) {
        const msg = reason instanceof Error ? reason.message : 'No se pudo enviar el comando remoto.';
        if (/action_key|check constraint/i.test(msg)) {
          toast.error(migrationHint);
        } else {
          toast.error(msg);
        }
        return false;
      }
    },
    [branchId, canControl, organizationId, refreshWorkspace, user?.id],
  );

  const triggerHardwareAuditForHost = useCallback(
    async (entry: HostHealthEntry) => {
      if (!entry.primaryTarget) {
        toast.error(`Asigna al menos un equipo a ${entry.displayName} en Equipos y dispositivos.`);
        return;
      }
      setAuditingDeviceId(entry.deviceId);
      try {
        await dispatchHostRemoteCommand({
          relayDeviceId: entry.deviceId,
          relayTarget: entry.primaryTarget,
          actionKey: 'hardware_audit',
          startNotice: `Auditoría de PC enviada a ${entry.displayName}. Esperando reporte…`,
          queuedNotice: `Orden encolada para ${entry.displayName}. Si la PC está en línea v2.3+, aparecerá al completarse.`,
          migrationHint: 'Aplica primero la migración Supabase 20261201180000 para habilitar hardware_audit.',
          onSucceeded: () => `Auditoría recibida de ${entry.displayName}.`,
        });
      } finally {
        setAuditingDeviceId((curr) => (curr === entry.deviceId ? null : curr));
      }
    },
    [dispatchHostRemoteCommand],
  );

  const triggerCleanupForHost = useCallback(
    async (entry: HostHealthEntry) => {
      if (!entry.primaryTarget) {
        toast.error(`Asigna al menos un equipo a ${entry.displayName} en Equipos y dispositivos.`);
        return;
      }
      setRunningHostAction({ deviceId: entry.deviceId, action: 'pc_cleanup' });
      try {
        await dispatchHostRemoteCommand({
          relayDeviceId: entry.deviceId,
          relayTarget: entry.primaryTarget,
          actionKey: 'pc_cleanup',
          startNotice: `Ejecutando limpieza segura en ${entry.displayName}…`,
          queuedNotice: `Limpieza segura encolada para ${entry.displayName}.`,
          migrationHint: 'Aplica la migración Supabase v2.4 (20261202140000) para habilitar pc_cleanup.',
          pollAttempts: 18,
          onSucceeded: (ackPayload) => {
            const freedMb = extractFreedMb(ackPayload);
            const detail = extractAckMessage(ackPayload);
            if (freedMb !== null) {
              return `Limpieza completada en ${entry.displayName}: ${freedMb} MB liberados.${detail ? ` ${detail}` : ''}`;
            }
            return detail
              ? `Limpieza completada en ${entry.displayName}: ${detail}`
              : `Limpieza segura completada en ${entry.displayName}.`;
          },
        });
      } finally {
        setRunningHostAction((curr) => (curr?.deviceId === entry.deviceId ? null : curr));
      }
    },
    [dispatchHostRemoteCommand],
  );

  const triggerPowerForHost = useCallback(
    async (entry: HostHealthEntry, mode: 'restart' | 'shutdown' | 'sleep' | 'cancel_power') => {
      if (!entry.primaryTarget) {
        toast.error(`Asigna al menos un equipo a ${entry.displayName} en Equipos y dispositivos.`);
        return;
      }
      setConfirm(null);
      setRunningHostAction({ deviceId: entry.deviceId, action: 'pc_power' });
      const payload =
        mode === 'restart' || mode === 'shutdown'
          ? { mode, delaySeconds: 30 }
          : { mode };
      const labelMap: Record<typeof mode, string> = {
        restart: `Reinicio programado (30s) enviado a ${entry.displayName}.`,
        shutdown: `Apagado programado (30s) enviado a ${entry.displayName}.`,
        sleep: `Suspensión enviada a ${entry.displayName}.`,
        cancel_power: `Cancelación de apagado enviada a ${entry.displayName}.`,
      };
      try {
        await dispatchHostRemoteCommand({
          relayDeviceId: entry.deviceId,
          relayTarget: entry.primaryTarget,
          actionKey: 'pc_power',
          extraPayload: payload,
          startNotice: `Enviando orden de energía a ${entry.displayName}…`,
          queuedNotice: labelMap[mode],
          migrationHint: 'Aplica la migración Supabase v2.4 (20261202140000) para habilitar pc_power.',
          pollAttempts: 10,
          onSucceeded: (ackPayload) => extractAckMessage(ackPayload) || labelMap[mode],
        });
      } finally {
        setRunningHostAction((curr) => (curr?.deviceId === entry.deviceId ? null : curr));
      }
    },
    [dispatchHostRemoteCommand],
  );

  const triggerWakeOnLanForHost = useCallback(
    async (entry: HostHealthEntry, macAddress: string, relayHost: HostHealthEntry) => {
      if (!relayHost.primaryTarget) {
        toast.error('No se encontró un Host Windows en línea con equipo asignado para retransmitir WoL.');
        return;
      }
      setRunningHostAction({ deviceId: entry.deviceId, action: 'wake_lan' });
      try {
        await dispatchHostRemoteCommand({
          relayDeviceId: relayHost.deviceId,
          relayTarget: relayHost.primaryTarget,
          actionKey: 'wake_lan',
          extraPayload: {
            macAddress,
            targetDeviceId: entry.deviceId,
            targetHostname: entry.displayName,
          },
          startNotice: `Enviando paquete mágico Wake-on-LAN a ${entry.displayName} (${macAddress}) vía ${relayHost.displayName}…`,
          queuedNotice: `Orden WoL encolada en ${relayHost.displayName} para encender ${entry.displayName}.`,
          migrationHint: 'Aplica la migración Supabase v2.4 (20261202140000) para habilitar wake_lan.',
          pollAttempts: 10,
          onSucceeded: (ackPayload) =>
            extractAckMessage(ackPayload) ||
            `Paquete Wake-on-LAN enviado a ${entry.displayName} (${macAddress}) desde ${relayHost.displayName}.`,
        });
      } finally {
        setRunningHostAction((curr) => (curr?.deviceId === entry.deviceId ? null : curr));
      }
    },
    [dispatchHostRemoteCommand],
  );

  const saveUsageForDiagnostic = async (entry: HostHealthEntry, silent = false): Promise<boolean> => {
    const diag = entry.diagnostic;
    if (!supabase || !diag) return false;
    if (!canControl) {
      if (!silent) toast.error('Tu perfil no tiene permiso para editar el rol de uso de esta PC.');
      return false;
    }
    const draft = usageDrafts[entry.deviceId] ?? { role: diag.usage_role, notes: diag.usage_notes };
    const roleChanged = draft.role !== diag.usage_role;
    setSavingUsageDeviceId(entry.deviceId);
    try {
      const { data: updated, error: updateError } = await supabase
        .from('device_hardware_diagnostics')
        .update({
          usage_role: draft.role,
          usage_notes: draft.notes.trim(),
          ...(roleChanged ? { ai_review_pending: true } : {}),
        })
        .eq('id', diag.id)
        .select(
          'id,organization_id,branch_id,device_id,hostname,usage_role,usage_notes,hardware_fingerprint,previous_hardware_fingerprint,hardware_changed_at,hardware_change_summary,overall_score,health_grade,needs_upgrade,summary,component_grades,recommendations,hardware_snapshot,ai_review_pending,ai_verdict,ai_score,ai_summary,ai_issues,ai_shopping_list,ai_model,ai_analyzed_at,collected_at,updated_at',
        )
        .single();

      if (updateError) throw updateError;
      if (updated) {
        setDiagnostics((prev) =>
          prev.map((row) =>
            row.id === diag.id
              ? {
                  ...row,
                  ...(updated as HardwareDiagnosticRow),
                  usage_role: normalizeUsageRole((updated as HardwareDiagnosticRow).usage_role),
                  usage_notes: (updated as HardwareDiagnosticRow).usage_notes || '',
                  mac_addresses: row.mac_addresses ?? [],
                  lan_ip: row.lan_ip ?? null,
                }
              : row,
          ),
        );
      }
      if (!silent) {
        toast.success(
          roleChanged
            ? `Uso guardado (${USAGE_ROLE_LABELS[draft.role]}). Análisis IA marcado como pendiente.`
            : `Uso de ${entry.displayName} guardado.`,
        );
      }
      return true;
    } catch (reason) {
      if (!silent) {
        toast.error(reason instanceof Error ? reason.message : 'No se pudo guardar el rol de uso.');
      }
      return false;
    } finally {
      setSavingUsageDeviceId((curr) => (curr === entry.deviceId ? null : curr));
    }
  };

  const analyzeDiagnosticWithAi = async (entry: HostHealthEntry, silent = false): Promise<boolean> => {
    const diag = entry.diagnostic;
    if (!supabase || !diag) return false;
    if (!canControl) {
      if (!silent) toast.error('Tu perfil no tiene permiso para ejecutar análisis IA.');
      return false;
    }

    const draft = usageDrafts[entry.deviceId];
    if (draft && (draft.role !== diag.usage_role || draft.notes.trim() !== (diag.usage_notes || '').trim())) {
      const saved = await saveUsageForDiagnostic(entry, true);
      if (!saved) return false;
    }

    setAnalyzingDeviceIds((prev) => ({ ...prev, [entry.deviceId]: true }));
    try {
      const { data, error: fnError } = await supabase.functions.invoke('analyze-pc-hardware', {
        body: { deviceId: entry.deviceId, diagnosticId: diag.id },
      });
      if (fnError) throw fnError;
      const payload = data as { ok?: boolean; error?: string; diagnostic?: HardwareDiagnosticRow } | null;
      if (!payload?.ok || !payload.diagnostic) {
        throw new Error(payload?.error || 'La función analyze-pc-hardware no devolvió un diagnóstico válido.');
      }
      const nextRow: HardwareDiagnosticRow = {
        ...diag,
        ...payload.diagnostic,
        usage_role: normalizeUsageRole(payload.diagnostic.usage_role),
        usage_notes: typeof payload.diagnostic.usage_notes === 'string' ? payload.diagnostic.usage_notes : '',
        hardware_change_summary: Array.isArray(payload.diagnostic.hardware_change_summary)
          ? payload.diagnostic.hardware_change_summary
          : [],
        ai_issues: Array.isArray(payload.diagnostic.ai_issues) ? payload.diagnostic.ai_issues : [],
        ai_shopping_list: Array.isArray(payload.diagnostic.ai_shopping_list) ? payload.diagnostic.ai_shopping_list : [],
        mac_addresses: diag.mac_addresses ?? [],
        lan_ip: diag.lan_ip ?? null,
      };
      setDiagnostics((prev) => prev.map((row) => (row.id === nextRow.id ? nextRow : row)));
      if (!silent) {
        toast.success(`Análisis IA completado para ${entry.displayName} (${nextRow.ai_model || 'IA'}).`);
      }
      return true;
    } catch (reason) {
      if (!silent) {
        toast.error(reason instanceof Error ? reason.message : 'No se pudo analizar la PC con IA.');
      }
      return false;
    } finally {
      setAnalyzingDeviceIds((prev) => {
        const next = { ...prev };
        delete next[entry.deviceId];
        return next;
      });
    }
  };

  const analyzeAllPendingWithAi = async () => {
    if (!pendingAiEntries.length || batchAnalyzing) return;
    setBatchAnalyzing(true);
    let okCount = 0;
    let failCount = 0;
    try {
      for (const entry of pendingAiEntries) {
        const ok = await analyzeDiagnosticWithAi(entry, true);
        if (ok) okCount += 1;
        else failCount += 1;
      }
      if (okCount > 0 && failCount === 0) {
        toast.success(`Análisis IA completado en ${okCount} ${okCount === 1 ? 'PC' : 'PCs'}.`);
      } else if (okCount > 0) {
        toast.info(`Análisis completado en ${okCount} PC(s); ${failCount} con error.`);
      } else {
        toast.error('No se pudo completar el análisis IA de los equipos pendientes.');
      }
    } finally {
      setBatchAnalyzing(false);
    }
  };

  const copyAiPromptForEntry = async (entry: HostHealthEntry) => {
    const diag = entry.diagnostic;
    const draft = usageDrafts[entry.deviceId];
    const role = draft?.role ?? diag?.usage_role ?? 'impresion_rip';
    const notes = draft?.notes ?? diag?.usage_notes ?? '';
    const ok = await copyText(buildExternalAiPrompt(entry, role, notes));
    if (ok) toast.success(`Prompt técnico de ${entry.displayName} copiado para IA.`);
    else toast.error('No se pudo copiar el prompt.');
  };

  const copyPurchaseShoppingList = async () => {
    const branchName = branches.find((b) => b.id === branchId)?.name || 'Sucursal';
    const entriesWithActions = hostHealthEntries.filter(
      (e) => e.diagnostic && (e.aiShoppingList.length > 0 || e.recommendations.length > 0),
    );
    if (!entriesWithActions.length) {
      const ok = await copyText(
        `Lista de compras / mejoras PC — ${branchName}\nSin mejoras pendientes registradas en las PCs auditadas.`,
      );
      if (ok) toast.success('Resumen copiado (sin mejoras pendientes).');
      else toast.error('No se pudo copiar al portapapeles.');
      return;
    }

    const lines: string[] = [
      `LISTA DE COMPRAS Y MEJORAS DE HARDWARE · ${branchName.toUpperCase()}`,
      `Generado: ${new Date().toLocaleString('es-EC')}`,
      '',
    ];

    for (const entry of entriesWithActions) {
      const diag = entry.diagnostic!;
      const effectiveGrade = diag.ai_verdict ?? diag.health_grade;
      const effectiveScore = diag.ai_score ?? diag.overall_score;
      const gradeLabel = HEALTH_GRADE_META[effectiveGrade]?.label ?? effectiveGrade;
      const roleLabel = USAGE_ROLE_LABELS[diag.usage_role] ?? diag.usage_role;
      lines.push(`PC: ${entry.displayName} (${effectiveScore}/100 · ${gradeLabel} · Rol: ${roleLabel})`);
      if (entry.assignedAssets.length > 0) {
        lines.push(`Impresoras: ${entry.assignedAssets.map((a) => a.name).join(', ')}`);
      }
      if (entry.aiShoppingList.length > 0) {
        for (const item of entry.aiShoppingList) {
          lines.push(`  - [${item.priority.toUpperCase()}] ${item.component}: ${item.item} (Motivo: ${item.reason})`);
        }
      } else {
        for (const rec of entry.recommendations) {
          lines.push(`  - [${rec.severity.toUpperCase()}] ${rec.component}: ${rec.suggestedPurchase} (Motivo: ${rec.reason})`);
        }
      }
      lines.push('');
    }

    const ok = await copyText(lines.join('\n').trim());
    if (ok) toast.success('Lista de compras y mejoras copiada al portapapeles.');
    else toast.error('No se pudo copiar la lista.');
  };

  const openQuickTicketModal = (prefillEntry?: HostHealthEntry) => {
    const defaultHost = prefillEntry ?? hostHealthEntries[0] ?? null;
    setNewTicketForm({
      deviceId: defaultHost?.deviceId ?? '',
      hostname: defaultHost?.displayName ?? '',
      category: 'general',
      severity: 'media',
      title: '',
      description: '',
      screenshotDataUrl: '',
    });
    setNewTicketModalOpen(true);
  };

  const handleTicketScreenshotChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 1_800_000) {
      toast.error('La captura no puede superar 1.8 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (result.startsWith('data:image/')) {
        setNewTicketForm((prev) => ({ ...prev, screenshotDataUrl: result }));
      }
    };
    reader.readAsDataURL(file);
  };

  const createSupportTicket = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabase || !organizationId || !branchId || !user?.id) return;
    if (!canControl) {
      toast.error('Tu perfil no tiene permiso para crear tickets de soporte.');
      return;
    }
    const cleanTitle = newTicketForm.title.trim();
    const cleanHostname = newTicketForm.hostname.trim();
    if (cleanTitle.length < 3 || !cleanHostname) {
      toast.error('Indica el equipo/hostname y un título de al menos 3 caracteres.');
      return;
    }

    const selectedEntry = newTicketForm.deviceId
      ? hostHealthEntries.find((entry) => entry.deviceId === newTicketForm.deviceId) ?? null
      : null;

    const reportedName =
      (typeof user.user_metadata?.full_name === 'string' && user.user_metadata.full_name.trim()) ||
      user.email ||
      'Operador Web';

    setCreatingTicket(true);
    try {
      const { error: insertError } = await supabase.from('pc_support_tickets').insert({
        organization_id: organizationId,
        branch_id: branchId,
        device_id: selectedEntry?.device ? selectedEntry.device.id : null,
        hostname: cleanHostname.slice(0, 120),
        category: newTicketForm.category,
        severity: newTicketForm.severity,
        title: cleanTitle.slice(0, 160),
        description: newTicketForm.description.trim(),
        status: 'abierto',
        diagnostic_snapshot: selectedEntry?.diagnostic
          ? {
              overall_score: selectedEntry.diagnostic.overall_score,
              health_grade: selectedEntry.diagnostic.health_grade,
              usage_role: selectedEntry.diagnostic.usage_role,
              lan_ip: selectedEntry.diagnostic.lan_ip ?? null,
              summary: selectedEntry.diagnostic.summary,
            }
          : {},
        screenshot_data_url: newTicketForm.screenshotDataUrl || null,
        reported_by_name: reportedName.slice(0, 120),
        reported_by_user: user.id,
      });

      if (insertError) throw insertError;
      setNewTicketModalOpen(false);
      await refreshWorkspace();
      toast.success('Ticket de soporte TI registrado.');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'No se pudo registrar el ticket.');
    } finally {
      setCreatingTicket(false);
    }
  };

  const updateSupportTicketStatus = async (ticket: SupportTicketRow, nextStatus: TicketStatus) => {
    if (!supabase || !user?.id) return;
    if (!canControl && !canManage) {
      toast.error('Tu perfil no tiene permiso para actualizar tickets de soporte.');
      return;
    }
    const notes = (ticketNoteDrafts[ticket.id] ?? ticket.resolution_notes).trim();
    setUpdatingTicketId(ticket.id);
    try {
      const patch =
        nextStatus === 'resuelto'
          ? {
              status: 'resuelto',
              resolution_notes: notes,
              resolved_by: user.id,
              resolved_at: new Date().toISOString(),
            }
          : {
              status: nextStatus,
              resolution_notes: notes,
              resolved_by: null,
              resolved_at: null,
            };

      const { data: updated, error: updateError } = await supabase
        .from('pc_support_tickets')
        .update(patch)
        .eq('id', ticket.id)
        .select(
          'id,organization_id,branch_id,device_id,hostname,category,severity,title,description,status,resolution_notes,diagnostic_snapshot,screenshot_data_url,reported_by_name,reported_by_user,resolved_by,resolved_at,created_at,updated_at',
        )
        .single();

      if (updateError) throw updateError;
      if (updated) {
        setSupportTickets((prev) => prev.map((row) => (row.id === ticket.id ? (updated as SupportTicketRow) : row)));
      }
      toast.success(
        nextStatus === 'resuelto'
          ? 'Ticket marcado como resuelto.'
          : nextStatus === 'en_proceso'
            ? 'Ticket marcado en proceso.'
            : 'Ticket actualizado.',
      );
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'No se pudo actualizar el ticket.');
    } finally {
      setUpdatingTicketId((curr) => (curr === ticket.id ? null : curr));
    }
  };

  const copyActiveCode = async () => {
    const ok = await copyText(activePairingCode);
    if (ok) toast.success('Código copiado. Vence en 24 horas y se puede usar una sola vez.');
    else toast.error('No se pudo copiar el código.');
  };

  const copyActiveSetupKey = async () => {
    if (!supabasePublicConfig.url || !supabasePublicConfig.key) {
      toast.error('No está disponible la configuración pública de conexión.');
      return;
    }
    const setupKey = encodeSetupPayload({
      code: activePairingCode,
      url: supabasePublicConfig.url,
      key: supabasePublicConfig.key,
    });
    const ok = await copyText(setupKey);
    if (ok) toast.success('Clave completa copiada para Windows o Android.');
    else toast.error('No se pudo copiar la clave completa.');
  };

  const activeCodePrinter = assets.find((asset) => asset.id === pairingPrinterId)?.name;

  const renderDeviceActions = (device: Device) => {
    if (!canManage) return null;
    return (
      <div className="vc-pr-fleet-device-actions">
        {device.status === 'active' && (
          <button
            type="button"
            className="vc-pr-fleet-small"
            aria-label={`Revocar ${device.display_name}`}
            onClick={() =>
              setConfirm({
                title: `Revocar ${device.display_name}`,
                description:
                  'Este dispositivo dejará de estar autorizado para la sucursal. Para volver a conectarlo se deberá emparejar otra vez.',
                tone: 'warning',
                destructive: true,
                confirmLabel: 'Revocar acceso',
                action: () => revokeDevice(device),
              })
            }
          >
            <Ban size={13} /> Revocar
          </button>
        )}
        <button
          type="button"
          className="vc-pr-fleet-small is-danger"
          aria-label={`Eliminar ${device.display_name}`}
          onClick={() =>
            setConfirm({
              title: `Eliminar ${device.display_name}`,
              description:
                device.status === 'active'
                  ? 'Este dispositivo sigue activo. Al eliminarlo se revocará al instante, se desvinculará de sus impresoras y se borrará su historial de comandos.'
                  : 'Se eliminará permanentemente el registro de este dispositivo, sus códigos usados y su historial de comandos.',
              tone: 'danger',
              destructive: true,
              confirmLabel: 'Eliminar',
              action: () => deleteDevice(device),
            })
          }
        >
          <Trash2 size={13} /> Eliminar
        </button>
      </div>
    );
  };

  return (
    <div className="vc-pr-fleet">
      <section className="vc-pr-fleet-header" aria-label="Sucursal y estado del registro">
        <div>
          <p className="vc-pr-fleet-eyebrow">TALLER · SUCURSAL</p>
          <h2>Equipos del taller</h2>
          <p>{activeAssets.length} {activeAssets.length === 1 ? "equipo registrado" : "equipos registrados"} · {profilesForSelectedTarget.length} {profilesForSelectedTarget.length === 1 ? "programa disponible" : "programas disponibles"}</p>
        </div>
        <div className="vc-pr-fleet-net-actions">
          <button
            type="button"
            className="vc-pr-fleet-small"
            onClick={() => navigate('/operaciones/taller-tv')}
            title="Abrir wallboard en pantalla completa para TV de taller"
          >
            <Monitor size={14} /> Pantalla TV
          </button>
          <label className="vc-pr-fleet-branch">
            <span>Sucursal activa</span>
            <select
              value={branchId}
              onChange={(event) => {
                setBranchId(event.target.value);
                setActivePairingCode('');
                setSelectedProfileId('');
                setPairingPrinterId('');
                cancelAssetEdit();
              }}
              disabled={!viewableBranches.length}
            >
              {viewableBranches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} · {branch.code}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {!supabase && <div className="vc-pr-fleet-alert is-error">Supabase no está configurado en esta instalación.</div>}
      {error && (
        <div className="vc-pr-fleet-alert is-error" role="alert">
          <AlertTriangle size={17} /> <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}
      {branchId && !canView && (
        <div className="vc-pr-fleet-alert is-info">
          Tu perfil no tiene permiso para consultar el control de impresión en esta sucursal.
        </div>
      )}
      {canView && !canManage && branchId && (
        <div className="vc-pr-fleet-alert is-info">
          {canControl
            ? 'Tu perfil permite operar e imprimir en esta sucursal, pero no administrar activos, emparejamientos ni perfiles.'
            : 'Tu perfil puede consultar esta sucursal, pero no operar equipos ni administrar activos, emparejamientos ni perfiles.'}
        </div>
      )}

      {pendingAiEntries.length > 0 && (
        <section className="vc-pr-fleet-ai-banner" role="status" aria-label="Equipos pendientes de análisis IA">
          <div className="vc-pr-fleet-ai-banner-main">
            <div className="vc-pr-fleet-ai-banner-title">
              <Bot size={18} aria-hidden="true" />
              <strong>
                {pendingAiEntries.length === 1
                  ? '1 PC subió un nuevo diagnóstico o cambio de hardware'
                  : `${pendingAiEntries.length} PCs subieron un nuevo diagnóstico o cambio de hardware`}
              </strong>
            </div>
            <ul className="vc-pr-fleet-ai-banner-list">
              {pendingAiEntries.map((item) => {
                const summaryText =
                  item.changeSummary.length > 0
                    ? item.changeSummary.join(' · ')
                    : 'Diagnóstico pendiente de revisión según rol asignado';
                return (
                  <li key={item.deviceId}>
                    <strong>{item.displayName}:</strong> <span>{summaryText}</span>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="vc-pr-fleet-ai-banner-actions">
            {tab !== 'hardware' && (
              <button
                type="button"
                className="vc-pr-fleet-small"
                onClick={() => setTab('hardware')}
              >
                Ver Salud de PCs
              </button>
            )}
            <button
              type="button"
              className="vc-pr-fleet-primary"
              onClick={() => void analyzeAllPendingWithAi()}
              disabled={batchAnalyzing || !canControl || diagnosticsSchemaMissing}
            >
              <Sparkles size={15} className={batchAnalyzing ? 'is-spinning' : ''} />
              <span>{batchAnalyzing ? 'Analizando pendientes…' : 'Analizar pendientes con IA'}</span>
            </button>
          </div>
        </section>
      )}

      {(fleetRipAlerts.length > 0 || outdatedOnlineTargets.length > 0) && (
        <section className="vc-fleet-rip-alerts" aria-label="Salud RIP y versiones de flota">
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {fleetRipAlerts.length > 0 && (
                <strong style={{ fontSize: 13, color: '#fbbf24' }}>
                  ⚠ {fleetRipAlerts.length} alerta(s) de log RIP detectada(s) en impresoras:
                  {' '}
                  {fleetRipAlerts.slice(0, 2).map((a) => `${a.host} [${a.category}]`).join(' · ')}
                </strong>
              )}
              {outdatedOnlineTargets.length > 0 && latestBridgeVersion && (
                <span style={{ fontSize: 12.5 }}>
                  {outdatedOnlineTargets.length} equipo(s) en línea tienen versión anterior a Visual Corp Control v{latestBridgeVersion}.
                </span>
              )}
            </div>
            {outdatedOnlineTargets.length > 0 && (
              <button
                type="button"
                className="vc-pr-fleet-primary"
                disabled={massUpdatingFleet || !canControl}
                onClick={() => void handleTriggerMassFleetUpdate()}
              >
                <RefreshCw size={14} className={massUpdatingFleet ? 'is-spinning' : ''} />
                <span>{massUpdatingFleet ? 'Enviando…' : `Actualizar flota (${outdatedOnlineTargets.length})`}</span>
              </button>
            )}
          </div>
        </section>
      )}

      <nav className="vc-pr-fleet-tabs" role="tablist" aria-label="Administración de impresoras">
        {(
          [
            ['control', 'Control', Printer],
            ['equipos', 'Equipos y dispositivos', Monitor],
            ['hardware', 'Salud de PCs', Cpu],
            ['red', 'Red y paquetes', Network],
            ['soporte', 'Soporte TI', LifeBuoy],
            ['programas', 'Programas', Zap],
            ['historial', 'Historial', History],
          ] as [PageTab, string, typeof Printer][]
        ).map(([value, label, Icon]) => (
          <button key={value} role="tab" aria-selected={tab === value} type="button" onClick={() => setTab(value)}
            onKeyDown={event => {
              const tabs = Array.from(event.currentTarget.parentElement!.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
              const i = tabs.indexOf(event.currentTarget);
              const next = {ArrowRight: (i + 1) % tabs.length, ArrowLeft: (i + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1}[event.key];
              if (next === undefined) return;
              event.preventDefault();
              tabs[next].focus();
              tabs[next].click();
            }}>
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
            {value === 'hardware' && (hardwareKpis.needsImprovement + hardwareKpis.obsolete + hardwareKpis.pendingAi) > 0 && (
              <span className="vc-pr-fleet-tab-count">
                {hardwareKpis.pendingAi > 0 ? hardwareKpis.pendingAi : hardwareKpis.needsImprovement + hardwareKpis.obsolete}
              </span>
            )}
            {value === 'soporte' && ticketCounts.active > 0 && (
              <span className="vc-pr-fleet-tab-count is-ticket">{ticketCounts.active}</span>
            )}
          </button>
        ))}
        <button
          className="vc-pr-fleet-refresh"
          type="button"
          onClick={() => void refreshWorkspace()}
          disabled={refreshing}
          aria-label="Actualizar datos"
        >
          <RefreshCw size={15} className={refreshing ? 'is-spinning' : ''} /> Actualizar
        </button>
      </nav>

      {tab === 'control' && (
        <>
          <div className="vc-pr-fleet-controlbar">
            <label>
              <span>Impresora</span>
              <select
                value={selectedPrinterId}
                onChange={(event) => setSelectedPrinterId(event.target.value)}
                disabled={!activeAssets.length}
              >
                {!activeAssets.length && <option value="">Sin impresoras disponibles</option>}
                {activeAssets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name} · {asset.asset_code}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Programa</span>
              <select
                value={currentProfile?.id ?? ''}
                onChange={(event) => setSelectedProfileId(event.target.value)}
                disabled={!profilesForSelectedTarget.length}
              >
                {!profilesForSelectedTarget.length && <option value="">Sin programas disponibles</option>}
                {profilesForSelectedTarget.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.display_name}
                  </option>
                ))}
              </select>
            </label>
            <div className="vc-pr-fleet-target-state" data-connected={Boolean(selectedTarget?.bridge_device_id)}>
              <span className="vc-pr-fleet-status-dot" />
              {selectedTarget?.bridge_device_id ? 'Puente vinculado' : 'Puente pendiente'}
            </div>
          </div>
          {profileTriggers.length > 0 && (
            <div className="vc-pr-fleet-trigger-preview">
              <strong>Triggers configurados</strong>
              {profileTriggers.map((trigger) => (
                <span key={trigger.id}>
                  {trigger.trigger_key} · {trigger.action_type}
                  {trigger.requires_confirmation ? ' · confirma' : ''}
                </span>
              ))}
            </div>
          )}
          <PrinterRemoteControl
            organizationId={organizationId ?? undefined}
            branchId={branchId || undefined}
            branchName={branches.find((branch) => branch.id === branchId)?.name}
            targetId={selectedTarget?.id}
            targetIdByPrinterAssetId={targetIdByPrinterAssetId}
            onSelectPrinterAsset={(assetId) => setSelectedPrinterId(assetId)}
            programProfileId={currentProfile?.id}
            printerAssetId={selectedPrinterId || undefined}
            onHardwareAuditComplete={() => void refreshWorkspace()}
            fleetHealthByDeviceId={fleetHealthByDeviceId}
            fleetTelemetryByDeviceId={fleetTelemetryByDeviceId}
            onOpenNetworkTab={() => setTab('red')}
            openSupportTicketsCount={ticketCounts.active}
          />
          {!activeAssets.length && (
            <div className="vc-pr-fleet-empty">
              {assets.length
                ? 'Todas las impresoras están retiradas. Reactiva una ficha desde “Equipos y dispositivos” para volver a controlarla.'
                : 'Aún no hay activos de impresora en esta sucursal. Registra los equipos reales en “Equipos y dispositivos”.'}
            </div>
          )}
        </>
      )}

      {tab === 'equipos' && (
        <div className="vc-pr-fleet-equipos-stack">
          <section className="vc-pr-fleet-card">
            <div className="vc-pr-fleet-card-title">
              <PrinterIcon />
              <div>
                <h3>Activos de impresión</h3>
                <p>El registro usa equipos existentes; asigna el puente Windows de la PC que controla cada impresora y edita o retira fichas sin perder historial.</p>
              </div>
            </div>
            <div className="vc-pr-fleet-table-wrap table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Activo</th>
                    <th>Tipo y estado</th>
                    <th>Ubicación</th>
                    <th>Puente Windows asignado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {assets.map((asset) => {
                    const target = targets.find((row) => row.printer_asset_id === asset.id && row.active)
                      ?? targets.find((row) => row.printer_asset_id === asset.id);
                    const bridge = devices.find((device) => device.id === target?.bridge_device_id);
                    return (
                      <tr key={asset.id}>
                        <td>
                          <strong>{asset.name}</strong>
                          <small>
                            {asset.asset_code} · {asset.manufacturer || 'Fabricante pendiente'} {asset.model || ''}
                          </small>
                        </td>
                        <td>
                          {asset.equipment_type}
                          {asset.status ? ` · ${asset.status}` : ''}
                        </td>
                        <td>{asset.location || 'Pendiente'}</td>
                        <td>
                          <div className="vc-pr-fleet-bridge-cell">
                            <span className={`vc-pr-fleet-pill ${bridge?.status === 'active' && asset.status !== 'Retirado' ? 'is-online' : 'is-muted'}`}>
                              {asset.status === 'Retirado'
                                ? 'Retirada'
                                : bridge?.status === 'active'
                                  ? bridge.display_name
                                  : target?.bridge_device_id
                                    ? 'Puente revocado'
                                    : 'Sin vincular'}
                            </span>
                            <label className="vc-pr-fleet-bridge-select">
                              <span className="sr-only">Puente Windows para {asset.name}</span>
                              <select
                                aria-label={`Puente Windows para ${asset.name}`}
                                value={asset.status !== 'Retirado' && target?.active && activeBridges.some((device) => device.id === target?.bridge_device_id) ? target.bridge_device_id ?? '' : ''}
                                onChange={(event) => void assignBridge(asset.id, event.target.value)}
                                disabled={!canManage || busy || asset.status === 'Retirado'}
                              >
                                <option value="">Sin puente asignado</option>
                                {activeBridges.map((device) => (
                                  <option key={device.id} value={device.id}>
                                    {device.display_name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        </td>
                        <td>
                          <div className="vc-pr-fleet-asset-actions">
                            <button
                              type="button"
                              className="vc-pr-fleet-small"
                              onClick={() => editAsset(asset)}
                              disabled={!canManage || busy}
                              aria-label={`Editar ${asset.name}`}
                            >
                              <Pencil size={14} /> Editar
                            </button>
                            {asset.status === 'Retirado' ? (
                              <button
                                type="button"
                                className="vc-pr-fleet-small"
                                onClick={() => void restoreAsset(asset)}
                                disabled={!canManage || busy}
                              >
                                <RotateCcw size={14} /> Reactivar
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="vc-pr-fleet-small is-danger"
                                onClick={() =>
                                  setConfirm({
                                    title: `Retirar ${asset.name}`,
                                    description: 'Se quitará del control activo y se conservarán la ficha, las asignaciones históricas y las órdenes registradas.',
                                    action: () => retireAsset(asset),
                                  })
                                }
                                disabled={!canManage || busy}
                              >
                                <Archive size={14} /> Retirar
                              </button>
                            )}
                            <button
                              type="button"
                              className="vc-pr-fleet-small"
                              onClick={() => {
                                setSelectedPrinterId(asset.id);
                                setPairingPrinterId(asset.id);
                                setDeviceType('windows_bridge');
                              }}
                              disabled={asset.status === 'Retirado'}
                            >
                              Configurar
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {!assets.length && (
                    <tr>
                      <td colSpan={5} className="vc-pr-fleet-empty-cell">
                        No hay impresoras registradas. Agrega solo equipos existentes y confirma sus datos.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <form className="vc-pr-fleet-form" onSubmit={saveAsset}>
              <h4>{editingAssetId ? 'Editar ficha de equipo' : 'Agregar equipo de taller al registro'}</h4>
              <div className="vc-pr-fleet-form-grid">
                <label>
                  <span>Código de activo *</span>
                  <input
                    required
                    maxLength={80}
                    value={assetForm.assetCode}
                    onChange={(event) => setAssetForm({ ...assetForm, assetCode: event.target.value })}
                    placeholder="Código interno confirmado"
                  />
                </label>
                <label>
                  <span>Nombre *</span>
                  <input
                    required
                    maxLength={120}
                    value={assetForm.name}
                    onChange={(event) => setAssetForm({ ...assetForm, name: event.target.value })}
                    placeholder="Nombre usado en el taller"
                  />
                </label>
                <label>
                  <span>Tipo de equipo</span>
                  <select
                    value={assetForm.equipmentType}
                    onChange={(event) => setAssetForm({ ...assetForm, equipmentType: event.target.value })}
                    disabled={Boolean(editingAssetId)}
                  >
                    {EQUIPMENT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                    {!EQUIPMENT_TYPE_OPTIONS.some((opt) => opt === assetForm.equipmentType) && assetForm.equipmentType && (
                      <option value={assetForm.equipmentType}>{assetForm.equipmentType}</option>
                    )}
                  </select>
                </label>
                <label>
                  <span>Fabricante</span>
                  <input
                    maxLength={120}
                    value={assetForm.manufacturer}
                    onChange={(event) => setAssetForm({ ...assetForm, manufacturer: event.target.value })}
                  />
                </label>
                <label>
                  <span>Modelo</span>
                  <input
                    maxLength={120}
                    value={assetForm.model}
                    onChange={(event) => setAssetForm({ ...assetForm, model: event.target.value })}
                  />
                </label>
                <label className="is-wide">
                  <span>Ubicación</span>
                  <input
                    maxLength={200}
                    value={assetForm.location}
                    onChange={(event) => setAssetForm({ ...assetForm, location: event.target.value })}
                    placeholder="Área física confirmada"
                  />
                </label>
              </div>
              <div className="vc-pr-fleet-form-actions">
                <button className="vc-pr-fleet-primary" type="submit" disabled={busy || !canManage}>
                  {editingAssetId ? <Pencil size={15} /> : <Plus size={15} />} {editingAssetId ? 'Guardar cambios' : 'Guardar activo'}
                </button>
                {editingAssetId && (
                  <button className="vc-pr-fleet-small" type="button" onClick={cancelAssetEdit} disabled={busy}>
                    Cancelar edición
                  </button>
                )}
              </div>
            </form>
          </section>

          <div className="vc-pr-fleet-grid">
            <section className="vc-pr-fleet-card">
              <div className="vc-pr-fleet-card-title">
                <Link2 size={19} />
                <div>
                  <h3>Emparejar un dispositivo</h3>
                  <p>Código aleatorio de un solo uso, válido por 24 horas y guardado como hash.</p>
                </div>
              </div>
              <form className="vc-pr-fleet-form vc-pr-fleet-enroll" onSubmit={createPairing}>
                <label>
                  <span>Tipo de dispositivo</span>
                  <select
                    value={deviceType}
                    onChange={(event) => {
                      setDeviceType(event.target.value as 'windows_bridge' | 'android_controller');
                      setActivePairingCode('');
                      setPairingPrinterId('');
                    }}
                  >
                    <option value="windows_bridge">PC con puente Windows (Host)</option>
                    <option value="android_controller">Celular Android de control (Cliente)</option>
                  </select>
                </label>
                {deviceType === 'windows_bridge' && (
                  <label>
                    <span>Impresora inicial (opcional)</span>
                    <select
                      value={pairingPrinterId}
                      onChange={(event) => {
                        setPairingPrinterId(event.target.value);
                        setActivePairingCode('');
                      }}
                    >
                      <option value="">Emparejar el puente con la sucursal</option>
                      {activeAssets.map((asset) => (
                        <option key={asset.id} value={asset.id}>
                          {asset.name} · {asset.asset_code}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p className="vc-pr-fleet-help">
                  Empareja la PC o el celular una vez con la sucursal. La app conserva y renueva su sesión; para quitarle el acceso, revoca o elimina el dispositivo. Usa la clave completa en la primera conexión y siempre en Android. Windows 2.2.1 o posterior también acepta el código corto cuando ya tiene guardada la URL y la llave pública.
                </p>
                <div className="vc-pr-fleet-alert is-info">
                  <QrCode size={16} />
                  <span>
                    <strong>PCs nuevas en 1 clic:</strong> al abrir <em>Visual Corp Impresoras</em> en una PC nueva, la app muestra directamente su código QR en pantalla para aprobarla aquí con un clic o conectar con Google.
                  </span>
                </div>
                {deviceType === 'windows_bridge' && pairingTarget?.bridge_device_id && (
                  <div className="vc-pr-fleet-alert is-info">
                    Esta impresora ya tiene una PC vinculada. Para recuperar esa misma PC, genera una clave y úsala allí. Para cambiar a otra PC, revoca la anterior y libera primero el vínculo.
                  </div>
                )}
                <button className="vc-pr-fleet-primary" type="submit" disabled={busy || !canManage || !branchId}>
                  <Plus size={15} /> Generar código de emparejamiento (24 h)
                </button>
              </form>
              {activePairingCode && (
                <div className="vc-pr-fleet-code" role="status">
                  <div>
                    <small>
                      {DEVICE_TYPE_LABELS[deviceType]} · {activeCodePrinter || branches.find((branch) => branch.id === branchId)?.name || 'Sucursal'}
                    </small>
                    <code>{activePairingCode}</code>
                    <small>Código de un solo uso; vence en 24 horas. Al conectarse, el dispositivo queda recordado hasta que lo revoques.</small>
                  </div>
                  <div className="vc-pr-fleet-code-actions">
                    <button type="button" onClick={() => void copyActiveCode()}>
                      <Copy size={15} /> Código corto
                    </button>
                    <button type="button" className="is-primary" onClick={() => void copyActiveSetupKey()}>
                      <Copy size={15} /> Copiar clave completa
                    </button>
                  </div>
                </div>
              )}
              <div className="vc-pr-fleet-instructions">
                {deviceType === 'windows_bridge' ? (
                  <>
                    <Monitor size={16} />
                    <span>En Windows: Ajustes → Identidad y emparejamiento → pega la clave completa. En Windows 2.2.1+, si ya guardaste la URL y la llave pública, también puedes ingresar el código corto.</span>
                  </>
                ) : (
                  <>
                    <Smartphone size={16} />
                    <span>En Android: Configuración → Emparejar dispositivo → pega la clave completa.</span>
                  </>
                )}
              </div>

              <h4 className="vc-pr-fleet-subtitle">Códigos de emparejamiento recientes</h4>
              <div className="vc-pr-fleet-code-list">
                {pairings.slice(0, 8).map((pairing) => (
                  <div key={pairing.id}>
                    <span>
                      {DEVICE_TYPE_LABELS[pairing.device_type]} ·{' '}
                      {assets.find((asset) => asset.id === pairing.printer_asset_id)?.name || 'Sucursal'}
                    </span>
                    <small>
                      {pairing.consumed_at
                        ? 'Usado'
                        : pairing.revoked_at
                          ? 'Revocado'
                          : new Date(pairing.expires_at).getTime() > Date.now()
                            ? 'Pendiente'
                            : 'Vencido'}{' '}
                      · {timeLabel(pairing.created_at)}
                    </small>
                    {!pairing.consumed_at && !pairing.revoked_at && new Date(pairing.expires_at).getTime() > Date.now() && (
                      <button type="button" onClick={() => void revokePairing(pairing)} disabled={!canManage || busy}>
                        Revocar código
                      </button>
                    )}
                  </div>
                ))}
                {!pairings.length && <p className="vc-pr-fleet-empty">No hay códigos activos o recientes.</p>}
              </div>
              {selectedTarget?.bridge_device_id && (
                <div className="vc-pr-fleet-release">
                  <AlertTriangle size={16} />
                  <span>
                    Para reemplazar el puente de {selectedAsset?.name}, revoca el dispositivo y libera el vínculo con confirmación.
                  </span>
                  <button
                    type="button"
                    disabled={!canManage || busy}
                    onClick={() =>
                      setConfirm({
                        title: 'Liberar el puente asignado',
                        description: `Se quitará la asignación entre ${selectedAsset?.name || 'la impresora'} y el puente revocado. La impresora quedará sin control remoto hasta emparejar otra PC.`,
                        action: () => releaseBridge(selectedTarget),
                      })
                    }
                  >
                    Liberar vínculo
                  </button>
                </div>
              )}
            </section>

            <section className="vc-pr-fleet-card">
              <div className="vc-pr-fleet-card-title vc-pr-fleet-card-title-row">
                <div className="vc-pr-fleet-card-title-main">
                  <Monitor size={19} />
                  <div>
                    <h3>Hosts Windows ↔ Clientes Móviles</h3>
                    <p>
                      Estado en vivo por heartbeat, impresoras asignadas a cada Host PC y salud de hardware en{' '}
                      {branches.find((branch) => branch.id === branchId)?.name || 'la sucursal'}.
                    </p>
                  </div>
                </div>
                {revokedDevices.length > 0 && canManage && (
                  <button
                    type="button"
                    className="vc-pr-fleet-small is-danger"
                    onClick={() =>
                      setConfirm({
                        title: `Limpiar ${revokedDevices.length} ${revokedDevices.length === 1 ? 'dispositivo revocado' : 'dispositivos revocados'}`,
                        description:
                          'Se eliminarán permanentemente todos los dispositivos revocados de esta sucursal junto con sus códigos usados y comandos históricos.',
                        tone: 'danger',
                        destructive: true,
                        confirmLabel: 'Limpiar revocados',
                        action: deleteAllRevokedDevices,
                      })
                    }
                  >
                    <Trash2 size={14} /> Limpiar revocados ({revokedDevices.length})
                  </button>
                )}
              </div>

              <div className="vc-pr-fleet-device-group">
                <div className="vc-pr-fleet-group-head">
                  <h4>Hosts Windows (Puentes de PC)</h4>
                  <span>{windowsDevices.filter((d) => d.status === 'active').length} activos</span>
                </div>
                <div className="vc-pr-fleet-device-list">
                  {windowsDevices.map((device) => {
                    const signal = getDeviceSignal(device.last_seen_at);
                    const assigned = targets
                      .filter((t) => t.active && t.bridge_device_id === device.id)
                      .map((t) => activeAssets.find((a) => a.id === t.printer_asset_id))
                      .filter((a): a is Asset => Boolean(a));
                    const diag = diagnosticByDeviceId.get(device.id);
                    const gradeMeta = diag ? HEALTH_GRADE_META[diag.health_grade] : null;
                    return (
                      <article key={device.id} className="vc-pr-fleet-device is-host">
                        <span className="vc-pr-fleet-device-icon windows_bridge" aria-hidden="true">
                          <Monitor size={17} />
                        </span>
                        <div className="vc-pr-fleet-device-body">
                          <div className="vc-pr-fleet-device-top">
                            <strong>{device.display_name}</strong>
                            <div className="vc-pr-fleet-device-badges">
                              {device.status === 'active' ? (
                                <span className={`vc-pr-fleet-signal is-${signal.tone}`}>
                                  <span className="vc-pr-fleet-signal-dot" aria-hidden="true" />
                                  {signal.label}
                                </span>
                              ) : (
                                <span className="vc-pr-fleet-pill is-muted">
                                  {device.status === 'revoked' ? 'Revocado' : 'Pendiente'}
                                </span>
                              )}
                              {gradeMeta && diag && (
                                <button
                                  type="button"
                                  className={`vc-pr-fleet-health-badge ${gradeMeta.toneClass}`}
                                  onClick={() => setTab('hardware')}
                                  title={`Puntaje ${diag.overall_score}/100 · Ver en Salud de PCs`}
                                >
                                  {gradeMeta.label} · {diag.overall_score}
                                </button>
                              )}
                            </div>
                          </div>
                          <small>
                            {assigned.length === 0
                              ? 'Sin impresoras asignadas'
                              : `${assigned.length} ${assigned.length === 1 ? 'impresora asignada' : 'impresoras asignadas'}: ${assigned.map((a) => a.name).join(', ')}`}
                          </small>
                          <small>Último heartbeat: {timeLabel(device.last_seen_at)}</small>
                        </div>
                        {renderDeviceActions(device)}
                      </article>
                    );
                  })}
                  {!windowsDevices.length && <p className="vc-pr-fleet-empty">Aún no hay PCs puente Windows emparejadas.</p>}
                </div>
              </div>

              <div className="vc-pr-fleet-device-group">
                <div className="vc-pr-fleet-group-head">
                  <h4>Clientes Móviles (Android)</h4>
                  <span>{androidDevices.filter((d) => d.status === 'active').length} activos</span>
                </div>
                <div className="vc-pr-fleet-device-list">
                  {androidDevices.map((device) => {
                    const signal = getDeviceSignal(device.last_seen_at);
                    return (
                      <article key={device.id} className="vc-pr-fleet-device">
                        <span className="vc-pr-fleet-device-icon android_controller" aria-hidden="true">
                          <Smartphone size={17} />
                        </span>
                        <div className="vc-pr-fleet-device-body">
                          <div className="vc-pr-fleet-device-top">
                            <strong>{device.display_name}</strong>
                            <div className="vc-pr-fleet-device-badges">
                              {device.status === 'active' ? (
                                <span className={`vc-pr-fleet-signal is-${signal.tone}`}>
                                  <span className="vc-pr-fleet-signal-dot" aria-hidden="true" />
                                  {signal.label}
                                </span>
                              ) : (
                                <span className="vc-pr-fleet-pill is-muted">
                                  {device.status === 'revoked' ? 'Revocado' : 'Pendiente'}
                                </span>
                              )}
                            </div>
                          </div>
                          <small>Controlador remoto Android · Último heartbeat: {timeLabel(device.last_seen_at)}</small>
                        </div>
                        {renderDeviceActions(device)}
                      </article>
                    );
                  })}
                  {!androidDevices.length && <p className="vc-pr-fleet-empty">Aún no hay celulares Android emparejados.</p>}
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {tab === 'hardware' && (
        <div className="vc-pr-fleet-hw-stack">
          {diagnosticsSchemaMissing && (
            <div className="vc-pr-fleet-alert is-info" role="status">
              <AlertTriangle size={17} />
              <span>
                La tabla <code>device_hardware_diagnostics</code> aún no está aplicada en el entorno Supabase remoto. Ejecuta la migración{' '}
                <code>20261201180000_printer_device_hardware_diagnostics.sql</code> para persistir y consultar auditorías de hardware.
              </span>
            </div>
          )}

          <section className="vc-pr-fleet-kpi-grid" aria-label="Resumen de salud de PCs">
            <article className="vc-pr-fleet-kpi-card">
              <span>PCs auditadas</span>
              <strong>
                {hardwareKpis.auditedCount}
                <small>/ {hardwareKpis.totalHosts}</small>
              </strong>
              <small>Hosts Windows activos en sucursal</small>
            </article>
            <article className="vc-pr-fleet-kpi-card is-good">
              <span>Óptimas / Buenas</span>
              <strong>{hardwareKpis.healthy}</strong>
              <small>Operan sin cuellos de botella críticos</small>
            </article>
            <article className="vc-pr-fleet-kpi-card is-warn">
              <span>Requieren mejora</span>
              <strong>{hardwareKpis.needsImprovement}</strong>
              <small>Conviene ampliar RAM, SSD o red</small>
            </article>
            <article className="vc-pr-fleet-kpi-card is-danger">
              <span>Obsoletas / Compra urgente</span>
              <strong>{hardwareKpis.obsolete}</strong>
              <small>Riesgo de lentitud o paro en RIP</small>
            </article>
          </section>

          <div className="vc-pr-fleet-hw-toolbar">
            <div className="vc-pr-fleet-hw-filters" role="group" aria-label="Filtrar PCs por salud">
              {(
                [
                  ['all', `Todas (${hostHealthEntries.length})`],
                  ['needs_action', `Requieren mejora o compra (${hardwareKpis.needsImprovement + hardwareKpis.obsolete})`],
                  ['healthy', `Óptimas (${hardwareKpis.healthy})`],
                ] as [HardwareFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`vc-pr-fleet-filter-btn ${hardwareFilter === key ? 'is-active' : ''}`}
                  onClick={() => setHardwareFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="vc-pr-fleet-primary"
              onClick={() => void copyPurchaseShoppingList()}
              disabled={hardwareKpis.auditedCount === 0}
            >
              <Copy size={15} /> Copiar lista de compras/mejoras
            </button>
          </div>

          {filteredHostHealth.length === 0 ? (
            <div className="vc-pr-fleet-card">
              <p className="vc-pr-fleet-empty">
                {hostHealthEntries.length === 0
                  ? 'Aún no hay PCs puente Windows activas en esta sucursal. Empareja una en Equipos y dispositivos.'
                  : 'Ninguna PC coincide con el filtro seleccionado.'}
              </p>
            </div>
          ) : (
            <div className="vc-pr-fleet-hw-grid">
              {filteredHostHealth.map((entry) => {
                const diag = entry.diagnostic;
                const gradeMeta = diag ? HEALTH_GRADE_META[diag.health_grade] : null;
                const aiGradeMeta = diag?.ai_verdict ? HEALTH_GRADE_META[diag.ai_verdict] : null;
                const isAuditing = auditingDeviceId === entry.deviceId;
                const isAnalyzing = Boolean(analyzingDeviceIds[entry.deviceId]) || batchAnalyzing;
                const isSavingUsage = savingUsageDeviceId === entry.deviceId;
                const hostActionActive =
                  runningHostAction?.deviceId === entry.deviceId ? runningHostAction.action : null;
                const macAddresses = diag?.mac_addresses ?? [];
                const primaryMac = macAddresses[0] || '';
                const lanIp = diag?.lan_ip || '';
                const wolRelayHost =
                  onlineWolRelayHosts.find((other) => other.deviceId !== entry.deviceId) ?? null;
                const draft = usageDrafts[entry.deviceId] ?? {
                  role: diag?.usage_role ?? 'impresion_rip',
                  notes: diag?.usage_notes ?? '',
                };
                const usageDirty =
                  Boolean(diag) &&
                  (draft.role !== diag!.usage_role || draft.notes.trim() !== (diag!.usage_notes || '').trim());

                return (
                  <article
                    key={entry.deviceId}
                    className={`vc-pr-fleet-card vc-pr-fleet-hw-card ${
                      (aiGradeMeta ?? gradeMeta) ? (aiGradeMeta ?? gradeMeta)!.toneClass : 'is-pending'
                    }`}
                  >
                    <div className="vc-pr-fleet-hw-head">
                      <div className="vc-pr-fleet-hw-identity">
                        <div className="vc-pr-fleet-hw-title-row">
                          <Cpu size={18} aria-hidden="true" />
                          <h3>{entry.displayName}</h3>
                          <span className={`vc-pr-fleet-signal is-${entry.signal.tone}`}>
                            <span className="vc-pr-fleet-signal-dot" aria-hidden="true" />
                            {entry.signal.label}
                          </span>
                        </div>
                        <small>
                          {entry.device && entry.device.display_name !== entry.displayName ? `${entry.device.display_name} · ` : ''}
                          {entry.assignedAssets.length > 0
                            ? `Equipos: ${entry.assignedAssets.map((a) => a.name).join(', ')}`
                            : 'Sin equipos asignados'}
                        </small>
                        {(lanIp || macAddresses.length > 0) && (
                          <div className="vc-pr-fleet-net-strip" aria-label="Identidad de red de la PC">
                            {lanIp && (
                              <span className="vc-pr-fleet-net-pill">
                                <Network size={12} aria-hidden="true" />
                                <span>IP LAN: {lanIp}</span>
                              </span>
                            )}
                            {macAddresses.map((mac) => (
                              <span key={mac} className="vc-pr-fleet-net-pill">
                                <span>MAC: {mac}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="vc-pr-fleet-hw-verdict">
                        {diag && gradeMeta ? (
                          <>
                            <span className={`vc-pr-fleet-score-pill ${(aiGradeMeta ?? gradeMeta).toneClass}`}>
                              {diag.ai_score ?? diag.overall_score}
                              <small>/100</small>
                            </span>
                            <span className={`vc-pr-fleet-health-badge ${(aiGradeMeta ?? gradeMeta).toneClass}`}>
                              {(aiGradeMeta ?? gradeMeta).label}
                            </span>
                          </>
                        ) : (
                          <span className="vc-pr-fleet-pill is-muted">Sin auditar aún</span>
                        )}
                      </div>
                    </div>

                    {diag ? (
                      <>
                        <div className="vc-pr-fleet-usage-box">
                          <div className="vc-pr-fleet-usage-fields">
                            <label>
                              <span>Uso principal de esta PC</span>
                              <select
                                value={draft.role}
                                disabled={!canControl || isSavingUsage}
                                onChange={(event) => {
                                  const nextRole = event.target.value as UsageRole;
                                  setUsageDrafts((prev) => ({
                                    ...prev,
                                    [entry.deviceId]: { role: nextRole, notes: draft.notes },
                                  }));
                                }}
                              >
                                {USAGE_ROLES.map((roleOpt) => (
                                  <option key={roleOpt.value} value={roleOpt.value}>
                                    {roleOpt.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label>
                              <span>Notas de uso / programas</span>
                              <input
                                type="text"
                                maxLength={240}
                                value={draft.notes}
                                disabled={!canControl || isSavingUsage}
                                placeholder="Ej. FlexiPRINT + CorelDRAW todo el día"
                                onChange={(event) => {
                                  const nextNotes = event.target.value;
                                  setUsageDrafts((prev) => ({
                                    ...prev,
                                    [entry.deviceId]: { role: draft.role, notes: nextNotes },
                                  }));
                                }}
                              />
                            </label>
                          </div>
                          <button
                            type="button"
                            className="vc-pr-fleet-small vc-pr-fleet-usage-save"
                            disabled={!canControl || isSavingUsage || !usageDirty}
                            onClick={() => void saveUsageForDiagnostic(entry)}
                          >
                            <Save size={13} />
                            <span>{isSavingUsage ? 'Guardando…' : 'Guardar uso'}</span>
                          </button>
                        </div>

                        {(diag.hardware_changed_at || entry.changeSummary.length > 0) && (
                          <div className="vc-pr-fleet-change-strip">
                            <div className="vc-pr-fleet-change-meta">
                              <Clock size={13} aria-hidden="true" />
                              <span>
                                Último cambio de hardware:{' '}
                                <strong>{diag.hardware_changed_at ? timeLabel(diag.hardware_changed_at) : 'Sin cambios recientes'}</strong>
                              </span>
                            </div>
                            {entry.changeSummary.length > 0 && (
                              <div className="vc-pr-fleet-change-pills">
                                {entry.changeSummary.map((change, idx) => (
                                  <span key={`${change}-${idx}`} className="vc-pr-fleet-pill is-web">
                                    {change}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {diag.summary && <p className="vc-pr-fleet-hw-summary">{diag.summary}</p>}
                        <div className="vc-pr-fleet-hw-components" aria-label="Desglose por componente">
                          {entry.components.map((comp) => (
                            <div key={comp.key} className={`vc-pr-fleet-comp-tile is-${comp.grade}`}>
                              <div className="vc-pr-fleet-comp-top">
                                <span>{comp.label}</span>
                                <em className={`vc-pr-fleet-comp-grade is-${comp.grade}`}>
                                  {COMPONENT_GRADE_LABELS[comp.grade]}
                                </em>
                              </div>
                              <b title={comp.spec}>{comp.spec}</b>
                            </div>
                          ))}
                        </div>

                        <div className={`vc-pr-fleet-ai-box ${diag.ai_review_pending ? 'is-pending' : ''}`}>
                          <div className="vc-pr-fleet-ai-head">
                            <div className="vc-pr-fleet-ai-title">
                              <Bot size={16} aria-hidden="true" />
                              <h4>Evaluación IA por rol ({USAGE_ROLE_LABELS[draft.role]})</h4>
                            </div>
                            {diag.ai_review_pending ? (
                              <span className="vc-pr-fleet-ai-pending-badge">Pendiente de análisis IA</span>
                            ) : aiGradeMeta && diag.ai_score !== null ? (
                              <span className={`vc-pr-fleet-health-badge ${aiGradeMeta.toneClass}`}>
                                {aiGradeMeta.label} · {diag.ai_score}/100
                              </span>
                            ) : null}
                          </div>

                          {diag.ai_verdict ? (
                            <>
                              {diag.ai_summary && <p className="vc-pr-fleet-ai-summary">{diag.ai_summary}</p>}
                              {entry.aiIssues.length > 0 && (
                                <ul className="vc-pr-fleet-ai-issues">
                                  {entry.aiIssues.map((issue, idx) => (
                                    <li key={`${issue.component}-${idx}`} className={`is-${issue.status}`}>
                                      <span className={`vc-pr-fleet-ai-status is-${issue.status}`}>
                                        {issue.status === 'bien' ? 'Bien' : issue.status === 'critico' ? 'Crítico' : 'Atención'}
                                      </span>
                                      <div>
                                        <strong>{issue.component}:</strong> {issue.detail}
                                      </div>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              <div className="vc-pr-fleet-ai-meta">
                                <span>Modelo: {diag.ai_model || 'IA'}</span>
                                {diag.ai_analyzed_at && <span>Analizada: {timeLabel(diag.ai_analyzed_at)}</span>}
                              </div>
                            </>
                          ) : (
                            <p className="vc-pr-fleet-ai-empty">
                              Aún no se ha ejecutado el análisis IA para este rol. Pulsa <strong>Analizar con IA</strong> para evaluar si cumple y generar la lista exacta de compras.
                            </p>
                          )}
                        </div>

                        <div className="vc-pr-fleet-hw-recs">
                          <div className="vc-pr-fleet-hw-recs-head">
                            <ShoppingCart size={15} aria-hidden="true" />
                            <h4>Qué necesita comprarse o mejorarse</h4>
                          </div>
                          {entry.aiShoppingList.length > 0 ? (
                            <ul className="vc-pr-fleet-rec-list">
                              {entry.aiShoppingList.map((item, idx) => (
                                <li key={`${item.component}-${idx}`} className={`vc-pr-fleet-rec-item is-${item.priority}`}>
                                  <div className="vc-pr-fleet-rec-top">
                                    <span className={`vc-pr-fleet-sev is-${item.priority}`}>
                                      {item.priority === 'alta' ? 'Alta' : item.priority === 'media' ? 'Media' : 'Baja'}
                                    </span>
                                    <strong>{item.component}</strong>
                                  </div>
                                  <p className="vc-pr-fleet-rec-purchase">{item.item}</p>
                                  <small>{item.reason}</small>
                                </li>
                              ))}
                            </ul>
                          ) : entry.recommendations.length === 0 ? (
                            <div className="vc-pr-fleet-hw-ok-box">
                              <CheckCircle2 size={15} aria-hidden="true" />
                              <span>Sin compras ni mejoras urgentes detectadas en esta auditoría.</span>
                            </div>
                          ) : (
                            <ul className="vc-pr-fleet-rec-list">
                              {entry.recommendations.map((rec, idx) => (
                                <li key={`${rec.component}-${idx}`} className={`vc-pr-fleet-rec-item is-${rec.severity}`}>
                                  <div className="vc-pr-fleet-rec-top">
                                    <span className={`vc-pr-fleet-sev is-${rec.severity}`}>
                                      {rec.severity === 'alta' ? 'Alta' : rec.severity === 'media' ? 'Media' : 'Baja'}
                                    </span>
                                    <strong>{rec.component}</strong>
                                  </div>
                                  <p className="vc-pr-fleet-rec-purchase">{rec.suggestedPurchase}</p>
                                  <small>{rec.reason}</small>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        {entry.history.length > 0 && (
                          <details className="vc-pr-fleet-hw-history">
                            <summary>
                              <History size={13} aria-hidden="true" />
                              <span>Historial de cambios ({entry.history.length})</span>
                            </summary>
                            <ul>
                              {entry.history.slice(0, 5).map((hist) => {
                                const changes = parseChangeSummary(hist.change_summary);
                                const histRole = USAGE_ROLE_LABELS[normalizeUsageRole(hist.usage_role)] ?? hist.usage_role;
                                return (
                                  <li key={hist.id}>
                                    <strong>{timeLabel(hist.recorded_at)}</strong>
                                    <span>
                                      {hist.overall_score}/100 · {histRole}
                                      {changes.length > 0 ? ` · ${changes.join(', ')}` : ''}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          </details>
                        )}
                      </>
                    ) : (
                      <div className="vc-pr-fleet-hw-empty">
                        <Sparkles size={18} aria-hidden="true" />
                        <p>
                          Esta PC aún no ha enviado su primer reporte de hardware. Pulsa <strong>Auditar PC ahora</strong> para inspeccionar CPU, RAM, GPU, placa madre, discos y red.
                        </p>
                      </div>
                    )}

                    <div className="vc-pr-fleet-hw-remote-box" aria-label="Mantenimiento y energía remota de PC">
                      <div className="vc-pr-fleet-hw-remote-group">
                        <span className="vc-pr-fleet-hw-remote-label">Mantenimiento y soporte</span>
                        <div className="vc-pr-fleet-hw-remote-btns">
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            disabled={!entry.primaryTarget || !canControl || Boolean(hostActionActive)}
                            onClick={() => void triggerCleanupForHost(entry)}
                          >
                            <Sparkles size={13} className={hostActionActive === 'pc_cleanup' ? 'is-spinning' : ''} />
                            <span>{hostActionActive === 'pc_cleanup' ? 'Limpiando…' : 'Limpieza segura PC'}</span>
                          </button>
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            disabled={!canControl || ticketsSchemaMissing}
                            onClick={() => openQuickTicketModal(entry)}
                          >
                            <LifeBuoy size={13} />
                            <span>Reportar soporte TI</span>
                          </button>
                        </div>
                      </div>

                      <div className="vc-pr-fleet-hw-remote-group">
                        <span className="vc-pr-fleet-hw-remote-label">Energía PC</span>
                        <div className="vc-pr-fleet-hw-remote-btns">
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            disabled={!entry.primaryTarget || !canControl || Boolean(hostActionActive)}
                            onClick={() =>
                              setConfirm({
                                title: `Reiniciar ${entry.displayName} (30s)`,
                                description: `Se enviará una orden de reinicio con cuenta regresiva de 30 segundos a ${entry.displayName}. Asegúrate de no interrumpir una impresión en curso.`,
                                tone: 'danger',
                                destructive: true,
                                confirmLabel: 'Reiniciar PC (30s)',
                                action: () => triggerPowerForHost(entry, 'restart'),
                              })
                            }
                          >
                            <RotateCw size={13} />
                            <span>Reiniciar (30s)</span>
                          </button>
                          <button
                            type="button"
                            className="vc-pr-fleet-small is-danger"
                            disabled={!entry.primaryTarget || !canControl || Boolean(hostActionActive)}
                            onClick={() =>
                              setConfirm({
                                title: `Apagar ${entry.displayName} (30s)`,
                                description: `Se programará el apagado de ${entry.displayName} en 30 segundos. Podrás cancelar dentro de la ventana si es necesario.`,
                                tone: 'danger',
                                destructive: true,
                                confirmLabel: 'Apagar PC (30s)',
                                action: () => triggerPowerForHost(entry, 'shutdown'),
                              })
                            }
                          >
                            <Power size={13} />
                            <span>Apagar (30s)</span>
                          </button>
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            disabled={!entry.primaryTarget || !canControl || Boolean(hostActionActive)}
                            onClick={() =>
                              setConfirm({
                                title: `Suspender ${entry.displayName}`,
                                description: `La PC ${entry.displayName} entrará en suspensión inmediatamente y el puente quedará fuera de línea hasta despertarla.`,
                                tone: 'warning',
                                destructive: false,
                                confirmLabel: 'Suspender PC',
                                action: () => triggerPowerForHost(entry, 'sleep'),
                              })
                            }
                          >
                            <Moon size={13} />
                            <span>Suspender</span>
                          </button>
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            disabled={!entry.primaryTarget || !canControl || Boolean(hostActionActive)}
                            onClick={() =>
                              setConfirm({
                                title: `Cancelar apagado en ${entry.displayName}`,
                                description: `Se enviará la orden para abortar cualquier apagado o reinicio programado pendiente en ${entry.displayName}.`,
                                tone: 'warning',
                                destructive: false,
                                confirmLabel: 'Cancelar apagado',
                                action: () => triggerPowerForHost(entry, 'cancel_power'),
                              })
                            }
                          >
                            <Ban size={13} />
                            <span>Cancelar apagado</span>
                          </button>
                          {primaryMac && (
                            <button
                              type="button"
                              className="vc-pr-fleet-small is-wol"
                              disabled={!wolRelayHost || !canControl || Boolean(hostActionActive)}
                              title={
                                wolRelayHost
                                  ? `Enviar Wake-on-LAN a ${primaryMac} usando ${wolRelayHost.displayName}`
                                  : 'Requiere otro Host Windows en línea en la sucursal para enviar el paquete Wake-on-LAN.'
                              }
                              onClick={() => {
                                if (!wolRelayHost) return;
                                setConfirm({
                                  title: `Encender ${entry.displayName} (WoL)`,
                                  description: `Se enviará un paquete Wake-on-LAN a la MAC ${primaryMac} a través de ${wolRelayHost.displayName}.`,
                                  tone: 'warning',
                                  destructive: false,
                                  confirmLabel: 'Enviar WoL',
                                  action: () => triggerWakeOnLanForHost(entry, primaryMac, wolRelayHost),
                                });
                              }}
                            >
                              <Zap size={13} />
                              <span>{hostActionActive === 'wake_lan' ? 'Enviando WoL…' : 'Encender PC (WoL)'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="vc-pr-fleet-hw-footer">
                      <small>
                        {diag ? `Auditada: ${timeLabel(diag.collected_at)}` : `Último heartbeat: ${timeLabel(entry.device?.last_seen_at)}`}
                      </small>
                      <div className="vc-pr-fleet-hw-actions">
                        {diag && (
                          <>
                            <button
                              type="button"
                              className="vc-pr-fleet-small"
                              onClick={() => void copyAiPromptForEntry(entry)}
                            >
                              <Copy size={13} />
                              <span>Copiar prompt IA</span>
                            </button>
                            <button
                              type="button"
                              className="vc-pr-fleet-small"
                              onClick={() => navigate('/operaciones/compras')}
                            >
                              <ShoppingCart size={13} />
                              <span>Ir a Compras</span>
                            </button>
                            <button
                              type="button"
                              className="vc-pr-fleet-primary"
                              disabled={isAnalyzing || !canControl || diagnosticsSchemaMissing}
                              onClick={() => void analyzeDiagnosticWithAi(entry)}
                            >
                              <Bot size={14} className={isAnalyzing ? 'is-spinning' : ''} />
                              <span>{isAnalyzing ? 'Analizando…' : 'Analizar con IA'}</span>
                            </button>
                          </>
                        )}
                        {entry.primaryTarget ? (
                          <button
                            type="button"
                            className={diag ? 'vc-pr-fleet-small' : 'vc-pr-fleet-primary'}
                            disabled={isAuditing || !canControl || diagnosticsSchemaMissing}
                            onClick={() => void triggerHardwareAuditForHost(entry)}
                          >
                            <RefreshCw size={14} className={isAuditing ? 'is-spinning' : ''} />
                            <span>{isAuditing ? 'Auditando PC…' : 'Auditar PC ahora'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="vc-pr-fleet-small"
                            onClick={() => setTab('equipos')}
                          >
                            Asignar impresora para auditar
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'soporte' && (
        <div className="vc-pr-fleet-support-stack">
          {ticketsSchemaMissing && (
            <div className="vc-pr-fleet-alert is-info" role="status">
              <AlertTriangle size={17} />
              <span>
                La tabla <code>pc_support_tickets</code> aún no está aplicada en el entorno Supabase remoto. Ejecuta la migración{' '}
                <code>20261202140000_workshop_v24_support_power_cleanup.sql</code> para habilitar Soporte TI.
              </span>
            </div>
          )}

          <div className="vc-pr-fleet-hw-toolbar">
            <div className="vc-pr-fleet-hw-filters" role="group" aria-label="Filtrar tickets de soporte">
              {(
                [
                  ['all', `Todos (${ticketCounts.total})`],
                  ['abierto', `Abiertos (${ticketCounts.open})`],
                  ['en_proceso', `En proceso (${ticketCounts.inProgress})`],
                  ['resuelto', `Resueltos (${ticketCounts.resolved})`],
                ] as [TicketFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={`vc-pr-fleet-filter-btn ${ticketFilter === key ? 'is-active' : ''}`}
                  onClick={() => setTicketFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="vc-pr-fleet-primary"
              onClick={() => openQuickTicketModal()}
              disabled={!canControl || ticketsSchemaMissing}
            >
              <Ticket size={15} /> Nuevo ticket
            </button>
          </div>

          {filteredSupportTickets.length === 0 ? (
            <div className="vc-pr-fleet-card">
              <p className="vc-pr-fleet-empty">
                {supportTickets.length === 0
                  ? 'No hay tickets de soporte TI registrados en esta sucursal.'
                  : 'Ningún ticket coincide con el filtro seleccionado.'}
              </p>
            </div>
          ) : (
            <div className="vc-pr-fleet-ticket-grid">
              {filteredSupportTickets.map((ticket) => {
                const isUpdating = updatingTicketId === ticket.id;
                const noteDraft = ticketNoteDrafts[ticket.id] ?? ticket.resolution_notes;
                const hasSnapshot = Object.keys(ticket.diagnostic_snapshot || {}).length > 0;
                const hasScreenshot = Boolean(
                  ticket.screenshot_data_url &&
                    (ticket.screenshot_data_url.startsWith('data:image/') ||
                      ticket.screenshot_data_url.startsWith('https://')),
                );

                return (
                  <article
                    key={ticket.id}
                    className={`vc-pr-fleet-card vc-pr-fleet-ticket-card is-sev-${ticket.severity} is-status-${ticket.status}`}
                  >
                    <div className="vc-pr-fleet-ticket-head">
                      <div className="vc-pr-fleet-ticket-badges">
                        <span className={`vc-pr-fleet-sev is-${ticket.severity}`}>
                          {TICKET_SEVERITY_LABELS[ticket.severity]}
                        </span>
                        <span className="vc-pr-fleet-pill is-web">
                          {TICKET_CATEGORY_LABELS[ticket.category]}
                        </span>
                        <span className={`vc-pr-fleet-ticket-status is-${ticket.status}`}>
                          {TICKET_STATUS_LABELS[ticket.status]}
                        </span>
                      </div>
                      <small>{timeLabel(ticket.created_at)}</small>
                    </div>

                    <div className="vc-pr-fleet-ticket-title">
                      <h3>{ticket.title}</h3>
                      <small>
                        PC / Equipo: <strong>{ticket.hostname}</strong> · Reportó: <strong>{ticket.reported_by_name}</strong>
                        {ticket.resolved_at ? ` · Resuelto: ${timeLabel(ticket.resolved_at)}` : ''}
                      </small>
                    </div>

                    {ticket.description && (
                      <p className="vc-pr-fleet-ticket-desc">{ticket.description}</p>
                    )}

                    {hasScreenshot && ticket.screenshot_data_url && (
                      <div className="vc-pr-fleet-ticket-shot">
                        <span>
                          <Camera size={13} aria-hidden="true" /> Captura adjunta
                        </span>
                        <img
                          src={ticket.screenshot_data_url}
                          alt={`Captura del ticket ${ticket.title}`}
                          loading="lazy"
                        />
                      </div>
                    )}

                    {hasSnapshot && (
                      <details className="vc-pr-fleet-hw-history">
                        <summary>
                          <FileText size={13} aria-hidden="true" />
                          <span>Snapshot de diagnóstico / logs</span>
                        </summary>
                        <pre className="vc-pr-fleet-ticket-snapshot">
                          {JSON.stringify(ticket.diagnostic_snapshot, null, 2)}
                        </pre>
                      </details>
                    )}

                    <label className="vc-pr-fleet-ticket-notes">
                      <span>Notas de resolución</span>
                      <textarea
                        rows={2}
                        value={noteDraft}
                        disabled={(!canControl && !canManage) || isUpdating}
                        placeholder="Describe el diagnóstico aplicado, repuesto o solución…"
                        onChange={(event) =>
                          setTicketNoteDrafts((prev) => ({
                            ...prev,
                            [ticket.id]: event.target.value,
                          }))
                        }
                      />
                    </label>

                    <div className="vc-pr-fleet-ticket-actions">
                      <button
                        type="button"
                        className="vc-pr-fleet-small"
                        disabled={(!canControl && !canManage) || isUpdating || ticket.status === 'en_proceso'}
                        onClick={() => void updateSupportTicketStatus(ticket, 'en_proceso')}
                      >
                        <Clock size={14} />
                        <span>{isUpdating ? 'Actualizando…' : 'En proceso'}</span>
                      </button>
                      <button
                        type="button"
                        className="vc-pr-fleet-primary"
                        disabled={(!canControl && !canManage) || isUpdating || ticket.status === 'resuelto'}
                        onClick={() => void updateSupportTicketStatus(ticket, 'resuelto')}
                      >
                        <Check size={14} />
                        <span>{ticket.status === 'resuelto' ? 'Resuelto' : 'Marcar resuelto'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'red' && organizationId && branchId && (
        <FleetSharesAndPackages
          organizationId={organizationId}
          branchId={branchId}
          windowsDevices={windowsDevices}
          canControl={canControl}
          canManage={canManage}
          senderName={String(
            user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || 'Panel Web',
          ).slice(0, 80)}
        />
      )}

      {tab === 'programas' && (
        <div className="vc-pr-fleet-grid">
          <section className="vc-pr-fleet-card">
            <div className="vc-pr-fleet-card-title">
              <Monitor size={19} />
              <div>
                <h3>Perfiles de programas</h3>
                <p>Configura el RIP o software que se usa con cada impresora.</p>
              </div>
            </div>
            <label className="vc-pr-fleet-select">
              <span>Impresora</span>
              <select
                value={selectedPrinterId}
                onChange={(event) => {
                  setSelectedPrinterId(event.target.value);
                  setProfileForm({ name: '', programKey: '', processName: '', windowTitle: '', executablePath: '' });
                }}
              >
                {assets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name} · {asset.asset_code}
                  </option>
                ))}
              </select>
            </label>
            <div className="vc-pr-fleet-profile-list">
              {profilesForSelectedTarget.map((profile) => (
                <button
                  type="button"
                  key={profile.id}
                  className={profile.id === currentProfile?.id ? 'is-selected' : ''}
                  onClick={() => setSelectedProfileId(profile.id)}
                >
                  <strong>{profile.display_name}</strong>
                  <span>
                    {profile.program_key} · {profile.target_process_name || 'Proceso pendiente'}
                  </span>
                  <small>{profile.target_executable_path || 'Ruta del programa pendiente de configurar'}</small>
                </button>
              ))}
              {selectedTarget && !profiles.some((profile) => profile.target_id === selectedTarget.id) && (
                <p className="vc-pr-fleet-empty">Todavía no hay perfiles para esta impresora.</p>
              )}
              {!assets.length && <p className="vc-pr-fleet-empty">Registra primero una impresora real en Equipos y dispositivos.</p>}
            </div>
            <form className="vc-pr-fleet-form" onSubmit={createProfile}>
              <h4>Agregar perfil</h4>
              <div className="vc-pr-fleet-form-grid">
                <label>
                  <span>Nombre visible *</span>
                  <input
                    required
                    maxLength={120}
                    value={profileForm.name}
                    onChange={(event) => setProfileForm({ ...profileForm, name: event.target.value })}
                    placeholder="Ej. RIP de gran formato"
                  />
                </label>
                <label>
                  <span>Clave del programa *</span>
                  <input
                    required
                    maxLength={80}
                    value={profileForm.programKey}
                    onChange={(event) => setProfileForm({ ...profileForm, programKey: event.target.value })}
                    placeholder="Ej. rip-principal"
                  />
                </label>
                <label>
                  <span>Proceso .exe</span>
                  <input
                    maxLength={260}
                    value={profileForm.processName}
                    onChange={(event) => setProfileForm({ ...profileForm, processName: event.target.value })}
                    placeholder="Pendiente de confirmar"
                  />
                </label>
                <label>
                  <span>Título esperado</span>
                  <input
                    maxLength={260}
                    value={profileForm.windowTitle}
                    onChange={(event) => setProfileForm({ ...profileForm, windowTitle: event.target.value })}
                  />
                </label>
                <label className="is-wide">
                  <span>Ruta del ejecutable en la PC</span>
                  <input
                    maxLength={1024}
                    value={profileForm.executablePath}
                    onChange={(event) => setProfileForm({ ...profileForm, executablePath: event.target.value })}
                    placeholder="C:\Ruta real\Programa.exe"
                  />
                </label>
              </div>
              <p className="vc-pr-fleet-note">La ruta se guarda como configuración. El puente Windows debe validarla localmente antes de abrirla.</p>
              <button className="vc-pr-fleet-primary" type="submit" disabled={busy || !canManage || !selectedPrinterId}>
                <Plus size={15} /> Guardar perfil
              </button>
            </form>
          </section>

          <section className="vc-pr-fleet-card">
            <div className="vc-pr-fleet-card-title">
              <Plus size={19} />
              <div>
                <h3>Botones y triggers</h3>
                <p>Asigna acción a Play, pausa u otros botones físicos o de pantalla.</p>
              </div>
            </div>
            <form className="vc-pr-fleet-form" onSubmit={createTrigger}>
              <label>
                <span>Perfil de programa</span>
                <select
                  required
                  value={selectedTriggerProfileId}
                  onChange={(event) => setTriggerForm({ ...triggerForm, profileId: event.target.value })}
                >
                  <option value="">Selecciona perfil</option>
                  {profiles
                    .filter((profile) => profile.target_id === selectedTarget?.id)
                    .map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.display_name}
                      </option>
                    ))}
                </select>
              </label>
              <div className="vc-pr-fleet-form-grid">
                <label>
                  <span>Clave del trigger *</span>
                  <input
                    required
                    maxLength={64}
                    value={triggerForm.key}
                    onChange={(event) => setTriggerForm({ ...triggerForm, key: event.target.value })}
                    placeholder="play, pause, extra-1"
                  />
                </label>
                <label>
                  <span>Acción</span>
                  <select
                    value={triggerForm.action}
                    onChange={(event) => {
                      const action = event.target.value;
                      setTriggerForm((current) => ({
                        ...current,
                        action,
                        requiresConfirmation: action === 'macro' || action === 'sequence' ? true : current.requiresConfirmation,
                      }));
                    }}
                  >
                    {TRIGGER_ACTIONS.map((action) => (
                      <option key={action} value={action}>
                        {action}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                <span>Datos de la acción (JSON)</span>
                <textarea
                  rows={4}
                  value={triggerForm.payload}
                  onChange={(event) => setTriggerForm({ ...triggerForm, payload: event.target.value })}
                  spellCheck={false}
                />
              </label>
              <p className="vc-pr-fleet-note">
                Para macro o secuencia, usa `{'{"label":"Nombre visible","target":"ID calibrado en el puente"}'}`. El puente solo acepta IDs registrados en ese perfil; clicks, hotkeys y rutas arbitrarias no se ejecutan desde este formulario.
              </p>
              <label className="vc-pr-fleet-check">
                <input
                  type="checkbox"
                  checked={triggerForm.requiresConfirmation}
                  onChange={(event) => setTriggerForm({ ...triggerForm, requiresConfirmation: event.target.checked })}
                />
                <span>Pedir confirmación antes de ejecutar</span>
              </label>
              <button className="vc-pr-fleet-primary" type="submit" disabled={busy || !canManage || !currentProfile}>
                <Plus size={15} /> Agregar trigger
              </button>
            </form>
            <h4 className="vc-pr-fleet-subtitle">Bindings activos</h4>
            <div className="vc-pr-fleet-trigger-list">
              {triggers
                .filter((trigger) => trigger.target_id === selectedTarget?.id)
                .map((trigger) => (
                  <div key={trigger.id}>
                    <div>
                      <strong>{trigger.trigger_key}</strong>
                      <small>
                        {profiles.find((profile) => profile.id === trigger.program_profile_id)?.display_name || 'Perfil'} ·{' '}
                        {trigger.action_type}
                        {trigger.requires_confirmation ? ' · confirmación requerida' : ''}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="vc-pr-fleet-small is-danger"
                      onClick={() => void disableTrigger(trigger)}
                      disabled={!canManage}
                    >
                      Desactivar
                    </button>
                  </div>
                ))}
              {!triggers.some((trigger) => trigger.target_id === selectedTarget?.id) && (
                <p className="vc-pr-fleet-empty">Aún no hay botones configurados.</p>
              )}
            </div>
          </section>
        </div>
      )}

      {tab === 'historial' && (
        <section className="vc-pr-fleet-card">
          <div className="vc-pr-fleet-card-title">
            <RefreshCw size={18} />
            <div>
              <h3>Órdenes de control</h3>
              <p>Últimas 80 órdenes de la sucursal, con origen (Web vs Android), estado durable y acuse del puente.</p>
            </div>
          </div>
          <div className="vc-pr-fleet-table-wrap table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Hora</th>
                  <th>Impresora</th>
                  <th>Origen</th>
                  <th>Acción</th>
                  <th>Estado</th>
                  <th>Acuse</th>
                </tr>
              </thead>
              <tbody>
                {commands.map((command) => {
                  const isWeb = command.source === 'web';
                  return (
                    <tr key={command.id}>
                      <td>{timeLabel(command.created_at)}</td>
                      <td>{assets.find((asset) => asset.id === command.printer_asset_id)?.name || command.printer_asset_id.slice(0, 8)}</td>
                      <td>
                        <span className={`vc-pr-fleet-pill ${isWeb ? 'is-web' : 'is-android'}`}>
                          {isWeb ? 'Web' : 'Android'}
                        </span>
                      </td>
                      <td>{command.action_key}</td>
                      <td>
                        <span className={`vc-pr-fleet-pill status-${command.status}`}>{command.status}</span>
                      </td>
                      <td>{command.error_message || timeLabel(command.acknowledged_at)}</td>
                    </tr>
                  );
                })}
                {!commands.length && (
                  <tr>
                    <td colSpan={6} className="vc-pr-fleet-empty-cell">
                      Todavía no hay órdenes registradas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'equipos' && pairings.length > 0 && (
        <p className="vc-pr-fleet-footnote">
          Los códigos consumidos muestran estado y vigencia, nunca el código original ni el hash de emparejamiento.
        </p>
      )}
      <Dialog
        open={newTicketModalOpen}
        onOpenChange={setNewTicketModalOpen}
        title="Nuevo ticket de soporte TI"
        description="Registra una incidencia de hardware, impresión, red o software para seguimiento del taller."
        eyebrow="SOPORTE TI · SUCURSAL"
        icon={<LifeBuoy size={18} />}
        size="md"
        tone="brand"
      >
        <form className="vc-pr-fleet-form" onSubmit={createSupportTicket}>
          <div className="vc-pr-fleet-form-grid">
            <label>
              <span>PC / Host Windows (opcional)</span>
              <select
                value={newTicketForm.deviceId}
                onChange={(event) => {
                  const devId = event.target.value;
                  const match = hostHealthEntries.find((entry) => entry.deviceId === devId);
                  setNewTicketForm((prev) => ({
                    ...prev,
                    deviceId: devId,
                    hostname: match ? match.displayName : prev.hostname,
                  }));
                }}
              >
                <option value="">Otro equipo / ingreso manual</option>
                {hostHealthEntries.map((entry) => (
                  <option key={entry.deviceId} value={entry.deviceId}>
                    {entry.displayName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Nombre / Hostname *</span>
              <input
                required
                maxLength={120}
                value={newTicketForm.hostname}
                onChange={(event) => setNewTicketForm((prev) => ({ ...prev, hostname: event.target.value }))}
                placeholder="Ej. PC-PLOTTER-01"
              />
            </label>
            <label>
              <span>Categoría</span>
              <select
                value={newTicketForm.category}
                onChange={(event) =>
                  setNewTicketForm((prev) => ({ ...prev, category: event.target.value as TicketCategory }))
                }
              >
                {(Object.keys(TICKET_CATEGORY_LABELS) as TicketCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {TICKET_CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Severidad</span>
              <select
                value={newTicketForm.severity}
                onChange={(event) =>
                  setNewTicketForm((prev) => ({ ...prev, severity: event.target.value as TicketSeverity }))
                }
              >
                {(Object.keys(TICKET_SEVERITY_LABELS) as TicketSeverity[]).map((sev) => (
                  <option key={sev} value={sev}>
                    {TICKET_SEVERITY_LABELS[sev]}
                  </option>
                ))}
              </select>
            </label>
            <label className="is-wide">
              <span>Título del problema *</span>
              <input
                required
                minLength={3}
                maxLength={160}
                value={newTicketForm.title}
                onChange={(event) => setNewTicketForm((prev) => ({ ...prev, title: event.target.value }))}
                placeholder="Ej. Spooler lento al enviar lona de 10 metros"
              />
            </label>
            <label className="is-wide">
              <span>Descripción</span>
              <textarea
                rows={3}
                value={newTicketForm.description}
                onChange={(event) => setNewTicketForm((prev) => ({ ...prev, description: event.target.value }))}
                placeholder="Detalle del síntoma, error en pantalla o contexto operativo…"
              />
            </label>
            <label className="is-wide">
              <span>Captura adjunta (opcional, máx. 1.8 MB)</span>
              <input type="file" accept="image/*" onChange={handleTicketScreenshotChange} />
            </label>
          </div>
          <div className="vc-pr-fleet-form-actions">
            <button type="submit" className="vc-pr-fleet-primary" disabled={creatingTicket}>
              <Plus size={15} />
              <span>{creatingTicket ? 'Guardando…' : 'Crear ticket'}</span>
            </button>
            <button
              type="button"
              className="vc-pr-fleet-small"
              onClick={() => setNewTicketModalOpen(false)}
              disabled={creatingTicket}
            >
              Cancelar
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(approveSessionId)}
        onOpenChange={(open) => {
          if (!open && !approvingQr) clearApproveQrParams();
        }}
        title="Aprobar PC del taller en 1 clic"
        description="Autoriza esta computadora para operar en la sucursal seleccionada. Se conectará automáticamente en cuanto confirmes."
        eyebrow="CONEXIÓN QR · 1 CLIC"
        badge={approveShortCode || undefined}
        icon={<QrCode size={18} />}
        size="md"
        tone="brand"
        magicBorder
        spotlight
        busy={approvingQr}
      >
        <form className="vc-pr-fleet-form vc-pr-fleet-qr-modal" onSubmit={handleApproveQrDevice}>
          {approveShortCode && (
            <div className="vc-pr-fleet-qr-code-badge" role="status">
              <span>Código de verificación</span>
              <code>{approveShortCode}</code>
            </div>
          )}
          {approveQrError && (
            <div className="vc-pr-fleet-alert is-error" role="alert">
              <AlertTriangle size={16} />
              <span>{approveQrError}</span>
            </div>
          )}
          {!canManageApproveBranch && approveBranchId && (
            <div className="vc-pr-fleet-alert is-info">
              <AlertTriangle size={16} />
              <span>Tu usuario no tiene permiso para aprobar dispositivos en la sucursal elegida.</span>
            </div>
          )}
          <div className="vc-pr-fleet-form-grid">
            <label className="is-wide">
              <span>Sucursal de destino *</span>
              <select
                required
                value={approveBranchId}
                onChange={(event) => {
                  setApproveBranchId(event.target.value);
                  setApprovePrinterId('');
                  setApproveQrError('');
                }}
                disabled={!branches.length || approvingQr}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name} · {branch.code}
                  </option>
                ))}
              </select>
            </label>
            <label className="is-wide">
              <span>Impresora inicial (opcional)</span>
              <select
                value={approvePrinterId}
                onChange={(event) => setApprovePrinterId(event.target.value)}
                disabled={approvingQr}
              >
                <option value="">Conectar solo con la sucursal (asignar impresora luego)</option>
                {approveBranchAssets.map((asset) => (
                  <option key={asset.id} value={asset.id}>
                    {asset.name} · {asset.asset_code}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="vc-pr-fleet-form-actions">
            <button
              type="submit"
              className="vc-pr-fleet-primary"
              disabled={approvingQr || !approveBranchId || !canManageApproveBranch || !organizationId}
            >
              <CheckCircle2 size={15} />
              <span>{approvingQr ? 'Aprobando y conectando…' : 'Aprobar y conectar PC'}</span>
            </button>
            <button
              type="button"
              className="vc-pr-fleet-small"
              onClick={clearApproveQrParams}
              disabled={approvingQr}
            >
              Cancelar
            </button>
          </div>
        </form>
      </Dialog>

      <AlertDialog
        open={Boolean(confirm)}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={confirm?.title || 'Confirmar acción'}
        description={confirm?.description}
        tone={confirm?.tone ?? 'danger'}
        destructive={confirm?.destructive ?? true}
        confirmLabel={confirm?.confirmLabel ?? 'Confirmar'}
        cancelLabel="Cancelar"
        onConfirm={async () => {
          await confirm?.action();
        }}
      />

      <footer className="vc-pr-fleet-author-credit">
        <span>
          Desarrollado por Esteban Nicola ·{' '}
          <a href="https://estebanico.com" target="_blank" rel="noopener noreferrer">
            estebanico.com
          </a>
        </span>
      </footer>
    </div>
  );
}

function PrinterIcon() {
  return (
    <span className="vc-pr-fleet-printer-icon" aria-hidden="true">
      ▣
    </span>
  );
}

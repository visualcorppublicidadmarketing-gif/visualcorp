import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, MutableRefObject } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  Activity,
  AlertTriangle,
  AppWindow,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Cpu,
  DollarSign,
  Download,
  Droplets,
  Edit3,
  ExternalLink,
  Eye,
  FolderOpen,
  Gamepad2,
  Headphones,
  History,
  LifeBuoy,
  ListOrdered,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Pause,
  Play,
  Printer,
  RefreshCw,
  Ruler,
  Scissors,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Sun,
  Terminal,
  Trash2,
  Tv,
  Upload,
  User,
  Video,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  Wrench,
  X,
  XCircle,
  XOctagon,
  Zap,
} from 'lucide-react';
import { AlertDialog, Dialog } from '../../../components/ui/DialogSystem';
import { useAuth } from '../../../auth/AuthProvider';
import { supabase, supabaseConfigured } from '../../../lib/supabaseClient';
import {
  DEFAULT_PRINTER_STORAGE_KEY,
  GITHUB_RELEASES_LATEST_URL,
  OPERATOR_NAME_STORAGE_KEY,
  PRINTER_ALIASES_STORAGE_KEY,
  ROLL_PRICES_STORAGE_KEY,
  VOICE_TTS_STORAGE_KEY,
  WINDOWS_INSTALLER_DOWNLOAD_URL,
  isAndroidCommandSource,
  normalizeBridgePresence,
  normalizeWatchdogAlert,
  type BridgePresence,
  type CommandSource,
  type DeckColor,
  type OperatorLogEntry,
  type PrinterAck,
  type PrinterAction,
  type PrinterCommand,
  type RemoteMacro,
  type RemoteSequence,
  type WatchdogAlert,
} from './protocol';

export type { RemoteMacro, RemoteSequence };
import { BridgeDiagnosticsCard, type BridgeDiagnostics } from './BridgeDiagnosticsCard';
import {
  DEFAULT_CONSUMABLES_CATALOG,
  type ConsumableCatalogItem,
  compareSemverSimple,
} from './fleetProductionIntel';
import './printer-remote.css';
import './fleet-production-ops.css';

const ArtQueuePanel = lazy(() =>
  import('./ArtQueuePanel').then((mod) => ({ default: mod.ArtQueuePanel }))
);

export type FleetHealthGrade = 'optimo' | 'bueno' | 'requiere_mejora' | 'obsoleto';

export interface FleetDeviceHealthSummary {
  healthGrade: FleetHealthGrade;
  overallScore: number;
  needsUpgrade: boolean;
}

export interface FleetDeviceTelemetrySummary {
  deviceId: string;
  hostname?: string | null;
  diskFreePercent?: number | null;
  mountedDrives?: Array<{ letter?: string; uncPath?: string; status?: string }>;
  bridgeVersion?: string | null;
  tailscaleOnline?: boolean | null;
  ripAlertsCount?: number | null;
  ripAlertSummary?: Array<{ category?: string; severity?: string; message?: string }>;
  dailyPrintedSqm?: number | null;
  updatedAt?: string | null;
}

export interface WorkshopQueueItem {
  id: string;
  code: string;
  title: string;
  status: string;
  priority?: string;
  updatedAt?: string;
}

export interface PrinterRemoteControlProps {
  organizationId?: string;
  branchId?: string;
  branchName?: string;
  printerAssetId?: string;
  targetId?: string;
  targetIdByPrinterAssetId?: Record<string, string>;
  onSelectPrinterAsset?: (printerAssetId: string) => void;
  programProfileId?: string;
  onHardwareAuditComplete?: () => void;
  fleetHealthByDeviceId?: Record<string, FleetDeviceHealthSummary>;
  fleetTelemetryByDeviceId?: Record<string, FleetDeviceTelemetrySummary>;
  onOpenNetworkTab?: () => void;
  openSupportTicketsCount?: number;
  workshopQueueSummary?: WorkshopQueueItem[];
}

type ConnectionState = 'unconfigured' | 'connecting' | 'subscribed' | 'error';
type ToneKind = 'tap' | 'arm' | 'cancel' | 'ack-ok' | 'ack-err' | 'alert';
type ActiveTab = 'mando' | 'art-queue' | 'vista' | 'telemetria' | 'mantenimiento';
type MaterialKey = 'lona' | 'vinil' | 'microperforado' | 'dtf';

interface FeedbackBanner {
  tone: 'ok' | 'error' | 'info';
  text: string;
}

interface ConfiguredTrigger {
  id: string;
  trigger_key: string;
  action_type: string;
  action_payload: Record<string, unknown>;
  requires_confirmation: boolean;
}

interface InspectionReport {
  receivedAt: string;
  message: string;
  printerName?: string;
  data: unknown;
}

interface ScreenshotSnapshot {
  dataUrl: string;
  width?: number;
  height?: number;
  capturedAt: string;
  printerName?: string;
}

interface RollPricesConfig {
  lona: number;
  vinil: number;
  microperforado: number;
  dtf: number;
  inkPerM2: number;
}

interface RollConsumptionEntry {
  id: string;
  createdAt: string;
  operatorName: string;
  printerName: string;
  orderRef: string;
  material: MaterialKey;
  areaM2: number;
  materialCost: number;
  inkCost: number;
  totalCost: number;
  quotedPrice: number;
  profit: number;
}

interface SendActionOptions {
  source?: CommandSource;
  targetPrinterId?: string;
  programProfileId?: string;
  triggerId?: string;
  triggerKey?: string;
  confirmed?: boolean;
  macroId?: string;
  macroLabel?: string;
  sequenceId?: string;
  sequenceLabel?: string;
  printerName?: string;
  silent?: boolean;
  skipHistory?: boolean;
  awaitAck?: boolean;
}

interface PendingDeckConfirmation {
  kind: 'macro' | 'sequence';
  id: string;
  label: string;
  printerId: string;
}

interface CommandResult {
  commandId: string;
  ok: boolean;
  latencyMs?: number;
  processingMs?: number;
  message: string;
  inspection?: unknown;
  timedOut?: boolean;
}

interface E2EDiagnosticReport {
  printerName: string;
  machineName: string;
  appVersion: string;
  ranAt: string;
  pingOk: boolean;
  pingLatencyMs?: number;
  pingProcessingMs?: number;
  pingMessage: string;
  inspectOk: boolean;
  inspectLatencyMs?: number;
  inspectMessage: string;
  appRunning: boolean;
  targetWindowTitle: string | null;
  uipiBlocked: boolean;
  legacyBridge: boolean;
}

interface LatencySnapshot {
  rttMs: number;
  processingMs?: number;
  printerName?: string;
  measuredAt: string;
}

interface WorkshopConfigBackup {
  schema: 'visualcorp-printer-remote-config-v1';
  exportedAt: string;
  aliases: Record<string, string>;
  defaultPrinterId: string | null;
  operatorName: string;
  rollPrices: RollPricesConfig;
  webcamOverrides: Record<string, string>;
  soundEnabled: boolean;
  voiceTtsEnabled: boolean;
  history: OperatorLogEntry[];
  rollLog: RollConsumptionEntry[];
}

const SOUND_STORAGE_KEY = 'vc_letop_sound_enabled';
const OPERATOR_LOG_STORAGE_KEY = 'vc_printers_operator_log_v1';
const ROLL_LOG_STORAGE_KEY = 'vc_printers_roll_log_v1';
const WEBCAM_URLS_STORAGE_KEY = 'vc_printers_webcam_urls_v1';
const MAX_HISTORY_ITEMS = 50;
const MAX_ROLL_LOG_ITEMS = 40;
const CANCEL_ARM_SECONDS = 4;
const VISIBILITY_PING_STALE_MS = 25000;
const CONFIG_BACKUP_SCHEMA = 'visualcorp-printer-remote-config-v1';

const DEFAULT_ROLL_PRICES: RollPricesConfig = {
  lona: 2.8,
  vinil: 3.6,
  microperforado: 4.5,
  dtf: 8.5,
  inkPerM2: 1.2,
};

const MATERIAL_LABELS: Record<MaterialKey, string> = {
  lona: 'Lona',
  vinil: 'Vinil',
  microperforado: 'Microperforado',
  dtf: 'DTF',
};

const ACTION_LABELS: Record<PrinterAction, string> = {
  pause_resume: 'Pausar / Continuar',
  play: 'Iniciar impresión (Play)',
  trigger: 'Botón configurado',
  cancel: 'Cancelar impresión',
  ping: 'Prueba de conexión (Ping)',
  custom_macro: 'Macro personalizada',
  rename_printer: 'Renombrar impresora',
  focus_app: 'Traer ventana al frente',
  inspect_app: 'Diagnóstico REA',
  capture_screenshot: 'Captura de ventana RIP',
  bridge_diagnostics: 'Diagnóstico del puente',
  run_sequence: 'Secuencia multi-paso',
  run_maintenance: 'Limpieza preventiva',
  dismiss_alert: 'Descartar alerta',
  hardware_audit: 'Auditoría de hardware PC',
  pc_cleanup: 'Limpieza segura PC',
  pc_power: 'Energía PC',
  wake_lan: 'Encender PC (WoL)',
  reconnect_cloud_shares: 'Reconectar W: / discos',
  list_w_files: 'Explorar archivos de W:',
};

const FLEET_HEALTH_META: Record<FleetHealthGrade, { label: string; className: string }> = {
  optimo: { label: 'PC Óptimo', className: 'is-optimo' },
  bueno: { label: 'PC Bueno', className: 'is-bueno' },
  requiere_mejora: { label: 'PC Requiere mejora', className: 'is-mejora' },
  obsoleto: { label: 'PC Obsoleto', className: 'is-obsoleto' },
};

const PRODUCTION_ORDER_STATUS_LABELS: Record<string, string> = {
  queued: 'En cola',
  in_progress: 'En proceso',
  blocked: 'Bloqueada',
  quality_review: 'Control calidad',
  ready: 'Lista',
  completed: 'Completada',
};

function isLegacyBridgeVersion(version?: string | null): boolean {
  if (!version) return false;
  const match = version.trim().match(/^v?(\d+)\.(\d+)/i);
  if (!match) return false;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  return major < 2 || (major === 2 && minor < 3);
}

function isLegacyActionError(message?: string | null, version?: string | null): boolean {
  const lower = (message || '').toLowerCase();
  if (
    lower.includes('unsupported') ||
    lower.includes('no soport') ||
    lower.includes('unknown action') ||
    lower.includes('acción desconocida') ||
    lower.includes('hardware_audit')
  ) {
    return true;
  }
  return isLegacyBridgeVersion(version) && (lower.includes('sin respuesta') || lower.includes('error'));
}

const BRIDGE_STATUS_LABELS: Record<BridgePresence['status'], string> = {
  ready: 'Lista',
  busy: 'Ocupada',
  needs_calibration: 'Requiere calibración',
};

function createUniqueId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function readStringMap(key: string): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const safe: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        safe[k] = v.trim();
      }
    }
    return safe;
  } catch {
    return {};
  }
}

function persistJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage failures.
  }
}

function readDefaultPrinterId(): string | null {
  try {
    const raw = window.localStorage.getItem(DEFAULT_PRINTER_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

function persistDefaultPrinterId(printerId: string | null): void {
  try {
    if (printerId) {
      window.localStorage.setItem(DEFAULT_PRINTER_STORAGE_KEY, printerId);
    } else {
      window.localStorage.removeItem(DEFAULT_PRINTER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage failures.
  }
}

function readOperatorName(): string {
  try {
    const raw = window.localStorage.getItem(OPERATOR_NAME_STORAGE_KEY);
    if (raw && raw.trim()) return raw.trim().slice(0, 36);
  } catch {
    // Ignore storage failures.
  }
  return 'Operador';
}

function persistOperatorName(name: string): void {
  try {
    window.localStorage.setItem(OPERATOR_NAME_STORAGE_KEY, name);
  } catch {
    // Ignore storage failures.
  }
}

function readBooleanPref(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    return raw === 'true';
  } catch {
    return fallback;
  }
}

function readRollPrices(): RollPricesConfig {
  try {
    const raw = window.localStorage.getItem(ROLL_PRICES_STORAGE_KEY);
    if (!raw) return DEFAULT_ROLL_PRICES;
    const parsed = JSON.parse(raw) as Partial<RollPricesConfig>;
    const pick = (val: unknown, def: number) =>
      typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : def;
    return {
      lona: pick(parsed.lona, DEFAULT_ROLL_PRICES.lona),
      vinil: pick(parsed.vinil, DEFAULT_ROLL_PRICES.vinil),
      microperforado: pick(parsed.microperforado, DEFAULT_ROLL_PRICES.microperforado),
      dtf: pick(parsed.dtf, DEFAULT_ROLL_PRICES.dtf),
      inkPerM2: pick(parsed.inkPerM2, DEFAULT_ROLL_PRICES.inkPerM2),
    };
  } catch {
    return DEFAULT_ROLL_PRICES;
  }
}

function readOperatorLog(): OperatorLogEntry[] {
  try {
    const raw = window.localStorage.getItem(OPERATOR_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HISTORY_ITEMS) as OperatorLogEntry[];
  } catch {
    return [];
  }
}

function readRollLog(): RollConsumptionEntry[] {
  try {
    const raw = window.localStorage.getItem(ROLL_LOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 40) as RollConsumptionEntry[];
  } catch {
    return [];
  }
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below handles non-HTTPS local previews or restricted permissions.
  }

  try {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.left = '-9999px';
    document.body.append(field);
    field.select();
    const ok = document.execCommand('copy');
    field.remove();
    return ok;
  } catch {
    return false;
  }
}

function speakSpanish(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-EC';
    utterance.rate = 1.05;
    utterance.pitch = 1;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Speech synthesis failures should never interrupt printer control.
  }
}

function playFeedbackTone(kind: ToneKind, ctxRef: MutableRefObject<AudioContext | null>): void {
  if (typeof window === 'undefined') return;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    const ctx = ctxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const playStep = (freq: number, start: number, duration: number, type: OscillatorType, gainPeak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.01);
    };

    if (kind === 'tap') {
      playStep(660, now, 0.075, 'triangle', 0.09);
    } else if (kind === 'arm') {
      playStep(440, now, 0.09, 'sine', 0.09);
      playStep(540, now + 0.07, 0.09, 'sine', 0.08);
    } else if (kind === 'cancel') {
      playStep(340, now, 0.11, 'triangle', 0.11);
      playStep(250, now + 0.09, 0.13, 'triangle', 0.1);
    } else if (kind === 'ack-ok') {
      playStep(784, now, 0.08, 'sine', 0.08);
      playStep(1046, now + 0.07, 0.12, 'sine', 0.08);
    } else if (kind === 'alert') {
      playStep(880, now, 0.12, 'sawtooth', 0.08);
      playStep(660, now + 0.14, 0.14, 'sawtooth', 0.08);
      playStep(880, now + 0.3, 0.16, 'sawtooth', 0.09);
    } else {
      playStep(240, now, 0.16, 'sawtooth', 0.06);
    }
  } catch {
    // Web Audio errors must never interrupt printer commands.
  }
}

function createSilentWavDataUrl(): string {
  const sampleRate = 8000;
  const numSamples = sampleRate;
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  writeAscii(36, 'data');
  view.setUint32(40, numSamples, true);

  for (let i = 0; i < numSamples; i += 1) {
    view.setUint8(44 + i, 128);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function extractBridgePresences(state: Record<string, unknown[]>): {
  bridges: BridgePresence[];
  remoteCount: number;
} {
  const byId = new Map<string, BridgePresence>();
  let remoteCount = 0;

  for (const [presenceKey, entries] of Object.entries(state)) {
    if (!Array.isArray(entries)) continue;
    if (presenceKey.startsWith('remote-')) {
      remoteCount += entries.length;
    }

    for (const rawEntry of entries) {
      const record = rawEntry && typeof rawEntry === 'object'
        ? rawEntry as Record<string, unknown>
        : null;
      const hasTargetList = Array.isArray(record?.targets);
      const targetEntries = hasTargetList
        ? (record?.targets as unknown[]).filter((target) => target && typeof target === 'object' && !Array.isArray(target))
        : [];
      const candidates = hasTargetList
        ? targetEntries.map((target) => {
            const targetRecord = target as Record<string, unknown>;
            const appStatus = targetRecord.appStatus && typeof targetRecord.appStatus === 'object'
              ? targetRecord.appStatus as Record<string, unknown>
              : {};
            return { ...record, ...appStatus, ...targetRecord, role: 'bridge' };
          })
        : [rawEntry];

      for (const candidate of candidates) {
        const normalized = normalizeBridgePresence(candidate, presenceKey);
        if (!normalized) continue;

        const existing = byId.get(normalized.printerId);
        if (!existing) {
          byId.set(normalized.printerId, normalized);
        } else {
          const existingTime = existing.updatedAt ? Date.parse(existing.updatedAt) : 0;
          const candidateTime = normalized.updatedAt ? Date.parse(normalized.updatedAt) : 0;
          if (candidateTime >= existingTime) {
            byId.set(normalized.printerId, normalized);
          }
        }
      }
    }
  }

  const bridges = Array.from(byId.values()).sort((a, b) => a.printerId.localeCompare(b.printerId));
  return { bridges, remoteCount };
}

function formatClock(iso?: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString('es-EC', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return 'Sin registro';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Sin registro';
  return date.toLocaleString('es-EC', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatMoney(value: number): string {
  return `$${value.toFixed(2)}`;
}

function parseInkPercent(raw: string): number | null {
  const match = raw.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (!match) return null;
  const num = Number(match[1].replace(',', '.'));
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, num));
}

function getInkAccentClass(channel: string): string {
  const key = channel.trim().toLowerCase();
  if (key === 'c' || key.includes('cyan') || key.includes('cian') || key === 'lc') return 'is-cyan';
  if (key === 'm' || key.includes('mag') || key === 'lm') return 'is-magenta';
  if (key === 'y' || key.includes('yel') || key.includes('amar')) return 'is-yellow';
  if (key === 'k' || key.includes('black') || key.includes('neg')) return 'is-black';
  if (key === 'w' || key.includes('white') || key.includes('blan')) return 'is-white';
  return 'is-neutral';
}

function getTrafficLight(bridge: BridgePresence, alert: WatchdogAlert | null): {
  tone: 'green' | 'yellow' | 'red';
  label: string;
} {
  if (bridge.uipiBlocked || alert) {
    return {
      tone: 'red',
      label: alert ? alert.title : 'Bloqueo UIPI Admin',
    };
  }
  const statusText = (bridge.telemetry?.detectedStatusText || '').toLowerCase();
  const isPaused = statusText.includes('paus') || statusText.includes('deten') || statusText.includes('espera');
  if (!bridge.appRunning || bridge.status === 'needs_calibration' || isPaused) {
    return {
      tone: 'yellow',
      label: !bridge.appRunning
        ? 'App cerrada'
        : bridge.status === 'needs_calibration'
          ? 'Requiere calibración'
          : bridge.telemetry?.detectedStatusText || 'Pausada',
    };
  }
  return {
    tone: 'green',
    label: bridge.telemetry?.detectedStatusText || (bridge.status === 'busy' ? 'Imprimiendo' : 'Lista'),
  };
}

function summarizeInspection(data: unknown): { highlights: Array<{ label: string; value: string }>; rawText: string } {
  const highlights: Array<{ label: string; value: string }> = [];

  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    const pick = (key: string, label: string) => {
      const v = obj[key];
      if (typeof v === 'string' && v.trim()) {
        highlights.push({ label, value: v.trim() });
      } else if (typeof v === 'number' || typeof v === 'boolean') {
        highlights.push({ label, value: String(v) });
      }
    };

    pick('width', 'Ancho (px)');
    pick('height', 'Alto (px)');
    if (Array.isArray(obj.controls)) {
      highlights.push({ label: 'Controles detectados', value: String(obj.controls.length) });
      const visible = obj.controls.filter((control) => control?.visible === true).length;
      highlights.push({ label: 'Controles visibles', value: String(visible) });
    }
  }

  let rawText = '';
  try {
    rawText = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
  } catch {
    rawText = String(data);
  }

  return { highlights, rawText };
}

function buildVoiceAckSummary(ack: PrinterAck): string {
  const name = ack.printerName || 'Impresora';
  if (!ack.ok) {
    return `Error en ${name}: ${ack.message}`;
  }
  if (ack.action === 'pause_resume') return `${name} pausada o reanudada`;
  if (ack.action === 'play') return `${name} iniciando impresión`;
  if (ack.action === 'cancel') return `Impresión cancelada en ${name}`;
  if (ack.action === 'run_maintenance') return `Limpieza preventiva iniciada en ${name}`;
  if (ack.action === 'run_sequence') return `Secuencia ejecutada en ${name}`;
  if (ack.action === 'capture_screenshot') return `Pantalla capturada de ${name}`;
  if (ack.action === 'hardware_audit') return `Auditoría de hardware completada en ${name}`;
  return `${name}: ${ACTION_LABELS[ack.action]} confirmado`;
}

function renderDeckIcon(icon?: string, size = 18, fallback: 'macro' | 'sequence' = 'macro') {
  const normalized = typeof icon === 'string' ? icon.trim().toLowerCase() : '';
  switch (normalized) {
    case 'sparkles':
      return <Sparkles size={size} aria-hidden="true" />;
    case 'droplets':
      return <Droplets size={size} aria-hidden="true" />;
    case 'play':
      return <Play size={size} aria-hidden="true" />;
    case 'pause':
      return <Pause size={size} aria-hidden="true" />;
    case 'folder':
    case 'folderopen':
      return <FolderOpen size={size} aria-hidden="true" />;
    case 'wrench':
      return <Wrench size={size} aria-hidden="true" />;
    case 'zap':
      return <Zap size={size} aria-hidden="true" />;
    case 'camera':
      return <Camera size={size} aria-hidden="true" />;
    case 'sun':
      return <Sun size={size} aria-hidden="true" />;
    case 'moon':
      return <Moon size={size} aria-hidden="true" />;
    case 'printer':
      return <Printer size={size} aria-hidden="true" />;
    case 'scissors':
      return <Scissors size={size} aria-hidden="true" />;
    case 'check':
    case 'checkcircle2':
      return <CheckCircle2 size={size} aria-hidden="true" />;
    case 'shield':
    case 'shieldcheck':
      return <ShieldCheck size={size} aria-hidden="true" />;
    default:
      return fallback === 'sequence'
        ? <Sparkles size={size} aria-hidden="true" />
        : <Zap size={size} aria-hidden="true" />;
  }
}

function getMacroSubtitle(macro: RemoteMacro): string {
  const kind = macro.kind?.trim().toLowerCase();
  const sys = macro.systemAction?.trim().toLowerCase();
  if (
    kind === 'folder' ||
    Boolean(macro.folderPath) ||
    (sys && /folder|dir|carpeta|open_folder/.test(sys)) ||
    (!sys && macro.icon?.trim().toLowerCase() === 'folder')
  ) {
    return 'Carpeta';
  }
  if (kind === 'shortcut' || kind === 'hotkey' || Boolean(macro.shortcut)) {
    return 'Atajo';
  }
  if (sys || kind === 'action' || kind === 'system') {
    return 'Acción';
  }
  return 'Clic';
}

function getSequenceSubtitle(seq: RemoteSequence): string {
  if (typeof seq.stepsCount === 'number' && Number.isFinite(seq.stepsCount)) {
    return `Rutina · ${seq.stepsCount} ${seq.stepsCount === 1 ? 'paso' : 'pasos'}`;
  }
  return 'Rutina';
}

function getDeckTileColorClass(color?: DeckColor): string {
  return color ? `is-color-${color}` : '';
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

function formatLatencyLabel(rttMs: number, processingMs?: number): string {
  if (typeof processingMs === 'number' && Number.isFinite(processingMs)) {
    return `${rttMs} ms · PC ${processingMs} ms`;
  }
  return `${rttMs} ms`;
}

function getLatencyTone(rttMs: number): 'is-fast' | 'is-medium' | 'is-slow' {
  if (rttMs < 250) return 'is-fast';
  if (rttMs < 700) return 'is-medium';
  return 'is-slow';
}

function sanitizeStringMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const safe: Record<string, string> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (typeof k === 'string' && k.trim() && typeof v === 'string' && v.trim()) {
      safe[k.trim()] = v.trim();
    }
  }
  return safe;
}

function sanitizeRollPrices(value: unknown): RollPricesConfig {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return DEFAULT_ROLL_PRICES;
  const parsed = value as Partial<RollPricesConfig>;
  const pick = (val: unknown, def: number) =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : def;
  return {
    lona: pick(parsed.lona, DEFAULT_ROLL_PRICES.lona),
    vinil: pick(parsed.vinil, DEFAULT_ROLL_PRICES.vinil),
    microperforado: pick(parsed.microperforado, DEFAULT_ROLL_PRICES.microperforado),
    dtf: pick(parsed.dtf, DEFAULT_ROLL_PRICES.dtf),
    inkPerM2: pick(parsed.inkPerM2, DEFAULT_ROLL_PRICES.inkPerM2),
  };
}

function sanitizeOperatorLog(value: unknown): OperatorLogEntry[] {
  if (!Array.isArray(value)) return [];
  const valid: OperatorLogEntry[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<OperatorLogEntry>;
    if (typeof item.id !== 'string' || typeof item.action !== 'string' || !(item.action in ACTION_LABELS)) {
      continue;
    }
    valid.push({
      id: item.id,
      operatorName: typeof item.operatorName === 'string' && item.operatorName.trim() ? item.operatorName.trim().slice(0, 36) : 'Operador',
      printerId: typeof item.printerId === 'string' ? item.printerId : undefined,
      printerLabel: typeof item.printerLabel === 'string' ? item.printerLabel : undefined,
      action: item.action as PrinterAction,
      actionLabel: typeof item.actionLabel === 'string' ? item.actionLabel : undefined,
      source: typeof item.source === 'string' && isAndroidCommandSource(item.source)
        ? (item.source as CommandSource)
        : 'web',
      sentAt: typeof item.sentAt === 'string' ? item.sentAt : new Date().toISOString(),
      executedAt: typeof item.executedAt === 'string' ? item.executedAt : undefined,
      status:
        item.status === 'ok' || item.status === 'error' || item.status === 'timeout' || item.status === 'pending'
          ? item.status
          : 'ok',
      message: typeof item.message === 'string' ? item.message : '',
      macroLabel: typeof item.macroLabel === 'string' ? item.macroLabel : undefined,
      latencyMs: typeof item.latencyMs === 'number' && Number.isFinite(item.latencyMs) ? item.latencyMs : undefined,
      processingMs: typeof item.processingMs === 'number' && Number.isFinite(item.processingMs) ? item.processingMs : undefined,
    });
    if (valid.length >= MAX_HISTORY_ITEMS) break;
  }
  return valid;
}

function sanitizeRollLog(value: unknown): RollConsumptionEntry[] {
  if (!Array.isArray(value)) return [];
  const valid: RollConsumptionEntry[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<RollConsumptionEntry>;
    const material =
      item.material === 'lona' || item.material === 'vinil' || item.material === 'microperforado' || item.material === 'dtf'
        ? item.material
        : null;
    if (!material || typeof item.id !== 'string' || typeof item.areaM2 !== 'number' || !Number.isFinite(item.areaM2)) {
      continue;
    }
    valid.push({
      id: item.id,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : new Date().toISOString(),
      operatorName: typeof item.operatorName === 'string' ? item.operatorName : 'Operador',
      printerName: typeof item.printerName === 'string' ? item.printerName : 'Taller',
      orderRef: typeof item.orderRef === 'string' ? item.orderRef : 'OP',
      material,
      areaM2: Math.max(0, item.areaM2),
      materialCost: typeof item.materialCost === 'number' && Number.isFinite(item.materialCost) ? item.materialCost : 0,
      inkCost: typeof item.inkCost === 'number' && Number.isFinite(item.inkCost) ? item.inkCost : 0,
      totalCost: typeof item.totalCost === 'number' && Number.isFinite(item.totalCost) ? item.totalCost : 0,
      quotedPrice: typeof item.quotedPrice === 'number' && Number.isFinite(item.quotedPrice) ? item.quotedPrice : 0,
      profit: typeof item.profit === 'number' && Number.isFinite(item.profit) ? item.profit : 0,
    });
    if (valid.length >= MAX_ROLL_LOG_ITEMS) break;
  }
  return valid;
}

/**
 * Isolated TV-mode live clock so the 1-second tick never re-renders PrinterRemoteControl.
 */
const LiveClock = memo(function LiveClock({ className }: { className?: string }) {
  const [clock, setClock] = useState<string>(() => formatClock(new Date().toISOString()));

  useEffect(() => {
    setClock(formatClock(new Date().toISOString()));
    const interval = window.setInterval(() => {
      setClock(formatClock(new Date().toISOString()));
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <span className={className} aria-live="off">
      {clock}
    </span>
  );
});

function formatReadingFreshness(isoTimestamp: string | null | undefined, nowMs: number): {
  label: string;
  stale: boolean;
} {
  if (!isoTimestamp) {
    return { label: 'Sin lectura reciente', stale: true };
  }
  const ts = Date.parse(isoTimestamp);
  if (Number.isNaN(ts)) {
    return { label: 'Sin lectura reciente', stale: true };
  }
  const diffMin = Math.max(0, Math.floor((nowMs - ts) / 60_000));
  if (diffMin < 1) {
    return { label: 'Última lectura: hace < 1 min', stale: false };
  }
  if (diffMin === 1) {
    return { label: 'Última lectura: hace 1 min', stale: false };
  }
  return {
    label: `Última lectura: hace ${diffMin} min`,
    stale: diffMin >= 3,
  };
}

export function PrinterRemoteControl({
  organizationId,
  branchId,
  branchName,
  printerAssetId,
  targetId,
  targetIdByPrinterAssetId,
  onSelectPrinterAsset,
  programProfileId,
  onHardwareAuditComplete,
  fleetHealthByDeviceId,
  fleetTelemetryByDeviceId,
  onOpenNetworkTab,
  openSupportTicketsCount = 0,
  workshopQueueSummary,
}: PrinterRemoteControlProps) {
  const { user, hasPermission } = useAuth();
  const canManageEvidence = Boolean(branchId && hasPermission('printer_remote', 'manage', branchId));
  const [clientId] = useState<string>(() => createUniqueId().slice(0, 12));

  const [activeTab, setActiveTab] = useState<ActiveTab>(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'art-queue' || tabParam === 'vista' || tabParam === 'telemetria' || tabParam === 'mantenimiento') {
        return tabParam;
      }
    }
    return 'mando';
  });
  const [tvModeOpen, setTvModeOpen] = useState<boolean>(false);
  const [isTvFullscreen, setIsTvFullscreen] = useState<boolean>(false);
  const [loadedQueueItems, setLoadedQueueItems] = useState<WorkshopQueueItem[]>([]);
  const [printerSearchQuery, setPrinterSearchQuery] = useState<string>('');
  const [nowTickMs, setNowTickMs] = useState<number>(() => Date.now());
  const [lastLatency, setLastLatency] = useState<LatencySnapshot | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState<number>(0);

  const [operatorName, setOperatorName] = useState<string>(readOperatorName);
  const [editingOperator, setEditingOperator] = useState<boolean>(false);
  const [operatorDraft, setOperatorDraft] = useState<string>(operatorName);

  const [connectionState, setConnectionState] = useState<ConnectionState>(
    supabaseConfigured && supabase ? 'connecting' : 'unconfigured',
  );
  const [bridges, setBridges] = useState<BridgePresence[]>([]);
  const [remoteCount, setRemoteCount] = useState<number>(0);

  const [aliases, setAliases] = useState<Record<string, string>>(() => readStringMap(PRINTER_ALIASES_STORAGE_KEY));
  const [defaultPrinterId, setDefaultPrinterId] = useState<string | null>(readDefaultPrinterId);
  const [selectedPrinterId, setSelectedPrinterId] = useState<string | null>(null);
  const [configuredTriggers, setConfiguredTriggers] = useState<ConfiguredTrigger[]>([]);
  const [triggerConfirmation, setTriggerConfirmation] = useState<ConfiguredTrigger | null>(null);
  const [pendingDeckConfirmation, setPendingDeckConfirmation] = useState<PendingDeckConfirmation | null>(null);
  const [autoCaptureLive, setAutoCaptureLive] = useState<boolean>(false);
  const [deckScreenshotPreviewOpen, setDeckScreenshotPreviewOpen] = useState<boolean>(false);

  const [editingPrinterId, setEditingPrinterId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');

  const [history, setHistory] = useState<OperatorLogEntry[]>(readOperatorLog);
  const [logPrinterFilter, setLogPrinterFilter] = useState<string>('ALL');
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [cancelCountdown, setCancelCountdown] = useState<number | null>(null);
  const [sendingKey, setSendingKey] = useState<string | null>(null);
  const [lowStockAlerts, setLowStockAlerts] = useState<ConsumableCatalogItem[]>([]);
  const [latestBridgeTag, setLatestBridgeTag] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem('vc_latest_bridge_tag') || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    let active = true;
    if (latestBridgeTag) return undefined;
    void fetch('https://api.github.com/repos/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { tag_name?: string } | null) => {
        if (!active || !json?.tag_name) return;
        const clean = String(json.tag_name).replace(/^v/i, '').trim();
        if (!clean) return;
        setLatestBridgeTag(clean);
        try {
          window.sessionStorage.setItem('vc_latest_bridge_tag', clean);
        } catch {
          // Ignore storage errors
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [latestBridgeTag]);

  useEffect(() => {
    let active = true;
    if (activeTab !== 'telemetria' || !supabase || !organizationId) return undefined;
    let q = supabase
      .from('fleet_consumables_stock')
      .select('kind,item_key,label,unit,current_qty,min_threshold,roll_width_cm,unit_cost')
      .eq('organization_id', organizationId);
    if (branchId) q = q.eq('branch_id', branchId);
    void q.then(({ data, error }) => {
      if (!active || error || !Array.isArray(data)) return;
      const lows: ConsumableCatalogItem[] = [];
      for (const r of data as Array<Record<string, unknown>>) {
        const cur = Number(r.current_qty ?? 0);
        const min = Number(r.min_threshold ?? 0);
        if (min > 0 && cur <= min) {
          const def = DEFAULT_CONSUMABLES_CATALOG.find((c) => c.itemKey === r.item_key);
          lows.push({
            kind: r.kind === 'ink' ? 'ink' : 'roll',
            itemKey: String(r.item_key || ''),
            label: String(r.label || def?.label || r.item_key || ''),
            unit: String(r.unit || def?.unit || ''),
            currentQty: cur,
            minThreshold: min,
            rollWidthCm: r.roll_width_cm !== null ? Number(r.roll_width_cm) : null,
            unitCost: Number(r.unit_cost ?? 0),
            isPersisted: true,
          });
        }
      }
      setLowStockAlerts(lows);
    });
    return () => {
      active = false;
    };
  }, [activeTab, organizationId, branchId]);

  const [liveAlertsByPrinter, setLiveAlertsByPrinter] = useState<Record<string, WatchdogAlert>>({});
  const [dismissedAlertIds, setDismissedAlertIds] = useState<Record<string, boolean>>({});
  const [screenshotsByPrinter, setScreenshotsByPrinter] = useState<Record<string, ScreenshotSnapshot>>({});
  const [diagnosticsByPrinter, setDiagnosticsByPrinter] = useState<Record<string, BridgeDiagnostics>>({});
  const [webcamOverrides, setWebcamOverrides] = useState<Record<string, string>>(() =>
    readStringMap(WEBCAM_URLS_STORAGE_KEY),
  );
  const [webcamDraft, setWebcamDraft] = useState<string>('');
  const [webcamErrorByPrinter, setWebcamErrorByPrinter] = useState<Record<string, boolean>>({});

  const [inspectionsByPrinter, setInspectionsByPrinter] = useState<Record<string, InspectionReport>>({});
  const [reaExpanded, setReaExpanded] = useState<boolean>(false);

  // Cost calculator & roll log state
  const [rollPrices, setRollPrices] = useState<RollPricesConfig>(readRollPrices);
  const [editingPrices, setEditingPrices] = useState<boolean>(false);
  const [calcMaterial, setCalcMaterial] = useState<MaterialKey>('lona');
  const [calcAreaM2, setCalcAreaM2] = useState<string>('1.00');
  const [calcQuotedPrice, setCalcQuotedPrice] = useState<string>('12.00');
  const [calcOrderRef, setCalcOrderRef] = useState<string>('');
  const [rollLog, setRollLog] = useState<RollConsumptionEntry[]>(readRollLog);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readBooleanPref(SOUND_STORAGE_KEY, true));
  const [voiceTtsEnabled, setVoiceTtsEnabled] = useState<boolean>(() => readBooleanPref(VOICE_TTS_STORAGE_KEY, false));
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [wakeLockDesired, setWakeLockDesired] = useState<boolean>(false);
  const [mediaSessionEnabled, setMediaSessionEnabled] = useState<boolean>(false);

  const [connectModalOpen, setConnectModalOpen] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<'log' | 'roll' | null>(null);
  const [e2eRunning, setE2eRunning] = useState<boolean>(false);
  const [e2eReport, setE2eReport] = useState<E2EDiagnosticReport | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const silentAudioRef = useRef<HTMLAudioElement | null>(null);
  const silentAudioUrlRef = useRef<string | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const pendingTimeoutsRef = useRef<Map<string, number>>(new Map());
  const sentAtMsRef = useRef<Map<string, { sentAtMs: number; isBroadcastAll: boolean }>>(new Map());
  const expectedCommandsRef = useRef<
    Map<string, { deviceId: string; printerId: string; action: PrinterAction; silent?: boolean; skipHistory?: boolean }>
  >(new Map());
  const autoCaptureInFlightRef = useRef<boolean>(false);
  const activeTabRef = useRef<ActiveTab>(activeTab);
  activeTabRef.current = activeTab;
  const ackWaitersRef = useRef<Map<string, (result: CommandResult) => void>>(new Map());
  const onHardwareAuditCompleteRef = useRef<(() => void) | undefined>(onHardwareAuditComplete);
  onHardwareAuditCompleteRef.current = onHardwareAuditComplete;
  const copiedTimerRef = useRef<number | null>(null);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const lastRealtimeActivityRef = useRef<number>(Date.now());
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const voiceTtsEnabledRef = useRef<boolean>(voiceTtsEnabled);
  voiceTtsEnabledRef.current = voiceTtsEnabled;
  const operatorNameRef = useRef<string>(operatorName);
  operatorNameRef.current = operatorName;
  const connectionStateRef = useRef<ConnectionState>(connectionState);
  connectionStateRef.current = connectionState;
  const wakeLockDesiredRef = useRef<boolean>(wakeLockDesired);
  wakeLockDesiredRef.current = wakeLockDesired;
  const bridgesLengthRef = useRef<number>(bridges.length);
  bridgesLengthRef.current = bridges.length;

  const lastSavedHistoryJsonRef = useRef<string>(JSON.stringify(history.slice(0, MAX_HISTORY_ITEMS)));
  const lastSavedRollLogJsonRef = useRef<string>(JSON.stringify(rollLog.slice(0, MAX_ROLL_LOG_ITEMS)));

  const flashCopied = useCallback((key: 'log' | 'roll', ms = 2400) => {
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    setCopiedKey(key);
    copiedTimerRef.current = window.setTimeout(() => {
      copiedTimerRef.current = null;
      if (isMountedRef.current) {
        setCopiedKey((current) => (current === key ? null : current));
      }
    }, ms);
  }, []);

  // Persist operator log & roll log only when serialized data actually changes
  useEffect(() => {
    const serialized = JSON.stringify(history.slice(0, MAX_HISTORY_ITEMS));
    if (serialized === lastSavedHistoryJsonRef.current) return;
    lastSavedHistoryJsonRef.current = serialized;
    try {
      window.localStorage.setItem(OPERATOR_LOG_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota or privacy-mode failures.
    }
  }, [history]);

  useEffect(() => {
    const serialized = JSON.stringify(rollLog.slice(0, MAX_ROLL_LOG_ITEMS));
    if (serialized === lastSavedRollLogJsonRef.current) return;
    lastSavedRollLogJsonRef.current = serialized;
    try {
      window.localStorage.setItem(ROLL_LOG_STORAGE_KEY, serialized);
    } catch {
      // Ignore storage quota or privacy-mode failures.
    }
  }, [rollLog]);

  // Clear pending commands and latency when switching branch.
  useEffect(() => {
    pendingTimeoutsRef.current.forEach((timerId) => window.clearTimeout(timerId));
    pendingTimeoutsRef.current.clear();
    sentAtMsRef.current.clear();
    expectedCommandsRef.current.clear();
    ackWaitersRef.current.forEach((resolve) =>
      resolve({ commandId: '', ok: false, message: 'Cambio de sucursal.' }),
    );
    ackWaitersRef.current.clear();
    setLastLatency(null);
    setE2eReport(null);
    setPrinterSearchQuery('');
    setAutoCaptureLive(false);
    setDeckScreenshotPreviewOpen(false);
    setScreenshotsByPrinter({});
    setDiagnosticsByPrinter({});
    setInspectionsByPrinter({});
  }, [organizationId, branchId, user?.id, canManageEvidence]);

  // Absolute unmount cleanup (timers, AudioContext, speechSynthesis, WakeLock, silent audio)
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      pendingTimeoutsRef.current.forEach((timerId) => window.clearTimeout(timerId));
      pendingTimeoutsRef.current.clear();
      sentAtMsRef.current.clear();
      expectedCommandsRef.current.clear();
      ackWaitersRef.current.clear();
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = null;
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore synthesis cancel errors.
        }
      }
      if (wakeLockRef.current) {
        try {
          void wakeLockRef.current.release();
        } catch {
          // Ignore cleanup release error.
        }
        wakeLockRef.current = null;
      }
      if (silentAudioRef.current) {
        silentAudioRef.current.pause();
        silentAudioRef.current.src = '';
        silentAudioRef.current = null;
      }
    };
  }, []);

  // Keep selected printer synced with available bridges and defaultPrinterId
  useEffect(() => {
    if (printerAssetId) {
      setSelectedPrinterId(printerAssetId);
      return;
    }
    if (bridges.length === 0) {
      setSelectedPrinterId(null);
      return;
    }

    setSelectedPrinterId((current) => {
      if (current && bridges.some((b) => b.printerId === current)) {
        return current;
      }
      if (defaultPrinterId && bridges.some((b) => b.printerId === defaultPrinterId)) {
        return defaultPrinterId;
      }
      return bridges[0].printerId;
    });
  }, [bridges, defaultPrinterId, printerAssetId]);

  const activeBridge = useMemo<BridgePresence | null>(() => {
    if (bridges.length === 0) return null;
    if (selectedPrinterId) {
      const found = bridges.find((b) => b.printerId === selectedPrinterId);
      if (found) return found;
    }
    return bridges[0];
  }, [bridges, selectedPrinterId]);

  // Sync webcam draft when switching active printer
  useEffect(() => {
    if (!activeBridge) {
      setWebcamDraft('');
      return;
    }
    setWebcamDraft(webcamOverrides[activeBridge.printerId] ?? activeBridge.webcamUrl ?? '');
  }, [activeBridge, webcamOverrides]);

  const getPrinterDisplayName = useCallback(
    (bridge: BridgePresence | null): string => {
      if (!bridge) return 'Impresora';
      const custom = aliases[bridge.printerId]?.trim();
      if (custom) return custom;
      return bridge.printerName || bridge.machineName || 'PC de taller';
    },
    [aliases],
  );

  const sortedBridges = useMemo<BridgePresence[]>(() => {
    if (bridges.length <= 1) return bridges;
    return [...bridges].sort((a, b) => {
      if (defaultPrinterId) {
        if (a.printerId === defaultPrinterId) return -1;
        if (b.printerId === defaultPrinterId) return 1;
      }
      return getPrinterDisplayName(a).localeCompare(getPrinterDisplayName(b), 'es');
    });
  }, [bridges, defaultPrinterId, getPrinterDisplayName]);

  const filteredBridges = useMemo<BridgePresence[]>(() => {
    if (sortedBridges.length < 4) return sortedBridges;
    const q = printerSearchQuery.trim().toLowerCase();
    if (!q) return sortedBridges;
    return sortedBridges.filter((bridge) => {
      const display = getPrinterDisplayName(bridge).toLowerCase();
      const machine = bridge.machineName.toLowerCase();
      const proc = (bridge.targetProcessName || '').toLowerCase();
      return display.includes(q) || machine.includes(q) || proc.includes(q);
    });
  }, [sortedBridges, printerSearchQuery, getPrinterDisplayName]);

  const activePrinterName = useMemo(
    () => (activeBridge ? getPrinterDisplayName(activeBridge) : ''),
    [activeBridge, getPrinterDisplayName],
  );

  const getEffectiveAlert = useCallback(
    (bridge: BridgePresence | null): WatchdogAlert | null => {
      if (!bridge) return null;
      const candidate = liveAlertsByPrinter[bridge.printerId] ?? bridge.activeAlert ?? null;
      if (!candidate) return null;
      if (dismissedAlertIds[candidate.id]) return null;
      return candidate;
    },
    [dismissedAlertIds, liveAlertsByPrinter],
  );

  const tvStats = useMemo(() => {
    let green = 0;
    let yellow = 0;
    let red = 0;
    let totalMetersToday = 0;
    let alertsCount = 0;
    for (const bridge of sortedBridges) {
      const alert = getEffectiveAlert(bridge);
      if (alert) alertsCount += 1;
      const light = getTrafficLight(bridge, alert);
      if (light.tone === 'green') green += 1;
      else if (light.tone === 'yellow') yellow += 1;
      else red += 1;
      if (typeof bridge.telemetry?.metersToday === 'number') {
        totalMetersToday += bridge.telemetry.metersToday;
      }
    }
    return {
      total: sortedBridges.length,
      green,
      yellow,
      red,
      totalMetersToday,
      alertsCount,
    };
  }, [sortedBridges, getEffectiveAlert]);

  const activeAlert = useMemo(
    () => getEffectiveAlert(activeBridge),
    [activeBridge, getEffectiveAlert],
  );

  const effectiveWorkshopQueue = useMemo<WorkshopQueueItem[]>(() => {
    const source = workshopQueueSummary ?? loadedQueueItems;
    if (source.length > 0) return source;
    return history.slice(0, 5).map((entry) => ({
      id: entry.id,
      code: entry.printerLabel || 'TALLER',
      title: entry.actionLabel || ACTION_LABELS[entry.action],
      status: entry.status === 'ok' ? 'completed' : entry.status === 'error' ? 'blocked' : 'in_progress',
      updatedAt: entry.executedAt || entry.sentAt,
    }));
  }, [history, loadedQueueItems, workshopQueueSummary]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsTvFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  useEffect(() => {
    if (!tvModeOpen || workshopQueueSummary || !supabase || !organizationId || !branchId) return;
    let alive = true;
    void supabase
      .from('production_orders')
      .select('id,order_code,title,status,priority,updated_at')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId)
      .in('status', ['queued', 'in_progress', 'blocked', 'quality_review', 'ready'])
      .order('updated_at', { ascending: false })
      .limit(6)
      .then(({ data, error }) => {
        if (!alive || error || !Array.isArray(data)) return;
        setLoadedQueueItems(
          data.map((row) => ({
            id: String(row.id),
            code: typeof row.order_code === 'string' ? row.order_code : 'OP',
            title: typeof row.title === 'string' ? row.title : 'Orden de producción',
            status: typeof row.status === 'string' ? row.status : 'queued',
            priority: typeof row.priority === 'string' ? row.priority : undefined,
            updatedAt: typeof row.updated_at === 'string' ? row.updated_at : undefined,
          })),
        );
      });
    return () => {
      alive = false;
    };
  }, [branchId, organizationId, tvModeOpen, workshopQueueSummary]);

  const toggleTvFullscreen = useCallback(async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on unsupported browsers
    }
  }, []);

  const anyMaintenanceNeeded = useMemo(
    () => bridges.some((b) => Boolean(b.telemetry?.needsMaintenance)),
    [bridges],
  );

  const anyActiveAlert = useMemo(
    () => bridges.some((b) => Boolean(b.uipiBlocked || getEffectiveAlert(b))),
    [bridges, getEffectiveAlert],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTickMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const workshopAlerts = useMemo(() => {
    const items: Array<{
      id: string;
      severity: 'warn' | 'danger';
      printerName: string;
      whatHappened: string;
      whatToDo: string;
      actionType?: 'network' | 'focus' | 'diagnose';
      printerId?: string;
    }> = [];

    for (const bridge of bridges) {
      const name = getPrinterDisplayName(bridge);
      const tel = bridge.deviceId ? fleetTelemetryByDeviceId?.[bridge.deviceId] : undefined;
      const freshness = formatReadingFreshness(bridge.telemetry?.updatedAt || bridge.updatedAt, nowTickMs);
      const hasW = Boolean(
        tel?.mountedDrives?.some((d) => String(d.letter || '').trim().toUpperCase().startsWith('W')),
      );

      if (!bridge.appRunning) {
        items.push({
          id: `${bridge.printerId}-app-closed`,
          severity: 'warn',
          printerName: name,
          whatHappened: `${bridge.targetProcessName || 'PrintExp / RIP'} está cerrado en ${bridge.machineName}.`,
          whatToDo: 'Abre el programa RIP en esa PC o pulsa «Enfocar app» cuando vuelva a abrir.',
          actionType: 'focus',
          printerId: bridge.printerId,
        });
      }
      if (freshness.stale) {
        items.push({
          id: `${bridge.printerId}-stale`,
          severity: 'warn',
          printerName: name,
          whatHappened: `${freshness.label} en ${bridge.machineName}.`,
          whatToDo: 'Verifica que la PC siga encendida con Internet/Tailscale y ejecuta «Diagnosticar».',
          actionType: 'diagnose',
          printerId: bridge.printerId,
        });
      }
      if (tel && !hasW) {
        items.push({
          id: `${bridge.printerId}-w-down`,
          severity: 'warn',
          printerName: name,
          whatHappened: `La carpeta compartida W: (NEW ARTES FINALES) no aparece conectada en ${bridge.machineName}.`,
          whatToDo: 'Abre Red y Paquetes o pulsa «Montar todos (Inteligente)» en Bridge v2.13.0.',
          actionType: 'network',
          printerId: bridge.printerId,
        });
      }
      if (typeof tel?.diskFreePercent === 'number' && tel.diskFreePercent < 15) {
        items.push({
          id: `${bridge.printerId}-low-disk`,
          severity: 'danger',
          printerName: name,
          whatHappened: `Disco C: de ${bridge.machineName} tiene solo ${tel.diskFreePercent}% libre.`,
          whatToDo: 'Usa «Limpieza RIP (.prt/.tif > N días)» en Bridge para liberar espacio sin riesgo.',
        });
      }
      if (bridge.uipiBlocked) {
        items.push({
          id: `${bridge.printerId}-uipi`,
          severity: 'danger',
          printerName: name,
          whatHappened: `El RIP corre como Administrador en ${bridge.machineName} y bloquea el control.`,
          whatToDo: 'Reinicia Visual Corp Control como Administrador en esa PC.',
        });
      }
    }
    return items;
  }, [bridges, fleetTelemetryByDeviceId, getPrinterDisplayName, nowTickMs]);

  const activeInspection = useMemo<InspectionReport | null>(() => {
    if (!canManageEvidence || !activeBridge) return null;
    return inspectionsByPrinter[activeBridge.printerId] ?? null;
  }, [activeBridge, canManageEvidence, inspectionsByPrinter]);

  const activeScreenshot = useMemo<ScreenshotSnapshot | null>(() => {
    if (!canManageEvidence || !activeBridge) return null;
    return screenshotsByPrinter[activeBridge.printerId] ?? null;
  }, [activeBridge, canManageEvidence, screenshotsByPrinter]);

  const activeWebcamUrl = useMemo<string | null>(() => {
    if (!activeBridge) return null;
    const override = webcamOverrides[activeBridge.printerId]?.trim();
    if (override) return override;
    return activeBridge.webcamUrl?.trim() || null;
  }, [activeBridge, webcamOverrides]);

  // Subscribe only to the authenticated private channel for the active branch.
  useEffect(() => {
    setBridges([]);
    setRemoteCount(0);

    if (!supabaseConfigured || !supabase || !organizationId || !branchId || !user?.id) {
      setConnectionState('unconfigured');
      return;
    }

    const client = supabase;
    const topic = `printer-control:${organizationId}:${branchId}`;
    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    setConnectionState('connecting');

    const syncPresence = () => {
      if (!channel || cancelled) return;
      lastRealtimeActivityRef.current = Date.now();
      const state = channel.presenceState() as Record<string, unknown[]>;
      const parsed = extractBridgePresences(state);
      setBridges(parsed.bridges);
      setRemoteCount(parsed.remoteCount);
    };

    const reconcileCommandAck = async (commandId: string) => {
      const expected = commandId ? expectedCommandsRef.current.get(commandId) : undefined;
      if (cancelled || !commandId || !expected) return;
      const { data: durableRow, error: durableError } = await client
        .from('printer_remote_commands')
        .select('device_id,printer_asset_id,action_key,status,ack_payload')
        .eq('id', commandId)
        .eq('organization_id', organizationId)
        .eq('branch_id', branchId)
        .maybeSingle();
      if (cancelled || expectedCommandsRef.current.get(commandId) !== expected || durableError || !durableRow
        || !['succeeded', 'failed'].includes(durableRow.status)
        || durableRow.device_id !== expected.deviceId
        || durableRow.printer_asset_id !== expected.printerId
        || durableRow.action_key !== expected.action
        || !durableRow.ack_payload || typeof durableRow.ack_payload !== 'object') return;
      expectedCommandsRef.current.delete(commandId);
      lastRealtimeActivityRef.current = Date.now();
      const ackPayload = durableRow.ack_payload as Partial<PrinterAck>;
      const ack: Partial<PrinterAck> = {
        ...ackPayload,
        commandId,
        action: durableRow.action_key as PrinterAction,
        ok: durableRow.status === 'succeeded',
        printerId: durableRow.printer_asset_id,
      };

      const sentRecord = sentAtMsRef.current.get(commandId);
      const latencyMs = sentRecord
        ? Math.max(1, Math.round(performance.now() - sentRecord.sentAtMs))
        : undefined;
      if (sentRecord && !sentRecord.isBroadcastAll) {
        sentAtMsRef.current.delete(commandId);
      }

      const processingMs =
        typeof ack.processingMs === 'number' && Number.isFinite(ack.processingMs) && ack.processingMs >= 0
          ? Math.round(ack.processingMs)
          : undefined;

      const action = (ack.action in ACTION_LABELS ? ack.action : 'ping') as PrinterAction;
      const resolvedAck: PrinterAck = {
        commandId: ack.commandId,
        ok: Boolean(ack.ok),
        action,
        message: ack.message || (ack.ok ? 'Ejecutado en la impresora' : 'No se pudo ejecutar'),
        targetWindowTitle: ack.targetWindowTitle ?? ack.letopWindowTitle ?? null,
        letopWindowTitle: ack.letopWindowTitle ?? ack.targetWindowTitle ?? null,
        executedAt: ack.executedAt || new Date().toISOString(),
        printerId: typeof ack.printerId === 'string' ? ack.printerId : undefined,
        printerName: typeof ack.printerName === 'string' ? ack.printerName : undefined,
        processingMs,
      };

      if (latencyMs !== undefined) {
        setLastLatency({
          rttMs: latencyMs,
          processingMs,
          printerName: resolvedAck.printerName,
          measuredAt: resolvedAck.executedAt,
        });
      }

      const directScreenshot = action === 'capture_screenshot';
      const diagnosticRequest = action === 'bridge_diagnostics';
      const inspectionRequest = action === 'inspect_app';
      const privateEvidenceRequest = directScreenshot || diagnosticRequest || inspectionRequest;
      if (resolvedAck.ok && canManageEvidence && (privateEvidenceRequest || ackPayload.screenshotAvailable === true)) {
        const rpcName = inspectionRequest ? 'take_printer_inspection'
          : diagnosticRequest ? 'take_printer_diagnostics' : 'take_printer_screenshot';
        const { data, error } = await client.rpc(rpcName, { p_command_id: commandId })
          .abortSignal(AbortSignal.timeout(5000));
        if (cancelled || !pendingTimeoutsRef.current.has(commandId)) return;

        if (inspectionRequest && !error && data?.version === 1 && Array.isArray(data.controls)) {
          resolvedAck.inspection = data;
          setInspectionsByPrinter((previous) => ({
            ...previous,
            [expected.printerId]: {
              receivedAt: data.capturedAt,
              message: resolvedAck.message,
              printerName: resolvedAck.printerName,
              data,
            },
          }));
          setReaExpanded(true);
        } else if (diagnosticRequest && !error && data?.version === 1) {
          setDiagnosticsByPrinter((previous) => ({ ...previous, [expected.printerId]: data as BridgeDiagnostics }));
        } else if (!diagnosticRequest && !inspectionRequest && !error && data?.dataUrl?.startsWith('data:image/jpeg;base64,')) {
          setScreenshotsByPrinter((previous) => ({ ...previous, [expected.printerId]: data as ScreenshotSnapshot }));
          if (!directScreenshot && activeTabRef.current === 'mando') setDeckScreenshotPreviewOpen(true);
        } else if (privateEvidenceRequest) {
          resolvedAck.ok = false;
          resolvedAck.message = directScreenshot
            ? 'El puente respondió, pero no se recibió la imagen. Verifica que esté actualizado y que la ventana del RIP esté abierta.'
            : 'El puente respondió, pero no se recibió el informe. Verifica la versión instalada y vuelve a intentarlo.';
        }
      }

      const pendingTimer = pendingTimeoutsRef.current.get(commandId);
      if (pendingTimer !== undefined) {
        window.clearTimeout(pendingTimer);
        pendingTimeoutsRef.current.delete(ack.commandId);
      }

      if (soundEnabledRef.current && !expected.silent) {
        playFeedbackTone(resolvedAck.ok ? 'ack-ok' : 'ack-err', audioCtxRef);
      }

      if (voiceTtsEnabledRef.current && !expected.silent && resolvedAck.action !== 'ping') {
        speakSpanish(buildVoiceAckSummary(resolvedAck));
      }

      if (resolvedAck.action === 'dismiss_alert' && resolvedAck.ok && resolvedAck.printerId) {
        const targetId = resolvedAck.printerId;
        setLiveAlertsByPrinter((prev) => {
          const next = { ...prev };
          delete next[targetId];
          return next;
        });
      }

      if (resolvedAck.action === 'hardware_audit' && resolvedAck.ok) {
        onHardwareAuditCompleteRef.current?.();
      }

      const ackWaiter = ackWaitersRef.current.get(resolvedAck.commandId);
      if (ackWaiter) {
        ackWaitersRef.current.delete(resolvedAck.commandId);
        ackWaiter({
          commandId: resolvedAck.commandId,
          ok: resolvedAck.ok,
          latencyMs,
          processingMs,
          message: resolvedAck.message,
          inspection: resolvedAck.inspection,
        });
      }

      if (!expected.silent) {
        const printerPrefix = resolvedAck.printerName ? `[${resolvedAck.printerName}] ` : '';
        const latencySuffix =
          latencyMs !== undefined ? ` (${formatLatencyLabel(latencyMs, processingMs)})` : '';
        const legacyNote = !resolvedAck.ok && isLegacyActionError(resolvedAck.message)
          ? ' Actualiza el puente desde Ajustes.'
          : '';
        setFeedback({
          tone: resolvedAck.ok ? 'ok' : 'error',
          text: `${printerPrefix}${ACTION_LABELS[resolvedAck.action]}: ${resolvedAck.message}${latencySuffix}${legacyNote}`,
        });
      }

      if (!expected.skipHistory) {
        setHistory((prev) => {
          const exists = prev.some((item) => item.id === resolvedAck.commandId);
          if (exists) {
            return prev.map((item) =>
              item.id === resolvedAck.commandId
                ? {
                    ...item,
                    status: resolvedAck.ok ? 'ok' : 'error',
                    message: resolvedAck.message,
                    executedAt: resolvedAck.executedAt,
                    printerId: item.printerId || resolvedAck.printerId,
                    printerLabel: item.printerLabel || resolvedAck.printerName,
                    ...(latencyMs !== undefined ? { latencyMs } : {}),
                    ...(processingMs !== undefined ? { processingMs } : {}),
                  }
                : item,
            );
          }
          const added: OperatorLogEntry = {
            id: resolvedAck.commandId,
            operatorName: operatorNameRef.current || 'Operador',
            printerId: resolvedAck.printerId,
            printerLabel: resolvedAck.printerName,
            action: resolvedAck.action,
            actionLabel: ACTION_LABELS[resolvedAck.action],
            source: 'web',
            sentAt: resolvedAck.executedAt,
            executedAt: resolvedAck.executedAt,
            status: resolvedAck.ok ? 'ok' : 'error',
            message: resolvedAck.message,
            ...(latencyMs !== undefined ? { latencyMs } : {}),
            ...(processingMs !== undefined ? { processingMs } : {}),
          };
          return [added, ...prev].slice(0, MAX_HISTORY_ITEMS);
        });
      }
    };

    const connect = async () => {
      const existing = client.getChannels().find((c) => c.topic === `realtime:${topic}`);
      if (existing) {
        try {
          await client.removeChannel(existing);
        } catch {
          // Continue attempting fresh channel creation.
        }
      }
      if (cancelled) return;

      channel = client.channel(topic, {
        config: {
          private: true,
          broadcast: { self: false },
          presence: { key: `remote-${clientId}` },
        },
      });
      channelRef.current = channel;

      channel
        .on('presence', { event: 'sync' }, () => {
          syncPresence();
        })
        .on('broadcast', { event: 'alert' }, (envelope: { payload?: unknown } & Record<string, unknown>) => {
          if (cancelled) return;
          lastRealtimeActivityRef.current = Date.now();
          const parsed = normalizeWatchdogAlert(envelope?.payload ?? envelope);
          if (!parsed) return;

          const key = parsed.printerId || 'default';
          setLiveAlertsByPrinter((prev) => ({ ...prev, [key]: parsed }));
          setDismissedAlertIds((prev) => {
            if (!prev[parsed.id]) return prev;
            const next = { ...prev };
            delete next[parsed.id];
            return next;
          });

          if (soundEnabledRef.current) {
            playFeedbackTone('alert', audioCtxRef);
          }
          if (voiceTtsEnabledRef.current) {
            speakSpanish(
              `Atención, alerta en impresora ${parsed.printerName || ''}: ${parsed.title}`,
            );
          }

          setFeedback({
            tone: 'error',
            text: `Alerta Watchdog${parsed.printerName ? ` (${parsed.printerName})` : ''}: ${parsed.title} — ${parsed.message}`,
          });
        })
        .on('broadcast', { event: 'ack' }, (envelope: { payload?: { commandId?: string } } & Record<string, unknown>) => {
          const notice = envelope?.payload ?? envelope;
          if (typeof notice?.commandId === 'string') void reconcileCommandAck(notice.commandId);
        })
        .subscribe(async (status) => {
          if (cancelled) return;
          if (status === 'SUBSCRIBED') {
            lastRealtimeActivityRef.current = Date.now();
            setConnectionState('subscribed');
            try {
              await channel?.track({
                role: 'remote',
                clientId,
                mode: 'operations',
                operatorName: operatorNameRef.current,
                connectedAt: new Date().toISOString(),
              });
            } catch {
              // Presence tracking failure shouldn't block broadcast sending.
            }
            syncPresence();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            setConnectionState('error');
          } else if (status === 'CLOSED') {
            setConnectionState('connecting');
          }
        });
    };

    void connect();
    const reconcileTimer = canManageEvidence ? window.setInterval(() => {
      expectedCommandsRef.current.forEach(({ action }, commandId) => {
        if (action === 'capture_screenshot' || action === 'bridge_diagnostics' || action === 'inspect_app') {
          void reconcileCommandAck(commandId);
        }
      });
    }, 1500) : undefined;

    return () => {
      cancelled = true;
      window.clearInterval(reconcileTimer);
      channelRef.current = null;
      if (channel) {
        void client.removeChannel(channel);
      }
    };
  }, [organizationId, branchId, user?.id, clientId, reconnectNonce, canManageEvidence]);

  useEffect(() => {
    let active = true;
    if (!supabase || !organizationId || !branchId || !targetId || !programProfileId) {
      setConfiguredTriggers([]);
      return;
    }
    void supabase
      .from('printer_trigger_bindings')
      .select('id,trigger_key,action_type,action_payload,requires_confirmation')
      .eq('organization_id', organizationId)
      .eq('branch_id', branchId)
      .eq('target_id', targetId)
      .eq('program_profile_id', programProfileId)
      .eq('enabled', true)
      .order('trigger_key')
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setConfiguredTriggers([]);
          return;
        }
        setConfiguredTriggers((data ?? []) as ConfiguredTrigger[]);
      });
    return () => { active = false; };
  }, [organizationId, branchId, targetId, programProfileId, reconnectNonce]);

  // Cancel 2-step countdown
  useEffect(() => {
    if (cancelCountdown === null) return;
    const timer = window.setTimeout(() => {
      setCancelCountdown((current) => {
        if (current === null || current <= 1) return null;
        return current - 1;
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cancelCountdown]);

  // Reset cancel countdown when switching active printer
  useEffect(() => {
    setCancelCountdown(null);
  }, [selectedPrinterId]);

  // Send command helper
  const sendAction = useCallback(
    async (action: PrinterAction, options: SendActionOptions = {}): Promise<CommandResult | null> => {
      const source = options.source ?? 'web';
      const silent = Boolean(options.silent);
      const privateEvidenceRequest = action === 'capture_screenshot' || action === 'bridge_diagnostics' || action === 'inspect_app';
      if (privateEvidenceRequest && !canManageEvidence) return null;
      const awaitAck = Boolean(options.awaitAck || privateEvidenceRequest);
      if (!silent) {
        if (soundEnabledRef.current) {
          playFeedbackTone(action === 'cancel' ? 'cancel' : 'tap', audioCtxRef);
        }
        navigator.vibrate?.(action === 'cancel' ? [30, 40, 30] : 25);
      }

      if (!supabaseConfigured || !supabase) {
        if (!silent) {
          setFeedback({
            tone: 'error',
            text: 'Supabase no está configurado en este entorno; no se puede enviar el comando.',
          });
        }
        return null;
      }

      const activeChannel = channelRef.current;
      if (!activeChannel || connectionState !== 'subscribed') {
        if (!silent) {
          setFeedback({
            tone: 'error',
            text: 'El canal todavía se está conectando. Espera un segundo e intenta de nuevo.',
          });
        }
        return null;
      }

      const targetPrinterId = options.targetPrinterId ?? activeBridge?.printerId;
      if (targetPrinterId === 'ALL' || !targetPrinterId) {
        if (!silent) setFeedback({ tone: 'error', text: 'Selecciona una impresora concreta antes de enviar el comando.' });
        return null;
      }
      const resolvedTargetId =
        targetIdByPrinterAssetId?.[targetPrinterId] ??
        (targetPrinterId === printerAssetId ? targetId : undefined) ??
        targetId;
      if (!organizationId || !branchId || !resolvedTargetId || !user?.id) {
        if (!silent) setFeedback({ tone: 'error', text: 'La sucursal, activo o sesión no está lista para registrar la orden.' });
        return null;
      }
      const targetBridge = bridges.find((bridge) => bridge.printerId === targetPrinterId);
      if (!targetBridge?.deviceId) {
        if (!silent) setFeedback({ tone: 'error', text: 'No hay un puente Windows activo y emparejado con esta impresora.' });
        return null;
      }
      const resolvedProfileId = options.programProfileId || programProfileId;
      if (action === 'trigger' && (!resolvedProfileId || !options.triggerId)) {
        if (!silent) setFeedback({ tone: 'error', text: 'El trigger no tiene un perfil o binding válido.' });
        return null;
      }
      const printerLabel = getPrinterDisplayName(targetBridge);

      const id = createUniqueId();
      const sentAt = new Date().toISOString();
      const currentOperator = operatorNameRef.current || 'Operador';

      const command: PrinterCommand = {
        id,
        action,
        source,
        sentAt,
        organizationId,
        branchId,
        deviceId: targetBridge.deviceId,
        operatorName: currentOperator,
        targetPrinterId,
        targetId: resolvedTargetId,
        ...(resolvedProfileId ? { programProfileId: resolvedProfileId } : {}),
        ...(options.triggerId ? { triggerId: options.triggerId } : {}),
        ...(options.triggerKey ? { triggerKey: options.triggerKey } : {}),
        ...(options.confirmed ? { confirmed: true } : {}),
        ...(options.macroId ? { macroId: options.macroId } : {}),
        ...(options.sequenceId ? { sequenceId: options.sequenceId } : {}),
        ...(options.printerName ? { printerName: options.printerName } : {}),
      };

      const busyKey = options.triggerId
        ? `trigger:${options.triggerId}`
        : options.macroId
          ? `macro:${options.macroId}`
          : options.sequenceId
            ? `seq:${options.sequenceId}`
            : action;

      const actionLabel = options.macroLabel
        ? `Macro: ${options.macroLabel}`
        : options.sequenceLabel
          ? `Secuencia: ${options.sequenceLabel}`
          : ACTION_LABELS[action];

      if (!silent) {
        setSendingKey(busyKey);
      }
      if (action === 'capture_screenshot' && !silent) {
        setScreenshotsByPrinter((previous) => {
          const next = { ...previous };
          delete next[targetPrinterId];
          return next;
        });
      }
      if (action === 'bridge_diagnostics') {
        setDiagnosticsByPrinter((previous) => {
          const next = { ...previous };
          delete next[targetPrinterId];
          return next;
        });
      }
      if (action === 'inspect_app') {
        setInspectionsByPrinter((previous) => {
          const next = { ...previous };
          delete next[targetPrinterId];
          return next;
        });
      }

      let ackPromise: Promise<CommandResult> | null = null;
      if (awaitAck) {
        ackPromise = new Promise<CommandResult>((resolve) => {
          ackWaitersRef.current.set(id, resolve);
        });
      }

      const skipHistory = Boolean(options.skipHistory);

      sentAtMsRef.current.set(id, {
        sentAtMs: performance.now(),
        isBroadcastAll: false,
      });
      expectedCommandsRef.current.set(id, {
        deviceId: targetBridge.deviceId,
        printerId: targetPrinterId,
        action,
        silent,
        skipHistory,
      });
      if (!skipHistory) {
        setHistory((prev) =>
          [
            {
              id,
              operatorName: currentOperator,
              printerId: targetPrinterId,
              printerLabel,
              action,
              actionLabel,
              source,
              sentAt,
              status: 'pending' as const,
              macroLabel: options.macroLabel || options.sequenceLabel,
              message: `Esperando confirmación de ${printerLabel}…`,
            },
            ...prev,
          ].slice(0, MAX_HISTORY_ITEMS),
        );
      }

      const timeoutMs = privateEvidenceRequest ? 20000 : action === 'hardware_audit' ? 15000 : 6500;
      const timeoutId = window.setTimeout(() => {
        pendingTimeoutsRef.current.delete(id);
        sentAtMsRef.current.delete(id);
        expectedCommandsRef.current.delete(id);
        const waiter = ackWaitersRef.current.get(id);
        if (waiter) {
          ackWaitersRef.current.delete(id);
          waiter({
            commandId: id,
            ok: false,
            message: 'Sin respuesta de la PC puente todavía.',
            timedOut: true,
          });
        }
        if (!isMountedRef.current || skipHistory) return;
        if (privateEvidenceRequest && !silent) {
          setFeedback({ tone: 'error', text: `${actionLabel}: la PC puente no respondió a tiempo.` });
        }
        const legacyHint = isLegacyBridgeVersion(targetBridge.appVersion)
          ? ` (El puente corre v${targetBridge.appVersion}; actualiza a v2.3+ desde Ajustes si esta función es nueva).`
          : '';
        setHistory((prev) =>
          prev.map((item) =>
            item.id === id && item.status === 'pending'
              ? {
                  ...item,
                  status: 'timeout',
                  message: `Sin respuesta de la PC puente todavía.${legacyHint}`,
                }
              : item,
          ),
        );
      }, timeoutMs);
      pendingTimeoutsRef.current.set(id, timeoutId);

      try {
        const { error: queueError } = await supabase.from('printer_remote_commands').insert({
          id,
          organization_id: organizationId,
          branch_id: branchId,
          target_id: resolvedTargetId,
          printer_asset_id: targetPrinterId,
          device_id: targetBridge.deviceId,
          controller_device_id: null,
          program_profile_id: resolvedProfileId ?? null,
          trigger_id: options.triggerId ?? null,
          requested_by: user.id,
          source: 'web',
          action_key: action,
          payload: command,
          status: 'queued',
          expires_at: new Date(Date.now() + 2 * 60_000).toISOString(),
        });
        if (queueError) throw queueError;

        const sendStatus = await activeChannel.send({
          type: 'broadcast',
          event: 'command',
          payload: { commandId: id },
        });

        if (sendStatus !== 'ok') {
          window.clearTimeout(timeoutId);
          pendingTimeoutsRef.current.delete(id);
          sentAtMsRef.current.delete(id);
          expectedCommandsRef.current.delete(id);
          const waiter = ackWaitersRef.current.get(id);
          if (waiter) {
            ackWaitersRef.current.delete(id);
            waiter({ commandId: id, ok: false, message: `Error de envío: ${sendStatus}` });
          }
          if (!silent) {
            setFeedback({
              tone: 'error',
              text: `No se pudo enviar (${sendStatus}). Verifica tu conexión.`,
            });
          }
          if (!skipHistory) {
            setHistory((prev) =>
              prev.map((item) =>
                item.id === id
                  ? { ...item, status: 'error', message: `Error de envío: ${sendStatus}` }
                  : item,
              ),
            );
          }
          await supabase.from('printer_remote_commands').update({
            status: 'failed',
            acknowledged_at: new Date().toISOString(),
            error_message: `No se pudo notificar al puente (${sendStatus}).`,
          }).eq('id', id).eq('status', 'queued');
          return awaitAck ? { commandId: id, ok: false, message: `Error de envío: ${sendStatus}` } : null;
        } else if (!silent) {
          const targetSuffix = printerLabel ? ` → ${printerLabel}` : '';
          setFeedback({
            tone: 'info',
            text: `${actionLabel} enviado${targetSuffix}.`,
          });
        }
        return ackPromise ? await ackPromise : null;
      } catch (reason) {
        window.clearTimeout(timeoutId);
        pendingTimeoutsRef.current.delete(id);
        sentAtMsRef.current.delete(id);
        expectedCommandsRef.current.delete(id);
        const detail = reason instanceof Error ? reason.message : '';
        const needsMigrationHint = action === 'hardware_audit' && /action_key|check constraint/i.test(detail);
        const message = needsMigrationHint
          ? 'La base remota aún no tiene la migración v2.3 para hardware_audit.'
          : 'No se pudo registrar o notificar la orden al puente.';
        const waiter = ackWaitersRef.current.get(id);
        if (waiter) {
          ackWaitersRef.current.delete(id);
          waiter({ commandId: id, ok: false, message });
        }
        if (!silent) {
          setFeedback({
            tone: 'error',
            text: message,
          });
        }
        if (!skipHistory) {
          setHistory((prev) =>
            prev.map((item) =>
              item.id === id ? { ...item, status: 'error', message } : item,
            ),
          );
        }
        await supabase.from('printer_remote_commands').update({
          status: 'failed',
          acknowledged_at: new Date().toISOString(),
          error_message: message,
        }).eq('id', id).eq('status', 'queued');
        return awaitAck ? { commandId: id, ok: false, message } : null;
      } finally {
        if (!silent && isMountedRef.current) {
          setSendingKey(null);
        }
      }
    },
    [activeBridge, bridges, branchId, canManageEvidence, connectionState, getPrinterDisplayName, organizationId, printerAssetId, programProfileId, targetId, targetIdByPrinterAssetId, user?.id],
  );

  const runE2ETest = useCallback(async () => {
    if (!canManageEvidence || !activeBridge || e2eRunning) return;
    setE2eRunning(true);
    setFeedback({
      tone: 'info',
      text: `Ejecutando Test E2E en ${activePrinterName || activeBridge.machineName} (Ping + Diagnóstico REA)…`,
    });
    try {
      const pingResult = await sendAction('ping', {
        targetPrinterId: activeBridge.printerId,
        silent: true,
        awaitAck: true,
      });
      const inspectResult = await sendAction('inspect_app', {
        targetPrinterId: activeBridge.printerId,
        silent: true,
        awaitAck: true,
      });
      if (!isMountedRef.current) return;
      const report: E2EDiagnosticReport = {
        printerName: activePrinterName || getPrinterDisplayName(activeBridge),
        machineName: activeBridge.machineName,
        appVersion: activeBridge.appVersion,
        ranAt: new Date().toISOString(),
        pingOk: Boolean(pingResult?.ok),
        pingLatencyMs: pingResult?.latencyMs,
        pingProcessingMs: pingResult?.processingMs,
        pingMessage: pingResult?.message || 'Sin respuesta al Ping',
        inspectOk: Boolean(inspectResult?.ok),
        inspectLatencyMs: inspectResult?.latencyMs,
        inspectMessage: inspectResult?.message || 'Sin respuesta de Diagnóstico REA',
        appRunning: activeBridge.appRunning,
        targetWindowTitle: activeBridge.targetWindowTitle,
        uipiBlocked: Boolean(activeBridge.uipiBlocked),
        legacyBridge: isLegacyBridgeVersion(activeBridge.appVersion),
      };
      setE2eReport(report);
      const allOk = report.pingOk && report.inspectOk && !report.uipiBlocked;
      setFeedback({
        tone: allOk ? 'ok' : 'error',
        text: allOk
          ? `Test E2E OK en ${report.printerName}: Ping ${report.pingLatencyMs ?? '—'} ms · REA verificado.`
          : `Test E2E completado con observaciones en ${report.printerName}. Revisa el panel de resultado.`,
      });
    } finally {
      if (isMountedRef.current) {
        setE2eRunning(false);
      }
    }
  }, [activeBridge, activePrinterName, canManageEvidence, e2eRunning, getPrinterDisplayName, sendAction]);

  const runConfiguredTrigger = useCallback((trigger: ConfiguredTrigger, confirmed = false) => {
    if (trigger.requires_confirmation && !confirmed) {
      setTriggerConfirmation(trigger);
      return;
    }
    setTriggerConfirmation(null);
    void sendAction('trigger', {
      targetPrinterId: activeBridge?.printerId,
      programProfileId,
      triggerId: trigger.id,
      triggerKey: trigger.trigger_key,
      confirmed,
    });
  }, [activeBridge?.printerId, programProfileId, sendAction]);

  // Keep a stable reference for MediaSession callbacks
  const sendActionRef = useRef(sendAction);
  sendActionRef.current = sendAction;

  const handleRunDeckMacro = useCallback(
    (macro: RemoteMacro, confirmed = false) => {
      if (!activeBridge) return;
      setCancelCountdown(null);
      if ((macro.confirmOnCancel || macro.systemAction === 'cancel') && !confirmed) {
        setPendingDeckConfirmation({
          kind: 'macro',
          id: macro.id,
          label: macro.label,
          printerId: activeBridge.printerId,
        });
        return;
      }
      setPendingDeckConfirmation(null);
      void sendAction('custom_macro', {
        targetPrinterId: activeBridge.printerId,
        macroId: macro.id,
        macroLabel: macro.label,
      });
    },
    [activeBridge, sendAction],
  );

  const handleRunDeckSequence = useCallback(
    (seq: RemoteSequence, confirmed = false) => {
      if (!activeBridge) return;
      setCancelCountdown(null);
      if ((seq.confirmOnCancel || seq.systemAction === 'cancel') && !confirmed) {
        setPendingDeckConfirmation({
          kind: 'sequence',
          id: seq.id,
          label: seq.label,
          printerId: activeBridge.printerId,
        });
        return;
      }
      setPendingDeckConfirmation(null);
      void sendAction('run_sequence', {
        targetPrinterId: activeBridge.printerId,
        sequenceId: seq.id,
        sequenceLabel: seq.label,
      });
    },
    [activeBridge, sendAction],
  );

  // Auto-captura Live (8s) while user stays on Vista y Macros and bridge is online
  useEffect(() => {
    if (!autoCaptureLive || !canManageEvidence) return;
    const bridgePrinterId = activeBridge?.printerId;
    const bridgeOnline = Boolean(bridgePrinterId && supabaseConfigured && connectionState === 'subscribed');
    if (activeTab !== 'vista' || !bridgeOnline || !bridgePrinterId) {
      setAutoCaptureLive(false);
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;
    let consecutiveFailures = 0;

    const stopOnLeave = () => {
      if (document.visibilityState === 'hidden') {
        setAutoCaptureLive(false);
      }
    };
    const stopOnPageHide = () => {
      setAutoCaptureLive(false);
    };

    document.addEventListener('visibilitychange', stopOnLeave);
    window.addEventListener('pagehide', stopOnPageHide);

    const runCycle = async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      if (!autoCaptureInFlightRef.current) {
        autoCaptureInFlightRef.current = true;
        try {
          const result = await sendActionRef.current('capture_screenshot', {
            targetPrinterId: bridgePrinterId,
            silent: true,
            skipHistory: true,
            awaitAck: true,
          });
          if (cancelled) return;
          if (result?.ok) {
            consecutiveFailures = 0;
          } else {
            consecutiveFailures += 1;
            if (consecutiveFailures >= 2) {
              setAutoCaptureLive(false);
              setFeedback({
                tone: 'error',
                text: 'Auto-captura (8s) detenida tras errores consecutivos al capturar pantalla.',
              });
              return;
            }
          }
        } finally {
          autoCaptureInFlightRef.current = false;
        }
      }
      if (!cancelled) {
        timerId = window.setTimeout(() => {
          void runCycle();
        }, 8000);
      }
    };

    void runCycle();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', stopOnLeave);
      window.removeEventListener('pagehide', stopOnPageHide);
    };
  }, [activeBridge?.printerId, activeTab, autoCaptureLive, canManageEvidence, connectionState]);

  const handleCancelClick = () => {
    if (cancelCountdown === null) {
      setCancelCountdown(CANCEL_ARM_SECONDS);
      navigator.vibrate?.(18);
      if (soundEnabledRef.current) {
        playFeedbackTone('arm', audioCtxRef);
      }
      setFeedback({
        tone: 'info',
        text: `Toca Cancelar impresión otra vez dentro de ${CANCEL_ARM_SECONDS} segundos para confirmar.`,
      });
      return;
    }

    setCancelCountdown(null);
    void sendAction('cancel');
  };

  const handleDismissAlert = (bridge: BridgePresence, alert: WatchdogAlert) => {
    setDismissedAlertIds((prev) => ({ ...prev, [alert.id]: true }));
    setLiveAlertsByPrinter((prev) => {
      const next = { ...prev };
      delete next[bridge.printerId];
      return next;
    });
    void sendAction('dismiss_alert', { targetPrinterId: bridge.printerId });
  };

  // Operator inline rename
  const handleSaveOperator = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = operatorDraft.trim().slice(0, 36) || 'Operador';
    setOperatorName(cleaned);
    setOperatorDraft(cleaned);
    persistOperatorName(cleaned);
    setEditingOperator(false);
    setFeedback({ tone: 'ok', text: `Operador activo: ${cleaned}.` });
  };

  // Printer selection, default & custom naming
  const handleSelectPrinter = (printerId: string) => {
    setSelectedPrinterId(printerId);
    onSelectPrinterAsset?.(printerId);
    if (editingPrinterId && editingPrinterId !== printerId) {
      setEditingPrinterId(null);
    }
  };

  const handleSetDefaultPrinter = (printerId: string) => {
    setDefaultPrinterId(printerId);
    persistDefaultPrinterId(printerId);
    setSelectedPrinterId(printerId);
    onSelectPrinterAsset?.(printerId);
    const target = bridges.find((b) => b.printerId === printerId) ?? null;
    setFeedback({
      tone: 'ok',
      text: `${getPrinterDisplayName(target)} fijada como impresora principal.`,
    });
  };

  const startRenamePrinter = (bridge: BridgePresence) => {
    setEditingPrinterId(bridge.printerId);
    setRenameDraft(getPrinterDisplayName(bridge));
  };

  const handleSaveRename = (event: FormEvent<HTMLFormElement>, bridge: BridgePresence) => {
    event.preventDefault();
    const cleaned = renameDraft.trim().slice(0, 48);
    if (!cleaned) {
      setEditingPrinterId(null);
      return;
    }

    const nextAliases = { ...aliases, [bridge.printerId]: cleaned };
    setAliases(nextAliases);
    persistJson(PRINTER_ALIASES_STORAGE_KEY, nextAliases);
    setEditingPrinterId(null);

    void sendAction('rename_printer', {
      targetPrinterId: bridge.printerId,
      printerName: cleaned,
    });
  };

  // Webcam URL override per printer
  const handleSaveWebcamUrl = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeBridge) return;
    const cleaned = webcamDraft.trim();
    const next = { ...webcamOverrides };
    if (cleaned) {
      next[activeBridge.printerId] = cleaned;
    } else {
      delete next[activeBridge.printerId];
    }
    setWebcamOverrides(next);
    persistJson(WEBCAM_URLS_STORAGE_KEY, next);
    setWebcamErrorByPrinter((prev) => ({ ...prev, [activeBridge.printerId]: false }));
    setFeedback({
      tone: 'ok',
      text: cleaned ? 'URL de cámara guardada para esta impresora.' : 'URL local de cámara eliminada.',
    });
  };

  // Toggle sound & TTS preferences
  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage failures.
    }
    if (next) {
      playFeedbackTone('tap', audioCtxRef);
    }
  };

  const toggleVoiceTts = () => {
    const next = !voiceTtsEnabled;
    setVoiceTtsEnabled(next);
    try {
      window.localStorage.setItem(VOICE_TTS_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage failures.
    }
    if (next) {
      speakSpanish('Confirmación por voz activada');
    } else if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  };

  // Wake Lock management (guarded against unmount race conditions)
  const acquireWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator) || !navigator.wakeLock?.request) {
      setFeedback({
        tone: 'error',
        text: 'Este navegador no admite mantener la pantalla activa automáticamente.',
      });
      setWakeLockDesired(false);
      return;
    }

    try {
      const sentinel = await navigator.wakeLock.request('screen');
      if (!isMountedRef.current) {
        try {
          await sentinel.release();
        } catch {
          // Already released.
        }
        return;
      }
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        if (wakeLockRef.current === sentinel) {
          wakeLockRef.current = null;
          if (isMountedRef.current) {
            setWakeLockActive(false);
          }
        }
      });
    } catch {
      if (!isMountedRef.current) return;
      setWakeLockActive(false);
      setWakeLockDesired(false);
      setFeedback({
        tone: 'error',
        text: 'El sistema impidió bloquear el apagado de pantalla (revisa batería o HTTPS).',
      });
    }
  }, []);

  const toggleWakeLock = useCallback(async () => {
    if (wakeLockDesired || wakeLockActive) {
      setWakeLockDesired(false);
      try {
        await wakeLockRef.current?.release();
      } catch {
        // Already released.
      }
      wakeLockRef.current = null;
      setWakeLockActive(false);
      return;
    }

    setWakeLockDesired(true);
    await acquireWakeLock();
  }, [acquireWakeLock, wakeLockActive, wakeLockDesired]);

  // Tab visibility: re-acquire Wake Lock, verify Realtime channel & send lightweight freshness ping
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;

      if (wakeLockDesiredRef.current && !wakeLockRef.current) {
        void acquireWakeLock();
      }

      if (!supabaseConfigured || !supabase || !branchId) return;

      const ch = channelRef.current;
      const isJoined = Boolean(ch && ch.state === 'joined' && connectionStateRef.current === 'subscribed');
      if (!isJoined) {
        setReconnectNonce((n) => n + 1);
        return;
      }

      const staleMs = Date.now() - lastRealtimeActivityRef.current;
      if (bridgesLengthRef.current > 0 && staleMs >= VISIBILITY_PING_STALE_MS) {
        void sendActionRef.current('ping', { silent: true });
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [acquireWakeLock, branchId]);

  // Desktop keyboard shortcuts (auto-disabled inside inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (tvModeOpen) {
          event.preventDefault();
          setTvModeOpen(false);
          return;
        }
        if (cancelCountdown !== null) {
          event.preventDefault();
          setCancelCountdown(null);
          return;
        }
        if (editingPrinterId !== null) {
          setEditingPrinterId(null);
          return;
        }
        if (editingOperator) {
          setEditingOperator(false);
          return;
        }
        return;
      }

      if (connectModalOpen || isEditableElement(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const lowerKey = event.key.toLowerCase();
      if (lowerKey === 't') {
        event.preventDefault();
        setTvModeOpen((prev) => !prev);
        return;
      }

      if (tvModeOpen) return;

      if (event.key === '1') {
        setActiveTab('mando');
        return;
      }
      if (event.key === '2') {
        setActiveTab('vista');
        return;
      }
      if (event.key === '3') {
        setActiveTab('telemetria');
        return;
      }
      if (event.key === '4') {
        setActiveTab('mantenimiento');
        return;
      }

      if (event.code === 'Space' || event.key === ' ') {
        if (
          event.target instanceof HTMLElement &&
          event.target.closest('button, a, [role="tab"], [role="button"]')
        ) {
          return;
        }
        if (supabaseConfigured && connectionStateRef.current === 'subscribed') {
          event.preventDefault();
          setCancelCountdown(null);
          void sendActionRef.current('pause_resume');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [cancelCountdown, connectModalOpen, editingOperator, editingPrinterId, tvModeOpen]);

  // MediaSession lock-screen controls
  const stopMediaSession = useCallback(() => {
    if (silentAudioRef.current) {
      silentAudioRef.current.pause();
      silentAudioRef.current.currentTime = 0;
    }
    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
        navigator.mediaSession.playbackState = 'none';
      } catch {
        // Some browsers reject nulling handlers; safe to ignore.
      }
    }
    if (isMountedRef.current) {
      setMediaSessionEnabled(false);
    }
  }, []);

  const toggleMediaSession = useCallback(async () => {
    if (mediaSessionEnabled) {
      stopMediaSession();
      return;
    }

    if (!('mediaSession' in navigator)) {
      setFeedback({
        tone: 'error',
        text: 'Tu navegador no soporta controles multimedia en pantalla de bloqueo.',
      });
      return;
    }

    try {
      if (!silentAudioUrlRef.current) {
        silentAudioUrlRef.current = createSilentWavDataUrl();
      }
      if (!silentAudioRef.current) {
        const audio = new Audio(silentAudioUrlRef.current);
        audio.loop = true;
        audio.volume = 0.01;
        silentAudioRef.current = audio;
      }

      await silentAudioRef.current.play();

      if (typeof window.MediaMetadata === 'function') {
        navigator.mediaSession.metadata = new window.MediaMetadata({
          title: activePrinterName ? `Visual Corp Control · ${activePrinterName}` : 'Visual Corp Control',
          artist: 'Visual Corp Taller',
          album: 'Visual Corp Control · Impresoras',
        });
      }

      const handleMediaTrigger = () => {
        void sendActionRef.current('pause_resume');
        if (silentAudioRef.current && silentAudioRef.current.paused) {
          void silentAudioRef.current.play().catch(() => {});
        }
        if ('mediaSession' in navigator) {
          navigator.mediaSession.playbackState = 'playing';
        }
      };

      navigator.mediaSession.setActionHandler('play', handleMediaTrigger);
      navigator.mediaSession.setActionHandler('pause', handleMediaTrigger);
      navigator.mediaSession.playbackState = 'playing';

      setMediaSessionEnabled(true);
      setFeedback({
        tone: 'ok',
        text: 'Control multimedia activo: Play/Pausa en pantalla de bloqueo enviará Pausar / Continuar.',
      });
    } catch {
      stopMediaSession();
      setFeedback({
        tone: 'error',
        text: 'No se pudo activar el audio silencioso para la pantalla de bloqueo.',
      });
    }
  }, [activePrinterName, mediaSessionEnabled, stopMediaSession]);

  useEffect(() => {
    if (!mediaSessionEnabled || !('mediaSession' in navigator) || typeof window.MediaMetadata !== 'function') {
      return;
    }
    navigator.mediaSession.metadata = new window.MediaMetadata({
      title: activePrinterName ? `Visual Corp Control · ${activePrinterName}` : 'Visual Corp Control',
      artist: 'Visual Corp Taller',
      album: 'Visual Corp Control · Impresoras',
    });
  }, [mediaSessionEnabled, activePrinterName]);

  useEffect(() => {
    return () => {
      stopMediaSession();
    };
  }, [stopMediaSession]);

  // Export / Import Workshop Configuration (JSON, strictly excluding sensitive Supabase keys)
  const handleExportWorkshopConfig = useCallback(() => {
    const backup: WorkshopConfigBackup = {
      schema: CONFIG_BACKUP_SCHEMA,
      exportedAt: new Date().toISOString(),
      aliases,
      defaultPrinterId,
      operatorName,
      rollPrices,
      webcamOverrides,
      soundEnabled,
      voiceTtsEnabled,
      history: history.slice(0, MAX_HISTORY_ITEMS),
      rollLog: rollLog.slice(0, MAX_ROLL_LOG_ITEMS),
    };

    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `visualcorp-impresoras-config-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);

    setFeedback({
      tone: 'ok',
      text: 'Respaldo JSON del taller descargado (aliases, precios, bitácora y consumos).',
    });
  }, [
    aliases,
    defaultPrinterId,
    history,
    operatorName,
    rollLog,
    rollPrices,
    soundEnabled,
    voiceTtsEnabled,
    webcamOverrides,
  ]);

  const handleImportWorkshopConfig = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<WorkshopConfigBackup> | null;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('Formato JSON inválido');
      }

      if (parsed.aliases !== undefined) {
        const safeAliases = sanitizeStringMap(parsed.aliases);
        setAliases(safeAliases);
        persistJson(PRINTER_ALIASES_STORAGE_KEY, safeAliases);
      }
      if (parsed.defaultPrinterId === null || typeof parsed.defaultPrinterId === 'string') {
        const cleanDefault = parsed.defaultPrinterId ? parsed.defaultPrinterId.trim() || null : null;
        setDefaultPrinterId(cleanDefault);
        persistDefaultPrinterId(cleanDefault);
      }
      if (typeof parsed.operatorName === 'string' && parsed.operatorName.trim()) {
        const cleanOp = parsed.operatorName.trim().slice(0, 36);
        setOperatorName(cleanOp);
        setOperatorDraft(cleanOp);
        persistOperatorName(cleanOp);
      }
      if (parsed.rollPrices !== undefined) {
        const safePrices = sanitizeRollPrices(parsed.rollPrices);
        setRollPrices(safePrices);
        persistJson(ROLL_PRICES_STORAGE_KEY, safePrices);
      }
      if (parsed.webcamOverrides !== undefined) {
        const safeWebcams = sanitizeStringMap(parsed.webcamOverrides);
        setWebcamOverrides(safeWebcams);
        persistJson(WEBCAM_URLS_STORAGE_KEY, safeWebcams);
      }
      if (typeof parsed.soundEnabled === 'boolean') {
        setSoundEnabled(parsed.soundEnabled);
        try {
          window.localStorage.setItem(SOUND_STORAGE_KEY, String(parsed.soundEnabled));
        } catch {
          // Ignore storage failures.
        }
      }
      if (typeof parsed.voiceTtsEnabled === 'boolean') {
        setVoiceTtsEnabled(parsed.voiceTtsEnabled);
        try {
          window.localStorage.setItem(VOICE_TTS_STORAGE_KEY, String(parsed.voiceTtsEnabled));
        } catch {
          // Ignore storage failures.
        }
      }
      if (Array.isArray(parsed.history)) {
        setHistory(sanitizeOperatorLog(parsed.history));
      }
      if (Array.isArray(parsed.rollLog)) {
        setRollLog(sanitizeRollLog(parsed.rollLog));
      }

      setFeedback({
        tone: 'ok',
        text: `Configuración del taller importada correctamente desde ${file.name}.`,
      });
    } catch {
      setFeedback({
        tone: 'error',
        text: 'No se pudo importar el archivo JSON. Verifica que sea un respaldo válido del panel.',
      });
    }
  }, []);

  // Cost calculator calculations (memoized) & roll log actions
  const costSummary = useMemo(() => {
    const parsedArea = Math.max(0, Number.parseFloat(calcAreaM2.replace(',', '.')) || 0);
    const parsedQuoted = Math.max(0, Number.parseFloat(calcQuotedPrice.replace(',', '.')) || 0);
    const unitMaterialCost = rollPrices[calcMaterial];
    const materialCost = parsedArea * unitMaterialCost;
    const inkCost = parsedArea * rollPrices.inkPerM2;
    const totalRealCost = materialCost + inkCost;
    const realProfit = parsedQuoted - totalRealCost;
    const realMarginPct = parsedQuoted > 0 ? (realProfit / parsedQuoted) * 100 : 0;
    return {
      parsedArea,
      parsedQuoted,
      unitMaterialCost,
      materialCost,
      inkCost,
      totalRealCost,
      realProfit,
      realMarginPct,
    };
  }, [calcAreaM2, calcMaterial, calcQuotedPrice, rollPrices]);

  const { parsedArea, parsedQuoted, materialCost, inkCost, totalRealCost, realProfit, realMarginPct } =
    costSummary;

  const updateRollPrice = useCallback((key: keyof RollPricesConfig, raw: string) => {
    const num = Number.parseFloat(raw.replace(',', '.'));
    if (!Number.isFinite(num) || num < 0) return;
    setRollPrices((prev) => {
      if (prev[key] === num) return prev;
      const next = { ...prev, [key]: num };
      persistJson(ROLL_PRICES_STORAGE_KEY, next);
      return next;
    });
  }, []);

  const handleRegisterRollConsumption = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (parsedArea <= 0) {
      setFeedback({ tone: 'error', text: 'Ingresa una cantidad válida de m² para registrar el consumo.' });
      return;
    }
    const entry: RollConsumptionEntry = {
      id: createUniqueId(),
      createdAt: new Date().toISOString(),
      operatorName: operatorName || 'Operador',
      printerName: activePrinterName || 'Taller',
      orderRef: calcOrderRef.trim() || `OP-${new Date().getHours()}${String(new Date().getMinutes()).padStart(2, '0')}`,
      material: calcMaterial,
      areaM2: parsedArea,
      materialCost,
      inkCost,
      totalCost: totalRealCost,
      quotedPrice: parsedQuoted,
      profit: realProfit,
    };
    setRollLog((prev) => [entry, ...prev].slice(0, MAX_ROLL_LOG_ITEMS));
    setCalcOrderRef('');
    setFeedback({
      tone: 'ok',
      text: `Consumo registrado: ${entry.areaM2.toFixed(2)} m² de ${MATERIAL_LABELS[entry.material]} (${entry.orderRef}).`,
    });
  };

  const handleExportRollCsv = useCallback(() => {
    if (rollLog.length === 0) return;
    const headers = ['Fecha', 'Operador', 'Impresora', 'Orden', 'Material', 'm2', 'CostoMat', 'CostoTinta', 'CostoTotal', 'Cotizado', 'Margen'];
    const rows = rollLog.map((r) => [
      new Date(r.createdAt).toLocaleString('es-EC').replace(/,/g, ''),
      r.operatorName,
      r.printerName,
      r.orderRef,
      MATERIAL_LABELS[r.material],
      r.areaM2.toFixed(2),
      r.materialCost.toFixed(2),
      r.inkCost.toFixed(2),
      r.totalCost.toFixed(2),
      r.quotedPrice.toFixed(2),
      r.profit.toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map((cols) => cols.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `consumo-rollos-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, [rollLog]);

  const handleCopyRollSummary = useCallback(async () => {
    if (rollLog.length === 0) return;
    const lines = rollLog.map(
      (r) =>
        `${formatClock(r.createdAt)} | ${r.orderRef} | ${r.printerName} | ${MATERIAL_LABELS[r.material]} ${r.areaM2.toFixed(2)}m² | Costo ${formatMoney(r.totalCost)} | Cotiz. ${formatMoney(r.quotedPrice)} | Margen ${formatMoney(r.profit)} (${r.operatorName})`,
    );
    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) {
      flashCopied('roll', 2200);
    }
  }, [flashCopied, rollLog]);

  const handleCopyOperatorLog = async () => {
    if (filteredHistory.length === 0) return;
    const lines = filteredHistory.map(
      (item) =>
        `${formatClock(item.executedAt || item.sentAt)} | ${item.operatorName} | ${item.printerLabel || '—'} | ${item.actionLabel || ACTION_LABELS[item.action]} | ${item.status.toUpperCase()}${item.latencyMs !== undefined ? ` | ${formatLatencyLabel(item.latencyMs, item.processingMs)}` : ''} | ${item.message}`,
    );
    const ok = await copyTextToClipboard(lines.join('\n'));
    if (ok) {
      flashCopied('log', 2200);
    }
  };

  const statusTone = !supabaseConfigured
    ? 'is-offline'
    : bridges.length > 0
      ? 'is-online'
      : connectionState === 'error'
        ? 'is-offline'
        : 'is-waiting';

  const statusText = !supabaseConfigured
    ? 'Sin Supabase'
    : bridges.length > 0
      ? bridges.length === 1
        ? '1 impresora en línea'
        : `${bridges.length} impresoras en línea`
      : connectionState === 'error'
        ? 'Error de canal'
        : connectionState === 'subscribed'
          ? 'Esperando PC'
          : 'Conectando…';

  const branchLabel = branchName || (branchId ? branchId.slice(0, 8) : 'sin sucursal');
  const controlsDisabled = !supabaseConfigured || connectionState !== 'subscribed';
  const customMacros = activeBridge?.customMacros ?? [];
  const macroSequences = activeBridge?.macroSequences ?? [];
  const pinnedCustomMacros = useMemo(
    () => customMacros.filter((macro) => macro.pinned !== false),
    [customMacros],
  );
  const pinnedMacroSequences = useMemo(
    () => macroSequences.filter((seq) => seq.pinned !== false),
    [macroSequences],
  );
  const hasPinnedDeckItems = Boolean(
    activeBridge && (pinnedCustomMacros.length > 0 || pinnedMacroSequences.length > 0),
  );

  const renderMacroDeckTile = (macro: RemoteMacro, keyPrefix = 'deck') => {
    const macroBusy = sendingKey === `macro:${macro.id}`;
    const subtitle = getMacroSubtitle(macro);
    const needsCalibrationBadge =
      !macro.calibrated &&
      !macro.systemAction &&
      !macro.shortcut &&
      !macro.folderPath &&
      macro.kind !== 'shortcut' &&
      macro.kind !== 'hotkey' &&
      macro.kind !== 'folder' &&
      macro.kind !== 'system';
    const colorClass = getDeckTileColorClass(macro.color);

    return (
      <button
        key={`${keyPrefix}-macro-${macro.id}`}
        type="button"
        className={`vc-pr-deck-tile ${colorClass} ${needsCalibrationBadge ? 'is-uncalibrated' : ''} ${macroBusy ? 'is-busy' : ''}`}
        disabled={controlsDisabled || !activeBridge || macroBusy}
        onClick={() => handleRunDeckMacro(macro)}
        title={`${macro.label} · ${subtitle}${needsCalibrationBadge ? ' (Sin calibrar)' : ''}`}
      >
        <span className="vc-pr-deck-tile-top">
          <span className="vc-pr-deck-tile-icon" aria-hidden="true">
            {renderDeckIcon(macro.icon, 18, 'macro')}
          </span>
          {needsCalibrationBadge && (
            <span className="vc-pr-deck-tile-badge is-warn">Sin calibrar</span>
          )}
        </span>
        <span className="vc-pr-deck-tile-copy">
          <span className="vc-pr-deck-tile-label">
            {macroBusy ? 'Ejecutando…' : macro.label}
          </span>
          <span className="vc-pr-deck-tile-sub">{subtitle}</span>
        </span>
      </button>
    );
  };

  const renderSequenceDeckTile = (seq: RemoteSequence, keyPrefix = 'deck') => {
    const seqBusy = sendingKey === `seq:${seq.id}`;
    const subtitle = getSequenceSubtitle(seq);
    const colorClass = getDeckTileColorClass(seq.color);

    return (
      <button
        key={`${keyPrefix}-seq-${seq.id}`}
        type="button"
        className={`vc-pr-deck-tile is-sequence ${colorClass} ${seqBusy ? 'is-busy' : ''}`}
        disabled={controlsDisabled || !activeBridge || seqBusy}
        onClick={() => handleRunDeckSequence(seq)}
        title={`${seq.label} · ${subtitle}`}
      >
        <span className="vc-pr-deck-tile-top">
          <span className="vc-pr-deck-tile-icon" aria-hidden="true">
            {renderDeckIcon(seq.icon, 18, 'sequence')}
          </span>
          <span className="vc-pr-deck-tile-badge">Rutina</span>
        </span>
        <span className="vc-pr-deck-tile-copy">
          <span className="vc-pr-deck-tile-label">
            {seqBusy ? 'Ejecutando…' : seq.label}
          </span>
          <span className="vc-pr-deck-tile-sub">{subtitle}</span>
        </span>
      </button>
    );
  };
  const telemetry = activeBridge?.telemetry;
  const inspectionSummary = useMemo(
    () => (activeInspection ? summarizeInspection(activeInspection.data) : null),
    [activeInspection],
  );

  const inkBreakdownEntries = useMemo(
    () => (telemetry?.inkBreakdown ? Object.entries(telemetry.inkBreakdown) : []),
    [telemetry?.inkBreakdown],
  );

  const hasJobCardData = Boolean(
    activeBridge &&
      (telemetry?.activeJobTitle ||
        telemetry?.detectedStatusText ||
        typeof telemetry?.progressPercent === 'number' ||
        typeof telemetry?.etaMinutes === 'number'),
  );

  const knownPrinterNamesForLog = useMemo(() => {
    const names = new Set<string>();
    bridges.forEach((b) => names.add(getPrinterDisplayName(b)));
    history.forEach((h) => {
      if (h.printerLabel) names.add(h.printerLabel);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [bridges, getPrinterDisplayName, history]);

  const filteredHistory = useMemo(() => {
    if (logPrinterFilter === 'ALL') return history;
    return history.filter((item) => item.printerLabel === logPrinterFilter);
  }, [history, logPrinterFilter]);

  return (
    <div className="vc-pr-root is-operations">
      <div className="vc-pr-deck">
        {/* Clean Glassmorphism Header */}
        <header className="vc-pr-topbar">
          <div className="vc-pr-topbar-status">
            <span className={`vc-pr-status-pill ${statusTone}`} role="status" aria-live="polite">
              <span className="vc-pr-status-dot" aria-hidden="true" />
              <span>{statusText}</span>
            </span>

            <span
              className={`vc-pr-source-badge is-web ${connectionState === 'subscribed' ? 'is-live' : ''}`}
              title={
                remoteCount > 0
                  ? `Panel web conectado · ${remoteCount} cliente(s) remotos activos en el canal`
                  : 'Panel web conectado por Realtime privado'
              }
            >
              <Monitor size={12} aria-hidden="true" />
              <span>Web · Realtime</span>
              {remoteCount > 1 && <small>+{remoteCount - 1} rem.</small>}
            </span>

            {activeBridge?.appVersion && activeBridge.appVersion !== '—' && (
              <span
                className={`vc-pr-mini-tag ${isLegacyBridgeVersion(activeBridge.appVersion) ? 'is-warn' : 'is-ok'}`}
                title={
                  isLegacyBridgeVersion(activeBridge.appVersion)
                    ? 'Puente en versión anterior a v2.3: actualiza para habilitar auditoría de PC'
                    : 'Versión del puente Windows activo'
                }
              >
                Puente v{activeBridge.appVersion}
              </span>
            )}

            {lastLatency && (
              <button
                type="button"
                className={`vc-pr-latency-pill ${getLatencyTone(lastLatency.rttMs)}`}
                disabled={controlsDisabled || sendingKey === 'ping'}
                onClick={() => void sendAction('ping')}
                title={`Latencia real ida y vuelta${lastLatency.printerName ? ` (${lastLatency.printerName})` : ''}${
                  lastLatency.processingMs !== undefined ? ` · Proceso PC: ${lastLatency.processingMs} ms` : ''
                } · Clic para medir de nuevo`}
              >
                <Activity size={12} aria-hidden="true" />
                <span>{formatLatencyLabel(lastLatency.rttMs, lastLatency.processingMs)}</span>
              </button>
            )}

            <button
              type="button"
              className="vc-pr-code-chip"
              onClick={() => setConnectModalOpen(true)}
              title="Preferencias locales, respaldo y descargas"
            >
              <Wrench size={14} aria-hidden="true" />
              <span>Ajustes</span>
            </button>

            {editingOperator ? (
              <form className="vc-pr-operator-form" onSubmit={handleSaveOperator}>
                <input
                  type="text"
                  className="vc-pr-operator-input"
                  value={operatorDraft}
                  onChange={(e) => setOperatorDraft(e.target.value)}
                  maxLength={36}
                  placeholder="Tu nombre"
                  aria-label="Nombre del operador actual"
                  autoFocus
                />
                <button type="submit" className="vc-pr-rename-save" aria-label="Guardar operador">
                  <Check size={13} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="vc-pr-rename-cancel"
                  onClick={() => setEditingOperator(false)}
                  aria-label="Cancelar edición de operador"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                className="vc-pr-operator-pill"
                onClick={() => {
                  setOperatorDraft(operatorName);
                  setEditingOperator(true);
                }}
                title="Cambiar operador activo para la bitácora"
              >
                <User size={13} aria-hidden="true" />
                <span>{operatorName}</span>
                <Edit3 size={11} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="vc-pr-topbar-actions">
            {(() => {
              const bridgeVer = activeBridge?.appVersion ? String(activeBridge.appVersion).replace(/^v/i, '') : '';
              const displayVer =
                latestBridgeTag && (!bridgeVer || compareSemverSimple(latestBridgeTag, bridgeVer) >= 0)
                  ? latestBridgeTag
                  : bridgeVer;
              const isBehind = Boolean(latestBridgeTag && bridgeVer && compareSemverSimple(latestBridgeTag, bridgeVer) > 0);
              return (
                <a
                  href={WINDOWS_INSTALLER_DOWNLOAD_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="vc-pr-version-pill"
                  title={
                    isBehind
                      ? `Hay actualización disponible v${latestBridgeTag} (esta PC corre v${bridgeVer}). Clic para descargar.`
                      : displayVer
                        ? `Última versión de Visual Corp Control v${displayVer}. Clic para descargar instalador Windows.`
                        : 'Descargar última versión de Visual Corp Control'
                  }
                >
                  <Download size={13} aria-hidden="true" />
                  <span>
                    {displayVer ? `Control v${displayVer}` : 'Descargar Control'}
                    {isBehind ? ' · Nueva' : ''}
                  </span>
                </a>
              );
            })()}

            <button
              type="button"
              className={`vc-pr-glass-btn ${voiceTtsEnabled ? 'is-active' : ''}`}
              onClick={toggleVoiceTts}
              aria-pressed={voiceTtsEnabled}
              title={voiceTtsEnabled ? 'Desactivar confirmación por voz (TTS)' : 'Activar confirmación por voz en español'}
            >
              {voiceTtsEnabled ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
              <span>{voiceTtsEnabled ? 'Voz ON' : 'Voz'}</span>
            </button>

            <button
              type="button"
              className="vc-pr-glass-btn"
              onClick={() => setTvModeOpen(true)}
              title="Abrir Modo TV / Pantalla de Taller (Atajo: T)"
            >
              <Tv size={15} aria-hidden="true" />
              <span>Modo TV</span>
            </button>

          </div>
        </header>

        {/* 4 Glassmorphism Tabs */}
        <nav className="vc-pr-tabs" role="tablist" aria-label="Secciones de control de impresoras">
          <button
            id="vc-pr-tab-mando"
            type="button"
            role="tab"
            aria-selected={activeTab === 'mando'}
            aria-controls="vc-pr-panel-mando"
            className={`vc-pr-tab-btn ${activeTab === 'mando' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('mando')}
          >
            <Gamepad2 size={15} aria-hidden="true" />
            <span>Mando</span>
            {anyActiveAlert && <span className="vc-pr-tab-dot is-danger" aria-label="Alerta activa" />}
          </button>

          <button
            id="vc-pr-tab-art-queue"
            type="button"
            role="tab"
            aria-selected={activeTab === 'art-queue'}
            aria-controls="vc-pr-panel-art-queue"
            className={`vc-pr-tab-btn ${activeTab === 'art-queue' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('art-queue')}
          >
            <FolderOpen size={15} aria-hidden="true" />
            <span>Cola de Artes</span>
          </button>

          <button
            id="vc-pr-tab-vista"
            type="button"
            role="tab"
            aria-selected={activeTab === 'vista'}
            aria-controls="vc-pr-panel-vista"
            className={`vc-pr-tab-btn ${activeTab === 'vista' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('vista')}
          >
            <Eye size={15} aria-hidden="true" />
            <span>Vista y Macros</span>
          </button>

          <button
            id="vc-pr-tab-telemetria"
            type="button"
            role="tab"
            aria-selected={activeTab === 'telemetria'}
            aria-controls="vc-pr-panel-telemetria"
            className={`vc-pr-tab-btn ${activeTab === 'telemetria' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('telemetria')}
          >
            <Cpu size={15} aria-hidden="true" />
            <span>Telemetría y Costos</span>
          </button>

          <button
            id="vc-pr-tab-mantenimiento"
            type="button"
            role="tab"
            aria-selected={activeTab === 'mantenimiento'}
            aria-controls="vc-pr-panel-mantenimiento"
            className={`vc-pr-tab-btn ${activeTab === 'mantenimiento' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('mantenimiento')}
          >
            <Wrench size={15} aria-hidden="true" />
            <span>Mantenimiento y Bitácora</span>
            {anyMaintenanceNeeded && <span className="vc-pr-tab-dot is-warn" aria-label="Mantenimiento sugerido" />}
          </button>
        </nav>

        {/* ====================================================================
            TAB 1: MANDO (Principal — ultra limpia y enfocada)
           ==================================================================== */}
        {activeTab === 'mando' && (
          <div
            id="vc-pr-panel-mando"
            className="vc-pr-tab-panel"
            role="tabpanel"
            aria-labelledby="vc-pr-tab-mando"
          >
            {configuredTriggers.length > 0 && (
              <section className="vc-pr-configured-trigger-panel" aria-label="Botones configurados para el programa">
                <div>
                  <strong>Triggers del programa</strong>
                  <small>Acciones configuradas para esta impresora y perfil.</small>
                </div>
                <div className="vc-pr-printers-head-actions">
                  {configuredTriggers.map((trigger) => {
                    const configuredLabel = typeof trigger.action_payload?.label === 'string'
                      ? trigger.action_payload.label
                      : trigger.trigger_key;
                    return (
                      <button
                        key={trigger.id}
                        type="button"
                        className="vc-pr-glass-btn"
                        disabled={controlsDisabled || sendingKey === `trigger:${trigger.id}` || !activeBridge}
                        onClick={() => runConfiguredTrigger(trigger)}
                        title={`${trigger.action_type}${trigger.requires_confirmation ? ' · requiere confirmación' : ''}`}
                      >
                        <Zap size={14} aria-hidden="true" />
                        <span>{configuredLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Compact Printer Selector */}
            <section className="vc-pr-printers-section" aria-label={`Impresoras conectadas en ${branchLabel}`}>
              <div className="vc-pr-printers-head">
                <div className="vc-pr-card-title-row">
                  <span className="vc-pr-card-icon" aria-hidden="true">
                    <Printer size={17} />
                  </span>
                  <div>
                    <h3>Impresoras conectadas</h3>
                    <small>
                      {bridges.length === 0
                        ? 'Compatible con LETOP, Galaxy, PrintExp y software Windows'
                        : `Controlando: ${activePrinterName}`}
                    </small>
                  </div>
                </div>

                {bridges.length >= 1 && (
                  <div className="vc-pr-printers-head-actions">
                    <button
                      type="button"
                      className="vc-pr-glass-btn"
                      disabled={controlsDisabled || sendingKey === 'ping' || !activeBridge}
                      onClick={() => void sendAction('ping', { targetPrinterId: activeBridge?.printerId })}
                      title="Verificar solo la impresora seleccionada"
                    >
                      <Send size={14} aria-hidden="true" />
                      <span>{sendingKey === 'ping' ? 'Verificando…' : 'Ping seleccionada'}</span>
                    </button>
                    <button
                      type="button"
                      className="vc-pr-glass-btn"
                      disabled={controlsDisabled || !canManageEvidence || e2eRunning || sendingKey !== null || !activeBridge}
                      onClick={() => void runE2ETest()}
                      title="Ejecuta Ping + Diagnóstico REA y verifica latencia y ventana objetivo"
                    >
                      <ShieldCheck size={14} aria-hidden="true" />
                      <span>{e2eRunning ? 'Probando E2E…' : 'Test E2E'}</span>
                    </button>
                    <button
                      type="button"
                      className="vc-pr-glass-btn"
                      disabled={controlsDisabled || sendingKey === 'hardware_audit' || !activeBridge}
                      onClick={() => void sendAction('hardware_audit', { targetPrinterId: activeBridge?.printerId })}
                      title="Audita CPU, RAM, GPU, placa madre, discos y red de esta PC Windows"
                    >
                      <Cpu size={14} aria-hidden="true" />
                      <span>{sendingKey === 'hardware_audit' ? 'Auditando PC…' : 'Auditar PC'}</span>
                    </button>
                    <button
                      type="button"
                      className="vc-pr-glass-btn"
                      onClick={() => {
                        const roomId = `vc-soporte-${Date.now().toString(36).slice(-5)}`;
                        const directorUrl = `https://vdo.ninja/?director=${roomId}`;
                        const pushUrl = `https://vdo.ninja/?push=${roomId}`;
                        try {
                          void navigator.clipboard.writeText(pushUrl);
                        } catch {
                          // Ignore clipboard denial
                        }
                        window.open(directorUrl, '_blank', 'noopener,noreferrer');
                        setFeedback({
                          tone: 'info',
                          text: `Sala VDO.Ninja abierta (${roomId}). Enlace para celular (?push) copiado al portapapeles.`,
                        });
                      }}
                      title="Abre una sala VDO.Ninja de soporte visual en vivo y copia el enlace para el celular del taller"
                    >
                      <Video size={14} aria-hidden="true" />
                      <span>Cámara en vivo</span>
                    </button>
                  </div>
                )}
              </div>

              {bridges.length >= 4 && (
                <div className="vc-pr-printer-search">
                  <Search size={14} className="vc-pr-printer-search-icon" aria-hidden="true" />
                  <input
                    type="search"
                    className="vc-pr-printer-search-input"
                    value={printerSearchQuery}
                    onChange={(event) => setPrinterSearchQuery(event.target.value)}
                    placeholder="Buscar impresora por nombre, PC o proceso…"
                    aria-label="Buscar impresora conectada"
                  />
                  {printerSearchQuery && (
                    <button
                      type="button"
                      className="vc-pr-icon-pill"
                      onClick={() => setPrinterSearchQuery('')}
                      aria-label="Limpiar búsqueda de impresoras"
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              {bridges.length === 0 ? (
                <div className="vc-pr-printers-empty">
                  <span>
                    Ninguna PC puente conectada en esta sucursal. Empareja una desde la pestaña{' '}
                    <strong> Equipos y dispositivos</strong>.
                  </span>
                </div>
              ) : filteredBridges.length === 0 ? (
                <div className="vc-pr-printers-empty">
                  <span>
                    Ninguna impresora coincide con «<strong>{printerSearchQuery}</strong>».
                  </span>
                </div>
              ) : (
                <div className="vc-pr-printers-grid" role="list">
                  {filteredBridges.map((bridge) => {
                    const isSelected = activeBridge?.printerId === bridge.printerId;
                    const isDefault = defaultPrinterId === bridge.printerId;
                    const isEditing = editingPrinterId === bridge.printerId;
                    const displayName = getPrinterDisplayName(bridge);
                    const bridgeAlert = getEffectiveAlert(bridge);
                    const deviceTel = bridge.deviceId ? fleetTelemetryByDeviceId?.[bridge.deviceId] : undefined;
                    const wDrive = deviceTel?.mountedDrives?.find((d) =>
                      String(d.letter || '').trim().toUpperCase().startsWith('W'),
                    );
                    const freshness = formatReadingFreshness(bridge.telemetry?.updatedAt || bridge.updatedAt, nowTickMs);
                    const rawPct = bridge.telemetry?.progressPercent;
                    const isPctReliable = bridge.telemetry?.progressReliable !== false;
                    const reliablePct =
                      isPctReliable && typeof rawPct === 'number' && Number.isFinite(rawPct) && rawPct >= 0 && rawPct <= 100
                        ? Math.round(rawPct)
                        : null;
                    const peSettings = bridge.telemetry?.printExpSettings;
                    const visibleJob = bridge.telemetry?.activeJobTitle?.trim() || '';

                    return (
                      <div
                        key={bridge.printerId}
                        role="listitem"
                        className={`vc-pr-printer-card ${isSelected ? 'is-selected' : ''} ${
                          bridge.uipiBlocked || bridgeAlert ? 'has-uipi' : ''
                        }`}
                      >
                        <div className="vc-pr-printer-card-top">
                          <button
                            type="button"
                            className="vc-pr-printer-select-btn"
                            onClick={() => handleSelectPrinter(bridge.printerId)}
                            aria-pressed={isSelected}
                          >
                            <span className="vc-pr-printer-name-row">
                              <span
                                className={`vc-pr-printer-dot ${
                                  bridgeAlert
                                    ? 'is-alert'
                                    : bridge.appRunning
                                      ? 'is-running'
                                      : 'is-idle'
                                }`}
                                aria-hidden="true"
                              />
                              <strong title={displayName}>{displayName}</strong>
                            </span>
                            <span className="vc-pr-printer-sub">
                              {bridge.machineName}
                              {bridge.appVersion ? ` · v${bridge.appVersion}` : ''}
                              {bridge.targetProcessName ? ` · ${bridge.targetProcessName}` : ''}
                            </span>
                          </button>

                          <div className="vc-pr-printer-card-actions">
                            <button
                              type="button"
                              className={`vc-pr-icon-pill ${isDefault ? 'is-starred' : ''}`}
                              onClick={() => handleSetDefaultPrinter(bridge.printerId)}
                              title={isDefault ? 'Impresora principal' : 'Marcar como impresora principal'}
                              aria-label={isDefault ? `${displayName} es principal` : `Marcar ${displayName} como principal`}
                            >
                              <Star size={13} fill={isDefault ? 'currentColor' : 'none'} aria-hidden="true" />
                              {isDefault && <span>Principal</span>}
                            </button>
                            <button
                              type="button"
                              className="vc-pr-icon-pill"
                              onClick={() => startRenamePrinter(bridge)}
                              title="Cambiar nombre de esta impresora"
                              aria-label={`Renombrar ${displayName}`}
                            >
                              <Edit3 size={13} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {isEditing ? (
                          <form
                            className="vc-pr-rename-form"
                            onSubmit={(event) => handleSaveRename(event, bridge)}
                          >
                            <input
                              type="text"
                              className="vc-pr-rename-input"
                              value={renameDraft}
                              onChange={(event) => setRenameDraft(event.target.value)}
                              placeholder="Ej. Galaxy 1.80m · UV Plana"
                              maxLength={48}
                              aria-label="Nuevo nombre de la impresora"
                              autoFocus
                            />
                            <button type="submit" className="vc-pr-rename-save">
                              <Check size={14} aria-hidden="true" />
                              <span>Guardar</span>
                            </button>
                            <button
                              type="button"
                              className="vc-pr-rename-cancel"
                              onClick={() => setEditingPrinterId(null)}
                              aria-label="Cancelar renombrado"
                            >
                              <X size={14} aria-hidden="true" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <div className="vc-pr-printer-job-box">
                              <div className="vc-pr-printer-job-row">
                                <span className="vc-pr-printer-job-name" title={visibleJob || 'Sin trabajo activo visible'}>
                                  {visibleJob || 'Sin trabajo activo visible'}
                                </span>
                                {reliablePct !== null && (
                                  <span className="vc-pr-mini-tag is-ok">{reliablePct}%</span>
                                )}
                              </div>
                              <div className="vc-pr-printer-meta-row">
                                <span className={`vc-pr-freshness ${freshness.stale ? 'is-stale' : ''}`}>
                                  <Clock size={11} aria-hidden="true" />
                                  {freshness.label}
                                </span>
                              </div>
                            </div>

                            <div className="vc-pr-printer-tags">
                              <span className={`vc-pr-mini-tag ${bridge.appRunning ? 'is-ok' : 'is-warn'}`}>
                                {bridge.appRunning ? 'App activa' : 'App cerrada'}
                              </span>
                              <span className="vc-pr-mini-tag">{BRIDGE_STATUS_LABELS[bridge.status]}</span>
                              {peSettings?.printSpeed?.value && (
                                <span className="vc-pr-mini-tag">Vel: {peSettings.printSpeed.value}</span>
                              )}
                              {peSettings?.printDirect?.value && (
                                <span className="vc-pr-mini-tag">Dir: {peSettings.printDirect.value}</span>
                              )}
                              {peSettings?.xMargin && (
                                <span className="vc-pr-mini-tag">
                                  X: {peSettings.xMargin.value} {peSettings.xMargin.unit}
                                </span>
                              )}
                              {deviceTel && (
                                <span className={`vc-pr-mini-tag ${wDrive ? 'is-ok' : 'is-warn'}`}>
                                  {wDrive ? 'W: Conectada' : 'W: Sin conectar'}
                                </span>
                              )}
                              {bridge.uipiBlocked && <span className="vc-pr-mini-tag is-danger">UIPI Admin</span>}
                              {bridgeAlert && <span className="vc-pr-mini-tag is-danger">Alerta</span>}
                            </div>

                            <div className="vc-pr-printer-quick-actions">
                              <button
                                type="button"
                                className="vc-pr-glass-btn vc-pr-btn-compact"
                                disabled={controlsDisabled || !canManageEvidence || sendingKey === 'capture_screenshot'}
                                onClick={() => {
                                  handleSelectPrinter(bridge.printerId);
                                  setActiveTab('vista');
                                  void sendAction('capture_screenshot', { targetPrinterId: bridge.printerId });
                                }}
                              >
                                <Eye size={13} aria-hidden="true" />
                                <span>Ver pantalla</span>
                              </button>
                              <button
                                type="button"
                                className="vc-pr-glass-btn vc-pr-btn-compact"
                                disabled={controlsDisabled || !canManageEvidence || sendingKey === 'bridge_diagnostics'}
                                onClick={() => {
                                  handleSelectPrinter(bridge.printerId);
                                  setActiveTab('mantenimiento');
                                  void sendAction('bridge_diagnostics', { targetPrinterId: bridge.printerId });
                                }}
                              >
                                <ShieldCheck size={13} aria-hidden="true" />
                                <span>Diagnosticar</span>
                              </button>
                              {deviceTel && !wDrive && (
                                <button
                                  type="button"
                                  className="vc-pr-glass-btn vc-pr-btn-compact"
                                  disabled={controlsDisabled || sendingKey === 'reconnect_cloud_shares'}
                                  onClick={() => {
                                    handleSelectPrinter(bridge.printerId);
                                    void sendAction('reconnect_cloud_shares', { targetPrinterId: bridge.printerId });
                                  }}
                                  title="Reconecta W: / discos aprobados de forma remota en esta PC"
                                >
                                  <FolderOpen size={13} aria-hidden="true" />
                                  <span>{sendingKey === 'reconnect_cloud_shares' ? 'Reconectando…' : 'Reconectar W:'}</span>
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {workshopAlerts.length > 0 && (
                <div className="vc-pr-workshop-alerts" role="region" aria-label="Avisos útiles del taller">
                  <div className="vc-pr-workshop-alerts-head">
                    <AlertTriangle size={15} aria-hidden="true" />
                    <strong>Avisos del taller ({workshopAlerts.length})</strong>
                    <span>Qué pasó y qué hacer en cada equipo</span>
                  </div>
                  <div className="vc-pr-workshop-alerts-list">
                    {workshopAlerts.map((item) => (
                      <div key={item.id} className={`vc-pr-workshop-alert-item is-${item.severity}`}>
                        <div className="vc-pr-workshop-alert-copy">
                          <strong>{item.printerName}</strong>
                          <p>{item.whatHappened}</p>
                          <small>Acción recomendada: {item.whatToDo}</small>
                        </div>
                        {item.actionType === 'network' && item.printerId && (
                          <div className="vc-pr-printer-quick-actions">
                            <button
                              type="button"
                              className="vc-pr-glass-btn vc-pr-btn-compact"
                              disabled={controlsDisabled || sendingKey === 'reconnect_cloud_shares'}
                              onClick={() => {
                                handleSelectPrinter(item.printerId!);
                                void sendAction('reconnect_cloud_shares', { targetPrinterId: item.printerId });
                              }}
                            >
                              Reconectar W: (1 clic)
                            </button>
                            {onOpenNetworkTab && (
                              <button type="button" className="vc-pr-glass-btn vc-pr-btn-compact" onClick={onOpenNetworkTab}>
                                Red y W:
                              </button>
                            )}
                          </div>
                        )}
                        {item.actionType === 'diagnose' && item.printerId && canManageEvidence && (
                          <button
                            type="button"
                            className="vc-pr-glass-btn vc-pr-btn-compact"
                            disabled={controlsDisabled}
                            onClick={() => {
                              handleSelectPrinter(item.printerId!);
                              setActiveTab('mantenimiento');
                              void sendAction('bridge_diagnostics', { targetPrinterId: item.printerId });
                            }}
                          >
                            Diagnosticar
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Watchdog Alert Banner (ONLY when activeAlert exists) */}
            {activeBridge && activeAlert && (
              <div
                className={`vc-pr-watchdog-banner is-${activeAlert.severity}`}
                role="alert"
                aria-live="polite"
              >
                <div className="vc-pr-watchdog-main">
                  <AlertTriangle size={20} aria-hidden="true" />
                  <div className="vc-pr-watchdog-copy">
                    <strong>
                      {activeAlert.title} · {activePrinterName}
                    </strong>
                    <span>{activeAlert.message}</span>
                    <small>Detectado a las {formatClock(activeAlert.detectedAt)}</small>
                  </div>
                </div>
                <button
                  type="button"
                  className="vc-pr-dismiss-alert-btn"
                  disabled={controlsDisabled || sendingKey === 'dismiss_alert'}
                  onClick={() => handleDismissAlert(activeBridge, activeAlert)}
                >
                  <X size={14} aria-hidden="true" />
                  <span>Descartar alerta</span>
                </button>
              </div>
            )}

            {/* UIPI Elevation Warning Banner (ONLY when uipiBlocked) */}
            {activeBridge?.uipiBlocked && (
              <div className="vc-pr-uipi-banner" role="alert">
                <ShieldAlert size={18} aria-hidden="true" />
                <span>
                  <strong>Permisos de Windows requeridos ({activePrinterName}):</strong> El programa de impresión corre
                  como Administrador — reinicia la app Impresoras en esa PC como Administrador.
                </span>
              </div>
            )}

            {/* Compact Current Job & Progress Card (only if data exists) */}
            {hasJobCardData && activeBridge && (
              <section className="vc-pr-job-compact" aria-label="Estado del trabajo actual">
                <div className="vc-pr-job-compact-top">
                  <div className="vc-pr-job-compact-info">
                    <span className="vc-pr-job-kicker">Trabajo en curso · {activePrinterName}</span>
                    <strong title={telemetry?.activeJobTitle || undefined}>
                      {telemetry?.activeJobTitle || telemetry?.detectedStatusText || BRIDGE_STATUS_LABELS[activeBridge.status]}
                    </strong>
                  </div>
                  <div className="vc-pr-job-compact-meta">
                    {typeof telemetry?.progressPercent === 'number' && (
                      <span className="vc-pr-job-pct">{Math.round(telemetry.progressPercent)}%</span>
                    )}
                    {typeof telemetry?.etaMinutes === 'number' && (
                      <span className="vc-pr-mini-tag">
                        <Clock size={11} aria-hidden="true" /> ~{Math.round(telemetry.etaMinutes)} min
                      </span>
                    )}
                    <button
                      type="button"
                      className="vc-pr-icon-pill"
                      disabled={controlsDisabled || sendingKey === 'focus_app'}
                      onClick={() => void sendAction('focus_app', { targetPrinterId: activeBridge.printerId })}
                      title="Traer ventana de impresión al frente"
                    >
                      <AppWindow size={13} aria-hidden="true" />
                      <span>Enfocar</span>
                    </button>
                  </div>
                </div>

                {typeof telemetry?.progressPercent === 'number' && (
                  <div className="vc-pr-progress-track" aria-label={`Progreso ${Math.round(telemetry.progressPercent)}%`}>
                    <div
                      className="vc-pr-progress-fill"
                      style={{ width: `${Math.max(2, Math.min(100, telemetry.progressPercent))}%` }}
                    />
                  </div>
                )}
              </section>
            )}

            {/* E2E Diagnostic Result Card */}
            {e2eReport && (
              <section className="vc-pr-e2e-card" aria-label="Resultado del Test E2E">
                <div className="vc-pr-e2e-head">
                  <div className="vc-pr-e2e-title">
                    <ShieldCheck size={17} aria-hidden="true" />
                    <div>
                      <strong>Test E2E · {e2eReport.printerName}</strong>
                      <small>
                        {e2eReport.machineName} · Puente v{e2eReport.appVersion} · {formatClock(e2eReport.ranAt)}
                      </small>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="vc-pr-icon-pill"
                    onClick={() => setE2eReport(null)}
                    aria-label="Cerrar diagnóstico E2E"
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                </div>
                <div className="vc-pr-e2e-grid">
                  <div className={`vc-pr-e2e-step ${e2eReport.pingOk ? 'is-ok' : 'is-err'}`}>
                    <span>1. Ping Realtime</span>
                    <b>{e2eReport.pingOk ? `OK (${formatLatencyLabel(e2eReport.pingLatencyMs ?? 0, e2eReport.pingProcessingMs)})` : 'Sin respuesta'}</b>
                    <small>{e2eReport.pingMessage}</small>
                  </div>
                  <div className={`vc-pr-e2e-step ${e2eReport.inspectOk ? 'is-ok' : 'is-err'}`}>
                    <span>2. Diagnóstico REA</span>
                    <b>{e2eReport.inspectOk ? (e2eReport.appRunning ? 'App detectada' : 'App cerrada') : 'Falló inspección'}</b>
                    <small>
                      {e2eReport.targetWindowTitle
                        ? `Ventana: ${e2eReport.targetWindowTitle}`
                        : e2eReport.inspectMessage}
                    </small>
                  </div>
                  <div className={`vc-pr-e2e-step ${!e2eReport.uipiBlocked && !e2eReport.legacyBridge ? 'is-ok' : 'is-warn'}`}>
                    <span>3. Compatibilidad PC</span>
                    <b>
                      {e2eReport.uipiBlocked
                        ? 'Bloqueo UIPI Admin'
                        : e2eReport.legacyBridge
                          ? `Versión antigua v${e2eReport.appVersion}`
                          : 'Compatible v2.3+'}
                    </b>
                    <small>
                      {e2eReport.uipiBlocked
                        ? 'Ejecuta el puente como Administrador.'
                        : e2eReport.legacyBridge
                          ? 'Actualiza el puente para habilitar Auditoría de PC y heartbeat.'
                          : 'Listo para control remoto y auditoría de hardware.'}
                    </small>
                  </div>
                </div>
              </section>
            )}

            {/* Legacy bridge v2.2.1 or earlier actionable hint */}
            {activeBridge && isLegacyBridgeVersion(activeBridge.appVersion) && (
              <div className="vc-pr-legacy-hint" role="note">
                <AlertTriangle size={16} aria-hidden="true" />
                <span>
                  <strong>Puente en versión v{activeBridge.appVersion}:</strong> algunas funciones nuevas como{' '}
                  <em>Auditar PC</em> o heartbeat automático requieren el puente Windows v2.3+.
                </span>
                <button type="button" className="vc-pr-glass-btn" onClick={() => setConnectModalOpen(true)}>
                  <Download size={13} aria-hidden="true" />
                  <span>Actualizar puente</span>
                </button>
              </div>
            )}

            {/* Live Feedback Banner */}
            {feedback && (
              <div className={`vc-pr-feedback-banner is-${feedback.tone}`} role="status" aria-live="polite">
                <div className="vc-pr-feedback-main">
                  {feedback.tone === 'ok' ? (
                    <CheckCircle2 size={16} aria-hidden="true" />
                  ) : feedback.tone === 'error' ? (
                    <XCircle size={16} aria-hidden="true" />
                  ) : (
                    <Activity size={16} aria-hidden="true" />
                  )}
                  <span>{feedback.text}</span>
                </div>
                <button
                  type="button"
                  className="vc-pr-icon-pill"
                  onClick={() => setFeedback(null)}
                  aria-label="Cerrar notificación"
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            )}

            {/* 3D Tactile Glassmorphism Control Buttons */}
            <div
              className="vc-pr-controls"
              role="group"
              aria-label={`Controles de impresora ${activePrinterName || 'seleccionada'}`}
            >
              <button
                type="button"
                className="vc-pr-duo-btn is-pause-resume"
                disabled={controlsDisabled || sendingKey === 'pause_resume'}
                onClick={() => {
                  setCancelCountdown(null);
                  void sendAction('pause_resume');
                }}
              >
                <span className="vc-pr-duo-btn-left">
                  <span className="vc-pr-duo-icon" aria-hidden="true">
                    <Pause size={22} strokeWidth={2.5} />
                    <Play size={22} fill="currentColor" strokeWidth={2.2} />
                  </span>
                  <span className="vc-pr-duo-copy">
                    <span className="vc-pr-duo-kicker">
                      {activeBridge ? `ACCIÓN PRINCIPAL · ${activePrinterName}` : 'ACCIÓN PRINCIPAL'}
                    </span>
                    <span className="vc-pr-duo-title">Pausar / Continuar</span>
                    <span className="vc-pr-duo-sub">
                      Pausa o reanuda el trabajo activo al instante
                    </span>
                  </span>
                </span>
                <span className="vc-pr-duo-badge">
                  {sendingKey === 'pause_resume' ? 'Enviando…' : 'Tocar'}
                </span>
              </button>

              <div className="vc-pr-secondary-row">
                <button
                  type="button"
                  className="vc-pr-duo-btn is-play"
                  disabled={controlsDisabled || sendingKey === 'play'}
                  onClick={() => {
                    setCancelCountdown(null);
                    void sendAction('play');
                  }}
                >
                  <span className="vc-pr-duo-btn-left">
                    <span className="vc-pr-duo-icon" aria-hidden="true">
                      <Play size={24} fill="currentColor" strokeWidth={2.2} />
                    </span>
                    <span className="vc-pr-duo-copy">
                      <span className="vc-pr-duo-title">Play / Imprimir</span>
                      <span className="vc-pr-duo-sub">Inicia la cola de impresión</span>
                    </span>
                  </span>
                </button>

                <div className="vc-pr-cancel-wrap">
                  <button
                    type="button"
                    className={`vc-pr-duo-btn is-cancel ${cancelCountdown !== null ? 'is-armed' : ''}`}
                    disabled={controlsDisabled || sendingKey === 'cancel'}
                    onClick={handleCancelClick}
                  >
                    <span className="vc-pr-duo-btn-left">
                      <span className="vc-pr-duo-icon" aria-hidden="true">
                        <XOctagon size={24} strokeWidth={2.4} />
                      </span>
                      <span className="vc-pr-duo-copy">
                        <span className="vc-pr-duo-title">
                          {cancelCountdown !== null
                            ? `Confirmar (${cancelCountdown}s)`
                            : 'Cancelar'}
                        </span>
                        <span className="vc-pr-duo-sub">
                          {cancelCountdown !== null
                            ? `Toca otra vez para cancelar en ${activePrinterName || 'la impresora'}`
                            : 'Confirmación segura en 2 pasos'}
                        </span>
                      </span>
                    </span>
                  </button>
                  {cancelCountdown !== null && (
                    <button
                      type="button"
                      className="vc-pr-cancel-disarm"
                      onClick={() => setCancelCountdown(null)}
                    >
                      Desarmar cancelación
                    </button>
                  )}
                </div>
              </div>
            </div>

            {hasPinnedDeckItems && (
              <section className="vc-pr-glass-card vc-pr-deck-card" aria-label="Botonera rápida y Rutinas">
                <div className="vc-pr-card-head">
                  <div className="vc-pr-card-title-row">
                    <span className="vc-pr-card-icon" aria-hidden="true">
                      <Sparkles size={18} />
                    </span>
                    <div>
                      <h3>Botonera rápida y Rutinas</h3>
                      <small>
                        {activePrinterName} · {pinnedCustomMacros.length + pinnedMacroSequences.length} accesos directos
                      </small>
                    </div>
                  </div>
                </div>

                <div className="vc-pr-deck-grid">
                  {pinnedCustomMacros.map((macro) => renderMacroDeckTile(macro, 'mando'))}
                  {pinnedMacroSequences.map((seq) => renderSequenceDeckTile(seq, 'mando'))}
                </div>

                {deckScreenshotPreviewOpen && activeScreenshot && (
                  <div className="vc-pr-deck-preview">
                    <div className="vc-pr-deck-preview-head">
                      <span>
                        Vista previa de captura · {formatClock(activeScreenshot.capturedAt)}
                      </span>
                      <div className="vc-pr-deck-preview-actions">
                        <button
                          type="button"
                          className="vc-pr-icon-pill"
                          onClick={() => setActiveTab('vista')}
                        >
                          <Monitor size={12} aria-hidden="true" />
                          <span>Abrir en Vista</span>
                        </button>
                        <button
                          type="button"
                          className="vc-pr-icon-pill"
                          onClick={() => setDeckScreenshotPreviewOpen(false)}
                          aria-label="Cerrar vista previa de captura"
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="vc-pr-screen-frame">
                      <img
                        src={activeScreenshot.dataUrl}
                        alt={`Captura de pantalla de ${activePrinterName}`}
                      />
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Minimal Quick Utility Bar (Wake Lock + MediaSession + Sound) */}
            <div className="vc-pr-quick-bar">
              <button
                type="button"
                className={`vc-pr-glass-btn ${wakeLockActive ? 'is-active' : ''}`}
                onClick={() => void toggleWakeLock()}
                aria-pressed={wakeLockActive}
              >
                <Sun size={14} aria-hidden="true" />
                <span>{wakeLockActive ? 'Pantalla activa' : 'Mantener pantalla'}</span>
              </button>
              <button
                type="button"
                className={`vc-pr-glass-btn ${mediaSessionEnabled ? 'is-active' : ''}`}
                onClick={() => void toggleMediaSession()}
                aria-pressed={mediaSessionEnabled}
              >
                <Headphones size={14} aria-hidden="true" />
                <span>{mediaSessionEnabled ? 'Bloqueo activo' : 'Control en bloqueo'}</span>
              </button>
              <button
                type="button"
                className={`vc-pr-glass-btn ${soundEnabled ? 'is-active' : ''}`}
                onClick={toggleSound}
                aria-pressed={soundEnabled}
              >
                {soundEnabled ? <Volume2 size={14} aria-hidden="true" /> : <VolumeX size={14} aria-hidden="true" />}
                <span>{soundEnabled ? 'Tonos ON' : 'Silencio'}</span>
              </button>
              <span className="vc-pr-shortcuts-hint" aria-hidden="true">
                Atajos: <kbd>Espacio</kbd> Pausa · <kbd>1-4</kbd> Pestañas · <kbd>T</kbd> TV · <kbd>Esc</kbd> Salir
              </span>
            </div>
          </div>
        )}

        {/* ====================================================================
            TAB 2: VISTA Y MACROS
           ==================================================================== */}
        {activeTab === 'vista' && (
          <div
            id="vc-pr-panel-vista"
            className="vc-pr-tab-panel"
            role="tabpanel"
            aria-labelledby="vc-pr-tab-vista"
          >
            <div className="vc-pr-vista-grid">
              {canManageEvidence && <section className="vc-pr-glass-card" aria-label="Captura de la ventana del RIP">
                <div className="vc-pr-card-head">
                  <div className="vc-pr-card-title-row">
                    <span className="vc-pr-card-icon" aria-hidden="true">
                      <Monitor size={18} />
                    </span>
                    <div>
                      <h3>Ventana del RIP</h3>
                      <small>
                        {activeBridge
                          ? `${activePrinterName}${activeScreenshot ? ` · ${formatClock(activeScreenshot.capturedAt)}` : ''}`
                          : 'Conecta una impresora para solicitar capturas'}
                      </small>
                    </div>
                  </div>
                  <div className="vc-pr-telemetry-actions">
                    <button
                      type="button"
                      className={`vc-pr-glass-btn ${autoCaptureLive ? 'is-active' : ''}`}
                      aria-pressed={autoCaptureLive}
                      disabled={controlsDisabled || !activeBridge || sendingKey !== null}
                      onClick={() => setAutoCaptureLive((prev) => !prev)}
                      title="Captura la ventana del RIP cada 8 segundos mientras permaneces en esta pestaña"
                    >
                      <RefreshCw
                        size={14}
                        className={autoCaptureLive ? 'vc-pr-spin-slow' : undefined}
                        aria-hidden="true"
                      />
                      <span>Auto-captura (8s)</span>
                    </button>
                    <button
                      type="button"
                      className="vc-pr-glass-btn is-active"
                      disabled={controlsDisabled || !activeBridge || sendingKey !== null || autoCaptureLive}
                      onClick={() => {
                        if (!activeBridge) return;
                        void sendAction('capture_screenshot', { targetPrinterId: activeBridge.printerId });
                      }}
                    >
                      <Camera size={14} aria-hidden="true" />
                      <span>{sendingKey === 'capture_screenshot' ? 'Capturando…' : 'Capturar ventana'}</span>
                    </button>
                  </div>
                </div>

                {activeScreenshot ? (
                  <div className="vc-pr-screen-frame">
                    <img
                      src={activeScreenshot.dataUrl}
                      alt={`Captura de pantalla de ${activePrinterName}`}
                    />
                    <div className="vc-pr-screen-meta">
                      <span>Capturada: {formatClock(activeScreenshot.capturedAt)}</span>
                      {activeScreenshot.width && activeScreenshot.height && (
                        <span>
                          {activeScreenshot.width} × {activeScreenshot.height} px
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="vc-pr-empty-media">
                    <Monitor size={24} aria-hidden="true" />
                    <p>
                      Pulsa <strong>Capturar ventana</strong> para ver una imagen del RIP de la impresora seleccionada.
                    </p>
                  </div>
                )}
              </section>}
              {canManageEvidence && (
                <BridgeDiagnosticsCard
                  printerName={activeBridge ? activePrinterName : undefined}
                  report={activeBridge ? diagnosticsByPrinter[activeBridge.printerId] : undefined}
                  busy={sendingKey === 'bridge_diagnostics'}
                  disabled={controlsDisabled || !activeBridge || sendingKey !== null}
                  onRequest={() => {
                    if (activeBridge) void sendAction('bridge_diagnostics', { targetPrinterId: activeBridge.printerId });
                  }}
                />
              )}

              {/* Optional Head Webcam */}
              <section className="vc-pr-glass-card" aria-label="Cámara del cabezal">
                <div className="vc-pr-card-head">
                  <div className="vc-pr-card-title-row">
                    <span className="vc-pr-card-icon" aria-hidden="true">
                      <Video size={18} />
                    </span>
                    <div>
                      <h3>Cámara del cabezal</h3>
                      <small>
                        {activeWebcamUrl ? 'Stream configurado' : 'Opcional · URL MJPEG o IP Cam local'}
                      </small>
                    </div>
                  </div>
                </div>

                {activeWebcamUrl && activeBridge && !webcamErrorByPrinter[activeBridge.printerId] ? (
                  <div className="vc-pr-screen-frame">
                    <img
                      src={activeWebcamUrl}
                      alt={`Cámara del cabezal de ${activePrinterName}`}
                      onError={() => {
                        setWebcamErrorByPrinter((prev) => ({
                          ...prev,
                          [activeBridge.printerId]: true,
                        }));
                      }}
                    />
                    <div className="vc-pr-screen-meta">
                      <span>Fuente: {activeWebcamUrl}</span>
                    </div>
                  </div>
                ) : (
                  <div className="vc-pr-empty-media">
                    <Video size={24} aria-hidden="true" />
                    <p>
                      {activeBridge && webcamErrorByPrinter[activeBridge.printerId]
                        ? 'No se pudo cargar la transmisión de cámara. Verifica que el dispositivo esté en la misma red local.'
                        : 'Si la PC reporta webcamUrl o tienes una cámara IP apuntando al cabezal, ingresa su URL abajo.'}
                    </p>
                  </div>
                )}

                {activeBridge && (
                  <form className="vc-pr-webcam-form" onSubmit={handleSaveWebcamUrl}>
                    <input
                      type="url"
                      className="vc-pr-rename-input"
                      value={webcamDraft}
                      onChange={(e) => setWebcamDraft(e.target.value)}
                      placeholder="http://192.168.1.50:8080/video"
                      aria-label="URL de cámara del cabezal"
                    />
                    <button type="submit" className="vc-pr-glass-btn">
                      Guardar URL
                    </button>
                  </form>
                )}
              </section>
            </div>

            {/* Custom Macros */}
            <section className="vc-pr-glass-card" aria-label="Macros personalizadas">
              <div className="vc-pr-card-head">
                <div className="vc-pr-card-title-row">
                  <span className="vc-pr-card-icon" aria-hidden="true">
                    <Zap size={18} />
                  </span>
                  <div>
                    <h3>Macros personalizadas</h3>
                    <small>
                      {activeBridge
                        ? `Atajos rápidos de ${activePrinterName}`
                        : 'Selecciona una impresora conectada'}
                    </small>
                  </div>
                </div>
              </div>

              {customMacros.length === 0 || !activeBridge ? (
                <p className="vc-pr-empty-history">
                  No hay macros personalizadas configuradas en {activePrinterName || 'esta impresora'}. Agrégalas desde
                  la app Windows Impresoras.
                </p>
              ) : (
                <div className="vc-pr-deck-grid">
                  {customMacros.map((macro) => renderMacroDeckTile(macro, 'vista'))}
                </div>
              )}
            </section>

            {/* Multi-Step Macro Sequences */}
            <section className="vc-pr-glass-card" aria-label="Secuencias multi-paso">
              <div className="vc-pr-card-head">
                <div className="vc-pr-card-title-row">
                  <span className="vc-pr-card-icon" aria-hidden="true">
                    <ListOrdered size={18} />
                  </span>
                  <div>
                    <h3>Secuencias multi-paso</h3>
                    <small>Rutinas encadenadas (ej. Limpieza + Test de inyectores)</small>
                  </div>
                </div>
              </div>

              {macroSequences.length === 0 || !activeBridge ? (
                <p className="vc-pr-empty-history">
                  Esta impresora aún no publica secuencias multi-paso (v2.1+).
                </p>
              ) : (
                <div className="vc-pr-deck-grid">
                  {macroSequences.map((seq) => renderSequenceDeckTile(seq, 'vista'))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* ====================================================================
            TAB 3: TELEMETRÍA Y COSTOS
           ==================================================================== */}
        {activeTab === 'telemetria' && (
          <div
            id="vc-pr-panel-telemetria"
            className="vc-pr-tab-panel"
            role="tabpanel"
            aria-labelledby="vc-pr-tab-telemetria"
          >
            {/* Ink + Progress + Production Metrics */}
            <section className="vc-pr-glass-card" aria-label="Telemetría de tinta y producción">
              <div className="vc-pr-card-head">
                <div className="vc-pr-card-title-row">
                  <span className="vc-pr-card-icon" aria-hidden="true">
                    <Droplets size={18} />
                  </span>
                  <div>
                    <h3>Tinta, progreso y metros</h3>
                    <small>
                      {activeBridge
                        ? `${activePrinterName}${telemetry?.updatedAt ? ` · act. ${formatClock(telemetry.updatedAt)}` : ''}`
                        : 'Conecta una PC puente para ver telemetría en vivo'}
                    </small>
                  </div>
                </div>
              </div>

              {/* 4-column adaptive metric grid */}
              <div className="vc-pr-telemetry-grid">
                <div className="vc-pr-meta-item">
                  <span>Progreso / ETA</span>
                  <b>
                    {typeof telemetry?.progressPercent === 'number'
                      ? `${Math.round(telemetry.progressPercent)}%${
                          typeof telemetry.etaMinutes === 'number' ? ` · ~${Math.round(telemetry.etaMinutes)}m` : ''
                        }`
                      : '—'}
                  </b>
                </div>
                <div className="vc-pr-meta-item">
                  <span>Metros hoy</span>
                  <b>
                    {typeof telemetry?.metersToday === 'number'
                      ? `${telemetry.metersToday.toFixed(2)} m²`
                      : '—'}
                  </b>
                </div>
                <div className="vc-pr-meta-item">
                  <span>Metros acumulados</span>
                  <b>
                    {typeof telemetry?.metersTotal === 'number'
                      ? `${telemetry.metersTotal.toFixed(1)} m²`
                      : '—'}
                  </b>
                </div>
                <div className="vc-pr-meta-item">
                  <span>Trabajo activo</span>
                  <b title={telemetry?.activeJobTitle || undefined}>
                    {telemetry?.activeJobTitle || (activeBridge ? 'Sin trabajo' : '—')}
                  </b>
                </div>
              </div>

              {typeof telemetry?.progressPercent === 'number' && (
                <div className="vc-pr-progress-track">
                  <div
                    className="vc-pr-progress-fill"
                    style={{ width: `${Math.max(2, Math.min(100, telemetry.progressPercent))}%` }}
                  />
                </div>
              )}

              {/* Ink Breakdown (C/M/Y/K/W) */}
              {inkBreakdownEntries.length > 0 && (
                <div className="vc-pr-ink-grid">
                  {inkBreakdownEntries.map(([channel, rawVal]) => {
                    const pct = parseInkPercent(rawVal);
                    const accent = getInkAccentClass(channel);
                    return (
                      <div key={channel} className={`vc-pr-ink-card ${accent}`}>
                        <div className="vc-pr-ink-head">
                          <span>{channel}</span>
                          <b>{rawVal}</b>
                        </div>
                        {pct !== null && (
                          <div className="vc-pr-ink-bar">
                            <div className="vc-pr-ink-bar-fill" style={{ width: `${pct}%` }} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Fallback / Additional readings chips */}
              {((telemetry?.inkReadings && telemetry.inkReadings.length > 0) ||
                (telemetry?.metersReadings && telemetry.metersReadings.length > 0)) && (
                <div className="vc-pr-readings-wrap">
                  {telemetry?.inkReadings && telemetry.inkReadings.length > 0 && (
                    <div className="vc-pr-readings-group">
                      <span className="vc-pr-readings-title">
                        <Droplets size={13} aria-hidden="true" />
                        <span>Lecturas de tinta</span>
                      </span>
                      <div className="vc-pr-readings-chips">
                        {telemetry.inkReadings.map((reading, index) => (
                          <span key={`${reading.label}-${index}`} className="vc-pr-reading-chip">
                            <small>{reading.label}</small>
                            <b>{reading.value}</b>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {telemetry?.metersReadings && telemetry.metersReadings.length > 0 && (
                    <div className="vc-pr-readings-group">
                      <span className="vc-pr-readings-title">
                        <Ruler size={13} aria-hidden="true" />
                        <span>Metros / Producción</span>
                      </span>
                      <div className="vc-pr-readings-chips">
                        {telemetry.metersReadings.map((reading, index) => (
                          <span key={`${reading.label}-${index}`} className="vc-pr-reading-chip">
                            <small>{reading.label}</small>
                            <b>{reading.value}</b>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {telemetry?.lastLogLine && (
                <div className="vc-pr-log-line" title={telemetry.lastLogLine}>
                  <Terminal size={13} aria-hidden="true" />
                  <code>{telemetry.lastLogLine}</code>
                </div>
              )}

              {lowStockAlerts.length > 0 && (
                <div className="vc-fleet-rip-alerts" style={{ marginTop: 12 }} role="status">
                  <strong style={{ fontSize: 12.5, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={14} aria-hidden="true" /> Stock bajo en rollos / tintas CMYK ({lowStockAlerts.length})
                  </strong>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {lowStockAlerts.map((low) => (
                      <span key={low.itemKey} style={{ fontSize: 11.5, padding: '3px 8px', borderRadius: 999, background: 'rgba(239,68,68,0.16)', color: '#fca5a5' }}>
                        {low.label}: {low.currentQty} {low.unit} (mín. {low.minThreshold})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Real Cost vs Quoted Calculator & Quick Roll Deduction */}
            <section className="vc-pr-glass-card" aria-label="Calculadora de costos y descuento de rollo">
              <div className="vc-pr-card-head">
                <div className="vc-pr-card-title-row">
                  <span className="vc-pr-card-icon" aria-hidden="true">
                    <DollarSign size={18} />
                  </span>
                  <div>
                    <h3>Costos reales y descuento de rollo</h3>
                    <small>Compara costo real (material + tinta) vs. cotizado por orden</small>
                  </div>
                </div>
                <button
                  type="button"
                  className={`vc-pr-glass-btn ${editingPrices ? 'is-active' : ''}`}
                  onClick={() => setEditingPrices((v) => !v)}
                >
                  <Edit3 size={14} aria-hidden="true" />
                  <span>{editingPrices ? 'Ocultar tarifas' : 'Editar $/m²'}</span>
                </button>
              </div>

              {editingPrices && (
                <div className="vc-pr-prices-editor">
                  {(['lona', 'vinil', 'microperforado', 'dtf'] as MaterialKey[]).map((mat) => (
                    <label key={mat} className="vc-pr-field">
                      <span>{MATERIAL_LABELS[mat]} ($/m²)</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={rollPrices[mat]}
                        onChange={(e) => updateRollPrice(mat, e.target.value)}
                      />
                    </label>
                  ))}
                  <label className="vc-pr-field">
                    <span>Tinta est. ($/m²)</span>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={rollPrices.inkPerM2}
                      onChange={(e) => updateRollPrice('inkPerM2', e.target.value)}
                    />
                  </label>
                </div>
              )}

              <form className="vc-pr-calc-form" onSubmit={handleRegisterRollConsumption}>
                <div className="vc-pr-calc-inputs">
                  <label className="vc-pr-field">
                    <span>Material</span>
                    <select
                      value={calcMaterial}
                      onChange={(e) => setCalcMaterial(e.target.value as MaterialKey)}
                    >
                      {(['lona', 'vinil', 'microperforado', 'dtf'] as MaterialKey[]).map((mat) => (
                        <option key={mat} value={mat}>
                          {MATERIAL_LABELS[mat]} ({formatMoney(rollPrices[mat])}/m²)
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="vc-pr-field">
                    <span>Área impresa (m²)</span>
                    <div className="vc-pr-field-inline">
                      <input
                        type="number"
                        step="0.05"
                        min="0"
                        value={calcAreaM2}
                        onChange={(e) => setCalcAreaM2(e.target.value)}
                      />
                      {typeof telemetry?.metersToday === 'number' && telemetry.metersToday > 0 && (
                        <button
                          type="button"
                          className="vc-pr-icon-pill"
                          onClick={() => setCalcAreaM2(telemetry.metersToday!.toFixed(2))}
                          title="Usar metros reportados hoy por la impresora"
                        >
                          Hoy
                        </button>
                      )}
                    </div>
                  </label>

                  <label className="vc-pr-field">
                    <span>Precio cotizado ($)</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={calcQuotedPrice}
                      onChange={(e) => setCalcQuotedPrice(e.target.value)}
                    />
                  </label>

                  <label className="vc-pr-field">
                    <span>Orden / Cliente</span>
                    <input
                      type="text"
                      value={calcOrderRef}
                      onChange={(e) => setCalcOrderRef(e.target.value)}
                      placeholder="Ej. OP-1042 · Banner"
                      maxLength={48}
                    />
                  </label>
                </div>

                <div className="vc-pr-calc-summary">
                  <div className="vc-pr-meta-item">
                    <span>Material</span>
                    <b>{formatMoney(materialCost)}</b>
                  </div>
                  <div className="vc-pr-meta-item">
                    <span>Tinta est.</span>
                    <b>{formatMoney(inkCost)}</b>
                  </div>
                  <div className="vc-pr-meta-item">
                    <span>Costo real</span>
                    <b>{formatMoney(totalRealCost)}</b>
                  </div>
                  <div className={`vc-pr-meta-item ${realProfit >= 0 ? 'is-profit-pos' : 'is-profit-neg'}`}>
                    <span>Rentabilidad real</span>
                    <b>
                      {formatMoney(realProfit)} ({realMarginPct.toFixed(0)}%)
                    </b>
                  </div>
                </div>

                <div className="vc-pr-calc-actions">
                  <button type="submit" className="vc-pr-glass-btn is-active">
                    <Check size={14} aria-hidden="true" />
                    <span>Registrar descuento de rollo</span>
                  </button>
                  {rollLog.length > 0 && (
                    <>
                      <button type="button" className="vc-pr-glass-btn" onClick={handleExportRollCsv}>
                        <Download size={14} aria-hidden="true" />
                        <span>Exportar CSV</span>
                      </button>
                      <button type="button" className="vc-pr-glass-btn" onClick={() => void handleCopyRollSummary()}>
                        {copiedKey === 'roll' ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedKey === 'roll' ? 'Copiado' : 'Copiar resumen'}</span>
                      </button>
                      <button
                        type="button"
                        className="vc-pr-glass-btn"
                        onClick={() => setRollLog([])}
                        title="Limpiar registro de consumos"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </form>

              {rollLog.length > 0 && (
                <div className="vc-pr-table-wrap">
                  <table className="vc-pr-table">
                    <thead>
                      <tr>
                        <th>Hora</th>
                        <th>Orden</th>
                        <th>Material</th>
                        <th>m²</th>
                        <th>Costo real</th>
                        <th>Cotizado</th>
                        <th>Margen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rollLog.map((row) => (
                        <tr key={row.id}>
                          <td>{formatClock(row.createdAt)}</td>
                          <td>
                            <strong>{row.orderRef}</strong>
                            <small>{row.printerName} · {row.operatorName}</small>
                          </td>
                          <td>{MATERIAL_LABELS[row.material]}</td>
                          <td>{row.areaM2.toFixed(2)}</td>
                          <td>{formatMoney(row.totalCost)}</td>
                          <td>{formatMoney(row.quotedPrice)}</td>
                          <td className={row.profit >= 0 ? 'is-pos' : 'is-neg'}>
                            {formatMoney(row.profit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Collapsible REA Inspector */}
            {canManageEvidence && <section className="vc-pr-glass-card" aria-label="Inspector REA">
              <div className="vc-pr-card-head">
                <div className="vc-pr-card-title-row">
                  <span className="vc-pr-card-icon" aria-hidden="true">
                    <Terminal size={18} />
                  </span>
                  <div>
                    <h3>Inspector REA</h3>
                    <small>Dimensiones de la ventana y controles Win32 del RIP</small>
                  </div>
                </div>
                <div className="vc-pr-telemetry-actions">
                  <button
                    type="button"
                    className="vc-pr-glass-btn"
                    disabled={controlsDisabled || !activeBridge || sendingKey !== null}
                    onClick={() => {
                      if (!activeBridge) return;
                      void sendAction('inspect_app', { targetPrinterId: activeBridge.printerId });
                    }}
                  >
                    <Terminal size={14} aria-hidden="true" />
                    <span>{sendingKey === 'inspect_app' ? 'Inspeccionando…' : 'Solicitar diagnóstico REA'}</span>
                  </button>
                  {activeInspection && (
                    <button
                      type="button"
                      className="vc-pr-glass-btn"
                      onClick={() => setReaExpanded((v) => !v)}
                      aria-expanded={reaExpanded}
                    >
                      {reaExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      <span>{reaExpanded ? 'Ocultar' : 'Mostrar'}</span>
                    </button>
                  )}
                </div>
              </div>

              {activeInspection && inspectionSummary && reaExpanded && (
                <div className="vc-pr-inspection-box">
                  <div className="vc-pr-inspection-head">
                    <div>
                      <strong>Diagnóstico REA · {formatClock(activeInspection.receivedAt)}</strong>
                      <small>{activeInspection.message}</small>
                    </div>
                  </div>
                  {inspectionSummary.highlights.length > 0 && (
                    <div className="vc-pr-readings-chips">
                      {inspectionSummary.highlights.map((item) => (
                        <span key={item.label} className="vc-pr-reading-chip">
                          <small>{item.label}</small>
                          <b>{item.value}</b>
                        </span>
                      ))}
                    </div>
                  )}
                  <pre className="vc-pr-inspection-pre">{inspectionSummary.rawText}</pre>
                </div>
              )}
            </section>}
          </div>
        )}

        {/* ====================================================================
            TAB 4: MANTENIMIENTO Y BITÁCORA
           ==================================================================== */}
        {activeTab === 'mantenimiento' && (
          <div
            id="vc-pr-panel-mantenimiento"
            className="vc-pr-tab-panel"
            role="tabpanel"
            aria-labelledby="vc-pr-tab-mantenimiento"
          >
            {/* Machine Health Cards */}
            <section className="vc-pr-glass-card" aria-label="Salud y mantenimiento por impresora">
              <div className="vc-pr-card-head">
                <div className="vc-pr-card-title-row">
                  <span className="vc-pr-card-icon" aria-hidden="true">
                    <Wrench size={18} />
                  </span>
                  <div>
                    <h3>Salud de máquinas y mantenimiento preventivo</h3>
                    <small>Horas activas, metros acumulados y limpieza de cabezales</small>
                  </div>
                </div>
              </div>

              {sortedBridges.length === 0 ? (
                <p className="vc-pr-empty-history">
                  No hay impresoras conectadas en la sucursal {branchLabel}.
                </p>
              ) : (
                <div className="vc-pr-health-grid">
                  {sortedBridges.map((bridge) => {
                    const name = getPrinterDisplayName(bridge);
                    const tel = bridge.telemetry;
                    const needsMaint = Boolean(tel?.needsMaintenance);
                    return (
                      <article
                        key={bridge.printerId}
                        className={`vc-pr-health-card ${needsMaint ? 'needs-maint' : ''}`}
                      >
                        <div className="vc-pr-health-head">
                          <div>
                            <h4>{name}</h4>
                            <small>
                              {bridge.machineName} · v{bridge.appVersion}
                            </small>
                          </div>
                          {needsMaint ? (
                            <span className="vc-pr-mini-tag is-warn">Limpieza recomendada</span>
                          ) : (
                            <span className="vc-pr-mini-tag is-ok">Saludable</span>
                          )}
                        </div>

                        <div className="vc-pr-bridge-meta">
                          <div className="vc-pr-meta-item">
                            <span>Horas hoy</span>
                            <b>
                              {typeof tel?.hoursActiveToday === 'number'
                                ? `${tel.hoursActiveToday.toFixed(1)} h`
                                : '—'}
                            </b>
                          </div>
                          <div className="vc-pr-meta-item">
                            <span>Metros acum.</span>
                            <b>
                              {typeof tel?.metersTotal === 'number'
                                ? `${tel.metersTotal.toFixed(1)} m²`
                                : '—'}
                            </b>
                          </div>
                          <div className="vc-pr-meta-item">
                            <span>Última limpieza</span>
                            <b>{formatShortDate(tel?.lastCleaningAt)}</b>
                          </div>
                          <div className="vc-pr-meta-item">
                            <span>Inactividad</span>
                            <b>
                              {typeof tel?.idleMinutesSincePrint === 'number'
                                ? `${Math.round(tel.idleMinutesSincePrint)} min`
                                : '—'}
                            </b>
                          </div>
                        </div>

                        <div className="vc-pr-calibration-row">
                          <span className={`vc-pr-cal-chip ${bridge.calibrated.pause_resume ? 'is-ready' : 'is-missing'}`}>
                            {bridge.calibrated.pause_resume ? '✓' : '•'} Pausa
                          </span>
                          <span className={`vc-pr-cal-chip ${bridge.calibrated.play ? 'is-ready' : 'is-missing'}`}>
                            {bridge.calibrated.play ? '✓' : '•'} Play
                          </span>
                          <span className={`vc-pr-cal-chip ${bridge.calibrated.cancel ? 'is-ready' : 'is-missing'}`}>
                            {bridge.calibrated.cancel ? '✓' : '•'} Cancelar
                          </span>
                        </div>

                        <div className="vc-pr-health-actions">
                          <button
                            type="button"
                            className={`vc-pr-glass-btn ${needsMaint ? 'is-active' : ''}`}
                            disabled={controlsDisabled || sendingKey === 'run_maintenance'}
                            onClick={() =>
                              void sendAction('run_maintenance', { targetPrinterId: bridge.printerId })
                            }
                          >
                            <Sparkles size={14} aria-hidden="true" />
                            <span>Ejecutar limpieza preventiva</span>
                          </button>
                          <button
                            type="button"
                            className="vc-pr-glass-btn"
                            disabled={controlsDisabled || sendingKey === 'ping'}
                            onClick={() => void sendAction('ping', { targetPrinterId: bridge.printerId })}
                          >
                            <Send size={14} aria-hidden="true" />
                            <span>Ping</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Multi-Operator Log */}
            <section className="vc-pr-glass-card" aria-label="Bitácora multi-operador">
              <div className="vc-pr-card-head">
                <div className="vc-pr-card-title-row">
                  <span className="vc-pr-card-icon" aria-hidden="true">
                    {connectionState === 'subscribed' ? <Wifi size={18} /> : <WifiOff size={18} />}
                  </span>
                  <div>
                    <h3>Bitácora multi-operador</h3>
                    <small>
                      {filteredHistory.length} eventos registrados · {remoteCount > 0 ? `${remoteCount} controles activos` : 'Sesión local'}
                    </small>
                  </div>
                </div>

                <div className="vc-pr-telemetry-actions">
                  <select
                    className="vc-pr-filter-select"
                    value={logPrinterFilter}
                    onChange={(e) => setLogPrinterFilter(e.target.value)}
                    aria-label="Filtrar bitácora por impresora"
                  >
                    <option value="ALL">Todas las impresoras</option>
                    {knownPrinterNamesForLog.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="vc-pr-glass-btn"
                    disabled={filteredHistory.length === 0}
                    onClick={() => void handleCopyOperatorLog()}
                  >
                    {copiedKey === 'log' ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedKey === 'log' ? 'Copiado' : 'Copiar'}</span>
                  </button>

                  <button
                    type="button"
                    className="vc-pr-glass-btn"
                    disabled={history.length === 0}
                    onClick={() => setHistory([])}
                    title="Limpiar bitácora"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Limpiar</span>
                  </button>
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <p className="vc-pr-empty-history">
                  <History size={14} aria-hidden="true" /> Sin eventos en la bitácora todavía.
                </p>
              ) : (
                <ul className="vc-pr-history-list">
                  {filteredHistory.map((item) => {
                    const isAndroid = isAndroidCommandSource(item.source);
                    const hasLegacyFailure =
                      (item.status === 'error' || item.status === 'timeout') &&
                      isLegacyActionError(item.message, activeBridge?.appVersion);
                    return (
                      <li key={item.id} className="vc-pr-history-item">
                        <div className="vc-pr-history-left">
                          <div className="vc-pr-history-title-row">
                            <span className={`vc-pr-source-badge ${isAndroid ? 'is-android' : 'is-web'}`}>
                              {isAndroid ? (
                                <Smartphone size={11} aria-hidden="true" />
                              ) : (
                                <Monitor size={11} aria-hidden="true" />
                              )}
                              <span>{isAndroid ? 'Android' : 'Web'}</span>
                            </span>
                            <span className="vc-pr-operator-tag">{item.operatorName || 'Operador'}</span>
                            <strong>
                              {item.actionLabel || (item.macroLabel ? `Macro: ${item.macroLabel}` : ACTION_LABELS[item.action])}
                              {item.printerLabel ? ` · ${item.printerLabel}` : ''}
                            </strong>
                          </div>
                          <small>{item.message}</small>
                          {hasLegacyFailure && (
                            <div className="vc-pr-history-legacy-help">
                              <span>Puente v2.2.1 o anterior sin soporte para esta acción.</span>
                              <button type="button" onClick={() => setConnectModalOpen(true)}>
                                Ver actualización
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="vc-pr-history-right">
                          {typeof item.latencyMs === 'number' && (
                            <span
                              className={`vc-pr-latency-tag ${getLatencyTone(item.latencyMs)}`}
                              title={
                                item.processingMs !== undefined
                                  ? `Ida y vuelta: ${item.latencyMs} ms · Proceso Windows: ${item.processingMs} ms`
                                  : `Ida y vuelta: ${item.latencyMs} ms`
                              }
                            >
                              {formatLatencyLabel(item.latencyMs, item.processingMs)}
                            </span>
                          )}
                          <span className="vc-pr-history-time">{formatClock(item.executedAt || item.sentAt)}</span>
                          <span className={`vc-pr-history-badge is-${item.status}`}>
                            {item.status === 'ok'
                              ? 'OK'
                              : item.status === 'error'
                                ? 'Error'
                                : item.status === 'timeout'
                                  ? 'Sin resp.'
                                  : 'Enviando'}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}

        {activeTab === 'art-queue' && (
          <div
            id="vc-pr-panel-art-queue"
            className="vc-pr-tab-panel"
            role="tabpanel"
            aria-labelledby="vc-pr-tab-art-queue"
          >
            <Suspense fallback={<div className="vc-pr-loading">Cargando cola de artes…</div>}>
              <ArtQueuePanel organizationId={organizationId} branchId={branchId} userId={user?.id} />
            </Suspense>
          </div>
        )}

        <footer className="vc-pr-author-credit">
          <span>
            Desarrollado por Esteban Nicola ·{' '}
            <a href="https://estebanico.com" target="_blank" rel="noopener noreferrer">
              estebanico.com
            </a>
          </span>
        </footer>
      </div>

      {/* ====================================================================
          MODO TV / PANTALLA DE TALLER (KIOSCO)
         ==================================================================== */}
      {tvModeOpen && (
        <div className="vc-pr-tv-overlay" role="dialog" aria-modal="true" aria-label="Modo TV Pantalla de Taller">
          <header className="vc-pr-tv-header">
            <div className="vc-pr-tv-brand">
              <span className="vc-pr-status-pill is-online">
                <span className="vc-pr-status-dot" aria-hidden="true" />
                <span>TALLER EN VIVO · {tvStats.total} {tvStats.total === 1 ? 'MÁQUINA EN LÍNEA' : 'MÁQUINAS EN LÍNEA'}</span>
              </span>
              <span className="vc-pr-tv-room">Sucursal {branchLabel}</span>
              <div className="vc-pr-tv-summary-chips" aria-label="Resumen global del taller">
                {tvStats.total > 0 && (
                  <>
                    <span className="vc-pr-mini-tag is-ok">{tvStats.green} OK</span>
                    {tvStats.yellow > 0 && <span className="vc-pr-mini-tag is-warn">{tvStats.yellow} Espera</span>}
                    {tvStats.red > 0 && <span className="vc-pr-mini-tag is-danger">{tvStats.red} Alerta</span>}
                    {tvStats.totalMetersToday > 0 && (
                      <span className="vc-pr-mini-tag">{tvStats.totalMetersToday.toFixed(1)} m² hoy</span>
                    )}
                  </>
                )}
                <span className={`vc-pr-mini-tag ${openSupportTicketsCount > 0 ? 'is-danger' : 'is-ok'}`}>
                  <LifeBuoy size={12} aria-hidden="true" />
                  <span>
                    {openSupportTicketsCount > 0
                      ? `Soporte TI: ${openSupportTicketsCount} ${openSupportTicketsCount === 1 ? 'abierto' : 'abiertos'}`
                      : 'Soporte TI: 0 abiertos'}
                  </span>
                </span>
              </div>
            </div>

            <div className="vc-pr-tv-right">
              <LiveClock className="vc-pr-tv-clock" />
              <button
                type="button"
                className="vc-pr-tv-exit-btn"
                onClick={() => void toggleTvFullscreen()}
                aria-label={isTvFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
              >
                {isTvFullscreen ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
                <span>{isTvFullscreen ? 'Ventana normal' : 'Pantalla completa'}</span>
              </button>
              <button
                type="button"
                className="vc-pr-tv-exit-btn"
                onClick={() => {
                  if (document.fullscreenElement) {
                    void document.exitFullscreen().catch(() => undefined);
                  }
                  setTvModeOpen(false);
                }}
              >
                <X size={16} aria-hidden="true" />
                <span>Salir de Modo TV</span>
              </button>
            </div>
          </header>

          {sortedBridges.length === 0 ? (
            <div className="vc-pr-tv-empty">
              <Tv size={42} aria-hidden="true" />
              <h2>Esperando equipos conectados…</h2>
              <p>Sucursal activa: <code>{branchLabel}</code></p>
            </div>
          ) : (
            <div className="vc-pr-tv-grid">
              {sortedBridges.map((bridge) => {
                const displayName = getPrinterDisplayName(bridge);
                const alert = getEffectiveAlert(bridge);
                const light = getTrafficLight(bridge, alert);
                const tel = bridge.telemetry;
                const progress = typeof tel?.progressPercent === 'number' ? Math.round(tel.progressPercent) : null;
                const hostHealth = bridge.deviceId ? fleetHealthByDeviceId?.[bridge.deviceId] : undefined;
                const healthMeta = hostHealth ? FLEET_HEALTH_META[hostHealth.healthGrade] : null;
                const lastCleaningLabel = tel?.lastCleaningAt
                  ? formatClock(tel.lastCleaningAt)
                  : 'Sin registro';

                return (
                  <article key={bridge.printerId} className={`vc-pr-tv-card is-${light.tone}`}>
                    <div className="vc-pr-tv-card-top">
                      <div className="vc-pr-tv-light-row">
                        <span className={`vc-pr-tv-semaphore is-${light.tone}`} aria-hidden="true" />
                        <div>
                          <h3>{displayName}</h3>
                          <small>{bridge.machineName}{bridge.targetProcessName ? ` · ${bridge.targetProcessName}` : ''}</small>
                        </div>
                      </div>
                      <div className="vc-pr-tv-card-badges">
                        {healthMeta && hostHealth && (
                          <span className={`vc-pr-tv-health-pill ${healthMeta.className}`}>
                            <Cpu size={12} aria-hidden="true" />
                            <span>{healthMeta.label} · {hostHealth.overallScore}</span>
                          </span>
                        )}
                        <span className={`vc-pr-tv-badge is-${light.tone}`}>{light.label}</span>
                      </div>
                    </div>

                    {(alert || bridge.uipiBlocked) && (
                      <div className="vc-pr-tv-alert">
                        <AlertTriangle size={16} aria-hidden="true" />
                        <span>
                          {alert
                            ? `${alert.title}: ${alert.message}`
                            : 'Popup o ventana administrativa bloqueando el control UIPI'}
                        </span>
                      </div>
                    )}

                    <div className="vc-pr-tv-job">
                      <span>Trabajo en curso</span>
                      <strong>{tel?.activeJobTitle || 'Sin trabajo activo'}</strong>
                    </div>

                    <div className="vc-pr-tv-progress-block">
                      <div className="vc-pr-tv-progress-labels">
                        <span>Progreso</span>
                        <strong>
                          {progress !== null ? `${progress}%` : '—'}
                          {typeof tel?.etaMinutes === 'number' ? ` · ~${Math.round(tel.etaMinutes)} min` : ''}
                        </strong>
                      </div>
                      <div className="vc-pr-progress-track is-large">
                        <div
                          className={`vc-pr-progress-fill is-${light.tone}`}
                          style={{ width: `${progress !== null ? Math.max(3, progress) : 0}%` }}
                        />
                      </div>
                    </div>

                    <div className="vc-pr-tv-stats is-triple">
                      <div className="vc-pr-meta-item">
                        <span>Metros hoy</span>
                        <b>{typeof tel?.metersToday === 'number' ? `${tel.metersToday.toFixed(2)} m²` : '—'}</b>
                      </div>
                      <div className="vc-pr-meta-item">
                        <span>Horas hoy</span>
                        <b>{typeof tel?.hoursActiveToday === 'number' ? `${tel.hoursActiveToday.toFixed(1)} h` : '—'}</b>
                      </div>
                      <div className={`vc-pr-meta-item ${tel?.needsMaintenance ? 'is-maint-warn' : ''}`}>
                        <span>Últ. mantenimiento</span>
                        <b>{tel?.needsMaintenance ? 'Limpieza requerida' : lastCleaningLabel}</b>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <section className="vc-pr-tv-footer-strip" aria-label="Actividad y Cola de Taller">
            <div className="vc-pr-tv-footer-col">
              <div className="vc-pr-tv-footer-head">
                <Activity size={15} aria-hidden="true" />
                <h4>Actividad y eventos en vivo</h4>
              </div>
              {history.length === 0 ? (
                <p className="vc-pr-tv-footer-empty">Sin eventos recientes en esta sesión.</p>
              ) : (
                <ul className="vc-pr-tv-footer-list">
                  {history.slice(0, 4).map((item) => (
                    <li key={item.id}>
                      <span className={`vc-pr-tv-event-dot is-${item.status}`} aria-hidden="true" />
                      <span className="vc-pr-tv-event-main">
                        <strong>{item.printerLabel || 'Taller'}</strong> · {item.actionLabel || ACTION_LABELS[item.action]}
                      </span>
                      <span className="vc-pr-tv-event-time">{formatClock(item.executedAt || item.sentAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="vc-pr-tv-footer-col">
              <div className="vc-pr-tv-footer-head">
                <ListOrdered size={15} aria-hidden="true" />
                <h4>Actividad y Cola de Taller</h4>
              </div>
              {effectiveWorkshopQueue.length === 0 ? (
                <p className="vc-pr-tv-footer-empty">No hay órdenes recientes registradas para esta sucursal.</p>
              ) : (
                <ul className="vc-pr-tv-footer-list">
                  {effectiveWorkshopQueue.slice(0, 4).map((order) => (
                    <li key={order.id}>
                      <span className="vc-pr-tv-order-code">{order.code}</span>
                      <span className="vc-pr-tv-event-main">{order.title}</span>
                      <span className={`vc-pr-tv-order-status is-${order.status}`}>
                        {PRODUCTION_ORDER_STATUS_LABELS[order.status] ?? order.status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ====================================================================
          PAIRING, SETTINGS & DOWNLOADS MODAL
         ==================================================================== */}
      <AlertDialog
        open={Boolean(triggerConfirmation)}
        onOpenChange={(open) => { if (!open) setTriggerConfirmation(null); }}
        title="Confirmar botón de impresora"
        description={triggerConfirmation
          ? `Se enviará «${typeof triggerConfirmation.action_payload?.label === 'string' ? triggerConfirmation.action_payload.label : triggerConfirmation.trigger_key}» a ${activePrinterName || 'la impresora seleccionada'}.`
          : undefined}
        tone="warning"
        confirmLabel="Ejecutar trigger"
        cancelLabel="Volver"
        onConfirm={() => {
          if (triggerConfirmation) runConfiguredTrigger(triggerConfirmation, true);
        }}
      />

      <AlertDialog
        open={Boolean(pendingDeckConfirmation)}
        onOpenChange={(open) => { if (!open) setPendingDeckConfirmation(null); }}
        title="Confirmar acción rápida"
        description={pendingDeckConfirmation
          ? `¿Ejecutar «${pendingDeckConfirmation.label}» en ${activePrinterName || 'la impresora seleccionada'}?`
          : undefined}
        tone="warning"
        confirmLabel="Ejecutar"
        cancelLabel="Cancelar"
        onConfirm={() => {
          if (!pendingDeckConfirmation) return;
          const pending = pendingDeckConfirmation;
          setPendingDeckConfirmation(null);
          if (pending.kind === 'macro') {
            void sendAction('custom_macro', {
              targetPrinterId: pending.printerId,
              macroId: pending.id,
              macroLabel: pending.label,
              confirmed: true,
            });
          } else {
            void sendAction('run_sequence', {
              targetPrinterId: pending.printerId,
              sequenceId: pending.id,
              sequenceLabel: pending.label,
              confirmed: true,
            });
          }
        }}
      />

      <Dialog
        open={connectModalOpen}
        onOpenChange={setConnectModalOpen}
        title="Ajustes locales de impresión"
        description="Configura preferencias de taller, respaldos y descargas."
        eyebrow="PREFERENCIAS LOCALES"
        icon={<Wrench size={18} />}
        size="lg"
        tone="brand"
        magicBorder
        spotlight
        className="vc-pr-dialog"
      >
        <div className="vc-pr-dialog-grid is-settings">
          <div className="vc-pr-dialog-col">
            <div className="vc-pr-dialog-box">
              <h4>Alta protegida de dispositivos</h4>
              <p>
                Crea códigos temporales de un solo uso desde “Equipos y dispositivos” para vincular cada PC o celular a la sucursal y las impresoras correctas.
              </p>
            </div>

            <div className="vc-pr-dialog-box">
              <h4>Ajustes de taller (Voz, Tonos y Pantalla)</h4>
              <div className="vc-pr-modal-toggles">
                <button
                  type="button"
                  className={`vc-pr-glass-btn ${voiceTtsEnabled ? 'is-active' : ''}`}
                  onClick={toggleVoiceTts}
                  aria-pressed={voiceTtsEnabled}
                >
                  <Volume2 size={14} aria-hidden="true" />
                  <span>{voiceTtsEnabled ? 'Confirmación por voz: ON' : 'Confirmación por voz: OFF'}</span>
                </button>
                <button
                  type="button"
                  className={`vc-pr-glass-btn ${soundEnabled ? 'is-active' : ''}`}
                  onClick={toggleSound}
                  aria-pressed={soundEnabled}
                >
                  {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                  <span>{soundEnabled ? 'Tonos táctiles: ON' : 'Tonos táctiles: OFF'}</span>
                </button>
              </div>
            </div>

            <div className="vc-pr-dialog-box">
              <h4>Respaldo y migración del taller (JSON)</h4>
              <p>
                Guarda o restaura aliases de impresoras, impresora principal, tarifas $/m², bitácora y consumos en otra
                PC (sin incluir claves sensibles de Supabase).
              </p>
              <div className="vc-pr-modal-toggles">
                <button type="button" className="vc-pr-glass-btn is-active" onClick={handleExportWorkshopConfig}>
                  <Download size={14} aria-hidden="true" />
                  <span>Exportar configuración (.json)</span>
                </button>
                <button
                  type="button"
                  className="vc-pr-glass-btn"
                  onClick={() => importFileInputRef.current?.click()}
                >
                  <Upload size={14} aria-hidden="true" />
                  <span>Importar configuración</span>
                </button>
                <input
                  ref={importFileInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="vc-pr-sr-only"
                  onChange={(event) => void handleImportWorkshopConfig(event)}
                  aria-label="Seleccionar archivo JSON de respaldo del taller"
                />
              </div>
            </div>

            <div className="vc-pr-dialog-box">
              <h4>Descargas de apps puente (GitHub Releases)</h4>
              <div className="vc-pr-downloads-row">
                <a
                  href={WINDOWS_INSTALLER_DOWNLOAD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="vc-pr-download-link"
                >
                  <Download size={15} aria-hidden="true" />
                  <span>App Windows (.exe)</span>
                </a>
                <a
                  href={GITHUB_RELEASES_LATEST_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="vc-pr-download-link"
                >
                  <Smartphone size={15} aria-hidden="true" />
                  <span>APK Android · GitHub Releases</span>
                </a>
              </div>
              <a
                href={GITHUB_RELEASES_LATEST_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="vc-pr-releases-anchor"
              >
                <span>Ver lanzamientos en GitHub Releases</span>
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

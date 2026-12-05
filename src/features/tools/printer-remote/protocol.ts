export type PrinterAction =
  | 'play'
  | 'pause_resume'
  | 'cancel'
  | 'trigger'
  | 'ping'
  | 'custom_macro'
  | 'rename_printer'
  | 'focus_app'
  | 'inspect_app'
  | 'capture_screenshot'
  | 'bridge_diagnostics'
  | 'run_sequence'
  | 'run_maintenance'
  | 'dismiss_alert'
  | 'hardware_audit'
  | 'pc_cleanup'
  | 'pc_power'
  | 'wake_lan'
  | 'reconnect_cloud_shares'
  | 'list_w_files';

export const SUPPORTED_PRINTER_ACTIONS: readonly PrinterAction[] = [
  'play',
  'pause_resume',
  'cancel',
  'trigger',
  'ping',
  'custom_macro',
  'rename_printer',
  'focus_app',
  'inspect_app',
  'capture_screenshot',
  'bridge_diagnostics',
  'run_sequence',
  'run_maintenance',
  'dismiss_alert',
  'hardware_audit',
  'pc_cleanup',
  'pc_power',
  'wake_lan',
  'reconnect_cloud_shares',
  'list_w_files',
] as const;

export type CommandSource =
  | 'web'
  | 'android-volume'
  | 'android-button'
  | 'android-volume-1x'
  | 'android-volume-2x'
  | 'android-volume-3x';

export function isAndroidCommandSource(source?: string | null): boolean {
  return Boolean(source && source.startsWith('android'));
}

export type DeckIconName =
  | 'sparkles'
  | 'droplets'
  | 'play'
  | 'pause'
  | 'folder'
  | 'wrench'
  | 'zap'
  | 'camera'
  | 'sun'
  | 'moon'
  | 'printer'
  | 'scissors'
  | 'check'
  | 'shield';

export type DeckColor = 'cyan' | 'violet' | 'emerald' | 'amber' | 'rose' | 'blue';

export interface CustomMacroDescriptor {
  id: string;
  label: string;
  icon?: string;
  color?: DeckColor;
  pinned?: boolean;
  systemAction?: string;
  confirmOnCancel?: boolean;
  kind?: string;
  shortcut?: string;
  folderPath?: string;
  calibrated: boolean;
}

export interface MacroSequenceDescriptor {
  id: string;
  label: string;
  stepsCount?: number;
  icon?: string;
  color?: DeckColor;
  pinned?: boolean;
  systemAction?: string;
  confirmOnCancel?: boolean;
}

export type RemoteMacro = CustomMacroDescriptor;
export type RemoteSequence = MacroSequenceDescriptor;

export interface WatchdogAlert {
  id: string;
  severity: 'warning' | 'critical';
  title: string;
  message: string;
  detectedAt: string;
  printerId?: string;
  printerName?: string;
}

export interface OperatorLogEntry {
  id: string;
  operatorName: string;
  printerId?: string;
  printerLabel?: string;
  action: PrinterAction;
  actionLabel?: string;
  source: CommandSource;
  sentAt: string;
  executedAt?: string;
  status: 'pending' | 'ok' | 'error' | 'timeout';
  message: string;
  macroLabel?: string;
  latencyMs?: number;
  processingMs?: number;
}

export interface TelemetryReading {
  label: string;
  value: string;
}

export interface BridgeTelemetry {
  activeJobTitle?: string | null;
  detectedStatusText?: string | null;
  inkReadings?: TelemetryReading[];
  metersReadings?: TelemetryReading[];
  sessionClicks?: number;
  watcherActive?: boolean;
  lastLogLine?: string | null;
  updatedAt?: string;
  // v2.1.0 telemetry fields
  progressPercent?: number | null;
  progressReliable?: boolean;
  printExpSettings?: {
    printSpeed?: { value: string } | null;
    printDirect?: { value: string } | null;
    xMargin?: { value: number; unit: string } | null;
  } | null;
  etaMinutes?: number | null;
  inkBreakdown?: Record<string, string>;
  metersToday?: number;
  metersTotal?: number;
  hoursActiveToday?: number;
  lastCleaningAt?: string | null;
  idleMinutesSincePrint?: number;
  needsMaintenance?: boolean;
}

export interface BridgePresence {
  role: 'bridge';
  deviceId?: string;
  branchId?: string;
  printerId: string;
  printerName: string;
  machineName: string;
  appVersion: string;
  targetProcessName?: string;
  targetWindowTitle: string | null;
  appRunning: boolean;
  appMinimized?: boolean;
  appElevated?: boolean;
  bridgeElevated?: boolean;
  uipiBlocked?: boolean;
  calibrated: {
    play: boolean;
    pause_resume: boolean;
    cancel: boolean;
  };
  allCalibrated?: boolean;
  customMacros?: CustomMacroDescriptor[];
  // v2.1.0 presence fields
  macroSequences?: MacroSequenceDescriptor[];
  activeAlert?: WatchdogAlert | null;
  webcamUrl?: string | null;
  telemetry?: BridgeTelemetry;
  lastAction: string | null;
  lastActionAt?: string | null;
  status: 'ready' | 'busy' | 'needs_calibration';
  updatedAt?: string;
  // Legacy v1 compatibility fields
  letopRunning?: boolean;
  letopWindowTitle?: string | null;
  letopTitle?: string | null;
}

export interface PrinterCommand {
  id: string;
  action: PrinterAction;
  source: CommandSource;
  sentAt: string;
  organizationId?: string;
  branchId?: string;
  deviceId?: string;
  controllerDeviceId?: string;
  targetPrinterId?: string;
  targetId?: string;
  programProfileId?: string;
  triggerId?: string;
  triggerKey?: string;
  confirmed?: boolean;
  macroId?: string;
  printerName?: string;
  // v2.1.0 command fields
  sequenceId?: string;
  operatorName?: string;
}

export interface PrinterAck {
  commandId: string;
  ok: boolean;
  action: PrinterAction;
  message: string;
  targetWindowTitle?: string | null;
  letopWindowTitle?: string | null;
  executedAt: string;
  printerId?: string;
  printerName?: string;
  inspection?: unknown;
  screenshotAvailable?: boolean;
  // v2.2.0 latency telemetry
  processingMs?: number;
}

export const GITHUB_RELEASES_LATEST_URL =
  'https://github.com/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest';

export const WINDOWS_INSTALLER_DOWNLOAD_URL =
  'https://github.com/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest';

export const ANDROID_APK_DOWNLOAD_URL =
  'https://github.com/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest/download/visualcorp-letop-remote.apk';

export const PAIR_CODE_STORAGE_KEY = 'vc_letop_pair_code';
export const PRINTER_ALIASES_STORAGE_KEY = 'vc_printers_aliases_v1';
export const DEFAULT_PRINTER_STORAGE_KEY = 'vc_printers_default_id_v1';
export const OPERATOR_NAME_STORAGE_KEY = 'vc_printers_operator_name_v1';
export const ROLL_PRICES_STORAGE_KEY = 'vc_printers_roll_prices_v1';
export const VOICE_TTS_STORAGE_KEY = 'vc_printers_voice_tts_v1';
export const LETOP_CHANNEL_PREFIX = 'letop-bridge:';

const PAIR_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function parseFiniteNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function parseTelemetryReadings(value: unknown): TelemetryReading[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items: TelemetryReading[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as { label?: unknown; value?: unknown };
    const label = typeof raw.label === 'string' ? raw.label.trim() : '';
    const readingValue =
      typeof raw.value === 'string' || typeof raw.value === 'number' ? String(raw.value).trim() : '';
    if (label || readingValue) {
      items.push({ label: label || 'Valor', value: readingValue || '—' });
    }
  }
  return items;
}

function parseInkBreakdown(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const result: Record<string, string> = {};
  let hasEntries = false;
  for (const [key, rawVal] of Object.entries(value as Record<string, unknown>)) {
    const cleanKey = key.trim();
    const cleanVal =
      typeof rawVal === 'string' || typeof rawVal === 'number' ? String(rawVal).trim() : '';
    if (cleanKey && cleanVal) {
      result[cleanKey] = cleanVal;
      hasEntries = true;
    }
  }
  return hasEntries ? result : undefined;
}

const DECK_COLORS: readonly DeckColor[] = ['cyan', 'violet', 'emerald', 'amber', 'rose', 'blue'];

function parseDeckColor(value: unknown): DeckColor | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase() as DeckColor;
  return DECK_COLORS.includes(normalized) ? normalized : undefined;
}

function parseOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function parseDeckCommonFields(raw: Record<string, unknown>) {
  const icon = parseOptionalString(raw.icon);
  const color = parseDeckColor(raw.color);
  const pinned = typeof raw.pinned === 'boolean' ? raw.pinned : undefined;
  const systemAction = parseOptionalString(raw.systemAction);
  const confirmOnCancel = typeof raw.confirmOnCancel === 'boolean' ? raw.confirmOnCancel : undefined;
  return {
    ...(icon !== undefined ? { icon } : {}),
    ...(color !== undefined ? { color } : {}),
    ...(pinned !== undefined ? { pinned } : {}),
    ...(systemAction !== undefined ? { systemAction } : {}),
    ...(confirmOnCancel !== undefined ? { confirmOnCancel } : {}),
  };
}

function parseCustomMacros(value: unknown): CustomMacroDescriptor[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const macros: CustomMacroDescriptor[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    const id = parseOptionalString(raw.id) ?? '';
    const label = parseOptionalString(raw.label) ?? '';
    if (!id || !label) continue;
    const kind = parseOptionalString(raw.kind);
    const shortcut = parseOptionalString(raw.shortcut) ?? parseOptionalString(raw.hotkey);
    const folderPath = parseOptionalString(raw.folderPath);
    macros.push({
      id,
      label,
      ...parseDeckCommonFields(raw),
      ...(kind !== undefined ? { kind } : {}),
      ...(shortcut !== undefined ? { shortcut } : {}),
      ...(folderPath !== undefined ? { folderPath } : {}),
      calibrated: Boolean(raw.calibrated),
    });
  }
  return macros;
}

function parseMacroSequences(value: unknown): MacroSequenceDescriptor[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const sequences: MacroSequenceDescriptor[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    const id = parseOptionalString(raw.id) ?? '';
    const label = parseOptionalString(raw.label) ?? '';
    if (!id || !label) continue;
    const stepsCount = parseFiniteNumber(raw.stepsCount);
    sequences.push({
      id,
      label,
      ...(stepsCount !== undefined ? { stepsCount } : {}),
      ...parseDeckCommonFields(raw),
    });
  }
  return sequences;
}

export function normalizeWatchdogAlert(value: unknown): WatchdogAlert | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim() : '';
  const message = typeof raw.message === 'string' && raw.message.trim() ? raw.message.trim() : '';
  if (!title && !message) return null;

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `alert-${Date.now().toString(36)}`;
  const severity: WatchdogAlert['severity'] =
    raw.severity === 'critical' ? 'critical' : 'warning';
  const detectedAt =
    typeof raw.detectedAt === 'string' && raw.detectedAt.trim()
      ? raw.detectedAt.trim()
      : new Date().toISOString();

  return {
    id,
    severity,
    title: title || 'Alerta de impresora',
    message: message || 'Se detectó una anomalía en la PC de impresión.',
    detectedAt,
    printerId: typeof raw.printerId === 'string' && raw.printerId.trim() ? raw.printerId.trim() : undefined,
    printerName: typeof raw.printerName === 'string' && raw.printerName.trim() ? raw.printerName.trim() : undefined,
  };
}

function parseTelemetry(value: unknown): BridgeTelemetry | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Record<string, unknown>;
  const inkReadings = parseTelemetryReadings(raw.inkReadings);
  const metersReadings = parseTelemetryReadings(raw.metersReadings);
  const progressRaw = parseFiniteNumber(raw.progressPercent);
  const etaRaw = parseFiniteNumber(raw.etaMinutes);

  return {
    activeJobTitle: typeof raw.activeJobTitle === 'string' ? raw.activeJobTitle : null,
    detectedStatusText: typeof raw.detectedStatusText === 'string' ? raw.detectedStatusText : null,
    inkReadings,
    metersReadings,
    sessionClicks: parseFiniteNumber(raw.sessionClicks),
    watcherActive: typeof raw.watcherActive === 'boolean' ? raw.watcherActive : undefined,
    lastLogLine: typeof raw.lastLogLine === 'string' ? raw.lastLogLine : null,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
    progressPercent:
      progressRaw !== undefined ? Math.max(0, Math.min(100, progressRaw)) : raw.progressPercent === null ? null : undefined,
    progressReliable: typeof raw.progressReliable === 'boolean' ? raw.progressReliable : undefined,
    printExpSettings:
      raw.printExpSettings && typeof raw.printExpSettings === 'object'
        ? (raw.printExpSettings as BridgeTelemetry['printExpSettings'])
        : undefined,
    etaMinutes: etaRaw !== undefined ? Math.max(0, etaRaw) : raw.etaMinutes === null ? null : undefined,
    inkBreakdown: parseInkBreakdown(raw.inkBreakdown),
    metersToday: parseFiniteNumber(raw.metersToday),
    metersTotal: parseFiniteNumber(raw.metersTotal),
    hoursActiveToday: parseFiniteNumber(raw.hoursActiveToday),
    lastCleaningAt: typeof raw.lastCleaningAt === 'string' ? raw.lastCleaningAt : raw.lastCleaningAt === null ? null : undefined,
    idleMinutesSincePrint: parseFiniteNumber(raw.idleMinutesSincePrint),
    needsMaintenance: typeof raw.needsMaintenance === 'boolean' ? raw.needsMaintenance : undefined,
  };
}

/**
 * Normaliza una entrada de presencia de Supabase Realtime al formato Multi-Impresora v2.1,
 * tolerando también los formatos anteriores v1 (`letopRunning`, `letopWindowTitle`, `letopTitle`) y v2.0.
 */
export function normalizeBridgePresence(rawEntry: unknown, presenceKey?: string): BridgePresence | null {
  if (!rawEntry || typeof rawEntry !== 'object') return null;
  const candidate = rawEntry as Record<string, unknown>;
  if (candidate.role !== 'bridge') return null;

  const machineName =
    typeof candidate.machineName === 'string' && candidate.machineName.trim()
      ? candidate.machineName.trim()
      : 'PC de taller';

  const rawPrinterId =
    typeof candidate.printerId === 'string' && candidate.printerId.trim()
      ? candidate.printerId.trim()
      : presenceKey && presenceKey.trim()
        ? presenceKey.trim()
        : machineName;

  const printerName =
    typeof candidate.printerName === 'string' && candidate.printerName.trim()
      ? candidate.printerName.trim()
      : machineName;

  const appRunning =
    typeof candidate.appRunning === 'boolean'
      ? candidate.appRunning
      : Boolean(candidate.letopRunning);

  const targetWindowTitle =
    typeof candidate.targetWindowTitle === 'string'
      ? candidate.targetWindowTitle
      : typeof candidate.letopWindowTitle === 'string'
        ? candidate.letopWindowTitle
        : typeof candidate.letopTitle === 'string'
          ? candidate.letopTitle
          : null;

  const rawCalibrated =
    candidate.calibrated && typeof candidate.calibrated === 'object'
      ? (candidate.calibrated as Record<string, unknown>)
      : {};

  const calibrated = {
    play: Boolean(rawCalibrated.play),
    pause_resume: Boolean(rawCalibrated.pause_resume),
    cancel: Boolean(rawCalibrated.cancel),
  };

  const allCalibrated =
    typeof candidate.allCalibrated === 'boolean'
      ? candidate.allCalibrated
      : calibrated.play && calibrated.pause_resume && calibrated.cancel;

  const status: BridgePresence['status'] =
    candidate.status === 'busy' || candidate.status === 'needs_calibration'
      ? candidate.status
      : 'ready';

  const webcamUrl =
    typeof candidate.webcamUrl === 'string' && candidate.webcamUrl.trim()
      ? candidate.webcamUrl.trim()
      : null;

  return {
    role: 'bridge',
    deviceId: typeof candidate.deviceId === 'string' ? candidate.deviceId : undefined,
    branchId: typeof candidate.branchId === 'string' ? candidate.branchId : undefined,
    printerId: rawPrinterId,
    printerName,
    machineName,
    appVersion:
      typeof candidate.appVersion === 'string' && candidate.appVersion.trim()
        ? candidate.appVersion.trim()
        : '—',
    targetProcessName:
      typeof candidate.targetProcessName === 'string' && candidate.targetProcessName.trim()
        ? candidate.targetProcessName.trim()
        : undefined,
    targetWindowTitle,
    appRunning,
    appMinimized: typeof candidate.appMinimized === 'boolean' ? candidate.appMinimized : undefined,
    appElevated: typeof candidate.appElevated === 'boolean' ? candidate.appElevated : undefined,
    bridgeElevated: typeof candidate.bridgeElevated === 'boolean' ? candidate.bridgeElevated : undefined,
    uipiBlocked: typeof candidate.uipiBlocked === 'boolean' ? candidate.uipiBlocked : undefined,
    calibrated,
    allCalibrated,
    customMacros: parseCustomMacros(candidate.customMacros),
    macroSequences: parseMacroSequences(candidate.macroSequences),
    activeAlert: normalizeWatchdogAlert(candidate.activeAlert),
    webcamUrl,
    telemetry: parseTelemetry(candidate.telemetry),
    lastAction: typeof candidate.lastAction === 'string' ? candidate.lastAction : null,
    lastActionAt: typeof candidate.lastActionAt === 'string' ? candidate.lastActionAt : null,
    status,
    updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : undefined,
    letopRunning: typeof candidate.letopRunning === 'boolean' ? candidate.letopRunning : appRunning,
    letopWindowTitle: targetWindowTitle,
  };
}

/**
 * Normaliza un código de emparejamiento a mayúsculas alfanuméricas con guiones.
 * Si recibe 8 caracteres alfanuméricos (sin prefijo o con prefijo VC),
 * devuelve el formato estándar `VC-XXXX-XXXX`, manteniendo códigos custom limpios.
 */
export function normalizePairCode(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (!cleaned) return '';

  const alnum = cleaned.replace(/-/g, '');

  if (
    /^VC[A-Z0-9]{8}$/.test(alnum) &&
    (!cleaned.includes('-') ||
      /^VC-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cleaned) ||
      /^VC-[A-Z0-9]{8}$/.test(cleaned) ||
      /^VC[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cleaned))
  ) {
    return `VC-${alnum.slice(2, 6)}-${alnum.slice(6, 10)}`;
  }

  if (
    /^[A-Z0-9]{8}$/.test(alnum) &&
    (!cleaned.includes('-') || /^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(cleaned))
  ) {
    return `VC-${alnum.slice(0, 4)}-${alnum.slice(4, 8)}`;
  }

  return cleaned;
}

/**
 * Genera un código `VC-XXXX-XXXX` usando caracteres sin ambigüedad visual.
 */
export function generatePairCode(): string {
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  let chars = '';
  for (let i = 0; i < bytes.length; i += 1) {
    chars += PAIR_CODE_ALPHABET[bytes[i] % PAIR_CODE_ALPHABET.length];
  }

  return `VC-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

/**
 * Codifica `{ code, url, key }` en base64url UTF-8 seguro para el deep link de configuración rápida.
 */
export function encodeSetupPayload({
  code,
  url,
  key,
}: {
  code: string;
  url: string;
  key: string;
}): string {
  const normalizedCode = normalizePairCode(code) || String(code || '').trim().toUpperCase();
  const payloadJson = JSON.stringify({
    code: normalizedCode,
    url: String(url || '').trim(),
    key: String(key || '').trim(),
  });

  const utf8Bytes = new TextEncoder().encode(payloadJson);
  let binary = '';
  for (let i = 0; i < utf8Bytes.length; i += 1) {
    binary += String.fromCharCode(utf8Bytes[i]);
  }

  const base64url = btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  return `vc-letop://setup?d=${base64url}`;
}

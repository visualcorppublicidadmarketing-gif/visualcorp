export type PrinterAction = 'play' | 'pause_resume' | 'cancel' | 'ping';

export interface BridgePresence {
  role: 'bridge';
  machineName: string;
  appVersion: string;
  letopRunning: boolean;
  letopWindowTitle: string | null;
  calibrated: {
    play: boolean;
    pause_resume: boolean;
    cancel: boolean;
  };
  lastAction: string | null;
  lastActionAt: string | null;
  status: 'ready' | 'busy' | 'needs_calibration';
}

export interface PrinterCommand {
  id: string;
  action: PrinterAction;
  source: 'web' | 'android-volume';
  sentAt: string;
}

export interface PrinterAck {
  commandId: string;
  ok: boolean;
  action: PrinterAction;
  message: string;
  letopWindowTitle: string | null;
  executedAt: string;
}

export const GITHUB_RELEASES_LATEST_URL =
  'https://github.com/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest';

export const WINDOWS_INSTALLER_DOWNLOAD_URL =
  'https://github.com/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest';

export const ANDROID_APK_DOWNLOAD_URL =
  'https://github.com/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest/download/visualcorp-letop-remote.apk';

export const PAIR_CODE_STORAGE_KEY = 'vc_letop_pair_code';
export const LETOP_CHANNEL_PREFIX = 'letop-bridge:';

const PAIR_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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

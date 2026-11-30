import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, MutableRefObject } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import QRCode from 'qrcode';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Headphones,
  History,
  Laptop,
  Pause,
  Play,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  Smartphone,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  XCircle,
  XOctagon,
} from 'lucide-react';
import { Dialog } from '../../../components/ui/DialogSystem';
import { supabase, supabaseConfigured } from '../../../lib/supabaseClient';
import {
  ANDROID_APK_DOWNLOAD_URL,
  GITHUB_RELEASES_LATEST_URL,
  LETOP_CHANNEL_PREFIX,
  PAIR_CODE_STORAGE_KEY,
  WINDOWS_INSTALLER_DOWNLOAD_URL,
  encodeSetupPayload,
  generatePairCode,
  normalizePairCode,
  type BridgePresence,
  type PrinterAck,
  type PrinterAction,
  type PrinterCommand,
} from './protocol';
import './printer-remote.css';

export interface PrinterRemoteControlProps {
  mode?: 'operations' | 'mobile-direct';
  initialCode?: string;
}

type ConnectionState = 'unconfigured' | 'connecting' | 'subscribed' | 'error';
type ToneKind = 'tap' | 'arm' | 'cancel' | 'ack-ok' | 'ack-err';

interface CommandHistoryEntry {
  id: string;
  action: PrinterAction;
  source: 'web' | 'android-volume';
  sentAt: string;
  executedAt?: string;
  status: 'pending' | 'ok' | 'error' | 'timeout';
  message: string;
}

interface FeedbackBanner {
  tone: 'ok' | 'error' | 'info';
  text: string;
}

const SOUND_STORAGE_KEY = 'vc_letop_sound_enabled';
const MAX_HISTORY_ITEMS = 6;
const CANCEL_ARM_SECONDS = 4;

const ACTION_LABELS: Record<PrinterAction, string> = {
  pause_resume: 'Pausar / Continuar',
  play: 'Iniciar impresión (Play)',
  cancel: 'Cancelar impresión',
  ping: 'Prueba de conexión (Ping)',
};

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

function readInitialPairCode(initialCode?: string): string {
  const fromUrl = initialCode ? normalizePairCode(initialCode) : '';
  if (fromUrl) {
    persistPairCode(fromUrl);
    return fromUrl;
  }

  try {
    const stored = window.localStorage.getItem(PAIR_CODE_STORAGE_KEY);
    const normalizedStored = stored ? normalizePairCode(stored) : '';
    if (normalizedStored) return normalizedStored;
  } catch {
    // Storage can be restricted in private browsing contexts.
  }

  const generated = generatePairCode();
  persistPairCode(generated);
  return generated;
}

function persistPairCode(code: string): void {
  try {
    window.localStorage.setItem(PAIR_CODE_STORAGE_KEY, code);
  } catch {
    // Ignore storage quota or privacy-mode failures.
  }
}

function readSoundPreference(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_STORAGE_KEY);
    return raw === null ? true : raw !== 'false';
  } catch {
    return true;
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
    } else {
      playStep(240, now, 0.16, 'sawtooth', 0.06);
    }
  } catch {
    // Web Audio errors must never interrupt printer commands.
  }
}

function createSilentWavDataUrl(): string {
  // 1 second of 8kHz mono 8-bit PCM silence (value 128 = zero amplitude)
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

function extractBridgePresence(state: Record<string, unknown[]>): {
  bridge: BridgePresence | null;
  remoteCount: number;
} {
  let bridge: BridgePresence | null = null;
  let remoteCount = 0;

  for (const [presenceKey, entries] of Object.entries(state)) {
    if (!Array.isArray(entries)) continue;
    if (presenceKey.startsWith('remote-')) {
      remoteCount += entries.length;
    }

    for (const rawEntry of entries) {
      if (!rawEntry || typeof rawEntry !== 'object') continue;
      const candidate = rawEntry as Partial<BridgePresence>;
      if (candidate.role === 'bridge') {
        bridge = {
          role: 'bridge',
          machineName: candidate.machineName || 'PC de taller',
          appVersion: candidate.appVersion || '—',
          letopRunning: Boolean(candidate.letopRunning),
          letopWindowTitle: candidate.letopWindowTitle ?? null,
          calibrated: {
            play: Boolean(candidate.calibrated?.play),
            pause_resume: Boolean(candidate.calibrated?.pause_resume),
            cancel: Boolean(candidate.calibrated?.cancel),
          },
          lastAction: candidate.lastAction ?? null,
          lastActionAt: candidate.lastActionAt ?? null,
          status:
            candidate.status === 'busy' || candidate.status === 'needs_calibration'
              ? candidate.status
              : 'ready',
        };
      }
    }
  }

  return { bridge, remoteCount };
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

export function PrinterRemoteControl({
  mode = 'operations',
  initialCode,
}: PrinterRemoteControlProps) {
  const [pairCode, setPairCode] = useState<string>(() => readInitialPairCode(initialCode));
  const [codeDraft, setCodeDraft] = useState<string>(pairCode);
  const [codeError, setCodeError] = useState<string>('');
  const [clientId] = useState<string>(() => createUniqueId().slice(0, 12));

  const [connectionState, setConnectionState] = useState<ConnectionState>(
    supabaseConfigured && supabase ? 'connecting' : 'unconfigured',
  );
  const [bridgePresence, setBridgePresence] = useState<BridgePresence | null>(null);
  const [remoteCount, setRemoteCount] = useState<number>(0);

  const [history, setHistory] = useState<CommandHistoryEntry[]>([]);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [cancelCountdown, setCancelCountdown] = useState<number | null>(null);
  const [sendingAction, setSendingAction] = useState<PrinterAction | null>(null);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(readSoundPreference);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [wakeLockDesired, setWakeLockDesired] = useState<boolean>(false);
  const [mediaSessionEnabled, setMediaSessionEnabled] = useState<boolean>(false);

  const [connectModalOpen, setConnectModalOpen] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'setup' | 'link' | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const silentAudioRef = useRef<HTMLAudioElement | null>(null);
  const silentAudioUrlRef = useRef<string | null>(null);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const pendingTimeoutsRef = useRef<Map<string, number>>(new Map());
  const soundEnabledRef = useRef<boolean>(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  // Sync incoming URL pair code if route changes
  useEffect(() => {
    if (!initialCode) return;
    const normalized = normalizePairCode(initialCode);
    if (!normalized) return;
    setPairCode(normalized);
    setCodeDraft(normalized);
    persistPairCode(normalized);
  }, [initialCode]);

  // Clear pending ACK timers on unmount
  useEffect(() => {
    return () => {
      pendingTimeoutsRef.current.forEach((timerId) => window.clearTimeout(timerId));
      pendingTimeoutsRef.current.clear();
    };
  }, []);

  // Generate QR code whenever modal opens or pairCode changes
  const pairUrl = useMemo(() => {
    if (typeof window === 'undefined') return `/control-impresora/${pairCode}`;
    return `${window.location.origin}/control-impresora/${pairCode}`;
  }, [pairCode]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(pairUrl, {
      width: 320,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0d101b', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [pairUrl]);

  // Subscribe to Supabase Realtime channel for pairCode
  useEffect(() => {
    setBridgePresence(null);
    setRemoteCount(0);

    if (!supabaseConfigured || !supabase || !pairCode) {
      setConnectionState('unconfigured');
      return;
    }

    const client = supabase;
    const topic = `${LETOP_CHANNEL_PREFIX}${pairCode}`;
    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    setConnectionState('connecting');

    const syncPresence = () => {
      if (!channel || cancelled) return;
      const state = channel.presenceState() as Record<string, unknown[]>;
      const parsed = extractBridgePresence(state);
      setBridgePresence(parsed.bridge);
      setRemoteCount(parsed.remoteCount);
    };

    const connect = async () => {
      // Remove any stale channel with the same topic (e.g. StrictMode double-mount) before rejoining.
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
          broadcast: { self: false },
          presence: { key: `remote-${clientId}` },
        },
      });
      channelRef.current = channel;

      channel
        .on('presence', { event: 'sync' }, () => {
          syncPresence();
        })
        .on('broadcast', { event: 'ack' }, (envelope: { payload?: PrinterAck } & Partial<PrinterAck>) => {
          if (cancelled) return;
          const ack = (envelope?.payload ?? envelope) as Partial<PrinterAck> | undefined;
          if (!ack || typeof ack.commandId !== 'string' || typeof ack.action !== 'string') return;

          const pendingTimer = pendingTimeoutsRef.current.get(ack.commandId);
          if (pendingTimer !== undefined) {
            window.clearTimeout(pendingTimer);
            pendingTimeoutsRef.current.delete(ack.commandId);
          }

          const resolvedAck: PrinterAck = {
            commandId: ack.commandId,
            ok: Boolean(ack.ok),
            action: ack.action as PrinterAction,
            message: ack.message || (ack.ok ? 'Ejecutado en LETOP' : 'No se pudo ejecutar'),
            letopWindowTitle: ack.letopWindowTitle ?? null,
            executedAt: ack.executedAt || new Date().toISOString(),
          };

          if (soundEnabledRef.current) {
            playFeedbackTone(resolvedAck.ok ? 'ack-ok' : 'ack-err', audioCtxRef);
          }

          setFeedback({
            tone: resolvedAck.ok ? 'ok' : 'error',
            text: `${ACTION_LABELS[resolvedAck.action]}: ${resolvedAck.message}`,
          });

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
                    }
                  : item,
              );
            }
            const added: CommandHistoryEntry = {
              id: resolvedAck.commandId,
              action: resolvedAck.action,
              source: 'web',
              sentAt: resolvedAck.executedAt,
              executedAt: resolvedAck.executedAt,
              status: resolvedAck.ok ? 'ok' : 'error',
              message: resolvedAck.message,
            };
            return [added, ...prev].slice(0, MAX_HISTORY_ITEMS);
          });
        })
        .subscribe(async (status) => {
          if (cancelled) return;
          if (status === 'SUBSCRIBED') {
            setConnectionState('subscribed');
            try {
              await channel?.track({
                role: 'remote',
                clientId,
                mode,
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

    return () => {
      cancelled = true;
      channelRef.current = null;
      if (channel) {
        void client.removeChannel(channel);
      }
    };
  }, [pairCode, clientId, mode]);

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

  // Send command helper
  const sendAction = useCallback(
    async (action: PrinterAction, source: 'web' | 'android-volume' = 'web') => {
      if (soundEnabledRef.current) {
        playFeedbackTone(action === 'cancel' ? 'cancel' : 'tap', audioCtxRef);
      }
      navigator.vibrate?.(action === 'cancel' ? [30, 40, 30] : 25);

      if (!supabaseConfigured || !supabase) {
        setFeedback({
          tone: 'error',
          text: 'Supabase no está configurado en este entorno; no se puede enviar el comando.',
        });
        return;
      }

      const activeChannel = channelRef.current;
      if (!activeChannel || connectionState !== 'subscribed') {
        setFeedback({
          tone: 'error',
          text: 'El canal todavía se está conectando. Espera un segundo e intenta de nuevo.',
        });
        return;
      }

      const id = createUniqueId();
      const sentAt = new Date().toISOString();
      const command: PrinterCommand = { id, action, source, sentAt };

      setSendingAction(action);
      setHistory((prev) =>
        [
          {
            id,
            action,
            source,
            sentAt,
            status: 'pending' as const,
            message: bridgePresence ? 'Esperando confirmación de LETOP…' : 'Enviado al canal (PC puente no detectada)',
          },
          ...prev,
        ].slice(0, MAX_HISTORY_ITEMS),
      );

      const timeoutId = window.setTimeout(() => {
        pendingTimeoutsRef.current.delete(id);
        setHistory((prev) =>
          prev.map((item) =>
            item.id === id && item.status === 'pending'
              ? {
                  ...item,
                  status: 'timeout',
                  message: 'Sin respuesta de la PC puente todavía.',
                }
              : item,
          ),
        );
      }, 6000);
      pendingTimeoutsRef.current.set(id, timeoutId);

      try {
        const sendStatus = await activeChannel.send({
          type: 'broadcast',
          event: 'command',
          payload: command,
        });

        if (sendStatus !== 'ok') {
          window.clearTimeout(timeoutId);
          pendingTimeoutsRef.current.delete(id);
          setFeedback({
            tone: 'error',
            text: `No se pudo enviar (${sendStatus}). Verifica tu conexión.`,
          });
          setHistory((prev) =>
            prev.map((item) =>
              item.id === id
                ? { ...item, status: 'error', message: `Error de envío: ${sendStatus}` }
                : item,
            ),
          );
        } else {
          setFeedback({
            tone: 'info',
            text: `${ACTION_LABELS[action]} enviado.`,
          });
        }
      } catch {
        window.clearTimeout(timeoutId);
        pendingTimeoutsRef.current.delete(id);
        setFeedback({
          tone: 'error',
          text: 'Error al transmitir el comando al canal Realtime.',
        });
      } finally {
        setSendingAction(null);
      }
    },
    [bridgePresence, connectionState],
  );

  // Keep a stable reference for MediaSession callbacks
  const sendActionRef = useRef(sendAction);
  sendActionRef.current = sendAction;

  const handleCancelClick = () => {
    if (cancelCountdown === null) {
      setCancelCountdown(CANCEL_ARM_SECONDS);
      navigator.vibrate?.(18);
      if (soundEnabledRef.current) {
        playFeedbackTone('arm', audioCtxRef);
      }
      setFeedback({
        tone: 'info',
        text: 'Toca Cancelar impresión otra vez dentro de 4 segundos para confirmar.',
      });
      return;
    }

    setCancelCountdown(null);
    void sendAction('cancel');
  };

  // Toggle sound preference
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

  // Wake Lock management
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
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      sentinel.addEventListener('release', () => {
        if (wakeLockRef.current === sentinel) {
          wakeLockRef.current = null;
          setWakeLockActive(false);
        }
      });
    } catch {
      setWakeLockActive(false);
      setWakeLockDesired(false);
      setFeedback({
        tone: 'error',
        text: 'El sistema impidió bloquear el apagado de pantalla (revisa batería o HTTPS).',
      });
    }
  }, []);

  const toggleWakeLock = async () => {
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
  };

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && wakeLockDesired && !wakeLockRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [acquireWakeLock, wakeLockDesired]);

  useEffect(() => {
    return () => {
      try {
        void wakeLockRef.current?.release();
      } catch {
        // Ignore cleanup release error.
      }
    };
  }, []);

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
    setMediaSessionEnabled(false);
  }, []);

  const toggleMediaSession = async () => {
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
          title: 'LETOP · Galaxy Control',
          artist: 'Visual Corp Taller',
          album: `Sala ${pairCode}`,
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
  };

  useEffect(() => {
    if (!mediaSessionEnabled || !('mediaSession' in navigator) || typeof window.MediaMetadata !== 'function') {
      return;
    }
    navigator.mediaSession.metadata = new window.MediaMetadata({
      title: 'LETOP · Galaxy Control',
      artist: 'Visual Corp Taller',
      album: `Sala ${pairCode}`,
    });
  }, [mediaSessionEnabled, pairCode]);

  useEffect(() => {
    return () => {
      stopMediaSession();
    };
  }, [stopMediaSession]);

  // Pair code editing & setup payload
  const handleApplyCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizePairCode(codeDraft);
    if (!normalized) {
      setCodeError('Ingresa un código alfanumérico válido (ej. VC-A7K2-M9P4).');
      return;
    }
    setCodeError('');
    setPairCode(normalized);
    setCodeDraft(normalized);
    persistPairCode(normalized);
    setFeedback({
      tone: 'info',
      text: `Código actualizado a ${normalized}.`,
    });
  };

  const handleGenerateNewCode = () => {
    const nextCode = generatePairCode();
    setCodeError('');
    setPairCode(nextCode);
    setCodeDraft(nextCode);
    persistPairCode(nextCode);
    setFeedback({
      tone: 'info',
      text: `Nuevo código generado: ${nextCode}.`,
    });
  };

  const handleCopyQuickSetup = async () => {
    const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
    const supabaseKey = String(
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '',
    ).trim();

    if (!supabaseUrl || !supabaseKey) {
      setFeedback({
        tone: 'error',
        text: 'Faltan variables de Supabase (VITE_SUPABASE_URL / KEY) para generar la clave rápida.',
      });
      return;
    }

    const setupUri = encodeSetupPayload({
      code: pairCode,
      url: supabaseUrl,
      key: supabaseKey,
    });

    const ok = await copyTextToClipboard(setupUri);
    if (ok) {
      setCopiedKey('setup');
      window.setTimeout(() => setCopiedKey((current) => (current === 'setup' ? null : current)), 2600);
    } else {
      setFeedback({
        tone: 'error',
        text: 'No se pudo copiar automáticamente al portapapeles.',
      });
    }
  };

  const handleCopyPairUrl = async () => {
    const ok = await copyTextToClipboard(pairUrl);
    if (ok) {
      setCopiedKey('link');
      window.setTimeout(() => setCopiedKey((current) => (current === 'link' ? null : current)), 2400);
    }
  };

  const statusTone = !supabaseConfigured
    ? 'is-offline'
    : bridgePresence
      ? 'is-online'
      : connectionState === 'error'
        ? 'is-offline'
        : 'is-waiting';

  const statusText = !supabaseConfigured
    ? 'Sin Supabase'
    : bridgePresence
      ? 'En línea'
      : connectionState === 'error'
        ? 'Error de canal'
        : connectionState === 'subscribed'
          ? 'Esperando PC'
          : 'Conectando…';

  const setupUriPreview = useMemo(() => {
    const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || '').trim();
    const supabaseKey = String(
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY || '',
    ).trim();
    if (!supabaseUrl || !supabaseKey) return '';
    return encodeSetupPayload({ code: pairCode, url: supabaseUrl, key: supabaseKey });
  }, [pairCode]);

  const controlsDisabled = !supabaseConfigured || connectionState !== 'subscribed';

  return (
    <div className={`vc-pr-root ${mode === 'mobile-direct' ? 'is-mobile-direct' : 'is-operations'}`}>
      <div className="vc-pr-deck">
        {/* Top bar */}
        <div className="vc-pr-topbar">
          <div className="vc-pr-topbar-status">
            <span className={`vc-pr-status-pill ${statusTone}`} role="status" aria-live="polite">
              <span className="vc-pr-status-dot" aria-hidden="true" />
              <span>{statusText}</span>
            </span>
            <button
              type="button"
              className="vc-pr-code-chip"
              onClick={() => {
                setCodeDraft(pairCode);
                setCodeError('');
                setConnectModalOpen(true);
              }}
              title="Cambiar o compartir código de emparejamiento"
            >
              <Radio size={14} aria-hidden="true" />
              <span>{pairCode}</span>
            </button>
          </div>

          <div className="vc-pr-topbar-actions">
            <button
              type="button"
              className={`vc-pr-glass-btn ${soundEnabled ? 'is-active' : ''}`}
              onClick={toggleSound}
              aria-pressed={soundEnabled}
              title={soundEnabled ? 'Silenciar tono táctil' : 'Activar tono táctil'}
            >
              {soundEnabled ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
              <span>{soundEnabled ? 'Sonido' : 'Silencio'}</span>
            </button>

            <button
              type="button"
              className={`vc-pr-glass-btn ${wakeLockActive ? 'is-active' : ''}`}
              onClick={() => {
                void toggleWakeLock();
              }}
              aria-pressed={wakeLockActive}
              title="Evitar que se apague la pantalla del celular"
            >
              <Sun size={15} aria-hidden="true" />
              <span>{wakeLockActive ? 'Pantalla activa' : 'Mantener pantalla'}</span>
            </button>

            <button
              type="button"
              className="vc-pr-connect-btn"
              onClick={() => {
                setCodeDraft(pairCode);
                setCodeError('');
                setConnectModalOpen(true);
              }}
            >
              <QrCode size={16} aria-hidden="true" />
              <span>Conectar celular</span>
            </button>
          </div>
        </div>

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
          </div>
        )}

        {/* Duolingo 3D Tactile Control Buttons */}
        <div className="vc-pr-controls" role="group" aria-label="Controles de impresora LETOP">
          {/* Protagonist: Pause / Resume */}
          <button
            type="button"
            className="vc-pr-duo-btn is-pause-resume"
            disabled={controlsDisabled || sendingAction === 'pause_resume'}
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
                <span className="vc-pr-duo-kicker">ACCIÓN PRINCIPAL</span>
                <span className="vc-pr-duo-title">Pausar / Continuar</span>
                <span className="vc-pr-duo-sub">
                  Mismo botón en LETOP: pausa o reanuda la impresión
                </span>
              </span>
            </span>
            <span className="vc-pr-duo-badge">
              {sendingAction === 'pause_resume' ? 'Enviando…' : 'Tocar'}
            </span>
          </button>

          {/* Secondary actions: Play + Cancel */}
          <div className="vc-pr-secondary-row">
            <button
              type="button"
              className="vc-pr-duo-btn is-play"
              disabled={controlsDisabled || sendingAction === 'play'}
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
                  <span className="vc-pr-duo-title">Iniciar impresión (Play)</span>
                  <span className="vc-pr-duo-sub">Envía Print si la lista está lista</span>
                </span>
              </span>
            </button>

            <div className="vc-pr-cancel-wrap">
              <button
                type="button"
                className={`vc-pr-duo-btn is-cancel ${cancelCountdown !== null ? 'is-armed' : ''}`}
                disabled={controlsDisabled || sendingAction === 'cancel'}
                onClick={handleCancelClick}
              >
                <span className="vc-pr-duo-btn-left">
                  <span className="vc-pr-duo-icon" aria-hidden="true">
                    <XOctagon size={24} strokeWidth={2.4} />
                  </span>
                  <span className="vc-pr-duo-copy">
                    <span className="vc-pr-duo-title">
                      {cancelCountdown !== null
                        ? `Confirmar cancelación (${cancelCountdown}s)`
                        : 'Cancelar impresión'}
                    </span>
                    <span className="vc-pr-duo-sub">
                      {cancelCountdown !== null
                        ? 'Toca otra vez para cancelar en LETOP'
                        : 'Confirmación en 2 pasos para evitar toques accidentales'}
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

        {/* Workshop Utilities: Wake Lock & Lock-screen MediaSession */}
        <div className="vc-pr-utils-grid">
          <section className="vc-pr-glass-card" aria-label="Pantalla activa en taller">
            <div className="vc-pr-card-head">
              <div className="vc-pr-card-title-row">
                <span className="vc-pr-card-icon" aria-hidden="true">
                  <Sun size={18} />
                </span>
                <div>
                  <h3>Pantalla activa (Wake Lock)</h3>
                  <small>{wakeLockActive ? 'Activada mientras esta vista esté abierta' : 'Inactiva'}</small>
                </div>
              </div>
              <button
                type="button"
                className={`vc-pr-glass-btn ${wakeLockActive ? 'is-active' : ''}`}
                onClick={() => {
                  void toggleWakeLock();
                }}
                aria-pressed={wakeLockActive}
              >
                <span>{wakeLockActive ? 'Desactivar' : 'Activar'}</span>
              </button>
            </div>
            <p className="vc-pr-card-note">
              Mantiene la pantalla del celular encendida junto a la impresora Galaxy para pausar al instante sin desbloquear.
            </p>
          </section>

          <section className="vc-pr-glass-card" aria-label="Controles multimedia en pantalla de bloqueo">
            <div className="vc-pr-card-head">
              <div className="vc-pr-card-title-row">
                <span className="vc-pr-card-icon" aria-hidden="true">
                  <Headphones size={18} />
                </span>
                <div>
                  <h3>Pantalla de bloqueo (MediaSession)</h3>
                  <small>{mediaSessionEnabled ? 'Controles Play/Pausa registrados' : 'Desactivado'}</small>
                </div>
              </div>
              <button
                type="button"
                className={`vc-pr-glass-btn ${mediaSessionEnabled ? 'is-active' : ''}`}
                onClick={() => {
                  void toggleMediaSession();
                }}
                aria-pressed={mediaSessionEnabled}
              >
                <span>{mediaSessionEnabled ? 'Desactivar' : 'Activar'}</span>
              </button>
            </div>
            <p className="vc-pr-card-note">
              Usa un audio silencioso para mostrar controles multimedia en la pantalla de bloqueo y enviar{' '}
              <strong>Pausar / Continuar</strong> con Play o Pausa.
            </p>
            <div className="vc-pr-apk-callout">
              <span>
                Para usar el <strong>botón físico de volumen con pantalla apagada</strong>, instala el APK Android ligero incluido.
              </span>
              <button
                type="button"
                onClick={() => {
                  setCodeDraft(pairCode);
                  setConnectModalOpen(true);
                }}
              >
                Ver APK y descarga
              </button>
            </div>
          </section>
        </div>

        {/* Lower Status + Command History */}
        <div className="vc-pr-bottom-grid">
          <section className="vc-pr-glass-card" aria-label="Estado de PC puente LETOP">
            <div className="vc-pr-card-head">
              <div className="vc-pr-card-title-row">
                <span className="vc-pr-card-icon" aria-hidden="true">
                  <Laptop size={18} />
                </span>
                <div>
                  <h3>Estado de la PC puente</h3>
                  <small>
                    {bridgePresence
                      ? `${bridgePresence.machineName} · v${bridgePresence.appVersion}`
                      : 'Esperando conexión desde la app Windows'}
                  </small>
                </div>
              </div>
              <button
                type="button"
                className="vc-pr-glass-btn"
                disabled={controlsDisabled || sendingAction === 'ping'}
                onClick={() => {
                  void sendAction('ping');
                }}
              >
                <Send size={14} aria-hidden="true" />
                <span>Probar conexión (Ping)</span>
              </button>
            </div>

            <div className="vc-pr-bridge-meta">
              <div className="vc-pr-meta-item">
                <span>LETOP</span>
                <b>{bridgePresence ? (bridgePresence.letopRunning ? 'Abierto' : 'No detectado') : 'Sin señal'}</b>
              </div>
              <div className="vc-pr-meta-item">
                <span>Estado puente</span>
                <b>
                  {bridgePresence
                    ? BRIDGE_STATUS_LABELS[bridgePresence.status]
                    : remoteCount > 1
                      ? `${remoteCount} controles web`
                      : 'Esperando PC'}
                </b>
              </div>
              <div className="vc-pr-meta-item">
                <span>Ventana</span>
                <b title={bridgePresence?.letopWindowTitle || undefined}>
                  {bridgePresence?.letopWindowTitle || '—'}
                </b>
              </div>
              <div className="vc-pr-meta-item">
                <span>Última acción</span>
                <b>
                  {bridgePresence?.lastAction
                    ? `${bridgePresence.lastAction} (${formatClock(bridgePresence.lastActionAt)})`
                    : '—'}
                </b>
              </div>
            </div>

            <div className="vc-pr-calibration-row" aria-label="Estado de calibración de botones">
              <span
                className={`vc-pr-cal-chip ${
                  bridgePresence ? (bridgePresence.calibrated.pause_resume ? 'is-ready' : 'is-missing') : ''
                }`}
              >
                {bridgePresence?.calibrated.pause_resume ? '✓' : '•'} Calibrado Pausa/Cont.
              </span>
              <span
                className={`vc-pr-cal-chip ${
                  bridgePresence ? (bridgePresence.calibrated.play ? 'is-ready' : 'is-missing') : ''
                }`}
              >
                {bridgePresence?.calibrated.play ? '✓' : '•'} Calibrado Play
              </span>
              <span
                className={`vc-pr-cal-chip ${
                  bridgePresence ? (bridgePresence.calibrated.cancel ? 'is-ready' : 'is-missing') : ''
                }`}
              >
                {bridgePresence?.calibrated.cancel ? '✓' : '•'} Calibrado Cancelar
              </span>
            </div>
          </section>

          <section className="vc-pr-glass-card" aria-label="Historial reciente de comandos">
            <div className="vc-pr-card-head">
              <div className="vc-pr-card-title-row">
                <span className="vc-pr-card-icon" aria-hidden="true">
                  {connectionState === 'subscribed' ? <Wifi size={18} /> : <WifiOff size={18} />}
                </span>
                <div>
                  <h3>Historial reciente</h3>
                  <small>Últimos {MAX_HISTORY_ITEMS} comandos y confirmaciones</small>
                </div>
              </div>
              <History size={16} color="#94a3b8" aria-hidden="true" />
            </div>

            {history.length === 0 ? (
              <p className="vc-pr-empty-history">
                Todavía no se han enviado comandos en esta sesión. Usa Ping o los botones táctiles de arriba.
              </p>
            ) : (
              <ul className="vc-pr-history-list">
                {history.map((item) => (
                  <li key={item.id} className="vc-pr-history-item">
                    <div className="vc-pr-history-left">
                      <strong>{ACTION_LABELS[item.action]}</strong>
                      <small>{item.message}</small>
                    </div>
                    <div className="vc-pr-history-right">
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
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Pairing & Downloads Modal */}
      <Dialog
        open={connectModalOpen}
        onOpenChange={setConnectModalOpen}
        title="Conectar celular y apps de puente"
        description="Escanea el QR desde el teléfono o copia la clave rápida hacia la app de Windows y Android."
        eyebrow="EMPAREJAMIENTO · LETOP"
        icon={<Smartphone size={18} />}
        size="lg"
        tone="brand"
        magicBorder
        spotlight
        className="vc-pr-dialog"
      >
        <div className="vc-pr-dialog-grid">
          {/* QR Card */}
          <div className="vc-pr-qr-card">
            <div className="vc-pr-qr-frame">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={`Código QR para abrir control remoto ${pairCode}`} />
              ) : (
                <div className="vc-pr-qr-placeholder">Generando QR…</div>
              )}
            </div>
            <button type="button" className="vc-pr-glass-btn" onClick={() => void handleCopyPairUrl()}>
              {copiedKey === 'link' ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedKey === 'link' ? 'Enlace copiado' : 'Copiar enlace directo'}</span>
            </button>
            {mode === 'operations' && (
              <a
                href={pairUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="vc-pr-releases-anchor"
              >
                <span>Abrir vista móvil</span>
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            )}
          </div>

          {/* Code + Quick Setup + Downloads */}
          <div className="vc-pr-dialog-col">
            <div className="vc-pr-dialog-box">
              <h4>Código de emparejamiento</h4>
              <p>
                Debe coincidir en el navegador del celular, la PC con LETOP y la app Android de botón de volumen.
              </p>
              <form className="vc-pr-code-form" onSubmit={handleApplyCode}>
                <input
                  type="text"
                  className="vc-pr-code-input"
                  value={codeDraft}
                  onChange={(event) => {
                    setCodeDraft(event.target.value);
                    if (codeError) setCodeError('');
                  }}
                  placeholder="VC-XXXX-XXXX"
                  aria-label="Código de emparejamiento"
                  maxLength={32}
                />
                <button type="submit" className="vc-pr-glass-btn is-active">
                  Aplicar
                </button>
                <button type="button" className="vc-pr-glass-btn" onClick={handleGenerateNewCode}>
                  <RefreshCw size={14} aria-hidden="true" />
                  <span>Nuevo código</span>
                </button>
              </form>
              {codeError && <p className="vc-pr-error-text">{codeError}</p>}
            </div>

            <div className="vc-pr-dialog-box">
              <h4>Clave rápida de configuración</h4>
              <p>
                Pega esta clave en <strong>Visual Corp LETOP Bridge (Windows)</strong> o en el{' '}
                <strong>APK Android</strong> para configurar código y Supabase en un solo paso.
              </p>
              <button
                type="button"
                className={`vc-pr-setup-btn ${copiedKey === 'setup' ? 'is-copied' : ''}`}
                onClick={() => void handleCopyQuickSetup()}
                disabled={!setupUriPreview}
              >
                {copiedKey === 'setup' ? <Check size={16} /> : <Copy size={16} />}
                <span>
                  {copiedKey === 'setup'
                    ? 'Copiado'
                    : 'Copiar clave rápida para App Windows / Android'}
                </span>
              </button>
              {!setupUriPreview && (
                <p className="vc-pr-error-text">
                  Este entorno no tiene configuradas las variables de Supabase (`VITE_SUPABASE_URL` y clave pública).
                </p>
              )}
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
                  <span>Descargar App Windows (.exe)</span>
                </a>
                <a
                  href={ANDROID_APK_DOWNLOAD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="vc-pr-download-link"
                >
                  <Smartphone size={15} aria-hidden="true" />
                  <span>Descargar App Android Botón Volumen (.apk)</span>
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

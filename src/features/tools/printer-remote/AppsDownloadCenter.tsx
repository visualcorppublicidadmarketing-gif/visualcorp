import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  ExternalLink,
  Laptop,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react';
import {
  ANDROID_APK_DOWNLOAD_URL,
  GITHUB_RELEASES_LATEST_URL,
  PAIR_CODE_STORAGE_KEY,
  normalizePairCode,
} from './protocol';
import './apps-download-center.css';

const GITHUB_RELEASE_API_URL =
  'https://api.github.com/repos/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest';
const GITHUB_REPO_URL =
  'https://github.com/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge';
const WINDOWS_V1_FALLBACK_URL =
  'https://github.com/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/download/v1.0.0/Visual-Corp-LETOP-Bridge-Setup-1.0.0.exe';

interface GithubAsset {
  name: string;
  browser_download_url: string;
  size: number;
}

interface GithubReleaseResponse {
  tag_name?: string;
  name?: string;
  published_at?: string;
  html_url?: string;
  assets?: GithubAsset[];
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function formatMegabytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatReleaseDate(iso?: string): string {
  if (!iso) return 'Publicado en GitHub Releases';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return 'Publicado en GitHub Releases';
  return parsed.toLocaleDateString('es-EC', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function AppsDownloadCenter() {
  const [releaseLoading, setReleaseLoading] = useState(true);
  const [releaseVersion, setReleaseVersion] = useState('v1.0.0');
  const [releaseDate, setReleaseDate] = useState<string | undefined>(undefined);
  const [releaseHtmlUrl, setReleaseHtmlUrl] = useState(GITHUB_RELEASES_LATEST_URL);
  const [windowsAsset, setWindowsAsset] = useState<GithubAsset | null>({
    name: 'Visual-Corp-LETOP-Bridge-Setup-1.0.0.exe',
    browser_download_url: WINDOWS_V1_FALLBACK_URL,
    size: 83469080,
  });
  const [androidAsset, setAndroidAsset] = useState<GithubAsset | null>(null);
  const [releaseSourceNote, setReleaseSourceNote] = useState('Consultando último release...');

  const [pairCode, setPairCode] = useState<string>(() => {
    try {
      return normalizePairCode(window.localStorage.getItem(PAIR_CODE_STORAGE_KEY) || '');
    } catch {
      return '';
    }
  });
  const [mobileQrUrl, setMobileQrUrl] = useState<string>('');
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [pwaMessage, setPwaMessage] = useState<string>('');

  const mobileTargetPath = pairCode ? `/control-impresora/${pairCode}` : '/control-impresora';
  const mobileAbsoluteUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${mobileTargetPath}`
      : mobileTargetPath;

  const loadLatestRelease = async () => {
    setReleaseLoading(true);
    try {
      const response = await fetch(GITHUB_RELEASE_API_URL, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = (await response.json()) as GithubReleaseResponse;
      const assets = Array.isArray(data.assets) ? data.assets : [];

      const exe =
        assets.find((item) => item.name?.toLowerCase().endsWith('.exe')) || null;
      const apk =
        assets.find((item) => item.name?.toLowerCase() === 'visualcorp-letop-remote.apk') ||
        assets.find((item) => item.name?.toLowerCase().endsWith('.apk')) ||
        null;

      if (data.tag_name) setReleaseVersion(data.tag_name);
      setReleaseDate(data.published_at);
      if (data.html_url) setReleaseHtmlUrl(data.html_url);
      if (exe) setWindowsAsset(exe);
      setAndroidAsset(apk);
      setReleaseSourceNote('Sincronizado en vivo con GitHub Releases');
    } catch {
      setReleaseSourceNote('Mostrando enlace verificado v1.0.0 (sin respuesta en vivo de GitHub API)');
    } finally {
      setReleaseLoading(false);
    }
  };

  useEffect(() => {
    void loadLatestRelease();
  }, []);

  useEffect(() => {
    try {
      const stored = normalizePairCode(window.localStorage.getItem(PAIR_CODE_STORAGE_KEY) || '');
      if (stored) setPairCode(stored);
    } catch {
      // ignore storage read errors
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(mobileAbsoluteUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#0b1120', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setMobileQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setMobileQrUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [mobileAbsoluteUrl]);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!deferredPrompt) {
      setPwaMessage(
        'Abre "/control-impresora" en Chrome o Safari del celular y elige "Añadir a pantalla de inicio" para instalarla como app.',
      );
      return;
    }

    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setPwaMessage(
        choice.outcome === 'accepted'
          ? 'Instalación de App Web iniciada en este dispositivo.'
          : 'Puedes instalar la App Web cuando quieras desde el menú del navegador.',
      );
      setDeferredPrompt(null);
    } catch {
      setPwaMessage('Usa "Añadir a pantalla de inicio" desde el navegador para instalarla.');
    }
  };

  return (
    <div className="vc-apps-root">
      {/* Hero Glassmorphism */}
      <section className="vc-apps-hero" aria-labelledby="vc-apps-hero-title">
        <div className="vc-apps-hero-main">
          <div className="vc-apps-badges">
            <span className="vc-apps-eyebrow">
              <Sparkles size={14} aria-hidden="true" />
              VISUAL CORP · ECOSISTEMA DE TALLER
            </span>
            <span className="vc-apps-version-pill">
              <CheckCircle2 size={14} aria-hidden="true" />
              {releaseVersion} · {formatReleaseDate(releaseDate)}
            </span>
          </div>

          <h2 id="vc-apps-hero-title">
            Instala el control de tu impresora Galaxy en PC y celular
          </h2>
          <p>
            Conecta el programa <strong>LETOP</strong> de la computadora de impresión con el
            teléfono del impresor en tiempo real: <strong>Play</strong>,{' '}
            <strong>Pausar / Continuar</strong> con el botón físico de volumen y{' '}
            <strong>Cancelar</strong> con confirmación segura.
          </p>

          <div className="vc-apps-hero-actions">
            <a
              className="vc-apps-btn vc-apps-btn--green"
              href={windowsAsset?.browser_download_url || WINDOWS_V1_FALLBACK_URL}
              target="_blank"
              rel="noreferrer"
            >
              <Download size={18} aria-hidden="true" />
              <span>Descargar para Windows (.exe)</span>
            </a>

            <Link className="vc-apps-btn vc-apps-btn--sky" to={mobileTargetPath}>
              <Smartphone size={18} aria-hidden="true" />
              <span>Abrir App Web del Celular</span>
            </Link>

            <button
              type="button"
              className="vc-apps-btn vc-apps-btn--ghost"
              onClick={() => void loadLatestRelease()}
              disabled={releaseLoading}
            >
              <RefreshCw
                size={16}
                className={releaseLoading ? 'vc-apps-spin' : undefined}
                aria-hidden="true"
              />
              <span>{releaseLoading ? 'Actualizando...' : 'Comprobar release'}</span>
            </button>
          </div>

          <p className="vc-apps-sync-note">{releaseSourceNote}</p>
        </div>

        <aside className="vc-apps-hero-qr" aria-label="Acceso rápido con QR para celular">
          <div className="vc-apps-qr-box">
            {mobileQrUrl ? (
              <img src={mobileQrUrl} alt="QR para abrir el mando remoto LETOP en el celular" />
            ) : (
              <QrCode size={84} aria-hidden="true" />
            )}
          </div>
          <div className="vc-apps-qr-meta">
            <strong>Escanea desde el celular</strong>
            <span>
              {pairCode
                ? `Emparejado al código ${pairCode}`
                : 'Abre el mando móvil sin iniciar sesión'}
            </span>
            <Link to="/operaciones/herramientas/control-impresora" className="vc-apps-inline-link">
              Configurar código y QR <ArrowUpRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </aside>
      </section>

      {/* Grid 2 tarjetas: Windows + Celular */}
      <section className="vc-apps-grid" aria-label="Descargas por plataforma">
        {/* Tarjeta Windows */}
        <article className="vc-apps-card vc-apps-card--windows">
          <header className="vc-apps-card-head">
            <span className="vc-apps-platform-icon vc-apps-platform-icon--win">
              <Laptop size={24} aria-hidden="true" />
            </span>
            <div className="vc-apps-card-titles">
              <span className="vc-apps-tag vc-apps-tag--ready">Windows 10 / 11 · x64</span>
              <h3>Visual Corp LETOP Bridge</h3>
              <p>App residente en bandeja del sistema para la PC conectada a la impresora Galaxy.</p>
            </div>
          </header>

          <ul className="vc-apps-feature-list">
            <li>
              <Zap size={16} aria-hidden="true" />
              <span>
                <strong>Auto-actualización automática:</strong> revisa GitHub Releases al iniciar y
                descarga mejoras sola.
              </span>
            </li>
            <li>
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>
                <strong>Abre y enfoca LETOP:</strong> si el software está cerrado o minimizado, lo
                abre automáticamente antes del clic.
              </span>
            </li>
            <li>
              <ShieldCheck size={16} aria-hidden="true" />
              <span>
                <strong>Calibración relativa en 3 s:</strong> apunta Play, Pausa/Continuar y Cancelar
                sin depender de la posición de la ventana.
              </span>
            </li>
          </ul>

          <div className="vc-apps-card-meta">
            <span>Archivo: {windowsAsset?.name || 'Visual-Corp-LETOP-Bridge-Setup-1.0.0.exe'}</span>
            <span>
              {windowsAsset?.size ? `Peso: ${formatMegabytes(windowsAsset.size)}` : 'Instalador NSIS'}
            </span>
          </div>

          <div className="vc-apps-card-actions">
            <a
              className="vc-apps-btn vc-apps-btn--green vc-apps-btn--full"
              href={windowsAsset?.browser_download_url || WINDOWS_V1_FALLBACK_URL}
              target="_blank"
              rel="noreferrer"
            >
              <Download size={18} aria-hidden="true" />
              <span>Descargar Instalador Windows ({releaseVersion})</span>
            </a>

            <a
              className="vc-apps-btn vc-apps-btn--ghost vc-apps-btn--full"
              href={releaseHtmlUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink size={16} aria-hidden="true" />
              <span>Ver notas y archivos en GitHub Releases</span>
            </a>
          </div>
        </article>

        {/* Tarjeta Celular */}
        <article className="vc-apps-card vc-apps-card--mobile">
          <header className="vc-apps-card-head">
            <span className="vc-apps-platform-icon vc-apps-platform-icon--mobile">
              <Smartphone size={24} aria-hidden="true" />
            </span>
            <div className="vc-apps-card-titles">
              <span
                className={`vc-apps-tag ${
                  androidAsset ? 'vc-apps-tag--ready' : 'vc-apps-tag--pending'
                }`}
              >
                {androidAsset
                  ? `Android APK (${releaseVersion}) + App Web`
                  : 'App Web lista · APK vía GitHub Actions'}
              </span>
              <h3>Mando Móvil + Botón Volumen</h3>
              <p>Para el celular del impresor: interfaz Duolingo táctil y disparo con pantalla bloqueada.</p>
            </div>
          </header>

          <ul className="vc-apps-feature-list">
            <li>
              <Volume2 size={16} aria-hidden="true" />
              <span>
                <strong>Botón físico de volumen (APK Android):</strong> pausa o reanuda la impresión
                incluso con el celular bloqueado en el bolsillo.
              </span>
            </li>
            <li>
              <Zap size={16} aria-hidden="true" />
              <span>
                <strong>Actualización en 1 toque:</strong> el APK revisa GitHub Releases y abre el
                instalador cuando publiques una mejora.
              </span>
            </li>
            <li>
              <Smartphone size={16} aria-hidden="true" />
              <span>
                <strong>App Web instalable:</strong> abre <code>/control-impresora</code> sin
                instalar nada y añádela a la pantalla de inicio.
              </span>
            </li>
          </ul>

          <div className="vc-apps-card-meta">
            <span>
              {androidAsset
                ? `APK: ${androidAsset.name} (${formatMegabytes(androidAsset.size)})`
                : 'APK: visualcorp-letop-remote.apk (se publica al activar Actions)'}
            </span>
            <span>iOS / Android: Web instalable disponible ahora</span>
          </div>

          <div className="vc-apps-card-actions">
            {androidAsset ? (
              <a
                className="vc-apps-btn vc-apps-btn--sky vc-apps-btn--full"
                href={androidAsset.browser_download_url}
                target="_blank"
                rel="noreferrer"
              >
                <Download size={18} aria-hidden="true" />
                <span>Descargar APK Android ({releaseVersion})</span>
              </a>
            ) : (
              <a
                className="vc-apps-btn vc-apps-btn--amber vc-apps-btn--full"
                href={ANDROID_APK_DOWNLOAD_URL}
                target="_blank"
                rel="noreferrer"
              >
                <Download size={18} aria-hidden="true" />
                <span>Enlace directo APK (disponible tras activar CI)</span>
              </a>
            )}

            <div className="vc-apps-card-split">
              <button
                type="button"
                className="vc-apps-btn vc-apps-btn--magenta"
                onClick={() => void handleInstallPwa()}
              >
                <Sparkles size={16} aria-hidden="true" />
                <span>Instalar App Web</span>
              </button>

              <Link className="vc-apps-btn vc-apps-btn--ghost" to={mobileTargetPath}>
                <ArrowUpRight size={16} aria-hidden="true" />
                <span>Abrir Mando</span>
              </Link>
            </div>

            {pwaMessage && <p className="vc-apps-pwa-note">{pwaMessage}</p>}
          </div>
        </article>
      </section>

      {/* Guía de 3 pasos */}
      <section className="vc-apps-steps" aria-label="Cómo conectar en 3 pasos">
        <div className="vc-apps-step">
          <span className="vc-apps-step-num">1</span>
          <div>
            <h4>Instala en la PC de la impresora</h4>
            <p>
              Descarga el instalador Windows, pega la clave rápida desde{' '}
              <Link to="/operaciones/herramientas/control-impresora">Control impresora</Link> y
              calibra Play, Pausa/Continuar y Cancelar sobre LETOP.
            </p>
          </div>
        </div>

        <div className="vc-apps-step">
          <span className="vc-apps-step-num">2</span>
          <div>
            <h4>Conecta el celular del impresor</h4>
            <p>
              Escanea el QR para usar la App Web o instala el APK Android y pega la misma clave
              rápida para habilitar el botón físico de volumen.
            </p>
          </div>
        </div>

        <div className="vc-apps-step">
          <span className="vc-apps-step-num">3</span>
          <div>
            <h4>Actualizaciones sin reinstalar</h4>
            <p>
              Cada nuevo release en{' '}
              <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">
                visualcorp-letop-bridge
              </a>{' '}
              actualiza automáticamente la app de Windows y avisa dentro del APK Android.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

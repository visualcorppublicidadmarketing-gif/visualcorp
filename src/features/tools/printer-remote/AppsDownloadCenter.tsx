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
  GITHUB_RELEASES_LATEST_URL,
} from './protocol';
import './apps-download-center.css';

const GITHUB_RELEASE_API_URL =
  'https://api.github.com/repos/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge/releases/latest';
const GITHUB_REPO_URL =
  'https://github.com/visualcorppublicidadmarketing-gif/visualcorp-letop-bridge';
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
  const [releaseVersion, setReleaseVersion] = useState('Consultando…');
  const [releaseDate, setReleaseDate] = useState<string | undefined>(undefined);
  const [releaseHtmlUrl, setReleaseHtmlUrl] = useState(GITHUB_RELEASES_LATEST_URL);
  const [windowsAsset, setWindowsAsset] = useState<GithubAsset | null>(null);
  const [androidAsset, setAndroidAsset] = useState<GithubAsset | null>(null);
  const [releaseSourceNote, setReleaseSourceNote] = useState('Consultando último release...');
  const [releaseFetchFailed, setReleaseFetchFailed] = useState(false);

  const [mobileQrUrl, setMobileQrUrl] = useState<string>('');
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [pwaMessage, setPwaMessage] = useState<string>('');

  const mobileTargetPath = '/operaciones/herramientas/control-impresora';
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
      setWindowsAsset(exe);
      setAndroidAsset(apk);
      setReleaseFetchFailed(false);
      setReleaseSourceNote('Sincronizado en vivo con GitHub Releases');
    } catch {
      setReleaseFetchFailed(true);
      setReleaseVersion('No verificada');
      setReleaseSourceNote('No se pudo consultar GitHub Releases.');
    } finally {
      setReleaseLoading(false);
    }
  };

  useEffect(() => {
    void loadLatestRelease();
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
        'Abre Control de impresión en Chrome o Safari del celular, inicia sesión y elige "Añadir a pantalla de inicio" para instalar el acceso.',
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
            Controla las impresoras de tus sucursales desde web y celular
          </h2>
          <p>
            Administra impresoras, puentes Windows, celulares, programas y botones desde una sola
            consola. El control remoto requiere iniciar sesión y seleccionar la sucursal y el equipo.
          </p>

          <div className="vc-apps-hero-actions">
            <a
              className="vc-apps-btn vc-apps-btn--green"
              href={windowsAsset?.browser_download_url || releaseHtmlUrl}
              target="_blank"
              rel="noreferrer"
            >
              <Download size={18} aria-hidden="true" />
              <span>{windowsAsset ? 'Descargar para Windows (.exe)' : 'Ver descargas para Windows'}</span>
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
              <img src={mobileQrUrl} alt="QR para abrir el control de impresión en el celular" />
            ) : (
              <QrCode size={84} aria-hidden="true" />
            )}
          </div>
          <div className="vc-apps-qr-meta">
            <strong>Escanea desde el celular</strong>
            <span>Acceso protegido: inicia sesión y selecciona la sucursal y la impresora.</span>
            <Link to="/operaciones/herramientas/control-impresora" className="vc-apps-inline-link">
              Administrar sucursales y dispositivos <ArrowUpRight size={14} aria-hidden="true" />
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
              <h3>Visual Corp Impresoras (Windows)</h3>
              <p>App residente en la PC que ejecuta los programas de impresión de cada equipo.</p>
            </div>
          </header>

          <ul className="vc-apps-feature-list">
            <li>
              <Zap size={16} aria-hidden="true" />
              <span>
                <strong>Resiliencia total y nombre propio de PC:</strong> reconexión automática con
                backoff exponencial, detección de red/suspensión, guardián de RIP con relanzamiento
                en 1 clic y nombre personalizado por PC sincronizado con la Suite.
              </span>
            </li>
            <li>
              <CheckCircle2 size={16} aria-hidden="true" />
              <span>
                <strong>Operación inteligente de taller:</strong> radar de mermas, control de rollo
                cargado, checklist de turno, manos libres con pedal USB / atajos globales y
                diagnóstico de hardware de la PC.
              </span>
            </li>
            <li>
              <ShieldCheck size={16} aria-hidden="true" />
              <span>
                <strong>Actualizaciones automáticas + respaldo portátil:</strong> descarga en
                segundo plano desde GitHub Releases y exportación de perfil o respaldo completo.
              </span>
            </li>
          </ul>

          <div className="vc-apps-card-meta">
            <span>Archivo: {windowsAsset?.name || 'Consulta los archivos en GitHub Releases'}</span>
            <span>
              {windowsAsset?.size ? `Peso: ${formatMegabytes(windowsAsset.size)}` : 'Instalador NSIS'}
            </span>
          </div>

          <div className="vc-apps-card-actions">
            <a
              className="vc-apps-btn vc-apps-btn--green vc-apps-btn--full"
              href={windowsAsset?.browser_download_url || releaseHtmlUrl}
              target="_blank"
              rel="noreferrer"
            >
              <Download size={18} aria-hidden="true" />
              <span>{windowsAsset ? `Descargar Instalador Windows (${releaseVersion})` : 'Ver archivos de Windows'}</span>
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
                  : releaseLoading
                    ? 'Comprobando APK · App Web lista'
                    : releaseFetchFailed
                      ? 'APK sin verificar · App Web lista'
                      : 'APK no disponible · App Web lista'}
              </span>
              <h3>Mando Móvil + Botón Volumen</h3>
              <p>Conecta los celulares autorizados a una sucursal y controla una impresora seleccionada.</p>
            </div>
          </header>

          <ul className="vc-apps-feature-list">
            <li>
              <Volume2 size={16} aria-hidden="true" />
              <span>
                <strong>Botones Android:</strong> los disparadores de volumen se pueden asignar a acciones
                configuradas para el equipo seleccionado.
              </span>
            </li>
            <li>
              <Zap size={16} aria-hidden="true" />
              <span>
                <strong>Alta por sucursal:</strong> cada instalación se vincula mediante un código
                temporal de un solo uso.
              </span>
            </li>
            <li>
              <Smartphone size={16} aria-hidden="true" />
              <span>
                <strong>Control web:</strong> inicia sesión, elige sucursal e impresora y usa los
                controles autorizados para tu cuenta.
              </span>
            </li>
          </ul>

          <div className="vc-apps-card-meta">
            <span>
              {androidAsset
                ? `APK: ${androidAsset.name} (${formatMegabytes(androidAsset.size)})`
                : releaseLoading
                  ? 'APK: comprobando disponibilidad'
                  : releaseFetchFailed
                    ? 'APK: no se pudo verificar el último release'
                    : 'APK: no incluido en el último release'}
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
              <p className="vc-apps-pwa-note" role="status">
                {releaseLoading
                  ? 'Comprobando si el último release incluye el APK…'
                  : releaseFetchFailed
                    ? 'No pudimos confirmar la descarga del APK. La App Web está disponible mientras se verifica GitHub Releases.'
                    : 'El último release no contiene un APK Android. Puedes instalar la App Web desde el celular.'}
              </p>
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
            <h4>Empareja las PCs y asigna sus impresoras</h4>
            <p>
              Instala el puente en cada PC que ejecuta programas de impresión y empareja cada PC
              una vez con su sucursal. En{' '}
              <Link to="/operaciones/herramientas/control-impresora">Control de impresión</Link>,
              genera un código de alta temporal e ingrésalo en el puente. Luego asigna una o varias
              impresoras a esa PC y configura programas y botones por impresora.
            </p>
          </div>
        </div>

        <div className="vc-apps-step">
          <span className="vc-apps-step-num">2</span>
          <div>
            <h4>Conecta el celular del impresor</h4>
            <p>
              Inicia sesión en la App Web o instala el APK Android. En la consola genera un código de
              un solo uso para cada celular; no compartas ni reutilices códigos de alta.
            </p>
          </div>
        </div>

        <div className="vc-apps-step">
          <span className="vc-apps-step-num">3</span>
          <div>
            <h4>Revisa las versiones publicadas</h4>
            <p>
              Consulta los releases publicados en{' '}
              <a href={GITHUB_REPO_URL} target="_blank" rel="noreferrer">
                visualcorp-letop-bridge
              </a>{' '}
              antes de actualizar las apps. La disponibilidad de funciones nuevas depende de instalar
              versiones compatibles del puente y del APK.
            </p>
          </div>
        </div>
      </section>

      <footer className="vc-apps-credit-bar">
        <span>Visual Corp Impresoras · Ecosistema de Taller</span>
        <div className="vc-apps-credit-links">
          <a href="https://visualcorp-suite.vercel.app" target="_blank" rel="noreferrer">
            Página Visual Corp <ExternalLink size={13} aria-hidden="true" />
          </a>
          <a href="https://estebanico.com" target="_blank" rel="noreferrer">
            Desarrollado por Esteban Nicola · estebanico.com <ExternalLink size={13} aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}

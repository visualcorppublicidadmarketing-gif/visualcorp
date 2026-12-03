import {
  Component,
  Fragment,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import { AlertTriangle, Home, RefreshCw, RotateCcw, Wifi, WifiOff } from 'lucide-react';
import './resilience-kit.css';

const WORKSPACE_PREFIXES = ['/panel', '/admin', '/operaciones'];

function isWorkspacePath(pathname: string): boolean {
  return WORKSPACE_PREFIXES.some((basePath) => pathname === basePath || pathname.startsWith(`${basePath}/`));
}

function resolveHomePath(): string {
  if (typeof window === 'undefined') return '/';
  return isWorkspacePath(window.location.pathname) ? '/panel' : '/';
}

function hasChunkError(error: unknown, seen: Set<object>): boolean {
  if (!error || typeof error !== 'object') return false;
  if (seen.has(error)) return false;
  seen.add(error);

  const err = error as { name?: unknown; message?: unknown; cause?: unknown };
  const name = typeof err.name === 'string' ? err.name : '';
  const message = typeof err.message === 'string' ? err.message : '';
  if (name === 'ChunkLoadError') return true;

  const combined = `${name} ${message}`;
  if (
    /chunkloaderror/i.test(combined)
    || /loading (css )?chunk [\w-]+ failed/i.test(combined)
    || /failed to fetch dynamically imported module/i.test(combined)
    || /error loading dynamically imported module/i.test(combined)
    || /importing a module script failed/i.test(combined)
    || /unable to preload css/i.test(combined)
    || /not a valid javascript mime type/i.test(combined)
    || /expected a javascript(?:-or-wasm)? module script/i.test(combined)
    || /unexpected token ['"]?</i.test(combined)
  ) {
    return true;
  }

  return err.cause ? hasChunkError(err.cause, seen) : false;
}

/**
 * Determines whether an unknown thrown value represents a dynamic chunk or module script loading error.
 */
export function isChunkLoadError(error: unknown): boolean {
  return hasChunkError(error, new Set<object>());
}

function formatTechnicalDetail(error: Error, componentStack?: string): string {
  const header = `${error.name || 'Error'}: ${error.message || 'Sin mensaje'}`;
  const parts = [header];
  if (error.stack) {
    parts.push('', error.stack);
  }
  if (componentStack) {
    parts.push('', `Component stack:${componentStack}`);
  }
  return parts.join('\n');
}

function GoHomeButton({ onReset }: { onReset: () => void }): ReactElement {
  const inRouter = useInRouterContext();
  const homePath = resolveHomePath();

  if (inRouter) {
    return <RouterHomeButton homePath={homePath} onReset={onReset} />;
  }

  return (
    <button
      type="button"
      className="vc-resilience-btn"
      onClick={() => {
        if (typeof window !== 'undefined') {
          window.location.assign(homePath);
        }
      }}
    >
      <Home size={16} aria-hidden="true" />
      Volver al inicio
    </button>
  );
}

function RouterHomeButton({ homePath, onReset }: { homePath: string; onReset: () => void }): ReactElement {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      className="vc-resilience-btn"
      onClick={() => {
        onReset();
        navigate(homePath);
      }}
    >
      <Home size={16} aria-hidden="true" />
      Volver al inicio
    </button>
  );
}

interface AppErrorBoundaryState {
  error: Error | null;
  componentStack: string;
  isChunkError: boolean;
  retryCount: number;
}

/**
 * Top-level route boundary handling both dynamic chunk failures and unexpected runtime errors without white screens.
 */
export class AppErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = {
    error: null,
    componentStack: '',
    isChunkError: false,
    retryCount: 0,
  };

  static getDerivedStateFromError(error: Error): Partial<AppErrorBoundaryState> {
    return {
      error,
      isChunkError: isChunkLoadError(error),
    };
  }

  componentDidUpdate(prevProps: { children: ReactNode; resetKey?: string }) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({
        error: null,
        componentStack: '',
        isChunkError: false,
      });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const stack = info.componentStack || '';
    this.setState({ componentStack: stack });
    if (isChunkLoadError(error)) {
      console.warn('AppErrorBoundary capturó un error de carga dinámica de módulo:', error, stack);
    } else {
      console.error('AppErrorBoundary capturó un error inesperado de runtime:', error, stack);
    }
  }

  private handleRetry = () => {
    this.setState((current) => ({
      error: null,
      componentStack: '',
      isChunkError: false,
      retryCount: current.retryCount + 1,
    }));
  };

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): ReactNode {
    const { error, componentStack, isChunkError, retryCount } = this.state;
    if (!error) {
      return <Fragment key={retryCount}>{this.props.children}</Fragment>;
    }

    if (isChunkError) {
      return (
        <main className="vc-resilience-screen">
          <section className="vc-resilience-card" role="alert" aria-live="assertive" aria-labelledby="vc-app-chunk-error-title">
            <div className="vc-resilience-header">
              <span className="vc-resilience-badge-icon" aria-hidden="true">
                <RefreshCw size={20} />
              </span>
              <div className="vc-resilience-copy">
                <span className="vc-resilience-eyebrow">Actualización disponible</span>
                <h1 id="vc-app-chunk-error-title" className="vc-resilience-title">
                  Actualización disponible · Recargar página
                </h1>
              </div>
            </div>
            <p className="vc-resilience-description">
              Se publicó una nueva versión de la aplicación o hubo una interrupción temporal al descargar este módulo. Recarga la página para continuar con la versión vigente.
            </p>
            <div className="vc-resilience-actions">
              <button type="button" className="vc-resilience-btn is-primary" onClick={this.handleReload}>
                <RefreshCw size={16} aria-hidden="true" />
                Recargar página
              </button>
              <button type="button" className="vc-resilience-btn" onClick={this.handleRetry}>
                <RotateCcw size={16} aria-hidden="true" />
                Reintentar
              </button>
            </div>
          </section>
        </main>
      );
    }

    return (
      <main className="vc-resilience-screen">
        <section className="vc-resilience-card" role="alert" aria-live="assertive" aria-labelledby="vc-app-runtime-error-title">
          <div className="vc-resilience-header">
            <span className="vc-resilience-badge-icon is-danger" aria-hidden="true">
              <AlertTriangle size={20} />
            </span>
            <div className="vc-resilience-copy">
              <span className="vc-resilience-eyebrow">Protección de sesión</span>
              <h1 id="vc-app-runtime-error-title" className="vc-resilience-title">
                Ocurrió un problema inesperado
              </h1>
            </div>
          </div>
          <p className="vc-resilience-description">
            Esta vista encontró un fallo inesperado, pero el resto de la aplicación sigue seguro. Puedes reintentar, volver al inicio o recargar la página.
          </p>
          <div className="vc-resilience-actions">
            <button type="button" className="vc-resilience-btn is-primary" onClick={this.handleRetry}>
              <RotateCcw size={16} aria-hidden="true" />
              Reintentar
            </button>
            <GoHomeButton onReset={this.handleRetry} />
            <button type="button" className="vc-resilience-btn" onClick={this.handleReload}>
              <RefreshCw size={16} aria-hidden="true" />
              Recargar página
            </button>
          </div>
          <details className="vc-resilience-details">
            <summary>Detalle técnico del error</summary>
            <pre className="vc-resilience-pre">{formatTechnicalDetail(error, componentStack)}</pre>
          </details>
        </section>
      </main>
    );
  }
}

interface WidgetErrorBoundaryState {
  error: Error | null;
  retryCount: number;
}

/**
 * Isolates failures inside an individual dashboard or operational widget without crashing the surrounding screen.
 */
export class WidgetErrorBoundary extends Component<{ title: string; children: ReactNode }, WidgetErrorBoundaryState> {
  state: WidgetErrorBoundaryState = {
    error: null,
    retryCount: 0,
  };

  static getDerivedStateFromError(error: Error): Partial<WidgetErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn(`WidgetErrorBoundary (${this.props.title}) capturó un error:`, error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState((current) => ({
      error: null,
      retryCount: current.retryCount + 1,
    }));
  };

  render(): ReactNode {
    if (!this.state.error) {
      return <Fragment key={this.state.retryCount}>{this.props.children}</Fragment>;
    }

    return (
      <section className="vc-resilience-widget-card" role="alert" aria-live="polite">
        <div className="vc-resilience-widget-header">
          <span className="vc-resilience-widget-icon" aria-hidden="true">
            <AlertTriangle size={17} />
          </span>
          <h3 className="vc-resilience-widget-title">{this.props.title}</h3>
        </div>
        <p className="vc-resilience-widget-message">
          No se pudo mostrar este bloque por un error temporal. El resto de la pantalla sigue disponible.
        </p>
        <div className="vc-resilience-actions">
          <button type="button" className="vc-resilience-btn is-compact" onClick={this.handleRetry}>
            <RotateCcw size={14} aria-hidden="true" />
            Reintentar
          </button>
        </div>
      </section>
    );
  }
}

const RECONNECTED_BANNER_MS = 3500;

/**
 * Displays a discrete network connectivity banner when offline and briefly confirms reconnection for 3.5 seconds.
 */
export function OfflineStatusBanner(): ReactElement | null {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    if (typeof navigator === 'undefined') return true;
    return navigator.onLine !== false;
  });
  const [showRestored, setShowRestored] = useState(false);
  const wasOfflineRef = useRef<boolean>(typeof navigator !== 'undefined' ? navigator.onLine === false : false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const handleOffline = () => {
      clearTimer();
      wasOfflineRef.current = true;
      setShowRestored(false);
      setIsOnline(false);
    };

    const handleOnline = () => {
      clearTimer();
      setIsOnline(true);
      if (wasOfflineRef.current) {
        wasOfflineRef.current = false;
        setShowRestored(true);
        timerRef.current = window.setTimeout(() => {
          setShowRestored(false);
          timerRef.current = null;
        }, RECONNECTED_BANNER_MS);
      }
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      clearTimer();
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (isOnline && !showRestored) {
    return null;
  }

  return (
    <div
      className={`vc-resilience-banner${isOnline ? ' is-online' : ''}`}
      role="status"
      aria-live="polite"
    >
      <span className="vc-resilience-banner-icon" aria-hidden="true">
        {isOnline ? <Wifi size={16} /> : <WifiOff size={16} />}
      </span>
      <span className="vc-resilience-banner-text">
        {isOnline
          ? 'Conexión restaurada'
          : 'Sin conexión a internet — los comandos de impresión y cambios en servidor requieren conexión'}
      </span>
    </div>
  );
}

/**
 * Clean centered route-level Suspense fallback supporting light/dark contrast and reduced motion.
 */
export function RouteLoadingFallback({ label }: { label?: string }): ReactElement {
  const message = label?.trim() || 'Cargando el espacio solicitado…';

  return (
    <main className="vc-resilience-screen">
      <section className="vc-resilience-card is-loading" role="status" aria-live="polite" aria-busy="true">
        <div className="vc-resilience-loader" aria-hidden="true">
          <span className="vc-resilience-spinner" />
        </div>
        <p className="vc-resilience-loading-label">{message}</p>
        <p className="vc-resilience-loading-sub">Preparando módulos y vista activa.</p>
      </section>
    </main>
  );
}

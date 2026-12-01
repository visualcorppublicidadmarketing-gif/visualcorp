import { Navigate } from 'react-router-dom';

/**
 * The old public room-code route exposed printer commands on an unauthenticated
 * Realtime topic. Keep the route for old bookmarks, but send operators to the
 * protected operations screen and discard any legacy room code from the URL.
 */
export function PrinterRemotePublicPage() {
  return <Navigate to="/operaciones/herramientas/control-impresora" replace />;
}

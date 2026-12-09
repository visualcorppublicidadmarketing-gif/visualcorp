import { Activity } from 'lucide-react';

export interface BridgeDiagnostics {
  version: 1;
  measuredAt: string;
  durationMs: number;
  workerActive: boolean;
  workerSamplesMs: number[];
  workerAvgLatencyMs: number | null;
  bridgeElevated: boolean;
  targetElevated: boolean;
  uipiBlocked: boolean;
  dpiAware: boolean;
  multiMonitorNegativeOrigin: boolean;
  targetFound: boolean;
  playCalibrated: boolean;
  pauseResumeCalibrated: boolean;
  cancelCalibrated: boolean;
  telemetryRulesValid: boolean;
  supabaseState: 'connected' | 'connecting' | 'disconnected' | 'unconfigured' | 'error' | 'other';
  bridgeVersion: string;
  realtimeSubscribed: boolean;
}

const CONNECTION_LABELS: Record<BridgeDiagnostics['supabaseState'], string> = {
  connected: 'Conectado',
  connecting: 'Conectando',
  disconnected: 'Desconectado',
  unconfigured: 'Sin configurar',
  error: 'Con error',
  other: 'Indeterminado',
};

const timeFormatter = new Intl.DateTimeFormat('es-EC', {
  dateStyle: 'short',
  timeStyle: 'medium',
  timeZone: 'America/Guayaquil',
});

interface BridgeDiagnosticsCardProps {
  printerName?: string;
  report?: BridgeDiagnostics;
  busy: boolean;
  disabled: boolean;
  onRequest: () => void;
}

function reportEntries(report: BridgeDiagnostics): Array<[string, string]> {
  const yesNo = (value: boolean) => value ? 'Sí' : 'No';
  const calibration = (value: boolean) => value ? 'Calibrado' : 'Pendiente';
  return [
    ['Versión del puente', report.bridgeVersion],
    ['Supabase', CONNECTION_LABELS[report.supabaseState]],
    ['Canal en tiempo real', report.realtimeSubscribed ? 'Suscrito' : 'Sin suscripción'],
    ['Proceso de control', report.workerActive ? 'Activo' : 'Inactivo'],
    ['Latencia del proceso', report.workerAvgLatencyMs === null
      ? 'Sin medición'
      : `${Math.round(report.workerAvgLatencyMs)} ms (${report.workerSamplesMs.length} muestras)`],
    ['Ventana RIP', report.targetFound ? 'Encontrada' : 'Sin detectar'],
    ['Bloqueo por permisos de Windows (UIPI)', yesNo(report.uipiBlocked)],
    ['Puente con privilegios elevados', yesNo(report.bridgeElevated)],
    ['RIP con privilegios elevados', report.targetFound ? yesNo(report.targetElevated) : 'Sin detectar'],
    ['Compatibilidad con escalado DPI', yesNo(report.dpiAware)],
    ['Monitores con coordenadas negativas', yesNo(report.multiMonitorNegativeOrigin)],
    ['Iniciar', calibration(report.playCalibrated)],
    ['Pausar y reanudar', calibration(report.pauseResumeCalibrated)],
    ['Cancelar', calibration(report.cancelCalibrated)],
    ['Reglas de telemetría', report.telemetryRulesValid ? 'Válidas' : 'Pendientes de validar'],
    ['Duración de la prueba', `${Math.round(report.durationMs)} ms`],
  ];
}

export function BridgeDiagnosticsCard({ printerName, report, busy, disabled, onRequest }: BridgeDiagnosticsCardProps) {
  const measuredAt = report ? Date.parse(report.measuredAt) : NaN;
  return (
    <section className="vc-pr-glass-card" aria-label="Diagnóstico del puente">
      <div className="vc-pr-card-head">
        <div className="vc-pr-card-title-row">
          <span className="vc-pr-card-icon" aria-hidden="true"><Activity size={18} /></span>
          <div>
            <h3>Diagnóstico del puente</h3>
            <small>{printerName || 'Selecciona una impresora conectada'}</small>
          </div>
        </div>
        <div className="vc-pr-telemetry-actions">
          <button type="button" className="vc-pr-glass-btn" disabled={disabled} onClick={onRequest}>
            <Activity size={14} aria-hidden="true" />
            <span>{busy ? 'Diagnosticando…' : 'Solicitar diagnóstico'}</span>
          </button>
        </div>
      </div>
      <div aria-live="polite" aria-busy={busy}>
        {report ? (
          <>
            <small>{Number.isFinite(measuredAt) ? `Medición del ${timeFormatter.format(measuredAt)}` : 'Medición recibida'}</small>
            <dl className="vc-pr-bridge-diagnostics">
              {reportEntries(report).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p>Consulta la conexión, el proceso de control y la calibración de la impresora.</p>
        )}
      </div>
    </section>
  );
}

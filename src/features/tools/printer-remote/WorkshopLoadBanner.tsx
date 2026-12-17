import { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Ruler } from 'lucide-react';
import { supabase } from '../../../lib/supabaseClient';
import { evaluateQuoteRollFit } from './fleetProductionIntel';
import './fleet-production-ops.css';

interface PublicWorkshopLoad {
  pending_count: number;
  pending_sqm: number;
  estimated_hours: number;
  load_level: 'low' | 'medium' | 'high';
  active_printers: number;
  roll_widths_cm: number[];
  updated_at?: string;
}

interface WorkshopLoadBannerProps {
  variant?: 'quote' | 'tracking';
  widthCm?: number;
  heightCm?: number;
  serviceLabel?: string;
}

export function WorkshopLoadBanner({
  variant = 'quote',
  widthCm = 0,
  heightCm = 0,
  serviceLabel = '',
}: WorkshopLoadBannerProps) {
  const [load, setLoad] = useState<PublicWorkshopLoad | null>(null);

  useEffect(() => {
    let active = true;
    if (!supabase) return undefined;
    void supabase
      .rpc('get_public_workshop_queue_load')
      .then(({ data, error }) => {
        if (!active || error || !data || typeof data !== 'object') return;
        setLoad(data as PublicWorkshopLoad);
      });
    return () => {
      active = false;
    };
  }, []);

  const rollFit = useMemo(
    () => (variant === 'quote' ? evaluateQuoteRollFit({ widthCm, heightCm, serviceLabel }) : null),
    [variant, widthCm, heightCm, serviceLabel],
  );

  if (!load && !rollFit) return null;

  const loadLevel = load?.load_level || 'low';
  const loadCopy = loadLevel === 'high'
    ? 'Alta demanda en taller hoy · tiempos sujetos a turno'
    : loadLevel === 'medium'
      ? 'Demanda moderada en taller · entregas programables hoy / mañana'
      : 'Carga ligera en impresoras · producción ágil';

  return (
    <div
      className={`vc-workshop-load-banner${loadLevel === 'medium' ? ' is-medium' : ''}${loadLevel === 'high' ? ' is-high' : ''}`}
      role="status"
    >
      {load && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Activity size={15} aria-hidden="true" />
          <strong>Disponibilidad de taller en vivo:</strong>
          <span>{loadCopy}</span>
          {load.active_printers > 0 && (
            <span style={{ opacity: 0.85 }}>
              ({load.active_printers} equipo{load.active_printers === 1 ? '' : 's'} activo{load.active_printers === 1 ? '' : 's'}
              {load.pending_sqm > 0 ? ` · ~${load.estimated_hours}h de cola` : ''})
            </span>
          )}
        </div>
      )}

      {rollFit && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          {rollFit.requiresSplice ? (
            <>
              <AlertTriangle size={14} style={{ color: '#f59e0b' }} aria-hidden="true" />
              <span>{rollFit.label}</span>
            </>
          ) : (
            <>
              <CheckCircle2 size={14} style={{ color: '#10b981' }} aria-hidden="true" />
              <Ruler size={13} aria-hidden="true" />
              <span>{rollFit.label}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

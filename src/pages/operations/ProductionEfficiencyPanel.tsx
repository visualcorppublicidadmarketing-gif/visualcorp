import { useMemo } from 'react';
import { CalendarClock, Layers } from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { estimateDeliveryWindow } from './productionEfficiencyModel';
import './production-efficiency-panel.css';

type QueueItemLite = {
  id: string;
  tab: string;
  status: string;
};

type Props = {
  items: QueueItemLite[];
};

export function ProductionEfficiencyPanel({ items }: Props) {
  const { hasPermission } = useAuth();
  const canView = hasPermission('workshop', 'view') || hasPermission('finance', 'view');

  const estimate = useMemo(() => {
    const activeProdCount = items.filter((i) => i.tab === 'production').length;
    const hasBlocked = items.some((i) => i.tab === 'production' && i.status === 'blocked');
    const pendingHours = activeProdCount * 2;
    return {
      activeProdCount,
      window: estimateDeliveryWindow({
        pendingHours,
        dailyCapacityHours: 8,
        materialsReady: !hasBlocked,
        startDate: new Date().toISOString().slice(0, 10),
      }),
    };
  }, [items]);

  if (!canView || estimate.activeProdCount === 0) return null;

  return (
    <section className="panel prod-eff" aria-labelledby="prod-eff-title">
      <div className="prod-eff-grid">
        <div className="prod-eff-card">
          <div className="prod-eff-head">
            <CalendarClock size={15} strokeWidth={1.6} aria-hidden="true" />
            <h3 id="prod-eff-title">Ventana estimada de entrega</h3>
          </div>
          <b>{estimate.window.earliestDate} – {estimate.window.latestDate}</b>
          <small>
            Calculada con {estimate.activeProdCount} trabajos activos (~{estimate.window.daysNeeded} días hábiles)
            {estimate.window.blockedByMaterial ? ' · incluye margen por bloqueos' : ''}.
          </small>
        </div>

        <div className="prod-eff-card">
          <div className="prod-eff-head">
            <Layers size={15} strokeWidth={1.6} aria-hidden="true" />
            <h3>Agrupación de impresiones</h3>
          </div>
          <b>{estimate.activeProdCount} en cola</b>
          <small>
            Agrupa órdenes compatibles por material, máquina y acabado antes de lanzar tirajes para reducir merma de rollo.
          </small>
        </div>
      </div>
    </section>
  );
}

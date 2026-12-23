import { useMemo, useState } from 'react';
import { AlertCircle, ArrowUpRight, CheckCircle2, CreditCard, Factory, PackageCheck, Palette } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { buildMyDayInbox, type MyDayBucketId, type MyDayEntry, type MyDayQueueItemInput } from './myDayModel';
import './my-day-inbox.css';

type Props = {
  queueItems: MyDayQueueItemInput[];
  onOpenQueueItem: (tab: string, itemId?: string) => void;
};

const BUCKET_META: Array<{ id: 'all' | MyDayBucketId; label: string; icon: typeof CheckCircle2 }> = [
  { id: 'all', label: 'Todo hoy', icon: CheckCircle2 },
  { id: 'blocked', label: 'Bloqueos', icon: AlertCircle },
  { id: 'approve', label: 'Aprobar', icon: Palette },
  { id: 'deliver', label: 'Entregar', icon: PackageCheck },
  { id: 'produce', label: 'Producir', icon: Factory },
  { id: 'collect', label: 'Cobrar', icon: CreditCard },
];

export function MyDayInboxPanel({ queueItems, onOpenQueueItem }: Props) {
  const { hasPermission } = useAuth();
  const navigate = useNavigate();
  const [activeBucket, setActiveBucket] = useState<'all' | MyDayBucketId>('all');

  const inbox = useMemo(() => buildMyDayInbox({
    queueItems,
    profile: {
      canApprove: hasPermission('quotes', 'view') || hasPermission('sales', 'edit'),
      canDeliver: hasPermission('workshop', 'view') || hasPermission('sales', 'edit'),
      canAdvance: hasPermission('workshop', 'view'),
      canDeliverArt: hasPermission('workshop', 'view'),
      canCollect: hasPermission('sales', 'edit') || hasPermission('finance', 'view') || hasPermission('cash', 'manage_cash'),
    },
  }), [queueItems, hasPermission]);

  const visibleEntries = activeBucket === 'all' ? inbox.entries : inbox.buckets[activeBucket];

  const handleOpen = (entry: MyDayEntry) => {
    if (entry.sourceKind === 'receivable') {
      navigate('/operaciones/finanzas?tab=cartera');
      return;
    }
    if (entry.sourceKind === 'queue' && entry.targetTab) {
      onOpenQueueItem(entry.targetTab, entry.targetId);
    }
  };

  return (
    <section className="panel my-day-inbox" aria-labelledby="my-day-inbox-title">
      <div className="my-day-head">
        <div>
          <h2 id="my-day-inbox-title">Mi día inteligente</h2>
          <p>Pendientes ordenados por bloqueo, vencimiento y prioridad según tus permisos.</p>
        </div>
        <span className="my-day-total">{inbox.counts.all} pendientes</span>
      </div>

      <div className="my-day-tabs" role="tablist" aria-label="Filtrar pendientes de hoy">
        {BUCKET_META.map((tab) => {
          const Icon = tab.icon;
          const count = inbox.counts[tab.id];
          const isActive = activeBucket === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`my-day-tab ${isActive ? 'is-active' : ''} ${tab.id === 'blocked' && count > 0 ? 'has-alert' : ''}`}
              onClick={() => setActiveBucket(tab.id)}
            >
              <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
              <span>{tab.label}</span>
              <b>{count}</b>
            </button>
          );
        })}
      </div>

      {visibleEntries.length > 0 ? (
        <ul className="my-day-list">
          {visibleEntries.slice(0, 8).map((entry) => (
            <li key={entry.id} className={`my-day-item is-${entry.bucket}`}>
              <div className="my-day-item-copy">
                <div className="my-day-item-title">
                  <strong>{entry.title}</strong>
                  {entry.overdue && <span className="my-day-overdue">Vencido</span>}
                </div>
                <small>{entry.subtitle}</small>
              </div>
              <button
                type="button"
                className="my-day-action"
                onClick={() => handleOpen(entry)}
              >
                <span>{entry.actionLabel}</span>
                <ArrowUpRight size={14} strokeWidth={1.6} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="my-day-empty">No hay pendientes en esta bandeja para tu perfil.</p>
      )}
    </section>
  );
}

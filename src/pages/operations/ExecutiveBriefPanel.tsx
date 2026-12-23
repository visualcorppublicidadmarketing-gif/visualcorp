import { useMemo } from 'react';
import { AlertCircle, ArrowUpRight, Banknote, PackageCheck, TrendingDown, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { analyzeStageBottlenecks, buildExecutiveBrief, type ExecutiveCard } from './executiveModeModel';
import './executive-brief-panel.css';

type QueueItemLite = {
  id: string;
  tab: string;
  title: string;
  status: string;
  statusLabel: string;
  updatedAt: string;
  overdue?: boolean;
  dueAt?: string;
};

type Props = {
  items: QueueItemLite[];
};

const CARD_ICON: Record<ExecutiveCard['id'], typeof Banknote> = {
  sales_cash: Banknote,
  deliveries: PackageCheck,
  blockers: AlertCircle,
  losses: TrendingDown,
  support: Users,
};

function isSameDay(value?: string): boolean {
  if (!value) return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toDateString() === new Date().toDateString();
}

export function ExecutiveBriefPanel({ items }: Props) {
  const { hasPermission } = useAuth();
  const canSeeExecutive = hasPermission('finance', 'view') || hasPermission('team', 'view');

  const cards = useMemo(() => {
    const blockedCount = items.filter((i) => i.status === 'blocked').length;
    const deliveriesDueToday = items.filter((i) => i.tab === 'production' && isSameDay(i.dueAt)).length;
    const overdueDeliveries = items.filter((i) => i.tab === 'production' && i.overdue).length;
    const bottlenecks = analyzeStageBottlenecks({
      nowIso: new Date().toISOString(),
      stalledHoursThreshold: 24,
      stages: items
        .filter((i) => i.tab === 'production' || i.tab === 'transfers')
        .map((i) => ({
          jobId: i.id,
          jobCode: i.title.slice(0, 18),
          areaName: i.tab === 'transfers' ? 'Traslados' : 'Producción',
          stageTitle: i.statusLabel,
          status: i.status === 'blocked' ? 'blocked' : 'in_progress',
          startedAt: i.updatedAt || new Date().toISOString(),
          dueAt: i.dueAt || null,
        })),
    });

    return buildExecutiveBrief({
      salesCents: null,
      collectedCents: null,
      deliveriesDueToday,
      overdueDeliveries,
      blockedCount,
      bottlenecks,
      negativeMarginCount: 0,
      agedDebtCents: 0,
    });
  }, [items]);

  if (!canSeeExecutive) return null;

  return (
    <section className="panel exec-brief" aria-labelledby="exec-brief-title">
      <div className="exec-brief-head">
        <div>
          <h2 id="exec-brief-title">Modo Jefe</h2>
          <p>Cinco respuestas rápidas sobre ventas, entregas, bloqueos, pérdidas y carga operativa.</p>
        </div>
      </div>
      <div className="exec-brief-grid">
        {cards.map((card) => {
          const Icon = CARD_ICON[card.id];
          return (
            <Link key={card.id} to={card.href} className={`exec-brief-card is-${card.tone}`}>
              <div className="exec-brief-card-top">
                <Icon size={16} strokeWidth={1.6} aria-hidden="true" />
                <span>{card.question}</span>
              </div>
              <b>{card.value}</b>
              <small>
                {card.detail}
                <ArrowUpRight size={13} strokeWidth={1.6} aria-hidden="true" />
              </small>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

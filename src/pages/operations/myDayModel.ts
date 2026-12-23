import { resolveOrderCommandSummary, sortOrdersByPriority, type OrderCommandInput, type OrderCommandSummary } from './orderNextActionModel.ts';

export type MyDayBucketId = 'blocked' | 'approve' | 'deliver' | 'produce' | 'collect';

export type MyDayProfilePermissions = {
  canApprove: boolean;
  canDeliver: boolean;
  canAdvance: boolean;
  canDeliverArt: boolean;
  canCollect: boolean;
};

export type MyDayReceivableInput = {
  id: string;
  saleCode: string;
  customerName: string;
  balanceCents: number;
  agingDays: number;
  branchId?: string | null;
};

export type MyDayEntry = {
  id: string;
  bucket: MyDayBucketId;
  title: string;
  subtitle: string;
  actionLabel: string;
  priorityScore: number;
  overdue: boolean;
  dueAt: string | null;
  branchId: string | null;
  sourceKind: 'order' | 'receivable' | 'queue';
  targetId: string;
  targetTab?: string;
};

export type MyDayInboxResult = {
  entries: MyDayEntry[];
  buckets: Record<MyDayBucketId, MyDayEntry[]>;
  counts: Record<MyDayBucketId | 'all', number>;
};

export type MyDayQueueItemInput = {
  id: string;
  tab: string;
  title: string;
  detail: string;
  action: string;
  status: string;
  statusLabel: string;
  overdue?: boolean;
  dueAt?: string;
  branchId?: string;
  severity?: number;
};

function bucketForOrder(summary: OrderCommandSummary): MyDayBucketId | null {
  switch (summary.nextAction.id) {
    case 'resolve_missing_info':
    case 'unblock_production':
      return 'blocked';
    case 'approve_art':
      return 'approve';
    case 'register_delivery':
      return 'deliver';
    case 'deliver_art_revision':
    case 'advance_stage':
      return 'produce';
    case 'collect_payment':
      return 'collect';
    case 'none':
    default:
      return null;
  }
}

export function buildMyDayInbox(params: {
  orders?: OrderCommandInput[];
  receivables?: MyDayReceivableInput[];
  queueItems?: MyDayQueueItemInput[];
  profile: MyDayProfilePermissions;
  today?: string;
}): MyDayInboxResult {
  const { orders = [], receivables = [], queueItems = [], profile } = params;

  const buckets: Record<MyDayBucketId, MyDayEntry[]> = {
    blocked: [],
    approve: [],
    deliver: [],
    produce: [],
    collect: [],
  };

  // 1. Structured orders via Phase 1 OrderNextAction resolver
  const summaries = sortOrdersByPriority(orders.map((order) => resolveOrderCommandSummary({
    ...order,
    payment: { ...order.payment, canCollect: order.payment.canCollect && profile.canCollect },
    design: {
      ...order.design,
      canApprove: order.design.canApprove && profile.canApprove,
      canDeliverArt: order.design.canDeliverArt && profile.canDeliverArt,
    },
    production: { ...order.production, canAdvance: order.production.canAdvance && profile.canAdvance },
    delivery: { ...order.delivery, canDeliver: order.delivery.canDeliver && profile.canDeliver },
  })));

  for (const summary of summaries) {
    const bucket = bucketForOrder(summary);
    if (!bucket) continue;
    if (!summary.nextAction.permitted && bucket !== 'blocked') continue;

    buckets[bucket].push({
      id: `order:${summary.id}`,
      bucket,
      title: `Pedido ${summary.orderCode} · ${summary.customerName}`,
      subtitle: summary.nextAction.reason,
      actionLabel: summary.nextAction.label,
      priorityScore: summary.nextAction.priorityScore,
      overdue: summary.isOverdue,
      dueAt: summary.dueAt,
      branchId: null,
      sourceKind: 'order',
      targetId: summary.id,
    });
  }

  // 2. Open receivables (only when profile can collect)
  if (profile.canCollect) {
    const sortedReceivables = [...receivables]
      .filter((item) => item.balanceCents > 0)
      .sort((a, b) => b.balanceCents - a.balanceCents || b.agingDays - a.agingDays || a.id.localeCompare(b.id));

    for (const rec of sortedReceivables) {
      const amountText = new Intl.NumberFormat('es-EC', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(rec.balanceCents / 100);
      buckets.collect.push({
        id: `rec:${rec.id}`,
        bucket: 'collect',
        title: `${rec.customerName} · ${rec.saleCode}`,
        subtitle: `${amountText} pendiente · ${rec.agingDays} días`,
        actionLabel: 'Registrar abono',
        priorityScore: rec.agingDays > 30 ? 74 : 50,
        overdue: rec.agingDays > 30,
        dueAt: null,
        branchId: rec.branchId || null,
        sourceKind: 'receivable',
        targetId: rec.id,
      });
    }
  }

  // 3. Operational queue items (from OperationsOverview / OperationsLifecycle)
  for (const item of queueItems) {
    const lower = `${item.status} ${item.statusLabel} ${item.action} ${item.detail}`.toLowerCase();
    let bucket: MyDayBucketId;
    if (item.status === 'blocked' || lower.includes('bloque') || lower.includes('falta info')) {
      bucket = 'blocked';
    } else if (lower.includes('aprob') || item.tab === 'quotes') {
      if (!profile.canApprove) continue;
      bucket = 'approve';
    } else if (lower.includes('entreg') || lower.includes('despach')) {
      if (!profile.canDeliver) continue;
      bucket = 'deliver';
    } else if (item.tab === 'cash' || item.tab === 'returns' || lower.includes('cobro') || lower.includes('reembolso')) {
      if (!profile.canCollect) continue;
      bucket = 'collect';
    } else {
      if (!profile.canAdvance) continue;
      bucket = 'produce';
    }

    const baseScore = bucket === 'blocked' ? 92 : bucket === 'approve' ? 82 : bucket === 'deliver' ? 70 : bucket === 'collect' ? 60 : 55;
    buckets[bucket].push({
      id: `queue:${item.tab}:${item.id}`,
      bucket,
      title: item.title,
      subtitle: `${item.statusLabel} · ${item.detail}`,
      actionLabel: item.action || 'Abrir',
      priorityScore: baseScore + (item.overdue ? 8 : 0) + Math.min(5, item.severity || 0),
      overdue: Boolean(item.overdue),
      dueAt: item.dueAt || null,
      branchId: item.branchId || null,
      sourceKind: 'queue',
      targetId: item.id,
      targetTab: item.tab,
    });
  }

  const sortEntries = (list: MyDayEntry[]) => [...list].sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) return b.priorityScore - a.priorityScore;
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    const aDue = a.dueAt || '9999-12-31';
    const bDue = b.dueAt || '9999-12-31';
    if (aDue !== bDue) return aDue.localeCompare(bDue);
    return a.id.localeCompare(b.id);
  });

  const sortedBuckets: Record<MyDayBucketId, MyDayEntry[]> = {
    blocked: sortEntries(buckets.blocked),
    approve: sortEntries(buckets.approve),
    deliver: sortEntries(buckets.deliver),
    produce: sortEntries(buckets.produce),
    collect: sortEntries(buckets.collect),
  };

  const entries = sortEntries([
    ...sortedBuckets.blocked,
    ...sortedBuckets.approve,
    ...sortedBuckets.deliver,
    ...sortedBuckets.produce,
    ...sortedBuckets.collect,
  ]);

  return {
    entries,
    buckets: sortedBuckets,
    counts: {
      all: entries.length,
      blocked: sortedBuckets.blocked.length,
      approve: sortedBuckets.approve.length,
      deliver: sortedBuckets.deliver.length,
      produce: sortedBuckets.produce.length,
      collect: sortedBuckets.collect.length,
    },
  };
}

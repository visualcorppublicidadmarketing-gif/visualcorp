export type OrderSectionId = 'payment' | 'design' | 'production' | 'delivery';
export type OrderTone = 'neutral' | 'warning' | 'danger' | 'success';
export type OrderDesignStatus =
  | 'none'
  | 'missing_info'
  | 'in_design'
  | 'awaiting_review'
  | 'changes_requested'
  | 'approved';

export type OrderCommandInput = {
  id: string;
  orderCode: string;
  customerName?: string | null;
  advisorName?: string | null;
  dueAt?: string | null;
  isOverdue?: boolean;
  payment: {
    hasBalanceFlag?: boolean;
    adjustedTotalCents?: number | null;
    collectedCents?: number | null;
    balanceCents?: number | null;
    canCollect: boolean;
  };
  design: {
    status: OrderDesignStatus;
    canApprove: boolean;
    canDeliverArt: boolean;
  };
  production: {
    status: string;
    currentStageTitle?: string | null;
    currentAreaName?: string | null;
    completedSteps: number;
    totalSteps: number;
    blocked?: boolean;
    canAdvance: boolean;
  };
  delivery: {
    fulfillmentStatus?: string | null;
    dueAt?: string | null;
    isOverdue?: boolean;
    canDeliver: boolean;
  };
};

export type OrderBlockSummary = {
  section: OrderSectionId;
  label: string;
  statusText: string;
  detailText: string;
  tone: OrderTone;
  actionLabel: string | null;
  permitted: boolean;
};

export type OrderNextAction = {
  id:
    | 'resolve_missing_info'
    | 'unblock_production'
    | 'approve_art'
    | 'deliver_art_revision'
    | 'advance_stage'
    | 'register_delivery'
    | 'collect_payment'
    | 'none';
  label: string;
  reason: string;
  targetSection: OrderSectionId | null;
  permitted: boolean;
  priorityScore: number;
};

export type OrderCommandSummary = {
  id: string;
  orderCode: string;
  customerName: string;
  advisorName: string;
  dueAt: string | null;
  isOverdue: boolean;
  blocks: OrderBlockSummary[];
  nextAction: OrderNextAction;
};

function formatCurrency(cents: number): string {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format((cents || 0) / 100);
}

const DESIGN_LABELS: Record<OrderDesignStatus, { text: string; tone: OrderTone }> = {
  none: { text: 'Sin diseño', tone: 'neutral' },
  missing_info: { text: 'Falta información', tone: 'danger' },
  in_design: { text: 'En diseño', tone: 'neutral' },
  awaiting_review: { text: 'Por aprobar', tone: 'warning' },
  changes_requested: { text: 'Correcciones pedidas', tone: 'warning' },
  approved: { text: 'Aprobado', tone: 'success' },
};

const FULFILLMENT_TEXT: Record<string, string> = {
  quality_check: 'Control de calidad',
  ready_for_delivery: 'Listo para entregar',
  scheduled: 'Entrega programada',
  delivered: 'Entregado',
  installed: 'Instalado',
};

export function resolveOrderCommandSummary(input: OrderCommandInput): OrderCommandSummary {
  const isCancelled = input.production.status === 'cancelled';
  const isCompleted = input.production.status === 'completed';
  const isDelivered = input.delivery.fulfillmentStatus === 'delivered' || input.delivery.fulfillmentStatus === 'installed';
  const balanceCents = input.payment.balanceCents ?? null;
  const hasBalance = (balanceCents !== null && balanceCents > 0) || Boolean(input.payment.hasBalanceFlag && balanceCents === null);
  const isOverdue = Boolean(input.isOverdue || input.delivery.isOverdue);

  // 1. Payment block
  const paymentBlock: OrderBlockSummary = (() => {
    if (balanceCents !== null && balanceCents > 0) {
      return {
        section: 'payment',
        label: 'Pago',
        statusText: `${formatCurrency(balanceCents)} pendiente`,
        detailText: input.payment.adjustedTotalCents != null
          ? `Cobrado ${formatCurrency(input.payment.collectedCents ?? 0)} de ${formatCurrency(input.payment.adjustedTotalCents)}`
          : 'Saldo abierto en POS',
        tone: 'warning',
        actionLabel: input.payment.canCollect ? 'Registrar abono' : null,
        permitted: input.payment.canCollect,
      };
    }
    if (input.payment.hasBalanceFlag) {
      return {
        section: 'payment',
        label: 'Pago',
        statusText: 'Saldo pendiente',
        detailText: 'Revisa el saldo antes de cerrar',
        tone: 'warning',
        actionLabel: input.payment.canCollect ? 'Ver saldo' : null,
        permitted: input.payment.canCollect,
      };
    }
    return {
      section: 'payment',
      label: 'Pago',
      statusText: 'Saldado',
      detailText: input.payment.adjustedTotalCents != null ? formatCurrency(input.payment.adjustedTotalCents) : 'Sin saldo pendiente',
      tone: 'success',
      actionLabel: null,
      permitted: true,
    };
  })();

  // 2. Design block
  const designMeta = DESIGN_LABELS[input.design.status];
  const designAction = (() => {
    if (input.design.status === 'awaiting_review' && input.design.canApprove) return 'Aprobar arte';
    if ((input.design.status === 'changes_requested' || input.design.status === 'in_design') && input.design.canDeliverArt) return 'Ver arte';
    if (input.design.status !== 'none') return 'Ver arte';
    return null;
  })();
  const designBlock: OrderBlockSummary = {
    section: 'design',
    label: 'Diseño',
    statusText: designMeta.text,
    detailText: input.design.status === 'missing_info'
      ? 'Asesoría debe completar datos'
      : input.design.status === 'awaiting_review'
        ? 'Esperando aprobación'
        : input.design.status === 'approved'
          ? 'Listo para producir'
          : input.design.status === 'changes_requested'
            ? 'Nueva versión pendiente'
            : input.design.status === 'in_design'
              ? 'En elaboración'
              : 'No requiere diseño',
    tone: designMeta.tone,
    actionLabel: designAction,
    permitted: input.design.status === 'awaiting_review'
      ? input.design.canApprove
      : input.design.status === 'none' || input.design.canDeliverArt || input.design.status === 'approved',
  };

  // 3. Production block
  const isBlocked = Boolean(input.production.blocked || input.production.status === 'blocked');
  const prodStatusText = isCancelled
    ? 'Cancelado'
    : isCompleted
      ? 'Finalizado'
      : isBlocked
        ? 'Bloqueado'
        : input.production.currentStageTitle || 'En seguimiento';
  const prodDetail = isCancelled
    ? 'Orden cancelada'
    : `${input.production.completedSteps}/${input.production.totalSteps} etapas${input.production.currentAreaName ? ` · ${input.production.currentAreaName}` : ''}`;
  const productionBlock: OrderBlockSummary = {
    section: 'production',
    label: 'Producción',
    statusText: prodStatusText,
    detailText: prodDetail,
    tone: isCancelled ? 'neutral' : isBlocked ? 'danger' : isCompleted ? 'success' : 'neutral',
    actionLabel: isCancelled ? null : 'Ver avance',
    permitted: input.production.canAdvance,
  };

  // 4. Delivery block
  const fulfillmentLabel = isDelivered
    ? FULFILLMENT_TEXT[input.delivery.fulfillmentStatus || 'delivered'] || 'Entregado'
    : input.delivery.fulfillmentStatus
      ? FULFILLMENT_TEXT[input.delivery.fulfillmentStatus] || input.delivery.fulfillmentStatus
      : 'Pendiente';
  const deliveryBlock: OrderBlockSummary = {
    section: 'delivery',
    label: 'Entrega',
    statusText: fulfillmentLabel,
    detailText: isOverdue && !isDelivered && !isCancelled
      ? 'Plazo vencido'
      : input.delivery.dueAt
        ? `Compromiso: ${input.delivery.dueAt.slice(0, 10)}`
        : 'Fecha por acordar',
    tone: isDelivered ? 'success' : isOverdue && !isCancelled ? 'danger' : input.delivery.fulfillmentStatus === 'ready_for_delivery' ? 'warning' : 'neutral',
    actionLabel: isDelivered || isCancelled ? null : input.delivery.canDeliver ? 'Registrar entrega' : 'Ver entrega',
    permitted: input.delivery.canDeliver,
  };

  // Next action resolution (single highest-priority actionable step)
  const nextAction: OrderNextAction = (() => {
    if (isCancelled) {
      return {
        id: 'none',
        label: 'Orden cancelada',
        reason: 'Sin acciones pendientes',
        targetSection: null,
        permitted: false,
        priorityScore: 0,
      };
    }
    if (input.design.status === 'missing_info') {
      return {
        id: 'resolve_missing_info',
        label: 'Completar información de diseño',
        reason: 'Falta información para continuar',
        targetSection: 'design',
        permitted: input.design.canApprove || input.design.canDeliverArt,
        priorityScore: 100,
      };
    }
    if (isBlocked) {
      return {
        id: 'unblock_production',
        label: 'Atender bloqueo de producción',
        reason: input.production.currentStageTitle || 'Etapa detenida',
        targetSection: 'production',
        permitted: input.production.canAdvance,
        priorityScore: 95,
      };
    }
    if (input.design.status === 'awaiting_review') {
      return {
        id: 'approve_art',
        label: 'Revisar y aprobar arte',
        reason: 'Arte entregado esperando aprobación',
        targetSection: 'design',
        permitted: input.design.canApprove,
        priorityScore: 85,
      };
    }
    if (input.design.status === 'changes_requested') {
      return {
        id: 'deliver_art_revision',
        label: 'Subir arte corregido',
        reason: 'Asesoría pidió correcciones',
        targetSection: 'design',
        permitted: input.design.canDeliverArt,
        priorityScore: 80,
      };
    }
    if (!isCompleted) {
      return {
        id: 'advance_stage',
        label: input.production.currentStageTitle ? `Avanzar: ${input.production.currentStageTitle}` : 'Avanzar producción',
        reason: `${input.production.completedSteps}/${input.production.totalSteps} etapas completadas`,
        targetSection: 'production',
        permitted: input.production.canAdvance,
        priorityScore: isOverdue ? 78 : 60,
      };
    }
    if (!isDelivered) {
      return {
        id: 'register_delivery',
        label: 'Registrar entrega',
        reason: hasBalance ? 'Producción lista · saldo pendiente' : 'Producción lista para entregar',
        targetSection: 'delivery',
        permitted: input.delivery.canDeliver,
        priorityScore: isOverdue ? 76 : 55,
      };
    }
    if (hasBalance) {
      return {
        id: 'collect_payment',
        label: 'Registrar abono',
        reason: balanceCents !== null ? `${formatCurrency(balanceCents)} pendiente` : 'Saldo pendiente por cobrar',
        targetSection: 'payment',
        permitted: input.payment.canCollect,
        priorityScore: 50,
      };
    }
    return {
      id: 'none',
      label: 'Sin pendientes',
      reason: 'Pedido entregado y saldado',
      targetSection: null,
      permitted: true,
      priorityScore: 0,
    };
  })();

  return {
    id: input.id,
    orderCode: input.orderCode,
    customerName: (input.customerName || '').trim() || 'Cliente pendiente',
    advisorName: (input.advisorName || '').trim() || 'Sin asesora',
    dueAt: input.dueAt || input.delivery.dueAt || null,
    isOverdue,
    blocks: [paymentBlock, designBlock, productionBlock, deliveryBlock],
    nextAction,
  };
}

export function sortOrdersByPriority(orders: OrderCommandSummary[]): OrderCommandSummary[] {
  return [...orders].sort((a, b) => {
    if (b.nextAction.priorityScore !== a.nextAction.priorityScore) {
      return b.nextAction.priorityScore - a.nextAction.priorityScore;
    }
    if (a.isOverdue !== b.isOverdue) {
      return a.isOverdue ? -1 : 1;
    }
    const aDue = a.dueAt || '9999-12-31';
    const bDue = b.dueAt || '9999-12-31';
    if (aDue !== bDue) {
      return aDue.localeCompare(bDue);
    }
    return a.orderCode.localeCompare(b.orderCode, 'es');
  });
}

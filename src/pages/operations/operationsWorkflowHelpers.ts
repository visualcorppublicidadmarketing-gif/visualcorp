export type SmartReorderInput = {
  originalOrderCode: string;
  specs: Record<string, unknown>;
  originalUnitPriceCents: number;
  currentUnitPriceCents: number;
  quantity: number;
};

export type SmartReorderPlan = {
  originalOrderCode: string;
  specs: Record<string, unknown>;
  quantity: number;
  originalUnitPriceCents: number;
  currentUnitPriceCents: number;
  deltaCents: number;
  priceChanged: boolean;
  requiresReview: boolean;
};

export function prepareSmartReorder(input: SmartReorderInput): SmartReorderPlan {
  const quantity = Math.max(1, Math.round(input.quantity || 1));
  const originalUnitPriceCents = Math.max(0, Math.round(input.originalUnitPriceCents || 0));
  const currentUnitPriceCents = Math.max(0, Math.round(input.currentUnitPriceCents || 0));
  const deltaCents = (currentUnitPriceCents - originalUnitPriceCents) * quantity;
  const priceChanged = currentUnitPriceCents !== originalUnitPriceCents;

  return {
    originalOrderCode: input.originalOrderCode,
    specs: { ...input.specs },
    quantity,
    originalUnitPriceCents,
    currentUnitPriceCents,
    deltaCents,
    priceChanged,
    requiresReview: priceChanged,
  };
}

export type ArtworkPreflightInput = {
  hasFile: boolean;
  widthCm?: number | null;
  heightCm?: number | null;
  revision?: number | null;
  approvalRequired: boolean;
  approvalStatus?: string | null;
};

export type ArtworkPreflightResult = {
  readyForProduction: boolean;
  missingItems: string[];
  revisionLabel: string;
};

export function evaluateArtworkPreflight(input: ArtworkPreflightInput): ArtworkPreflightResult {
  const missingItems: string[] = [];
  if (!input.hasFile) missingItems.push('Archivo de arte pendiente');
  const hasWidth = typeof input.widthCm === 'number' && Number.isFinite(input.widthCm) && input.widthCm > 0;
  const hasHeight = typeof input.heightCm === 'number' && Number.isFinite(input.heightCm) && input.heightCm > 0;
  if (!hasWidth || !hasHeight) missingItems.push('Medidas finales por confirmar');
  if (input.approvalRequired && input.approvalStatus !== 'approved') {
    missingItems.push('Aprobación del cliente pendiente');
  }

  return {
    readyForProduction: missingItems.length === 0,
    missingItems,
    revisionLabel: `Versión ${Math.max(1, Math.round(input.revision || 1))}`,
  };
}

export type CashMovementLite = {
  id: string;
  direction: 'in' | 'out';
  amountCents: number;
  reason: string;
  reference?: string | null;
};

export type CashCloseoutDiagnosis = {
  expectedCents: number;
  countedCents: number;
  differenceCents: number;
  status: 'balanced' | 'shortage' | 'overage';
  reviewCandidates: CashMovementLite[];
};

export function diagnoseCashCloseout(params: {
  expectedCents: number;
  countedCents: number;
  movements: CashMovementLite[];
}): CashCloseoutDiagnosis {
  const differenceCents = Math.round(params.countedCents) - Math.round(params.expectedCents);
  const status: 'balanced' | 'shortage' | 'overage' = differenceCents === 0
    ? 'balanced'
    : differenceCents < 0
      ? 'shortage'
      : 'overage';

  const reviewCandidates = status === 'balanced'
    ? []
    : [...params.movements]
      .sort((a, b) => {
        const aMissingRef = a.direction === 'out' && !a.reference?.trim() ? 1 : 0;
        const bMissingRef = b.direction === 'out' && !b.reference?.trim() ? 1 : 0;
        if (bMissingRef !== aMissingRef) return bMissingRef - aMissingRef;
        return b.amountCents - a.amountCents;
      })
      .slice(0, 3);

  return {
    expectedCents: Math.round(params.expectedCents),
    countedCents: Math.round(params.countedCents),
    differenceCents,
    status,
    reviewCandidates,
  };
}

export type FollowUpKind = 'art_approval' | 'ready_for_pickup' | 'delivered_thanks' | 'reorder_check';

const money = (cents: number) => new Intl.NumberFormat('es-EC', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(cents / 100);

export function buildCustomerFollowUpDraft(params: {
  kind: FollowUpKind;
  customerName?: string | null;
  orderCode: string;
  balanceCents?: number | null;
}): string {
  const name = (params.customerName || '').trim() || 'cliente';
  const balanceNote = params.balanceCents && params.balanceCents > 0
    ? ` Saldo pendiente: ${money(params.balanceCents)}.`
    : '';

  switch (params.kind) {
    case 'art_approval':
      return `Hola ${name}, ya tenemos listo el diseño del pedido ${params.orderCode} para tu revisión. Confírmanos si está aprobado para iniciar producción.`;
    case 'ready_for_pickup':
      return `Hola ${name}, tu pedido ${params.orderCode} está listo para entrega en Visual Corp.${balanceNote} Avísanos en qué horario pasas a retirarlo.`;
    case 'delivered_thanks':
      return `Hola ${name}, gracias por confiar en Visual Corp para tu pedido ${params.orderCode}.${balanceNote} Quedamos atentos para cualquier ajuste o próximo proyecto.`;
    case 'reorder_check':
      return `Hola ${name}, ¿necesitas repetir tu pedido ${params.orderCode}? Conservamos tus especificaciones para prepararlo más rápido.`;
  }
}

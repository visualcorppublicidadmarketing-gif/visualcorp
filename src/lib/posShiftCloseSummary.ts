import {
  diagnoseCashCloseout,
  type CashCloseoutDiagnosis,
  type CashMovementLite,
} from '../pages/operations/operationsWorkflowHelpers.ts';

export type POSShiftPaymentInput = {
  method: string;
  amount: number;
};

export type POSShiftCloseSummary = {
  newSalesCount: number;
  newSalesTotal: number;
  priorCollectionsCount: number;
  priorCollectionsTotal: number;
  totalsByMethod: Record<string, number>;
  diagnosis: CashCloseoutDiagnosis | null;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function buildPOSShiftCloseSummary(input: {
  sessionSales: readonly Record<string, any>[];
  priorSaleCollections: readonly Record<string, any>[];
  expectedCashCents?: number | null;
  countedCashCents?: number | null;
  movements?: readonly CashMovementLite[];
}): POSShiftCloseSummary {
  const newSalesTotal = round2(
    input.sessionSales.reduce((sum, sale) => sum + (Number(sale.total) || 0), 0),
  );
  const priorCollectionsTotal = round2(
    input.priorSaleCollections.reduce((sum, payment) => sum + (Number(payment.amount) || 0), 0),
  );

  const totalsByMethod: Record<string, number> = {};
  const addMethod = (method: unknown, amount: number) => {
    const key = String(method || 'other').toLowerCase();
    if (!(amount > 0)) return;
    totalsByMethod[key] = round2((totalsByMethod[key] || 0) + amount);
  };

  for (const sale of input.sessionSales) {
    if (Array.isArray(sale.payments) && sale.payments.length > 0) {
      for (const payment of sale.payments) {
        addMethod(payment.method, Number(payment.amount) || 0);
      }
    } else {
      addMethod(sale.payment_method, Number(sale.paid_total ?? sale.paid ?? sale.total) || 0);
    }
  }

  for (const collection of input.priorSaleCollections) {
    addMethod(collection.method, Number(collection.amount) || 0);
  }

  const hasCashCount = input.expectedCashCents != null
    && input.countedCashCents != null
    && Number.isFinite(Number(input.expectedCashCents))
    && Number.isFinite(Number(input.countedCashCents));

  const diagnosis = hasCashCount
    ? diagnoseCashCloseout({
      expectedCents: Number(input.expectedCashCents),
      countedCents: Number(input.countedCashCents),
      movements: [...(input.movements || [])],
    })
    : null;

  return {
    newSalesCount: input.sessionSales.length,
    newSalesTotal,
    priorCollectionsCount: input.priorSaleCollections.length,
    priorCollectionsTotal,
    totalsByMethod,
    diagnosis,
  };
}

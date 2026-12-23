import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectInactiveCustomers,
  evaluateCommercialDiscountException,
  findDuplicateCustomerCandidates,
  scoreQuoteFollowUp,
  summarizeLostSaleReasons,
} from '../src/lib/suite/crmIntelligence.ts';
import {
  evaluateAreaBudgets,
  projectWeeklyCashflow,
  rankCustomerProfitability,
  reconcileFinancialMovements,
  simulateFinancialScenario,
} from '../src/lib/suite/financeIntelligence.ts';
import {
  compareSuppliers,
  consolidateMaterialRequests,
  rankPendingPurchasesByJobImpact,
  validateThreeWayMatch,
} from '../src/lib/suite/purchasingIntelligence.ts';

test('CRM: score de cotizaciones, recuperación, pérdidas, excepciones y duplicados', () => {
  const hot = scoreQuoteFollowUp({
    id: 'q1', amount: 300, status: 'sent', updatedAt: '2026-12-23T08:00:00Z', touchpointsCount: 3, clientReplied: true,
  }, '2026-12-23T10:00:00Z');
  assert.equal(hot.priority, 'alta');

  const inactive = detectInactiveCustomers(
    [{ id: 'c1', full_name: 'Ana' }],
    [
      { customer_id: 'c1', status: 'confirmed', created_at: '2026-09-01T00:00:00Z' },
      { customer_id: 'c1', status: 'confirmed', created_at: '2026-10-01T00:00:00Z' },
    ],
    45,
    '2026-12-23T00:00:00Z',
  );
  assert.equal(inactive.length, 1);

  const lost = summarizeLostSaleReasons([
    { lostReason: 'Precio alto', amount: 100 },
    { lostReason: 'Precio', amount: 50 },
    { lostReason: 'Plazo de entrega', amount: 80 },
  ]);
  assert.equal(lost.topReason, 'precio');
  assert.equal(lost.totalLostAmount, 230);

  const disc = evaluateCommercialDiscountException({ discountPercent: 20, maxAutoPercent: 10, reason: 'Convenio', approverRole: 'advisor' });
  assert.equal(disc.approved, false);
  assert.equal(disc.status, 'needs_approval');

  const dups = findDuplicateCustomerCandidates(
    { fullName: 'Juan Pérez', phone: '+593 99 123 4567' },
    [{ id: 'c9', full_name: 'Juan Perez', phone: '0991234567', email: '' }],
  );
  assert.equal(dups.length, 1);
  assert.ok(dups[0].matchedBy.includes('teléfono'));
});

test('Finanzas: flujo semanal, simulador, presupuesto, conciliación y rentabilidad con permisos', () => {
  const cf = projectWeeklyCashflow({
    openingBalance: 100,
    inflows: [{ weekOffset: 1, amount: 200 }],
    outflows: [{ weekOffset: 0, amount: 150 }],
    weeks: 3,
  });
  assert.deepEqual(cf.shortfallWeeks, [1]);
  assert.equal(cf.weeks[1].endingBalance, 150);

  const sim = simulateFinancialScenario({
    baseRevenue: 1000, baseExpenses: 500, baseCollectionRate: 0.8, revenueDeltaPct: 10, expenseDeltaPct: 0, collectionDeltaPct: 0,
  });
  assert.equal(sim.netCashDelta, 80);

  const budgets = evaluateAreaBudgets([{ area: 'Impresión', planned: 100, spent: 110 }]);
  assert.equal(budgets[0].status, 'exceeded');

  const recon = reconcileFinancialMovements(
    [{ id: 'r1', amount: 50, reference: 'TRF-1' }, { id: 'r2', amount: 30, reference: 'TRF-2' }],
    [{ id: 'c1', amount: 50, reference: 'trf-1' }],
  );
  assert.equal(recon.matchedCount, 1);
  assert.equal(recon.discrepancyAmount, 30);

  assert.equal(rankCustomerProfitability({ canViewCosts: false, customers: [] }).visible, false);
  const prof = rankCustomerProfitability({
    canViewCosts: true,
    customers: [{ customerId: 'c1', name: 'ACME', revenue: 100, cost: null, costsComplete: false }],
  });
  assert.equal(prof.rows[0].label, 'Sin dato');
});

test('Compras: consolidación, comparador proveedores, control 3 vías e impacto por trabajos', () => {
  const cons = consolidateMaterialRequests([
    { id: 'm1', materialName: 'Vinil blanco', unit: 'm', quantity: 10 },
    { id: 'm2', materialName: 'vinil blanco', unit: 'm', quantity: 5 },
  ]);
  assert.equal(cons.length, 1);
  assert.equal(cons[0].totalQuantity, 15);

  const sup = compareSuppliers([
    { supplierId: 's1', name: 'Barato', unitPrice: 10, deliveryDays: 2, qualityScore: 90 },
    { supplierId: 's2', name: 'Caro', unitPrice: 20, deliveryDays: 5, qualityScore: 70 },
  ]);
  assert.equal(sup[0].recommended, true);
  assert.equal(sup[0].supplierId, 's1');

  const badMatch = validateThreeWayMatch({ poQty: 10, poUnitPrice: 5, receivedQty: 8, invoicedQty: 10, invoicedUnitPrice: 6 });
  assert.equal(badMatch.authorizePayment, false);
  assert.equal(badMatch.discrepancies.length, 2);

  const ranked = rankPendingPurchasesByJobImpact([
    { id: 'p1', materialName: 'A', impactedJobsCount: 1 },
    { id: 'p2', materialName: 'B', impactedJobsCount: 4 },
  ]);
  assert.equal(ranked[0].id, 'p2');
});

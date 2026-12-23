import assert from 'node:assert/strict';
import test from 'node:test';
import { detectParkedOrderConflict, groupParkedOrdersByBranch } from '../src/lib/posParkedBoard.ts';
import { filterPOSReceivables } from '../src/lib/posReceivablesLookup.ts';
import { summarizePOSDeliveryEligibility } from '../src/lib/posCounterDelivery.ts';
import { describePOSCorrectionImpact } from '../src/lib/posCorrectionImpact.ts';
import { buildPOSShiftCloseSummary } from '../src/lib/posShiftCloseSummary.ts';
import { resolvePOSMarginSummary } from '../src/lib/posMarginVisibility.ts';
import { computePOSFrequentProducts } from '../src/lib/posFrequentSuggestions.ts';

test('agrupa órdenes en espera por sucursal y detecta conflicto de edición', () => {
  const groups = groupParkedOrdersByBranch(
    [
      { id: '1', branch_id: 'b-giga', total: 20 },
      { id: '2', branch_id: 'b-vis', total: 15 },
      { id: '3', branch_id: 'b-giga', total: 5 },
    ],
    { 'b-giga': 'Gigaprint', 'b-vis': 'Visual Corp' },
  );
  assert.equal(groups.length, 2);
  assert.equal(groups[0].branchName, 'Gigaprint');
  assert.equal(groups[0].totalAmount, 25);

  const conflict = detectParkedOrderConflict({
    loadedUpdatedAt: '2026-12-23T10:00:00Z',
    latestUpdatedAt: '2026-12-23T10:05:00Z',
    currentUserId: 'u1',
    updatedBy: 'u2',
  });
  assert.equal(conflict.hasConflict, true);
  assert.match(conflict.message || '', /Otro usuario/);
});

test('filtra saldos pendientes y mantiene aviso de verificación bancaria', () => {
  const result = filterPOSReceivables([
    { id: 's1', sale_code: 'VC-1', customer_name: 'Ana Pérez', total: 50, paid_total: 20, status: 'confirmed' },
    { id: 's2', sale_code: 'VC-2', customer_name: 'Luis', total: 30, paid_total: 30, status: 'confirmed' },
    { id: 's3', sale_code: 'VC-3', customer_name: 'Anulada', total: 40, paid_total: 0, status: 'void' },
  ], 'ana');
  assert.equal(result.count, 1);
  assert.equal(result.totalBalance, 30);
  assert.match(result.transferNote, /no implica confirmación bancaria/);
});

test('entrega parcial no cobra ni cierra pendientes y corrección muestra impacto', () => {
  const delivery = summarizePOSDeliveryEligibility(
    { status: 'confirmed', total: 100, paid_total: 40, lines: [{ quantity: 2, fulfilled_quantity: 1 }] },
    { canDeliver: true },
  );
  assert.equal(delivery.eligible, true);
  assert.equal(delivery.pendingItemsCount, 1);
  assert.match(delivery.warningNote, /no genera un cobro/);

  const impact = describePOSCorrectionImpact({ sale_code: 'VC-100' }, 'void');
  assert.equal(impact.originalDocumentCode, 'VC-100');
  assert.match(impact.cashEffect, /reversión/i);
});

test('cierre de turno separa ventas nuevas de cobros anteriores y diagnostica diferencia', () => {
  const summary = buildPOSShiftCloseSummary({
    sessionSales: [{ total: 100, payments: [{ method: 'cash', amount: 60 }, { method: 'transfer', amount: 40 }] }],
    priorSaleCollections: [{ method: 'cash', amount: 25 }],
    expectedCashCents: 8500,
    countedCashCents: 8000,
    movements: [{ id: 'm1', direction: 'out', amountCents: 500, reason: 'Taxi' }],
  });
  assert.equal(summary.newSalesTotal, 100);
  assert.equal(summary.priorCollectionsTotal, 25);
  assert.equal(summary.totalsByMethod.cash, 85);
  assert.equal(summary.diagnosis?.status, 'shortage');
  assert.equal(summary.diagnosis?.differenceCents, -500);
});

test('rentabilidad se oculta sin permiso y muestra Sin dato cuando faltan costos', () => {
  const hidden = resolvePOSMarginSummary({ canViewCosts: false, revenue: 100, totalCost: 40, costsComplete: true });
  assert.equal(hidden.visible, false);

  const missing = resolvePOSMarginSummary({ canViewCosts: true, revenue: 100, totalCost: null, costsComplete: false });
  assert.equal(missing.visible, true);
  assert.equal(missing.label, 'Sin dato');

  const complete = resolvePOSMarginSummary({ canViewCosts: true, revenue: 100, totalCost: 40, costsComplete: true });
  assert.equal(complete.visible, true);
  assert.equal(complete.marginPercent, 60);
});

test('sugerencias frecuentes por sucursal excluyen favoritos existentes', () => {
  const suggestions = computePOSFrequentProducts({
    branchId: 'b1',
    favoriteIds: ['p-fav'],
    catalogProducts: [
      { id: 'p-fav', name: 'Fav', sku: 'F1', confirmed: true },
      { id: 'p1', name: 'Camiseta', sku: 'C1', confirmed: true },
      { id: 'p2', name: 'Taza', sku: 'T1', confirmed: true },
    ],
    sales: [
      { branch_id: 'b1', status: 'confirmed', lines: [{ catalog_product_id: 'p-fav' }, { catalog_product_id: 'p1' }, { catalog_product_id: 'p1' }, { catalog_product_id: 'p2' }] },
      { branch_id: 'b2', status: 'confirmed', lines: [{ catalog_product_id: 'p2' }, { catalog_product_id: 'p2' }] },
    ],
  });
  assert.equal(suggestions.length, 2);
  assert.equal(suggestions[0].productId, 'p1');
  assert.equal(suggestions[0].salesCount, 2);
});

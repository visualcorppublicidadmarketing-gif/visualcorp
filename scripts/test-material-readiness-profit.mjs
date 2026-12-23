import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evaluateJobProfitability,
  evaluateMaterialReadiness,
} from '../src/pages/operations/materialReadinessAndProfitModel.ts';

test('detects shortage caused by reserved stock and suggests purchase qty including buffer', () => {
  const result = evaluateMaterialReadiness({
    materials: [
      { materialId: 'lona-13oz', name: 'Lona 13oz', unit: 'm²', onHandQty: 20, reservedQty: 14, minBufferQty: 5 },
      { materialId: 'vinil-blanco', name: 'Vinil blanco', unit: 'm²', onHandQty: 30, reservedQty: 5, minBufferQty: 4 },
    ],
    upcomingRequirements: [
      { materialId: 'lona-13oz', requiredQty: 6, jobCode: 'J-1' },
      { materialId: 'lona-13oz', requiredQty: 4, jobCode: 'J-2' },
      { materialId: 'vinil-blanco', requiredQty: 8, jobCode: 'J-3' },
    ],
  });

  assert.equal(result.readyToProduce, false);
  assert.equal(result.shortageCount, 1);
  assert.equal(result.items[0].materialId, 'lona-13oz');
  assert.equal(result.items[0].availableQty, 6);
  assert.equal(result.items[0].requiredQty, 10);
  assert.equal(result.items[0].shortageQty, 4);
  assert.equal(result.items[0].suggestedPurchaseQty, 9);
  assert.equal(result.items[1].status, 'ok');
});

test('marks job profitability as missingCost when costs are incomplete', () => {
  const missing = evaluateJobProfitability({
    soldNetCents: 10000,
    materialCostCents: null,
    wasteCostCents: 500,
    hasCompleteCosts: false,
  });

  assert.equal(missing.missingCost, true);
  assert.equal(missing.marginCents, null);
  assert.equal(missing.negativeMargin, false);
});

test('computes margin, waste ratio, and negative margin accurately with complete costs', () => {
  const profit = evaluateJobProfitability({
    soldNetCents: 10000,
    materialCostCents: 5000,
    wasteCostCents: 1000,
    extraCostCents: 500,
    hasCompleteCosts: true,
  });
  assert.equal(profit.totalCostCents, 6500);
  assert.equal(profit.marginCents, 3500);
  assert.equal(profit.marginRate, 0.35);
  assert.equal(profit.negativeMargin, false);
  assert.ok(Math.abs((profit.wasteRatio ?? 0) - 1000 / 6500) < 0.0001);

  const loss = evaluateJobProfitability({
    soldNetCents: 4000,
    materialCostCents: 3800,
    wasteCostCents: 600,
    hasCompleteCosts: true,
  });
  assert.equal(loss.marginCents, -400);
  assert.equal(loss.negativeMargin, true);
});

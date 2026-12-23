import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCustomerFollowUpDraft,
  diagnoseCashCloseout,
  evaluateArtworkPreflight,
  prepareSmartReorder,
} from '../src/pages/operations/operationsWorkflowHelpers.ts';

test('prepareSmartReorder preserves specs and flags changed current pricing', () => {
  const plan = prepareSmartReorder({
    originalOrderCode: 'V-100',
    specs: { material: 'Lona 13oz', width_cm: 200, height_cm: 100 },
    originalUnitPriceCents: 2500,
    currentUnitPriceCents: 2800,
    quantity: 3,
  });
  assert.equal(plan.priceChanged, true);
  assert.equal(plan.deltaCents, 900);
  assert.equal(plan.requiresReview, true);
  assert.equal(plan.specs.material, 'Lona 13oz');
});

test('evaluateArtworkPreflight reports missing file, size, and approval', () => {
  const incomplete = evaluateArtworkPreflight({
    hasFile: false,
    widthCm: 100,
    heightCm: null,
    revision: 2,
    approvalRequired: true,
    approvalStatus: 'awaiting_review',
  });
  assert.equal(incomplete.readyForProduction, false);
  assert.equal(incomplete.missingItems.length, 3);
  assert.equal(incomplete.revisionLabel, 'Versión 2');

  const ready = evaluateArtworkPreflight({
    hasFile: true,
    widthCm: 100,
    heightCm: 50,
    revision: 3,
    approvalRequired: true,
    approvalStatus: 'approved',
  });
  assert.equal(ready.readyForProduction, true);
  assert.equal(ready.missingItems.length, 0);
});

test('diagnoseCashCloseout highlights shortage and ranks unreferenced outflows first', () => {
  const diagnosis = diagnoseCashCloseout({
    expectedCents: 10000,
    countedCents: 8500,
    movements: [
      { id: 'm1', direction: 'in', amountCents: 6000, reason: 'Venta', reference: 'V-1' },
      { id: 'm2', direction: 'out', amountCents: 1500, reason: 'Reembolso', reference: '' },
      { id: 'm3', direction: 'out', amountCents: 2000, reason: 'Compra tinta', reference: 'F-99' },
    ],
  });
  assert.equal(diagnosis.status, 'shortage');
  assert.equal(diagnosis.differenceCents, -1500);
  assert.equal(diagnosis.reviewCandidates[0].id, 'm2');
});

test('buildCustomerFollowUpDraft creates reviewable text including optional balance', () => {
  const text = buildCustomerFollowUpDraft({
    kind: 'ready_for_pickup',
    customerName: 'Ana Pérez',
    orderCode: 'PED-44',
    balanceCents: 4000,
  });
  assert.match(text, /Ana Pérez/);
  assert.match(text, /PED-44/);
  assert.match(text, /40,00|40\.00/);
});

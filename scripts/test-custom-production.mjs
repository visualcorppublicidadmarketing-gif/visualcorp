import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateChangeImpact,
  computeDimensionPreview,
  evaluateVersionedApproval,
  parseVariableDataTable,
  summarizeMultiDestinationDelivery,
} from '../src/pages/operations/customProductionModel.ts';

test('computeDimensionPreview calculates orientation, area, and bleed size', () => {
  const preview = computeDimensionPreview({ widthCm: 200, heightCm: 100, bleedCm: 3 });
  assert.equal(preview.orientation, 'horizontal');
  assert.equal(preview.areaM2, 2);
  assert.equal(preview.totalWidthCm, 206);
  assert.equal(preview.totalHeightCm, 106);
  assert.equal(preview.aspectRatio, 2);
});

test('evaluateVersionedApproval requires reapproval when version or file changes', () => {
  const ok = evaluateVersionedApproval({
    approvedVersion: 2,
    currentVersion: 2,
    approvedFileRef: 'arte-v2.pdf',
    currentFileRef: 'arte-v2.pdf',
  });
  assert.equal(ok.approved, true);
  assert.equal(ok.requiresReapproval, false);

  const changed = evaluateVersionedApproval({
    approvedVersion: 2,
    currentVersion: 3,
    approvedFileRef: 'arte-v2.pdf',
    currentFileRef: 'arte-v3.pdf',
  });
  assert.equal(changed.approved, false);
  assert.equal(changed.requiresReapproval, true);
});

test('calculateChangeImpact computes price delta and stages to review', () => {
  const impact = calculateChangeImpact({
    oldAreaM2: 2,
    newAreaM2: 3.5,
    unitPricePerM2Cents: 1000,
    completedStages: ['Diseño', 'Impresión'],
  });
  assert.equal(impact.areaDeltaM2, 1.5);
  assert.equal(impact.priceDeltaCents, 1500);
  assert.deepEqual(impact.stagesToReview, ['Diseño', 'Impresión']);
});

test('parseVariableDataTable validates variable credentials rows', () => {
  const table = [
    'Nombre\tCargo\tQR\tFoto',
    'Ana Perez\tGerente\tQR01\tana.jpg',
    'Luis Mora\t\tQR02\tluis.jpg',
  ].join('\n');
  const summary = parseVariableDataTable(table);
  assert.equal(summary.rowCount, 2);
  assert.equal(summary.emptyCellRows, 1);
  assert.equal(summary.valid, false);
});

test('summarizeMultiDestinationDelivery aggregates branch deliveries accurately', () => {
  const result = summarizeMultiDestinationDelivery([
    { destinationName: 'Matriz', assignedQty: 50, deliveredQty: 50 },
    { destinationName: 'Sucursal Norte', assignedQty: 30, deliveredQty: 10 },
  ]);
  assert.equal(result.totalAssigned, 80);
  assert.equal(result.totalDelivered, 60);
  assert.equal(result.totalPending, 20);
  assert.equal(result.completedDestinations, 1);
});

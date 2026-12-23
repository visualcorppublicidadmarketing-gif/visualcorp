import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareEstimatedVsActualCost,
  estimateDeliveryWindow,
  groupCompatiblePrintJobs,
  summarizeControlledReprints,
} from '../src/pages/operations/productionEfficiencyModel.ts';

test('groupCompatiblePrintJobs groups compatible jobs and estimates linear roll meters', () => {
  const groups = groupCompatiblePrintJobs([
    { jobId: '1', jobCode: 'W-1', material: 'Lona 13oz', machine: 'Plotter A', finish: 'Ojales', areaM2: 3.2 },
    { jobId: '2', jobCode: 'W-2', material: 'lona 13oz', machine: 'Plotter A', finish: 'ojales', areaM2: 1.6 },
    { jobId: '3', jobCode: 'W-3', material: 'Vinil blanco', machine: 'Plotter B', finish: 'Laminado', areaM2: 2.0 },
  ], 1.6);

  assert.equal(groups.length, 1);
  assert.equal(groups[0].jobCount, 2);
  assert.equal(groups[0].totalAreaM2, 4.8);
  assert.equal(groups[0].estimatedLinearMeters, 3);
});

test('estimateDeliveryWindow adds buffer when materials are not ready', () => {
  const ready = estimateDeliveryWindow({ pendingHours: 10, dailyCapacityHours: 8, materialsReady: true, startDate: '2026-12-23' });
  assert.equal(ready.daysNeeded, 2);
  assert.equal(ready.earliestDate, '2026-12-25');
  assert.equal(ready.blockedByMaterial, false);

  const missing = estimateDeliveryWindow({ pendingHours: 10, dailyCapacityHours: 8, materialsReady: false, startDate: '2026-12-23' });
  assert.equal(missing.daysNeeded, 4);
  assert.equal(missing.earliestDate, '2026-12-27');
  assert.equal(missing.blockedByMaterial, true);
});

test('summarizeControlledReprints aggregates material and cost by reason', () => {
  const summary = summarizeControlledReprints([
    { id: 'r1', jobCode: 'W-1', reason: 'Color incorrecto', materialConsumedQty: 2, wasteCostCents: 1200 },
    { id: 'r2', jobCode: 'W-2', reason: 'Color incorrecto', materialConsumedQty: 1.5, wasteCostCents: 800 },
    { id: 'r3', jobCode: 'W-3', reason: 'Corte desviado', materialConsumedQty: 1, wasteCostCents: 500 },
  ]);
  assert.equal(summary.count, 3);
  assert.equal(summary.totalMaterialQty, 4.5);
  assert.equal(summary.totalWasteCostCents, 2500);
  assert.equal(summary.byReason[0].reason, 'Color incorrecto');
});

test('compareEstimatedVsActualCost computes material and labor deltas accurately', () => {
  const result = compareEstimatedVsActualCost({
    estimatedMaterialCents: 2000,
    actualMaterialCents: 2500,
    estimatedMinutes: 60,
    actualMinutes: 90,
    laborRatePerHourCents: 1000,
  });
  assert.equal(result.materialDeltaCents, 500);
  assert.equal(result.laborDeltaCents, 500);
  assert.equal(result.totalDeltaCents, 1000);
  assert.equal(result.overBudget, true);
});

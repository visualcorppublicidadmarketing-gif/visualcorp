import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeEstimatedVsActualTime,
  computeMachineCapacity,
  evaluateFirstPieceGate,
  simulateUrgentOrderImpact,
  summarizeReworkLog,
} from '../src/lib/suite/productionIntelligence.ts';
import {
  detectResourceScheduleConflicts,
  detectShiftCoverageGaps,
  evaluateRoleTrainingMatrix,
  suggestWorkloadRebalance,
} from '../src/lib/suite/teamIntelligence.ts';

test('Producción: capacidad, urgentes, primera pieza, retrabajos y estimado vs real', () => {
  const cap = computeMachineCapacity(
    [{ id: 'm1', name: 'Plotter', availableHours: 8 }],
    [{ machineId: 'm1', estimatedHours: 10 }],
  );
  assert.equal(cap[0].overloaded, true);

  const urgent = simulateUrgentOrderImpact({
    queue: [{ id: 'j1', code: 'OT-1', estimatedHours: 6, dueDayOffset: 1 }],
    urgentHours: 4,
    dailyCapacityHours: 8,
  });
  assert.equal(urgent.totalDelayedCount, 1);
  assert.equal(urgent.affectedJobs[0].delayDays, 1);

  assert.equal(evaluateFirstPieceGate({ dimensionsOk: true, colorOk: true, finishOk: true, approvedBy: '' }).releaseBatch, false);
  assert.equal(evaluateFirstPieceGate({ dimensionsOk: true, colorOk: true, finishOk: true, approvedBy: 'Esteban' }).releaseBatch, true);

  const rw = summarizeReworkLog([
    { id: '1', reason: 'Color', cost: 15 },
    { id: '2', reason: 'color', cost: 10 },
  ]);
  assert.equal(rw.totalCost, 25);
  assert.equal(rw.topReason, 'color');

  const est = analyzeEstimatedVsActualTime([{ estimatedHours: 4, actualHours: 5 }]);
  assert.equal(est.bias, 'subestimado');
  assert.equal(est.suggestedMultiplier, 1.25);
});

test('Personal: brechas de turno, conflictos de recursos, capacitación y balanceo', () => {
  const gaps = detectShiftCoverageGaps(
    [{ area: 'Impresión', day: 'Lun', shift: 'AM', minHeadcount: 2 }],
    [{ area: 'Impresión', day: 'Lun', shift: 'AM', staffId: 'u1' }],
  );
  assert.equal(gaps.length, 1);
  assert.equal(gaps[0].missing, 1);

  const conflicts = detectResourceScheduleConflicts([
    { id: 'b1', resourceId: 'camioneta', startIso: '2026-12-23T09:00:00Z', endIso: '2026-12-23T11:00:00Z' },
    { id: 'b2', resourceId: 'camioneta', startIso: '2026-12-23T10:30:00Z', endIso: '2026-12-23T12:00:00Z' },
  ]);
  assert.equal(conflicts.length, 1);

  const training = evaluateRoleTrainingMatrix(
    [{ id: 'u1', name: 'Carlos', role: 'impresor', completedSkills: ['RIP'] }],
    { impresor: ['RIP', 'Mantenimiento'] },
  );
  assert.equal(training[0].completionPct, 50);

  const rebalance = suggestWorkloadRebalance([
    { area: 'Impresión', loadPct: 95 },
    { area: 'Sublimación', loadPct: 50 },
  ]);
  assert.equal(rebalance.length, 1);
  assert.equal(rebalance[0].fromArea, 'Impresión');
});

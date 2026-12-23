import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeStageBottlenecks, buildExecutiveBrief } from '../src/pages/operations/executiveModeModel.ts';

test('detects saturated departments, stalled jobs, and slowest stage', () => {
  const report = analyzeStageBottlenecks({
    nowIso: '2026-12-23T15:00:00Z',
    stalledHoursThreshold: 24,
    stages: [
      { jobId: 'j1', jobCode: 'W-1', areaName: 'Impresión', stageTitle: 'Impresión gran formato', status: 'blocked', startedAt: '2026-12-21T15:00:00Z', dueAt: '2026-12-22T15:00:00Z' },
      { jobId: 'j2', jobCode: 'W-2', areaName: 'Impresión', stageTitle: 'Impresión gran formato', status: 'in_progress', startedAt: '2026-12-23T11:00:00Z' },
      { jobId: 'j3', jobCode: 'W-3', areaName: 'Diseño', stageTitle: 'Ajuste arte', status: 'completed', startedAt: '2026-12-22T10:00:00Z', completedAt: '2026-12-22T12:00:00Z' },
    ],
  });

  assert.equal(report.departments[0].areaName, 'Impresión');
  assert.equal(report.departments[0].blockedCount, 1);
  assert.equal(report.departments[0].overdueCount, 1);
  assert.equal(report.departments[0].stalledCount, 1);
  assert.equal(report.stalledJobs.length, 1);
  assert.equal(report.stalledJobs[0].jobCode, 'W-1');
  assert.equal(report.stalledJobs[0].elapsedHours, 48);
  assert.equal(report.slowestStage?.stageTitle, 'Impresión gran formato');
});

test('builds all five executive questions with accurate tones', () => {
  const bottlenecks = analyzeStageBottlenecks({
    nowIso: '2026-12-23T15:00:00Z',
    stages: [
      { jobId: 'j1', jobCode: 'W-1', areaName: 'Taller', stageTitle: 'Armado', status: 'blocked', startedAt: '2026-12-21T15:00:00Z' },
    ],
  });
  const cards = buildExecutiveBrief({
    salesCents: 250000,
    collectedCents: 180000,
    deliveriesDueToday: 4,
    overdueDeliveries: 1,
    blockedCount: 1,
    bottlenecks,
    negativeMarginCount: 2,
    agedDebtCents: 50000,
  });

  assert.equal(cards.length, 5);
  assert.equal(cards[0].id, 'sales_cash');
  assert.equal(cards[1].tone, 'danger');
  assert.equal(cards[2].value, '1 bloqueos');
  assert.equal(cards[3].value, '2 con pérdida');
  assert.equal(cards[4].value, 'Taller');
});

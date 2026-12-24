import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeProductionBottlenecks,
  buildSmartPrintFilename,
  extractOrderCodeFromPrintFilename,
  groupJobsIntoOrderBatches,
  inferMaterialAlias,
} from '../src/lib/productionBatchIntelligence.ts';

test('inferMaterialAlias mapea nombres de materiales a los alias de Control', () => {
  assert.equal(inferMaterialAlias('Lona premium brillante 13 oz'), 'ec');
  assert.equal(inferMaterialAlias('Vinil transparente 106 cm'), 'vinil_tr');
  assert.equal(inferMaterialAlias('Op Mate 320 cm'), 'op');
  assert.equal(inferMaterialAlias('Microperforado 127 cm'), 'micro');
  assert.equal(inferMaterialAlias('Traslúcida 110 cm'), 'traslucida');
});

test('buildSmartPrintFilename genera nombre TIFF estandarizado con código y limpia caracteres prohibidos', () => {
  const name = buildSmartPrintFilename({
    materialCode: 'ec',
    batchName: 'Karina Spiderman',
    widthCm: 100,
    heightCm: 200,
    advisorName: 'Vicky Pérez',
    quantity: 2,
    orderCode: 'VC-261224-C83CB3',
  });
  assert.equal(name, 'ec karina spiderman 100x200 vicky (2v) (VC-261224-C83CB3)');

  const fromTitle = buildSmartPrintFilename({
    title: 'Lona premium brillante 13 oz · 100 × 200 cm · 3 piezas: demo/final',
    customer: 'Karina López',
    advisorName: 'Vicky',
    orderCode: 'VC-261224-C83CB3',
  });
  assert.equal(fromTitle, 'ec karina lona premium brillante 13 oz 100x200 vicky (3v) (VC-261224-C83CB3)');
});

test('extractOrderCodeFromPrintFilename detecta códigos VC-... con y sin paréntesis', () => {
  assert.equal(
    extractOrderCodeFromPrintFilename('ec spiderman 100x200 vicky (2v) (VC-261224-C83CB3).tif'),
    'VC-261224-C83CB3',
  );
  assert.equal(
    extractOrderCodeFromPrintFilename('vinil logo 50x50 VC-261224-AB8F85.tif'),
    'VC-261224-AB8F85',
  );
  assert.equal(extractOrderCodeFromPrintFilename('archivo sin codigo.tif'), null);
});

test('groupJobsIntoOrderBatches detecta lotes incompletos y áreas bloqueantes', () => {
  const batches = groupJobsIntoOrderBatches([
    { id: '1', code: 'VC-261224-A1B2C3', customer: 'Karina', areaName: 'Impresión', status: 'done' },
    { id: '2', code: 'VC-261224-A1B2C3', customer: 'Karina', areaName: 'Impresión', status: 'completed' },
    { id: '3', code: 'VC-261224-A1B2C3', customer: 'Karina', areaName: 'Impresión', status: 'in_progress', overdue: true },
    { id: '4', code: 'VC-261224-A1B2C3', customer: 'Karina', areaName: 'Taller', status: 'pending' },
    { id: '5', code: 'VC-261224-A1B2C3', customer: 'Karina', areaName: 'Taller', status: 'pending' },
  ]);
  assert.equal(batches.length, 1);
  assert.equal(batches[0].completedJobs, 2);
  assert.equal(batches[0].pendingJobs, 3);
  assert.equal(batches[0].readyForFinalStep, false);
  assert.equal(batches[0].hasOverdue, true);
  assert.deepEqual(batches[0].blockingAreas, ['Impresión', 'Taller']);
});

test('analyzeProductionBottlenecks prioriza áreas críticas con vencidos o acumulación', () => {
  const areas = analyzeProductionBottlenecks([
    { id: '1', code: 'VC-1', areaName: 'Impresión', status: 'pending', overdue: true },
    { id: '2', code: 'VC-2', areaName: 'Impresión', status: 'in_progress', overdue: true },
    { id: '3', code: 'VC-3', areaName: 'Diseño', status: 'pending' },
    { id: '4', code: 'VC-4', areaName: 'Taller', status: 'pending', materialBlocked: true },
  ]);
  assert.equal(areas[0].areaName, 'Impresión');
  assert.equal(areas[0].severity, 'critical');
  assert.equal(areas[1].areaName, 'Taller');
  assert.equal(areas[1].severity, 'warning');
  assert.equal(areas[2].areaName, 'Diseño');
  assert.equal(areas[2].severity, 'healthy');
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildExecutiveExceptionsRadar,
  buildOrderTraceabilityGraph,
  measureExceptionResolutionStats,
} from '../src/lib/suite/crossModuleBackbone.ts';

test('trazabilidad transversal enlaza las 6 etapas y cuenta redigitaciones', () => {
  const full = buildOrderTraceabilityGraph({
    requestCode: 'SOL-1',
    quoteCode: 'COT-1',
    saleCode: 'VC-1',
    productionJobCode: 'OT-1',
    purchaseOrStockCode: 'MOV-1',
    financeEntryCode: 'FIN-1',
  });
  assert.equal(full.complete, true);
  assert.equal(full.linkedCount, 6);
  assert.equal(full.manualReentryCount, 0);

  const partial = buildOrderTraceabilityGraph({
    saleCode: 'VC-2',
    productionJobCode: 'OT-2',
    manualReentries: { production: true },
  });
  assert.equal(partial.complete, false);
  assert.equal(partial.manualReentryCount, 1);
  assert.ok(partial.missingOriginStages.includes('request'));
});

test('radar de excepciones ordena por severidad/antigüedad y mide tiempos de resolución', () => {
  const items = [
    { id: '1', kind: 'overdue_job', title: 'Lona retrasada', sourceModule: 'produccion', severity: 'high', createdAt: '2026-12-23T08:00:00Z' },
    { id: '2', kind: 'stockout', title: 'Sin vinil', sourceModule: 'inventario', severity: 'critical', createdAt: '2026-12-23T09:00:00Z' },
    { id: '3', kind: 'discount', title: 'Desc 25%', sourceModule: 'pos', severity: 'medium', createdAt: '2026-12-23T06:00:00Z', resolvedAt: '2026-12-23T08:00:00Z' },
    { id: '4', kind: 'cash_variance', title: 'Faltante caja', sourceModule: 'finanzas', severity: 'critical', createdAt: '2026-12-23T04:00:00Z', resolvedAt: '2026-12-23T10:00:00Z' },
  ];

  const open = buildExecutiveExceptionsRadar(items, '2026-12-23T10:00:00Z');
  assert.equal(open.length, 2);
  assert.equal(open[0].id, '2');
  assert.equal(open[0].ageHours, 1);

  const stats = measureExceptionResolutionStats(items);
  assert.equal(stats.openCount, 2);
  assert.equal(stats.resolvedCount, 2);
  assert.equal(stats.averageResolutionHours, 4);
  assert.equal(stats.medianResolutionHours, 4);
});

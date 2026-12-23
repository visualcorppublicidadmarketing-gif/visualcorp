import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deletePOSWorkTemplate,
  loadPOSWorkTemplates,
  resolvePOSWorkTemplate,
  savePOSWorkTemplate,
} from '../src/lib/posWorkTemplates.ts';
import { createPOSSiblingLine } from '../src/lib/posSiblingLines.ts';
import { canApplyScenarioToDraft, evaluatePOSQuoteScenarios } from '../src/lib/posScenarioCompare.ts';
import { buildPOSLineProductionSummary } from '../src/lib/posLineProductionSummary.ts';
import { buildPOSRepeatOrderDraft } from '../src/lib/posRepeatOrder.ts';
import { calculatePOSRollYield } from '../src/lib/posRollYield.ts';
import { summarizePOSArtworkPreflight } from '../src/lib/posArtworkPreflight.ts';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

const lonaProduct = {
  id: 'prod-lona',
  name: 'Lona Frontlight',
  unit: 'm²',
  mode: 'area',
  price: 10,
  confirmed: true,
  published: true,
  tiers: [{ min_qty: 1, max_qty: 10, unit_price: 10 }, { min_qty: 11, unit_price: 8 }],
};

test('plantillas personales no guardan cliente, pagos ni precios históricos y recalculan precio actual', () => {
  const storage = memoryStorage();
  savePOSWorkTemplate('org1:u1', {
    id: 'tpl-1',
    name: 'Lona 2x1',
    productId: 'prod-lona',
    mode: 'area',
    quantity: 2,
    widthCm: 200,
    heightCm: 100,
    tier: 'pvp',
    // @ts-ignore simulate extra legacy fields that must be stripped
    customer: 'Secreto',
    price: 999,
  }, storage);

  const loaded = loadPOSWorkTemplates('org1:u1', storage);
  assert.equal(loaded.length, 1);
  assert.equal('customer' in loaded[0], false);
  assert.equal('price' in loaded[0], false);

  const resolved = resolvePOSWorkTemplate(loaded[0], [lonaProduct]);
  assert.equal(resolved.status, 'ready');
  assert.equal(resolved.calculation.billedQuantity, 4);
  assert.equal(resolved.calculation.total, 40);

  const afterDelete = deletePOSWorkTemplate('org1:u1', 'tpl-1', storage);
  assert.equal(afterDelete.length, 0);
});

test('línea hermana crea copia independiente con nueva medida y precio recalculado', () => {
  const source = {
    key: 'line-1',
    productId: 'prod-lona',
    name: 'Lona',
    mode: 'area',
    quantity: 1,
    widthCm: 100,
    heightCm: 100,
    unitPrice: 10,
    total: 10,
    pricingTier: 'pvp',
  };
  const sibling = createPOSSiblingLine(source, lonaProduct, {
    newKey: 'line-2',
    widthCm: 200,
    heightCm: 100,
    nameSuffix: '2×1 m',
  });
  assert.equal(source.widthCm, 100);
  assert.equal(source.key, 'line-1');
  assert.equal(sibling.key, 'line-2');
  assert.equal(sibling.total, 20);
});

test('comparador evalúa hasta 3 escenarios y bloquea sobrescribir cotización aceptada', () => {
  const results = evaluatePOSQuoteScenarios(lonaProduct, [
    { id: 'a', label: 'A', mode: 'area', quantity: 2, widthCm: 100, heightCm: 100, tier: 'pvp' },
    { id: 'b', label: 'B', mode: 'area', quantity: 12, widthCm: 100, heightCm: 100, tier: 'pvp' },
  ]);
  assert.equal(results[0].total, 20);
  assert.equal(results[1].total, 96);
  assert.equal(results[1].deltaFromBaseline, 76);
  assert.equal(canApplyScenarioToDraft({ lockedAcceptedQuote: true }), false);
  assert.equal(canApplyScenarioToDraft({ lockedAcceptedQuote: false }), true);
});

test('resumen de producción por línea reporta chips y salto al campo faltante', () => {
  const incomplete = buildPOSLineProductionSummary({ mode: 'area', widthCm: 0, heightCm: 0 }, { requiresArt: true, hasArtFile: false });
  assert.equal(incomplete.complete, false);
  assert.ok(incomplete.missingFieldFocusId);
  const complete = buildPOSLineProductionSummary(
    { mode: 'area', widthCm: 200, heightCm: 100, finishing: { eyeletType: 'metal' } },
    { routeLabel: 'Impresión', requiresArt: true, hasArtFile: true },
  );
  assert.equal(complete.complete, true);
});

test('repetir compra detecta cambio de precio, excluye pagos/arte y conserva revisión', () => {
  const draft = buildPOSRepeatOrderDraft(
    [{ catalog_product_id: 'prod-lona', description_snapshot: 'Lona', quantity: 1, mode: 'area', widthCm: 100, heightCm: 100, unit_price: 7 }],
    [lonaProduct],
    'VC-001',
  );
  assert.equal(draft.availableCount, 1);
  assert.equal(draft.items[0].priceChanged, true);
  assert.equal(draft.requiresReview, true);
  assert.match(draft.excludedNotice, /No copia pagos/);
});

test('calculadora de rollo escoge orientación más eficiente e incluye aviso orientativo', () => {
  const yieldResult = calculatePOSRollYield({
    pieceWidthCm: 100,
    pieceHeightCm: 50,
    quantity: 6,
    rollWidthCm: 152,
    marginCm: 1,
    gapCm: 0,
  });
  assert.equal(yieldResult.isValid, true);
  assert.equal(yieldResult.orientation, 'rotated');
  assert.equal(yieldResult.piecesPerRow, 3);
  assert.match(yieldResult.note, /orientativo/i);
});

test('preflight de arte resume archivos, versión y siguiente paso', () => {
  const missing = summarizePOSArtworkPreflight({ assets: [], cartLines: [{ mode: 'area', widthCm: 100, heightCm: 100 }] });
  assert.equal(missing.readyForProduction, false);
  const ready = summarizePOSArtworkPreflight({
    assets: [{ fileName: 'arte-v2.pdf' }],
    cartLines: [{ mode: 'area', widthCm: 100, heightCm: 100 }],
    approvalRequired: false,
  });
  assert.equal(ready.readyForProduction, true);
  assert.equal(ready.latestFileName, 'arte-v2.pdf');
});

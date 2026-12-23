import assert from 'node:assert/strict';
import test from 'node:test';
import { resolvePOSScanIntent } from '../src/lib/posScanIntent.ts';

test('resolvePOSScanIntent maneja SKU único, ambiguo, variante, sucursal distinta y desactivado', () => {
  const candidate = { productId: 'p1', branchId: 'b1', canQuickAdd: true };
  const input = { enabled: true, branchId: 'b1', candidates: [candidate] };
  assert.deepEqual(resolvePOSScanIntent(input), { kind: 'add', productId: 'p1' });
  assert.equal(resolvePOSScanIntent({ ...input, enabled: false }).kind, 'review');
  assert.equal(resolvePOSScanIntent({
    ...input,
    candidates: [{ ...candidate, canQuickAdd: false }],
  }).kind, 'review');
  assert.equal(resolvePOSScanIntent({
    ...input,
    candidates: [candidate, { ...candidate, productId: 'p2' }],
  }).kind, 'review');
  assert.equal(resolvePOSScanIntent({ ...input, branchId: 'b2' }).kind, 'unmatched');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productionViewKey, productionViewSearch, readProductionView, writeProductionView } from '../src/lib/productionViewSession.ts';

function memoryStorage() {
  const data = new Map();
  return { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

test('scope isolates user, organization and route and requires identity', () => {
  const id = { organizationId: 'org', userId: 'user', pathname: '/operaciones/trabajos/impresion' };
  assert.equal(productionViewKey({ ...id, userId: null }), null);
  for (const change of [{ userId: 'other' }, { organizationId: 'other' }, { pathname: '/operaciones/trabajos/diseno' }]) {
    assert.notEqual(productionViewKey(id), productionViewKey({ ...id, ...change }));
  }
});

test('stores filters but never selected job, step or open sheet', () => {
  const storage = memoryStorage();
  const key = productionViewKey({ organizationId: 'o', userId: 'u', pathname: '/x' });
  writeProductionView(storage, key, { search: '?q=texto&view=table&trabajo=secret&job=secret&paso=s&ficha=1', scrollX: 3, scrollY: 70 });
  assert.deepEqual(readProductionView(storage, key), { search: 'q=texto&view=table', scrollX: 3, scrollY: 70 });
  assert.equal(productionViewSearch('?trabajo=x&ficha=1'), '');
});

test('malformed and unavailable storage fail safely', () => {
  const storage = memoryStorage();
  storage.setItem('bad', '{');
  assert.equal(readProductionView(storage, 'bad'), null);
  assert.doesNotThrow(() => writeProductionView({ setItem() { throw new Error('denied'); } }, 'key', { search: '', scrollX: 0, scrollY: 0 }));
});

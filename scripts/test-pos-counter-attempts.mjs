import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPOSAttemptContentSignature,
  claimPOSAttemptLock,
  classifyPOSAttemptFailure,
  releasePOSAttemptLock,
} from '../src/lib/posSaleAttemptCoordination.ts';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('dos pestañas no sobrescriben el mismo intento mientras está vigente', () => {
  const storage = createMemoryStorage();
  const first = claimPOSAttemptLock({
    storage, organizationId: 'org1', userId: 'u1', resource: 'checkout',
    tabId: 'tab-A', idempotencyKey: 'key-111', now: 1000,
  });
  assert.equal(first.status, 'acquired');

  const second = claimPOSAttemptLock({
    storage, organizationId: 'org1', userId: 'u1', resource: 'checkout',
    tabId: 'tab-B', idempotencyKey: 'key-222', now: 2000,
  });
  assert.equal(second.status, 'conflict');
  assert.equal(second.ownerTabId, 'tab-A');

  assert.equal(releasePOSAttemptLock({
    storage, organizationId: 'org1', userId: 'u1', resource: 'checkout', tabId: 'tab-B',
  }), false);
  assert.equal(releasePOSAttemptLock({
    storage, organizationId: 'org1', userId: 'u1', resource: 'checkout', tabId: 'tab-A', idempotencyKey: 'key-111',
  }), true);
});

test('firma del intento detecta cambios en brief HTML y manifiesto de adjuntos', () => {
  const base = buildPOSAttemptContentSignature({
    snapshot: { total: 20 },
    clientBriefHtml: '<p>Original</p>',
    assets: [{ id: 'a1', kind: 'image', title: 'Arte', fileName: 'arte.png', fileSize: 120 }],
  });
  const briefChanged = buildPOSAttemptContentSignature({
    snapshot: { total: 20 },
    clientBriefHtml: '<p>Modificado</p>',
    assets: [{ id: 'a1', kind: 'image', title: 'Arte', fileName: 'arte.png', fileSize: 120 }],
  });
  const assetChanged = buildPOSAttemptContentSignature({
    snapshot: { total: 20 },
    clientBriefHtml: '<p>Original</p>',
    assets: [{ id: 'a1', kind: 'image', title: 'Arte v2', fileName: 'arte-v2.png', fileSize: 180 }],
  });
  assert.notEqual(base, briefChanged);
  assert.notEqual(base, assetChanged);
});

test('clasificación distingue rechazo SQL inicial de intento previo incierto', () => {
  assert.equal(classifyPOSAttemptFailure({ hadPriorUncertainAttempt: false, isDefinitiveSqlError: true }), 'allow-edit');
  assert.equal(classifyPOSAttemptFailure({ hadPriorUncertainAttempt: false, isDefinitiveSqlError: false }), 'keep-recovery');
  assert.equal(classifyPOSAttemptFailure({ hadPriorUncertainAttempt: true, isDefinitiveSqlError: true }), 'keep-recovery');
});

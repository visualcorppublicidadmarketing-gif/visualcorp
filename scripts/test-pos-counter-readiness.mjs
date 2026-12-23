import assert from 'node:assert/strict';
import test from 'node:test';
import { getPOSCounterNextAction } from '../src/lib/posCounterReadiness.ts';

test('getPOSCounterNextAction prioriza recuperación, vacío, consulta, bloqueos y cobro', () => {
  const base = { hasOrder: true, unresolvedAttempt: false, issues: [] };
  assert.equal(getPOSCounterNextAction({ ...base, hasOrder: false }).kind, 'add-items');
  assert.equal(getPOSCounterNextAction(base).kind, 'review-payment');
  assert.equal(getPOSCounterNextAction({
    ...base,
    issues: [{ code: 'recipes', stage: 'details', state: 'checking' }],
  }).kind, 'wait');
  assert.equal(getPOSCounterNextAction({
    ...base,
    issues: [{ code: 'discount', stage: 'order', state: 'blocking', focusId: 'pos-discount-reason' }],
  }).kind, 'resolve');
  assert.equal(getPOSCounterNextAction({
    ...base,
    hasOrder: false,
    unresolvedAttempt: true,
  }).kind, 'recover');
});

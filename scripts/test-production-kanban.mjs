import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getKanbanTransitions } from '../src/lib/productionKanban.ts';

test('active production steps only allow supported transitions', () => {
  assert.deepEqual(getKanbanTransitions('ready').map(x => x.target), ['in_progress', 'blocked']);
  assert.deepEqual(getKanbanTransitions('in_progress').map(x => x.target), ['completed', 'blocked', 'ready']);
  assert.deepEqual(getKanbanTransitions('blocked'), [{ target: 'ready', action: 'unblock' }]);
  for (const status of ['waiting', 'completed', 'cancelled', 'unknown']) assert.deepEqual(getKanbanTransitions(status), []);
});
test('design uses its own workflow and permits returning to queue', () => {
  assert.deepEqual(getKanbanTransitions('ready', true), [{ target: 'in_progress', action: 'start' }]);
  assert.deepEqual(getKanbanTransitions('in_progress', true), [
    { target: 'completed', action: 'complete' }, { target: 'ready', action: 'return' },
  ]);
  assert.deepEqual(getKanbanTransitions('blocked', true), []);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_QUEUE_FILTER_STATE, parseQueueFilters } from '../src/lib/productionQueueQuery.ts';

test('queue preferences round-trip supported sorting, grouping and filters', () => {
  const selected = { ...DEFAULT_QUEUE_FILTER_STATE, query: 'lona', sortBy: 'priority', groupBy: 'area',
    mediaFilter: 'with_media', dateFilter: 'overdue', lotFilter: 'quality_check', customerFilter: 'Cliente' };
  assert.deepEqual(parseQueueFilters(JSON.stringify(selected)), selected);
});
test('invalid or oversized shared filters fall back safely', () => {
  assert.deepEqual(parseQueueFilters('{'), DEFAULT_QUEUE_FILTER_STATE);
  assert.deepEqual(parseQueueFilters('x'.repeat(2001)), DEFAULT_QUEUE_FILTER_STATE);
  assert.deepEqual(parseQueueFilters(JSON.stringify({ sortBy: 'unknown', groupBy: {}, dateFilter: 'bad' })), DEFAULT_QUEUE_FILTER_STATE);
  assert.equal(parseQueueFilters(JSON.stringify({ query: 'a'.repeat(300) })).query.length, 200);
});

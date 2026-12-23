import assert from 'node:assert/strict';
import test from 'node:test';
import {
  summarizeBatchQuoteDeleteResult,
  toggleQuoteSelection,
  toggleSelectAllQuotes,
} from '../src/lib/posQuoteBatchDelete.ts';

test('toggleQuoteSelection adds and removes individual quote IDs', () => {
  assert.deepEqual(toggleQuoteSelection([], 'q1'), ['q1']);
  assert.deepEqual(toggleQuoteSelection(['q1', 'q2'], 'q3'), ['q1', 'q2', 'q3']);
  assert.deepEqual(toggleQuoteSelection(['q1', 'q2'], 'q1'), ['q2']);
  assert.deepEqual(toggleQuoteSelection(['q1'], ''), ['q1']);
});

test('toggleSelectAllQuotes selects and clears visible IDs while excluding locked quote', () => {
  assert.deepEqual(
    toggleSelectAllQuotes([], ['q1', 'q2', 'q3'], 'q2'),
    ['q1', 'q3']
  );
  assert.deepEqual(
    toggleSelectAllQuotes(['q1', 'q3', 'other'], ['q1', 'q2', 'q3'], 'q2'),
    ['other']
  );
  assert.deepEqual(
    toggleSelectAllQuotes(['q1'], ['q1', 'q2', 'q3'], 'q2'),
    ['q1', 'q3']
  );
  assert.deepEqual(
    toggleSelectAllQuotes(['q2'], ['q2'], 'q2'),
    []
  );
});

test('summarizeBatchQuoteDeleteResult formats single, multi, mixed, and skipped outcomes', () => {
  assert.equal(
    summarizeBatchQuoteDeleteResult({ deleted_ids: ['q1'], deleted_count: 1, skipped: [] }),
    'Cotización eliminada.'
  );
  assert.equal(
    summarizeBatchQuoteDeleteResult({ deleted_ids: ['q1', 'q2', 'q3'], deleted_count: 3, skipped: [] }),
    '3 cotizaciones eliminadas.'
  );
  assert.equal(
    summarizeBatchQuoteDeleteResult({
      deleted_ids: ['q1', 'q2'],
      deleted_count: 2,
      skipped: [{ id: 'q3', code: 'COT-3', reason: 'Tiene venta, versión, archivo u orden en espera vinculada.' }],
    }),
    '2 cotizaciones eliminadas · 1 omitida por vínculo o permiso.'
  );
  assert.equal(
    summarizeBatchQuoteDeleteResult({
      deleted_ids: [],
      deleted_count: 0,
      skipped: [{ id: 'q3', code: 'COT-3', reason: 'Tiene venta, versión, archivo u orden en espera vinculada.' }],
    }),
    'No se pudo eliminar la cotización seleccionada: Tiene venta, versión, archivo u orden en espera vinculada.'
  );
  assert.equal(
    summarizeBatchQuoteDeleteResult({
      deleted_ids: [],
      deleted_count: 0,
      skipped: [
        { id: 'q1', reason: 'Sin permiso para eliminarla.' },
        { id: 'q2', reason: 'Sin permiso para eliminarla.' },
      ],
    }),
    'No se pudieron eliminar las 2 cotizaciones seleccionadas: Sin permiso para eliminarla.'
  );
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const bar = await readFile(new URL('../src/pages/pos/components/POSCounterContextBar.tsx', import.meta.url), 'utf8');
const checkout = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');

test('POSCounterContextBar expone estado expandido accesible y preserva controles de contexto', () => {
  assert.match(bar, /aria-expanded=\{expanded\}/);
  assert.match(bar, /aria-controls=\{panelId\}/);
  assert.match(bar, /aria-label="Contexto operativo del mostrador"/);
  assert.match(bar, /hidden=\{!expanded\}/);
  assert.match(checkout, /<POSCounterContextBar/);
});

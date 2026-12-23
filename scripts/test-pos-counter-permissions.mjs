import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const checkout = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');

test('CheckoutWorkspace alinea módulo de lectura (sales vs quotes), sucursales visibles y permiso sales.edit', () => {
  assert.match(
    checkout,
    /const activeCommercialModule(?:\s*:\s*[^=]+)?\s*=\s*commercialMode\s*===\s*'quote'\s*&&\s*!form\.quoteId\s*\?\s*'quotes'\s*:\s*'sales'/,
  );
  assert.match(checkout, /hasPermission\(\s*activeCommercialModule\s*,\s*'view'\s*,\s*branch\.id\s*\)/);
  assert.match(checkout, /useCommercialStock\(\s*activeCommercialModule/);
  assert.match(checkout, /hasPermission\(\s*'sales'\s*,\s*'edit'/);
  assert.match(checkout, /canEditPOSSales/);
});

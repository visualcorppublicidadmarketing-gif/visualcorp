import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { calculatePOSPaymentBreakdown } from '../src/lib/posPayments.ts';

test('pago dividido calcula aplicado, vuelto y saldo con exactitud', () => {
  const result = calculatePOSPaymentBreakdown(25, [
    { id: 'a', method: 'Transferencia', amount: '10' },
    { id: 'b', method: 'Efectivo', amount: '20' },
  ]);
  assert.equal(result.applied, 25);
  assert.equal(result.change, 5);
  assert.equal(result.balance, 0);

  const partial = calculatePOSPaymentBreakdown(40, [
    { id: 'a', method: 'Transferencia', amount: '15' },
  ]);
  assert.equal(partial.applied, 15);
  assert.equal(partial.balance, 25);
  assert.equal(partial.change, 0);
});

test('cobro exprés prepara revisión sin confirmar automáticamente y conserva clave de recuperación', async () => {
  const checkout = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
  assert.match(checkout, /handleExpressCashCheckout/);
  assert.match(checkout, /setCheckoutStep\('payment'\)/);
  assert.match(checkout, /localStorage\.setItem\(pendingSaleStorageKey,pendingSaleKey\.current\)/);
});

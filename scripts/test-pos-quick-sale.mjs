import assert from 'node:assert/strict';
import test from 'node:test';

const quickSale = await import('../src/lib/posQuickSale.ts').catch(() => null);

function getFunction(name) {
  const fn = quickSale?.[name];
  assert.equal(typeof fn, 'function', `${name} must be exported by posQuickSale.ts`);
  return fn;
}

test('quick access keeps catalog favorites and ignores stale favorite IDs', () => {
  const selectPOSQuickAccessItems = getFunction('selectPOSQuickAccessItems');
  const catalog = [
    { id: 'regular', confirmed: true, kind: 'product' },
    { id: 'favorite-draft', confirmed: false, kind: 'product' },
    { id: 'favorite-service', confirmed: true, kind: 'service' },
  ];

  const result = selectPOSQuickAccessItems(
    catalog,
    new Set(['stale-id', 'favorite-service', 'favorite-draft']),
    (item) => item.kind === 'service',
  );

  assert.deepEqual(result.map((item) => item.id), ['favorite-draft', 'favorite-service']);
});

test('quick access falls back to the first six confirmed non-service catalog products', () => {
  const selectPOSQuickAccessItems = getFunction('selectPOSQuickAccessItems');
  const catalog = [
    { id: 'service-first', confirmed: true, kind: 'service' },
    { id: 'draft', confirmed: false, published: false, kind: 'product' },
    ...Array.from({ length: 7 }, (_, index) => ({
      id: `product-${index + 1}`,
      confirmed: index % 2 === 0,
      published: index % 2 !== 0,
      kind: 'product',
    })),
  ];

  const result = selectPOSQuickAccessItems(catalog, new Set(['stale-id']), (item) => item.kind === 'service');

  assert.deepEqual(result.map((item) => item.id), [
    'product-1', 'product-2', 'product-3', 'product-4', 'product-5', 'product-6',
  ]);
});

test('payment prefill writes the exact total only into the empty primary row', () => {
  const prefillPrimaryPaymentAmount = getFunction('prefillPrimaryPaymentAmount');
  const payments = [
    { id: 'payment-1', method: 'Efectivo', amount: '', reference: 'cash ref', note: 'front desk' },
    { id: 'payment-2', method: 'Tarjeta', amount: '5.00', reference: '1234', note: 'second' },
  ];

  const result = prefillPrimaryPaymentAmount(payments, 23.4);

  assert.deepEqual(result, [
    { id: 'payment-1', method: 'Efectivo', amount: '23.40', reference: 'cash ref', note: 'front desk' },
    { id: 'payment-2', method: 'Tarjeta', amount: '5.00', reference: '1234', note: 'second' },
  ]);
});

test('payment prefill preserves an existing primary amount, including zero', () => {
  const prefillPrimaryPaymentAmount = getFunction('prefillPrimaryPaymentAmount');
  const payments = [
    { id: 'payment-1', method: 'Transferencia', amount: '0.00', reference: 'captured', note: '' },
    { id: 'payment-2', method: 'Efectivo', amount: '', reference: '', note: '' },
  ];

  assert.deepEqual(prefillPrimaryPaymentAmount(payments, 23.4), payments);
});

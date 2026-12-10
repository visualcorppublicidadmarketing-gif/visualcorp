import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  COMMERCIAL_HANDOFF_STORAGE_KEY,
  consumeCommercialHandoff,
  resolveAutoOptionChoice,
  resolveConfiguredTaxRate,
  resolveDepositPercent,
  saveCommercialHandoff,
} from '../src/lib/commercialHandoff.ts';
import { calculatePOSLine } from '../src/lib/posPricing.ts';
import { calculateQuotePrice, getQuoteBasis } from '../src/lib/quotePricing.ts';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
  };
}

test('resolveDepositPercent respeta 0% y aplica fallback solo cuando falta valor', () => {
  assert.equal(resolveDepositPercent('0'), 0);
  assert.equal(resolveDepositPercent(0), 0);
  assert.equal(resolveDepositPercent(''), 50);
  assert.equal(resolveDepositPercent(null), 50);
  assert.equal(resolveDepositPercent('125'), 100);
  assert.equal(resolveDepositPercent('-10'), 0);
  assert.equal(resolveDepositPercent('35'), 35);
});

test('resolveConfiguredTaxRate unifica ivaPercent / taxRate y conserva 0% si es explícito', () => {
  assert.equal(resolveConfiguredTaxRate({ ivaPercent: 15 }), 15);
  assert.equal(resolveConfiguredTaxRate({ taxRate: 12 }), 12);
  assert.equal(resolveConfiguredTaxRate({ ivaPercent: 0 }), 0);
  assert.equal(resolveConfiguredTaxRate({ tax_rate: 8 }), 8);
  assert.equal(resolveConfiguredTaxRate({}), 15);
  assert.equal(resolveConfiguredTaxRate({ taxRate: 'invalido' }), 15);
});

test('resolveAutoOptionChoice autoselecciona primera opción válida para quantity_pricing y servicios', () => {
  const volumeProduct = {
    mode: 'quantity',
    customOptions: { quantity_pricing: true },
    optionPrices: [{ label: 'Talla S' }, { label: 'Talla M' }],
  };
  assert.equal(resolveAutoOptionChoice(volumeProduct, ''), 'Talla S');
  assert.equal(resolveAutoOptionChoice(volumeProduct, 'Talla M'), 'Talla M');

  const serviceProduct = {
    productKind: 'service',
    optionPrices: [{ label: 'Cambio adicional', price: 3 }, { label: 'Arte estándar', price: 15 }],
  };
  assert.equal(resolveAutoOptionChoice(serviceProduct, ''), 'Arte estándar');
  assert.equal(resolveAutoOptionChoice(serviceProduct, 'Cambio adicional'), 'Arte estándar');

  const regularAreaProduct = {
    mode: 'area',
    optionPrices: [{ label: 'Laminado mate', price: 4 }],
  };
  assert.equal(resolveAutoOptionChoice(regularAreaProduct, ''), '');
  assert.equal(resolveAutoOptionChoice(regularAreaProduct, 'Laminado mate'), 'Laminado mate');
});

test('saveCommercialHandoff y consumeCommercialHandoff transfieren datos una sola vez y validan destino/expiración', () => {
  const storage = createMemoryStorage();
  const ok = saveCommercialHandoff({
    target: 'pos',
    productId: 'prod-lona-13oz',
    mode: 'area',
    widthCm: 200,
    heightCm: 100,
    quantity: 3,
    priceTier: 'corporativo',
    optionChoice: 'Reforzada',
    discountPercent: 10,
    applyIva: true,
  }, storage);
  assert.equal(ok, true);

  // Un destino distinto no consume el handoff destinado al POS
  assert.equal(consumeCommercialHandoff('quote', 60_000, storage), null);
  assert.ok(storage.getItem(COMMERCIAL_HANDOFF_STORAGE_KEY));

  // El destino correcto lo lee y elimina (uso único)
  const consumed = consumeCommercialHandoff('pos', 60_000, storage);
  assert.ok(consumed);
  assert.equal(consumed.productId, 'prod-lona-13oz');
  assert.equal(consumed.widthCm, 200);
  assert.equal(consumed.heightCm, 100);
  assert.equal(consumed.quantity, 3);
  assert.equal(consumed.priceTier, 'corporativo');
  assert.equal(consumed.discountPercent, 10);
  assert.equal(consumeCommercialHandoff('pos', 60_000, storage), null);
});

test('Exprés, Cotizador y POS tienen conectado el handoff, favoritos con orgId y carga directa de ?quoteId=', async () => {
  const express = await readFile(new URL('../src/pages/operations/ExpressCalculatorPage.tsx', import.meta.url), 'utf8');
  const quote = await readFile(new URL('../src/pages/operations/OperationsQuotePage.tsx', import.meta.url), 'utf8');
  const pos = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');

  assert.match(express, /useAdvisorProductFavorites\(organizationId,\s*user\?\.id\)/);
  assert.match(express, /Pasar al Cotizador/);
  assert.match(express, /Enviar al POS/);
  assert.match(quote, /fromExpress/);
  assert.match(quote, /resolveDepositPercent\(/);
  assert.match(quote, /Cobrar .* en POS/);
  assert.match(pos, /const targetQuoteId = form\.quoteId \|\| entryParams\.get\('quoteId'\) \|\| ''/);
  assert.match(pos, /fromExpress/);
});

test('calculatePOSLine usa área exacta antes de redondear total igual que Cotizador y Exprés', () => {
  const product = { id: 'lona-13oz', mode: 'area', price: 45, unit: 'm²' };
  const posLine = calculatePOSLine({
    product,
    mode: 'area',
    quantity: 10,
    widthCm: 33.33,
    heightCm: 33.33,
    tier: 'pvp',
  });
  const quoteBasis = getQuoteBasis(product, { quantity: 10, area: (33.33 * 33.33) / 10000 });
  const quoteRaw = calculateQuotePrice(product, 'pvp', quoteBasis, '');
  const quoteRounded = Math.round((Number(quoteRaw) + Number.EPSILON) * 100) / 100;

  assert.ok(posLine);
  assert.equal(quoteRounded, 49.99);
  assert.equal(posLine.total, quoteRounded);
});

test('ExpressCalculatorPage reinicia acabados al cambiar producto, limita acabados a isAreaMode y exige cantidad entera', async () => {
  const express = await readFile(new URL('../src/pages/operations/ExpressCalculatorPage.tsx', import.meta.url), 'utf8');
  assert.match(express, /handleSelectProduct[\s\S]*?setFinishing\(\{\s*\.\.\.emptyCommercialFinishing\s*\}\)/);
  assert.match(express, /isAreaMode\s*\?\s*finishing\s*:\s*emptyCommercialFinishing/);
  assert.match(express, /Number\.isSafeInteger\(parsedQty\)/);
  assert.doesNotMatch(express, /Math\.floor\(Number\(quantity\)/);
});

import assert from 'node:assert/strict';
import test from 'node:test';
import { describePOSPriceExplanation } from '../src/lib/posPriceExplanation.ts';

test('explica tarifa base, escala alcanzada, siguiente umbral y precio acordado', () => {
  const product = {
    id: 'p1',
    unit: 'unidad',
    mode: 'quantity',
    tiers: [
      { min_qty: 1, max_qty: 4, unit_price: 10 },
      { min_qty: 5, max_qty: 20, unit_price: 8 },
    ],
  };

  const below = describePOSPriceExplanation({
    product, mode: 'quantity', quantity: 3, tier: 'pvp', unitPrice: 10, billedQuantity: 3, unit: 'unidad',
  });
  assert.equal(below.isCustomPrice, false);
  assert.equal(below.tierLabel, 'Tramo 1–4');
  assert.match(below.nextTierHint || '', /Desde 5 unidad.*\$8\.00.*faltan 2/);

  const boundary = describePOSPriceExplanation({
    product, mode: 'quantity', quantity: 5, tier: 'pvp', unitPrice: 8, billedQuantity: 5, unit: 'unidad',
  });
  assert.equal(boundary.tierLabel, 'Tramo 5–20');
  assert.equal(boundary.nextTierHint, null);

  const above = describePOSPriceExplanation({
    product, mode: 'quantity', quantity: 25, tier: 'pvp', unitPrice: 10, billedQuantity: 25, unit: 'unidad',
  });
  assert.equal(above.tierLabel, 'Normal');
  assert.equal(above.nextTierHint, null);

  const custom = describePOSPriceExplanation({
    product, mode: 'quantity', quantity: 3, tier: 'pvp', unitPrice: 7.5, billedQuantity: 3, unit: 'unidad', customUnitPriceApplied: true,
  });
  assert.equal(custom.isCustomPrice, true);
  assert.equal(custom.tierLabel, 'Precio acordado');
  assert.equal(custom.nextTierHint, null);
});

test('oculta sugerencia cuando priceBasis es total o cuando la opción no tiene tarifa válida', () => {
  const lotProduct = {
    id: 'lot-1',
    unit: 'millar',
    mode: 'quantity',
    priceBasis: 'total',
    tiers: [
      { min_qty: 1, max_qty: 1, unit_price: 45 },
      { min_qty: 2, max_qty: 5, unit_price: 80 },
    ],
  };
  const lot = describePOSPriceExplanation({
    product: lotProduct, mode: 'quantity', quantity: 1, tier: 'pvp', unitPrice: 45, billedQuantity: 1, unit: 'millar',
  });
  assert.equal(lot.nextTierHint, null);

  const optionProduct = {
    id: 'opt-1',
    unit: 'unidad',
    mode: 'quantity',
    customOptions: { quantity_pricing: true },
    tiers: [
      { min_qty: 1, max_qty: 9, option_prices: [{ option: 'Brillante', price: 12 }] },
      { min_qty: 10, max_qty: 50, option_prices: [{ option: 'Mate', price: 9 }] },
    ],
  };
  const opt = describePOSPriceExplanation({
    product: optionProduct, mode: 'quantity', quantity: 3, tier: 'pvp', optionChoice: 'Brillante', unitPrice: 12, billedQuantity: 3, unit: 'unidad',
  });
  assert.equal(opt.nextTierHint, null);
});

test('calcula área total como base para sugerencia de escala y maneja producto sin escalas', () => {
  const areaProduct = {
    id: 'a1',
    unit: 'm²',
    mode: 'area',
    tiers: [
      { min_qty: 1, max_qty: 4.99, unit_price: 15 },
      { min_qty: 5, unit_price: 12 },
    ],
  };
  const areaResult = describePOSPriceExplanation({
    product: areaProduct, mode: 'area', quantity: 2, widthCm: 100, heightCm: 150, tier: 'pvp', unitPrice: 15, billedQuantity: 3, unit: 'm²',
  });
  assert.match(areaResult.nextTierHint || '', /Desde 5 m².*\$12\.00.*faltan 2/);

  const plain = describePOSPriceExplanation({
    product: { id: 'plain', unit: 'unidad', mode: 'quantity', tiers: [] },
    mode: 'quantity',
    quantity: 2,
    tier: 'instalacion',
    unitPrice: 25,
    billedQuantity: 2,
    unit: 'unidad',
  });
  assert.equal(plain.tierLabel, 'Instalación');
  assert.equal(plain.nextTierHint, null);
});

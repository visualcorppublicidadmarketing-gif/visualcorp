import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeCustomerIntelligence,
  rankCustomersIntelligence,
  resolveCustomerPricingForCart,
} from '../src/pages/admin/customerIntelligenceModel.ts';

test('resolveCustomerPricingForCart applies corporate tier, falls back to PVP, and protects manual/install lines', () => {
  const result = resolveCustomerPricingForCart({
    isCorporate: true,
    lines: [
      { key: 'a', productId: 'p1', pricingTier: 'pvp', hasCorporatePrice: true },
      { key: 'b', productId: 'p2', pricingTier: 'pvp', hasCorporatePrice: false },
      { key: 'c', productId: 'p3', pricingTier: 'pvp', hasCorporatePrice: true, customUnitPriceApplied: true },
      { key: 'd', productId: 'p4', pricingTier: 'instalacion', hasCorporatePrice: true },
    ],
  });

  assert.equal(result.defaultTier, 'corporativo');
  assert.deepEqual(result.updatedKeys, ['a']);
  assert.deepEqual(result.fallbackPvpKeys, ['b']);
  assert.deepEqual(result.skippedManualKeys, ['c']);
  assert.deepEqual(result.skippedInstallKeys, ['d']);

  const nonCorp = resolveCustomerPricingForCart({ isCorporate: false, lines: [] });
  assert.equal(nonCorp.defaultTier, 'pvp');
});

test('computeCustomerIntelligence computes metrics, cooling risk, top products, and corporate candidate', () => {
  const summary = computeCustomerIntelligence({
    customerId: 'c1',
    customerName: 'Restaurante El Sabor',
    isCorporate: false,
    customerType: 'negocio_personal',
    businessCategory: 'comidas',
    today: '2026-12-23',
    sales: [
      {
        id: 's1', saleCode: 'V-01', status: 'confirmed', createdAt: '2026-10-01T15:00:00Z', netTotalCents: 12000,
        lines: [{ productKey: 'menu', label: 'Menú impreso', quantity: 20, netCents: 12000 }],
      },
      {
        id: 's2', saleCode: 'V-02', status: 'confirmed', createdAt: '2026-10-11T15:00:00Z', netTotalCents: 30000,
        lines: [{ productKey: 'lona', label: 'Lona exterior', quantity: 2, netCents: 30000 }],
      },
      {
        id: 's3', saleCode: 'V-03', status: 'confirmed', createdAt: '2026-10-21T15:00:00Z', netTotalCents: 18000,
        lines: [{ productKey: 'menu', label: 'Menú impreso', quantity: 30, netCents: 18000 }],
      },
      {
        id: 's4', saleCode: 'V-04', status: 'cancelled', createdAt: '2026-11-01T15:00:00Z', netTotalCents: 99999,
      },
    ],
  });

  assert.equal(summary.totalSalesCount, 3);
  assert.equal(summary.netRevenueCents, 60000);
  assert.equal(summary.averageTicketCents, 20000);
  assert.equal(summary.recordSaleCents, 30000);
  assert.equal(summary.recordSaleCode, 'V-02');
  assert.equal(summary.averageCycleDays, 10);
  assert.equal(summary.daysSinceLastPurchase, 63);
  assert.equal(summary.coolingRisk, true);
  assert.equal(summary.corporateCandidate, true);
  assert.equal(summary.topProducts[0].label, 'Menú impreso');
  assert.equal(summary.topProducts[0].units, 50);
  assert.equal(summary.topProducts[1].label, 'Lona exterior');
});

test('rankCustomersIntelligence sorts accurately by revenue and sales count', () => {
  const a = computeCustomerIntelligence({
    customerId: 'a', customerName: 'A', isCorporate: true, today: '2026-12-23',
    sales: [{ id: '1', status: 'confirmed', createdAt: '2026-12-20T12:00:00Z', netTotalCents: 50000 }],
  });
  const b = computeCustomerIntelligence({
    customerId: 'b', customerName: 'B', isCorporate: false, today: '2026-12-23',
    sales: [
      { id: '2', status: 'confirmed', createdAt: '2026-12-01T12:00:00Z', netTotalCents: 10000 },
      { id: '3', status: 'confirmed', createdAt: '2026-12-10T12:00:00Z', netTotalCents: 10000 },
    ],
  });

  assert.equal(rankCustomersIntelligence([b, a], 'revenue')[0].customerId, 'a');
  assert.equal(rankCustomersIntelligence([a, b], 'sales')[0].customerId, 'b');
});

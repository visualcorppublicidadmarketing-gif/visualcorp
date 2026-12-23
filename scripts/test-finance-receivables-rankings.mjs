import assert from 'node:assert/strict';
import test from 'node:test';
import { groupPermanentReceivables } from '../src/pages/operations/financeReceivablesModel.ts';
import { computeFinanceRankings } from '../src/pages/operations/financeRankingsModel.ts';

test('groups open receivables strictly by customer_id and isolates unidentified sales', () => {
  const rows = [
    {
      id: 's1',
      sale_code: 'V-001',
      customer_id: 'c1',
      customer_name: 'Ana Perez',
      customer_phone: '0991111111',
      branch_id: 'b1',
      advisor_id: 'a1',
      created_at: '2026-12-01T15:00:00.000Z',
      adjusted_total: 100,
      collected: 30,
      balance: 70,
      last_payment_at: '2026-12-02T15:00:00.000Z',
    },
    {
      id: 's2',
      sale_code: 'V-002',
      customer_id: 'c1',
      customer_name: 'Ana Perez',
      branch_id: 'b1',
      advisor_id: 'a1',
      created_at: '2026-12-10T15:00:00.000Z',
      adjusted_total: 50,
      collected: 0,
      balance: 50,
      last_payment_at: '2026-12-11T15:00:00.000Z',
    },
    // Same name and phone, NO customer_id -> must NOT merge with c1
    {
      id: 's3',
      sale_code: 'V-003',
      customer_id: null,
      customer_name: 'Ana Perez',
      customer_phone: '0991111111',
      branch_id: 'b1',
      advisor_id: 'a1',
      created_at: '2026-12-12T15:00:00.000Z',
      adjusted_total: 40,
      collected: 10,
      balance: 30,
    },
    // Customer with smaller debt
    {
      id: 's4',
      sale_code: 'V-004',
      customer_id: 'c2',
      customer_name: 'Luis Mora',
      branch_id: 'b2',
      advisor_id: 'a2',
      created_at: '2026-11-15T15:00:00.000Z',
      adjusted_total: 80,
      collected: 20,
      balance: 60,
    },
  ];

  const grouped = groupPermanentReceivables(rows, { today: '2026-12-23' });
  assert.equal(grouped.customers.length, 2);
  assert.equal(grouped.customers[0].customerId, 'c1');
  assert.equal(grouped.customers[0].totalBalanceCents, 12_000);
  assert.equal(grouped.customers[0].openOrdersCount, 2);
  assert.equal(grouped.customers[0].oldestSaleDate, '2026-12-01');
  assert.equal(grouped.customers[0].agingDays, 22);
  assert.equal(grouped.customers[0].lastPaymentAt, '2026-12-11T15:00:00.000Z');
  assert.equal(grouped.unidentifiedSales.length, 1);
  assert.equal(grouped.unidentifiedSales[0].id, 's3');
  assert.equal(grouped.totalBalanceCents, 21_000);

  const agedOnly = groupPermanentReceivables(rows, { today: '2026-12-23', aging: '31+' });
  assert.equal(agedOnly.customers.length, 1);
  assert.equal(agedOnly.customers[0].customerId, 'c2');
  assert.equal(agedOnly.unidentifiedSales.length, 0);
});

test('ranks jobs by sale_line_id only once even with multiple jobs or batches', () => {
  const sales = [
    {
      id: 'sale-a',
      status: 'confirmed',
      created_at: '2026-12-10T15:00:00.000Z',
      subtotal: 200,
      discount_total: 20, // 10% discount
      sale_lines: [
        { id: 'line-1', catalog_product_id: 'p1', description_snapshot: 'Lona 3x2', quantity: 2, unit_price: 100, line_total: 200, fulfilled_quantity: 2 },
      ],
    },
  ];
  const jobs = [
    { id: 'j1', sale_id: 'sale-a', sale_line_id: 'line-1', title: 'Lona 3x2', workflow_code: 'W-1', batch_count: 3 },
    { id: 'j2', sale_id: 'sale-a', sale_line_id: 'line-1', title: 'Lona 3x2', workflow_code: 'W-2', batch_count: 2 },
  ];

  const result = computeFinanceRankings({ sales, jobs, metric: 'jobsRevenue', direction: 'top' });
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].netRevenueCents, 18_000); // 200 * (1 - 0.10) counted once
  assert.equal(result.items[0].rank, 1);
  assert.equal(result.items[0].isStar, true);
});

test('distinguishes lowest revenue, missing cost, and negative margin with stable tie-breaking', () => {
  const sales = [
    {
      id: 'sale-b',
      status: 'confirmed',
      created_at: '2026-12-10T15:00:00.000Z',
      subtotal: 300,
      discount_total: 0,
      sale_lines: [
        { id: 'l1', catalog_product_id: 'prod-a', description_snapshot: 'Producto A', quantity: 1, unit_price: 100, line_total: 100, fulfilled_quantity: 1 },
        { id: 'l2', catalog_product_id: 'prod-b', description_snapshot: 'Producto B', quantity: 1, unit_price: 50, line_total: 50, fulfilled_quantity: 1 },
        { id: 'l3', catalog_product_id: 'prod-c', description_snapshot: 'Producto C', quantity: 1, unit_price: 100, line_total: 100, fulfilled_quantity: 1 },
        { id: 'l4', catalog_product_id: 'prod-d', description_snapshot: 'Producto D', quantity: 0, unit_price: 50, line_total: 0, fulfilled_quantity: 0 },
      ],
    },
  ];
  const costs = [
    { sale_line_id: 'l1', source_kind: 'inventory_cost', unit_cost_snapshot: 120, cost_total_snapshot: 120 }, // negative margin (-20)
    { sale_line_id: 'l2', source_kind: 'inventory_cost', unit_cost_snapshot: 20, cost_total_snapshot: 20 }, // positive margin (+30)
    // l3 has no cost snapshot -> excluded from margin ranking
  ];

  const lowest = computeFinanceRankings({ sales, saleLineCostSnapshots: costs, metric: 'revenue', direction: 'lowest', canViewProductMargins: true });
  assert.equal(lowest.items.length, 3); // prod-d excluded (inactive)
  assert.equal(lowest.items[0].key, 'prod-b');
  assert.equal(lowest.items[0].isLowestRevenue, true);
  assert.equal(lowest.items[0].isStar, false);

  const margin = computeFinanceRankings({ sales, saleLineCostSnapshots: costs, metric: 'margin', direction: 'top', canViewProductMargins: true });
  assert.equal(margin.items.length, 2);
  assert.equal(margin.items[0].key, 'prod-b');
  assert.equal(margin.items[0].marginCents, 3_000);
  assert.equal(margin.items[1].key, 'prod-a');
  assert.equal(margin.items[1].marginCents, -2_000);
  assert.equal(margin.items[1].negativeMargin, true);
  assert.equal(margin.items[1].isLowestRevenue, false);
  assert.equal(margin.marginCoverage.covered, 2);
  assert.equal(margin.marginCoverage.total, 3);
});

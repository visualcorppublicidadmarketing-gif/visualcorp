import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectOrderDiscrepancies,
  matchBankTransfers,
  parseBankStatementCsv,
} from '../src/pages/operations/financeControlModel.ts';

test('parseBankStatementCsv parses comma and semicolon formats and skips header', () => {
  const csv = [
    'Fecha;Referencia;Monto;Descripcion',
    '2026-12-20;TRF-001;125,50;Pago cliente A',
    '2026-12-21,TRF-002,$80.00,Pago cliente B',
  ].join('\n');

  const rows = parseBankStatementCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].amountCents, 12550);
  assert.equal(rows[1].reference, 'TRF-002');
  assert.equal(rows[1].amountCents, 8000);
});

test('matchBankTransfers handles exact, probable, unmatched, and prevents duplicate payment reuse', () => {
  const bankRows = [
    { id: 'b1', date: '2026-12-20', reference: 'REF-100', amountCents: 10000, description: '' },
    { id: 'b2', date: '2026-12-21', reference: '', amountCents: 10000, description: '' },
    { id: 'b3', date: '2026-12-22', reference: 'UNKNOWN', amountCents: 5500, description: '' },
  ];
  const systemTransfers = [
    { id: 'p1', saleCode: 'V-1', date: '2026-12-20', reference: 'ref100', amountCents: 10000 },
  ];

  const matches = matchBankTransfers({ bankRows, systemTransfers, dateWindowDays: 3 });
  assert.equal(matches[0].status, 'exact');
  assert.equal(matches[0].matchedPayment?.id, 'p1');
  // p1 already used, so b2 cannot reuse it
  assert.equal(matches[1].status, 'unmatched');
  assert.equal(matches[2].status, 'unmatched');
});

test('detectOrderDiscrepancies flags quote mismatch, delivered with balance, and overpaid credit', () => {
  const alerts = detectOrderDiscrepancies([
    { saleId: 's1', saleCode: 'V-1', customerName: 'A', quoteTotalCents: 10000, saleTotalCents: 12000, collectedNetCents: 12000 },
    { saleId: 's2', saleCode: 'V-2', customerName: 'B', saleTotalCents: 8000, collectedNetCents: 3000, delivered: true },
    { saleId: 's3', saleCode: 'V-3', customerName: 'C', saleTotalCents: 5000, collectedNetCents: 6500 },
  ]);
  assert.equal(alerts.length, 3);
  assert.equal(alerts[0].severity, 'high');
  assert.ok(alerts.some((a) => a.kind === 'quote_vs_sale'));
  assert.ok(alerts.some((a) => a.kind === 'delivered_with_balance'));
  assert.ok(alerts.some((a) => a.kind === 'overpaid_credit'));
});

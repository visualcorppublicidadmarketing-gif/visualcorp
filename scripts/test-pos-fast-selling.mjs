import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectSimilarRecentQuotes,
  getGuidedProductQuestions,
  normalizePurchaseOrderMeta,
  parseWhatsAppOrderText,
  suggestComplementaryServices,
} from '../src/pages/pos/posFastSellingModel.ts';

test('parseWhatsAppOrderText parses quantity, product, meters->cm dimensions, and finishes', () => {
  const parsed = parseWhatsAppOrderText('Necesito 3 lonas de 2 × 1 m con ojales e instalación');
  assert.equal(parsed.quantity, 3);
  assert.equal(parsed.productKeyword, 'lona');
  assert.equal(parsed.widthCm, 200);
  assert.equal(parsed.heightCm, 100);
  assert.ok(parsed.finishes.includes('ojales'));
  assert.ok(parsed.finishes.includes('instalación'));
  assert.equal(parsed.missingFields.length, 0);
});

test('suggestComplementaryServices excludes installation when already included', () => {
  const withInstall = suggestComplementaryServices({ productName: 'Lona 13oz', alreadyHasInstall: false });
  assert.ok(withInstall.some((s) => s.id === 'instalacion'));

  const withoutInstall = suggestComplementaryServices({ productName: 'Lona 13oz', alreadyHasInstall: true });
  assert.ok(!withoutInstall.some((s) => s.id === 'instalacion'));
});

test('detectSimilarRecentQuotes finds matching customer quotes within window', () => {
  const matches = detectSimilarRecentQuotes({
    customerId: 'c1',
    productKeyword: 'lona',
    today: '2026-12-23',
    windowDays: 14,
    recentQuotes: [
      { id: 'q1', quoteCode: 'COT-1', customerId: 'c1', createdAt: '2026-12-18T12:00:00Z', summaryText: 'Lona exterior 2x1', totalCents: 5000 },
      { id: 'q2', quoteCode: 'COT-2', customerId: 'c1', createdAt: '2026-11-01T12:00:00Z', summaryText: 'Lona exterior', totalCents: 4000 },
      { id: 'q3', quoteCode: 'COT-3', customerId: 'c2', createdAt: '2026-12-20T12:00:00Z', summaryText: 'Lona exterior', totalCents: 4000 },
    ],
  });
  assert.equal(matches.length, 1);
  assert.equal(matches[0].quoteCode, 'COT-1');
});

test('getGuidedProductQuestions and normalizePurchaseOrderMeta work cleanly', () => {
  assert.ok(getGuidedProductQuestions('credenciales').some((q) => q.includes('Excel')));
  const po = normalizePurchaseOrderMeta({ poNumber: ' oc-2026-44 ', paymentTerms: 'Crédito 15 días' });
  assert.equal(po.poNumber, 'OC-2026-44');
  assert.equal(po.hasPo, true);
});

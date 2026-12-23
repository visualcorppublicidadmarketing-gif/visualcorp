import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_RECEIPT_ADVISORS,
  ECUADOR_PAYMENT_PRESETS,
  buildReceiptMailtoUrl,
  buildWhatsAppReceiptUrl,
  formatEcuadorPhoneDisplay,
  getEntityInitials,
  normalizeEcuadorPhoneDigits,
  parseBankTextSnippet,
} from '../src/lib/paymentPresets.ts';

test('Ecuador presets include core banks, Deuna, PayPhone, cash, and custom', () => {
  const ids = new Set(ECUADOR_PAYMENT_PRESETS.map((p) => p.id));
  for (const required of ['produbanco', 'pichincha', 'guayaquil', 'pacifico', 'bolivariano', 'jep', 'deuna', 'payphone', 'cash', 'custom']) {
    assert.ok(ids.has(required), `Missing preset: ${required}`);
  }
});

test('parseBankTextSnippet extracts Produbanco savings account details cleanly', () => {
  const sample = `
    Banco Produbanco
    Cuenta de ahorros: 12006874466
    Titular: SAROMPRINTER S.A.S.
    RUC: 0993383283001
  `;
  const parsed = parseBankTextSnippet(sample);
  assert.equal(parsed.kind, 'bank_transfer');
  assert.equal(parsed.label, 'Produbanco');
  assert.equal(parsed.account_type, 'Cuenta de ahorros');
  assert.equal(parsed.account_number, '12006874466');
  assert.equal(parsed.beneficiary, 'SAROMPRINTER S.A.S.');
  assert.equal(parsed.tax_id, '0993383283001');
});

test('parseBankTextSnippet extracts checking account and avoids confusing RUC with account number', () => {
  const sample = `
    Banco Pichincha
    Cte: 2100456789
    RUC: 0991234567001
    Razón social: Gigaprint Milagro
  `;
  const parsed = parseBankTextSnippet(sample);
  assert.equal(parsed.label, 'Banco Pichincha');
  assert.equal(parsed.account_type, 'Cuenta corriente');
  assert.equal(parsed.tax_id, '0991234567001');
  assert.equal(parsed.account_number, '2100456789');
  assert.equal(parsed.beneficiary, 'Gigaprint Milagro');
});

test('parseBankTextSnippet detects payment link without inventing fields', () => {
  const parsed = parseBankTextSnippet('PayPhone https://pay.payphonetodoesposible.com/abc123');
  assert.equal(parsed.kind, 'payment_link');
  assert.equal(parsed.label, 'PayPhone');
  assert.equal(parsed.payment_url, 'https://pay.payphonetodoesposible.com/abc123');
  assert.equal(parsed.account_number, undefined);
  assert.equal(parsed.beneficiary, undefined);
});

test('WhatsApp and mailto helpers normalize Ecuadorian phone numbers', () => {
  assert.equal(normalizeEcuadorPhoneDigits('099 316 2667'), '593993162667');
  assert.equal(normalizeEcuadorPhoneDigits('+593 95 922 3222'), '593959223222');
  const wa = buildWhatsAppReceiptUrl('0993162667', 'Gigaprint');
  assert.ok(wa.startsWith('https://wa.me/593993162667?text='));
  assert.ok(decodeURIComponent(wa).includes('Gigaprint'));
  assert.equal(buildWhatsAppReceiptUrl(''), '');

  const mail = buildReceiptMailtoUrl('visualcorpmilagro@gmail.com', 'Visual Corp');
  assert.ok(mail.startsWith('mailto:visualcorpmilagro@gmail.com?subject='));
  assert.equal(getEntityInitials('Banco del Pacífico'), 'P');
  assert.equal(getEntityInitials('Cooperativa JEP'), 'J');
  assert.equal(getEntityInitials('Produbanco'), 'P');
});

test('DEFAULT_RECEIPT_ADVISORS includes confirmed Visual Corp and Gigaprint WhatsApp numbers', () => {
  assert.equal(DEFAULT_RECEIPT_ADVISORS.length, 6);
  const vcPhones = DEFAULT_RECEIPT_ADVISORS.filter((a) => a.brand_scope === 'visual_corp').map((a) => a.phone);
  const gpPhones = DEFAULT_RECEIPT_ADVISORS.filter((a) => a.brand_scope === 'gigaprint').map((a) => a.phone);
  assert.deepEqual(vcPhones, ['0967872396', '0997078212', '0999430219', '0989260442']);
  assert.deepEqual(gpPhones, ['0993162667', '0959223222']);
  assert.ok(DEFAULT_RECEIPT_ADVISORS.every((a) => a.is_active === true));
  assert.equal(formatEcuadorPhoneDisplay('0967872396'), '096 787 2396');
  assert.equal(formatEcuadorPhoneDisplay('+593993162667'), '099 316 2667');
});

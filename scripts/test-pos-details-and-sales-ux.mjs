import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { buildGoogleMapsPinUrl, formatCompactSaleTitle } from '../src/lib/posSalePresentation.ts';

const checkout = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
const optionalPanel = await readFile(new URL('../src/pages/pos/components/POSOptionalPanel.tsx', import.meta.url), 'utf8');

test('formatCompactSaleTitle acorta títulos largos de 1 y 2 artículos', () => {
  const single = formatCompactSaleTitle({
    customer: '',
    description: 'Lona premium brillante 13 oz (tejido 500 × 500) · 100 × 200 cm · 1 pieza · 2 m² c/u · 2 m² facturados · Corporativo · m² 7.5000 · Ojal grande: 4 por pieza × 1 = 4 · $0,50 c/u · $2,00 · Adaptación de arte · $5,00 por línea',
    code: 'VC-261224-C83CB3',
  });
  assert.equal(single.primaryTitle, 'Lona premium brillante 13 oz (tejido 500 × 500)');
  assert.equal(single.itemsSummary, 'Venta de mostrador');

  const multi = formatCompactSaleTitle({
    customer: 'Juan Pérez',
    description: 'Lona premium brillante 13 oz (tejido 500 × 500) · 100 × 100 cm · 1 pieza, Vinil adhesivo brillante (premium) · 100 × 100 cm · 1 pieza',
    code: 'VC-261224-AB8F85',
  });
  assert.equal(multi.primaryTitle, 'Juan Pérez');
  assert.match(multi.itemsSummary, /\+ 1 artículo/);
});

test('buildGoogleMapsPinUrl genera enlace funcional de Google Maps desde lat/lng', () => {
  assert.equal(
    buildGoogleMapsPinUrl(-2.134, -79.5941),
    'https://www.google.com/maps?q=-2.134000,-79.594100',
  );
  assert.equal(buildGoogleMapsPinUrl('abc', -79.5941), '');
  assert.equal(buildGoogleMapsPinUrl(95, -79.5941), '');
});

test('POSBriefEditor inicia con el editor enriquecido completo activo por defecto', () => {
  assert.match(optionalPanel, /const \[rich, setRich\] = useState\(true\);/);
});

test('CheckoutWorkspace exige datos de facturación con factura, integra FreeMapPinPicker y usa títulos compactos', () => {
  assert.match(checkout, /invoiceBillingMissing/);
  assert.match(checkout, /Para emitir factura ingresa nombre, cédula\/RUC y teléfono del cliente\./);
  assert.match(checkout, /FreeMapPinPicker/);
  assert.match(checkout, /pos-install-segmented/);
  assert.match(checkout, /saveLocationToCustomer/);
  assert.match(checkout, /formatCompactSaleTitle\(sale\)/);
});

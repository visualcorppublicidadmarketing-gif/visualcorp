import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const checkout = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/pages/pos/checkout-workspace.css', import.meta.url), 'utf8');
const migration = await readFile(
  new URL('../supabase/migrations/20261224160000_pos_optional_invoice_tax.sql', import.meta.url),
  'utf8',
);

test('IVA solo se cobra cuando el cliente requiere factura y por defecto está desactivado', () => {
  assert.match(checkout, /const \[requiresInvoice, setRequiresInvoice\] = useState\(false\);/);
  assert.doesNotMatch(checkout, /quoteApplyIva/);
  assert.match(checkout, /const effectiveTaxRate = requiresInvoice \? configuredTaxRate : 0;/);
  assert.match(checkout, /const activeTaxApplied=form\.quoteId\?quoteTaxApplied:requiresInvoice;/);
  assert.match(checkout, /requires_invoice:form\.quoteId\?quoteTaxApplied:requiresInvoice/);
  assert.match(checkout, /apply_tax:form\.quoteId\?quoteTaxApplied:requiresInvoice/);
});

test('el descuento inicia oculto por defecto y se despliega bajo demanda', () => {
  assert.match(checkout, /const \[discountControlsVisible,setDiscountControlsVisible\]=useState\(false\);/);
  assert.match(checkout, /id="pos-discount-controls" className="pos-discount-controls" hidden=\{!discountControlsVisible\}/);
});

test('los totales aparecen arriba en Orden actual y cada artículo tiene desplegable de detalles cerrado por defecto', () => {
  assert.match(checkout, /className="pos-order-hero-summary"/);
  assert.match(checkout, /totalFirst/);
  assert.match(checkout, /const \[detailsOpen, setDetailsOpen\] = useState\(false\);/);
  assert.match(checkout, /className=\{`pos-line-details-toggle/);
  assert.match(checkout, /\{detailsOpen && <div className="pos-line-details-drawer">/);
});

test('la sección de forma de pago vive en Etapa 3 para mantener Orden actual sticky en pantalla', () => {
  const reviewIdx = checkout.indexOf('className="pos-checkout-review"');
  const paymentIdx = checkout.indexOf('className="pos-payment-section pos-payment-section--review"');
  const asideIdx = checkout.indexOf('<aside className={`pos-order-summary');
  assert.ok(reviewIdx > 0, 'Debe existir pos-checkout-review');
  assert.ok(paymentIdx > reviewIdx && paymentIdx < asideIdx, 'La sección de pago debe vivir dentro de Etapa 3 antes del aside sticky');
  assert.match(css, /@container pos-shell \(min-width: 920px\)/);
  assert.match(css, /\.work-app \.pos-checkout-form > \.pos-checkout-steps \{\s*grid-column: 1;/);
  assert.match(css, /\.work-app \.pos-checkout-form > \.pos-order-summary \{[\s\S]*?grid-row: 1 \/ span 10;/);
  assert.match(css, /\.work-app \.pos-order-hero-summary label\.pos-invoice-toggle \{[\s\S]*?flex-direction: row;/);
  assert.match(css, /\.pos-order-hero-summary/);
});

test('la migración SQL pone v_tax_rate := 0 cuando requires_invoice o apply_tax es false', () => {
  assert.match(migration, /p_customer_data->>'requires_invoice'/);
  assert.match(migration, /p_customer_data->>'apply_tax'/);
  assert.match(migration, /v_tax_rate := 0;/);
  assert.match(migration, /v_quantity numeric\(14,4\);/);
  assert.match(migration, /v_price numeric\(18,8\);/);
});

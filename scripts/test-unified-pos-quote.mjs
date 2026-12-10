import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const navSrc = await readFile(new URL('../src/app/navigation.ts', import.meta.url), 'utf8');
const appSrc = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const posSrc = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');

test('navigation.ts unifica Comercial en POS y Cotizador ocultando rutas redundantes del menú', () => {
  assert.match(navSrc, /to:\s*'\/operaciones\/pos',\s*label:\s*'POS y Cotizador',\s*icon:\s*ShoppingCart,\s*module:\s*'sales',\s*anyOf:\s*\['sales',\s*'quotes'\]/);
  assert.match(navSrc, /to:\s*'\/operaciones\/cotizador'[^}]*hiddenFromSidebar:\s*true/);
  assert.match(navSrc, /to:\s*'\/operaciones\/calculadora-expres'[^}]*hiddenFromSidebar:\s*true/);
});

test('App.tsx dirige /operaciones/cotizador a PosPage en modo quote y redirige /operaciones/calculadora-expres', () => {
  assert.match(appSrc, /path="\/operaciones\/cotizador".*?<PosPage initialCommercialMode="quote"\s*\/>/);
  assert.match(appSrc, /path="\/operaciones\/calculadora-expres".*?Navigate to="\/operaciones\/pos"/);
});

test('CheckoutWorkspace elimina bloqueo manual de caja con ensureOpenCashSession', () => {
  assert.match(posSrc, /const ensureOpenCashSession\s*=/);
  assert.match(posSrc, /await ensureOpenCashSession\(form\.branchCode\)/);
  assert.doesNotMatch(posSrc, /cashShiftUnavailable/);
  assert.doesNotMatch(posSrc, /cashShiftPending/);
  assert.doesNotMatch(posSrc, /Abre primero tu turno de caja/);
  assert.match(posSrc, /Caja automática · se inicia sola al cobrar/);
});

test('CheckoutWorkspace unifica modo Venta/Cotización, WhatsApp exprés, ?fromRequest y Cotizaciones recientes', () => {
  assert.match(posSrc, /export function PosPage\(\{\s*initialCommercialMode = 'sale'/);
  assert.match(posSrc, /commercialMode === 'quote'/);
  assert.match(posSrc, /copyQuickProductWhatsApp/);
  assert.match(posSrc, /saveCartAsQuote/);
  assert.match(posSrc, /create_commercial_quote_durable/);
  assert.match(posSrc, /update_central_quote_status/);
  assert.match(posSrc, /fromRequest/);
  assert.match(posSrc, /Cotizaciones recientes/);
});

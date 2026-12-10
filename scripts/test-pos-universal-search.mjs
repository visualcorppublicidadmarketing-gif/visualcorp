import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  getPOSSearchResultLabel,
  rankPOSProducts,
  resolvePOSProductContext,
  selectPOSSearchProducts,
  shouldApplyPOSQuickFilters,
} from '../src/lib/posProductSearch.ts';

const checkout = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
const searchComponent = await readFile(new URL('../src/pages/pos/components/POSProductSearch.tsx', import.meta.url), 'utf8');
const responsiveStyles = await readFile(new URL('../src/pages/pos/checkout-workspace.css', import.meta.url), 'utf8');

test('los alias del taller encuentran y priorizan los materiales asociados', () => {
  const cases = [
    ['vn', { id: 'vinil-1', name: 'Vinil adhesivo', mode: 'area' }],
    ['ec', { id: 'lona-eco', name: 'Lona económica', mode: 'area' }],
    ['lc', { id: 'lona-campana', name: 'Lona de campaña', mode: 'area' }],
    ['bl', { id: 'backlight', name: 'Tela backlight', mode: 'area' }],
    ['tl', { id: 'traslucida', name: 'Lona traslúcida', mode: 'area' }],
  ];

  for (const [alias, product] of cases) {
    const relatedProduct = {
      id: 'related-' + product.id,
      name: 'Material adicional',
      description: product.name,
      mode: 'area',
    };
    const ranked = rankPOSProducts([relatedProduct, product], alias.toUpperCase(), {});
    assert.equal(ranked[0]?.id, product.id, 'alias ' + alias);
  }
});

test('una consulta no vacía usa el catálogo completo; sin consulta respeta el contexto rápido', () => {
  const catalog = [
    { id: 'unit', name: 'Producto unitario', mode: 'quantity' },
    { id: 'area', name: 'Producto por área', mode: 'area' },
    { id: 'service', name: 'Servicio', productKind: 'service', mode: 'quantity' },
  ];
  const contextProducts = [catalog[0]];

  assert.equal(selectPOSSearchProducts(catalog, contextProducts, '  '), contextProducts);
  assert.equal(selectPOSSearchProducts(catalog, contextProducts, 'vn'), catalog);
  assert.equal(shouldApplyPOSQuickFilters('   '), true);
  assert.equal(shouldApplyPOSQuickFilters(' vn '), false);
});

test('cada producto y servicio recibe una etiqueta de tipo y modo', () => {
  assert.equal(getPOSSearchResultLabel({ id: 'area', name: 'Lona', mode: 'area' }), 'Producto · m²');
  assert.equal(getPOSSearchResultLabel({ id: 'unit', name: 'Taza', mode: 'quantity' }), 'Producto · und');
  assert.equal(getPOSSearchResultLabel({ id: 'service', name: 'Diseño', productType: 'SERVICE', mode: 'quantity' }), 'Servicio');

  assert.deepEqual(resolvePOSProductContext({ id: 'area', name: 'Lona', mode: 'area' }), {
    catalogKind: 'product',
    cartMode: 'area',
  });
  assert.deepEqual(resolvePOSProductContext({ id: 'service', name: 'Diseño', productKind: 'service', mode: 'quantity' }), {
    catalogKind: 'service',
    cartMode: 'quantity',
  });
});

test('el POS conecta Todo, preserva el foco de edición y conserva el escaneo de códigos', () => {
  assert.match(checkout, /const \[catalogSearchAll,setCatalogSearchAll\]=useState\(true\)/);
  assert.match(checkout, /selectPOSSearchProducts<any>\(data\.catalog,productSearchContextCatalog,cartSearch\)/);
  assert.match(checkout, /products=\{searchCatalog\} query=\{cartSearch\}/);
  assert.match(checkout, /changeCatalogContext\('all'\)/);
  assert.match(checkout, /const context=resolvePOSProductContext\(product\)/);
  assert.match(checkout, /setCartMode\(context\.cartMode\)/);
  assert.match(checkout, /requestAnimationFrame\(\(\)=>document\.getElementById\(product\.mode==='area'\?'pos-cart-width':'pos-cart-quantity'\)\?\.focus\(\)\)/);
  assert.match(checkout, /const catalogProduct=data\.catalog\.find/);
  assert.match(searchComponent, /onMouseDown=\{\(event\) => event\.preventDefault\(\)\} onClick=\{\(\) => onChoose\(product\)\}/);
  assert.match(searchComponent, /onEnter\(query, activeIndex >= 0 \? visible\[activeIndex\] : visible\[0\]\)/);
});

test('la interfaz anuncia que el texto busca en Todo e identifica los resultados', () => {
  assert.match(searchComponent, /query\.trim\(\) \? 'Todo el catálogo · ' : ''/);
  assert.match(searchComponent, /getPOSSearchResultLabel\(product\)/);
  assert.match(searchComponent, /Productos y servicios encontrados/);
  assert.match(searchComponent, /applyQuickFilters && family/);
});

test('las pestañas y filtros conservan columnas fluidas y ajuste en móvil', () => {
  assert.match(responsiveStyles, /\.pos-mode-switch\.pos-catalog-contexts\s*\{\s*grid-template-columns:\s*repeat\(auto-fit,\s*minmax\(min\(100%,\s*10rem\),\s*1fr\)\);/);
  assert.match(responsiveStyles, /\.pos-catalog-contexts > button \{ min-width: 0; white-space: normal; min-height: 40px; \}/);
  assert.match(responsiveStyles, /\.pos-filter-pills-row\{display:flex;flex-wrap:wrap;/);
  assert.match(responsiveStyles, /@container pos-checkout-form \(max-width: 1100px\)/);
  assert.match(responsiveStyles, /\.pos-workspace-shell \.pos-product-browser\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(responsiveStyles, /@container pos-product-browser \(max-width: 440px\)/);
});

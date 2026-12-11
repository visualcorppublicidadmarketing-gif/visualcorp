import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const posSource = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
const fulfillmentCss = await readFile(new URL('../src/pages/pos/pos-fulfillment.css', import.meta.url), 'utf8');

test('production-area selector is collapsed, summarized, keyboard accessible, and keeps detail fields visible', () => {
  const detailsStart = posSource.indexOf('<details className="pos-work-area-disclosure">');
  assert.notEqual(detailsStart, -1, 'area controls should start in a native collapsed details element');
  const detailsEnd = posSource.indexOf('</details>', detailsStart);
  assert.ok(detailsEnd > detailsStart);

  const selector = posSource.slice(detailsStart, detailsEnd);
  assert.match(selector, /<summary[\s\S]*?Áreas de producción[\s\S]*?<small>\{selectedWorkAreaSummaryText\}<\/small>/);
  assert.match(selector, /POS_WORK_AREA_OPTIONS\.map\(\(areaOpt\)=>/);
  assert.match(selector, /type="checkbox"/);
  assert.match(posSource, /selectedWorkAreaSummary=selectedWorkAreaLabels\.length\?selectedWorkAreaLabels\.join\(' · '\):'Sin áreas seleccionadas'/);
  assert.match(selector, /<span>{areaOpt\.label} \({areaOpt\.code}\)<\/span>/);

  const optionsStart = posSource.indexOf('const POS_WORK_AREA_OPTIONS = [');
  const optionsEnd = posSource.indexOf('] as const;', optionsStart);
  assert.ok(optionsStart >= 0 && optionsEnd > optionsStart);
  const options = posSource.slice(optionsStart, optionsEnd);
  assert.equal((options.match(/\{ key:/g) || []).length, 6);
  assert.match(options, /key: 'design', label: 'Diseño', code: 'DIS'/);
  assert.match(options, /key: 'print', label: 'Impresión', code: 'IMP'/);
  assert.match(options, /key: 'structure', label: 'Taller · Estructura', code: 'TAL'/);
  assert.match(options, /key: 'install', label: 'Instalación', code: 'TAL'/);
  assert.match(options, /key: 'sublimation', label: 'Sublimación', code: 'SUB'/);
  assert.match(options, /key: 'laser', label: 'Corte Láser', code: 'LAS'/);

  for (const label of ['Solo Impresión', 'Diseño + Impresión', 'Rótulo completo']) {
    assert.ok(posSource.includes(label), 'quick template ' + label + ' must remain available');
  }
  assert.match(posSource, /if\(areaOpt\.key==='install'\)[\s\S]*?installationRequired:isOn/);
  assert.ok(posSource.indexOf("{selectedWorkAreas.includes('structure')") > detailsEnd);
  assert.ok(posSource.indexOf("(selectedWorkAreas.includes('install')||fulfillment.installationRequired)") > detailsEnd);
});

test('area selector CSS wraps safely, shows focus and uses a one-column mobile layout', () => {
  assert.match(fulfillmentCss, /\.pos-work-area-grid\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(fulfillmentCss, /\.pos-work-area-chip\s*\{[^}]*min-width:\s*0;/s);
  assert.match(fulfillmentCss, /\.pos-work-area-disclosure>summary:focus-visible\s*\{/);
  assert.match(fulfillmentCss, /@media\s*\(max-width:\s*560px\)[\s\S]*?\.pos-work-area-grid\s*\{[^}]*grid-template-columns:\s*1fr/s);
});

test('area summary uses singular grammar and keeps installation toggle synchronized with production area', () => {
  assert.ok(/selectedWorkAreaLabels\.length===1\?' seleccionada/.test(posSource), 'a single selected area should use singular grammar');
  const fulfillmentToggle = posSource.match(/<input type="checkbox" checked=\{fulfillment\.installationRequired\} onChange=\{\(event\)=>\{[\s\S]*?\}\}\/>/);
  assert.ok(fulfillmentToggle, 'the installation details checkbox must also update the production-area selection');
  assert.ok(/setSelectedWorkAreas/.test(fulfillmentToggle[0]), 'installation toggle changes must stay synchronized with the area list');
});

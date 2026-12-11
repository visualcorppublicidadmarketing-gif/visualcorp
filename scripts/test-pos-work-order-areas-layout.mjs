import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium } from '@playwright/test';

const fulfillmentCss = await readFile(new URL('../src/pages/pos/pos-fulfillment.css', import.meta.url), 'utf8');
const browserExecutable = [process.env.CHROME_PATH, process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, chromium.executablePath(), 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((candidate) => candidate && existsSync(candidate));
const html = [
  '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
  '<style>:root{--paper:#fff;--ink:#191522;--line:#e5e0ea;--muted:#666;--pos-accent:#a51091;--pos-accent-soft:#f5eefa;--pos-surface:#fff;--pos-line:#e5e0ea;--pos-ink:#191522}*{box-sizing:border-box}html,body{margin:0;width:100%;min-width:0}body{padding:12px;font:14px Arial,sans-serif}button{max-width:100%;white-space:normal;overflow-wrap:anywhere}.button{display:inline-flex;align-items:center;padding:8px;border:1px solid var(--line);border-radius:8px}</style>',
  '<style>', fulfillmentCss, '</style>',
  '<section class="pos-work-order-box" aria-label="Orden de Trabajo General y división por áreas">',
  '<div class="pos-work-order-head"><div><span>ORDEN DE TRABAJO GENERAL</span><h3>Nombre corto y sub-órdenes por área</h3><p>El ID de venta se genera al confirmar; al dividir por áreas cada responsable recibe su parte. Esta nota contiene texto extendido para validar ajuste de línea y ancho de pantalla.</p></div></div>',
  '<label>Nombre corto descriptivo de la orden<input style="width:100%;min-width:0" value=""></label>',
  '<div class="pos-work-presets" role="group" aria-label="Plantillas rápidas de áreas"><button class="button">Solo Impresión</button><button class="button">Diseño + Impresión</button><button class="button">Rótulo completo (Diseño + Impresión + Estructura + Instalación)</button></div>',
  '<details class="pos-work-area-disclosure"><summary><span class="pos-work-area-summary-copy"><strong>Áreas de producción</strong><small>6 seleccionadas · Diseño · Impresión · Taller · Estructura · Instalación · Sublimación · Corte Láser</small></span><span class="pos-work-area-chevron">⌄</span></summary>',
  '<div class="pos-work-area-grid" role="group" aria-label="Áreas de producción">',
  '<label class="pos-work-area-chip"><input type="checkbox"><span>Diseño (DIS)</span></label>',
  '<label class="pos-work-area-chip"><input type="checkbox"><span>Impresión (IMP)</span></label>',
  '<label class="pos-work-area-chip"><input type="checkbox"><span>Taller · Estructura (TAL)</span></label>',
  '<label class="pos-work-area-chip"><input type="checkbox"><span>Instalación (TAL)</span></label>',
  '<label class="pos-work-area-chip"><input type="checkbox"><span>Sublimación (SUB)</span></label>',
  '<label class="pos-work-area-chip"><input type="checkbox"><span>Corte Láser (LAS)</span></label>',
  '</div></details>',
  '<div class="pos-work-subcard"><strong>Orden para Taller · Fabricación de estructura</strong><div class="pos-work-subcard-grid"><label>Medidas<input style="width:100%;min-width:0"></label><label>Materiales<input style="width:100%;min-width:0"></label></div></div>',
  '</section></body></html>'
].join('');

test('work-order area selector has no horizontal overflow at desktop and mobile widths', async () => {
  const browser = await chromium.launch({ headless: true, ...(browserExecutable ? { executablePath: browserExecutable } : {}) });
  try {
    const page = await browser.newPage();
    for (const width of [950, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.setContent(html);
      const closed = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        open: document.querySelector('details').open,
        columns: getComputedStyle(document.querySelector('.pos-work-area-grid')).gridTemplateColumns.trim().split(/\s+/).length,
      }));
      assert.equal(closed.open, false, 'selector starts closed');
      assert.ok(closed.document <= width, 'closed selector overflows at ' + width + ' px: ' + JSON.stringify(closed));
      assert.ok(closed.body <= width, 'body overflows at ' + width + ' px: ' + JSON.stringify(closed));
      assert.equal(closed.columns, width <= 560 ? 1 : 2);

      await page.locator('summary').click();
      const expanded = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        open: document.querySelector('details').open,
        summaryWidth: document.querySelector('summary').getBoundingClientRect().width,
      }));
      assert.equal(expanded.open, true, 'native summary opens by click');
      assert.ok(expanded.document <= width, 'expanded selector overflows at ' + width + ' px: ' + JSON.stringify(expanded));
      assert.ok(expanded.body <= width, 'expanded body overflows at ' + width + ' px: ' + JSON.stringify(expanded));
      assert.ok(expanded.summaryWidth <= width, 'summary overflows at ' + width + ' px');
    }
  } finally {
    await browser.close();
  }
});

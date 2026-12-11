import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium } from '@playwright/test';

const css = await readFile(new URL('../src/pages/pos/checkout-workspace.css', import.meta.url), 'utf8');
const executablePath = [process.env.CHROME_PATH, chromium.executablePath(), 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && existsSync(p));
test('mobile summary fits the viewport and keeps controls reachable', async () => {
  const browser = await chromium.launch({headless:true, ...(executablePath ? {executablePath} : {})});
  try {
    const page = await browser.newPage();
    for (const [width,height] of [[320,700],[390,844],[640,360]]) {
      await page.setViewportSize({width,height});
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}body{margin:0}.pos-workspace-shell{--pos-surface:#fff;--pos-line:#ddd;--pos-ink:#111;--pos-muted:#444;--pos-accent:#a00072;--pos-accent-action:#a00072;--pos-accent-soft:#faf0f8}${css}</style><main class="pos-workspace-shell"><div class="pos-shell"><div style="height:1200px">Contenido</div><aside class="pos-order-summary is-open" data-checkout-step="order"><div class="pos-mobile-summary-bar"><div class="pos-mobile-summary-info"><small class="pos-mobile-summary-eyebrow">Orden actual</small><b class="pos-mobile-summary-total">$125,00</b></div><button class="pos-mobile-summary-toggle">Cerrar resumen</button></div><div class="pos-cart"><div class="pos-cart-line-wrap"><div class="pos-cart-line"><span class="pos-line-placeholder">A</span><span class="pos-line-main"><b>Un nombre de producto suficientemente largo para envolver en móvil</b></span><div class="pos-line-right-col"><div class="pos-line-quick-controls"><button class="pos-line-step-btn">−</button><span class="pos-line-qty-pill">1</span><button class="pos-line-step-btn">+</button><button class="icon-button">Duplicar</button><button class="icon-button">Quitar</button></div></div></div></div><div style="height:650px">Artículos</div></div><div class="pos-submit-actions"><button>Continuar</button></div></aside></div></main>`);
      const m = await page.evaluate(() => { const sheet=document.querySelector('.pos-order-summary'), toggle=document.querySelector('.pos-mobile-summary-toggle'), controls=[...document.querySelectorAll('.pos-line-quick-controls button')]; return {document:document.documentElement.scrollWidth, sheet:sheet.getBoundingClientRect().toJSON(), overflow:getComputedStyle(sheet).overflowY, toggle:toggle.getBoundingClientRect().height, controls:controls.map(e=>e.getBoundingClientRect().height)}; });
      assert.ok(m.document<=width, JSON.stringify(m));
      assert.ok(m.sheet.top>=0 && m.sheet.bottom<=height, JSON.stringify(m));
      assert.match(m.overflow,/auto|scroll/,JSON.stringify(m));
      assert.ok(m.toggle>=44 && m.controls.every(n=>n>=44),JSON.stringify(m));
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.locator('.pos-order-summary').evaluate(el => el.classList.remove('is-open'));
      const closed = await page.locator('.pos-order-summary').boundingBox();
      assert.ok(closed.y >= height - 90, `closed sheet covers content with reduced motion: ${JSON.stringify(closed)}`);
      await page.locator('.pos-order-summary').evaluate(el => el.classList.add('is-open'));
      const opened = await page.locator('.pos-order-summary').boundingBox();
      assert.ok(opened.y < height - 90 && opened.y >= 0, `open sheet is not visible with reduced motion: ${JSON.stringify(opened)}`);
      await page.emulateMedia({reducedMotion:'no-preference'});
    }
  } finally {await browser.close();}
});


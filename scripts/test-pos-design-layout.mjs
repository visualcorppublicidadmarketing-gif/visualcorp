import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { chromium } from '@playwright/test';

const css = readFileSync(new URL('../src/pages/pos/checkout-workspace.css', import.meta.url), 'utf8');
const executablePath = [process.env.CHROME_PATH, chromium.executablePath(), 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium'].find((p) => p && existsSync(p));
const longName = 'Vinil adhesivo extremadamente largo sin espacios XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX';

test('catalog controls remain legible and fit at responsive widths', async () => {
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  try {
    const page = await browser.newPage();
    for (const width of [320, 390, 768, 950, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>*{box-sizing:border-box}html,body{margin:0;min-width:0}body{font:14px Arial}.pos-workspace-shell{--pos-accent:#a51091;--pos-accent-soft:#f5eefa;--pos-surface:#fff;--pos-line:#ddd;--pos-ink:#191522;--pos-muted:#555;--line:#ddd;--paper:#fff;--muted:#555;--ink:#111;width:100%;min-width:0}</style><style>${css}</style><main class="pos-workspace-shell"><div class="pos-quick-access"><div class="pos-quick-access-heading"><strong>Acceso rápido</strong><small>Tus favoritos</small></div><div class="pos-quick-access-list"><button class="pos-quick-access-item"><span class="pos-quick-access-type">Servicio</span><span class="pos-quick-access-name">${longName}</span></button><button class="pos-quick-access-item"><span class="pos-quick-access-type">Producto</span><span class="pos-quick-access-name">Jarro</span></button></div></div><div class="pos-product-browser"><div class="pos-product-grid"><article class="pos-product-tile"><button class="pos-product-tile-main"><span class="pos-product-tile-copy"><strong>${longName}</strong><small>Servicio · unidad</small><span class="pos-stock-pill">Sin vínculo</span></span></button><button class="pos-tile-star-btn" aria-label="Favorito">★</button><div class="pos-product-tile-footer"><span>$5,00</span><button class="pos-tile-quick-add">Agregar</button></div></article></div></div></main>`);
      await page.locator('.pos-product-tile-main').evaluate((button) => { button.insertAdjacentHTML('afterbegin', '<span class="pos-product-tile-visual-wrap"><span class="pos-line-placeholder">foto</span></span>'); });
      const state = await page.evaluate(() => { const star = document.querySelector('.pos-tile-star-btn').getBoundingClientRect(); const image = document.querySelector('.pos-product-tile-visual-wrap').getBoundingClientRect(); return { document: document.documentElement.scrollWidth, body: document.body.scrollWidth, name: parseFloat(getComputedStyle(document.querySelector('.pos-quick-access-name')).fontSize), type: parseFloat(getComputedStyle(document.querySelector('.pos-quick-access-type')).fontSize), overlap: Math.max(0, Math.min(star.right,image.right)-Math.max(star.left,image.left)) * Math.max(0, Math.min(star.bottom,image.bottom)-Math.max(star.top,image.top)), controls: [...document.querySelectorAll('.pos-quick-access-item,.pos-tile-star-btn,.pos-tile-quick-add')].map(e => ({ width:e.getBoundingClientRect().width, height:e.getBoundingClientRect().height })) }; });
      assert.ok(state.document <= width && state.body <= width, `${width}: ${JSON.stringify(state)}`);
      assert.ok(state.name >= 13 && state.type >= 12, `${width}: ${JSON.stringify(state)}`);
      assert.ok(state.controls.every(c => c.width >= 44 && c.height >= 44), `${width}: ${JSON.stringify(state)}`);
      assert.equal(state.overlap, 0, `favorite overlaps product image at ${width}: ${JSON.stringify(state)}`);
    }
  } finally { await browser.close(); }
});

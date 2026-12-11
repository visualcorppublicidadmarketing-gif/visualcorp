import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import { chromium } from '@playwright/test';

const css = ['../src/design-system.css', '../src/app/design-tokens.css', '../src/app/admin-dark-refinements.css', '../src/pages/pos/checkout-workspace.css'].map(p => readFileSync(new URL(p, import.meta.url), 'utf8')).join('\n');
const executablePath = [process.env.CHROME_PATH, chromium.executablePath(), 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/chromium'].find(p => p && existsSync(p));

test('real theme tokens keep checkout text legible and layouts inside viewport', async () => {
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  try {
    const page = await browser.newPage();
    for (const dark of [false, true]) for (const width of [320, 390, 768, 950, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div class="work-app ${dark ? 'theme-dark' : ''}"><main class="pos-workspace-shell"><div class="pos-checkout-form"><nav class="pos-checkout-steps"><button class="pos-checkout-step is-active" aria-current="step"><span class="pos-checkout-step-number">1</span><span><strong>Pedido y cliente</strong><small>Artículos y sucursal</small></span></button><button class="pos-checkout-step"><span class="pos-checkout-step-number">2</span><span><strong>Detalles del trabajo</strong><small>Producción</small></span></button><button class="pos-checkout-step"><span class="pos-checkout-step-number">3</span><span><strong>Cobro y confirmación</strong><small>Revisa antes de guardar</small></span></button></nav><section class="pos-quick-access"><div class="pos-quick-access-heading"><strong>Acceso rápido</strong><small>Tus favoritos</small></div><div class="pos-quick-access-list"><button class="pos-quick-access-item"><span class="pos-quick-access-type">Servicio</span><span class="pos-quick-access-name">Lona para impresión</span></button></div></section></div></main></div>`);
      const result = await page.evaluate(() => {
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d');
        const rgb = color => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data].slice(0,3); };
        const luminance = color => rgb(color).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126,.7152,.0722][i], 0);
        const contrast = (a,b) => { const x=luminance(a), y=luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); };
        const number = getComputedStyle(document.querySelector('.pos-checkout-step.is-active .pos-checkout-step-number'));
        const item = getComputedStyle(document.querySelector('.pos-quick-access-item'));
        const type = getComputedStyle(document.querySelector('.pos-quick-access-type'));
        const name = getComputedStyle(document.querySelector('.pos-quick-access-name'));
        return {scroll:document.documentElement.scrollWidth, number:contrast(number.color,number.backgroundColor), type:contrast(type.color,item.backgroundColor), name:contrast(name.color,item.backgroundColor), current:document.querySelectorAll('[aria-current=step]').length};
      });
      assert.ok(result.scroll <= width, `${dark ? 'dark' : 'light'} ${width}: ${JSON.stringify(result)}`);
      for (const key of ['number','type','name']) assert.ok(result[key] >= 4.5, `${dark ? 'dark' : 'light'} ${width} ${key}: ${JSON.stringify(result)}`);
      assert.equal(result.current, 1);
    }
  } finally { await browser.close(); }
});

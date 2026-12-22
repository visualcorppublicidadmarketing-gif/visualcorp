import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

process.env.VITE_SUPABASE_URL = 'https://mock-production.supabase.co';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'test-key';
const user = { id: '10000000-0000-0000-0000-000000000002', aud: 'authenticated', role: 'authenticated', email: 'qa@example.test', app_metadata: { provider: 'email' }, user_metadata: { full_name: 'Ana Prueba' } };
const session = { access_token: 'mock-token', refresh_token: 'mock-refresh', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user };
const server = await createServer({ server: { host: '127.0.0.1', port: 5197, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ colorScheme: theme, reducedMotion: 'reduce' });
    await context.addInitScript(({ session, theme }) => {
      localStorage.setItem('sb-mock-production-auth-token', JSON.stringify(session));
      localStorage.setItem('vc-suite-theme', theme);
      localStorage.removeItem(`vc-home-profile-v1:${session.user.id}`);
    }, { session, theme });
    await context.route('https://mock-production.supabase.co/**', async route => {
      const path = new URL(route.request().url()).pathname;
      let data = [];
      if (path.endsWith('/auth/v1/user')) data = user;
      if (path.endsWith('/rpc/get_my_visualcorp_access')) data = {
        organization_id: '10000000-0000-0000-0000-000000000001',
        roles: [{ key: 'admin', name: 'Admin', role: 'admin' }],
        permissions: { dashboard: { view: true }, sales: { view: true }, quotes: { view: true }, inventory: { view: true }, crm: { view: true } }, work_access_open: true
      };
      if (path.endsWith('/rpc/get_visualcorp_operations_summary')) data = { sales_today_total: 400, sales_today_count: 2, open_leads: 3, inventory_low_stock: 1, quotes_this_month: 5 };
      if (path.endsWith('/rest/v1/sales')) data = Array.from({ length: 14 }, (_, i) => ({
        id: `10000000-0000-0000-0000-${String(i + 10).padStart(12, '0')}`,
        sale_code: `QA-${i + 1}`, status: 'confirmed', sale_lines: [], sale_payments: [],
        created_at: new Date(Date.now() - i * 86400000).toISOString(), total: 400 - i * 15
      }));
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range',
        ...(path.endsWith('/rest/v1/sales') ? { 'content-range': '0-13/14' } : {}) };
      await route.fulfill({ status: route.request().method() === 'OPTIONS' ? 204 : 200, contentType: 'application/json', headers, body: route.request().method() === 'OPTIONS' ? '' : JSON.stringify(data) });
    });
    await context.route(/https:\/\/(geocoding-api|api)\.open-meteo\.com\/.*/, route => route.fulfill({ status: 503, body: '{}' }));
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    for (const width of [375, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('http://127.0.0.1:5197/operaciones/', { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: /Mi trabajo/ }).waitFor({ timeout: 30000 });
      assert.equal(await page.locator('html').getAttribute('data-vc-theme'), theme);
      await page.getByRole('heading', { name: 'Resumen de operación' }).waitFor();
      if (process.env.QA_SCREENSHOT_DIR) {
        await mkdir(process.env.QA_SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({ path: join(process.env.QA_SCREENSHOT_DIR, `${theme}-${width}.png`), fullPage: false });
      }
      if (process.argv.includes('--before')) continue;
      assert.equal(await page.locator('.ops-desk-header').count(), 1);
      const headerFits = await page.locator('.ops-desk-header').evaluate(header => {
        const bounds = header.getBoundingClientRect();
        return [...header.children].every(child => {
          const rect = child.getBoundingClientRect();
          return rect.left >= bounds.left && rect.right <= bounds.right + 1;
        });
      });
      assert.ok(headerFits, 'El contenido del encabezado debe caber en su superficie');
      await page.locator('.ops-desk-trend-bars > span').first().waitFor();
      await page.getByRole('button', { name: /Buscar herramienta/ }).waitFor();
      const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
      assert.ok(dimensions.scroll <= dimensions.width + 1, JSON.stringify({ width, ...dimensions }));
      const profiles = page.getByRole('group', { name: 'Perfil de inicio' }).getByRole('button');
      for (let index = 0; index < await profiles.count(); index++) {
        const profile = profiles.nth(index);
        await profile.click();
        assert.equal(await profile.getAttribute('aria-pressed'), 'true');
      }
      await page.getByRole('button', { name: /Buscar herramienta/ }).click();
      const palette = page.getByRole('dialog', { name: 'Paleta global de comandos de Visual Corp Suite' });
      await palette.waitFor();
      await palette.getByRole('combobox').press('Escape');
      await palette.waitFor({ state: 'hidden' });
      assert.deepEqual(errors, []);
      console.log('Operaciones verificada', theme, width);
    }
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}

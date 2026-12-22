import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

process.env.VITE_SUPABASE_URL = 'https://mock-coordination.supabase.co';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'test-key';
const user = { id: '10000000-0000-0000-0000-000000000002', aud: 'authenticated', role: 'authenticated', email: 'qa@example.test', app_metadata: { provider: 'email' }, user_metadata: {} };
const session = { access_token: 'mock-token', refresh_token: 'mock-refresh', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user };
const counts = { all: 1, attention: 1, blocked: 0, overdue: 0, files: 0, quality: 0, delivery: 0, balance: 0 };
const job = { id: 'job-qa', organization_id: 'org-qa', branch_id: 'branch-qa', sale_id: 'sale-qa', sale_line_id: 'line-qa', sale_code: 'QA-1042', title: 'Rotulación de vitrina', customer_name: 'Cliente de prueba', status: 'open', specifications: {}, approval_required: false, artwork_review_status: 'not_required', due_at: '2026-12-24T15:00:00Z', design_status: 0, design_revision: 0 };
const step = { id: 'step-qa', job_id: job.id, step_key: 'design', step_order: 1, area_id: 'area-qa', area_code: 'DIS', area_name: 'Diseño', title: 'Preparar arte', status: 'in_progress', assigned_name: 'Ana', assigned_to: user.id, due_at: job.due_at, notes: null };
const server = await createServer({ server: { host: '127.0.0.1', port: 5196, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({ colorScheme: theme, reducedMotion: 'reduce' });
    await context.addInitScript(({ session, theme }) => {
      localStorage.setItem('sb-mock-coordination-auth-token', JSON.stringify(session));
      localStorage.setItem('vc-suite-theme', theme);
    }, { session, theme });
    await context.route('https://mock-coordination.supabase.co/**', async route => {
      const path = new URL(route.request().url()).pathname;
      let data = [];
      if (path.endsWith('/auth/v1/user')) data = user;
      if (path.endsWith('/rpc/get_my_visualcorp_access')) data = {
        organization_id: 'org-qa', roles: [{ key: 'admin', name: 'Admin', role: 'admin' }],
        permissions: { dashboard: { view: true }, sales: { view: true, edit: true }, workshop: { view: true, edit: true } }, work_access_open: true
      };
      if (path.endsWith('/rpc/list_production_coordination_jobs_filtered')) {
        const body = route.request().postDataJSON() || {};
        const empty = Boolean(body.p_search && !job.title.toLowerCase().includes(String(body.p_search).toLowerCase()));
        data = { total: empty ? 0 : 1, counts: empty ? { ...counts, all: 0, attention: 0 } : counts, balance_unavailable: false, items: empty ? [] : [{ source: 'job', job, steps: [step] }] };
      }
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      await route.fulfill({ status: route.request().method() === 'OPTIONS' ? 204 : 200, contentType: 'application/json', headers, body: route.request().method() === 'OPTIONS' ? '' : JSON.stringify(data) });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    for (const width of [320, 375, 640, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('http://127.0.0.1:5196/operaciones/coordinacion-trabajos', { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: 'Coordinación de trabajos' }).waitFor({ timeout: 30000 });
      await page.getByRole('heading', { name: 'Rotulación de vitrina' }).waitFor();
      assert.equal(await page.locator('html').getAttribute('data-vc-theme'), theme);
      if (process.env.QA_STYLE && width === 1280 && theme === 'dark') {
        console.log('STYLE', await page.locator('.pc-work-search').evaluate(el => [el, ...el.children].map(node => {
          const s = getComputedStyle(node), r = node.getBoundingClientRect();
          return { tag: node.tagName, display: s.display, direction: s.flexDirection, width: r.width, height: r.height, x: r.x, y: r.y, cssWidth: s.width, flex: s.flex };
        })));
      }
      if (process.env.QA_SCREENSHOT_DIR) {
        await mkdir(process.env.QA_SCREENSHOT_DIR, { recursive: true });
        await page.screenshot({ path: join(process.env.QA_SCREENSHOT_DIR, `${theme}-${width}.png`) });
      }
      if (!process.argv.includes('--before')) {
        assert.equal(await page.locator('.pc-desk-heading').count(), 1);
        assert.equal(await page.locator('.pc-page').getByRole('navigation', { name: 'Áreas de taller y producción' }).count(), 1);
        const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
        assert.ok(dimensions.scroll <= dimensions.width + 1, JSON.stringify({ width, ...dimensions }));
        const search = page.getByRole('searchbox', { name: 'Buscar trabajo' });
        await search.focus();
        const searchLayout = await page.locator('.pc-work-search').evaluate(el => ({
          direction: getComputedStyle(el).flexDirection,
          focused: el.contains(document.activeElement),
          outline: getComputedStyle(el).outlineStyle,
        }));
        assert.equal(searchLayout.direction, 'row');
        assert.ok(searchLayout.focused && searchLayout.outline !== 'none');
        await page.getByRole('button', { name: 'Bloqueados' }).click();
        await page.getByRole('button', { name: 'Bloqueados', pressed: true }).waitFor();
        await page.getByRole('button', { name: 'Todos los trabajos' }).click();
        await search.fill('sin coincidencia');
        await page.getByText('No hay coincidencias entre los trabajos cargados para los filtros seleccionados.').waitFor();
        await search.fill('');
        await page.getByRole('heading', { name: 'Rotulación de vitrina' }).waitFor();
        await page.getByRole('button', { name: 'Ver ficha' }).click();
        await page.waitForURL('**/*trabajo=job-qa*');
      }
      assert.deepEqual(errors, []);
      console.log('Coordinación verificada', theme, width);
    }
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}

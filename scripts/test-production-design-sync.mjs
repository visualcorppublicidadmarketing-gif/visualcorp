import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

process.env.VITE_SUPABASE_URL = 'https://mock-coordination.supabase.co';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'test-key';
const user = { id: '10000000-0000-0000-0000-000000000002', aud: 'authenticated', role: 'authenticated', email: 'qa@example.test', app_metadata: { provider: 'email' }, user_metadata: {} };
const session = { access_token: 'mock-token', refresh_token: 'mock-refresh', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user };
const routes = [
  ['coordinacion-trabajos', 'Coordinación'],
  ...['asesoria', 'diseno', 'impresion', 'sublimacion', 'laser', 'taller'].map(area => ['trabajos/' + area, area]),
  ['cartelera-taller', 'Cartelera'],
  ['rutas-productos', 'Rutas'],
];
const before = process.argv.includes('--before');
const populated = process.argv.includes('--populated');
const views = process.argv.includes('--views');
const areas = ['ASE', 'DIS', 'IMP', 'SUB', 'LAS', 'TAL'].map(code => ({
  id: 'area-' + code, code, name: code,
}));
const job = {
  id: 'job-qa', organization_id: '10000000-0000-0000-0000-000000000001',
  branch_id: 'branch-qa', sale_id: 'sale-qa', sale_line_id: 'line-qa',
  sale_code: 'QA-1042', title: 'Rotulación de vitrina', customer_name: 'Cliente de prueba',
  status: 'open', specifications: {}, approval_required: false, artwork_review_status: 'not_required',
  due_at: '2026-12-24T15:00:00Z',
};
const steps = areas.map((area, index) => ({
  id: 'step-' + area.code, job_id: job.id, area_id: area.id, area_code: area.code,
  area_name: area.name, step_key: area.code, step_order: index + 1, title: 'Preparar trabajo',
  status: index === 0 ? 'in_progress' : 'pending', assigned_name: 'Ana', assigned_to: user.id,
  due_at: job.due_at,
}));
const server = await createServer({ server: { host: '127.0.0.1', port: 5197, strictPort: true } });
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
        organization_id: '10000000-0000-0000-0000-000000000001',
        roles: [{ key: 'admin', name: 'Admin', role: 'admin' }],
        permissions: { dashboard: { view: true }, sales: { view: true, edit: true }, workshop: { view: true, edit: true } },
        work_access_open: true,
      };
      if (path.endsWith('/rpc/list_production_coordination_jobs_filtered')) data = {
        total: 0, items: [], counts: { all: 0, attention: 0, blocked: 0, overdue: 0, files: 0, quality: 0, delivery: 0, balance: 0 }, balance_unavailable: false,
      };
      if (populated) {
        if (path.endsWith('/rest/v1/areas')) data = areas;
        if (path.endsWith('/rest/v1/production_jobs') || path.endsWith('/rest/v1/design_queue_jobs')) data = [job];
        if (path.endsWith('/rest/v1/production_job_steps')) data = steps;
        if (path.endsWith('/rpc/list_production_coordination_jobs_filtered')) data = {
          total: 1, items: [{ source: 'job', job, steps }],
          counts: { all: 1, attention: 0, blocked: 0, overdue: 0, files: 0, quality: 0, delivery: 0, balance: 0 },
          balance_unavailable: false,
        };
      }
      const options = route.request().method() === 'OPTIONS';
      await route.fulfill({ status: options ? 204 : 200, contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
        body: options ? '' : JSON.stringify(data) });
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    let sharedSelection = false;
    for (const width of views ? [375, 1280] : populated ? [1280] : before || process.argv.includes('--quick') ? [375, 1280] : [320, 375, 768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [path, label] of routes) {
        await page.goto('http://127.0.0.1:5197/operaciones/' + path, { waitUntil: 'domcontentloaded' });
        const nav = page.getByRole('navigation', { name: 'Áreas de taller y producción' });
        await nav.waitFor({ timeout: 30000 });
        if (populated && (path.startsWith('trabajos/') || path === 'coordinacion-trabajos')) {
          await page.getByText(/Rotulación de vitrina/).first().waitFor({ timeout: 30000 });
        }
        assert.equal(await nav.getByRole('link').count(), 9, path);
        if (views && (path.startsWith('trabajos/') || path === 'coordinacion-trabajos')) {
          const group = page.getByRole('group', { name: 'Cambiar vista de trabajos' });
          await group.waitFor({ timeout: 30000 });
          const modes = ['Resumen', 'Tarjetas', 'Lista', 'Tabla', 'Iconos', 'Kanban', 'Día', 'Semana', 'Mes'];
          assert.equal(await group.getByRole('button').count(), modes.length, path);
          if (sharedSelection) assert.equal(await group.getByRole('button', { name: 'Tabla', exact: true }).getAttribute('aria-pressed'), 'true', path);
          for (const name of modes) {
            const button = group.getByRole('button', { name, exact: true });
            await button.click();
            await group.getByRole('button', { name, exact: true, pressed: true }).waitFor();
            assert.equal(await button.getAttribute('aria-pressed'), 'true', path + ' ' + name);
            assert.equal(new URL(page.url()).searchParams.get('view'), {
              Resumen: 'summary', Tarjetas: 'cards', Lista: 'list', Tabla: 'table', Iconos: 'icons',
              Kanban: 'kanban', Día: 'day', Semana: 'week', Mes: 'month',
            }[name], path + ' ' + name);
            const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
            assert.ok(dimensions.scroll <= dimensions.width + 1, JSON.stringify({ path, name, ...dimensions }));
          }
          await group.getByRole('button', { name: 'Tabla', exact: true }).click();
          sharedSelection = true;
        }
        if (!before) {
          assert.equal(await page.locator('.production-workspace').count(), 1, path);
          const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
          assert.ok(dimensions.scroll <= dimensions.width + 1, JSON.stringify({ path, ...dimensions }));
          const active = nav.locator('[aria-current="page"]');
          assert.equal(await active.count(), 1, path);
          await nav.getByRole('link', { name: 'Coordinación', exact: true }).focus();
          assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'A');
          await page.evaluate(() => document.activeElement?.blur());
        }
        if (process.env.QA_SCREENSHOT_DIR && [375, 390, 1280].includes(width)) {
          await mkdir(process.env.QA_SCREENSHOT_DIR, { recursive: true });
          await page.screenshot({ path: join(process.env.QA_SCREENSHOT_DIR, label + '-' + theme + '-' + width + '.png') });
        }
        if (!before && theme === 'light' && width === 1280) {
          const search = page.locator('.pc-work-search input, .pj-search input, .ws-search-field input, .pwr-search input').first();
          await search.fill('prueba');
          await page.waitForFunction(element => element?.value === 'prueba', await search.elementHandle());
          assert.equal(await search.inputValue(), 'prueba', path);
          await search.fill('');
        }
      }
      console.log('Producción verificada', theme, width, routes.length, 'rutas');
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser?.close();
  await server.close();
}

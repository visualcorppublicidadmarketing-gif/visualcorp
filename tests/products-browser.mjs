import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
import { goods } from '../src/features/products/domain.ts';
process.env.VITE_SUPABASE_URL = 'https://mock.supabase.co';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'test';
const server = await createServer({
  server: { host: '127.0.0.1', port: 5187, strictPort: true },
});
await server.listen();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', (e) => console.log('Error', e.message.slice(0, 200)));
  let role = 'gerencia';
  let catalog = goods.flatMap((g) =>
    g.skus.map((sku) => ({
      id: sku,
      sku,
      name: sku === 'PF004' ? 'Couché brillante · 350 g' : g.name,
      calc_type: g.slug === 'lonas' ? 'm2' : 'unit',
      price: 2,
      is_published: true,
    })),
  );
  const live = process.env.PC_PUBLIC_URL;
  if (live) {
    const skus = goods.flatMap((g) => g.skus);
    const result = await fetch(
      live +
        '/rest/v1/public_quote_catalog_products?select=sku,id,name,price,calc_type,price_scales,custom_options&sku=in.(' +
        skus.join(',') +
        ')',
      { headers: { apikey: process.env.PC_KEY } },
    );
    assert.ok(result.ok);
    catalog = await result.json();
    assert.deepEqual(catalog.map((p) => p.sku).sort(), skus.sort());
    console.log('Catálogo público verificado', catalog.length);
  }
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url());
    if (url.hostname === '127.0.0.1') return r.continue();
    if (url.hostname !== 'mock.supabase.co') return r.abort();
    const permissions = { quotes: { view: true }, sales: { view: true } };
    const payload = {
      organization_id: 'org',
      roles: [{ key: role, role: 'advisor' }],
      branch_scopes: [{ branch_id: null, profile_key: role, permissions }],
      permissions,
    };
    const json = url.pathname.endsWith('get_my_visualcorp_access')
      ? payload
      : url.pathname.endsWith('list_commercial_catalog')
        ? catalog
        : !live && url.pathname.endsWith('/sales')
          ? [
              {
                id: 'order',
                sale_lines: goods
                  .slice(0, 6)
                  .map((g) => ({ sku_snapshot: g.skus[0] })),
              },
            ]
          : [];
    return r.fulfill({ json });
  });
  const url = 'http://127.0.0.1:5187/productos';
  await page.goto(url);
  await page.waitForURL('http://127.0.0.1:5187/');
  await page.addInitScript(() =>
    localStorage.setItem(
      'sb-mock-auth-token',
      JSON.stringify({
        access_token: 'mock',
        refresh_token: 'mock',
        expires_at: Date.now() / 1000 + 9000,
        user: { id: 'abc', email: 'demo@example.org' },
      }),
    ),
  );
  await page.goto(url + '/tarjetas');
  await page.waitForURL('http://127.0.0.1:5187/');
  role = 'asesoras';
  await page.goto(url);
  await page.locator('.pc-hero').waitFor();
  if (!live)
    await page.getByText('Más vendidos', { exact: true }).first().waitFor();
  for (const width of [1366, 1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      String(width),
    );
    if (process.env.PC_SHOTS && [1366, 390].includes(width))
      await page.screenshot({
        path: process.env.PC_SHOTS + '/inicio' + width + '.png',
      });
  }
  await page.setViewportSize({ width: 1366, height: 850 });
  await page
    .locator('.site-nav-trigger')
    .filter({ hasText: 'Explorar' })
    .click();
  await page.locator('.site-explore-links a[href="/productos"]').click();
  await page.getByLabel('Buscar productos').fill('presentacion');
  await page.locator('.pc-card').first().click();
  await page.getByLabel('Cantidad', { exact: true }).fill(live ? '1000' : '12');
  await page.getByRole('button', { name: 'Presentar', exact: true }).click();
  await page.locator('dialog:modal').waitFor();
  assert.equal(
    await page.locator('dialog:modal output').innerText(),
    live ? '$50.00' : '$24.00',
  );
  assert.ok(
    !(await page.locator('dialog:modal').innerText()).includes(
      'Referencia interna',
    ),
  );
  if (live)
    await page.locator('dialog:modal .pc-tiers button').first().waitFor();
  if (process.env.PC_SHOTS)
    await page.screenshot({
      path: process.env.PC_SHOTS + '/prueba-presentacion.png',
    });
  await page.keyboard.press('Escape');
  await page.locator('dialog:not(:modal) output').waitFor();
  assert.equal(
    await page.locator('.pc-quote input').inputValue(),
    live ? '1000' : '12',
  );
  await page.setViewportSize({ width: 320, height: 800 });
  for (const g of goods) {
    await page.goto(url + '/' + g.slug);
    await page.locator('.pc-quote').waitFor();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      g.slug,
    );
    if (g.slug === 'tarjetas' && live) {
      await page.getByRole('button', { name: /UV selectivo/i }).click();
      assert.equal(
        await page.locator('.pc-quote output').innerText(),
        '$75.00',
      );
    }
    if (g.slug === 'lonas') {
      await page.getByLabel('Ancho (cm)').fill('200');
      await page.getByLabel('Alto (cm)').fill('150');
      assert.equal(
        await page.locator('.pc-quote output').innerText(),
        live ? '$15.00' : '$6.00',
      );
    }
  }
  console.log(
    'OK: sesión anónima, perfil excluido, asesora, 5 anchos, búsqueda, presentación, diez fichas y superficie',
  );
} catch (e) {
  console.log(
    (await browser.contexts()[0].pages()[0].locator('body').innerText()).slice(
      0,
      400,
    ),
  );
  throw e;
} finally {
  await browser.close();
  await server.close();
}

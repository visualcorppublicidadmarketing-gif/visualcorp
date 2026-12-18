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
  page.setDefaultTimeout(30000);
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
  if (process.env.PC_LARGE) {
    for (let i = 0; catalog.length < 187; i++)
      catalog.push({
        id: 'demo-' + i,
        sku: 'TEST' + i,
        name: 'Ejemplo de formato especial ' + i,
        category:
          i % 30 === 0
            ? 'Diseño de identidad'
            : 'Familia adicional de prueba ' + (i % 30),
        calc_type: 'unit',
        price: 1,
        is_published: true,
      });
  }
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url());
    if (url.hostname === '127.0.0.1') return r.continue();
    if (url.hostname !== 'mock.supabase.co') return r.abort();
    const permissions = {
      quotes: { view: true, edit: true },
      sales: { view: true },
      catalog_admin: { edit: role === 'admin' },
    };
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
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 320));
  });
  await page
    .locator('.xp-stage,details:has-text("Detalle técnico")')
    .first()
    .waitFor();
  if (!(await page.locator('.xp-stage').count()))
    throw Error(
      (await page.locator('details').first().textContent()).slice(0, 400),
    );

  if (process.env.PC_LARGE) {
    await page.setViewportSize({ width: 1366, height: 850 });
    assert.ok(
      await page
        .locator('.pc-categories')
        .evaluate((el) => el.clientHeight <= 110),
    );
    await page.locator('.pc-more').click();
    await page.getByLabel('Buscar categoría').fill('identidad');
    await page
      .locator('.pc-picker button')
      .filter({ hasText: 'Diseño de identidad' })
      .click();
    await page
      .locator('.pc-categories button[aria-pressed=true]')
      .filter({ hasText: 'Diseño de identidad' })
      .waitFor();
    assert.ok(
      await page
        .locator('.pc-categories .pc-placeholder')
        .evaluate((el) => el.clientHeight === 32),
    );
    await page.locator('.pc-categories button').first().click();
    await page.locator('.pc-pages button').first().click();
    assert.equal(await page.locator('.pc-reference-list a').count(), 24);
    await page.locator('.pc-template-filter input').first().fill('TEST158');
    assert.equal(await page.locator('.pc-reference-list a').count(), 1);
    await page.locator('.pc-template-filter input').first().fill('');
    for (const sel of [
      '.xp-board',
      '.pc-template-library',
      '.pc-reference-library',
    ]) {
      await page
        .locator(sel)
        .evaluate((el) =>
          el.scrollIntoView({ block: 'start', behavior: 'instant' }),
        );
      await page.waitForTimeout(180);
      if (process.env.PC_SHOTS)
        await page.screenshot({
          path: process.env.PC_SHOTS + '/' + sel.slice(1) + '.png',
        });
    }
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  }
  assert.equal(await page.locator('.xp-scenes button').count(), 8);
  for (let scene = 0; scene < 8; scene++) {
    await page.locator('.xp-scenes button').nth(scene).click();
    await page
      .locator('.xp-stage img')
      .evaluateAll((imgs) => Promise.all(imgs.map((img) => img.decode())));
    assert.ok((await page.locator('.xp-stage button').count()) >= 2);
  }
  await page.locator('.xp-slider input').fill('50');
  assert.equal(
    await page.locator('.xp-stage img').first().getAttribute('src'),
    '/products-v4/7.webp',
  );
  await page.locator('.xp-stage button').first().click();
  await page.locator('dialog:modal').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.xp-scenes button').first().click();
  await page.locator('.pc-advisor-toggle').click();
  await page.locator('.pc-advisor input[type=number]').first().fill('200');
  await page.locator('.pc-advisor-primary').first().click();
  await page.locator('.pc-advisor-cardhead').first().waitFor();
  await page.getByText('Presentar selección', { exact: true }).click();
  await page.locator('dialog:modal .vr-screen').waitFor();
  await page.keyboard.press('ArrowLeft');
  await page.getByText('Resumen de inversión', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.xp-masonry button').first().click();
  await page.locator('.xp-fields button').first().click();
  assert.equal(await page.locator('.xp-masonry article').count(), 1);
  await page.locator('.xp-fields button').first().click();
  if (process.env.PC_SHOTS)
    await page.locator('.xp').screenshot({
      path: process.env.PC_SHOTS + '/escenarios.png',
      style: '.site-header,.pc-cart-float{visibility:hidden!important}',
    });

  assert.equal(
    await page.getByText('Administrar fichas', { exact: true }).count(),
    0,
  );
  await page
    .locator('.pcs-home input[type=file]')
    .first()
    .setInputFiles('public/brand/visualcorp-wordmark.png');
  await page.locator('.pcs-home > .pcs-controls').first().waitFor();
  await page.locator('.pcs-enlarge').first().click();
  await page.locator('.pcs-zoom:modal .pcs-mockup').waitFor();
  await page.keyboard.press('Escape');
  if (process.env.PC_SHOTS)
    await page.locator('.pcs-home').screenshot({
      path: process.env.PC_SHOTS + '/mockups.png',
      style: '.site-header{visibility:hidden!important}',
    });
  await page.locator('.vr-tools').getByLabel('Favoritos').click();
  await page.keyboard.press('Escape');
  await page
    .locator('.vr-tools')
    .getByText('Presentación', { exact: true })
    .click();
  await page.locator('.vr-screen').waitFor();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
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
    const rail = page.locator('.pc-section[aria-label="Todo el catálogo"]');
    const track = rail.locator('.pc-track');
    await track.scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    const fits = await track.evaluate((el) => {
      const gap = parseFloat(getComputedStyle(el).gap);
      const padding = parseFloat(getComputedStyle(el).paddingLeft);
      const n =
        (el.clientWidth - 2 * padding + gap) /
        (el.firstElementChild.getBoundingClientRect().width + gap);
      return (
        Math.abs(n - Math.round(n)) < 0.01 &&
        Math.abs(el.clientWidth - innerWidth) < 3
      );
    });
    assert.ok(fits, 'Carrusel sin cortes a ' + width);
    if (process.env.PC_SHOTS && [1366, 390].includes(width))
      await page.screenshot({
        path: process.env.PC_SHOTS + '/carrusel' + width + '.png',
      });
    await rail.getByLabel('Siguiente en Todo el catálogo').click();
    await page.waitForTimeout(550);
    assert.equal(
      await rail.locator('.vr-window').getAttribute('data-left'),
      'true',
    );
    await track.evaluate((el) => el.scrollTo({ left: 0, behavior: 'instant' }));
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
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
  await page.getByLabel('Buscar productos').fill('120 × 200 cm');
  await page
    .locator(
      '.pc-section[aria-label="Resultados"] .pc-card[href="/productos/roll-up"]',
    )
    .waitFor();
  await page.getByLabel('Buscar productos').fill('60x160');
  await page
    .locator(
      '.pc-section[aria-label="Resultados"] .pc-card[href="/productos/banner-x"]',
    )
    .waitFor();
  await page.getByLabel('Buscar productos').fill('presentacion');
  await page
    .locator(
      '.pc-section[aria-label="Resultados"] .pc-card[href="/productos/tarjetas"]',
    )
    .click();
  await page
    .locator('.pc-quote')
    .getByLabel('Cantidad', { exact: true })
    .fill(live ? '1000' : '12');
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
    await page.locator('.pc-quote input').first().inputValue(),
    live ? '1000' : '12',
  );
  await page.getByRole('button', { name: 'Añadir a cotización' }).click();
  await page.locator('.pc-cart-sheet:modal .pc-cart-line').waitFor();
  await page.getByText('Preparar WhatsApp', { exact: true }).click();
  assert.ok(
    (await page.locator('.pc-cart-message textarea').inputValue()).length > 20,
  );
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Combos', exact: true }).click();
  await page.getByText('Añadir selección a la cotización').click();
  await page.locator('.pc-cart-sheet:modal').waitFor();
  assert.ok((await page.locator('.pc-cart-line').count()) > 1);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Comparar (0)', exact: true }).click();
  await page.getByLabel('Agregar a comparación').selectOption('tarjetas');
  assert.equal(await page.locator('.vr-compare article').count(), 3);
  await page.keyboard.press('Escape');
  await page.goto(url + '/banner-x');
  await page.locator('.pc-scale button').nth(1).click();
  assert.ok(
    (await page.locator('.pc-scale').innerText()).includes('80 × 200 cm'),
  );
  assert.equal(
    await page.locator('.pc-quote output').innerText(),
    live ? '$30.00' : '$2.00',
  );
  await page.locator('.pc-info summary').last().click();
  await page.locator('.pc-template-details .pc-template-actions').waitFor();
  for (const format of ['SVG', 'PDF', 'PNG']) {
    const download = page.waitForEvent('download');
    await page
      .locator('.pc-template-details')
      .getByRole('button', { name: format, exact: true })
      .click();
    const file = await download;
    assert.ok(
      file
        .suggestedFilename()
        .toLowerCase()
        .endsWith('.' + format.toLowerCase()),
    );
    assert.equal(await file.failure(), null);
  }
  await page
    .locator('.pcs-detail')
    .getByRole('button', { name: 'Materiales', exact: true })
    .click();
  await page
    .getByLabel('Acabados ilustrativos')
    .getByText('Holográfico', { exact: true })
    .click();
  await page.getByLabel('Comparación de mate y Holográfico').waitFor();

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(500);
  if (process.env.PC_SHOTS)
    await page.screenshot({ path: process.env.PC_SHOTS + '/banner-x.png' });
  if (process.env.PC_SHOTS) {
    await page.setViewportSize({ width: 1366, height: 1440 });
    await page.getByRole('button', { name: 'Presentar', exact: true }).click();
    await page.locator('dialog:modal').waitFor();
    await page.waitForTimeout(450);
    await page.screenshot({
      path: process.env.PC_SHOTS + '/ficha-completa.png',
    });
    await page.keyboard.press('Escape');
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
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
      await page
        .locator('.pc-grid')
        .getByRole('button', { name: /UV selectivo/i })
        .click();
      assert.ok(
        (await page.locator('.pc-specs').innerText()).includes('UV · 1 cara'),
      );
      assert.equal(
        await page.locator('.pc-quote output').innerText(),
        '$75.00',
      );
    }
    if (g.slug === 'banner-x') {
      await page.locator('.pc-mobile-lead button').click();
      assert.ok(
        await page
          .locator('.pc-quote input')
          .first()
          .evaluate((el) => el === document.activeElement),
      );
    }
    if (g.slug === 'dipticos')
      assert.ok(
        (await page.locator('.pc-scale').innerText()).includes('29,7 × 21 cm'),
      );
    if (g.slug === 'roll-up') {
      await page.locator('.pc-grid>div .pc-options button').nth(1).click();
      assert.equal(await page.locator('.pc-badge').innerText(), '120 × 200 cm');
      assert.ok(
        !(await page.locator('.pc-grid').innerText()).includes('80 × 200 cm'),
      );
    }
    if (g.slug === 'lonas') {
      await page.getByLabel('Ancho (cm)').fill('200');
      await page.getByLabel('Alto (cm)').fill('150');
      assert.equal(
        await page.locator('.pc-quote output').innerText(),
        live ? '$15.00' : '$6.00',
      );
      await page
        .locator('.pc-quote')
        .getByLabel('Cantidad', { exact: true })
        .fill('2');
      await page.locator('.pc-grid>div .pc-options button').nth(1).click();
      assert.equal(await page.getByLabel('Ancho (cm)').inputValue(), '200');
      assert.equal(await page.getByLabel('Alto (cm)').inputValue(), '150');
      assert.equal(
        await page
          .locator('.pc-quote')
          .getByLabel('Cantidad', { exact: true })
          .inputValue(),
        '2',
      );
      assert.equal(
        await page.locator('.pc-quote output').innerText(),
        live ? '$36.00' : '$12.00',
      );
    }
  }
  role = 'admin';
  await page.goto(url);
  await page.getByText('Administrar fichas', { exact: true }).click();
  await page.locator('.ed-dialog:modal').waitFor();
  await page.getByRole('button', { name: 'Nueva ficha', exact: true }).click();
  assert.ok(
    await page.evaluate(
      () =>
        document.querySelector('.ed-dialog').scrollWidth <=
        document.querySelector('.ed-dialog').clientWidth + 1,
    ),
  );
  await page.keyboard.press('Escape');
  console.log(
    'OK: sesión anónima, perfil excluido, asesora, 5 anchos, 8 escenarios, propuestas, colecciones, búsqueda, presentación, 16 fichas, superficie, materiales y descargas',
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

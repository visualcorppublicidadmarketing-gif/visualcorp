import assert from 'node:assert/strict';
import { build, preview } from 'vite';
import { chromium } from 'playwright';

const port = 5199;
const appUrl = `http://127.0.0.1:${port}`;
const apiUrl = 'https://mock-inventory-access.supabase.co';
const user = { id: '10000000-0000-0000-0000-000000000001', role: 'authenticated', email: 'access@example.test', app_metadata: {}, user_metadata: {} };
const session = { access_token: 'mock-token', refresh_token: 'mock-refresh', token_type: 'bearer', expires_at: 4102444800, user };
const organizationId = '10000000-0000-0000-0000-000000000002';
const branches = [
  { id: '10000000-0000-0000-0000-000000000003', code: 'VIS', name: 'Sucursal autorizada' },
  { id: '10000000-0000-0000-0000-000000000004', code: 'GIGA', name: 'Sucursal restringida' },
];
const product = { id: 'product-test', sku: 'POS-TEST', name: 'Producto de prueba POS', price: 12, price_corp: 9, price_inst: 18, category: 'Pruebas', calc_type: 'fixed', is_published: true };
const link = { catalog_product_id: product.id, inventory_variant_id: 'variant-test', branch_id: branches[0].id, location_code: 'MAIN', active: true };
const privateRelations = /\/(inventory_(?:items|variants|stock|locations|groups|movements|categories|item_costs|stock_metrics)|catalog_(?:products|inventory_links|material_recipes))$/;
const requests = [];
const importReads = [];
const samples = Array.from({length:247}, (_, i) => ({
  id:'item-' + i, name:'Vinil ' + String(i).padStart(3,'0'), sku:'SKU-' + i,
  base_unit:'unidad', active:true, tags:['taller'], custom_fields:{},
}));
const products = [product, ...Array.from({ length: 25 }, (_, i) => ({
  ...product, id: 'product-' + i, sku: 'ZZ' + (100 + i), name: 'Zeta ' + (100 + i), price_corp: null, price_inst: null,
}))];
let internalAccessEnabled = false;
let globalInventory = false;

function reply(body, status = 200) {
  return {
    status,
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
    body: status === 204 ? undefined : JSON.stringify(body),
  };
}

process.env.VITE_SUPABASE_URL = apiUrl;
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'inventory-access-test-key';
await build({ logLevel: 'error' });
const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } });
let browser;
try {
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome' });
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript((value) => {
    localStorage.setItem('sb-mock-inventory-access-auth-token', JSON.stringify(value));
    if (!localStorage.getItem('vc-suite-theme')) localStorage.setItem('vc-suite-theme', 'light');
    localStorage.setItem('visualcorp-suite-local-v1', JSON.stringify({
      schemaVersion: 1,
      catalog: [{ id: 'private-draft-cache', name: 'Borrador local privado', price: 99, published: false }],
      legacyCatalog: [{ id: 'private-legacy-cache', name: 'Ficha privada anterior' }],
      inventory: [{ sku: 'PRIVATE-CACHED-SKU', name: 'Private cached item' }],
      inventoryGroups: [{ name: 'Private group' }],
    }));
  }, session);

  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.stack || error.message));
  await page.route(`${apiUrl}/**`, async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill(reply(null, 204));
    const url = new URL(request.url());
    requests.push(url.pathname);
    if (url.pathname.endsWith('/inventory_import_rows')) importReads.push(request.method());
    if (internalAccessEnabled && url.pathname.endsWith('/inventory_items')) return route.fulfill(reply(samples));
    if (internalAccessEnabled && url.pathname.endsWith('/inventory_variants')) return route.fulfill(reply(samples.map(item => ({
      id:'v-' + item.id, sku:item.sku + '-01', item_id:item.id, active:true,
      attributes:{initial_branch_id: branches[0].id, stock_count_required:true},
    }))));
    if (url.pathname.endsWith('/auth/v1/user')) return route.fulfill(reply(user));
    if (url.pathname.endsWith('/rpc/get_my_visualcorp_access')) {
      const permissions = internalAccessEnabled ? {
        sales: { view: true }, quotes: { view: true },
        inventory: { view: true, edit: true, delete_records: true },
        inventory_costs: { view: true, edit: true, delete_records: true, view_costs: true, edit_costs: true },
        catalog_admin: { view: true, edit: true, edit_prices: true, delete_records: true },
        team: { view: true, edit: true, manage_members: true, manage_profiles: true, manage_suggestions: true },
        team_schedule: { view: true, edit: true },
      } : { sales: { view: true }, quotes: { view: true } };
      return route.fulfill(reply({
        organization_id: organizationId,
        roles: [{ key: internalAccessEnabled ? 'inventario' : 'asesoras', name: internalAccessEnabled ? 'Inventario y Catálogo' : 'Asesoría', role: internalAccessEnabled ? 'warehouse' : 'advisor' }],
        branch_scopes: [{ branch_id: globalInventory ? null : branches[0].id, role: internalAccessEnabled ? 'warehouse' : 'advisor', permissions }],
        permissions,
        work_access_open: true,
      }));
    }
    if (url.pathname.endsWith('/rpc/list_commercial_stock')) {
      assert.equal(request.postDataJSON().p_branch_id, branches[0].id);
      return route.fulfill(reply({
        links: [link],
        recipes: [],
        stock: [{
          inventory_variant_id: link.inventory_variant_id, branch_id: link.branch_id, location_code: link.location_code,
          item_sku: product.sku, variant_sku: 'POS-TEST-U', item_name: product.name, variant_label: 'Unidad',
          unit: 'unidad', quantity: 9, available_quantity: 7, count_pending: false, archived: false,
        }],
      }));
    }
    if ((internalAccessEnabled && url.pathname.endsWith('/catalog_products') && url.searchParams.has('order')) || url.pathname.endsWith('/rpc/list_commercial_catalog')) {
      return route.fulfill(reply(products));
    }
    if (url.pathname.endsWith('/branches')) {
      return route.fulfill(reply(url.searchParams.has('code') ? [branches[0]] : branches));
    }
    return route.fulfill(reply([]));
  });

  for (const route of ['inventario', 'catalogo']) {
    await page.goto(`${appUrl}/operaciones/${route}`);
    await page.getByText(/El acceso al panel se configura por módulos/).waitFor();
  }

  for (const route of ['pos', 'cotizador']) {
    await page.setViewportSize({ width: 1366, height: 900 });
    const stockRequest = page.waitForResponse((response) => response.url().endsWith('/rpc/list_commercial_stock'));
    await page.goto(`${appUrl}/operaciones/${route}`);
    assert.equal((await stockRequest).status(), 200);
    const rates = page.locator('.pos-product-tile .product-rates').first();
    await rates.waitFor({timeout:10000});
    for (const [tier, amount] of [['normal', '12,00'], ['corporativo', '9,00'], ['instalacion', '18,00']]) {
      assert.ok((await rates.locator('[data-tier="' + tier + '"] strong').innerText()).includes(amount), route + ' ' + tier);
    }
    const results = page.locator('.pos-product-tile');
    assert.equal(await results.count(), 12);
    await page.getByRole('button', {name:'Página siguiente'}).click({timeout:4000});
    const search = page.getByPlaceholder(/Nombre, descripción, código/);
    await search.fill('ZZ124');
    await results.getByText('Zeta 124', {exact:true}).waitFor({timeout:4000});
    assert.equal(await results.count(), 1);
    await search.fill('');
    await results.getByText(product.name, {exact:true}).waitFor({timeout:4000});
    if (route === 'pos') {
      assert.equal(await page.getByText('Borrador local privado', { exact: true }).count(), 0);
      await page.getByText(product.name, { exact: true }).first().click();
      await page.getByText(/Disponible en Sucursal autorizada: 7 unidad/).waitFor();
    } else {
      assert.equal(await page.getByText('Borrador local privado', { exact: true }).count(), 0);
      await page.getByRole('button', {name: /^Corporativo 1$/}).click({timeout:5000});
      assert.equal(await rates.locator('[data-tier="corporativo"]').getAttribute('data-active'), 'true');
      assert.equal(await rates.locator('strong').count(), 3);
    }
    for (const width of [390, 768, 1280, 1366]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.ok(await rates.evaluate(element => [...element.querySelectorAll('strong')].every(amount =>
        amount.clientWidth >= amount.scrollWidth && amount.getBoundingClientRect().right <= innerWidth
      )), route + ' tarifas visibles a ' + width);
      const layout = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        elements: Array.from(document.querySelectorAll('body *')).map((element) => ({
          tag: element.tagName,
          className: typeof element.className === 'string' ? element.className : '',
          right: Math.round(element.getBoundingClientRect().right),
          left: Math.round(element.getBoundingClientRect().left),
        })).filter((element) => element.right > window.innerWidth + 1 && element.left < window.innerWidth).slice(0, 8),
      }));
      assert.ok(layout.document <= layout.viewport, `${route}: ${width}px ${JSON.stringify(layout)}`);
    }
  }

  assert.ok(requests.some((path) => path.endsWith('/rpc/list_commercial_catalog')));
  assert.deepEqual(requests.filter((path) => privateRelations.test(path)), []);
  assert.deepEqual(await page.evaluate(() => {
    const { inventory, inventoryGroups, catalog, legacyCatalog } = JSON.parse(localStorage.getItem('visualcorp-suite-local-v1'));
    return { inventory, inventoryGroups, catalog, legacyCatalog };
  }), { inventory: [], inventoryGroups: [], catalog: [], legacyCatalog: [] });

  internalAccessEnabled = true;
  for (const theme of ['light', 'dark']) {
    globalInventory = theme === 'dark';
    await page.evaluate((nextTheme) => localStorage.setItem('vc-suite-theme', nextTheme), theme);
    for (const [route, heading] of [
      ['inventario', /^Inventario$/],
      ['catalogo', /Catálogo de productos y artículos/],
      ['servicios', /Catálogo de servicios/],
      ['equipo', /Usuarios y Accesos/],
    ]) {
      await page.goto(`${appUrl}/operaciones/${route}`);
      await page.getByRole('heading', { name: heading }).first().waitFor({ timeout: 10000 }).catch(async (error) => {
        console.log(`Ruta interna ${route}/${theme}:`, (await page.locator('body').innerText()).slice(0, 1500));
        console.log('Permiso simulado:', internalAccessEnabled, 'Errores:', pageErrors);
        throw error;
      });
      if (route === 'catalogo') {
        await page.getByRole('button', {name:/Ver catálogo completo/}).click({timeout:6000});
        const pager = page.getByRole('navigation', {name:'Paginación de catálogo', exact:true});
        const fields = page.locator('.catalog-rate-field input');
        await pager.waitFor({timeout:5000});
        assert.equal(await fields.count(), 36);
        if (globalInventory) await fields.first().fill('12.25', {timeout:4000});
        else assert.ok(await fields.first().isDisabled());
        await pager.getByRole('button', {name:'Página siguiente'}).click();
        await pager.getByRole('button', {name:'Página anterior'}).click();
        assert.equal(await fields.first().inputValue(), globalInventory ? '12.25' : '12');
        await page.getByPlaceholder(/Buscar en|Busca por nombre, SKU/).first().fill('ZZ124');
        await page.getByText('Zeta 124', {exact:true}).first().waitFor({timeout:5000});
        assert.equal(await fields.count(), 3);
      }
      if (route === 'inventario') {
        const pager = page.getByRole('navigation',{name:'Paginación de inventario',exact:true});
        await pager.waitFor({timeout:8000});
        const cards = page.locator('.inventory-product-card');
        assert.equal(await cards.count(),12);
        assert.ok(importReads.length > 0 && importReads.every(method => method === 'HEAD'));
        const pageSelection = page.getByRole('checkbox', {name:/Esta página/});
        if (globalInventory) {
          await pageSelection.check({timeout:4000});
          assert.match(await page.locator('.inventory-bulk-count').innerText(), /12 seleccionados/);
        } else assert.equal(await pageSelection.count(), 0);
        await pager.getByRole('button',{name:'Página siguiente'}).click();
        if (globalInventory) {
          assert.equal(await pageSelection.isChecked(), false);
          assert.match(await page.locator('.inventory-bulk-count').innerText(), /12 seleccionados/);
          await page.locator('.inventory-bulk-clear').click();
        }
        assert.match(await pager.innerText(), /13–24 de 247/);
        await page.getByRole('button',{name:'Tabla',exact:true}).click();
        assert.equal(await page.locator('.inventory-insights-row').count(),12);
        await pager.getByRole('combobox').selectOption('24');
        assert.equal(await page.locator('.inventory-insights-row').count(),24);
        await pager.getByRole('button',{name:/Última página/}).click();
        assert.equal(await page.locator('.inventory-insights-row').count(),7);
        await page.getByRole('button',{name:'Tarjetas',exact:true}).click();
        assert.equal(await cards.count(),7);
        const quick = page.getByRole('searchbox', { name: /Buscar artículo en todas/ });
        await quick.fill('vinil MAIN');
        await quick.press('Enter');
        await page.waitForFunction(() => document.querySelector('#inventory-catalog .inventory-insights-search input')?.value === 'vinil MAIN', null, {timeout:5000});
        assert.match(await pager.innerText(),/1–24 de 247/);
        await page.locator('#inventory-catalog .inventory-insights-search input').fill('SKU-246');
        assert.equal(await cards.count(),1);
        assert.match(await cards.innerText(),/Vinil 246/);
        await page.locator('#inventory-catalog .inventory-insights-search input').clear();
        await pager.getByRole('combobox').selectOption('12');
        await page.getByRole('tab',{name:'Existencias',exact:true}).click();
        await pager.waitFor({timeout:5000});
        assert.equal(await cards.count(),0);
        assert.equal(await page.locator('.inventory-table-wrap tbody > tr').count(),12);
        await page.getByRole('tab',{name:'Artículos físicos'}).click();
        await pager.waitFor({timeout:5000});
        await page.getByRole('button',{name:'Métricas',exact:true}).click();
        assert.equal(await cards.count(),0);
        assert.equal(await pager.count(),0);
        await page.getByRole('button',{name:'Tarjetas',exact:true}).click();
        assert.equal(await cards.count(),12);
        const locationStylesLoaded = await page.evaluate(() => {
          const hasRule = (rules) => Array.from(rules).some((rule) => {
            if (rule.selectorText?.includes('.inventory-location-card')) return true;
            return rule.cssRules ? hasRule(rule.cssRules) : false;
          });
          return Array.from(document.styleSheets).some((sheet) => {
            try { return hasRule(sheet.cssRules); } catch { return false; }
          });
        });
        assert.ok(locationStylesLoaded, 'InventoryLocations stylesheet should be included in the rendered inventory route');
      }
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme, `${route} html theme`);
      assert.equal(await page.evaluate(() => document.body.dataset.theme), theme, `${route} body theme`);
      for (const width of [390, 768, 1280, 1366]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const layout = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
        assert.ok(layout.document <= layout.viewport, `${route}/${theme}: ${width}px ${JSON.stringify(layout)}`);
      }
    }
  }

  assert.deepEqual(pageErrors, []);
  console.log('POS/Cotizador operan con lectura comercial; rutas internas por permiso y en ambos temas pasan responsive a 390–1366 px.');
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
}

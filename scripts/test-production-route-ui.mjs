import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';

process.env.VITE_SUPABASE_URL = 'https://mock-routes.supabase.co';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'test-key';
const user = { id: '10000000-0000-0000-0000-000000000002', aud: 'authenticated', role: 'authenticated', email: 'qa@example.test', app_metadata: {}, user_metadata: {} };
const session = { access_token: 'mock-token', refresh_token: 'mock-refresh', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user };
const products = [
  { id: 'p1', sku: 'TEST1', name: 'Camiseta DTF A3', subcategory: 'Textiles', is_published: true },
  { id: 'p2', sku: 'TEST2', name: 'Jarro Mason transparente', subcategory: 'Souvenirs', is_published: true },
  { id: 'p3', sku: 'TEST3', name: 'Jarro sublimado', subcategory: 'Souvenirs', is_published: true },
  { id: 'p4', sku: 'TEST4', name: 'Pin personalizado', subcategory: 'Souvenirs', is_published: true },
];
const server = await createServer({ server: { host: '127.0.0.1', port: 5198, strictPort: true } });
let browser;
try {
  await server.listen();
  const { buildFamilyWorkflowSuggestions, buildProductWorkflowRecommendations } =
    await server.ssrLoadModule('/src/lib/productWorkflowRoutes.ts');
  const family = ['1', '2', '3', '4'].map(id => ({ id, name: id === '4' ? 'Jarro transparente' : 'Jarro sublimado', family: 'Souvenirs' }));
  const routes = family.slice(0, 3).map(product => ({ catalog_product_id: product.id, workflow_code: 'sublimation' }));
  assert.equal(buildFamilyWorkflowSuggestions(family, routes).size, 0);
  assert.equal(buildProductWorkflowRecommendations(family, routes).has('4'), false);
  browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(session => localStorage.setItem('sb-mock-routes-auth-token', JSON.stringify(session)), session);
  let writes = 0;
  await context.route('https://mock-routes.supabase.co/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (!['GET', 'OPTIONS'].includes(method) && /\/rest\/v1\/(catalog_product_workflow_routes|catalog_family_workflow_routes|production_workflow_templates)$/.test(path)) writes++;
    let data = [];
    if (path.endsWith('/auth/v1/user')) data = user;
    if (path.endsWith('/rpc/get_my_visualcorp_access')) data = {
      organization_id: '10000000-0000-0000-0000-000000000001',
      roles: [{ key: 'admin', name: 'Admin', role: 'admin' }],
      permissions: { dashboard: { view: true }, sales: { view: true, edit: true }, workshop: { view: true, edit: true } },
      work_access_open: true,
    };
    if (path.endsWith('/rest/v1/catalog_products')) data = products;
    if (path.endsWith('/rest/v1/production_workflow_templates')) data = [
      { code: 'dtf_textile', name: 'Estampado DTF textil', active: true, steps: [] },
      { code: 'sublimation', name: 'Sublimación', active: true, steps: [] },
    ];
    if (path.endsWith('/rest/v1/catalog_product_workflow_routes')) data = [
      { id: 'r1', catalog_product_id: 'p3', workflow_code: 'sublimation', active: true },
      { id: 'r2', catalog_product_id: 'p4', workflow_code: 'review', active: true },
    ];
    await route.fulfill({ status: method === 'OPTIONS' ? 204 : 200, contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' },
      body: method === 'OPTIONS' ? '' : JSON.stringify(data) });
  });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:5198/operaciones/rutas-productos');
  await page.getByRole('button', { name: 'Auto-clasificar catálogo' }).click({ timeout: 45000 });
  const dialog = page.getByRole('dialog');
  try {
    await dialog.getByText('2 productos requieren definir su proceso', { exact: false }).waitFor({ timeout: 6000 });
  } catch (error) {
    console.error('Contenido del diálogo', await dialog.innerText().catch(() => 'Sin diálogo'));
    throw error;
  }
  await dialog.getByText('Estampado DTF textil', { exact: false }).first().waitFor();
  assert.equal(await dialog.getByRole('button', { name: 'Aplicar 1 ruta' }).count(), 1);
  assert.equal(writes, 0);
  console.log('Asistente verificado con productos claros, ambiguos y asignados');
} finally {
  await browser?.close();
  await server.close();
}

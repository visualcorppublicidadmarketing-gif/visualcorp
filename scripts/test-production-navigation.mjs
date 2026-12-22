import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

process.env.VITE_SUPABASE_URL = 'https://mock-production.supabase.co';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'test-key';
const user = { id: '10000000-0000-0000-0000-000000000002', aud: 'authenticated', role: 'authenticated',
  email: 'qa@example.test', app_metadata: { provider: 'email' }, user_metadata: {} };
const session = { access_token: 'mock-token', refresh_token: 'mock-refresh', token_type: 'bearer',
  expires_in: 3600, expires_at: 4102444800, user };
const labels = ['Coordinación', 'Asesoría', 'Diseño', 'Impresión', 'Sublimación', 'Corte láser', 'Taller', 'Cartelera', 'Rutas'];
const paths = ['/operaciones/coordinacion-trabajos', ...['asesoria','diseno','impresion','sublimacion','laser','taller'].map(x=>'/operaciones/trabajos/'+x)];
const server = await createServer({ server: { host: '127.0.0.1', port: 5198, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  await context.addInitScript(s=>localStorage.setItem('sb-mock-production-auth-token',JSON.stringify(s)), session);
  await context.route('https://mock-production.supabase.co/**', async route=>{
    const path = new URL(route.request().url()).pathname;
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    let data = [];
    if (path.endsWith('/auth/v1/user')) data = user;
    if (path.endsWith('/rpc/get_my_visualcorp_access')) data = {
      organization_id: '10000000-0000-0000-0000-000000000001', roles: [{ key:'admin',name:'Admin',role:'admin' }],
      permissions: { dashboard:{view:true}, sales:{view:true,edit:true}, workshop:{view:true,edit:true} }, work_access_open:true };
    if (path.endsWith('/rpc/list_production_coordination_jobs_filtered')) data = { items:[],total:0,counts:{all:0,attention:0,blocked:0,overdue:0,files:0,quality:0,delivery:0,balance:0} };
    await route.fulfill({ status: route.request().method()==='OPTIONS'?204:200, contentType:'application/json', headers, body: route.request().method()==='OPTIONS'?'':JSON.stringify(data) });
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:5198'+paths[0],{waitUntil:'domcontentloaded'});
  const nav = page.getByRole('navigation',{name:'Áreas de taller y producción'});
  await nav.waitFor({timeout:30000});
  if (process.env.QA_SCREENSHOT_DIR) {
    await mkdir(process.env.QA_SCREENSHOT_DIR,{recursive:true});
    for (const width of [390,1366]) {
      await page.setViewportSize({width,height:900});
      await nav.screenshot({path:join(process.env.QA_SCREENSHOT_DIR,`coordinacion-${width}.png`)});
    }
  }
  for (const width of [320,390,768,1280,1366]) {
    await page.setViewportSize({width,height:900});
    for (let i=0;i<paths.length;i++) {
      await nav.locator('a[aria-current="page"]').filter({hasText:labels[i]}).waitFor();
      assert.equal(await nav.count(),1);
      assert.equal(await nav.getByRole('link').count(),labels.length);
      assert.equal(await nav.locator('[aria-current="page"]').count(),1);
      assert.equal(await nav.getByRole('link',{name:labels[i],exact:true}).getAttribute('aria-current'),'page');
      assert.equal(await page.getByRole('navigation',{name:'Cambio rápido de área'}).count(),0);
      assert.equal(await page.getByRole('navigation',{name:'Áreas de trabajo'}).count(),0);
      const dimensions=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(dimensions.scroll<=dimensions.width+1,JSON.stringify({width,...dimensions,path:paths[i]}));
      const next=(i+1)%paths.length;
      await nav.getByRole('link',{name:labels[next],exact:true}).click();
      await page.waitForURL('**'+paths[next]);
      await nav.waitFor();
    }
    console.log('Navegación verificada',width);
  }
  assert.deepEqual(errors,[]);
} finally { await browser?.close(); await server.close(); }

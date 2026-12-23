import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { setTimeout as wait } from 'node:timers/promises';

// Synthetic, local-only POS benchmark. No production credentials or writes.
const apiPort = 55831;
const webPort = 5197;
const owner = '20000000-0000-0000-0000-000000000001';
const org = '10000000-0000-0000-0000-000000000001';
const products = Array.from({length:Number(process.env.POS_BENCH_PRODUCTS || 187)}, (_, i) => ({
  id:'p'+i, sku:'P'+i, name:'Producto '+i, category:'Familia '+i%32, price:10, calc_type:'unit', image:'/images/calculator/lona_banner.png'
}));
const server = createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const path = new URL(req.url, 'http://localhost').pathname;
  let body = [];
  if (path.endsWith('/auth/v1/user')) body = {id:owner,role:'authenticated'};
  if (path.endsWith('/get_my_visualcorp_access')) body = {
    organization_id:org, work_access_open:true, roles:[{role:'owner',name:'Dirección'}],
    permissions:{sales:{view:true,edit:true},quotes:{view:true,edit:true}}
  };
  if (path.endsWith('/list_commercial_catalog')) body = products;
  if (path.endsWith('/branches')) body = [{id:'branch1',code:'VIS',name:'Visual Corp'}];
  if (path.endsWith('/list_commercial_stock')) body = {links:[],recipes:[],stock:[]};
  if (path.endsWith('/calculator_settings')) body = {};
  res.end(JSON.stringify(body));
});
await new Promise(resolve => server.listen(apiPort, '127.0.0.1', resolve));
const vite = spawn(process.execPath, ['node_modules/vite/bin/vite.js',...(process.env.POS_BENCH_PREVIEW ? ['preview'] : []),'--host','127.0.0.1','--port',String(webPort),'--strictPort'], {
  env:{...process.env,VITE_SUPABASE_URL:'http://127.0.0.1:'+apiPort,VITE_SUPABASE_PUBLISHABLE_KEY:'local-test-key'},
  stdio:'ignore', windowsHide:true
});
let browser;
const watchdog = setTimeout(() => { console.error('Benchmark timed out'); process.exit(2); }, 120000);
try {
  for (let i=0;i<80;i++) {
    try { if ((await fetch('http://127.0.0.1:'+webPort)).ok) break; } catch {}
    await wait(250);
  }
  browser = await chromium.launch({headless:true, ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'})});
  const context = await browser.newContext({viewport:{width:1440,height:900}});
  await context.addInitScript(({owner}) => localStorage.setItem('sb-127-auth-token', JSON.stringify({
    access_token:'mock-owner-jwt',refresh_token:'mock-refresh',expires_in:3600,expires_at:4102444800,
    token_type:'bearer',user:{id:owner,email:'owner@example.test',aud:'authenticated',role:'authenticated',user_metadata:{full_name:'Dirección'}}
  })), {owner});
  await context.addInitScript(() => {
    window.__posLayoutShifts = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__posLayoutShifts.push({value:entry.value, sources:entry.sources?.map(source => ({node:source.node?.nodeName, className:source.node?.className, previous:source.previousRect.toJSON(), current:source.currentRect.toJSON()}))});
    }).observe({type:'layout-shift', buffered:true});
  });
  const page = await context.newPage();
  const requested = [];
  page.on('request', request => requested.push(request.url()));
  await page.routeWebSocket(/realtime\/v1\/websocket/, ws => ws.onMessage(() => {}));
  await page.goto('http://127.0.0.1:'+webPort+'/operaciones/pos');
  await page.getByRole('heading',{name:'Agrega los productos'}).waitFor({timeout:30000});
  await page.waitForTimeout(1200);
  const preview = page.locator('img.pos-product-image').first();
  await preview.waitFor({timeout:10000});
  if (!(await preview.getAttribute('src'))?.includes('/pos-thumbnails/')) throw new Error('POS preview did not use a thumbnail');
  if (requested.some(url => url.includes('/images/calculator/lona_banner.png'))) throw new Error('Original image requested on initial POS load');
  console.log('Initial layout shifts (synthetic)', JSON.stringify(await page.evaluate(() => window.__posLayoutShifts)));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name,x.value]));
  const measure = async label => {
    const before = await metrics();
    const start = Date.now();
    for (const [x,y] of [[500,350],[800,450],[1100,500]]) await page.mouse.move(x,y);
    const after = await metrics();
    console.log(label, JSON.stringify({wallMs:Date.now()-start,
      layoutMs:Math.round((after.LayoutDuration-before.LayoutDuration)*1000),
      styleMs:Math.round((after.RecalcStyleDuration-before.RecalcStyleDuration)*1000),
      scriptMs:Math.round((after.ScriptDuration-before.ScriptDuration)*1000)}));
  };
  await measure('current');
  await page.locator('.vc-global-cursor[data-mode]').waitFor({state:'attached',timeout:5000});
  const quickAdd = page.getByRole('button',{name:'Agregar rápido Producto 0',exact:true});
  const buttonCursor = await quickAdd.evaluate(el => getComputedStyle(el).cursor);
  if (buttonCursor !== 'none') throw new Error('Global cursor did not replace the native button cursor: '+buttonCursor);
  const searchCursor = await page.locator('[data-pos-product-search-input]').evaluate(el => getComputedStyle(el).cursor);
  if (searchCursor === 'none') throw new Error('Search input lost its native cursor');
  const rootAnimation = await page.evaluate(() => getComputedStyle(document.documentElement).animationName);
  if (rootAnimation.includes('vc-scrollbar-gradient')) throw new Error('Global scrollbar animation regressed');
  if (process.argv.includes('--reproduce')) {
    const tag = await page.addStyleTag({content:
      '@property --vc-scrollbar-angle {syntax:"<angle>";inherits:true;initial-value:0deg}' +
      '@keyframes vc-scrollbar-gradient {to{--vc-scrollbar-angle:360deg}}' +
      ':root{animation:vc-scrollbar-gradient 5s linear infinite!important}'});
    await measure('legacy-root-animation');
    await tag.evaluate(el => el.remove());
  }
  const search = page.locator('[data-pos-product-search-input]');
  const searchStart = Date.now();
  const beforeSearch = await metrics();
  await search.evaluate(el => el.focus({preventScroll:true}));
  const focused = await metrics();
  await search.fill('Producto 17');
  const afterSearch = await metrics();
  console.log('Search fill', Date.now()-searchStart, JSON.stringify({layoutMs:Math.round((afterSearch.LayoutDuration-beforeSearch.LayoutDuration)*1000),styleMs:Math.round((afterSearch.RecalcStyleDuration-beforeSearch.RecalcStyleDuration)*1000),scriptMs:Math.round((afterSearch.ScriptDuration-beforeSearch.ScriptDuration)*1000)}));
  await page.locator('button[aria-label="Agregar rápido Producto 17"]').waitFor({state:'attached',timeout:10000});
  await search.press('Enter');
  await page.locator('.pos-selected-product').waitFor({timeout:10000});
  await search.fill('');
  console.log('Catalog search and keyboard selection', Date.now()-searchStart, 'ms');
  if (requested.some(url => /\/rest\/v1\/sales(?:\?|$)/.test(url))) throw new Error('POS loaded the global sales list');
  await page.getByRole('button',{name:'Agregar rápido Producto 0',exact:true}).click({timeout:10000});
  await page.getByRole('heading',{name:/1 artículo/}).waitFor({timeout:10000});
  await page.getByRole('button',{name:/2 Detalles del trabajo/}).click({timeout:10000});
  await page.getByRole('textbox',{name:/Descripción del trabajo/}).waitFor({timeout:10000});
  console.log('POS cart and work details verified without submitting a sale');
  await context.close();
} finally {
  await browser?.close(); vite.kill(); server.close(); clearTimeout(watchdog);
}

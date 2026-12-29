import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Run with: node scripts/test-production-focus-browser.mjs
// A sibling checkout can supply dependencies when this worktree has no installation.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const localRequire = createRequire(resolve(root, 'package.json'));
const siblingRequire = createRequire(resolve(root, '../../visualcorp-suite/package.json'));
const dependency = (name) => {
  try { return localRequire.resolve(name); } catch { return siblingRequire.resolve(name); }
};
const { createServer } = await import(pathToFileURL(dependency('vite')).href);
const { chromium } = localRequire(dependency('@playwright/test'));
const source = resolve(root, 'src/lib/productionHub.ts').replaceAll('\\', '/');
const virtual = 'virtual:production-focus-harness';
const virtualId = '\0' + virtual;
const aliases = ['react', 'react-dom/client', 'react-dom', 'lucide-react', '@supabase/supabase-js'].map((name) => ({
  find: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'),
  replacement: dependency(name),
}));

const harness = `
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useProductionSync, emitProductionChanged } from ${JSON.stringify(source)};
let calls = 0;
const pending = [];
let visibility = 'visible';
Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
window.focusHarness = {
  calls: () => calls,
  visibility: (value) => { visibility = value; document.dispatchEvent(new Event('visibilitychange')); },
  focus: () => window.dispatchEvent(new Event('focus')),
  changed: emitProductionChanged,
  resolve: (value) => pending.shift().resolve(value),
  reject: () => pending.shift().reject(new Error('offline')),
  errors: [],
};
window.addEventListener('unhandledrejection', (event) => window.focusHarness.errors.push(String(event.reason)));
function Harness() {
  const [data, setData] = useState('initial');
  const sync = useProductionSync({ staleAfterMs: 5000, onRefresh: async () => {
    calls++;
    const value = await new Promise((resolve, reject) => pending.push({ resolve, reject }));
    setData(value);
  } });
  useEffect(() => { sync.markSynced(); }, [sync.markSynced]);
  window.focusHarness.manual = () => { const a = sync.triggerRefresh(); const b = sync.triggerRefresh(); return a === b; };
  window.focusHarness.retry = () => { void sync.triggerRefresh().catch(() => {}); };
  window.focusHarness.startDirect = () => { window.focusHarness.direct = sync.triggerRefresh(); };
  return React.createElement('div', null,
    React.createElement('output', { id: 'data' }, data),
    React.createElement('output', { id: 'state' }, JSON.stringify({ synced: !!sync.lastSyncedAt, refreshing: sync.refreshing, stale: sync.isStale })));
}
createRoot(document.getElementById('root')).render(React.createElement(Harness));
`;

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, strictPort: true, fs: { allow: [root, resolve(root, '../../visualcorp-suite')] } },
  resolve: { alias: aliases, dedupe: ['react', 'react-dom'] },
  optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom/client', 'lucide-react', '@supabase/supabase-js'] },
  plugins: [{
    name: 'production-focus-test-harness',
    resolveId(id) { if (id === virtual) return virtualId; },
    load(id) { if (id === virtualId) return harness; },
    configureServer(vite) {
      vite.middlewares.use('/__production-focus-test', (_req, res) => {
        res.setHeader('Content-Type', 'text/html');
        res.end(`<div id="root"></div><script type="module" src="/@id/${virtual}"></script>`);
      });
    },
  }],
});

let browser;
try {
  await server.listen();
  const address = server.httpServer.address();
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  browser = await chromium.launch({ headless: true, ...(existsSync(chrome) ? { executablePath: chrome } : {}) });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') });
  await page.goto(`http://127.0.0.1:${address.port}/__production-focus-test`);
  await page.waitForFunction(() => JSON.parse(document.querySelector('#state')?.textContent || '{}').synced);
  const state = () => page.locator('#state').textContent().then(JSON.parse);
  const calls = () => page.evaluate(() => window.focusHarness.calls());
  const data = () => page.locator('#data').textContent();

  // Returning immediately must leave the current data visible and avoid a request.
  await page.evaluate(() => { window.focusHarness.visibility('hidden'); window.focusHarness.focus(); window.focusHarness.visibility('visible'); window.focusHarness.focus(); });
  assert.equal(await calls(), 0);
  assert.equal(await data(), 'initial');

  // Once stale, paired browser events share one request while old data remains visible.
  await page.clock.fastForward(6000);
  await page.evaluate(() => { window.focusHarness.visibility('hidden'); window.focusHarness.focus(); });
  assert.equal(await calls(), 0);
  await page.evaluate(() => { window.focusHarness.visibility('visible'); window.focusHarness.focus(); });
  await page.waitForFunction(() => window.focusHarness.calls() === 1);
  assert.equal(await page.evaluate(() => window.focusHarness.manual()), true);
  assert.equal(await data(), 'initial');

  // An invalidation during a pending read must be followed by another read.
  await page.evaluate(() => { window.focusHarness.changed(); window.focusHarness.resolve('first'); });
  await page.waitForFunction(() => window.focusHarness.calls() === 2);
  await page.evaluate(() => window.focusHarness.resolve('latest'));
  await page.waitForFunction(() => document.querySelector('#data')?.textContent === 'latest' && !JSON.parse(document.querySelector('#state').textContent).refreshing);
  assert.deepEqual(await state(), { synced: true, refreshing: false, stale: false });
  await page.evaluate(() => window.focusHarness.focus());
  assert.equal(await calls(), 2);

  // Background failures preserve data, mark it stale and do not leak rejections.
  await page.evaluate(() => window.focusHarness.changed());
  await page.waitForFunction(() => window.focusHarness.calls() === 3);
  await page.evaluate(() => window.focusHarness.reject());
  await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).stale);
  assert.equal(await data(), 'latest');
  assert.deepEqual(await page.evaluate(() => window.focusHarness.errors), []);
  await page.evaluate(() => window.focusHarness.retry());
  await page.waitForFunction(() => window.focusHarness.calls() === 4);
  await page.evaluate(() => window.focusHarness.resolve('recovered'));
  await page.waitForFunction(() => document.querySelector('#data')?.textContent === 'recovered' && !JSON.parse(document.querySelector('#state').textContent).stale);
  // Direct refresh failures also resolve after marking stale for the caller.
  await page.evaluate(() => window.focusHarness.startDirect());
  await page.waitForFunction(() => window.focusHarness.calls() === 5);
  await page.evaluate(() => window.focusHarness.reject());
  await page.evaluate(() => window.focusHarness.direct);
  await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).stale);
  assert.equal(await data(), 'recovered');
  assert.deepEqual(await page.evaluate(() => window.focusHarness.errors), []);
  assert.deepEqual(pageErrors, []);
  console.log('Production focus sync: fresh/hidden, stale deduplication, invalidation, failure and retry passed.');
} finally {
  await browser?.close();
  await server.close();
}

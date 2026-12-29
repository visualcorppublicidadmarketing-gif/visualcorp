import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Run with: node scripts/test-production-view-navigation-browser.mjs
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const localRequire = createRequire(resolve(root, 'package.json'));
const siblingRequire = createRequire(resolve(root, '../../visualcorp-suite/package.json'));
const dependency = (name) => {
  try { return localRequire.resolve(name); } catch { return siblingRequire.resolve(name); }
};
const { createServer } = await import(pathToFileURL(dependency('vite')).href);
const { chromium } = localRequire(dependency('@playwright/test'));
const source = resolve(root, 'src/hooks/useProductionViewSession.ts').replaceAll('\\', '/');
const virtual = 'virtual:production-view-navigation';
const virtualId = '\0' + virtual;
const aliases = ['react', 'react-dom/client', 'react-dom', 'react-router-dom'].map((name) => ({
  find: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'),
  replacement: dependency(name),
}));

const harness = `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { useProductionViewSession } from ${JSON.stringify(source)};
function View({ user, org, ready }) {
  useProductionViewSession({ organizationId: org, userId: user, ready });
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  return React.createElement('main', { style: { height: 6000 } },
    React.createElement('output', { id: 'location' }, location.pathname + location.search),
    React.createElement('output', { id: 'job' }, params.get('job') || ''),
    React.createElement('output', { id: 'filter' }, params.get('filter') || 'all'));
}
function App() {
  const navigate = useNavigate();
  const [user, setUser] = useState('user-1');
  const [org, setOrg] = useState('org-1');
  const [ready, setReady] = useState(true);
  window.navHarness = { go: navigate, user: setUser, org: setOrg, ready: setReady };
  const view = (key) => React.createElement(View, { key, user, org, ready });
  return React.createElement(Routes, null,
    React.createElement(Route, { path: '/a', element: view('a') }),
    React.createElement(Route, { path: '/b', element: view('b') }),
    React.createElement(Route, { path: '/home', element: React.createElement('main', null, 'Home') }));
}
createRoot(document.getElementById('root')).render(React.createElement(BrowserRouter, null, React.createElement(App)));
`;

const server = await createServer({
  root, configFile: false, logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, strictPort: true, fs: { allow: [root, resolve(root, '../../visualcorp-suite')] } },
  resolve: { alias: aliases, dedupe: ['react', 'react-dom'] },
  optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom/client', 'react-router-dom'] },
  plugins: [{
    name: 'production-view-navigation-harness',
    resolveId(id) { if (id === virtual) return virtualId; },
    load(id) { if (id === virtualId) return harness; },
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        if (!/^\/(a|b|home)(?:\?|$)/.test(req.url || '')) return next();
        res.setHeader('Content-Type', 'text/html');
        res.end(`<style>html,body{margin:0;scroll-behavior:auto}</style><div id="root"></div><script type="module" src="/@id/${virtual}"></script>`);
      });
    },
  }],
});

let browser;
try {
  await server.listen();
  const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  browser = await chromium.launch({ headless: true, ...(existsSync(chrome) ? { executablePath: chrome } : {}) });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const base = `http://127.0.0.1:${server.httpServer.address().port}`;
  const locationIs = (value) => page.waitForFunction((expected) => document.querySelector('#location')?.textContent === expected, value);
  const go = (path) => page.evaluate((to) => window.navHarness.go(to), path);
  const scroll = (y) => page.evaluate((top) => window.scrollTo(0, top), y);
  const scrollIs = (y) => page.waitForFunction((top) => Math.abs(window.scrollY - top) < 2, y);
  const savedScrollIs = (path, y) => page.waitForFunction(({ path, y }) => Object.keys(sessionStorage).some((key) => {
    if (!key.includes(encodeURIComponent(path))) return false;
    try { return JSON.parse(sessionStorage.getItem(key)).scrollY === y; } catch { return false; }
  }), { path, y });

  await page.goto(base + '/a?filter=ready&view=table&job=job-1');
  await locationIs('/a?filter=ready&view=table&job=job-1');
  await scroll(900); await scrollIs(900); await savedScrollIs('/a', 900);
  await go('/b'); await locationIs('/b');
  await scroll(100); await scrollIs(100);
  await go('/a');
  await locationIs('/a?filter=ready&view=table');
  await scrollIs(900);
  assert.equal(await page.locator('#job').textContent(), '');

  // Explicit URLs retain their own filters and may open the explicitly requested job.
  await go('/b?filter=waiting'); await locationIs('/b?filter=waiting');
  await go('/a?filter=blocked&job=explicit');
  await locationIs('/a?filter=blocked&job=explicit');
  assert.equal(await page.locator('#job').textContent(), 'explicit');
  // Browser back/forward must honor the URL in each history entry.
  await page.goBack(); await locationIs('/b?filter=waiting');
  await page.goForward(); await locationIs('/a?filter=blocked&job=explicit');

  // A different identity must not inherit the previous user's saved filters.
  await go('/home');
  await page.evaluate(() => window.navHarness.user('user-2'));
  await go('/a'); await locationIs('/a');
  assert.equal(await page.locator('#job').textContent(), '');
  await go('/home');
  await page.evaluate(() => window.navHarness.user('user-1'));
  await go('/a'); await locationIs('/a?filter=blocked');
  assert.equal(await page.locator('#job').textContent(), '');

  // Organization changes must be isolated too.
  await go('/home');
  await page.evaluate(() => window.navHarness.org('org-2'));
  await go('/a'); await locationIs('/a');
  assert.deepEqual(errors, []);
  console.log('Production navigation: PUSH, filters, scroll, explicit URLs, POP, job exclusion and identity isolation passed.');
} finally {
  await browser?.close();
  await server.close();
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { rolldown } from 'rolldown';
import * as React from 'react';
import * as ReactJsxRuntime from 'react/jsx-runtime';
import * as ReactRouterDom from 'react-router-dom';
import * as LucideReact from 'lucide-react';

const resilienceKitPath = fileURLToPath(new URL('../src/components/ui/ResilienceKit.tsx', import.meta.url));
const resilienceCssPath = fileURLToPath(new URL('../src/components/ui/resilience-kit.css', import.meta.url));
const appTsxPath = fileURLToPath(new URL('../src/App.tsx', import.meta.url));

const resilienceSource = readFileSync(resilienceKitPath, 'utf8');
const resilienceCssSource = readFileSync(resilienceCssPath, 'utf8');
const appSource = readFileSync(appTsxPath, 'utf8');

async function loadTranspiledResilienceKit() {
  const bundle = await rolldown({
    input: resilienceKitPath,
    external: ['react', 'react/jsx-runtime', 'react-router-dom', 'lucide-react', './resilience-kit.css'],
  });
  try {
    const { output } = await bundle.generate({ format: 'cjs' });
    const cjsModule = { exports: {} };
    const mockRequire = (specifier) => {
      if (specifier === 'react') return React;
      if (specifier === 'react/jsx-runtime') return ReactJsxRuntime;
      if (specifier === 'react-router-dom') return ReactRouterDom;
      if (specifier === 'lucide-react') return LucideReact;
      if (specifier === './resilience-kit.css') return {};
      throw new Error(`Unexpected import in ResilienceKit.tsx: ${specifier}`);
    };
    const evaluate = new Function('require', 'module', 'exports', output[0].code);
    evaluate(mockRequire, cjsModule, cjsModule.exports);
    return cjsModule.exports;
  } finally {
    await bundle.close();
  }
}

const resilienceKit = await loadTranspiledResilienceKit();

test('ResilienceKit.tsx exports the 5 exact resilience primitives', () => {
  const expectedExports = [
    'isChunkLoadError',
    'AppErrorBoundary',
    'WidgetErrorBoundary',
    'OfflineStatusBanner',
    'RouteLoadingFallback',
  ];

  for (const symbol of expectedExports) {
    assert.equal(typeof resilienceKit[symbol], 'function', `Expected export ${symbol} to be a function/class`);
  }

  assert.equal(typeof resilienceKit.AppErrorBoundary.getDerivedStateFromError, 'function');
  assert.equal(typeof resilienceKit.WidgetErrorBoundary.getDerivedStateFromError, 'function');
});

test('isChunkLoadError detects positive chunk/module load errors including nested causes', () => {
  const chunkError = new Error('Loading chunk 42 failed.');
  chunkError.name = 'ChunkLoadError';
  assert.equal(resilienceKit.isChunkLoadError(chunkError), true);

  assert.equal(
    resilienceKit.isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://example.com/assets/Dashboard.js')),
    true,
  );

  assert.equal(
    resilienceKit.isChunkLoadError(new Error('Failed to load module script: Expected a JavaScript module script but the server responded with a MIME type of "text/html"')),
    true,
  );

  assert.equal(
    resilienceKit.isChunkLoadError(new Error('Server returned not a valid JavaScript MIME type')),
    true,
  );

  assert.equal(
    resilienceKit.isChunkLoadError(new SyntaxError("Unexpected token '<'")),
    true,
  );

  const nestedCauseError = new Error('Route lazy load aborted', {
    cause: new TypeError('Failed to fetch dynamically imported module'),
  });
  assert.equal(resilienceKit.isChunkLoadError(nestedCauseError), true);
});

test('isChunkLoadError rejects normal runtime errors and non-error values', () => {
  assert.equal(
    resilienceKit.isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'map')")),
    false,
  );
  assert.equal(resilienceKit.isChunkLoadError(null), false);
  assert.equal(resilienceKit.isChunkLoadError(undefined), false);
  assert.equal(resilienceKit.isChunkLoadError({}), false);
  assert.equal(resilienceKit.isChunkLoadError('ChunkLoadError'), false);
});

test('AppErrorBoundary handles both chunk and runtime errors and resets on resetKey change', () => {
  const { AppErrorBoundary, WidgetErrorBoundary, RouteLoadingFallback } = resilienceKit;

  const chunkDerived = AppErrorBoundary.getDerivedStateFromError(new TypeError('Failed to fetch dynamically imported module'));
  assert.equal(chunkDerived.isChunkError, true);

  const runtimeDerived = AppErrorBoundary.getDerivedStateFromError(new Error('Unexpected state crash'));
  assert.equal(runtimeDerived.isChunkError, false);

  const widgetDerived = WidgetErrorBoundary.getDerivedStateFromError(new Error('Widget chart crash'));
  assert.ok(widgetDerived.error instanceof Error);

  const fallbackElement = RouteLoadingFallback({ label: 'Cargando panel…' });
  assert.equal(fallbackElement.type, 'main');

  assert.match(resilienceSource, /Actualización disponible · Recargar página/);
  assert.match(resilienceSource, /Ocurrió un problema inesperado/);
  assert.match(resilienceSource, /<details\b/);
  assert.match(resilienceSource, /prevProps\.resetKey !== this\.props\.resetKey/);
  assert.match(resilienceSource, /Sin conexión a internet — los comandos de impresión y cambios en servidor requieren conexión/);
  assert.match(resilienceSource, /Conexión restaurada/);
  assert.match(resilienceCssSource, /prefers-reduced-motion:\s*reduce/);
});

test('App.tsx wires AppErrorBoundary, OfflineStatusBanner and RouteLoadingFallback without ChunkErrorBoundary', () => {
  assert.match(appSource, /import\s*\{[^}]*\bAppErrorBoundary\b[^}]*\bOfflineStatusBanner\b[^}]*\bRouteLoadingFallback\b[^}]*\}\s*from\s*'\.\/components\/ui\/ResilienceKit'/);
  assert.match(appSource, /<OfflineStatusBanner\s*\/>/);
  assert.match(appSource, /<AppErrorBoundary\s+resetKey=\{`\$\{location\.pathname\}\$\{location\.search\}`\}>/);
  assert.match(appSource, /<Suspense\s+fallback=\{<RouteLoadingFallback\s*\/>\}>/);
  assert.doesNotMatch(appSource, /\bChunkErrorBoundary\b/);
  assert.doesNotMatch(appSource, /\bfunction\s+isChunkLoadError\b/);
});

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const cssFiles = [
  'src/app.css',
  'src/app/design-tokens.css',
  'src/app/admin-dark-theme.css',
  'src/app/admin-dark-refinements.css',
  'src/components/InventoryWorkspace.css',
  'src/components/InventoryGroupsPanel.css',
  'src/components/InventoryInsights.css',
  'src/components/InventoryLocations.css',
  'src/pages/admin/catalog-product-detail.css',
  'src/pages/admin/service-catalog.css',
  'src/pages/admin/standard-custom-products.css',
  'src/components/team-access.css',
];
const locationComponent = await readFile(join(process.cwd(), 'src/components/InventoryLocations.tsx'), 'utf8');
assert.match(locationComponent, /import\s+['"]\.\/InventoryLocations\.css['"]/,
  'InventoryLocations must import its own stylesheet so the production screen receives the theme fixes');
const css = (await Promise.all(cssFiles.map((file) => readFile(join(process.cwd(), file), 'utf8')))).join('\n');
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_BROWSER_CHANNEL || 'chrome' });

try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  await page.setContent(`<!doctype html>
    <html data-theme="light"><head><style>${css}</style><style>
      html, body { margin: 0; min-height: 100%; }
      *, *::before, *::after { transition: none !important; }
      .theme-fixture { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; padding: 20px; max-width: 1100px; margin: auto; }
      .theme-fixture > * { min-width: 0; }
      .theme-fixture .fixture-section { display: grid; gap: 10px; min-width: 0; }
      .catalog-product-detail-dialog, .standard-product-editor { padding: 14px; background: var(--vc-surface); color: var(--vc-ink); }
      .standard-price-tiers { padding: 10px; background: var(--vc-surface-soft); }
      @media (max-width: 600px) { .theme-fixture { grid-template-columns: minmax(0, 1fr); padding: 10px; } }
    </style></head><body data-theme="light">
      <main class="work-app theme-fixture">
        <section class="fixture-section inventory-groups">
          <article class="inventory-collection-card is-primary">
            <span class="inventory-collection-kicker">MATERIALES</span>
            <button class="inventory-collection-open">Abrir colección</button>
            <div class="inventory-collection-edit"><label>Nombre<input value="Colección principal" /></label></div>
          </article>
          <button class="inventory-movement-tab tab-consumo">Consumo</button>
          <button class="inventory-movement-tab tab-entrada">Entrada</button>
          <button class="inventory-movement-tab tab-ajuste">Ajuste</button>
          <button class="inventory-movement-tab tab-merma">Merma</button>
          <button class="inventory-movement-tab tab-transferencia">Transferencia</button>
        </section>
        <section class="fixture-section inventory-location-panel">
          <article class="inventory-location-card"><div class="inventory-location-copy"><b>Almacén principal</b><small>Pasillo A</small><span class="location-stock-pill no-stock">Sin stock</span><span class="location-status-badge is-active">Activa</span></div></article>
          <article class="inventory-product-card"><div class="inventory-product-main"><b>Vinil adhesivo</b><small class="inventory-condition-chip is-mal-estado">Condición · Mal estado</small></div></article>
        </section>
        <section class="fixture-section service-card">
          <span class="service-category">Impresión</span><span class="service-change-fee">Recargo por cambio</span>
        </section>
        <section class="fixture-section team-permissions-panel">
          <label class="team-matrix-search"><input placeholder="Buscar permisos" /></label>
        </section>
      </main>
      <aside class="vc-dialog catalog-product-detail-dialog">
        <section class="catalog-detail-section"><h3>Descripción</h3><p>Ficha interna para el equipo comercial.</p><ul><li>Texto secundario</li></ul></section>
        <div class="catalog-detail-no-image"><b>Sin imagen registrada</b><span>Agrega una imagen de referencia.</span></div>
        <div class="catalog-detail-prices"><div><span>Precio base</span><b>$12.00 <small>USD</small></b></div></div>
        <div class="catalog-detail-tiers"><b>Escalas de precio</b><p>Desde 10 unidades <strong>$10.00</strong></p></div>
        <div class="catalog-barcode-section"><header><b>Código</b><small>Vista previa</small></header><label class="catalog-barcode-controls">Formato</label><small class="catalog-barcode-note">El código se guarda con el producto.</small></div>
      </aside>
      <aside class="vc-dialog standard-product-editor">
        <div class="standard-price-tiers"><div class="standard-price-tier-row"><label>Cantidad mínima</label></div><header class="standard-price-tiers-heading"><small>Configura los escalones</small></header><p>Los precios deben aumentar según el volumen.</p></div>
      </aside>
    </body></html>`);

  const states = [];
  for (const theme of ['light', 'dark']) {
    await page.evaluate((currentTheme) => {
      document.documentElement.setAttribute('data-theme', currentTheme);
      document.documentElement.setAttribute('data-vc-theme', currentTheme);
      document.body.setAttribute('data-theme', currentTheme);
      document.body.setAttribute('data-vc-theme', currentTheme);
      const app = document.querySelector('.work-app');
      app.classList.toggle('theme-dark', currentTheme === 'dark');
      document.querySelectorAll('.vc-dialog').forEach((dialog) => dialog.classList.toggle('theme-dark', currentTheme === 'dark'));
    }, theme);
    await page.locator('.inventory-collection-open').hover();

    const result = await page.evaluate(() => {
      const rgb = (value) => {
        const match = value.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (match) return [Number(match[1]), Number(match[2]), Number(match[3]), Number(match[4] ?? 1)];
        const srgb = value.match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/);
        return srgb ? [Number(srgb[1]) * 255, Number(srgb[2]) * 255, Number(srgb[3]) * 255, Number(srgb[4] ?? 1)] : null;
      };
      const luminance = ([r, g, b]) => [r, g, b].map((value) => {
        const s = value / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0);
      const ratio = (foreground, background) => {
        const foregroundRgb = rgb(foreground);
        const backgroundRgb = rgb(background);
        if (!foregroundRgb || !backgroundRgb) throw new Error(`Cannot parse contrast colors: ${foreground} / ${background}`);
        const fg = luminance(foregroundRgb);
        const bg = luminance(backgroundRgb);
        return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
      };
      const contrastAcrossGradient = (gradient, foreground) => {
        const stops = Array.from(gradient.matchAll(/rgb\((\d+),\s*(\d+),\s*(\d+)\)/g), (match) => match.slice(1, 4).map(Number));
        if (stops.length < 2) throw new Error(`Expected two gradient stops, got ${gradient}`);
        const fg = luminance(rgb(foreground));
        const samples = Array.from({ length: 21 }, (_, index) => index / 20).map((position) => {
          const background = stops[0].map((channel, index) => channel + (stops[1][index] - channel) * position);
          const bg = luminance(background);
          return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
        });
        return Number(Math.min(...samples).toFixed(2));
      };
      const backgroundFor = (element) => {
        for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
          const color = rgb(getComputedStyle(node).backgroundColor);
          if (color && color[3] > 0.95) return getComputedStyle(node).backgroundColor;
        }
        return getComputedStyle(document.body).backgroundColor;
      };
      const measure = (selector, assumedBackground) => {
        const element = document.querySelector(selector);
        const style = getComputedStyle(element);
        const background = assumedBackground || backgroundFor(element);
        return { color: style.color, background, ratio: Number(ratio(style.color, background).toFixed(2)) };
      };
      const movementTabs = Array.from(document.querySelectorAll('.inventory-movement-tab'));
      const inactiveMovementStyle = getComputedStyle(movementTabs[0]);
      const activeMovements = movementTabs.map((tab) => {
        movementTabs.forEach((candidate) => candidate.classList.remove('is-active'));
        tab.classList.add('is-active');
        const style = getComputedStyle(tab);
        return {
          type: Array.from(tab.classList).find((className) => className.startsWith('tab-')),
          color: style.color,
          gradient: style.backgroundImage,
          boxShadow: style.boxShadow,
          minimumContrast: contrastAcrossGradient(style.backgroundImage, style.color),
        };
      });
      const search = document.querySelector('.team-matrix-search > input');
      search.focus();
      const focusRing = getComputedStyle(search.parentElement);
      return {
        locationName: measure('.inventory-location-copy b'),
        noStock: measure('.location-stock-pill.no-stock'),
        condition: measure('.inventory-condition-chip.is-mal-estado'),
        groupKicker: measure('.inventory-collection-kicker', document.documentElement.dataset.theme === 'dark' ? 'rgb(25, 24, 35)' : 'rgb(255, 255, 255)'),
        collectionOpen: measure('.inventory-collection-open'),
        collectionEditLabel: measure('.inventory-collection-edit label'),
        serviceCategory: measure('.service-category'),
        detailCopy: measure('.catalog-detail-section > p'),
        detailEmpty: measure('.catalog-detail-no-image b'),
        tierHelp: measure('.standard-price-tiers-heading small'),
        activeMovements,
        inactiveMovement: { background: inactiveMovementStyle.backgroundColor, gradient: inactiveMovementStyle.backgroundImage },
        focusRing: { outlineStyle: focusRing.outlineStyle, outlineWidth: focusRing.outlineWidth, outlineColor: focusRing.outlineColor },
      };
    });

    for (const key of ['locationName', 'noStock', 'condition', 'groupKicker', 'collectionOpen', 'collectionEditLabel', 'serviceCategory', 'detailCopy', 'detailEmpty', 'tierHelp']) {
      assert.ok(result[key].ratio >= 4.5, `${theme} ${key} contrast ${result[key].ratio}:1 (${result[key].color} on ${result[key].background})`);
    }
    assert.equal(result.inactiveMovement.gradient, 'none', `${theme} inactive movement tab should not have the active gradient`);
    for (const movement of result.activeMovements) {
      assert.equal(movement.color, 'rgb(255, 255, 255)', `${theme} ${movement.type} active text should be white`);
      assert.match(movement.gradient, /linear-gradient/, `${theme} ${movement.type} active state should retain its gradient`);
      assert.ok(movement.minimumContrast >= 4.5, `${theme} ${movement.type} active gradient contrast ${movement.minimumContrast}:1`);
      assert.notEqual(movement.boxShadow, 'none', `${theme} ${movement.type} active state needs a visible boundary`);
    }
    assert.notEqual(result.focusRing.outlineStyle, 'none', `${theme} permission search needs a visible keyboard focus ring`);
    states.push({ theme, ...result });
  }

  await page.setViewportSize({ width: 390, height: 844 });
  const narrow = await page.evaluate(() => ({
    viewport: innerWidth,
    document: document.documentElement.scrollWidth,
    elements: Array.from(document.querySelectorAll('body *')).map((element) => ({
      tag: element.tagName,
      className: typeof element.className === 'string' ? element.className : '',
      right: Math.round(element.getBoundingClientRect().right),
      left: Math.round(element.getBoundingClientRect().left),
    })).filter((element) => element.right > innerWidth + 1 && element.left < innerWidth).slice(0, 8),
  }));
  assert.ok(narrow.document <= narrow.viewport, `390px theme fixture overflows: ${JSON.stringify(narrow)}`);
  console.log(`Tema claro/oscuro: contraste ≥ 4.5:1 en textos medidos y los cinco gradientes, foco y overflow correctos. ${JSON.stringify(states)}`);
} finally {
  await browser.close();
}

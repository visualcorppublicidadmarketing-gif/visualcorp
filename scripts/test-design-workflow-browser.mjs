import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';

process.env.VITE_SUPABASE_URL = 'http://127.0.0.1:55555';
process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'design-test-key';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: ['react', 'react-dom/client', 'react/jsx-dev-runtime'] },
  server: { host: '127.0.0.1', port: 0 },
  plugins: [{
    name: 'design-workflow-test-fixture',
    enforce: 'pre',
    resolveId(source) {
      if (source.includes('/auth/AuthProvider')) return '\0design-auth';
    },
    load(id) {
      if (id === '\0design-auth') return `export const useAuth = () => ({
        designGroups: [{id:'group',name:'Grupo 1',role:'designer'}],
        roles: ['production'], profiles: [{key:'disenador_grafico'}],
        hasPermission: (module) => module === 'workshop', user: {id:'designer'}
      });`;
    },
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        if (req.url !== '/design-fixture') return next();
        res.setHeader('Content-Type', 'text/html');
        res.end(`<!doctype html><html lang="es"><meta charset="utf-8">
          <meta name="viewport" content="width=device-width,initial-scale=1">
          <div id="root"></div><script type="module" src="/design-fixture.tsx"></script></html>`);
      });
      vite.middlewares.use(async (req, res, next) => {
        if (req.url !== '/design-fixture.tsx') return next();
        req.url = '/@id/design-fixture';
        next();
      });
    },
  }, {
    name: 'design-workflow-test-app',
    resolveId(id) { if (id === 'design-fixture') return id; },
    load(id) {
      if (id !== 'design-fixture') return;
      return `import {createElement} from 'react';
      import {createRoot} from 'react-dom/client';
      import '/src/app.css';
      import '/src/app/design-tokens.css';
      import '/src/pages/operations/advisor-jobs.css';
      import '/src/pages/operations/production-jobs.css';
      import '/src/pages/operations/production-job-detail-sheet.css';
      import '/src/pages/operations/production-queue-views.css';
      import '/src/components/ui/dialog-system.css';
      import {DesignWorkflowPanel} from '/src/pages/operations/DesignWorkflowPanel.tsx';
      const fixture = document.createElement('main');
      fixture.className = 'work-app';
      fixture.innerHTML = '<div class="theme-fixture-layout">'
        + '<section class="advisor-jobs" aria-label="Mi semana"><div class="advisor-jobs-head"><div><h2>Mi semana</h2><p>Trabajos de esta semana</p></div></div>'
        + '<div class="advisor-job-overdue">Vencido · 2 dic</div><ul class="advisor-jobs-alert"><li>Falta información del brief para el grupo de diseño. Referencia: campaña verano</li></ul>'
        + '<div class="advisor-jobs-notice">Cambios sincronizados</div><div class="advisor-jobs-toolbar"><div class="advisor-jobs-filters"><button aria-pressed="true">Ingresos de Diseño</button></div></div></section>'
        + '<section class="production-jobs"><article class="pj-card" data-state="completed"><div class="pj-card-main"><div class="pj-card-top">'
        + '<span class="pj-card-code">VC-TEST</span><span class="pj-status" data-state="completed">Etapa completada</span><span class="pj-design-status">Diseño: Enviado</span>'
        + '</div><strong>Cartel de muestra</strong><small>La etapa y Diseño conservan estados independientes.</small></div></article></section>'
        + '</div>'
        + '<section class="vc-dialog theme-light theme-fixture-dialog" aria-label="Detalle de trabajo"><div class="pjd-sheet">'
        + '<div class="pj-detail-hero"><h3>Trabajo de muestra</h3><p>Estado de la etapa y notas</p></div>'
        + '<div class="design-panel-mount"></div>'
        + '<section class="design-workflow design-workflow-brief" aria-label="Brief y adjuntos del POS"><strong>Brief y adjuntos del POS</strong>'
        + '<div class="design-workflow-brief-content"><div class="commercial-rich-content"><p style="color:#191522;background:#fff">Impresión frontal, 20 × 30 cm</p><a href="#">Abrir referencia original</a></div></div>'
        + '<ul class="design-workflow-attachments"><li><a href="#">Referencia_campana.pdf</a><small>Archivo confirmado en POS</small></li></ul></section>'
        + '<div class="pj-detail-facts"><div><dt>Cliente</dt><dd>Cliente de prueba</dd></div></div><span class="pj-status" data-state="in_progress">En proceso</span><div class="pj-note">Pendiente de revisión del equipo</div></div></section>';
      document.getElementById('root').appendChild(fixture);
      Object.assign(fixture.querySelector('.theme-fixture-layout').style, {
        display: 'grid', gap: '12px', padding: '14px', maxWidth: '980px', margin: '0 auto', minWidth: '0'
      });
      createRoot(fixture.querySelector('.design-panel-mount')).render(createElement(DesignWorkflowPanel,{
        job:{id:'job',branch_id:'branch',design_group_id:'group',design_entered_at:'2026-12-03T14:00:00Z',
          design_status:0,design_revision:0},
        mayRequestInformation:true,onChange:()=>{}
      }));`;
    },
  }],
});

const started = await server.listen();
const address = started.httpServer.address();
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const screenshotDir = join(tmpdir(), 'visualcorp-design-workflow-theme-check');
let browser;
try {
  await mkdir(screenshotDir, { recursive: true });
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}) });
  const page = await browser.newPage({ viewport: { width: 390, height: 800 }, reducedMotion: 'reduce' });
  let status = 0;
  let revision = 0;
  const calls = [];
  await page.route('http://127.0.0.1:55555/**', async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({
      status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*',
        'access-control-allow-methods': 'POST, OPTIONS' },
    });
    const args = route.request().postDataJSON();
    calls.push(args);
    assert.equal(args.p_revision, revision);
    if (args.p_undo) { status -= 1; revision += 1; }
    else if (args.p_status !== null) { status = args.p_status; revision += 1; }
    await route.fulfill({ json: { status, revision }, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.goto(`http://127.0.0.1:${address.port}/design-fixture`);
  const setTheme = async theme => page.evaluate(next => {
    document.documentElement.dataset.theme = next;
    document.documentElement.dataset.vcTheme = next;
    document.body.dataset.theme = next;
    document.body.dataset.vcTheme = next;
    document.querySelector('.work-app')?.classList.toggle('theme-dark', next === 'dark');
    const dialog = document.querySelector('.theme-fixture-dialog');
    dialog?.classList.toggle('theme-dark', next === 'dark');
    dialog?.classList.toggle('theme-light', next === 'light');
  }, theme);
  const measureTheme = async theme => {
    await setTheme(theme);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const measures = await page.evaluate(() => {
      const color = selector => {
        const element = document.querySelector(selector);
        if (!element) return null;
        const style = getComputedStyle(element);
        return { foreground: style.color, background: style.backgroundColor };
      };
      return {
        canvas: getComputedStyle(document.querySelector('.work-app')).backgroundColor,
        panel: color('.design-workflow:not(.design-workflow-brief)'),
        selected: color('.design-workflow-controls [aria-pressed="true"]'),
        disabled: color('.design-workflow-controls [aria-disabled="true"]:not([aria-pressed="true"])'),
        designStatus: color('.pj-design-status'),
        alert: color('.advisor-jobs-alert'),
        success: color('.advisor-jobs-notice'),
        overdue: color('.advisor-job-overdue'),
        dialog: color('.theme-fixture-dialog'),
        dialogHero: getComputedStyle(document.querySelector('.theme-fixture-dialog .pj-detail-hero')).backgroundImage,
        dialogStatus: color('.theme-fixture-dialog .pj-status'),
        brief: color('.design-workflow-brief-content'),
        briefLink: (() => {
          const link = document.querySelector('.design-workflow-brief-content a');
          return {
            foreground: getComputedStyle(link).color,
            background: getComputedStyle(link.closest('.design-workflow-brief-content')).backgroundColor,
          };
        })(),
        attachmentLink: (() => {
          const link = document.querySelector('.design-workflow-attachments a');
          return {
            foreground: getComputedStyle(link).color,
            background: getComputedStyle(link.closest('li')).backgroundColor,
          };
        })(),
      };
    });
    return measures;
  };
  const lightMeasures = await measureTheme('light');
  const panel = page.getByRole('region', { name: 'Flujo de Diseño' });
  const textarea = panel.getByRole('textbox', { name: 'Información o archivo faltante' });
  await expect(panel.getByText('Diseño · En cola')).toBeVisible();
  await textarea.fill('Falta la referencia ');
  await textarea.press('1');
  assert.equal(calls.length, 0);
  await expect(textarea).toHaveValue('Falta la referencia 1');
  await panel.getByRole('button', { name: '1 En proceso' }).press('1');
  await expect(panel.getByText('Diseño · En proceso')).toBeVisible();
  await panel.getByRole('button', { name: '2 Finalizado' }).click();
  await expect(panel.getByText('Diseño · Finalizado')).toBeVisible();
  await expect(panel.getByRole('button', { name: '3 Aprobado' })).toHaveAttribute('aria-disabled', 'true');
  await panel.getByRole('button', { name: 'Deshacer' }).click();
  await expect(panel.getByText('Diseño · En proceso')).toBeVisible();
  await panel.getByRole('button', { name: 'Avisar al asesor' }).click();
  await expect(panel.getByText('Aviso enviado al asesor responsable.')).toBeVisible();
  assert.equal(calls.at(-1).p_reason, 'Falta la referencia 1');
  const darkMeasures = await measureTheme('dark');
  assert.notEqual(lightMeasures.canvas, darkMeasures.canvas, 'Suite canvas must change with theme');
  assert.notEqual(lightMeasures.panel.background, darkMeasures.panel.background, 'Design panel surface must change with theme');
  assert.notEqual(lightMeasures.dialog.background, darkMeasures.dialog.background, 'Dialog detail must change with theme');
  assert.notEqual(lightMeasures.dialogHero, darkMeasures.dialogHero, 'Detail hero gradient must change with theme');
  assert.equal(darkMeasures.brief.background, 'rgb(255, 255, 255)', 'Legacy POS brief stays readable on its paper surface in dark theme');
  assert.equal(lightMeasures.briefLink.foreground, darkMeasures.briefLink.foreground, 'Links on the paper brief keep a readable fixed ink color');
  const contrast = pair => page.evaluate(({ foreground, background }) => {
    const rgb = value => {
      const components = value.match(/[\d.]+/g);
      if (!components) throw new Error(`Unsupported computed color: ${value}`);
      const isSrgbFunction = value.startsWith('color(');
      return components.slice(0, 3).map(Number).map(component => {
      const channel = isSrgbFunction ? component : component / 255;
      return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      });
    };
    const [a, b] = [rgb(foreground), rgb(background)].map(parts => .2126 * parts[0] + .7152 * parts[1] + .0722 * parts[2]);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  }, pair);
  for (const [theme, measures] of [['claro', lightMeasures], ['oscuro', darkMeasures]]) {
    for (const name of ['selected', 'disabled', 'designStatus', 'alert', 'success', 'overdue', 'dialogStatus', 'briefLink', 'attachmentLink']) {
      const ratio = await contrast(measures[name]);
      assert.ok(ratio >= 4.5, `Contraste ${name} insuficiente en ${theme}: ${ratio.toFixed(2)}:1`);
    }
  }
  for (const width of [390, 950]) {
    await page.setViewportSize({ width, height: 980 });
    await page.screenshot({ path: join(screenshotDir, `${width}-dark.png`), fullPage: true });
  }
  await setTheme('light');
  for (const width of [390, 768, 950, 1280, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `overflow claro at ${width}px`);
    await page.screenshot({ path: join(screenshotDir, `${width}-light.png`), fullPage: true });
  }
  await setTheme('dark');
  for (const width of [390, 768, 950, 1280, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `overflow oscuro at ${width}px`);
    if ([390, 950].includes(width)) await page.screenshot({ path: join(screenshotDir, `${width}-dark.png`), fullPage: true });
  }
  console.log(`Atajos, foco editable, deshacer, avisos, superficies, portales y contraste >=4.5:1 verificados en Chromium. Sin desbordamiento claro/oscuro a 390, 768, 950, 1280 y 1366 px. Capturas temporales: ${screenshotDir}`);
} finally {
  await browser?.close();
  await server.close();
}

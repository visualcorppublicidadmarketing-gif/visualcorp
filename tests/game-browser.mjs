import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';
const live = process.env.GAME_URL;
const server = live
  ? null
  : await createServer({
      server: { host: '127.0.0.1', port: 5186, strictPort: true },
    });
await server?.listen();
const b = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader'],
});
try {
  for (const width of [1366, 390, 740]) {
    const page = await b.newPage({
      viewport: {
        width,
        height: width === 390 ? 844 : width === 740 ? 360 : 768,
      },
      hasTouch: width !== 1366,
    });
    if (width === 740)
      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
          return kind === 'webgl2' ? null : original.call(this, kind, ...a);
        };
      });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 200)));
    page.on('console', (m) => {
      if (m.type() === 'error' && /shader|Program Info/.test(m.text()))
        errors.push(m.text().slice(0, 300));
    });
    await page.goto(live || 'http://127.0.0.1:5186/juego', {
      waitUntil: 'domcontentloaded',
    });
    await page.locator('.rush-world canvas').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const shot = async (name) => {
      if (process.env.GAME_SHOTS)
        await page.screenshot({
          path: process.env.GAME_SHOTS + '/' + name + width + '.jpg',
          quality: 88,
        });
    };
    await shot('inicio');
    page.setDefaultTimeout(14000);
    await page.locator('.rush-hub button').last().click();
    if (live || process.env.VITE_SUPABASE_URL) {
      await page.getByText(/Tu piloto/).waitFor();
      await page.getByText('Hoy · Ecuador').click();
      await page.getByText(/Tu piloto/).waitFor();
    }
    await shot('ranking');
    await page.getByLabel('Cerrar ranking').click();
    await page.locator('.rush-hub button').first().click();
    for (const n of ['Vértice', 'Cometa', 'Manta', 'Espectro', 'Fénix'])
      await page.getByLabel(n, { exact: true }).click();
    await shot('hangar');
    await page.locator('.rush-dock>button').click();
    await page.locator('.rush-hub button').nth(1).click();
    for (let i = 2; i <= 9; i++) {
      await page.getByLabel('Sector siguiente').click();
      if (width === 1366 && [4, 5, 6, 7, 8].includes(i))
        await shot('sector' + i + '-');
    }
    await page.getByText('Practicar', { exact: true }).click();
    await page.waitForTimeout(400);
    await shot('supernova');
    await page.keyboard.press('p');
    await page.getByText('Menú del juego').click();

    console.log(
      width,
      'WebGL2',
      await page
        .locator('.rush-world canvas')
        .evaluate((el) => !!el.getContext('webgl2')),
      errors,
    );
    await page.getByRole('button', { name: 'Cómo jugar' }).click();
    await page.getByRole('button', { name: 'Entendido' }).click();
    await page.getByRole('button', { name: 'JUGAR', exact: true }).click();
    if (width === 1366) await page.keyboard.press('ArrowRight');
    else await page.touchscreen.tap(width * 0.78, 200);

    await page.waitForTimeout(700);
    await shot('carrera');
    const steer = page.getByLabel('Izquierda', { exact: true });
    if (width === 1366) await steer.click();
    else await steer.tap();

    await page.keyboard.press('p');
    await page.getByText('Continuar', { exact: true }).waitFor();
    await page.getByText('Continuar', { exact: true }).click();
    await page.getByLabel('Silenciar').click();
    await page.getByLabel('Activar sonido').waitFor();
    await page.getByLabel('Pausa', { exact: true }).click();
    await page.getByText('Reiniciar', { exact: true }).click();
    assert.ok(await page.locator('.rush-stats').isVisible());
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    if (width === 740 && (live || process.env.VITE_SUPABASE_URL)) {
      // Force validation-only mode so no automated result enters the public board.
      let verified = false;
      await page.route('**/functions/v1/prisma-rush', async (route) => {
        const req = route.request();
        if (req.method() !== 'POST') return route.continue();
        const data = req.postDataJSON();
        if (data.mode !== 'submit') return route.continue();
        const response = await route.fetch({
          postData: { ...data, check: true },
        });
        verified =
          response.ok() && Number.isInteger((await response.json()).points);
        await route.fulfill({ response });
      });
      await page
        .getByText('Ranking y publicar marca')
        .waitFor({ timeout: 90000 });
      await page.getByText('Ranking y publicar marca').click();
      await page.getByText('Publicar marca', { exact: true }).click();
      await page.getByText(/Carrera verificada/).waitFor();
      assert.ok(verified);
      console.log('Final de campaña y verificación sin publicar: OK');
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await b.close();
  await server?.close();
}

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
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await b.close();
  await server?.close();
}

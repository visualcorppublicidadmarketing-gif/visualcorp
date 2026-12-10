import test from 'node:test';
import assert from 'node:assert/strict';
import { plaqueLayout, plaqueOutline } from '../src/public-site/tools/qrPlaqueLayout.ts';

const shapes = ['rounded','arched','hexagonal','straight','cut','oval','asymmetric','shield','peak'];
test('each QR remains physically square at different plaque proportions', () => {
  for (const shape of shapes) for (const count of [1,2,3,4]) for (const [w,h] of [[150,200],[250,180],[100,250]]) {
    const entries = plaqueLayout(shape, count, w, h);
    assert.equal(entries.length, count);
    for (const p of entries) {
      assert.ok(Math.abs(p.width / 1024 * w - p.height / 1380 * h) < 1e-8);
      assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.width <= 1024 && p.y + p.height <= 1380);
      assert.ok(p.qrMm > 0);
    }
  }
});
test('each shape has a closed contour', () => {
  for (const shape of shapes) assert.match(plaqueOutline(shape), /^M .* Z$/);
});

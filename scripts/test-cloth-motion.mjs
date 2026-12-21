import assert from 'node:assert/strict';
import test from 'node:test';
import { computePinWeight } from '../src/public-site/tools/product-design/clothMotion.ts';
import { classifyChannelLetterUpload } from '../src/public-site/tools/product-design/channelLetterBuilder.ts';

test('computePinWeight pins shoulders at 0 and releases hem to 1', () => {
  assert.equal(computePinWeight(0.9, 0.7, -0.8), 0);
  assert.equal(computePinWeight(0.7, 0.7, -0.8), 0);
  assert.equal(computePinWeight(-0.8, 0.7, -0.8), 1);
  assert.equal(computePinWeight(-1.2, 0.7, -0.8), 1);
});

test('computePinWeight is monotonic and never returns NaN', () => {
  const wTop = computePinWeight(0.5, 0.8, -0.8);
  const wMid = computePinWeight(0.0, 0.8, -0.8);
  const wBot = computePinWeight(-0.5, 0.8, -0.8);
  assert.ok(wTop < wMid && wMid < wBot);
  assert.equal(computePinWeight(Number.NaN, 0.8, -0.8), 0);
  assert.equal(computePinWeight(0, 0.5, 0.5), 0);
});

test('classifyChannelLetterUpload distinguishes fonts, SVG, EPS/AI, and unsupported', () => {
  assert.equal(classifyChannelLetterUpload('Montserrat.ttf').kind, 'font');
  assert.equal(classifyChannelLetterUpload('Logo.OTF').kind, 'font');
  assert.equal(classifyChannelLetterUpload('Brand.woff').kind, 'font');
  assert.equal(classifyChannelLetterUpload('logo.svg').kind, 'svg');
  assert.equal(classifyChannelLetterUpload('logo.eps').kind, 'needs-svg-conversion');
  assert.equal(classifyChannelLetterUpload('arte.ai').kind, 'needs-svg-conversion');
  assert.equal(classifyChannelLetterUpload('foto.png').kind, 'unsupported');
});

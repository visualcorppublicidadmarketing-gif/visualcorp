import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/pages/pos/checkout-workspace.css', import.meta.url), 'utf8');
const steps = readFileSync(new URL('../src/pages/pos/components/POSCheckoutSteps.tsx', import.meta.url), 'utf8');

test('checkout steps expose current state and retain visible focus and reduced motion', () => {
  assert.match(steps, /aria-current=\{isActive \? 'step' : undefined\}/);
  assert.match(steps, /isComplete \? <Check/);
  assert.match(css, /\.pos-checkout-step:focus-visible/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /\.pos-checkout-step small\{font-size:(?:1[2-9]|[2-9]\d)px/);
});

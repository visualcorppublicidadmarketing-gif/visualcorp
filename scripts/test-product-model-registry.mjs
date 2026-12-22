import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { PRODUCT_BASES } from '../src/public-site/tools/product-design/products.ts';
import { PRODUCT_MODEL_REGISTRY, STUDIO_HDRI_URL, getProductModelSpec } from '../src/public-site/tools/product-design/modelRegistry.ts';

const PUBLIC_DIR = resolve(process.cwd(), 'public');

test('every product in PRODUCT_BASES has a valid entry in PRODUCT_MODEL_REGISTRY', () => {
  for (const product of PRODUCT_BASES) {
    assert.ok(PRODUCT_MODEL_REGISTRY[product.id], `Missing registry entry for product: ${product.id}`);
    const spec = getProductModelSpec(product.id);
    assert.equal(spec.id, product.id);
  }
});

test('all referenced glTF/GLB modelUrls and HDRI exist under public/', () => {
  const hdriPath = resolve(PUBLIC_DIR, STUDIO_HDRI_URL.replace(/^\//, ''));
  assert.ok(existsSync(hdriPath), `Missing studio HDRI: ${hdriPath}`);

  for (const [id, spec] of Object.entries(PRODUCT_MODEL_REGISTRY)) {
    if (spec.modelUrl) {
      const fullPath = resolve(PUBLIC_DIR, spec.modelUrl.replace(/^\//, ''));
      assert.ok(existsSync(fullPath), `Missing modelUrl for ${id}: ${fullPath}`);
      assert.ok(!spec.modelUrl.includes('mint'), `Raw Mint model should not be referenced in public/: ${spec.modelUrl}`);
    }
  }
});

test('new requested products are present in PRODUCT_BASES', () => {
  const ids = new Set(PRODUCT_BASES.map((p) => p.id));
  for (const expected of ['camiseta-cuello-v', 'buzo-sin-capucha', 'jarro', 'corporeo', 'corporeo-luminoso', 'lapida', 'placa-conmemorativa']) {
    assert.ok(ids.has(expected), `Expected product missing from PRODUCT_BASES: ${expected}`);
  }
});

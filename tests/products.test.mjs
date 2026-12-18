import test from 'node:test';
import assert from 'node:assert/strict';
import {
  allowed,
  goods,
  amount,
  normalize,
  ranking,
} from '../src/features/products/domain.ts';
const auth = {
  user: { id: 'a' },
  organizationId: 'org',
  hasPermission: (m) => m === 'quotes',
  profiles: [{ key: 'asesoras' }],
};
test('perfil y permiso obligatorios', () => {
  for (const key of [
    'owner',
    'admin',
    'asesoras',
    'encargado_local',
    'asesora_comercial_pos',
  ])
    assert.ok(allowed({ ...auth, profiles: [{ key }] }));
  for (const patch of [
    { user: null },
    { loading: true },
    { accessError: 'x' },
    { profiles: [{ key: 'gerencia', role: 'manager' }] },
    { hasPermission: () => false },
  ])
    assert.equal(allowed({ ...auth, ...patch }), false);
});
test('dieciséis fichas y SKU exclusivos', () => {
  assert.equal(goods.length, 16);
  const ids = goods.flatMap((g) => g.skus);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(normalize('Presentación'), 'presentacion');
});
test('tarifa, cantidades y superficie', () => {
  const p = {
    sku: 'PF004',
    price: 1,
    tiers: [{ min_qty: 10, unit_price: 0.6 }],
  };
  assert.equal(amount(goods[0], p, 10), 6);
  for (const n of [-1, 0, 0.5, NaN, Infinity])
    assert.equal(amount(goods[0], p, n), null);
  assert.equal(amount(goods[1], p, 1), null);
  assert.equal(
    amount(goods[3], { sku: 'SV002', mode: 'area', price: 5 }, 2, 100, 150),
    15,
  );
  assert.equal(
    amount(goods[3], { sku: 'SV002', mode: 'area', price: 5 }, 2, 0, 10),
    null,
  );
  assert.equal(amount(goods[0], { sku: 'SV170', price: 75 }, 1000), null);
});
test('ventas agrupadas por ficha sin inventar popularidad', () => {
  assert.deepEqual(ranking([]), []);
  assert.deepEqual(
    ranking([['PF004', 'PF008'], ['PF008'], ['PF003']]).map((g) => g.slug),
    ['tarjetas', 'jarros'],
  );
});

test('alcance por perfil y horario', () => {
  assert.equal(allowed({ ...auth, workAccessOpen: false }), false);
  assert.equal(
    allowed({
      ...auth,
      branchScopes: [
        { profile_key: 'asesoras', permissions: {} },
        { profile_key: 'gerencia', permissions: { quotes: { view: true } } },
      ],
    }),
    false,
  );
  assert.ok(
    allowed({
      ...auth,
      branchScopes: [
        {
          profile_key: 'encargado_local',
          permissions: { quotes: { view: true } },
        },
      ],
    }),
  );
});
test('lotes cerrados no se multiplican por millar ni se interpolan', () => {
  const p = {
    sku: 'SV170',
    price: 75,
    tiers: [{ min_qty: 1000, unit_price: 75 }],
  };
  assert.equal(amount(goods[0], p, 1000), 75);
  assert.equal(amount(goods[0], p, 1200), null);
});

import { guides } from '../src/features/products/guides.ts';
test('guías completas y referencias únicas', () => {
  assert.equal(goods.flatMap((g) => g.skus).length, 28);
  for (const g of goods) {
    const guide = guides[g.slug];
    assert.ok(
      guide.uses.length >= 2 && guide.art && guide.answer && guide.advice,
      g.slug,
    );
    assert.ok(g.photos.length >= 2 && g.photos.every((i) => i >= 0 && i < 36));
  }
});

test('formatos con unidades, decimales y símbolo de multiplicación', () => {
  assert.equal(normalize('14.8 x 21cm'), normalize('14,8 × 21 cm'));
  assert.equal(normalize('120X200CM'), '120x200 cm');
});

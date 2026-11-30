import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = (name) => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');
const uuid = (value) => `00000000-0000-0000-0000-${String(value).padStart(12, '0')}`;
const actor = uuid(1);
const teammate = uuid(2);
const viewer = uuid(3);
const organization = uuid(4);
const branch = uuid(5);
const otherBranch = uuid(6);
const item = uuid(7);
const variant = uuid(8);
let db;

before(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('test.uid', true), '')::uuid;
    $$;
  `);

  const core = migration('20261022154601_visualcorp_core_inventory_sales');
  const stockSchema = core.slice(0, core.indexOf('create table public.inventory_item_costs'));
  await db.exec(stockSchema);
  await db.exec(`
    alter table public.inventory_stock add column reserved_quantity numeric(14,3) not null default 0;
    alter table public.inventory_items add column custom_fields jsonb not null default '{}'::jsonb;
    create table public.test_inventory_editors (user_id uuid, organization_id uuid, branch_id uuid);
    create function app_private.has_visualcorp_access(org uuid, module text, action text, branch uuid)
    returns boolean language sql stable security definer as $$
      select module = 'inventory' and action = 'edit' and exists (
        select 1 from public.test_inventory_editors editor
        where editor.user_id = auth.uid() and editor.organization_id = org and editor.branch_id = branch
      );
    $$;
    insert into auth.users values ('${actor}'), ('${teammate}'), ('${viewer}');
    insert into public.organizations(id, slug, name) values ('${organization}', 'test', 'Test');
    insert into public.branches(id, organization_id, code, name)
    values ('${branch}', '${organization}', 'MAIN', 'Main'), ('${otherBranch}', '${organization}', 'ALT', 'Other');
    insert into public.inventory_items(id, organization_id, sku, name) values ('${item}', '${organization}', 'TEST', 'Test');
    insert into public.inventory_variants(id, organization_id, item_id, sku)
    values ('${variant}', '${organization}', '${item}', 'TEST');
  `);
  await db.exec(migration('20261024165439_guard_inventory_movements_against_reserved_stock'));
  await db.exec(migration('20261107161523_fix_inventory_stock_movement_trigger'));
  await db.exec(migration('20261130165838_inventory_express_idempotent_movements'));
});

beforeEach(async () => {
  await db.exec(`
    truncate app_private.inventory_express_requests, public.inventory_movements, public.inventory_stock,
      public.test_inventory_editors;
    update public.inventory_items set custom_fields = '{}'::jsonb;
    insert into public.test_inventory_editors values ('${actor}', '${organization}', '${branch}'),
      ('${teammate}', '${organization}', '${branch}');
  `);
});

after(async () => { await db?.close(); });

async function asUser(user, sql, parameters = [], role = 'authenticated') {
  await db.exec(`set role ${role}; select set_config('test.uid', '${user ?? ''}', false);`);
  try {
    return await db.query(sql, parameters);
  } finally {
    await db.exec('reset role');
  }
}

async function request(user, requestId, movementType = 'receipt', quantity = 5, options = {}) {
  const { branchId = branch, reason = null, location = 'MAIN', role } = options;
  const sql = 'select public.record_inventory_express_movement($1, $2, $3, $4, $5, $6, $7) as result';
  const { rows } = await asUser(user, sql, [requestId, variant, branchId, movementType, quantity, reason, location], role);
  return rows[0].result;
}

async function normalMovement(user, type, quantity, reason, referenceType = null, referenceId = null) {
  const sql = 'select public.record_inventory_movement($1, $2, $3, $4, $5, $6, $7, $8)::float as result';
  const { rows } = await asUser(user, sql, [variant, branch, type, quantity, reason, 'MAIN', referenceType, referenceId]);
  return rows[0].result;
}

test('retry returns the original movement and stock snapshot after stock has changed', async () => {
  const key = uuid(11);
  const saved = await request(actor, key, 'receipt', 5, { reason: 'Entrega' });
  assert.deepEqual(saved, { movement_id: saved.movement_id, quantity_after: 5, replayed: false });
  assert.match(saved.movement_id, /^[0-9a-f-]{36}$/);

  assert.equal(await normalMovement(actor, 'return', 1, 'Devolución', 'document', uuid(90)), 6);
  assert.deepEqual(await request(actor, key, 'receipt', '5.000', { reason: 'Entrega', location: ' MAIN ' }), {
    ...saved, replayed: true,
  });

  const { rows } = await db.query(`
    select id, quantity_delta::float, reason, created_by, reference_type, reference_id
    from public.inventory_movements order by quantity_delta desc
  `);
  assert.deepEqual(rows, [
    { id: saved.movement_id, quantity_delta: 5, reason: 'Entrega', created_by: actor, reference_type: null, reference_id: null },
    { id: rows[1].id, quantity_delta: 1, reason: 'Devolución', created_by: actor, reference_type: 'document', reference_id: uuid(90) },
  ]);
  for (const variation of [
    ['receipt', 6, { reason: 'Entrega' }],
    ['consumption', 5, { reason: 'Entrega' }],
    ['receipt', 5, { reason: 'Otro motivo' }],
    ['receipt', 5, { reason: 'Entrega', location: 'ALT' }],
  ]) {
    await assert.rejects(request(actor, key, ...variation), { code: '22023' });
  }
});

test('a failed consumption respects reserved stock and rolls back its request claim', async () => {
  const key = uuid(12);
  assert.equal(await normalMovement(actor, 'receipt', 6, 'Saldo inicial'), 6);
  await db.exec('update public.inventory_stock set reserved_quantity = quantity');
  await assert.rejects(request(actor, key, 'consumption', 2), /Existencia disponible insuficiente/);
  const { rows } = await db.query('select count(*)::int as count from app_private.inventory_express_requests where request_id = $1', [key]);
  assert.equal(rows[0].count, 0);

  await db.exec('update public.inventory_stock set reserved_quantity = 2');
  const saved = await request(actor, key, 'consumption', 2);
  assert.deepEqual(saved, { movement_id: saved.movement_id, quantity_after: 4, replayed: false });
  assert.equal((await request(actor, key, 'consumption', 2)).movement_id, saved.movement_id);
  const consumption = await db.query(`select id from public.inventory_movements where movement_type = 'consumption'`);
  assert.deepEqual(consumption.rows, [{ id: saved.movement_id }]);
});

test('keys are actor-scoped, with current branch permission required for replay', async () => {
  const key = uuid(13);
  const first = await request(actor, key);
  const second = await request(teammate, key);
  assert.notEqual(first.movement_id, second.movement_id);
  assert.equal(second.replayed, false);
  await assert.rejects(request(viewer, key), { code: '42501' });
  await assert.rejects(normalMovement(viewer, 'receipt', 1, ''), /No tienes permiso/);
  await assert.rejects(request(actor, key, 'receipt', 5, { branchId: otherBranch }), { code: '42501' });
  await db.query('delete from public.test_inventory_editors where user_id = $1', [teammate]);
  await assert.rejects(request(teammate, key), { code: '42501' });
});

test('routine endpoint rejects unsupported actions and invalid quantities', async () => {
  for (const movementType of ['waste', 'return', 'adjustment', null]) {
    await assert.rejects(request(actor, uuid(14), movementType, 1), { code: '22023' });
  }
  for (const quantity of [0, -1, null, 'NaN', 'Infinity', '0.0001', 100000000000]) {
    await assert.rejects(request(actor, uuid(14), 'receipt', quantity), { code: '22023' });
  }
});

test('anonymous clients and direct access to the request ledger are denied', async () => {
  await assert.rejects(request(null, uuid(15), 'receipt', 1, { role: 'anon' }), { code: '42501' });
  await assert.rejects(request(null, uuid(15)), { code: '42501' });
  await assert.rejects(asUser(actor, 'select * from app_private.inventory_express_requests'), { code: '42501' });
  await assert.rejects(asUser(actor, `
    select app_private.write_inventory_movement('${variant}', '${branch}', 'receipt', 1, null, 'MAIN', null, null)
  `), { code: '42501' });
});

test('rolls require the roll book on fresh requests and prior commits remain replayable', async () => {
  const key = uuid(16);
  const saved = await request(actor, key);
  await db.query(`update public.inventory_items set custom_fields = '{"inventory_model":"roll"}' where id = $1`, [item]);

  for (const type of ['receipt', 'consumption']) {
    await assert.rejects(request(actor, uuid(17), type), /Libro de rollos/);
  }
  assert.deepEqual(await request(actor, key), { ...saved, replayed: true });
});

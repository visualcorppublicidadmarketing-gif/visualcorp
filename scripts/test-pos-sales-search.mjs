import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migrationUrl = new URL('../supabase/migrations/20261211150000_pos_sales_search_customer_column_fix.sql', import.meta.url);
const organizationId = '00000000-0000-0000-0000-000000000001';
const branchId = '00000000-0000-0000-0000-000000000002';
const customerId = '00000000-0000-0000-0000-000000000003';
const saleId = '00000000-0000-0000-0000-000000000004';
const recoverySaleId = '00000000-0000-0000-0000-000000000005';
const refundedSaleId = '00000000-0000-0000-0000-000000000006';

test('sales search uses customers.full_name and returns collected payments under the unchanged RPC signature', async () => {
  assert.ok(existsSync(migrationUrl), 'the corrective migration must exist before the RPC can be verified');
  const migration = await readFile(migrationUrl, 'utf8');
  const db = new PGlite();

  try {
    await db.exec([
      'create role anon;',
      'create role authenticated;',
      'create schema auth;',
      'create schema app_private;',
      "create function auth.uid() returns uuid language sql stable as $$ select '00000000-0000-0000-0000-000000000010'::uuid $$;",
      'create table public.branches (id uuid primary key, organization_id uuid not null, active boolean not null default true);',
      'create table public.customers (id uuid primary key, organization_id uuid not null, full_name text not null);',
      'create table public.sales (id uuid primary key, organization_id uuid not null, branch_id uuid not null, sale_code text, customer_id uuid, status text not null, urgent_backorder boolean not null default false, total numeric not null, note text, payment_method text, created_at timestamptz not null);',
      'create table public.sale_lines (id uuid primary key, sale_id uuid not null, organization_id uuid not null, description_snapshot text not null, quantity numeric not null);',
      'create table public.sale_payments (id uuid primary key, sale_id uuid not null, organization_id uuid not null, method text not null, amount numeric not null, created_at timestamptz not null);',
      'create table public.sale_refund_settlements (id uuid primary key, sale_id uuid not null, organization_id uuid not null, amount numeric not null);',
      'create table app_private.allowed_access (organization_id uuid not null, branch_id uuid not null);',
      "create function app_private.has_visualcorp_access(p_organization_id uuid, p_module text, p_action text, p_branch_id uuid default null) returns boolean language sql stable as $$ select exists (select 1 from app_private.allowed_access a where a.organization_id=p_organization_id and a.branch_id=p_branch_id) $$;",
      'create function app_private.visualcorp_sale_balance(p_organization_id uuid, p_sale_id uuid) returns table (sale_total numeric, adjusted_total numeric, returned_value numeric, paid numeric, settled_refund numeric, collected numeric, balance numeric, customer_credit numeric) language sql stable as $$ select s.total, s.total, 0::numeric, coalesce(p.amount, 0), coalesce(r.amount, 0), greatest(0::numeric, coalesce(p.amount, 0) - coalesce(r.amount, 0)), greatest(0::numeric, s.total - greatest(0::numeric, coalesce(p.amount, 0) - coalesce(r.amount, 0))), greatest(0::numeric, greatest(0::numeric, coalesce(p.amount, 0) - coalesce(r.amount, 0)) - s.total) from public.sales s left join lateral (select sum(sp.amount) as amount from public.sale_payments sp where sp.sale_id = s.id and sp.organization_id = s.organization_id) p on true left join lateral (select sum(rs.amount) as amount from public.sale_refund_settlements rs where rs.sale_id=s.id and rs.organization_id=s.organization_id) r on true where s.id = p_sale_id and s.organization_id = p_organization_id $$;',
      "insert into public.branches values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', true);",
      "insert into public.branches values ('00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000001', true);",
      "insert into app_private.allowed_access values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');",
      "insert into public.customers values ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'Cliente QA');",
      "insert into public.sales values ('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'SALE-001', '00000000-0000-0000-0000-000000000003', 'confirmed', false, 12.5, '', 'cash', '2026-12-11T12:00:00Z'), ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'SALE-002', null, 'confirmed', false, 5, '', 'cash', '2026-12-11T12:30:00Z'), ('00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'SALE-003', null, 'confirmed', false, 12, '', 'cash', '2026-12-11T11:30:00Z');",
      "insert into public.sale_lines values ('00000000-0000-0000-0000-000000000016', '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'Lona QA', 1), ('00000000-0000-0000-0000-000000000017', '00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001', 'Servicio QA', 1), ('00000000-0000-0000-0000-000000000018', '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'Devolución QA', 1);",
      "insert into public.sale_payments values ('00000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001', 'cash', 10, '2026-12-11T12:10:00Z'), ('00000000-0000-0000-0000-000000000019', '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 'cash', 10, '2026-12-11T11:40:00Z');",
      "insert into public.sale_refund_settlements values ('00000000-0000-0000-0000-000000000020', '00000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-000000000001', 4);"
    ].join('\n'));
    await db.exec(migration);

    const signature = await db.query("select p.pronargs, p.pronargdefaults, pg_get_function_result(p.oid) as result, array(select format_type(arg_type, null) from unnest(p.proargtypes) with ordinality as args(arg_type, ordinal)) as argument_types from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'search_visualcorp_pos_sales'");
    assert.equal(signature.rows.length, 1);
    assert.equal(signature.rows[0].pronargs, 9);
    assert.equal(signature.rows[0].pronargdefaults, 7);
    assert.equal(signature.rows[0].result, 'jsonb');
    assert.deepEqual(signature.rows[0].argument_types, ['uuid', 'uuid', 'text', 'text', 'timestamp with time zone', 'timestamp with time zone', 'integer', 'integer', 'uuid[]']);

    const call = "select public.search_visualcorp_pos_sales($1::uuid,$2::uuid,$3::text,$4::text,$5::timestamptz,$6::timestamptz,$7::integer,$8::integer,$9::uuid[]) as result";
    const named = await db.query(call, [organizationId, branchId, 'Cliente QA', 'all', null, null, 40, 0, []]);
    assert.equal(named.rows[0].result.items.length, 1);
    assert.equal(named.rows[0].result.items[0].customer, 'Cliente QA');
    assert.equal(Number(named.rows[0].result.items[0].paid), 10);

    const allRows = await db.query(call, [organizationId, branchId, '', 'all', null, null, 40, 0, []]);
    assert.equal(allRows.rows[0].result.items.length, 3);
    assert.equal(Number(allRows.rows[0].result.items.find((item) => item.id === recoverySaleId).paid), 0);
    assert.equal(allRows.rows[0].result.common_method, 'Efectivo');

    const onlyUnpaid = await db.query(call, [organizationId, branchId, 'SALE-002', 'all', null, null, 40, 0, []]);
    assert.equal(onlyUnpaid.rows[0].result.items[0].method, 'Efectivo');
    assert.equal(onlyUnpaid.rows[0].result.common_method, 'Efectivo');

    const refunded = await db.query(call, [organizationId, branchId, 'SALE-003', 'all', null, null, 40, 0, []]);
    assert.equal(Number(refunded.rows[0].result.items[0].paid), 6);
    assert.equal(Number(refunded.rows[0].result.items[0].settled_refund), 4);

    const firstPage = await db.query(call, [organizationId, branchId, '', 'all', null, null, 1, 0, []]);
    assert.equal(firstPage.rows[0].result.items.length, 1);
    assert.equal(firstPage.rows[0].result.items[0].id, recoverySaleId);
    assert.equal(firstPage.rows[0].result.has_more, true);
    const secondPage = await db.query(call, [organizationId, branchId, '', 'all', null, null, 1, 1, []]);
    assert.equal(secondPage.rows[0].result.items.length, 1);
    assert.equal(secondPage.rows[0].result.items[0].id, saleId);
    assert.equal(secondPage.rows[0].result.has_more, true);
    const lastPage = await db.query(call, [organizationId, branchId, '', 'all', null, null, 1, 2, []]);
    assert.equal(lastPage.rows[0].result.items[0].id, refundedSaleId);
    assert.equal(lastPage.rows[0].result.has_more, false);

    const recovery = await db.query(call, [organizationId, branchId, 'no match', 'all', '2027-01-01T00:00:00Z', null, 40, 0, [recoverySaleId]]);
    assert.equal(recovery.rows[0].result.items.length, 1);
    assert.equal(recovery.rows[0].result.items[0].id, recoverySaleId);

    await assert.rejects(db.query(call, ['00000000-0000-0000-0000-000000000099', '00000000-0000-0000-0000-000000000099', '', 'all', null, null, 40, 0, []]), /No tienes permiso para consultar ventas en esta sucursal/);
    await assert.rejects(db.query(call, [organizationId, '00000000-0000-0000-0000-000000000012', '', 'all', null, null, 40, 0, [recoverySaleId]]), /No tienes permiso para consultar ventas en esta sucursal/);
  } finally {
    await db.close();
  }
});

test('POS load more appends each page once instead of replacing earlier sales', async () => {
  const posSource = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
  assert.ok(/setPosDaySales\(\(current\)\s*=>\s*\{[\s\S]*?posSalesPage\s*===\s*0[\s\S]*?existingIds[\s\S]*?mapped\.filter/.test(posSource), 'Cargar más must append the page and deduplicate existing sales');
});

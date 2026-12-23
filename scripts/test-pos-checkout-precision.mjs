import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(
  new URL('../supabase/migrations/20261223150000_pos_checkout_line_precision.sql', import.meta.url),
  'utf8',
);

const db = new PGlite();

await db.exec(`
  create schema auth;
  create schema app_private;
  create function auth.uid() returns uuid language sql stable as $$
    select '00000000-0000-0000-0000-000000000010'::uuid
  $$;
  create function app_private.has_visualcorp_access(uuid, text, text, uuid) returns boolean language sql stable as $$
    select true
  $$;
  create function app_private.has_org_role(uuid, uuid, text[]) returns boolean language sql stable as $$
    select true
  $$;
  create table public.organizations (id uuid primary key, slug text unique not null);
  create table public.branches (id uuid primary key, organization_id uuid not null, code text not null, active boolean not null default true);
  create table public.organization_memberships (organization_id uuid, user_id uuid, branch_id uuid, role text, active boolean);
  create table public.calculator_settings (organization_id uuid, id text, tax_rate numeric(7,4));
  create table public.customers (id uuid primary key default gen_random_uuid(), organization_id uuid, full_name text, phone text, email text, document_reference text, notes text, created_by uuid);
  create table public.sales (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid, branch_id uuid, customer_id uuid, status text,
    urgent_backorder boolean, subtotal numeric(14,2), discount_total numeric(14,2),
    tax_rate numeric(7,4), tax_amount numeric(14,2), shipping_cost numeric(14,2),
    total numeric(14,2), note text, created_by uuid, advisor_id uuid,
    sale_code text, payment_method text, idempotency_key text unique, idempotency_fingerprint text
  );
  create table public.sale_lines (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid, sale_id uuid, variant_id uuid, catalog_product_id text,
    client_line_key text, sku_snapshot text, description_snapshot text,
    quantity numeric(14,3) not null, fulfilled_quantity numeric(14,3) not null,
    backordered_quantity numeric(14,3) not null, returned_quantity numeric(14,3) not null default 0,
    unit_price numeric(14,2) not null, line_total numeric(14,2) not null,
    material_requests jsonb, finishing_options jsonb
  );
  create table public.sale_payments (
    id uuid primary key default gen_random_uuid(),
    organization_id uuid, sale_id uuid, method text, amount numeric(14,2),
    reference text, note text, created_by uuid
  );
  create table public.central_quotes (id uuid primary key, organization_id uuid, status text, price_confirmed boolean, selected_total numeric(14,2), items jsonb, advisor_id uuid, public_request_id uuid);
  create table public.public_requests (id uuid primary key, organization_id uuid, branch_id uuid);
  create table public.catalog_inventory_links (organization_id uuid, catalog_product_id text, branch_id uuid, inventory_variant_id uuid, location_code text, active boolean);
  create table public.catalog_products (id text, organization_id uuid, is_published boolean);
  create table public.inventory_variants (id uuid primary key, organization_id uuid, item_id uuid, active boolean);
  create table public.inventory_items (id uuid primary key, organization_id uuid, active boolean);
  create table public.inventory_stock (organization_id uuid, variant_id uuid, branch_id uuid, location_code text, quantity numeric, reserved_quantity numeric);
  create table public.inventory_movements (organization_id uuid, variant_id uuid, branch_id uuid, location_code text, movement_type text, quantity_delta numeric, reason text, reference_type text, reference_id uuid, created_by uuid);

  insert into public.organizations values ('00000000-0000-0000-0000-000000000001', 'visual-corp');
  insert into public.branches values ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'VIS', true);
  insert into public.organization_memberships values ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000010', null, 'owner', true);
  insert into public.calculator_settings values ('00000000-0000-0000-0000-000000000001', 'default', 15);
`);

test('reproduce el defecto previo: numeric(14,2) redondea 3 x 5.33333333 a 15.99', async () => {
  const { rows } = await db.query(`
    select round((3::numeric(14,3) * (5.33333333::numeric(14,2))), 2)::text as old_subtotal
  `);
  assert.equal(rows[0].old_subtotal, '15.99');
});

test('después de la migración: 3 x 5.33333333 guarda subtotal $16.00 y pago exacto $18.40 con IVA 15%', async () => {
  await db.exec(migration);
  const lines = JSON.stringify([
    { line_key: 'l1', description: 'Banner con acabado', quantity: 3, unit_price: 5.33333333 },
  ]);
  const payments = JSON.stringify([{ method: 'cash', amount: 18.40 }]);
  const { rows } = await db.query(
    `select public.create_pos_sale_idempotent($1, 'VIS', null, '{}'::jsonb, 0, 'prueba precision', false, $2::jsonb, $3::jsonb) as result`,
    ['precision-key-0001', lines, payments],
  );
  assert.equal(Number(rows[0].result.subtotal), 16.00);
  assert.equal(Number(rows[0].result.tax_amount), 2.40);
  assert.equal(Number(rows[0].result.total), 18.40);
  assert.equal(Number(rows[0].result.balance), 0);

  const saved = await db.query(`select quantity::text, unit_price::text, line_total::text from public.sale_lines where client_line_key = 'l1'`);
  assert.equal(saved.rows[0].line_total, '16.00');
  assert.equal(saved.rows[0].unit_price, '5.33333333');
});

test('área con 4 decimales: 0.1225 m2 x $20.00 = $2.45 exactos', async () => {
  const lines = JSON.stringify([
    { line_key: 'area-1', description: 'Vinil 35x35 cm', quantity: 0.1225, unit_price: 20.00 },
  ]);
  const { rows } = await db.query(
    `select public.create_pos_sale_idempotent($1, 'VIS', null, '{}'::jsonb, 0, 'area 4 decimales', false, $2::jsonb, '[]'::jsonb) as result`,
    ['precision-area-0002', lines],
  );
  assert.equal(Number(rows[0].result.subtotal), 2.45);
  assert.equal(Number(rows[0].result.tax_amount), 0.37);
  assert.equal(Number(rows[0].result.total), 2.82);

  const saved = await db.query(`select quantity::text, line_total::text from public.sale_lines where client_line_key = 'area-1'`);
  assert.equal(saved.rows[0].quantity, '0.1225');
  assert.equal(saved.rows[0].line_total, '2.45');
});

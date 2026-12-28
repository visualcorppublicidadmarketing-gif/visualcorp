import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(new URL('../supabase/migrations/20261228190000_pos_confirmation_integrity.sql', import.meta.url), 'utf8');

const org = '00000000-0000-0000-0000-000000000001';
const branch = '00000000-0000-0000-0000-000000000002';
const user = '00000000-0000-0000-0000-000000000003';
const customer = '00000000-0000-0000-0000-000000000004';
const parked = '00000000-0000-0000-0000-000000000005';
const db = new PGlite();

// The fixture implements the previous checkout boundary and its persisted
// fingerprints. The actual new migration runs against PostgreSQL in PGlite.
await db.exec(`
  create schema auth;
  create schema app_private;
  create function auth.uid() returns uuid language sql as $$ select '${user}'::uuid $$;
  create table public.fixture_permissions(crm_edit boolean);
  insert into public.fixture_permissions values(true);
  create function app_private.has_visualcorp_access(uuid,text,text,uuid) returns boolean language sql as $$ select $2 <> 'crm' or (select crm_edit from public.fixture_permissions) $$;
  create function app_private.can_coordinate_production(uuid,uuid,uuid) returns boolean language sql as $$ select false $$;
  create table public.organizations(id uuid,slug text);
  create table public.branches(id uuid,organization_id uuid,code text,active boolean);
  create table public.customers(id uuid,organization_id uuid,phone text,email text,document_reference text,preferences jsonb);
  create table public.sales (
    id uuid primary key default gen_random_uuid(), organization_id uuid, branch_id uuid, customer_id uuid,
    created_by uuid, status text, sale_code text, idempotency_key text unique,
    idempotency_fingerprint text, production_confirmation_fingerprint text, client_brief_html text,
    expected_asset_manifest jsonb default '[]', central_quote_id uuid, subtotal numeric,discount_total numeric,
    tax_rate numeric,tax_amount numeric,shipping_cost numeric,total numeric,paid numeric
  );
  create table public.central_quotes(id uuid,organization_id uuid,customer_id uuid,expected_asset_manifest jsonb);
  create table public.production_jobs(id uuid,sale_id uuid,created_at timestamptz);
  create table public.parked_pos_orders(id uuid,organization_id uuid,converted_sale_id uuid,status text);
  create table public.sale_lines(sale_id uuid,backordered_quantity numeric);
  create table public.commercial_document_assets(organization_id uuid,document_kind text,document_id uuid,asset_client_id text,
    asset_type text,title text,description text,external_url text,storage_path text,mime_type text,file_size bigint,sort_order integer,
    unique(document_kind,document_id,asset_client_id));
  insert into public.organizations values('${org}','visual-corp');
  insert into public.branches values('${branch}','${org}','VIS',true);
  insert into public.customers values('${customer}','${org}','099original','','','{"other":true}');
  insert into public.parked_pos_orders values('${parked}','${org}',null,'parked');
  create table public.fixture_calls(name text);
  create function public.register_commercial_asset_intent(text,uuid,jsonb) returns void language plpgsql as $$
  begin
    insert into public.fixture_calls values('manifest');
    update public.sales set expected_asset_manifest=$3 where id=$2;
  end $$;
  create function app_private.visualcorp_sale_balance(uuid,uuid) returns table(paid numeric,balance numeric) language sql as $$
    select s.paid,s.total-s.paid from public.sales s where s.id=$2 and s.organization_id=$1
  $$;
  create function public.confirm_pos_sale_with_workflows(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb,jsonb,jsonb,text,uuid)
  returns jsonb language plpgsql as $$
  declare v_sale uuid;
  begin
    assert not ($4 ? 'save_location_to_customer');
    insert into public.fixture_calls values('checkout');
    insert into public.sales(organization_id,branch_id,customer_id,created_by,status,sale_code,idempotency_key,
      idempotency_fingerprint,production_confirmation_fingerprint,client_brief_html,
      subtotal,discount_total,tax_rate,tax_amount,shipping_cost,total,paid)
    values('${org}','${branch}',coalesce($3,'${customer}'),'${user}','confirmed','VC-TEST',$1,
      md5(jsonb_build_object('branch',$2,'customer',$3,'customer_data',$4,'discount',round(coalesce($5,0),2),
        'note',coalesce($6,''),'allow_backorder',coalesce($7,false),'lines',$8,'payments',$9)::text),
      md5(jsonb_build_object('fulfillment',$10,'jobs',$11)::text),$12,20,0,15,3,0,23,10)
    returning id into v_sale;
    insert into public.production_jobs values(gen_random_uuid(),v_sale,now());
    insert into public.sale_lines values(v_sale,2);
    update public.parked_pos_orders set converted_sale_id=v_sale,status='converted' where id=$13;
    return jsonb_build_object('sale_id',v_sale,'sale_code','VC-TEST','replayed',false);
  end $$;
`);
await db.exec(migration);

const args = [
  'checkout-test-0001','VIS',null,
  {requires_invoice:true,save_location_to_customer:true,phone:'099replacement',email:'customer@example.test',document_reference:'TEST-ID'},
  0,'note',false,[{line_key:'line1'}],[{method:'cash',amount:10}],
  {installation_required:true,installation_address:'Address',installation_latitude:'-2',installation_longitude:'-79'},
  [{line_index:0,specifications:{}}],'<p>Original brief</p>',parked,
  [{asset_client_id:'original',kind:'link',url:'https://example.test'}],
];

const query = (input) => db.query(
  'select public.confirm_pos_sale_with_assets($1,$2,$3,$4::jsonb,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12,$13,$14::jsonb) as result',
  input.map((arg) => arg && typeof arg === 'object' ? JSON.stringify(arg) : arg),
).then(({rows})=>rows[0].result);

test('checkout replay preserves brief, attachments, parked order and customer data', async () => {
  try {
    const original = await query(args);
    assert.equal(original.customer_id,customer);
    assert.equal(original.customer_profile_update_status,'updated');
    assert.equal(original.total,23);
    assert.equal(original.paid,10);
    assert.equal(original.balance,13);
    assert.equal(original.backordered_quantity,2);
    const saved = (await db.query('select * from public.customers')).rows[0];
    assert.equal(saved.phone,'099original');
    assert.equal(saved.email,'customer@example.test');
    assert.equal(saved.document_reference,'TEST-ID');
    assert.equal(saved.preferences.other,true);
    assert.equal(saved.preferences.location.maps_url,'https://www.google.com/maps?q=-2.000000,-79.000000');
    await db.exec("update public.customers set email='later@example.test'; update public.sales set paid=15, client_brief_html='<p>edited later</p>'");
    const replay = await query(args);
    assert.equal(replay.sale_id,original.sale_id);
    assert.equal(replay.replayed,true);
    assert.equal(replay.paid,15);
    assert.equal(replay.balance,8);

    for (const [index,value] of [
      [11,'Different brief'],
      [12,null],
      [13,[]],
      [13,[...args[13],{asset_client_id:'extra',kind:'link'}]],
      [3,{...args[3],save_location_to_customer:false}],
    ]) {
      const modified=[...args]; modified[index]=value;
      await assert.rejects(query(modified),/clave de confirmación/);
    }
    assert.equal((await db.query('select count(*)::int as n from public.fixture_calls')).rows[0].n,2);
    assert.equal((await db.query('select client_brief_html from public.sales')).rows[0].client_brief_html,'<p>edited later</p>');
    assert.equal((await db.query('select email from public.customers')).rows[0].email,'later@example.test');

    // Historical checkout without the outer digest remains recoverable only
    // when the persisted metadata matches. No legacy recovery runs the writer.
    await db.exec("update public.sales set pos_confirmation_fingerprint=null, client_brief_html='<p>Original brief</p>'");
    assert.equal((await query(args)).sale_id,original.sale_id);
    const changed=[...args]; changed[11]='Changed legacy brief';
    await assert.rejects(query(changed),/venta anterior/);
    changed[11]=args[11]; changed[13]=[{asset_client_id:'extra',kind:'link'}];
    await assert.rejects(query(changed),/venta anterior/);
    assert.equal((await db.query('select count(*)::int as n from public.fixture_calls')).rows[0].n,2);

    // If saving customer details fails after inserting the sale, all
    // checkout writes roll back with the exception.
    await db.exec("alter table public.customers add constraint fixture_email check (email <> 'blocked@example.test'); update public.customers set email=''");
    const failing=[...args]; failing[0]='checkout-test-0002'; failing[3]={...args[3],email:'blocked@example.test'}; failing[12]=null;
    await assert.rejects(query(failing),/fixture_email/);
    assert.equal((await db.query('select count(*)::int as n from public.sales')).rows[0].n,1);
    assert.equal((await db.query('select count(*)::int as n from public.fixture_calls')).rows[0].n,2);
    // A sales-only advisor can confirm, and billing/contact intent survives
    // on the sale even without edit access to the CRM.
    await db.exec("update public.fixture_permissions set crm_edit=false");
    const salesOnly=[...failing]; salesOnly[0]='checkout-test-0003';
    const withoutCRM=await query(salesOnly);
    assert.equal(withoutCRM.customer_profile_update_status,'permission_required');
    assert.equal(withoutCRM.customer_profile_updated,false);
    const snapshot=(await db.query('select customer_checkout_snapshot from public.sales where id=$1',[withoutCRM.sale_id])).rows[0].customer_checkout_snapshot;
    assert.equal(snapshot.email,'blocked@example.test');
    assert.equal(snapshot.location.address,'Address');
    assert.equal((await db.query('select email from public.customers')).rows[0].email,'');
    assert.equal((await query(salesOnly)).customer_profile_update_status,'permission_required');
  } finally {
    await db.close();
  }
});



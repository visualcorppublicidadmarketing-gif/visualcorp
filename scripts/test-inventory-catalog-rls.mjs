
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
// Exercise the migration on a focused, disposable database. The fixture stubs
// platform roles and only the pre-existing relations this migration needs.
const read = (name) => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), 'utf8');
const db = new PGlite();
const catalog=read('20261022161906_catalog_site_content_and_inventory_import').match(/create table public\.catalog_products \([\s\S]*?\n\);/)[0];
const quote=read('20261116173156_publish_confirmed_logo_service').match(/create or replace view public\.public_quote_catalog_products[\s\S]*$/)[0];
try {
  await db.exec(`
  create role anon; create role authenticated; create role service_role;
  create schema app_private; create schema auth; create schema storage;
  grant usage on schema app_private,auth,storage to authenticated;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('fixture.uid',true),'')::uuid $$;
  create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$;
  create table storage.objects(id uuid,name text,bucket_id text);
  create table organizations(id uuid primary key,slug text);
  create table branches(id uuid primary key,organization_id uuid,name text,code text,active bool default true);
  create table access_profiles(id uuid primary key,organization_id uuid,profile_key text,base_role text,name text,active bool default true);
  create table organization_memberships(organization_id uuid,user_id uuid,profile_id uuid,branch_id uuid,role text,active bool default true);
  create table access_profile_permissions(profile_id uuid,module_key text,action_key text,enabled bool,primary key(profile_id,module_key,action_key));
  create function app_private.is_work_access_open(uuid,uuid) returns boolean language sql as $$ select true $$;
  ${catalog}
  alter table catalog_products add column sku text;
  alter table catalog_products add column product_kind text default 'catalog';
  create table website_product_overrides(organization_id uuid,product_id text,display_category text,sort_order integer,display_image_url text,display_images jsonb,display_features jsonb,is_published bool);
  ${quote}
  create view public_catalog_products as select id,name from catalog_products where is_published;
  grant select on public_catalog_products to anon,authenticated;
  create table inventory_groups(id uuid primary key,organization_id uuid,name text,created_by uuid,archived_at timestamptz,updated_at timestamptz);
  create table inventory_items(id uuid primary key,organization_id uuid,inventory_group_id uuid,sku text,name text,base_unit text,active bool default true,custom_fields jsonb default '{}',reference_image_url text,created_by uuid,updated_at timestamptz);
  create table inventory_variants(id uuid primary key,organization_id uuid,item_id uuid,sku text,label text,active bool default true,attributes jsonb default '{}');
  create table inventory_stock(organization_id uuid,variant_id uuid,branch_id uuid,location_code text,quantity numeric,reserved_quantity numeric,updated_at timestamptz);
  create table inventory_item_costs(organization_id uuid,variant_id uuid,updated_by uuid,unit_cost numeric);
  create table inventory_item_cost_history(organization_id uuid,variant_id uuid);
  create table catalog_inventory_links(organization_id uuid,catalog_product_id text,inventory_variant_id uuid,branch_id uuid,location_code text,active bool);
  create table catalog_material_recipes(id uuid,organization_id uuid,catalog_product_id text,inventory_variant_id uuid,branch_id uuid,location_code text,calculation_mode text,fulfillment_stage text,quantity_per_basis numeric,waste_percent numeric,active bool);
  alter table catalog_products enable row level security;
  alter table inventory_groups enable row level security;
  alter table catalog_inventory_links enable row level security;
  alter table catalog_material_recipes enable row level security;
  alter table inventory_items enable row level security;
  alter table inventory_variants enable row level security;
  alter table inventory_item_costs enable row level security;
  alter table inventory_item_cost_history enable row level security;
  create policy fixture_access on inventory_items for all to authenticated using (true) with check (true);
  create policy fixture_access on inventory_variants for all to authenticated using (true) with check (true);
  create policy fixture_access on inventory_item_costs for all to authenticated using (true) with check (true);
  grant select,insert,update,delete on catalog_products,inventory_items,inventory_variants,inventory_item_costs,inventory_groups,catalog_inventory_links,catalog_material_recipes to authenticated;
  grant select (id,name) on catalog_products to anon;
  `);

  const uid=(n)=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
  const [
    org, a, b, item, variant, owner, ownerProfile, price, priceProfile,
    pos, posProfile, archive, archiveProfile, group, inventoryEditor, inventoryProfile, newItem, wrongBranchItem,
    viewer, viewerProfile, catalogReader, catalogReaderProfile, catalogEditor,
    catalogEditorProfile, costReader, costReaderProfile, costEditor, costEditorProfile,
    advisorSeedProfile, salesCoordinatorSeedProfile, workshopSeedProfile,
  ] = Array.from({ length: 31 }, (_, i) => uid(i + 1));
  await db.exec(`
    insert into organizations values ('${org}','visual-corp');
    insert into branches values ('${a}','${org}','A','A',true),('${b}','${org}','B','B',true);
    insert into access_profiles values ('${ownerProfile}','${org}','owner','owner','Owner',true),('${priceProfile}','${org}','price','admin','Price',true),('${posProfile}','${org}','seller','advisor','POS',true),('${archiveProfile}','${org}','archive','warehouse','Archive',true),('${inventoryProfile}','${org}','stock_editor','warehouse','Stock editor',true),('${viewerProfile}','${org}','stock_reader','warehouse','Stock reader',true),('${catalogReaderProfile}','${org}','catalog_reader','marketing','Catalog reader',true),('${catalogEditorProfile}','${org}','catalog_editor','marketing','Catalog editor',true),('${costReaderProfile}','${org}','cost_reader','warehouse','Cost reader',true),('${costEditorProfile}','${org}','cost_editor','warehouse','Cost editor',true),('${advisorSeedProfile}','${org}','asesoras','advisor','Asesoras',true),('${salesCoordinatorSeedProfile}','${org}','coordinador_ventas','manager','Sales coordinator',true),('${workshopSeedProfile}','${org}','personal_taller','production','Taller',true);
    insert into organization_memberships values
      ('${org}','${owner}','${ownerProfile}',null,'owner',true),('${org}','${price}','${priceProfile}',null,'admin',true),
      ('${org}','${pos}','${posProfile}','${a}','advisor',true),('${org}','${archive}','${archiveProfile}',null,'warehouse',true),('${org}','${inventoryEditor}','${inventoryProfile}','${a}','warehouse',true),('${org}','${viewer}','${viewerProfile}','${a}','warehouse',true),
      ('${org}','${catalogReader}','${catalogReaderProfile}',null,'marketing',true),('${org}','${catalogEditor}','${catalogEditorProfile}',null,'marketing',true),('${org}','${costReader}','${costReaderProfile}','${a}','warehouse',true),('${org}','${costEditor}','${costEditorProfile}',null,'warehouse',true);
    insert into access_profile_permissions values ('${priceProfile}','catalog_admin','view',true),('${priceProfile}','catalog_admin','edit_prices',true),('${posProfile}','sales','view',true),('${archiveProfile}','inventory','view',true),('${archiveProfile}','inventory','delete_records',true),('${inventoryProfile}','inventory','view',true),('${inventoryProfile}','inventory','edit',true),('${inventoryProfile}','catalog_admin','view',true),('${inventoryProfile}','catalog_admin','edit',true),('${viewerProfile}','inventory','view',true),('${catalogReaderProfile}','catalog_admin','view',true),('${catalogEditorProfile}','catalog_admin','view',true),('${catalogEditorProfile}','catalog_admin','edit',true),('${costReaderProfile}','inventory','view',true),('${costReaderProfile}','inventory_costs','view',true),('${costReaderProfile}','inventory_costs','view_costs',true),('${costEditorProfile}','inventory','view',true),('${costEditorProfile}','inventory_costs','view',true),('${costEditorProfile}','inventory_costs','edit',true),('${costEditorProfile}','inventory_costs','view_costs',true),('${costEditorProfile}','inventory_costs','edit_costs',true),('${advisorSeedProfile}','inventory','view',true),('${advisorSeedProfile}','catalog_admin','view',true),('${salesCoordinatorSeedProfile}','inventory','view',true),('${salesCoordinatorSeedProfile}','catalog_admin','view',true),('${workshopSeedProfile}','inventory','view',true);
    insert into catalog_products(id,organization_id,name,slug,price,is_published) values
      ('published','${org}','Published','published',1,true),('draft','${org}','Draft','draft',9,false),('hidden','${org}','Hidden','hidden',2,true);
    insert into website_product_overrides(organization_id,product_id,is_published) values ('${org}','hidden',false);
    insert into inventory_items(id,organization_id,sku,name,base_unit,inventory_group_id) values ('${item}','${org}','SKU','Item','unit','${group}');
    insert into inventory_groups(id,organization_id,name) values ('${group}','${org}','Group');
    insert into inventory_variants(id,organization_id,item_id,sku,label,attributes) values ('${variant}','${org}','${item}','SKU-01','Color','{"width_cm":160,"cost":9}');
    insert into inventory_stock values ('${org}','${variant}','${a}','MAIN',7,2,now()),('${org}','${variant}','${b}','MAIN',9,4,now());
    insert into inventory_item_costs values ('${org}','${variant}',null,4.5);
    insert into catalog_inventory_links values
      ('${org}','published','${variant}','${a}','MAIN',true),('${org}','published','${variant}','${b}','MAIN',true),('${org}','hidden','${variant}','${a}','MAIN',true);
    insert into catalog_material_recipes values
      ('00000000-0000-0000-0000-000000000501','${org}','published','${variant}','${a}','MAIN','explicit_quantity','production',1,0,true),
      ('00000000-0000-0000-0000-000000000502','${org}','published','${variant}','${b}','MAIN','explicit_quantity','production',1,0,true);
  `);
  const migration=read('20261203154030_explicit_inventory_catalog_permissions');
  await db.exec(migration); await db.exec(migration);
  assert.equal((await db.query(`select enabled from access_profile_permissions where profile_id='${advisorSeedProfile}' and module_key='inventory' and action_key='view'`)).rows[0].enabled,false);
  assert.equal((await db.query(`select enabled from access_profile_permissions where profile_id='${advisorSeedProfile}' and module_key='catalog_admin' and action_key='view'`)).rows[0].enabled,false);
  assert.equal((await db.query(`select enabled from access_profile_permissions where profile_id='${salesCoordinatorSeedProfile}' and module_key='inventory' and action_key='view'`)).rows[0].enabled,false);
  assert.equal((await db.query(`select enabled from access_profile_permissions where profile_id='${salesCoordinatorSeedProfile}' and module_key='catalog_admin' and action_key='view'`)).rows[0].enabled,false);
  assert.equal((await db.query(`select enabled from access_profile_permissions where profile_id='${workshopSeedProfile}' and module_key='inventory' and action_key='view'`)).rows[0].enabled,false);
  const switchTo=async(user)=>db.exec(`set role authenticated; select set_config('fixture.uid','${user}',false);`);
  await switchTo(price);
  assert.equal((await db.query('select count(*)::int as n from catalog_products')).rows[0].n,3);
  assert.equal((await db.query("update catalog_products set price=3 where id='published' returning price")).rows[0].price,'3.0000');
  await assert.rejects(db.query("update catalog_products set description='changed' where id='published'"),{code:'42501'});
  await db.query("select set_config('app.pos_rpc_bypass','true',false)");
  await assert.rejects(db.query("update catalog_products set description='bypass' where id='published'"),{code:'42501'});
  await db.query("select set_config('app.pos_rpc_bypass','false',false)");
  await switchTo(pos);
  assert.equal((await db.query('select count(*)::int as n from catalog_products')).rows[0].n,0);
  assert.equal((await db.query('select count(*)::int as n from inventory_groups')).rows[0].n,0);
  assert.equal((await db.query('select count(*)::int as n from catalog_material_recipes')).rows[0].n,0);
  assert.deepEqual((await db.query(`select id from list_commercial_catalog('${org}')`)).rows,[{id:'published'}]);
  const data=(await db.query(`select list_commercial_stock('${org}','${a}') as scoped`)).rows[0].scoped;
  assert.equal(data.links.length,1);
  assert.equal(data.stock[0].available_quantity,5);
  assert.deepEqual(data.stock[0].variant_attributes,{width_cm:160});
  await assert.rejects(db.query(`select list_commercial_stock('${org}','${b}')`),{code:'42501'});
  await switchTo(catalogReader);
  assert.equal((await db.query('select count(*)::int as n from catalog_products')).rows[0].n,3);
  assert.equal((await db.query("update catalog_products set description='read only' where id='published' returning id")).rows.length,0);
  await switchTo(catalogEditor);
  assert.deepEqual((await db.query(`insert into catalog_products(id,organization_id,name,slug,is_published) values ('metadata-only','${org}','Metadata only','metadata-only',false) returning id`)).rows,[{id:'metadata-only'}]);
  await assert.rejects(db.query(`insert into catalog_products(id,organization_id,name,slug,calc_type,is_published) values ('price-model','${org}','Price model','price-model','area',false)`),{code:'42501'});
  assert.equal((await db.query("update catalog_products set description='edited' where id='published' returning id")).rows.length,1);
  await assert.rejects(db.query("update catalog_products set price=6 where id='published'"),{code:'42501'});
  assert.equal((await db.query("delete from catalog_products where id='published' returning id")).rows.length,0);
  await switchTo(costReader);
  assert.equal((await db.query('select count(*)::int as n from inventory_item_costs')).rows[0].n,1);
  assert.equal((await db.query(`update inventory_item_costs set unit_cost=8,updated_by='${costReader}' where variant_id='${variant}' returning variant_id`)).rows.length,0);
  await switchTo(costEditor);
  assert.equal((await db.query(`update inventory_item_costs set unit_cost=8,updated_by='${costEditor}' where variant_id='${variant}' returning variant_id`)).rows.length,1);
  await switchTo(viewer);
  assert.equal((await db.query('select count(*)::int as n from inventory_items')).rows[0].n,1);
  assert.equal((await db.query("select count(*)::int as n from inventory_groups")).rows[0].n,1);
  assert.equal((await db.query(`select count(*)::int as n from catalog_material_recipes where branch_id='${a}'`)).rows[0].n,1);
  assert.equal((await db.query(`select count(*)::int as n from catalog_material_recipes where branch_id='${b}'`)).rows[0].n,0);
  assert.equal((await db.query("update inventory_groups set name='No write' returning id")).rows.length,0);
  assert.equal((await db.query(`update catalog_material_recipes set quantity_per_basis=9 where branch_id='${a}' returning id`)).rows.length,0);
  await switchTo(inventoryEditor);
  const created = await db.query(`
    insert into inventory_items(id,organization_id,sku,name,base_unit,custom_fields,created_by)
    values ('${newItem}','${org}','NEW','New item','unit',jsonb_build_object('initial_branch_id','${a}'),'${inventoryEditor}')
    returning id
  `);
  assert.deepEqual(created.rows, [{ id: newItem }]);
  await assert.rejects(db.query(`
    insert into inventory_items(id,organization_id,sku,name,base_unit,custom_fields,created_by)
    values ('${wrongBranchItem}','${org}','WRONG','Wrong branch','unit',jsonb_build_object('initial_branch_id','${b}'),'${inventoryEditor}')
  `), { code: '42501' });
  assert.equal((await db.query(`select count(*)::int as n from catalog_material_recipes where branch_id='${a}'`)).rows[0].n,1);
  assert.equal((await db.query(`select count(*)::int as n from catalog_material_recipes where branch_id='${b}'`)).rows[0].n,0);
  assert.equal((await db.query(`update catalog_material_recipes set quantity_per_basis=2 where branch_id='${a}' returning id`)).rows.length,1);
  await assert.rejects(db.query(`update catalog_material_recipes set active=false where branch_id='${a}' returning id`),{code:'42501'});
  assert.equal((await db.query(`update catalog_material_recipes set quantity_per_basis=2 where branch_id='${b}' returning id`)).rows.length,0);
  await switchTo(archive);
  await assert.rejects(db.query("update inventory_groups set archived_at=now() returning id"),{code:'23514'});
  assert.equal((await db.query(`update inventory_items set active=false where id='${item}' returning id`)).rows.length,1);
  assert.equal((await db.query("update inventory_groups set archived_at=now() returning id")).rows.length,1);
  await switchTo(owner);
  assert.equal((await db.query("select get_my_visualcorp_access()->'branch_scopes'->0->'permissions'->'catalog_admin'->>'edit_prices' as allowed")).rows[0].allowed,'true');
  await db.exec('set role anon;');
  assert.deepEqual((await db.query('select id from public_quote_catalog_products')).rows,[{id:'published'}]);
  await assert.rejects(db.query('select id from catalog_products'),{code:'42501'});
  console.log('PGlite passed: idempotence, catalog view/edit/prices separation, cost view/edit separation, bypass spoof rejection, branch-restricted groups/recipes, published-only sales reads, branch stock, archive, explicit owner, anonymous curated view.');

} catch (error) {
  console.error(error.message);
  if (error.detail) console.error(error.detail);
  if (error.where) console.error(error.where);
  process.exitCode = 1;
} finally {
  await db.close();
}

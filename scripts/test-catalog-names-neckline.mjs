import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('catalog metadata preserves prices and identifiers and configures neckline', async () => {
  const db=new PGlite();
  try {
    await db.exec(`create schema app_private;
      create function app_private.has_visualcorp_access(uuid,text,text,uuid) returns boolean language sql as $$ select true $$;
      create table public.organizations(id uuid,slug text);
      insert into public.organizations values('10000000-0000-4000-8000-000000000001','visual-corp');
      create table public.organization_memberships(organization_id uuid,user_id uuid,role text,active boolean,created_at timestamptz);
      insert into public.organization_memberships values('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','owner',true,now());
      create table public.catalog_products(id text,organization_id uuid,sku text,name text,description text,subcategory text,is_published boolean,price numeric,price_scales jsonb,custom_options jsonb,updated_at timestamptz);`);
    const org='10000000-0000-4000-8000-000000000001';
    for(const sku of ['SV083','SV093','PF009']) await db.query('insert into catalog_products values ($1,$2,$3,$4,$5,$6,true,15,$7,$8,now())',[sku,org,sku,({'SV083':'Camiseta DTF A3 Colores','SV093':'Camiseta DTF A4 Colores','PF009':'Camiseta Algodón DTF A3 (S-XL)'})[sku],'Detalle anterior','DTF',JSON.stringify([{qty:1,pvp:15},{qty:10,pvp:9}]),JSON.stringify({existing:true})]);
    for(const [family,count] of [['Boutique Manija Baja Densidad',5],['Campana Camisetas',9],['Campana Lonas',6],['Campana Promo',7],['Radiografia Alta Densidad',4]]) for(let i=1;i<=count;i++) await db.query('insert into catalog_products values ($1,$2,$3,$4,$5,$6,true,4,$7,$8,now())',[family+i,org,family+i,String(i),'',family,JSON.stringify([{qty:1,pvp:4}]),'{}']);
    const before=(await db.query('select id,sku,price,price_scales from catalog_products order by id')).rows;
    await db.exec(await readFile(new URL('../supabase/migrations/20261215165020_catalog_names_neckline.sql',import.meta.url),'utf8'));
    assert.deepEqual((await db.query('select id,sku,price,price_scales from catalog_products order by id')).rows,before);
    const shirts=(await db.query("select name,custom_options from catalog_products where sku in ('SV083','SV093','PF009')")).rows;
    assert.equal(shirts.length,3);for(const shirt of shirts){assert.deepEqual(shirt.custom_options.neckline_options,['Cuello redondo','Cuello V']);assert.equal(shirt.custom_options.existing,true)}
    const numeric=(await db.query("select count(*)::int as n from catalog_products where name ~ '^[0-9]'")).rows[0].n;assert.equal(numeric,0);
  } finally {await db.close()}
});

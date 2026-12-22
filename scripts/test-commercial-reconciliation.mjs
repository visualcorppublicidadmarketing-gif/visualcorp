import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test, { after } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const db = new PGlite();
after(async () => { await db.close(); });
await db.exec(`
create role anon; create role authenticated; create schema auth; create schema app_private;
create function auth.uid() returns uuid language sql as $$select '00000000-0000-0000-0000-000000000010'::uuid$$;
create function app_private.has_visualcorp_access(uuid,text,text) returns boolean language sql as $$select true$$;
create function app_private.commercial_document_access(text,uuid,text) returns uuid language sql as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
create table public.organizations(id uuid,slug text);
insert into public.organizations values ('00000000-0000-0000-0000-000000000001','visual-corp');
create table public.central_quotes(id uuid primary key, organization_id uuid, created_by uuid, save_operation_key text, quote_code text, status text, public_request_id uuid, customer_id uuid, parent_quote_id uuid, expected_asset_manifest jsonb default '[]');
create table public.sales(id uuid primary key,organization_id uuid,central_quote_id uuid,customer_id uuid);
create table public.commercial_document_assets(organization_id uuid,document_kind text,document_id uuid,asset_client_id text,asset_type text,title text,description text,external_url text,storage_path text,mime_type text,file_size bigint,sort_order int,unique(document_kind,document_id,asset_client_id));
create function public.create_pos_sale_idempotent(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb) returns jsonb language sql as $$select '{}'::jsonb$$;
create function public.confirm_pos_sale_with_workflows(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb,jsonb,jsonb) returns jsonb language sql as $$select '{}'::jsonb$$;
create function public.confirm_pos_sale_with_workflows(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb,jsonb,jsonb,text,uuid) returns jsonb language plpgsql security definer as $$
declare v_id uuid := gen_random_uuid(); begin
insert into public.sales values(v_id,'00000000-0000-0000-0000-000000000001',nullif($4->>'central_quote_id','')::uuid,$3);
return jsonb_build_object('sale_id',v_id); end$$;
create function public.link_pos_sale_to_central_quote(uuid,uuid) returns void language sql as $$select$$;
create function public.create_central_quote_from_request(uuid,text,text,jsonb,numeric,numeric,numeric,text,numeric,boolean,text,text,uuid) returns jsonb language plpgsql as $$
declare v_id uuid:=gen_random_uuid(); begin
insert into public.central_quotes(id,organization_id,created_by,quote_code,status,customer_id,public_request_id) values(v_id,'00000000-0000-0000-0000-000000000001',auth.uid(),'Q-TEST','draft',$1,$13);
return jsonb_build_object('id',v_id,'quote_code','Q-TEST','status','draft'); end$$;
create function public.register_commercial_asset_intent(text,uuid,jsonb) returns void language plpgsql as $$begin if $3='["fail"]'::jsonb then raise exception 'asset failure'; end if; end$$;
`);
await db.exec(await readFile(new URL('../supabase/migrations/20261222110000_commercial_reconciliation.sql',import.meta.url),'utf8'));
const payload={p_customer_name:'Cliente',p_items:[],p_normal:10,p_installation:10,p_corporate:10,p_chosen:'normal',p_selected:10,p_confirmed:true};
const callQuote=(key,data=payload,manifest=[])=>db.query('select public.create_commercial_quote_durable($1::jsonb,$2,$3::jsonb,null) as result',[JSON.stringify(data),key,JSON.stringify(manifest)]);

test('reintento de cotización devuelve el mismo documento y rechaza datos distintos',async()=>{
  const first=(await callQuote('quote-1')).rows[0].result;
  const retry=(await callQuote('quote-1')).rows[0].result;
  assert.equal(first.id,retry.id);
  await assert.rejects(callQuote('quote-1',{...payload,p_selected:20}),/otros datos/);
  assert.equal((await db.query('select count(*)::int n from public.central_quotes')).rows[0].n,1);
});
test('falla del manifiesto revierte la creación de la cotización',async()=>{
  await assert.rejects(callQuote('quote-rollback',payload,['fail']),/asset failure/);
  assert.equal((await db.query("select count(*)::int n from public.central_quotes where save_operation_key='quote-rollback'")).rows[0].n,0);
});
test('entradas heredadas no son ejecutables por authenticated',async()=>{
  const rows=await db.query(`select has_function_privilege('authenticated','public.create_pos_sale_idempotent(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb)','EXECUTE') a,
  has_function_privilege('authenticated','public.confirm_pos_sale_with_workflows(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb,jsonb,jsonb)','EXECUTE') b,
  has_function_privilege('authenticated','public.confirm_pos_sale_with_workflows(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb,jsonb,jsonb,text,uuid)','EXECUTE') c,
  has_function_privilege('authenticated','public.link_pos_sale_to_central_quote(uuid,uuid)','EXECUTE') d`);
  assert.deepEqual(rows.rows[0],{a:false,b:false,c:false,d:false});
});
test('cliente distinto revierte la venta creada dentro de la misma transacción',async()=>{
  const quote=(await callQuote('quote-customer',{...payload,p_customer_id:'00000000-0000-0000-0000-000000000030'})).rows[0].result;
  const sql=`select public.confirm_pos_sale_with_assets('key','VIS',$1::uuid,$2::jsonb,0,'',false,'[]','[]','{}','[]','',null,'[]')`;
  await assert.rejects(db.query(sql,['00000000-0000-0000-0000-000000000031',JSON.stringify({central_quote_id:quote.id})]),/no coincide/);
  assert.equal((await db.query('select count(*)::int n from public.sales')).rows[0].n,0);
});

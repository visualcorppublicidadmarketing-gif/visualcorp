import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('delegated job visibility is creator, branch and active-link scoped; attribution preserves quote', async () => {
 const db = new PGlite();
 const a='00000000-0000-0000-0000-000000000001', p='00000000-0000-0000-0000-000000000002', other='00000000-0000-0000-0000-000000000003', org='10000000-0000-0000-0000-000000000001', branch='20000000-0000-0000-0000-000000000001', elsewhere='20000000-0000-0000-0000-000000000002', quote='30000000-0000-0000-0000-000000000001';
 try {
 await db.exec(`create role anon; create role authenticated; create schema auth; create schema app_private;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table public.organizations(id uuid,slug text); create table public.organization_memberships(organization_id uuid,user_id uuid,active boolean,branch_id uuid,role text);
 create table app_private.directory_delegates(user_id uuid,advisor_id uuid); create table app_private.directory_controller(user_id uuid);
 create function app_private.has_visualcorp_access(uuid,text,text,uuid) returns boolean language sql stable as $$select $4='${branch}'::uuid$$;
 create function app_private.delegated_advisor(uuid) returns uuid language sql stable as $$select advisor_id from app_private.directory_delegates where user_id=auth.uid()$$;
 create table public.central_quotes(id uuid,organization_id uuid,advisor_id uuid,created_by uuid,parent_quote_id uuid,public_request_id uuid);
 create table public.production_jobs(id int,organization_id uuid,branch_id uuid,advisor_id uuid,created_by uuid);
 alter table public.production_jobs enable row level security; grant usage on schema public,auth,app_private to authenticated; grant select on public.production_jobs to authenticated;
 insert into public.organizations values ('${org}','visual-corp');
 insert into public.organization_memberships values ('${org}','${a}',true,'${branch}','advisor'),('${org}','${p}',true,'${branch}','owner');
 insert into app_private.directory_controller values ('${p}'); insert into app_private.directory_delegates values ('${a}','${p}');
 insert into public.central_quotes values ('${quote}','${org}','${other}','${other}',null,null);
 insert into public.production_jobs values (1,'${org}','${branch}','${p}','${a}'),(2,'${org}','${branch}','${p}','${other}'),(3,'${org}','${elsewhere}','${p}','${a}');
 create table public.sales(id int,organization_id uuid,branch_id uuid,created_by uuid,advisor_id uuid,central_quote_id uuid);
 create function app_private.attribute_delegated_sale() returns trigger language plpgsql as $$begin return new; end$$;
 create trigger zz_directory_sale before insert on public.sales for each row execute function app_private.attribute_delegated_sale();
 select set_config('test.uid','${a}',false);`);
 const base = await readFile(new URL('../supabase/migrations/20261224160000_pos_optional_invoice_tax.sql',import.meta.url),'utf8');
 await db.exec(base.slice(base.indexOf('CREATE OR REPLACE FUNCTION'), base.indexOf('$function$;') + '$function$;'.length));
 await db.exec(await readFile(new URL('../supabase/migrations/20261228190100_pos_delegated_job_visibility.sql',import.meta.url),'utf8'));
 const definition = (await db.query("select pg_get_functiondef('public.create_pos_sale_idempotent(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb)'::regprocedure) as body")).rows[0].body;
 assert.match(definition,/v_fingerprint,v_quote_id\)/);
 assert.match(definition,/idempotency_fingerprint,central_quote_id\)/);
 await db.exec('set role authenticated');
 assert.deepEqual((await db.query('select id from public.production_jobs order by id')).rows.map(x=>x.id),[1]);
 await db.exec('reset role');
 await db.exec(`insert into public.sales values (1,'${org}','${branch}','${a}','${a}',null),(2,'${org}','${branch}','${a}','${other}','${quote}')`);
 assert.deepEqual((await db.query('select advisor_id from public.sales order by id')).rows.map(x=>x.advisor_id),[p,other]);
 await assert.rejects(db.exec(`insert into public.sales values (3,'${org}','${branch}','${a}','${p}','${quote}')`),/no coincide/);
 await db.exec(`delete from app_private.directory_delegates where user_id='${a}'; set role authenticated`);
 assert.equal((await db.query('select count(*)::int as n from public.production_jobs')).rows[0].n,0);
 } finally { await db.close(); }
});

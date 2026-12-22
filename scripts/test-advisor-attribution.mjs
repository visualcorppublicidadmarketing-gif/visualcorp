import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('migration installs and inherits the assigned advisor, rejecting conflicting source', async () => {
 const db=new PGlite();
 try {
 await db.exec(`create role anon; create role authenticated; create schema auth; create schema app_private;
 create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
 insert into auth.users values ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002'),('00000000-0000-0000-0000-000000000003');
 create table public.public_requests(id uuid primary key,organization_id uuid,branch_id uuid,assigned_to uuid);
 create table public.central_quotes(id uuid primary key,organization_id uuid,created_by uuid,public_request_id uuid,parent_quote_id uuid);
 create table public.sales(id uuid,advisor_id uuid,created_by uuid); create table public.sale_lines(id uuid); create table public.customers(id uuid); create table public.production_workflow_templates(id uuid);`);
 await db.exec(await readFile(new URL('../supabase/migrations/20261222170000_advisor_attribution.sql',import.meta.url),'utf8'));
 await db.exec(`insert into public.public_requests values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',null,'00000000-0000-0000-0000-000000000002');
 insert into public.central_quotes(id,organization_id,created_by,public_request_id) values ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001');`);
 const q=await db.query('select advisor_id,created_by from public.central_quotes');
 assert.equal(q.rows[0].advisor_id,'00000000-0000-0000-0000-000000000002');
 assert.equal(q.rows[0].created_by,'00000000-0000-0000-0000-000000000001');
 await db.exec(`update public.public_requests set assigned_to='00000000-0000-0000-0000-000000000003'`);
 await assert.rejects(db.exec(`insert into public.central_quotes(id,organization_id,created_by,public_request_id,parent_quote_id) values ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001')`),/no coincide/);
 } finally { await db.close(); }
});

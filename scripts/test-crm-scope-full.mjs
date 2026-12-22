import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const root = path.dirname(fileURLToPath(import.meta.url));
const migrationFolder = path.join(root, '../supabase/migrations');
const migrationFile = fs.readdirSync(migrationFolder).find((name) => /^\d+_crm_follow_up_workspace\.sql$/.test(name));
assert.ok(migrationFile, 'CRM migration is present');
const migration = fs.readFileSync(path.join(migrationFolder, migrationFile), 'utf8');
const organizationId = '10000000-0000-0000-0000-000000000001';
const adviserId = '10000000-0000-0000-0000-000000000002';
const teammateId = '10000000-0000-0000-0000-000000000003';

async function createTestDatabase() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create table public.organizations(id uuid primary key, slug text unique);
    create table public.profiles(user_id uuid primary key, full_name text not null default '', email text);
    create table public.organization_memberships(organization_id uuid, user_id uuid, role text, active boolean default true, branch_id uuid, profile_id uuid);
    create table public.customers(
      id uuid primary key default gen_random_uuid(), organization_id uuid, full_name text not null,
      phone text not null default '', email text not null default '', notes text not null default '',
      preferences jsonb not null default '{}', tags text[] not null default '{}', created_by uuid,
      created_at timestamptz not null default now()
    );
    create table public.public_requests(
      id uuid primary key default gen_random_uuid(), request_type text not null default 'contact',
      name text not null, phone text not null default '', email text not null default '', service text not null default '',
      company text not null default '', message text not null default '', quote_data jsonb not null default '{}', status text not null default 'new',
      assigned_to uuid, created_by uuid, customer_id uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
    );
    create table public.central_quotes(
      id uuid primary key default gen_random_uuid(), organization_id uuid, quote_code text not null,
      customer_id uuid, customer_name text not null default '', customer_phone text not null default '', items jsonb not null default '[]',
      total_normal numeric, total_installation numeric, total_corporate numeric, chosen_tier text, selected_total numeric,
      price_confirmed boolean not null default false, notes text not null default '', client_brief_html text not null default '',
      created_by uuid, status text not null default 'draft', created_at timestamptz not null default now(), public_request_id uuid
    );
    create table public.central_quote_events(id uuid primary key default gen_random_uuid(),organization_id uuid,quote_id uuid,to_status text,created_by uuid);
    create schema app_private;
    create function app_private.has_visualcorp_access(p_org uuid,p_module text,p_action text,p_branch uuid default null)
      returns boolean language sql stable security definer as $$
        select auth.uid() is not null and exists (
          select 1 from public.organization_memberships m where m.organization_id=p_org and m.user_id=auth.uid() and m.active and (p_branch is null or m.branch_id is null or m.branch_id=p_branch)
        ) and (p_action='view' or current_setting('test.crm_edit',true)='true')
      $$;
    alter table public.public_requests enable row level security;
    create policy public_requests_anon_add on public.public_requests for insert to anon
      with check(status='new' and assigned_to is null and created_by is null);
    grant insert (request_type,name,phone,email,company,service,message,quote_data) on public.public_requests to anon;
    grant select,update on public.public_requests to authenticated;
    grant select on public.organizations to authenticated;
    insert into public.organizations(id,slug) values('${organizationId}','visual-corp');
    insert into auth.users(id) values('${adviserId}'),('${teammateId}');
    insert into public.profiles(user_id,full_name,email) values
      ('${adviserId}','Asesora de prueba','asesora@example.test'),('${teammateId}','Equipo de prueba','equipo@example.test');
    insert into public.organization_memberships(organization_id,user_id,role) values
      ('${organizationId}','${adviserId}','advisor'),('${organizationId}','${teammateId}','advisor');
  `);
  await db.exec(migration);
  await db.exec(`create table public.branches(id uuid,organization_id uuid,name text,active boolean default true,unique(id,organization_id));

    create table public.access_profiles(id uuid,organization_id uuid,profile_key text,active boolean);
    create table public.access_profile_permissions(profile_id uuid,module_key text,action_key text,enabled boolean);
    insert into public.access_profiles values ('30000000-0000-0000-0000-000000000001','${organizationId}','advisor',true);
    insert into public.access_profile_permissions values ('30000000-0000-0000-0000-000000000001','crm','view',true);
    create table public.sales(id uuid,organization_id uuid,central_quote_id uuid,branch_id uuid,status text);
    grant insert on public.public_requests to authenticated;
    create policy vc_access_member on public.public_requests for all to authenticated using (true) with check (true);
    create policy vc_access_select on public.public_requests for select to authenticated using (true);
    insert into public.branches values ('20000000-0000-0000-0000-000000000001','${organizationId}','A',true),('20000000-0000-0000-0000-000000000002','${organizationId}','B',true);`);
  await db.exec(fs.readFileSync(path.join(migrationFolder,'20261222130000_crm_reconciliation.sql'),'utf8'));
  await db.exec(fs.readFileSync(path.join(migrationFolder,'20261222160000_crm_scope.sql'),'utf8'));
  return db;
}

async function setUser(db, userId, canEdit) {
  await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('test.crm_edit',$2,false)", [userId, canEdit ? 'true' : 'false']);
}

test('complete CRM scope migration preserves public intake and scopes inbox', async()=>{
 const db=await createTestDatabase();
 await db.exec(`set role anon; insert into public.public_requests(name) values ('Public'); reset role;`);
 await setUser(db,adviserId,true);
 await db.exec('set role authenticated');
 const result=await db.query(`select public.get_visualcorp_crm_inbox(p_branch=>'unassigned') data`);
 assert.equal(result.rows[0].data.total,1);
 assert.equal(result.rows[0].data.items[0].branch_id,null);
 assert.equal(result.rows[0].data.branches.length,2);
 await db.exec('reset role');
 await db.query(`update organization_memberships set branch_id='20000000-0000-0000-0000-000000000001' where user_id=$1`,[adviserId]);
 await db.exec('set role authenticated');
 const id=result.rows[0].data.items[0].id;
 await assert.rejects(db.query(`select public.assign_visualcorp_request_branch($1,'20000000-0000-0000-0000-000000000002')`,[id]),/Sucursal no disponible/);
 await db.query(`select public.assign_visualcorp_request_branch($1,'20000000-0000-0000-0000-000000000001')`,[id]);
 const scoped=await db.query(`select public.get_visualcorp_crm_inbox(p_branch=>'20000000-0000-0000-0000-000000000001') data`);
 assert.equal(scoped.rows[0].data.total,1);
 assert.equal(scoped.rows[0].data.branches.length,1);
 await assert.rejects(db.query(`insert into public.public_requests(name,organization_id,branch_id) values('bad','${organizationId}','20000000-0000-0000-0000-000000000002')`),/row-level security/);
 await db.close();
});

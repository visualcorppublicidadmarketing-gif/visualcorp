import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const db = new PGlite()
const migration = prefix => readFileSync('supabase/migrations/'+readdirSync('supabase/migrations').find(f=>f.startsWith(prefix)), 'utf8')
const owner='00000000-0000-0000-0000-000000000001'
const actor='00000000-0000-0000-0000-000000000002'
const org='00000000-0000-0000-0000-000000000003'
const email=migration('20261228161433').match(/'([^']+@gmail.com)'/)[1]
const scalar=async sql=>(await db.query(sql)).rows[0].answer
const login=id=>db.exec(`set test.uid='${id}'`)
try {
  await db.exec(`
    create role authenticated;
    create role anon;
    create schema auth;
    create schema app_private;
    create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,deleted_at timestamptz,last_sign_in_at timestamptz);
    insert into auth.users values ('${owner}','${email}',now(),null,now()),('${actor}','karen@example.com',now(),null,now());
    create table public.organizations(id uuid,slug text);
    insert into public.organizations values ('${org}','visual-corp');
    create function app_private.has_visualcorp_access(uuid,text,text,uuid default null) returns boolean language sql as $$select true$$;
    create function app_private.has_visualcorp_access_orgwide(uuid,text,text) returns boolean language sql as $$select true$$;
    create function app_private.has_org_role(uuid,uuid,text[]) returns boolean language sql as $$select true$$;
    create table public.organization_memberships(id uuid,user_id uuid,role text,profile_id uuid,active boolean,created_at timestamptz,organization_id uuid,branch_id uuid);
    insert into public.organization_memberships select id,id,'advisor',null,true,now(),'${org}',null from auth.users;
    create table public.profiles(user_id uuid,full_name text,email text);
    create table public.access_profiles(id uuid,organization_id uuid,name text,profile_key text);
    create table public.branches(id uuid,organization_id uuid,name text,code text);
    create table public.sales(id serial,organization_id uuid,created_by uuid,advisor_id uuid,branch_id uuid);
    create table public.central_quotes(organization_id uuid,created_by uuid,advisor_id uuid);
    grant insert,select on public.sales,public.central_quotes to authenticated;
    grant usage on sequence public.sales_id_seq to authenticated;
  `)
  await db.exec(migration('20261228161433'))
  await db.exec(migration('20261228161441'))
  await db.exec('set role authenticated')
  await login(owner)
  const link=state=>db.exec(`select public.set_directory_delegate('${actor}',${state})`)
  const hide=state=>db.exec(`select public.set_directory_hidden('${actor}',${state})`)
  await assert.rejects(db.exec(`select public.set_directory_delegate('${owner}',true)`),{code:'42501'})
  await assert.rejects(db.exec(`select public.set_directory_delegate('${org}',true)`),{code:'22023'})
  await link(true)
  await link(true)
  await hide(true)
  assert.deepEqual(await scalar('select public.directory_delegates() answer'),[actor])
  await login(actor)
  await assert.rejects(link(false),{code:'42501'})
  await assert.rejects(hide(false),{code:'42501'})
  assert.equal(await scalar('select public.directory_delegates() answer'),null)
  assert.equal(await scalar('select count(*)::int answer from public.list_visualcorp_team_members()'),1)
  assert.equal(await scalar("select public.my_sales_advisor()->>'email' answer"),email)
  const sale=()=>db.exec(`insert into public.sales(organization_id,created_by,advisor_id) values('${org}','${actor}','${actor}')`)
  await assert.rejects(db.exec(`insert into public.sales(organization_id,created_by,advisor_id) values('${org}','${owner}','${actor}')`),{code:'42501'})
  await sale()
  await db.exec(`insert into public.central_quotes values('${org}','${actor}','${actor}')`)
  assert.equal(await scalar('select advisor_id answer from public.central_quotes'),owner)
  await login(owner)
  await hide(false)
  await login(actor)
  assert.equal(await scalar('select count(*)::int answer from public.list_visualcorp_team_members()'),2)
  assert.equal(await scalar("select public.my_sales_advisor()->>'id' answer"),owner)
  await login(owner)
  await link(false)
  await login(actor)
  assert.equal(await scalar('select public.my_sales_advisor() answer'),null)
  await sale()
  assert.deepEqual((await db.query('select advisor_id,created_by from public.sales order by id')).rows,
    [{advisor_id:owner,created_by:actor},{advisor_id:actor,created_by:actor}])
  console.log('OK: control exclusivo, directorio, firma, cotización, ventas, historial y desvinculación')
} finally {
  await db.close()
}

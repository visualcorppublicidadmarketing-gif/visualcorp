import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIG_VIS = fs.readFileSync(
  path.join(__dirname, '../supabase/migrations/20261228161433_directory_visibility.sql'),
  'utf8',
);
const MIG_DELEGATES = fs.readFileSync(
  path.join(__dirname, '../supabase/migrations/20261229100000_customizable_directory_delegates.sql'),
  'utf8',
);

const orgId = '00000000-0000-0000-0000-000000000001';
const ownerId = '00000000-0000-0000-0000-000000000010';
const operatorId = '00000000-0000-0000-0000-000000000020';
const advisorId = '00000000-0000-0000-0000-000000000030';
const unverifiedId = '00000000-0000-0000-0000-000000000040';
const viewerId = '00000000-0000-0000-0000-000000000050';

async function bootDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create schema app_private;
    create table auth.users (
      id uuid primary key, email text, email_confirmed_at timestamptz, deleted_at timestamptz,
      raw_user_meta_data jsonb default '{}'::jsonb, raw_app_meta_data jsonb default '{}'::jsonb,
      created_at timestamptz default now(), last_sign_in_at timestamptz
    );
    create table auth.identities (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null references auth.users(id) on delete cascade,
      provider text not null
    );
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    create table public.organizations (id uuid primary key, slug text unique not null, name text not null);
    create table public.profiles (user_id uuid primary key references auth.users(id) on delete cascade, full_name text, email text);
    create table public.access_profiles (
      id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
      profile_key text not null, name text not null, base_role text not null, active boolean not null default true
    );
    create table public.organization_memberships (
      id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
      branch_id uuid, user_id uuid not null references auth.users(id) on delete cascade,
      role text not null, active boolean not null default true, created_at timestamptz default now(),
      profile_id uuid references public.access_profiles(id)
    );
    create table public.personnel_records (
      id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id) on delete cascade,
      full_name text, email text
    );
    create table public.personnel_account_links (
      organization_id uuid not null, user_id uuid not null, personnel_id uuid not null
    );
    create table public.organization_access_requests (
      id uuid primary key default gen_random_uuid(), organization_id uuid not null, user_id uuid not null,
      email text, full_name text, avatar_url text, status text, requested_at timestamptz, last_seen_at timestamptz, request_count int
    );
    create table public.organization_access_invitations (
      id uuid primary key default gen_random_uuid(), organization_id uuid not null, invited_email text,
      profile_id uuid, status text, created_at timestamptz, expires_at timestamptz
    );
    create or replace function app_private.has_org_role(p_org uuid, p_branch uuid, p_roles text[]) returns boolean language sql stable security definer as $$
      select exists(select 1 from public.organization_memberships where organization_id = p_org and user_id = auth.uid() and active and role = any(p_roles));
    $$;
    create table public.branches (
      id uuid primary key default gen_random_uuid(), organization_id uuid, code text, name text, active boolean default true
    );
    create or replace function app_private.has_visualcorp_access(p_org uuid, p_mod text, p_act text, p_branch uuid default null) returns boolean language sql stable security definer as $$
      select exists(select 1 from public.organization_memberships where organization_id = p_org and user_id = auth.uid() and active and role = 'owner')
        or (p_mod = 'team' and p_act = 'view' and exists(select 1 from public.organization_memberships where organization_id = p_org and user_id = auth.uid() and active));
    $$;
    create or replace function app_private.has_visualcorp_access_orgwide(p_org uuid, p_mod text, p_act text) returns boolean language sql stable security definer as $$
      select app_private.has_visualcorp_access(p_org, p_mod, p_act, null);
    $$;

    create table app_private.directory_delegates (
      user_id uuid primary key references auth.users(id) on delete cascade,
      advisor_id uuid not null references auth.users(id) on delete cascade,
      linked_at timestamptz not null default now(),
      check (user_id <> advisor_id)
    );

    insert into public.organizations(id, slug, name) values ('${orgId}', 'visual-corp', 'Visual Corp');
    insert into auth.users(id, email, email_confirmed_at, last_sign_in_at) values
      ('${ownerId}', 'estebanico10@gmail.com', now(), now()),
      ('${operatorId}', 'operador@visualcorp.com', now(), now()),
      ('${advisorId}', 'asesor@visualcorp.com', now(), now()),
      ('${unverifiedId}', 'pendiente@visualcorp.com', null, null),
      ('${viewerId}', 'bodega@visualcorp.com', now(), now());
    insert into public.profiles(user_id, full_name, email) values
      ('${ownerId}', 'Esteban Nicola', 'estebanico10@gmail.com'),
      ('${operatorId}', 'Operador Caja', 'operador@visualcorp.com'),
      ('${advisorId}', 'Carla Gómez', 'asesor@visualcorp.com'),
      ('${viewerId}', 'Luis Bodega', 'bodega@visualcorp.com');
    insert into public.organization_memberships(organization_id, user_id, role, active) values
      ('${orgId}', '${ownerId}', 'owner', true),
      ('${orgId}', '${operatorId}', 'advisor', true),
      ('${orgId}', '${advisorId}', 'advisor', true),
      ('${orgId}', '${viewerId}', 'workshop', true);
  `);

  await db.exec(MIG_VIS);
  await db.exec(MIG_DELEGATES);
  return db;
}

const setActor = (db, id) => db.exec(`set request.jwt.claim.sub = '${id || ''}';`);

test('customizable directory visibility and email delegates', async () => {
  const db = await bootDb();

  // Controller can hide and unhide an account; non-controller cannot see it
  await setActor(db, ownerId);
  await db.query(`select public.set_directory_hidden('${operatorId}', true)`);
  const vis = await db.query(`select public.directory_visibility() as hidden`);
  assert.deepEqual(vis.rows[0].hidden, [operatorId]);

  await setActor(db, advisorId);
  const memberList = await db.query(`select user_id from public.list_visualcorp_team_members()`);
  assert.equal(memberList.rows.some((r) => r.user_id === operatorId), false);
  await assert.rejects(
    () => db.query(`select public.set_directory_delegate_target('${operatorId}', 'asesor@visualcorp.com', null, null)`),
    /Solo el titular/,
  );

  // Controller links operator to ANY active verified advisor (not only themselves) with custom name & contact email
  await setActor(db, ownerId);
  const linked = await db.query(
    `select public.set_directory_delegate_target('${operatorId}', 'asesor@visualcorp.com', 'Carla Ventas', 'ventas@visualcorp.com') as res`,
  );
  assert.equal(linked.rows[0].res.linked, true);
  assert.equal(linked.rows[0].res.advisor_email, 'asesor@visualcorp.com');
  assert.equal(linked.rows[0].res.display_name, 'Carla Ventas');
  assert.equal(linked.rows[0].res.contact_email, 'ventas@visualcorp.com');

  const listDel = await db.query(`select * from public.list_directory_delegates()`);
  assert.equal(listDel.rows.length, 1);
  assert.equal(listDel.rows[0].user_id, operatorId);
  assert.equal(listDel.rows[0].advisor_email, 'asesor@visualcorp.com');
  assert.equal(listDel.rows[0].display_name, 'Carla Ventas');
  assert.equal(listDel.rows[0].contact_email, 'ventas@visualcorp.com');

  // Operator calls my_sales_advisor() and receives customized name and contact email
  await setActor(db, operatorId);
  const myAdv = await db.query(`select public.my_sales_advisor() as adv`);
  assert.equal(myAdv.rows[0].adv.id, advisorId);
  assert.equal(myAdv.rows[0].adv.full_name, 'Carla Ventas');
  assert.equal(myAdv.rows[0].adv.email, 'ventas@visualcorp.com');

  // Updating without custom display_name/contact_email falls back to profile name & auth email
  await setActor(db, ownerId);
  await db.query(`select public.set_directory_delegate_target('${operatorId}', 'asesor@visualcorp.com', null, null)`);
  await setActor(db, operatorId);
  const fallbackAdv = await db.query(`select public.my_sales_advisor() as adv`);
  assert.equal(fallbackAdv.rows[0].adv.full_name, 'Carla Gómez');
  assert.equal(fallbackAdv.rows[0].adv.email, 'asesor@visualcorp.com');

  // Validation rejections
  await setActor(db, ownerId);
  await assert.rejects(
    () => db.query(`select public.set_directory_delegate_target('${operatorId}', 'noexiste@visualcorp.com', null, null)`),
    /No encontramos una cuenta verificada/,
  );
  await assert.rejects(
    () => db.query(`select public.set_directory_delegate_target('${operatorId}', 'pendiente@visualcorp.com', null, null)`),
    /No encontramos una cuenta verificada/,
  );
  await assert.rejects(
    () => db.query(`select public.set_directory_delegate_target('${operatorId}', 'operador@visualcorp.com', null, null)`),
    /consigo misma/,
  );
  await assert.rejects(
    () => db.query(`select public.set_directory_delegate_target('${operatorId}', 'bodega@visualcorp.com', null, null)`),
    /asesor o administrador activo/,
  );
  await assert.rejects(
    () => db.query(`select public.set_directory_delegate_target('${operatorId}', 'asesor@visualcorp.com', null, 'correo-invalido')`),
    /correo de contacto válido/,
  );

  // Unlink clears row cleanly
  const unlinked = await db.query(`select public.set_directory_delegate_target('${operatorId}', null, null, null) as res`);
  assert.equal(unlinked.rows[0].res.linked, false);
  const emptyList = await db.query(`select * from public.list_directory_delegates()`);
  assert.equal(emptyList.rows.length, 0);
});

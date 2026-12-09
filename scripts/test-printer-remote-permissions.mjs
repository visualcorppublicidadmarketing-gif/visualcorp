import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import {
  permissionModules,
  specialPermissionActions,
  permissionDependencies,
  applyPermissionMatrixChange,
} from '../src/auth/accessCatalog.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const readFile = (relPath) => fs.readFileSync(path.join(rootDir, relPath), 'utf8');

const MIG_PRINTER_REMOTE = readFile('supabase/migrations/20261203190000_printer_remote_granular_permissions.sql');
const NAVIGATION_SRC = readFile('src/app/navigation.ts');
const WORKSPACE_SRC = readFile('src/pages/operations/PrinterFleetWorkspace.tsx');
const TEAM_ACCESS_SRC = readFile('src/components/TeamAccess.tsx');

const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('accessCatalog registers printer_remote module, manage action, and prerequisite dependencies', () => {
  assert.ok(
    permissionModules.some(([key, label]) => key === 'printer_remote' && label === 'Control de impresión'),
    'permissionModules must include printer_remote',
  );
  assert.ok(
    specialPermissionActions.some(
      (item) =>
        item.module === 'printer_remote' &&
        item.action === 'manage' &&
        item.label === 'Calibrar y gestionar flota/QR',
    ),
    'specialPermissionActions must include printer_remote.manage',
  );
  assert.deepEqual(permissionDependencies['printer_remote.edit'], ['printer_remote.view']);
  assert.deepEqual(permissionDependencies['printer_remote.manage'], ['printer_remote.view', 'printer_remote.edit']);

  // Enabling manage turns on view and edit automatically
  let matrix = applyPermissionMatrixChange({}, 'printer_remote.manage', true);
  assert.equal(matrix['printer_remote.view'], true);
  assert.equal(matrix['printer_remote.edit'], true);
  assert.equal(matrix['printer_remote.manage'], true);

  // Disabling edit turns off manage automatically
  matrix = applyPermissionMatrixChange(matrix, 'printer_remote.edit', false);
  assert.equal(matrix['printer_remote.view'], true);
  assert.equal(matrix['printer_remote.edit'], false);
  assert.equal(matrix['printer_remote.manage'], false);

  // Enabling edit turns on view automatically, and disabling view turns off edit & manage
  matrix = applyPermissionMatrixChange({}, 'printer_remote.edit', true);
  assert.equal(matrix['printer_remote.view'], true);
  assert.equal(matrix['printer_remote.edit'], true);
  matrix = applyPermissionMatrixChange({ ...matrix, 'printer_remote.manage': true }, 'printer_remote.view', false);
  assert.equal(matrix['printer_remote.view'], false);
  assert.equal(matrix['printer_remote.edit'], false);
  assert.equal(matrix['printer_remote.manage'], false);
});

test('navigation.ts protects /operaciones/herramientas/control-impresora with module printer_remote', () => {
  assert.match(
    NAVIGATION_SRC,
    /to:\s*'\/operaciones\/herramientas\/control-impresora'[^}]*module:\s*'printer_remote'/,
  );
  assert.match(
    NAVIGATION_SRC,
    /\['\/operaciones\/herramientas\/control-impresora\/',\s*'printer_remote'\]/,
  );
  assert.doesNotMatch(
    NAVIGATION_SRC,
    /to:\s*'\/operaciones\/herramientas\/control-impresora'[^}]*module:\s*'workshop'/,
  );
  assert.doesNotMatch(
    NAVIGATION_SRC,
    /\['\/operaciones\/herramientas\/control-impresora\/',\s*'workshop'\]/,
  );
});

test('PrinterFleetWorkspace.tsx eliminates role/scope.role bypasses and strictly separates view/edit/manage', () => {
  assert.doesNotMatch(WORKSPACE_SRC, /\broles\.some\b/);
  assert.doesNotMatch(WORKSPACE_SRC, /\bbranchScopes\b/);
  assert.doesNotMatch(WORKSPACE_SRC, /\bscope\.role\b/);
  assert.doesNotMatch(WORKSPACE_SRC, /const elevated\b/);

  assert.match(WORKSPACE_SRC, /hasPermission\(\s*'printer_remote'\s*,\s*'view'\s*,\s*targetBranchId\s*\)/);
  assert.match(WORKSPACE_SRC, /hasPermission\(\s*'printer_remote'\s*,\s*'manage'\s*,\s*targetBranchId\s*\)/);
  assert.match(WORKSPACE_SRC, /hasPermission\(\s*'printer_remote'\s*,\s*'edit'\s*,\s*branchId\s*\)/);

  // canManageApproveBranch delegates to canManageBranch(approveBranchId) -> manage permission
  assert.match(WORKSPACE_SRC, /const canManageApproveBranch = useMemo\(\s*\(\) => canManageBranch\(approveBranchId\)/);
});

test('TeamAccess.tsx aligns role presets with printer_remote', () => {
  assert.match(TEAM_ACCESS_SRC, /id:\s*'printer_operator'[\s\S]*?'printer_remote\.view'[\s\S]*?'printer_remote\.edit'/);
  const impresorBlock = TEAM_ACCESS_SRC.match(/id:\s*'printer_operator'[\s\S]*?\n  \},/)?.[0] || '';
  assert.ok(impresorBlock, 'printer_operator preset should exist');
  assert.doesNotMatch(impresorBlock, /'printer_remote\.manage'/);

  for (const presetId of ['workshop_lead', 'branch_supervisor', 'hr_finance_admin']) {
    const block = TEAM_ACCESS_SRC.match(new RegExp(`id:\\s*'${presetId}'[\\s\\S]*?\\n  \\},`))?.[0] || '';
    assert.ok(block, `${presetId} preset should exist`);
    assert.match(block, /'printer_remote\.view'/);
    assert.match(block, /'printer_remote\.edit'/);
    assert.match(block, /'printer_remote\.manage'/);
  }
});

test('migration SQL preserves design_groups and enforces checks, owner grants, no role bypasses, and active profile check', () => {
  assert.match(MIG_PRINTER_REMOTE, /access_profile_permissions_module_key_check[\s\S]*'printer_remote'/);
  assert.match(MIG_PRINTER_REMOTE, /access_profile_permissions_action_key_check[\s\S]*'manage'/);
  assert.match(MIG_PRINTER_REMOTE, /v_owner_permissions[\s\S]*'printer_remote',\s*jsonb_build_object\('view',\s*true,\s*'edit',\s*true,\s*'manage',\s*true\)/);
  assert.match(MIG_PRINTER_REMOTE, /'design_groups'/);
  assert.doesNotMatch(
    MIG_PRINTER_REMOTE,
    /has_org_role\([^)]*array\[[^\]]*(?:'admin'|'manager'|'production')/i,
  );
  assert.match(MIG_PRINTER_REMOTE, /p\.active\s*=\s*true/i);
  assert.match(MIG_PRINTER_REMOTE, /m\.profile_id\s+is\s+null/i);
});

test('PGlite integration: migration idempotency, granular permissions, no role bypass, get_my_visualcorp_access, save_visualcorp_access_profile, and record_my_access_request', async () => {
  const db = new PGlite();
  try {
    const [
      orgId,
      branchA,
      branchB,
      ownerUser,
      impresorUser,
      designerUser,
      managerBypassTestUser,
      adminCustomNoPrinterUser,
      coordinatorUser,
      branchLeadUser,
      gerenciaUser,
      adminSeedUser,
      viewerOnlyUser,
      advisorUser,
      inventoryUser,
      deactivatedProfileUser,
      nullProfileUser,
      ownerProfile,
      adminProfile,
      gerenciaProfile,
      coordinadorTallerProfile,
      encargadoLocalProfile,
      impresorProfile,
      disenadorProfile,
      asesorasProfile,
      inventarioProfile,
      managerNoPrinterProfile,
      adminNoPrinterProfile,
      viewerOnlyProfile,
      deactivatedProfile,
      designGroupId,
    ] = Array.from({ length: 31 }, (_, idx) => uid(idx + 1));

    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create schema app_private;
      grant usage on schema public, auth, app_private to authenticated;

      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
      $$;
      grant execute on function auth.uid() to authenticated;

      create table auth.users (
        id uuid primary key,
        email text,
        email_confirmed_at timestamptz default now(),
        raw_user_meta_data jsonb default '{}'::jsonb,
        raw_app_meta_data jsonb default '{"provider":"google"}'::jsonb,
        created_at timestamptz default now(),
        last_sign_in_at timestamptz default now()
      );

      create table public.organizations (
        id uuid primary key default gen_random_uuid(),
        slug text unique not null,
        name text not null
      );

      create table public.branches (
        id uuid primary key default gen_random_uuid(),
        organization_id uuid not null references public.organizations(id) on delete cascade,
        code text not null,
        name text not null,
        active boolean not null default true,
        unique (id, organization_id)
      );

      create table public.profiles (
        user_id uuid primary key references auth.users(id) on delete cascade,
        full_name text not null default '',
        email text
      );

      create table public.access_profiles (
        id uuid primary key default gen_random_uuid(),
        organization_id uuid not null references public.organizations(id) on delete cascade,
        profile_key text not null,
        name text not null,
        description text not null default '',
        base_role text not null,
        is_system boolean not null default false,
        active boolean not null default true,
        created_by uuid references auth.users(id),
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (id, organization_id),
        unique (organization_id, profile_key)
      );

      create table public.access_profile_permissions (
        profile_id uuid not null references public.access_profiles(id) on delete cascade,
        module_key text not null,
        action_key text not null,
        enabled boolean not null default false,
        updated_at timestamptz not null default now(),
        primary key (profile_id, module_key, action_key),
        constraint access_profile_permissions_module_key_check check (
          module_key in ('dashboard','website','crm','sales','quotes','inventory','inventory_costs','purchases','workshop','marketing','team','catalog_admin','backup','cash','finance','personnel','team_schedule')
        ),
        constraint access_profile_permissions_action_key_check check (
          action_key in ('view','edit','manage_members','manage_profiles','manage_owner','view_costs','edit_costs','edit_prices','approve_purchase','cancel_purchase','receive_purchase','settle_refund','publish_content','delete_records','manage_cash','view_compensation','edit_compensation','manage_finance','approve_content','manage_suggestions')
        )
      );

      create table public.organization_memberships (
        id uuid primary key default gen_random_uuid(),
        organization_id uuid not null references public.organizations(id) on delete cascade,
        branch_id uuid,
        user_id uuid not null references auth.users(id) on delete cascade,
        role text not null,
        active boolean not null default true,
        profile_id uuid references public.access_profiles(id),
        created_at timestamptz not null default now()
      );

      create table public.access_audit_log (
        id bigint generated always as identity primary key,
        organization_id uuid not null,
        actor_user_id uuid not null,
        target_user_id uuid,
        profile_id uuid,
        event_key text not null,
        details jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now()
      );

      create table public.organization_access_requests (
        id uuid primary key default gen_random_uuid(),
        organization_id uuid not null references public.organizations(id) on delete cascade,
        user_id uuid not null references auth.users(id) on delete cascade,
        email text not null,
        full_name text,
        avatar_url text,
        status text not null default 'pending',
        request_count int not null default 1,
        requested_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now(),
        resolved_by uuid,
        resolved_at timestamptz
      );

      create table public.design_workgroups (
        id uuid primary key default gen_random_uuid(),
        organization_id uuid not null,
        branch_id uuid not null,
        name text not null,
        active boolean not null default true
      );

      create table public.design_workgroup_members (
        group_id uuid not null,
        user_id uuid not null,
        member_role text not null,
        organization_id uuid not null,
        branch_id uuid not null,
        primary key (group_id, user_id, member_role)
      );

      create function app_private.is_work_access_open(p_org uuid, p_user uuid)
      returns boolean language sql stable as $$ select true $$;

      create function app_private.has_org_role(p_org uuid, p_branch uuid default null, p_roles text[] default null)
      returns boolean language sql stable security definer set search_path = '' as $$
        select exists (
          select 1 from public.organization_memberships m
          where m.organization_id = p_org and m.user_id = auth.uid() and m.active
            and (p_branch is null or m.branch_id is null or m.branch_id = p_branch)
            and (p_roles is null or m.role = any(p_roles))
        );
      $$;

      create function app_private.design_group_roles(p_group uuid, p_user uuid)
      returns text[] language sql stable security definer set search_path = '' as $$
        select coalesce(array_agg(distinct gm.member_role), array[]::text[])
        from public.design_workgroup_members gm
        join public.design_workgroups g on g.id = gm.group_id and g.active
        join public.organization_memberships m on m.organization_id = g.organization_id
          and (m.branch_id is null or m.branch_id = g.branch_id) and m.user_id = gm.user_id and m.active
        join public.access_profiles p on p.id = m.profile_id and p.organization_id = m.organization_id and p.active
        where gm.group_id = p_group and gm.user_id = p_user and (
          (gm.member_role = 'advisor' and p.profile_key = 'asesoras') or
          (gm.member_role = 'designer' and p.profile_key = 'disenador_grafico')
        );
      $$;

      create function app_private.has_visualcorp_access(p_org uuid, p_module text, p_action text, p_branch uuid default null)
      returns boolean language sql stable security definer set search_path = '' as $$
        select exists (
          select 1 from public.organization_memberships m
          join public.access_profiles p on p.id = coalesce(m.profile_id, (
            select legacy.id from public.access_profiles legacy
            where legacy.organization_id = m.organization_id and legacy.profile_key = case m.role
              when 'manager' then 'gerencia'
              when 'advisor' then 'asesoras'
              when 'warehouse' then 'inventario'
              when 'production' then 'personal_taller'
              else m.role
            end limit 1
          )) and p.organization_id = m.organization_id
          left join public.access_profile_permissions permission
            on permission.profile_id = p.id and permission.module_key = p_module
            and permission.action_key = p_action and permission.enabled
          where m.organization_id = p_org and m.user_id = auth.uid() and m.active and p.active
            and (p_branch is null or m.branch_id is null or m.branch_id = p_branch)
            and (permission.profile_id is not null or (m.role = 'owner' and p_module not in ('inventory','inventory_costs','catalog_admin'))
              or (p_action = 'view' and p_module not in ('inventory','inventory_costs','catalog_admin') and exists(
                select 1 from public.access_profile_permissions ep
                where ep.profile_id = p.id and ep.module_key = p_module and ep.action_key = 'edit' and ep.enabled
              )))
        );
      $$;

      create function app_private.has_visualcorp_access_orgwide(p_org uuid, p_module text, p_action text)
      returns boolean language sql stable security definer set search_path = '' as $$
        select exists (
          select 1 from public.organization_memberships m
          join public.access_profiles p on p.id = coalesce(m.profile_id, (
            select legacy.id from public.access_profiles legacy
            where legacy.organization_id = m.organization_id and legacy.profile_key = case m.role
              when 'manager' then 'gerencia'
              when 'advisor' then 'asesoras'
              when 'warehouse' then 'inventario'
              when 'production' then 'personal_taller'
              else m.role
            end limit 1
          )) and p.organization_id = m.organization_id
          left join public.access_profile_permissions permission
            on permission.profile_id = p.id and permission.module_key = p_module
            and permission.action_key = p_action and permission.enabled
          where m.organization_id = p_org and m.user_id = auth.uid() and m.active and m.branch_id is null and p.active
            and (permission.profile_id is not null or (m.role = 'owner' and p_module not in ('inventory','inventory_costs','catalog_admin'))
              or (p_action = 'view' and p_module not in ('inventory','inventory_costs','catalog_admin') and exists(
                select 1 from public.access_profile_permissions ep
                where ep.profile_id = p.id and ep.module_key = p_module and ep.action_key = 'edit' and ep.enabled
              )))
        );
      $$;

      create function app_private.get_my_visualcorp_access_base()
      returns jsonb language plpgsql stable security definer set search_path = '' as $$
      begin
        return '{}'::jsonb;
      end;
      $$;

      insert into public.organizations (id, slug, name) values ('${orgId}', 'visual-corp', 'Visual Corp');
      insert into public.branches (id, organization_id, code, name, active) values
        ('${branchA}', '${orgId}', 'VIS', 'Matriz', true),
        ('${branchB}', '${orgId}', 'SUR', 'Sur', true);

      insert into auth.users (id, email, raw_user_meta_data) values
        ('${ownerUser}', 'owner@vc.test', '{"full_name":"Owner"}'),
        ('${impresorUser}', 'impresor@vc.test', '{"full_name":"Impresor"}'),
        ('${designerUser}', 'designer@vc.test', '{"full_name":"Designer"}'),
        ('${managerBypassTestUser}', 'mgr-nop@vc.test', '{"full_name":"Mgr No Printer"}'),
        ('${adminCustomNoPrinterUser}', 'adm-nop@vc.test', '{"full_name":"Adm No Printer"}'),
        ('${coordinatorUser}', 'coord@vc.test', '{"full_name":"Coord Taller"}'),
        ('${branchLeadUser}', 'lead@vc.test', '{"full_name":"Encargado Local"}'),
        ('${gerenciaUser}', 'gerencia@vc.test', '{"full_name":"Gerencia"}'),
        ('${adminSeedUser}', 'admin@vc.test', '{"full_name":"Admin"}'),
        ('${viewerOnlyUser}', 'viewer@vc.test', '{"full_name":"Viewer"}'),
        ('${advisorUser}', 'advisor@vc.test', '{"full_name":"Asesora"}'),
        ('${inventoryUser}', 'inv@vc.test', '{"full_name":"Inventario"}'),
        ('${deactivatedProfileUser}', 'deact@vc.test', '{"full_name":"Deactivated"}'),
        ('${nullProfileUser}', 'nullprof@vc.test', '{"full_name":"Legacy Null"}');

      insert into public.access_profiles (id, organization_id, profile_key, name, base_role, is_system, active) values
        ('${ownerProfile}', '${orgId}', 'owner', 'Propietario', 'owner', true, true),
        ('${adminProfile}', '${orgId}', 'admin', 'Admin', 'admin', true, true),
        ('${gerenciaProfile}', '${orgId}', 'gerencia', 'Gerencia', 'manager', true, true),
        ('${coordinadorTallerProfile}', '${orgId}', 'coordinador_taller', 'Coordinador de Taller', 'production', true, true),
        ('${encargadoLocalProfile}', '${orgId}', 'encargado_local', 'Encargado del Local', 'manager', true, true),
        ('${impresorProfile}', '${orgId}', 'impresor', 'Impresor', 'production', true, true),
        ('${disenadorProfile}', '${orgId}', 'disenador_grafico', 'Diseñador Gráfico', 'production', true, true),
        ('${asesorasProfile}', '${orgId}', 'asesoras', 'Asesoras', 'advisor', true, true),
        ('${inventarioProfile}', '${orgId}', 'inventario', 'Inventario', 'warehouse', true, true),
        ('${managerNoPrinterProfile}', '${orgId}', 'mgr_sin_impresora', 'Gerente sin impresora', 'manager', false, true),
        ('${adminNoPrinterProfile}', '${orgId}', 'adm_sin_impresora', 'Admin sin impresora', 'admin', false, true),
        ('${viewerOnlyProfile}', '${orgId}', 'solo_ver_impresora', 'Solo ver impresora', 'production', false, true),
        ('${deactivatedProfile}', '${orgId}', 'perfil_pausado', 'Perfil pausado', 'advisor', false, false);

      insert into public.access_profile_permissions (profile_id, module_key, action_key, enabled) values
        ('${disenadorProfile}', 'workshop', 'view', true),
        ('${disenadorProfile}', 'workshop', 'edit', true),
        ('${asesorasProfile}', 'sales', 'view', true),
        ('${inventarioProfile}', 'inventory', 'view', true),
        ('${adminProfile}', 'team', 'manage_profiles', true),
        ('${gerenciaProfile}', 'team', 'manage_profiles', true),
        ('${managerNoPrinterProfile}', 'team', 'manage_profiles', true),
        ('${managerNoPrinterProfile}', 'workshop', 'view', true),
        ('${adminNoPrinterProfile}', 'workshop', 'view', true);

      insert into public.organization_memberships (organization_id, branch_id, user_id, role, active, profile_id) values
        ('${orgId}', null, '${ownerUser}', 'owner', true, '${ownerProfile}'),
        ('${orgId}', '${branchA}', '${impresorUser}', 'production', true, '${impresorProfile}'),
        ('${orgId}', '${branchA}', '${designerUser}', 'production', true, '${disenadorProfile}'),
        ('${orgId}', null, '${managerBypassTestUser}', 'manager', true, '${managerNoPrinterProfile}'),
        ('${orgId}', null, '${adminCustomNoPrinterUser}', 'admin', true, '${adminNoPrinterProfile}'),
        ('${orgId}', '${branchA}', '${coordinatorUser}', 'production', true, '${coordinadorTallerProfile}'),
        ('${orgId}', '${branchA}', '${branchLeadUser}', 'manager', true, '${encargadoLocalProfile}'),
        ('${orgId}', null, '${gerenciaUser}', 'manager', true, '${gerenciaProfile}'),
        ('${orgId}', null, '${adminSeedUser}', 'admin', true, '${adminProfile}'),
        ('${orgId}', '${branchA}', '${viewerOnlyUser}', 'production', true, '${viewerOnlyProfile}'),
        ('${orgId}', '${branchA}', '${advisorUser}', 'advisor', true, '${asesorasProfile}'),
        ('${orgId}', '${branchA}', '${inventoryUser}', 'warehouse', true, '${inventarioProfile}'),
        ('${orgId}', '${branchA}', '${deactivatedProfileUser}', 'advisor', true, '${deactivatedProfile}'),
        ('${orgId}', '${branchA}', '${nullProfileUser}', 'advisor', true, null);

      insert into public.design_workgroups (id, organization_id, branch_id, name, active) values
        ('${designGroupId}', '${orgId}', '${branchA}', 'Grupo Diseño A', true);
      insert into public.design_workgroup_members (group_id, user_id, member_role, organization_id, branch_id) values
        ('${designGroupId}', '${designerUser}', 'designer', '${orgId}', '${branchA}');
    `);

    // Run migration twice to prove idempotency
    await db.exec(MIG_PRINTER_REMOTE);
    await db.exec(MIG_PRINTER_REMOTE);

    // Grant viewerOnlyProfile only printer_remote.view (after migration expanded CHECK constraints)
    await db.query(
      `insert into public.access_profile_permissions (profile_id, module_key, action_key, enabled)
       values ($1, 'printer_remote', 'view', true)`,
      [viewerOnlyProfile],
    );

    // 1. Verify seeded permissions by profile_key
    const seedRows = (
      await db.query(`
        select p.profile_key, perm.action_key
        from public.access_profiles p
        join public.access_profile_permissions perm on perm.profile_id = p.id
        where perm.module_key = 'printer_remote' and perm.enabled
        order by p.profile_key, perm.action_key
      `)
    ).rows;

    const grantedByKey = {};
    for (const row of seedRows) {
      grantedByKey[row.profile_key] = [...(grantedByKey[row.profile_key] || []), row.action_key];
    }
    assert.deepEqual(grantedByKey.impresor, ['edit', 'view']);
    assert.deepEqual(grantedByKey.admin, ['edit', 'manage', 'view']);
    assert.deepEqual(grantedByKey.gerencia, ['edit', 'manage', 'view']);
    assert.deepEqual(grantedByKey.coordinador_taller, ['edit', 'manage', 'view']);
    assert.deepEqual(grantedByKey.encargado_local, ['edit', 'manage', 'view']);
    assert.equal(grantedByKey.disenador_grafico, undefined);
    assert.equal(grantedByKey.asesoras, undefined);
    assert.equal(grantedByKey.inventario, undefined);

    const checkAccess = async (userId, branchId, action) => {
      await db.exec(`set local role authenticated`);
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId]);
      const res = await db.query(
        `select app_private.has_printer_control_access($1, $2, $3) as allowed`,
        [orgId, branchId, action],
      );
      return res.rows[0].allowed;
    };

    const getAccessPayload = async (userId) => {
      await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId]);
      return (await db.query(`select public.get_my_visualcorp_access() as payload`)).rows[0].payload;
    };

    // 2. Verify has_printer_control_access strictly maps view/control/manage with no role bypass
    assert.equal(await checkAccess(ownerUser, branchA, 'view'), true);
    assert.equal(await checkAccess(ownerUser, branchA, 'control'), true);
    assert.equal(await checkAccess(ownerUser, branchA, 'manage'), true);
    assert.equal(await checkAccess(ownerUser, branchB, 'manage'), true);

    assert.equal(await checkAccess(impresorUser, branchA, 'view'), true);
    assert.equal(await checkAccess(impresorUser, branchA, 'control'), true);
    assert.equal(await checkAccess(impresorUser, branchA, 'manage'), false);
    assert.equal(await checkAccess(impresorUser, branchB, 'view'), false);
    assert.equal(await checkAccess(impresorUser, branchB, 'control'), false);

    assert.equal(await checkAccess(coordinatorUser, branchA, 'view'), true);
    assert.equal(await checkAccess(coordinatorUser, branchA, 'control'), true);
    assert.equal(await checkAccess(coordinatorUser, branchA, 'manage'), true);
    assert.equal(await checkAccess(coordinatorUser, branchB, 'view'), false);

    assert.equal(await checkAccess(branchLeadUser, branchA, 'manage'), true);
    assert.equal(await checkAccess(gerenciaUser, branchB, 'manage'), true);
    assert.equal(await checkAccess(adminSeedUser, branchB, 'manage'), true);

    assert.equal(await checkAccess(viewerOnlyUser, branchA, 'view'), true);
    assert.equal(await checkAccess(viewerOnlyUser, branchA, 'control'), false);
    assert.equal(await checkAccess(viewerOnlyUser, branchA, 'manage'), false);

    // No production, manager, or admin bypass!
    for (const deniedUser of [designerUser, managerBypassTestUser, adminCustomNoPrinterUser, advisorUser, inventoryUser]) {
      assert.equal(await checkAccess(deniedUser, branchA, 'view'), false, `${deniedUser} must not view`);
      assert.equal(await checkAccess(deniedUser, branchA, 'control'), false, `${deniedUser} must not control`);
      assert.equal(await checkAccess(deniedUser, branchA, 'manage'), false, `${deniedUser} must not manage`);
    }

    // 3. Verify get_my_visualcorp_access preserves design_groups and exposes printer_remote for owner & impresor
    const ownerPayload = await getAccessPayload(ownerUser);
    assert.deepEqual(ownerPayload.permissions.printer_remote, { view: true, edit: true, manage: true });
    assert.deepEqual(ownerPayload.branch_scopes[0].permissions.printer_remote, { view: true, edit: true, manage: true });
    assert.equal(ownerPayload.permissions.inventory, undefined, 'PR #461 explicit inventory rule preserved');
    assert.ok(Array.isArray(ownerPayload.design_groups));

    const designerPayload = await getAccessPayload(designerUser);
    assert.equal(designerPayload.design_groups.length, 1);
    assert.equal(designerPayload.design_groups[0].name, 'Grupo Diseño A');
    assert.equal(designerPayload.design_groups[0].role, 'designer');
    assert.equal(designerPayload.permissions.printer_remote, undefined);

    const impresorPayload = await getAccessPayload(impresorUser);
    assert.deepEqual(impresorPayload.permissions.printer_remote, { view: true, edit: true });
    assert.equal(impresorPayload.branch_scopes[0].permissions.printer_remote.manage, undefined);

    // 4. Verify save_visualcorp_access_profile validates printer_remote & manage dependencies
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [ownerUser]);
    await assert.rejects(
      () =>
        db.query(
          `select public.save_visualcorp_access_profile(null, 'bad_manage_only', 'Bad Manage', '', $1::jsonb, 'production')`,
          [JSON.stringify([{ module_key: 'printer_remote', action_key: 'manage', enabled: true }])],
        ),
      /ver y editar en Control de impresión/i,
    );
    await assert.rejects(
      () =>
        db.query(
          `select public.save_visualcorp_access_profile(null, 'bad_manage_module', 'Bad Module', '', $1::jsonb, 'production')`,
          [JSON.stringify([{ module_key: 'workshop', action_key: 'manage', enabled: true }])],
        ),
      /Control de impresión/i,
    );

    const savedProfileId = (
      await db.query(
        `select public.save_visualcorp_access_profile(null, 'custom_printer_lead', 'Líder Impresión', '', $1::jsonb, 'production') as id`,
        [
          JSON.stringify([
            { module_key: 'printer_remote', action_key: 'view', enabled: true },
            { module_key: 'printer_remote', action_key: 'edit', enabled: true },
            { module_key: 'printer_remote', action_key: 'manage', enabled: true },
          ]),
        ],
      )
    ).rows[0].id;
    assert.ok(savedProfileId);

    // Manager without printer_remote cannot delegate printer_remote.manage
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [managerBypassTestUser]);
    await assert.rejects(
      () =>
        db.query(
          `select public.save_visualcorp_access_profile(null, 'mgr_escalate_printer', 'Escalada', '', $1::jsonb, 'production')`,
          [
            JSON.stringify([
              { module_key: 'printer_remote', action_key: 'view', enabled: true },
              { module_key: 'printer_remote', action_key: 'edit', enabled: true },
              { module_key: 'printer_remote', action_key: 'manage', enabled: true },
            ]),
          ],
        ),
      /No puedes conceder el permiso printer_remote/,
    );

    // 5. Verify record_my_access_request checks active profile (or null profile_id)
    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [impresorUser]);
    const activeReq = (await db.query(`select public.record_my_access_request() as res`)).rows[0].res;
    assert.equal(activeReq.status, 'already_has_access');

    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [nullProfileUser]);
    const nullProfReq = (await db.query(`select public.record_my_access_request() as res`)).rows[0].res;
    assert.equal(nullProfReq.status, 'already_has_access');

    await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [deactivatedProfileUser]);
    const deactivatedReq = (await db.query(`select public.record_my_access_request() as res`)).rows[0].res;
    assert.equal(deactivatedReq.status, 'recorded');
  } finally {
    await db.close();
  }
});

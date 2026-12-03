-- Granular permissions for remote printer & workshop fleet control (printer_remote).
-- 1. Expand access_profile_permissions CHECK constraints with 'printer_remote' and 'manage'.
-- 2. Update save_visualcorp_access_profile to accept and validate 'printer_remote' and 'manage'.
-- 3. Update app_private.get_my_visualcorp_access_base() + public.get_my_visualcorp_access()
--    preserving design_groups and PR #461/#463/#465 while exposing printer_remote for owner.
-- 4. Remove role bypasses from app_private.has_printer_control_access and strictly map
--    view -> view, control -> edit, manage -> manage (with owner allowed).
-- 5. Idempotently seed printer_remote permissions for existing built-in profiles.
-- 6. Ensure record_my_access_request requires an active access_profile (or profile_id is null).

alter table public.access_profile_permissions
  drop constraint if exists access_profile_permissions_module_key_check;
alter table public.access_profile_permissions
  add constraint access_profile_permissions_module_key_check
  check (module_key in (
    'dashboard','website','crm','sales','quotes','inventory','inventory_costs',
    'purchases','workshop','marketing','team','catalog_admin','backup','cash',
    'finance','personnel','team_schedule','printer_remote'
  ));

alter table public.access_profile_permissions
  drop constraint if exists access_profile_permissions_action_key_check;
alter table public.access_profile_permissions
  add constraint access_profile_permissions_action_key_check
  check (action_key in (
    'view','edit','manage','manage_members','manage_profiles','manage_owner',
    'view_costs','edit_costs','edit_prices','approve_purchase','cancel_purchase',
    'receive_purchase','settle_refund','publish_content','delete_records',
    'manage_cash','view_compensation','edit_compensation','manage_finance',
    'approve_content','manage_suggestions'
  ));

create or replace function public.save_visualcorp_access_profile(
  p_profile_id uuid,
  p_key text,
  p_name text,
  p_description text,
  p_permissions jsonb,
  p_base_role text default 'advisor'
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_actor uuid := auth.uid();
  v_profile public.access_profiles%rowtype;
  v_key text;
  v_base_role text;
  v_item jsonb;
  v_module text;
  v_action text;
  v_enabled boolean;
  v_owner boolean;
begin
  if v_actor is null then
    raise exception 'Inicia sesión para configurar perfiles.' using errcode = '42501';
  end if;

  select id into v_org from public.organizations where slug = 'visual-corp' limit 1;
  if v_org is null then
    raise exception 'No se encontró la organización.' using errcode = 'P0002';
  end if;

  v_owner := exists (
    select 1
    from public.organization_memberships om
    where om.organization_id = v_org
      and om.user_id = v_actor
      and om.active
      and om.branch_id is null
      and om.role = 'owner'
  );

  if not v_owner and not app_private.has_visualcorp_access_orgwide(v_org, 'team', 'manage_profiles') then
    raise exception 'No tienes permiso para configurar perfiles en toda la organización.' using errcode = '42501';
  end if;

  if jsonb_typeof(p_permissions) <> 'array' then
    raise exception 'La matriz de permisos no tiene un formato válido.';
  end if;

  v_base_role := lower(trim(coalesce(nullif(trim(p_base_role), ''), 'advisor')));
  if v_base_role not in ('owner','admin','manager','advisor','warehouse','production','marketing','website_admin') then
    raise exception 'El rol base del perfil no es válido.' using errcode = '22023';
  end if;

  if not v_owner and v_base_role in ('owner','admin','website_admin') then
    raise exception 'Solo el propietario puede configurar perfiles con rol base owner, admin o website_admin.' using errcode = '42501';
  end if;

  v_key := coalesce(nullif(trim(p_key), ''), trim(both '_' from regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '_', 'g')));
  if v_key !~ '^[a-z0-9_]{2,48}$' or length(trim(coalesce(p_name, ''))) not between 2 and 80 then
    raise exception 'El nombre o identificador del perfil no es válido.';
  end if;

  if p_profile_id is not null then
    select * into v_profile
    from public.access_profiles
    where id = p_profile_id and organization_id = v_org
    for update;

    if not found or v_profile.profile_key = 'owner' or v_profile.base_role = 'owner' then
      raise exception 'El perfil de propietario está reservado.' using errcode = '42501';
    end if;
    if v_profile.profile_key <> v_key then
      raise exception 'El identificador de un perfil existente no se puede cambiar.';
    end if;
    if not v_owner and v_profile.base_role in ('owner','admin','website_admin') then
      raise exception 'Solo el propietario puede modificar perfiles administrativos.' using errcode = '42501';
    end if;
  end if;

  if not v_owner then
    if not exists (
      select 1
      from public.organization_memberships actor_membership
      join public.access_profiles actor_profile
        on actor_profile.id = coalesce(actor_membership.profile_id, (
          select legacy.id
          from public.access_profiles legacy
          where legacy.organization_id = actor_membership.organization_id
            and legacy.profile_key = case actor_membership.role
              when 'manager' then 'gerencia'
              when 'advisor' then 'asesoras'
              when 'warehouse' then 'inventario'
              when 'production' then 'personal_taller'
              else actor_membership.role
            end
          limit 1
        ))
        and actor_profile.organization_id = actor_membership.organization_id
      where actor_membership.organization_id = v_org
        and actor_membership.user_id = v_actor
        and actor_membership.active
        and actor_membership.branch_id is null
        and actor_profile.active
        and (
          actor_membership.role = v_base_role
          or (
            actor_membership.role = 'admin'
            and v_base_role in ('manager','advisor','warehouse','production','marketing')
          )
          or (
            actor_membership.role = 'manager'
            and v_base_role in ('advisor','warehouse','production','marketing')
          )
        )
        and (
          p_profile_id is null
          or actor_membership.role = v_profile.base_role
          or (
            actor_membership.role = 'admin'
            and v_profile.base_role in ('manager','advisor','warehouse','production','marketing')
          )
          or (
            actor_membership.role = 'manager'
            and v_profile.base_role in ('advisor','warehouse','production','marketing')
          )
        )
    ) then
      raise exception 'No puedes configurar un perfil con un rol base superior al tuyo.' using errcode = '42501';
    end if;
  end if;

  if exists (
    select 1 from jsonb_array_elements(p_permissions) item
    where jsonb_typeof(item) <> 'object'
      or coalesce(item->>'module_key', '') not in ('dashboard','website','crm','sales','quotes','inventory','inventory_costs','purchases','workshop','marketing','team','catalog_admin','backup','cash','personnel','finance','team_schedule','printer_remote')
      or coalesce(item->>'action_key', '') not in ('view','edit','manage','manage_members','manage_profiles','manage_owner','view_costs','edit_costs','edit_prices','approve_purchase','cancel_purchase','receive_purchase','settle_refund','publish_content','delete_records','manage_cash','view_compensation','edit_compensation','manage_finance','approve_content','manage_suggestions')
      or jsonb_typeof(item->'enabled') <> 'boolean'
  ) then
    raise exception 'La matriz contiene un permiso no reconocido.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean)
    where action_key in ('view_compensation','edit_compensation') and module_key <> 'personnel'
  ) then
    raise exception 'Los permisos de remuneración pertenecen al módulo Personal.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean)
    where action_key = 'manage' and module_key <> 'printer_remote'
  ) then
    raise exception 'El permiso de gestión de flota y QR pertenece al módulo Control de impresión.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_permissions) as permission(module_key text, action_key text, enabled boolean)
    where permission.module_key = 'team' and permission.action_key = 'manage_suggestions' and permission.enabled
  ) and not exists (
    select 1 from jsonb_to_recordset(p_permissions) as permission(module_key text, action_key text, enabled boolean)
    where permission.module_key = 'team' and permission.action_key = 'view' and permission.enabled
  ) then
    raise exception 'Gestionar sugerencias requiere acceso de lectura a Equipo.';
  end if;

  if exists (
    select module_key, action_key
    from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean)
    group by module_key, action_key
    having count(*) > 1
  ) then
    raise exception 'No repitas permisos en la matriz.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean)
    where action_key = 'manage_owner' and enabled
  ) then
    raise exception 'La propiedad no se puede asignar desde la matriz.' using errcode = '42501';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean)
    where enabled and module_key = 'personnel' and action_key in ('view_compensation','edit_compensation')
      and not exists (
        select 1 from jsonb_to_recordset(p_permissions) as base(module_key text, action_key text, enabled boolean)
        where base.module_key = 'personnel' and base.action_key = 'view' and base.enabled
      )
  ) then
    raise exception 'Ver remuneraciones requiere acceso de lectura al módulo Personal.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean)
    where enabled and module_key = 'personnel' and action_key = 'edit_compensation'
      and not exists (
        select 1 from jsonb_to_recordset(p_permissions) as base(module_key text, action_key text, enabled boolean)
        where base.module_key = 'personnel' and base.action_key = 'edit' and base.enabled
      )
  ) then
    raise exception 'Editar remuneraciones requiere permiso para editar fichas de Personal.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean)
    where enabled and module_key = 'personnel' and action_key = 'edit_compensation'
      and not exists (
        select 1 from jsonb_to_recordset(p_permissions) as base(module_key text, action_key text, enabled boolean)
        where base.module_key = 'personnel' and base.action_key = 'view_compensation' and base.enabled
      )
  ) then
    raise exception 'Editar remuneraciones requiere también permiso para consultarlas.';
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean)
    where x.enabled and x.module_key = 'printer_remote' and x.action_key = 'manage'
      and (
        not exists (
          select 1 from jsonb_to_recordset(p_permissions) as base(module_key text, action_key text, enabled boolean)
          where base.module_key = 'printer_remote' and base.action_key = 'view' and base.enabled
        )
        or not exists (
          select 1 from jsonb_to_recordset(p_permissions) as base(module_key text, action_key text, enabled boolean)
          where base.module_key = 'printer_remote' and base.action_key = 'edit' and base.enabled
        )
      )
  ) then
    raise exception 'Calibrar y gestionar flota/QR requiere permisos de ver y editar en Control de impresión.';
  end if;

  for v_item in select value from jsonb_array_elements(p_permissions)
  loop
    v_module := v_item->>'module_key';
    v_action := v_item->>'action_key';
    v_enabled := (v_item->>'enabled')::boolean;
    if v_enabled and not v_owner and not app_private.has_visualcorp_access_orgwide(v_org, v_module, v_action) then
      raise exception 'No puedes conceder el permiso %.%.', v_module, v_action using errcode = '42501';
    end if;
    if v_action = 'edit' and v_enabled and not coalesce((
      select x.enabled from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean)
      where x.module_key = v_module and x.action_key = 'view'
    ), false) then
      raise exception 'Editar requiere también permiso para ver el módulo %.', v_module;
    end if;
  end loop;

  if p_profile_id is not null then
    update public.access_profiles
    set name = trim(p_name),
        description = coalesce(p_description, ''),
        base_role = case when v_profile.is_system then v_profile.base_role else v_base_role end,
        updated_at = now()
    where id = p_profile_id
    returning * into v_profile;

    if not v_profile.is_system then
      update public.organization_memberships
      set role = v_profile.base_role
      where organization_id = v_org
        and profile_id = v_profile.id
        and role is distinct from v_profile.base_role;
    end if;
  else
    if v_key in ('owner','admin','website_admin') then
      raise exception 'Ese identificador está reservado.' using errcode = '42501';
    end if;
    if not v_owner and v_key in ('gerencia','coordinador_ventas') then
      raise exception 'Solo el propietario puede crear perfiles con base de coordinación administrativa.' using errcode = '42501';
    end if;
    insert into public.access_profiles (organization_id, profile_key, name, description, base_role, is_system, created_by)
    values (v_org, v_key, trim(p_name), coalesce(p_description, ''), v_base_role, false, v_actor)
    returning * into v_profile;
  end if;

  delete from public.access_profile_permissions where profile_id = v_profile.id;
  insert into public.access_profile_permissions (profile_id, module_key, action_key, enabled)
  select v_profile.id, x.module_key, x.action_key, x.enabled
  from jsonb_to_recordset(p_permissions) as x(module_key text, action_key text, enabled boolean);

  insert into public.access_audit_log (organization_id, actor_user_id, profile_id, event_key, details)
  values (
    v_org,
    v_actor,
    v_profile.id,
    case when p_profile_id is null then 'profile_created' else 'profile_updated' end,
    jsonb_build_object('profile_key', v_profile.profile_key, 'name', trim(p_name), 'base_role', v_profile.base_role)
  );

  return v_profile.id;
end;
$$;

revoke all on function public.save_visualcorp_access_profile(uuid, text, text, text, jsonb, text) from public, anon;
grant execute on function public.save_visualcorp_access_profile(uuid, text, text, text, jsonb, text) to authenticated;

create or replace function app_private.get_my_visualcorp_access_base()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_user uuid := auth.uid();
  v_roles jsonb;
  v_permissions jsonb;
  v_owner_permissions jsonb := '{}'::jsonb;
  v_branch_scopes jsonb := '[]'::jsonb;
  v_open boolean;
  v_work_hours jsonb := '[]'::jsonb;
  v_work_exception jsonb := null;
  v_local timestamp;
begin
  if v_user is null then
    raise exception 'Inicia sesión para consultar el acceso.' using errcode = '42501';
  end if;

  select id into v_org from public.organizations where slug = 'visual-corp' limit 1;
  if v_org is null then
    return jsonb_build_object(
      'organization_id', null,
      'roles', '[]'::jsonb,
      'permissions', '{}'::jsonb,
      'branch_scopes', '[]'::jsonb,
      'work_access_open', false,
      'work_hours', '[]'::jsonb,
      'work_exception', null
    );
  end if;

  if to_regclass('public.team_work_hours') is not null then
    execute $q$
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'weekday', h.weekday,
          'is_open', h.is_open,
          'opens_at', to_char(h.opens_at, 'HH24:MI'),
          'closes_at', to_char(h.closes_at, 'HH24:MI')
        ) order by h.weekday
      ), '[]'::jsonb)
      from public.team_work_hours h
      where h.organization_id = $1
    $q$ into v_work_hours using v_org;
  end if;

  if to_regclass('public.team_work_exceptions') is not null then
    v_local := now() at time zone 'America/Guayaquil';
    execute $q$
      select jsonb_build_object(
        'work_date', e.work_date::text,
        'kind', e.kind,
        'opens_at', to_char(e.opens_at, 'HH24:MI'),
        'closes_at', to_char(e.closes_at, 'HH24:MI'),
        'note', e.note,
        'personal', (e.user_id is not null)
      )
      from public.team_work_exceptions e
      where e.organization_id = $1
        and e.work_date = $2::date
        and (e.user_id = $3 or e.user_id is null)
      order by (e.user_id is not null) desc
      limit 1
    $q$ into v_work_exception using v_org, v_local::date, v_user;
  end if;

  v_open := app_private.is_work_access_open(v_org, v_user);

  select coalesce(jsonb_agg(distinct jsonb_build_object('key', p.profile_key, 'name', p.name, 'role', m.role)), '[]'::jsonb)
  into v_roles
  from public.organization_memberships m
  join public.access_profiles p on p.id = coalesce(m.profile_id, (
    select legacy.id
    from public.access_profiles legacy
    where legacy.organization_id = m.organization_id
      and legacy.profile_key = case m.role
        when 'manager' then 'gerencia'
        when 'advisor' then 'asesoras'
        when 'warehouse' then 'inventario'
        when 'production' then 'personal_taller'
        else m.role
      end
    limit 1
  )) and p.organization_id = m.organization_id
  where m.organization_id = v_org and m.user_id = v_user and m.active and p.active;

  select coalesce(jsonb_object_agg(module_key, permissions), '{}'::jsonb)
  into v_permissions
  from (
    select permission.module_key, jsonb_object_agg(permission.action_key, permission.enabled) as permissions
    from public.organization_memberships m
    join public.access_profiles p on p.id = coalesce(m.profile_id, (
      select legacy.id
      from public.access_profiles legacy
      where legacy.organization_id = m.organization_id
        and legacy.profile_key = case m.role
          when 'manager' then 'gerencia'
          when 'advisor' then 'asesoras'
          when 'warehouse' then 'inventario'
          when 'production' then 'personal_taller'
          else m.role
        end
      limit 1
    )) and p.organization_id = m.organization_id
    join public.access_profile_permissions permission on permission.profile_id = p.id and permission.enabled
    where m.organization_id = v_org and m.user_id = v_user and m.active and p.active
    group by permission.module_key
  ) granted;

  select coalesce(jsonb_object_agg(module_key, jsonb_build_object('view', true, 'edit', true)), '{}'::jsonb)
  into v_owner_permissions
  from (values
    ('dashboard'),('website'),('crm'),('sales'),('quotes'),
    ('purchases'),('workshop'),('marketing'),
    ('team'),('backup'),('cash'),('finance')
  ) modules(module_key);

  v_owner_permissions := v_owner_permissions || jsonb_build_object(
    'personnel', jsonb_build_object('view', true, 'edit', true, 'view_compensation', true, 'edit_compensation', true),
    'finance', jsonb_build_object('view', true, 'edit', true, 'manage_finance', true),
    'team', jsonb_build_object('view', true, 'edit', true, 'manage_members', true, 'manage_profiles', true, 'manage_suggestions', true),
    'team_schedule', jsonb_build_object('view', true, 'edit', true),
    'printer_remote', jsonb_build_object('view', true, 'edit', true, 'manage', true)
  );

  if exists (
    select 1 from public.organization_memberships m
    where m.organization_id = v_org and m.user_id = v_user and m.active and m.role = 'owner'
  ) then
    v_permissions := v_permissions || v_owner_permissions;
  end if;

  if exists (
    select 1
    from public.organization_memberships m
    left join public.access_profiles p on p.id = m.profile_id and p.organization_id = m.organization_id
    where m.organization_id = v_org
      and m.user_id = v_user
      and m.active
      and coalesce(p.active, true)
      and (m.role in ('owner','admin') or p.profile_key in ('owner','admin','encargado_local'))
  ) or coalesce((v_permissions->'team_schedule'->>'edit')::boolean, false) then
    v_permissions := v_permissions || jsonb_build_object('team_schedule', jsonb_build_object('view', true, 'edit', true));
  end if;

  select coalesce(
    jsonb_agg(
      scope_row
      order by (scope_row->>'branch_id' is not null), scope_row->>'branch_name', scope_row->>'profile_key'
    ),
    '[]'::jsonb
  )
  into v_branch_scopes
  from (
    select jsonb_build_object(
      'branch_id', m.branch_id,
      'branch_name', b.name,
      'branch_code', b.code,
      'role', m.role,
      'profile_key', p.profile_key,
      'permissions', coalesce((
          select jsonb_object_agg(mod_perms.module_key, mod_perms.actions)
          from (
            select perm.module_key, jsonb_object_agg(perm.action_key, perm.enabled) as actions
            from public.access_profile_permissions perm
            where perm.profile_id = p.id and perm.enabled
            group by perm.module_key
          ) mod_perms
        ), '{}'::jsonb) || case
          when m.role = 'owner' then v_owner_permissions
          when m.role = 'admin' or p.profile_key in ('admin', 'encargado_local')
            then jsonb_build_object('team_schedule', jsonb_build_object('view', true, 'edit', true))
          else '{}'::jsonb
        end
    ) as scope_row
    from public.organization_memberships m
    join public.access_profiles p on p.id = coalesce(m.profile_id, (
      select legacy.id
      from public.access_profiles legacy
      where legacy.organization_id = m.organization_id
        and legacy.profile_key = case m.role
          when 'manager' then 'gerencia'
          when 'advisor' then 'asesoras'
          when 'warehouse' then 'inventario'
          when 'production' then 'personal_taller'
          else m.role
        end
      limit 1
    )) and p.organization_id = m.organization_id
    left join public.branches b on b.id = m.branch_id and b.organization_id = m.organization_id
    where m.organization_id = v_org and m.user_id = v_user and m.active and p.active
  ) scopes;

  return jsonb_build_object(
    'organization_id', v_org,
    'roles', v_roles,
    'permissions', v_permissions,
    'branch_scopes', coalesce(v_branch_scopes, '[]'::jsonb),
    'work_access_open', v_open,
    'work_timezone', 'America/Guayaquil',
    'work_hours', coalesce(v_work_hours, '[]'::jsonb),
    'work_exception', v_work_exception
  );
end;
$$;

revoke all on function app_private.get_my_visualcorp_access_base() from public, anon, authenticated;

create or replace function public.get_my_visualcorp_access()
returns jsonb language sql stable security definer set search_path='' as $$
  with access as (select app_private.get_my_visualcorp_access_base() as payload)
  select payload || jsonb_build_object('design_groups',coalesce((
    select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'branch_id',g.branch_id,'role',r.role)
                     order by g.name,r.role)
    from public.design_workgroups g
    cross join lateral unnest(app_private.design_group_roles(g.id,(select auth.uid()))) r(role)
    where g.organization_id::text=payload->>'organization_id'
      and app_private.has_visualcorp_access(g.organization_id,
        case r.role when 'advisor' then 'sales' else 'workshop' end,'view',g.branch_id)
  ),'[]'::jsonb)) from access;
$$;

revoke all on function public.get_my_visualcorp_access() from public, anon;
grant execute on function public.get_my_visualcorp_access() to authenticated;

create or replace function app_private.has_printer_control_access(
  p_organization_id uuid,
  p_branch_id uuid,
  p_action text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_action
    when 'view' then
      app_private.has_org_role(p_organization_id, p_branch_id, array['owner'])
      or app_private.has_visualcorp_access(p_organization_id, 'printer_remote', 'view', p_branch_id)
    when 'control' then
      app_private.has_org_role(p_organization_id, p_branch_id, array['owner'])
      or app_private.has_visualcorp_access(p_organization_id, 'printer_remote', 'edit', p_branch_id)
    when 'manage' then
      app_private.has_org_role(p_organization_id, p_branch_id, array['owner'])
      or app_private.has_visualcorp_access(p_organization_id, 'printer_remote', 'manage', p_branch_id)
    else false
  end;
$$;

revoke all on function app_private.has_printer_control_access(uuid, uuid, text) from public, anon;
grant execute on function app_private.has_printer_control_access(uuid, uuid, text) to authenticated;

insert into public.access_profile_permissions (profile_id, module_key, action_key, enabled)
select profile.id, permission.module_key, permission.action_key, true
from public.access_profiles profile
join public.organizations org on org.id = profile.organization_id and org.slug = 'visual-corp'
join (values
  ('impresor', 'printer_remote', 'view'),
  ('impresor', 'printer_remote', 'edit'),
  ('admin', 'printer_remote', 'view'),
  ('admin', 'printer_remote', 'edit'),
  ('admin', 'printer_remote', 'manage'),
  ('gerencia', 'printer_remote', 'view'),
  ('gerencia', 'printer_remote', 'edit'),
  ('gerencia', 'printer_remote', 'manage'),
  ('coordinador_taller', 'printer_remote', 'view'),
  ('coordinador_taller', 'printer_remote', 'edit'),
  ('coordinador_taller', 'printer_remote', 'manage'),
  ('encargado_local', 'printer_remote', 'view'),
  ('encargado_local', 'printer_remote', 'edit'),
  ('encargado_local', 'printer_remote', 'manage')
) as permission(profile_key, module_key, action_key)
  on permission.profile_key = profile.profile_key
on conflict (profile_id, module_key, action_key) do nothing;

create or replace function app_private.record_my_access_request()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_org uuid;
  v_user record;
  v_name text;
  v_avatar text;
  v_req public.organization_access_requests%rowtype;
begin
  if v_uid is null then raise exception 'Inicia sesión para solicitar acceso.' using errcode = '42501'; end if;
  select id into v_org from public.organizations where slug = 'visual-corp';
  if v_org is null then raise exception 'Organización no encontrada.'; end if;

  select u.email, u.email_confirmed_at, u.raw_user_meta_data, u.raw_app_meta_data into v_user
  from auth.users u where u.id = v_uid;
  if not found or v_user.email is null or v_user.email_confirmed_at is null then
    raise exception 'Tu correo debe estar verificado para solicitar acceso.' using errcode = '42501';
  end if;
  if not (coalesce(v_user.raw_app_meta_data->>'provider','') = 'google'
          or coalesce(v_user.raw_app_meta_data->'providers','[]'::jsonb) ? 'google') then
    raise exception 'Solo se aceptan solicitudes de cuentas de Google.' using errcode = '42501';
  end if;

  if exists (
    select 1
    from public.organization_memberships m
    left join public.access_profiles p
      on p.id = m.profile_id
     and p.organization_id = m.organization_id
    where m.organization_id = v_org
      and m.user_id = v_uid
      and m.active
      and (m.profile_id is null or p.active = true)
  ) then
    return jsonb_build_object('status','already_has_access');
  end if;

  v_name := nullif(trim(coalesce(v_user.raw_user_meta_data->>'full_name', v_user.raw_user_meta_data->>'name','')),'');
  v_avatar := nullif(trim(coalesce(v_user.raw_user_meta_data->>'avatar_url', v_user.raw_user_meta_data->>'picture','')),'');

  if exists (select 1 from public.organization_access_requests r
             where r.organization_id = v_org and r.user_id = v_uid and r.status = 'dismissed'
               and r.resolved_at > now() - interval '24 hours')
     and not exists (select 1 from public.organization_access_requests r
             where r.organization_id = v_org and r.user_id = v_uid and r.status = 'pending') then
    return jsonb_build_object('status','dismissed');
  end if;

  select * into v_req from public.organization_access_requests r
  where r.organization_id = v_org and r.user_id = v_uid and r.status = 'pending';
  if found then
    if v_req.last_seen_at > now() - interval '10 minutes' then
      return jsonb_build_object('status','recorded');
    end if;
    update public.organization_access_requests
    set request_count = request_count + 1, last_seen_at = now(),
        email = lower(v_user.email), full_name = v_name, avatar_url = v_avatar
    where id = v_req.id;
  else
    insert into public.organization_access_requests(organization_id,user_id,email,full_name,avatar_url)
    values (v_org, v_uid, lower(v_user.email), v_name, v_avatar);
  end if;
  return jsonb_build_object('status','recorded');
end;
$$;

create or replace function public.record_my_access_request()
returns jsonb language sql security invoker set search_path = '' as $$
  select app_private.record_my_access_request();
$$;

revoke all on function app_private.record_my_access_request() from public, anon;
revoke all on function public.record_my_access_request() from public, anon;
grant execute on function app_private.record_my_access_request() to authenticated;
grant execute on function public.record_my_access_request() to authenticated;

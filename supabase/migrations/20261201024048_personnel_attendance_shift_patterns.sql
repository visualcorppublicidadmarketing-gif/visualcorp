-- Separate application access from the business opening schedule, and add
-- shared, auditable attendance plus recurring shifts per personnel record.

create table public.personnel_attendance (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  personnel_id uuid not null,
  work_date date not null,
  status text not null check (status in ('presente','en_campo','remoto','tardanza','permiso','vacaciones','falta')),
  check_in time,
  check_out time,
  late_minutes integer not null default 0 check (late_minutes >= 0),
  location_note text not null default '' check (length(location_note) <= 160),
  note text not null default '' check (length(note) <= 500),
  origin text not null default 'manual_supervisor' check (origin in ('manual_supervisor','roll_call_quick','imported_backup')),
  recorded_by uuid not null references auth.users(id),
  updated_by uuid not null references auth.users(id),
  recorded_at timestamptz not null default now(),
  source_recorded_at timestamptz,
  updated_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid references auth.users(id),
  void_reason text not null default '' check (length(void_reason) <= 500),
  unique (organization_id,personnel_id,work_date),
  foreign key (personnel_id,organization_id)
    references public.personnel_records(id,organization_id) on delete restrict,
  check ((voided_at is null and voided_by is null and void_reason = '')
      or (voided_at is not null and voided_by is not null and length(trim(void_reason)) > 0))
);
create index personnel_attendance_org_date_idx on public.personnel_attendance(organization_id,work_date desc);
create index personnel_attendance_person_date_idx on public.personnel_attendance(organization_id,personnel_id,work_date desc);

create table public.personnel_shift_patterns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  personnel_id uuid not null,
  weekday smallint not null check (weekday between 0 and 6),
  is_working_day boolean not null default false,
  starts_at time,
  ends_at time,
  note text not null default '' check (length(note) <= 300),
  updated_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now(),
  unique (organization_id,personnel_id,weekday),
  foreign key (personnel_id,organization_id)
    references public.personnel_records(id,organization_id) on delete restrict,
  check ((not is_working_day and starts_at is null and ends_at is null)
      or (is_working_day and starts_at is not null and ends_at is not null and starts_at < ends_at))
);
create index personnel_shift_patterns_person_idx on public.personnel_shift_patterns(organization_id,personnel_id,weekday);

create table public.personnel_attendance_audit (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  attendance_id uuid not null references public.personnel_attendance(id) on delete restrict,
  personnel_id uuid not null,
  work_date date not null,
  action text not null check (action in ('insert','update')),
  actor_user_id uuid references auth.users(id),
  before_value jsonb,
  after_value jsonb not null,
  created_at timestamptz not null default now()
);
create index personnel_attendance_audit_timeline_idx
  on public.personnel_attendance_audit(organization_id,personnel_id,work_date desc,created_at desc);

create table app_private.personnel_shift_audit (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  personnel_id uuid not null,
  weekday smallint not null,
  actor_user_id uuid references auth.users(id),
  before_value jsonb,
  after_value jsonb,
  created_at timestamptz not null default now()
);
revoke all on app_private.personnel_shift_audit from public,anon,authenticated;

alter table public.personnel_attendance enable row level security;
alter table public.personnel_shift_patterns enable row level security;
alter table public.personnel_attendance_audit enable row level security;
revoke all on public.personnel_attendance,public.personnel_shift_patterns,public.personnel_attendance_audit from public,anon,authenticated;
grant select,insert,update on public.personnel_attendance,public.personnel_shift_patterns to authenticated;

create policy personnel_attendance_select on public.personnel_attendance as restrictive
  for select to authenticated using (app_private.has_visualcorp_access(organization_id,'personnel','view'));
create policy personnel_attendance_insert on public.personnel_attendance as restrictive
  for insert to authenticated with check (app_private.has_visualcorp_access(organization_id,'personnel','edit'));
create policy personnel_attendance_update on public.personnel_attendance as restrictive
  for update to authenticated using (app_private.has_visualcorp_access(organization_id,'personnel','edit'))
  with check (app_private.has_visualcorp_access(organization_id,'personnel','edit'));
create policy personnel_attendance_member on public.personnel_attendance for all to authenticated
  using (app_private.has_visualcorp_access(organization_id,'personnel','view')
      or app_private.has_visualcorp_access(organization_id,'personnel','edit'))
  with check (app_private.has_visualcorp_access(organization_id,'personnel','edit'));
create trigger vc_access_write_guard before insert or update on public.personnel_attendance
  for each row execute function app_private.visualcorp_guard_write();

create policy personnel_shift_patterns_select on public.personnel_shift_patterns as restrictive
  for select to authenticated using (app_private.has_visualcorp_access(organization_id,'personnel','view'));
create policy personnel_shift_patterns_insert on public.personnel_shift_patterns as restrictive
  for insert to authenticated with check (app_private.has_visualcorp_access(organization_id,'personnel','edit'));
create policy personnel_shift_patterns_update on public.personnel_shift_patterns as restrictive
  for update to authenticated using (app_private.has_visualcorp_access(organization_id,'personnel','edit'))
  with check (app_private.has_visualcorp_access(organization_id,'personnel','edit'));
create policy personnel_shift_patterns_member on public.personnel_shift_patterns for all to authenticated
  using (app_private.has_visualcorp_access(organization_id,'personnel','view')
      or app_private.has_visualcorp_access(organization_id,'personnel','edit'))
  with check (app_private.has_visualcorp_access(organization_id,'personnel','edit'));
create trigger vc_access_write_guard before insert or update or delete on public.personnel_shift_patterns
  for each row execute function app_private.visualcorp_guard_write();

create or replace function app_private.visualcorp_module_for_table(p_table text)
returns text language sql immutable set search_path = '' as $$
  select case p_table
    when 'organizations' then 'dashboard' when 'branches' then 'dashboard' when 'areas' then 'workshop'
    when 'organization_memberships' then 'team' when 'access_profiles' then 'team' when 'access_profile_permissions' then 'team' when 'access_audit_log' then 'team'
    when 'inventory_categories' then 'inventory' when 'inventory_items' then 'inventory' when 'inventory_variants' then 'inventory'
    when 'inventory_stock' then 'inventory' when 'inventory_movements' then 'inventory' when 'inventory_count_audits' then 'inventory'
    when 'inventory_reservation_audits' then 'inventory' when 'inventory_locations' then 'inventory' when 'inventory_import_batches' then 'inventory'
    when 'inventory_import_rows' then 'inventory' when 'inventory_import_review_events' then 'inventory' when 'catalog_inventory_links' then 'catalog_admin'
    when 'inventory_item_costs' then 'inventory_costs' when 'inventory_item_cost_history' then 'inventory_costs'
    when 'stock_transfers' then 'inventory' when 'stock_transfer_lines' then 'inventory' when 'stock_transfer_events' then 'inventory'
    when 'customers' then 'crm' when 'public_requests' then 'crm'
    when 'sales' then 'sales' when 'sale_lines' then 'sales' when 'sale_payments' then 'sales' when 'sale_returns' then 'sales' when 'sale_return_lines' then 'sales' when 'parked_pos_orders' then 'sales'
    when 'catalog_products' then 'catalog_admin' when 'website_product_overrides' then 'catalog_admin'
    when 'site_settings' then 'website' when 'services' then 'website' when 'promotions' then 'website' when 'pages' then 'website' when 'page_blocks' then 'website' when 'site_articles' then 'website' when 'calculator_settings' then 'website'
    when 'cash_sessions' then 'cash' when 'cash_session_movements' then 'cash'
    when 'production_orders' then 'workshop' when 'production_order_events' then 'workshop' when 'production_material_targets' then 'workshop'
    when 'central_quotes' then 'quotes' when 'central_quote_events' then 'quotes'
    when 'suppliers' then 'purchases' when 'purchase_orders' then 'purchases' when 'purchase_order_lines' then 'purchases' when 'purchase_receipts' then 'purchases' when 'purchase_receipt_lines' then 'purchases'
    when 'personnel_records' then 'personnel' when 'personnel_events' then 'personnel' when 'personnel_compensation_history' then 'personnel'
    when 'personnel_attendance' then 'personnel' when 'personnel_shift_patterns' then 'personnel'
    when 'internal_change_log' then 'dashboard'
    else null end;
$$;

create or replace function app_private.prepare_personnel_attendance_write()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión para guardar asistencia.' using errcode='42501'; end if;
  if tg_op='UPDATE' then
    if old.voided_at is not null then
      raise exception 'La marcación anulada se conserva en el historial y no puede reactivarse ni editarse.' using errcode='42501';
    end if;
  end if;
  if tg_op='INSERT' then
    new.recorded_by := auth.uid();
    new.recorded_at := now();
  else
    new.id := old.id;
    new.recorded_by := old.recorded_by;
    new.recorded_at := old.recorded_at;
  end if;
  new.updated_by := auth.uid();
  new.updated_at := now();
  if new.voided_at is not null then
    new.voided_at := coalesce(new.voided_at,now());
    new.voided_by := auth.uid();
    if length(trim(coalesce(new.void_reason,'')))=0 then
      raise exception 'Indica el motivo para anular la marcación.' using errcode='22023';
    end if;
  else
    new.voided_by := null;
    new.void_reason := '';
  end if;
  return new;
end $$;
revoke all on function app_private.prepare_personnel_attendance_write() from public,anon,authenticated;
create trigger personnel_attendance_prepare_write before insert or update on public.personnel_attendance
  for each row execute function app_private.prepare_personnel_attendance_write();

create or replace function app_private.log_personnel_attendance_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_row public.personnel_attendance%rowtype; v_before jsonb;
begin
  if tg_op='UPDATE' then
    v_before := jsonb_build_object(
      'status',old.status,'work_date',old.work_date,'check_in',old.check_in,'check_out',old.check_out,
      'late_minutes',old.late_minutes,'location_note',old.location_note,'note',old.note,'origin',old.origin,
      'source_recorded_at',old.source_recorded_at,'voided_at',old.voided_at,'voided_by',old.voided_by,'void_reason',old.void_reason
    );
    v_row := new;
  else
    v_before := null;
    v_row := new;
  end if;
  insert into public.personnel_attendance_audit(organization_id,attendance_id,personnel_id,work_date,action,actor_user_id,before_value,after_value)
  values(
    v_row.organization_id,v_row.id,v_row.personnel_id,v_row.work_date,lower(tg_op),auth.uid(),v_before,
    jsonb_build_object(
      'status',v_row.status,'work_date',v_row.work_date,'check_in',v_row.check_in,'check_out',v_row.check_out,
      'late_minutes',v_row.late_minutes,'location_note',v_row.location_note,'note',v_row.note,'origin',v_row.origin,
      'source_recorded_at',v_row.source_recorded_at,'voided_at',v_row.voided_at,'voided_by',v_row.voided_by,'void_reason',v_row.void_reason
    )
  );
  return new;
end $$;
revoke all on function app_private.log_personnel_attendance_change() from public,anon,authenticated;
create trigger personnel_attendance_audit after insert or update on public.personnel_attendance
  for each row execute function app_private.log_personnel_attendance_change();

create or replace function app_private.log_personnel_shift_pattern_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_person uuid; v_day smallint; v_before jsonb; v_after jsonb;
begin
  if tg_op='DELETE' then v_org:=old.organization_id; v_person:=old.personnel_id; v_day:=old.weekday;
    v_before:=to_jsonb(old)-'id'-'updated_by'-'updated_at'; v_after:=null;
  else v_org:=new.organization_id; v_person:=new.personnel_id; v_day:=new.weekday;
    v_after:=to_jsonb(new)-'id'-'updated_by'-'updated_at';
    if tg_op='UPDATE' then v_before:=to_jsonb(old)-'id'-'updated_by'-'updated_at'; end if;
  end if;
  insert into app_private.personnel_shift_audit(organization_id,personnel_id,weekday,actor_user_id,before_value,after_value)
  values(v_org,v_person,v_day,auth.uid(),v_before,v_after);
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function app_private.log_personnel_shift_pattern_change() from public,anon,authenticated;
create or replace function app_private.prepare_personnel_shift_pattern_write()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión para guardar el turno.' using errcode='42501'; end if;
  new.updated_by:=auth.uid();
  new.updated_at:=now();
  return new;
end $$;
revoke all on function app_private.prepare_personnel_shift_pattern_write() from public,anon,authenticated;
create trigger personnel_shift_pattern_prepare_write before insert or update on public.personnel_shift_patterns
  for each row execute function app_private.prepare_personnel_shift_pattern_write();
create trigger personnel_shift_pattern_audit after insert or update or delete on public.personnel_shift_patterns
  for each row execute function app_private.log_personnel_shift_pattern_change();

-- Opening hours remain available for business planning; they are not an access gate.
create or replace function app_private.has_org_role(p_org uuid,p_branch uuid default null,p_roles text[] default null)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id=p_org and m.user_id=auth.uid() and m.active
      and (p_branch is null or m.branch_id is null or m.branch_id=p_branch)
      and (p_roles is null or m.role=any(p_roles))
  );
$$;

create or replace function app_private.has_visualcorp_access(p_org uuid,p_module text,p_action text,p_branch uuid default null)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.organization_memberships m
    join public.access_profiles p on p.id=coalesce(m.profile_id,(
      select legacy.id from public.access_profiles legacy
      where legacy.organization_id=m.organization_id and legacy.profile_key=m.role limit 1
    )) and p.organization_id=m.organization_id
    left join public.access_profile_permissions permission
      on permission.profile_id=p.id and permission.module_key=p_module
      and permission.action_key=p_action and permission.enabled
    where m.organization_id=p_org and m.user_id=auth.uid() and m.active and p.active
      and (p_branch is null or m.branch_id is null or m.branch_id=p_branch)
      and (m.role='owner' or permission.profile_id is not null
        or (p_action='view' and exists(select 1 from public.access_profile_permissions ep
          where ep.profile_id=p.id and ep.module_key=p_module and ep.action_key='edit' and ep.enabled)))
  );
$$;

create or replace function app_private.has_visualcorp_access_orgwide(p_org uuid,p_module text,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.organization_memberships m
    join public.access_profiles p on p.id=coalesce(m.profile_id,(
      select legacy.id from public.access_profiles legacy
      where legacy.organization_id=m.organization_id and legacy.profile_key=m.role limit 1
    )) and p.organization_id=m.organization_id
    left join public.access_profile_permissions permission
      on permission.profile_id=p.id and permission.module_key=p_module
      and permission.action_key=p_action and permission.enabled
    where m.organization_id=p_org and m.user_id=auth.uid() and m.active and m.branch_id is null and p.active
      and (m.role='owner' or permission.profile_id is not null
        or (p_action='view' and exists(select 1 from public.access_profile_permissions ep
          where ep.profile_id=p.id and ep.module_key=p_module and ep.action_key='edit' and ep.enabled)))
  );
$$;

create or replace function public.get_my_visualcorp_access()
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
    ('inventory'),('inventory_costs'),('purchases'),('workshop'),('marketing'),
    ('team'),('catalog_admin'),('backup'),('cash'),('finance')
  ) modules(module_key);

  v_owner_permissions := v_owner_permissions || jsonb_build_object(
    'personnel', jsonb_build_object('view', true, 'edit', true, 'view_compensation', true, 'edit_compensation', true),
    'finance', jsonb_build_object('view', true, 'edit', true, 'manage_finance', true),
    'team', jsonb_build_object('view', true, 'edit', true, 'manage_members', true, 'manage_profiles', true, 'manage_suggestions', true),
    'team_schedule', jsonb_build_object('view', true, 'edit', true)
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
      'permissions', case
        when m.role = 'owner' then v_owner_permissions
        else coalesce((
          select jsonb_object_agg(mod_perms.module_key, mod_perms.actions)
          from (
            select perm.module_key, jsonb_object_agg(perm.action_key, perm.enabled) as actions
            from public.access_profile_permissions perm
            where perm.profile_id = p.id and perm.enabled
            group by perm.module_key
          ) mod_perms
        ), '{}'::jsonb) || case
          when m.role = 'admin' or p.profile_key in ('admin', 'encargado_local')
            then jsonb_build_object('team_schedule', jsonb_build_object('view', true, 'edit', true))
          else '{}'::jsonb
        end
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

revoke all on function public.get_my_visualcorp_access() from public,anon;
grant execute on function public.get_my_visualcorp_access() to authenticated;

create or replace function public.list_personnel_attendance_audit(p_personnel_id uuid)
returns table(attendance_id uuid,action text,actor_name text,changed_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare v_org uuid;
begin
  select id into v_org from public.organizations where slug='visual-corp' limit 1;
  if v_org is null or not app_private.has_visualcorp_access(v_org,'personnel','view')
    or not exists(select 1 from public.personnel_records where id=p_personnel_id and organization_id=v_org) then
    raise exception 'No tienes permiso para consultar este historial.' using errcode='42501';
  end if;
  return query
    select a.attendance_id,a.action,coalesce(nullif(trim(p.full_name),''),'Equipo'),a.created_at
    from public.personnel_attendance_audit a
    left join public.profiles p on p.user_id=a.actor_user_id
    where a.organization_id=v_org and a.personnel_id=p_personnel_id
    order by a.created_at desc,a.id desc limit 500;
end $$;
revoke all on function public.list_personnel_attendance_audit(uuid) from public,anon;
grant execute on function public.list_personnel_attendance_audit(uuid) to authenticated;

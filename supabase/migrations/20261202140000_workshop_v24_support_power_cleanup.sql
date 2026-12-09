-- Workshop Suite v2.4.0:
-- 1. Extend printer_remote_commands.action_key CHECK constraint with pc_cleanup, pc_power, wake_lan.
-- 2. Add mac_addresses & lan_ip to device_hardware_diagnostics and extract them in submit_pc_hardware_diagnostic.
-- 3. Create pc_support_tickets table with RLS and trigger.
-- 4. Support universal workshop equipment types in asset metadata/retire/restore RPCs.

-- 1. Update CHECK constraint on public.printer_remote_commands.action_key.
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.printer_remote_commands'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%action_key%'
  loop
    execute format('alter table public.printer_remote_commands drop constraint %I', v_constraint.conname);
  end loop;

  alter table public.printer_remote_commands
    add constraint printer_remote_commands_action_key_check
    check (action_key in (
      'play','pause_resume','cancel','ping','custom_macro','rename_printer',
      'run_sequence','trigger','focus_app','inspect_app','capture_screenshot',
      'run_maintenance','dismiss_alert','hardware_audit',
      'pc_cleanup','pc_power','wake_lan'
    ));
end
$$;

-- 2. Network identity columns on device_hardware_diagnostics + updated RPC.
alter table public.device_hardware_diagnostics
  add column if not exists mac_addresses jsonb not null default '[]'::jsonb;

alter table public.device_hardware_diagnostics
  add column if not exists lan_ip text;

create or replace function public.submit_pc_hardware_diagnostic(
  p_device_id uuid,
  p_hostname text,
  p_usage_role text,
  p_usage_notes text,
  p_hardware_fingerprint text,
  p_overall_score integer,
  p_health_grade text,
  p_needs_upgrade boolean,
  p_summary text,
  p_component_grades jsonb,
  p_recommendations jsonb,
  p_hardware_snapshot jsonb,
  p_change_summary jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamptz := pg_catalog.now();
  v_device public.printer_controller_devices%rowtype;
  v_existing public.device_hardware_diagnostics%rowtype;
  v_has_existing boolean := false;
  v_is_device boolean := false;
  v_is_manager boolean := false;
  v_usage_role text;
  v_usage_notes text;
  v_fingerprint text := coalesce(p_hardware_fingerprint, '');
  v_change_summary jsonb := coalesce(p_change_summary, '[]'::jsonb);
  v_first_change_summary jsonb;
  v_next_pending boolean;
  v_role_changed boolean;
  v_snapshot jsonb := coalesce(p_hardware_snapshot, '{}'::jsonb);
  v_adapters jsonb;
  v_mac_addresses jsonb := '[]'::jsonb;
  v_lan_ip text := null;
begin
  if v_uid is null then
    raise exception 'No autenticado.';
  end if;

  select *
    into v_device
    from public.printer_controller_devices
   where id = p_device_id;

  if not found then
    raise exception 'Dispositivo no encontrado.';
  end if;

  v_is_device := (v_device.auth_user_id = v_uid and v_device.status = 'active');
  v_is_manager := app_private.has_printer_control_access(v_device.organization_id, v_device.branch_id, 'manage');

  if not (v_is_device or v_is_manager) then
    raise exception 'No autorizado para enviar diagnósticos de este dispositivo.';
  end if;

  v_adapters := case
    when pg_catalog.jsonb_typeof(v_snapshot->'network'->'adapters') = 'array'
      then v_snapshot->'network'->'adapters'
    else '[]'::jsonb
  end;

  select coalesce(
    pg_catalog.jsonb_agg(mac order by first_ord),
    '[]'::jsonb
  )
    into v_mac_addresses
    from (
      select nullif(pg_catalog.btrim(t.adapter->>'macAddress'), '') as mac,
             min(t.ord) as first_ord
      from pg_catalog.jsonb_array_elements(v_adapters) with ordinality as t(adapter, ord)
      where nullif(pg_catalog.btrim(t.adapter->>'macAddress'), '') is not null
      group by 1
    ) as macs;

  select nullif(pg_catalog.btrim(adapter->>'ipv4'), '')
    into v_lan_ip
    from pg_catalog.jsonb_array_elements(v_adapters) as adapter
   where nullif(pg_catalog.btrim(adapter->>'ipv4'), '') is not null
   limit 1;

  select *
    into v_existing
    from public.device_hardware_diagnostics
   where device_id = p_device_id
   for update;

  v_has_existing := found;

  v_usage_role := coalesce(
    nullif(pg_catalog.btrim(coalesce(p_usage_role, '')), ''),
    case when v_has_existing then v_existing.usage_role else null end,
    'impresion_rip'
  );
  v_usage_notes := coalesce(
    p_usage_notes,
    case when v_has_existing then v_existing.usage_notes else null end,
    ''
  );

  if not v_has_existing then
    v_first_change_summary := case
      when p_change_summary is null or p_change_summary = '[]'::jsonb
        then '["Primer diagnóstico inicial"]'::jsonb
      else p_change_summary
    end;

    insert into public.device_hardware_diagnostics (
      organization_id,
      branch_id,
      device_id,
      hostname,
      usage_role,
      usage_notes,
      hardware_fingerprint,
      previous_hardware_fingerprint,
      hardware_changed_at,
      hardware_change_summary,
      overall_score,
      health_grade,
      needs_upgrade,
      summary,
      component_grades,
      recommendations,
      hardware_snapshot,
      mac_addresses,
      lan_ip,
      ai_review_pending,
      collected_at
    ) values (
      v_device.organization_id,
      v_device.branch_id,
      p_device_id,
      p_hostname,
      v_usage_role,
      v_usage_notes,
      v_fingerprint,
      null,
      v_now,
      v_first_change_summary,
      p_overall_score,
      p_health_grade,
      coalesce(p_needs_upgrade, false),
      coalesce(p_summary, ''),
      coalesce(p_component_grades, '{}'::jsonb),
      coalesce(p_recommendations, '[]'::jsonb),
      v_snapshot,
      v_mac_addresses,
      v_lan_ip,
      true,
      v_now
    );

    insert into public.device_hardware_audit_history (
      organization_id,
      branch_id,
      device_id,
      usage_role,
      hardware_fingerprint,
      change_summary,
      overall_score,
      health_grade,
      hardware_snapshot,
      recorded_at
    ) values (
      v_device.organization_id,
      v_device.branch_id,
      p_device_id,
      v_usage_role,
      v_fingerprint,
      v_first_change_summary,
      p_overall_score,
      p_health_grade,
      v_snapshot,
      v_now
    );

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'hardware_changed', true,
      'is_first_scan', true,
      'ai_review_pending', true
    );
  end if;

  if coalesce(v_existing.hardware_fingerprint, '') <> v_fingerprint then
    update public.device_hardware_diagnostics
       set hostname = p_hostname,
           usage_role = v_usage_role,
           usage_notes = v_usage_notes,
           previous_hardware_fingerprint = v_existing.hardware_fingerprint,
           hardware_fingerprint = v_fingerprint,
           hardware_changed_at = v_now,
           hardware_change_summary = v_change_summary,
           overall_score = p_overall_score,
           health_grade = p_health_grade,
           needs_upgrade = coalesce(p_needs_upgrade, false),
           summary = coalesce(p_summary, ''),
           component_grades = coalesce(p_component_grades, '{}'::jsonb),
           recommendations = coalesce(p_recommendations, '[]'::jsonb),
           hardware_snapshot = v_snapshot,
           mac_addresses = v_mac_addresses,
           lan_ip = v_lan_ip,
           ai_review_pending = true,
           collected_at = v_now
     where id = v_existing.id;

    insert into public.device_hardware_audit_history (
      organization_id,
      branch_id,
      device_id,
      usage_role,
      hardware_fingerprint,
      change_summary,
      overall_score,
      health_grade,
      hardware_snapshot,
      recorded_at
    ) values (
      v_device.organization_id,
      v_device.branch_id,
      p_device_id,
      v_usage_role,
      v_fingerprint,
      v_change_summary,
      p_overall_score,
      p_health_grade,
      v_snapshot,
      v_now
    );

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'hardware_changed', true,
      'is_first_scan', false,
      'ai_review_pending', true
    );
  end if;

  v_role_changed := (v_existing.usage_role is distinct from v_usage_role);
  v_next_pending := case
    when v_role_changed then true
    else v_existing.ai_review_pending
  end;

  update public.device_hardware_diagnostics
     set collected_at = v_now,
         hostname = p_hostname,
         usage_role = v_usage_role,
         usage_notes = v_usage_notes,
         overall_score = p_overall_score,
         health_grade = p_health_grade,
         needs_upgrade = coalesce(p_needs_upgrade, false),
         summary = coalesce(p_summary, ''),
         component_grades = coalesce(p_component_grades, '{}'::jsonb),
         recommendations = coalesce(p_recommendations, '[]'::jsonb),
         hardware_snapshot = v_snapshot,
         mac_addresses = v_mac_addresses,
         lan_ip = v_lan_ip,
         ai_review_pending = v_next_pending
   where id = v_existing.id;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'hardware_changed', false,
    'is_first_scan', false,
    'ai_review_pending', v_next_pending
  );
end;
$$;
revoke all on function public.submit_pc_hardware_diagnostic(
  uuid, text, text, text, text, integer, text, boolean, text, jsonb, jsonb, jsonb, jsonb
) from public, anon;
grant execute on function public.submit_pc_hardware_diagnostic(
  uuid, text, text, text, text, integer, text, boolean, text, jsonb, jsonb, jsonb, jsonb
) to authenticated;

-- 3. Support tickets table for PCs and workshop equipment (#23).
create table public.pc_support_tickets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  branch_id uuid not null,
  device_id uuid,
  hostname text not null check (length(trim(hostname)) between 1 and 120),
  category text not null default 'general' check (category in ('impresion','hardware','red','software','general')),
  severity text not null default 'media' check (severity in ('alta','media','baja')),
  title text not null check (length(trim(title)) between 3 and 160),
  description text not null default '',
  status text not null default 'abierto' check (status in ('abierto','en_proceso','resuelto')),
  resolution_notes text not null default '',
  diagnostic_snapshot jsonb not null default '{}'::jsonb,
  screenshot_data_url text,
  reported_by_name text not null default 'Operador PC',
  reported_by_user uuid references auth.users(id) on delete set null,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (branch_id, organization_id)
    references public.branches(id, organization_id) on delete restrict,
  foreign key (device_id, organization_id, branch_id)
    references public.printer_controller_devices(id, organization_id, branch_id) on delete set null
);

comment on table public.pc_support_tickets is
  'IT & workshop support tickets reported from Windows bridge PCs or the web console.';

create trigger pc_support_tickets_set_updated_at
  before update on public.pc_support_tickets
  for each row execute function app_private.set_printer_control_updated_at();

create index pc_support_tickets_branch_status_idx
  on public.pc_support_tickets (organization_id, branch_id, status, created_at desc);

alter table public.pc_support_tickets enable row level security;
revoke all on public.pc_support_tickets from anon, authenticated;
grant select, insert, update on public.pc_support_tickets to authenticated;
grant all on public.pc_support_tickets to service_role;

create policy pc_support_tickets_read
  on public.pc_support_tickets for select to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );

create policy pc_support_tickets_insert
  on public.pc_support_tickets for insert to authenticated
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );

create policy pc_support_tickets_update
  on public.pc_support_tickets for update to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  )
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

-- 4. Universal workshop equipment support in metadata/retire/restore RPCs (#20).
create or replace function public.retire_printer_control_asset(p_asset_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asset public.equipment_assets%rowtype;
begin
  if p_asset_id is null then
    raise exception 'Selecciona un equipo válido.' using errcode = '22023';
  end if;

  select * into v_asset
    from public.equipment_assets a
   where a.id = p_asset_id
     and (
       lower(a.equipment_type) like '%impresor%'
       or lower(a.equipment_type) like '%plotter%'
       or lower(a.equipment_type) like '%laser%'
       or lower(a.equipment_type) like '%láser%'
       or lower(a.equipment_type) like '%cnc%'
       or lower(a.equipment_type) like '%dtf%'
       or lower(a.equipment_type) like '%corte%'
       or lower(a.equipment_type) like '%sublimacion%'
       or lower(a.equipment_type) like '%sublimación%'
       or lower(a.equipment_type) like '%pantalla%'
       or lower(a.equipment_type) like '%kiosco%'
     )
   for update;

  if not found or not app_private.has_printer_control_access(v_asset.organization_id, v_asset.branch_id, 'manage') then
    raise exception 'No tienes permiso para retirar este equipo.' using errcode = '42501';
  end if;

  update public.printer_control_targets
     set active = false,
         updated_at = now()
   where organization_id = v_asset.organization_id
     and branch_id = v_asset.branch_id
     and printer_asset_id = v_asset.id
     and active;

  update public.printer_pairing_codes
     set revoked_at = now()
   where organization_id = v_asset.organization_id
     and branch_id = v_asset.branch_id
     and printer_asset_id = v_asset.id
     and consumed_at is null
     and revoked_at is null;

  update public.equipment_assets
     set status = 'Retirado'
   where id = v_asset.id
     and organization_id = v_asset.organization_id
     and branch_id = v_asset.branch_id;
end;
$$;

revoke all on function public.retire_printer_control_asset(uuid) from public, anon;
grant execute on function public.retire_printer_control_asset(uuid) to authenticated;

create or replace function public.update_printer_control_asset_metadata(
  p_asset_id uuid,
  p_asset_code text,
  p_name text,
  p_manufacturer text,
  p_model text,
  p_location text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asset public.equipment_assets%rowtype;
begin
  if p_asset_id is null
     or length(trim(coalesce(p_asset_code, ''))) not between 1 and 80
     or length(trim(coalesce(p_name, ''))) not between 1 and 120
     or length(coalesce(p_manufacturer, '')) > 120
     or length(coalesce(p_model, '')) > 120
     or length(coalesce(p_location, '')) > 200 then
    raise exception 'Revisa el código, nombre y datos del equipo.' using errcode = '22023';
  end if;

  select * into v_asset
    from public.equipment_assets a
   where a.id = p_asset_id
     and (
       lower(a.equipment_type) like '%impresor%'
       or lower(a.equipment_type) like '%plotter%'
       or lower(a.equipment_type) like '%laser%'
       or lower(a.equipment_type) like '%láser%'
       or lower(a.equipment_type) like '%cnc%'
       or lower(a.equipment_type) like '%dtf%'
       or lower(a.equipment_type) like '%corte%'
       or lower(a.equipment_type) like '%sublimacion%'
       or lower(a.equipment_type) like '%sublimación%'
       or lower(a.equipment_type) like '%pantalla%'
       or lower(a.equipment_type) like '%kiosco%'
     )
   for update;

  if not found or not app_private.has_printer_control_access(v_asset.organization_id, v_asset.branch_id, 'manage') then
    raise exception 'No tienes permiso para editar este equipo.' using errcode = '42501';
  end if;

  update public.equipment_assets
     set asset_code = upper(trim(p_asset_code)),
         name = trim(p_name),
         manufacturer = trim(coalesce(p_manufacturer, '')),
         model = trim(coalesce(p_model, '')),
         location = trim(coalesce(p_location, ''))
   where id = v_asset.id
     and organization_id = v_asset.organization_id
     and branch_id = v_asset.branch_id;
end;
$$;

revoke all on function public.update_printer_control_asset_metadata(uuid,text,text,text,text,text) from public, anon;
grant execute on function public.update_printer_control_asset_metadata(uuid,text,text,text,text,text) to authenticated;

create or replace function public.restore_printer_control_asset(p_asset_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_asset public.equipment_assets%rowtype;
begin
  select * into v_asset
    from public.equipment_assets a
   where a.id = p_asset_id
     and (
       lower(a.equipment_type) like '%impresor%'
       or lower(a.equipment_type) like '%plotter%'
       or lower(a.equipment_type) like '%laser%'
       or lower(a.equipment_type) like '%láser%'
       or lower(a.equipment_type) like '%cnc%'
       or lower(a.equipment_type) like '%dtf%'
       or lower(a.equipment_type) like '%corte%'
       or lower(a.equipment_type) like '%sublimacion%'
       or lower(a.equipment_type) like '%sublimación%'
       or lower(a.equipment_type) like '%pantalla%'
       or lower(a.equipment_type) like '%kiosco%'
     )
   for update;

  if not found or not app_private.has_printer_control_access(v_asset.organization_id, v_asset.branch_id, 'manage') then
    raise exception 'No tienes permiso para reactivar este equipo.' using errcode = '42501';
  end if;

  update public.equipment_assets
     set status = 'Por verificar'
   where id = v_asset.id
     and organization_id = v_asset.organization_id
     and branch_id = v_asset.branch_id
     and status = 'Retirado';
end;
$$;

revoke all on function public.restore_printer_control_asset(uuid) from public, anon;
grant execute on function public.restore_printer_control_asset(uuid) to authenticated;

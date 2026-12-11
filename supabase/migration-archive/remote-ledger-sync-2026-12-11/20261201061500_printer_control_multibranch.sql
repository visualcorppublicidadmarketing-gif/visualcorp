-- Multi-branch printer control registry, device enrollment, program profiles,
-- configurable triggers, durable command acknowledgements, and private Realtime.
-- Existing printer inventory is intentionally not seeded: equipment_assets is
-- the source of truth and real printer records must be entered by the business.

-- A branch-scoped FK needs this candidate key. equipment_assets.id is already
-- unique; the additional columns let the FK prove that an asset belongs to the
-- selected organization and branch.
create unique index if not exists equipment_assets_id_org_branch_control_uq
  on public.equipment_assets (id, organization_id, branch_id);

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
      app_private.has_visualcorp_access(p_organization_id, 'printer_remote', 'view', p_branch_id)
      or app_private.has_org_role(
        p_organization_id, p_branch_id, array['owner','admin','manager','production']
      )
    when 'control' then
      app_private.has_visualcorp_access(p_organization_id, 'printer_remote', 'edit', p_branch_id)
      or app_private.has_org_role(
        p_organization_id, p_branch_id, array['owner','admin','manager','production']
      )
    when 'manage' then
      app_private.has_visualcorp_access(p_organization_id, 'printer_remote', 'edit', p_branch_id)
      or app_private.has_org_role(
        p_organization_id, p_branch_id, array['owner','admin','manager']
      )
    else false
  end;
$$;
revoke all on function app_private.has_printer_control_access(uuid,uuid,text) from public, anon;
grant execute on function app_private.has_printer_control_access(uuid,uuid,text) to authenticated;

create table public.printer_controller_devices (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  branch_id uuid not null,
  device_type text not null check (device_type in ('windows_bridge','android_controller')),
  auth_user_id uuid not null unique references auth.users(id) on delete restrict,
  display_name text not null check (length(trim(display_name)) between 1 and 120),
  status text not null default 'active' check (status in ('pending','active','revoked')),
  registered_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  unique (id, organization_id, branch_id),
  foreign key (branch_id, organization_id)
    references public.branches(id, organization_id) on delete restrict,
  check ((status = 'revoked') = (revoked_at is not null))
);
create or replace function app_private.is_active_printer_device(
  p_organization_id uuid,
  p_branch_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.printer_controller_devices d
    where d.organization_id = p_organization_id and d.branch_id = p_branch_id
      and d.auth_user_id = (select auth.uid()) and d.status = 'active'
  );
$$;
revoke all on function app_private.is_active_printer_device(uuid,uuid) from public, anon;
grant execute on function app_private.is_active_printer_device(uuid,uuid) to authenticated;
comment on table public.printer_controller_devices is
  'Branch-authorized Windows bridges and Android controllers; id equals the stable client deviceId. Devices are inserted by the service-role enrollment flow.';
alter table public.printer_controller_devices enable row level security;
revoke all on public.printer_controller_devices from anon, authenticated;
grant select on public.printer_controller_devices to authenticated;
grant update (status, revoked_at) on public.printer_controller_devices to authenticated;
grant all on public.printer_controller_devices to service_role;
create index printer_controller_devices_branch_status_idx
  on public.printer_controller_devices (organization_id, branch_id, status, device_type);
create index printer_controller_devices_auth_user_idx
  on public.printer_controller_devices (auth_user_id, status);
create policy printer_controller_devices_read
  on public.printer_controller_devices for select to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or (auth_user_id = (select auth.uid()) and status = 'active')
  );
create policy printer_controller_devices_revoke
  on public.printer_controller_devices for update to authenticated
  using (
    status = 'active'
    and app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  )
  with check (status = 'revoked' and revoked_at is not null);

create table public.printer_pairing_codes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  branch_id uuid not null,
  printer_asset_id uuid,
  device_type text not null check (device_type in ('windows_bridge','android_controller')),
  code_digest text not null unique check (code_digest ~ '^[0-9a-f]{64}$'),
  issued_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  attempt_count integer not null default 0 check (attempt_count between 0 and 5),
  reservation_id uuid,
  reservation_device_id uuid,
  reserved_at timestamptz,
  reservation_expires_at timestamptz,
  consumed_at timestamptz,
  consumed_device_id uuid,
  revoked_at timestamptz,
  foreign key (branch_id, organization_id)
    references public.branches(id, organization_id) on delete restrict,
  foreign key (printer_asset_id, organization_id, branch_id)
    references public.equipment_assets(id, organization_id, branch_id) on delete restrict,
  foreign key (consumed_device_id, organization_id, branch_id)
    references public.printer_controller_devices(id, organization_id, branch_id) on delete restrict,
  check (expires_at > created_at and expires_at <= created_at + interval '30 minutes'),
  check (
    (reservation_id is null and reservation_device_id is null and reserved_at is null and reservation_expires_at is null)
    or
    (reservation_id is not null and reservation_device_id is not null and reserved_at is not null and reservation_expires_at is not null)
  ),
  check (reservation_expires_at is null or reservation_expires_at <= reserved_at + interval '3 minutes'),
  check (consumed_at is null or consumed_device_id is not null),
  check (revoked_at is null or consumed_at is null)
);
comment on table public.printer_pairing_codes is
  'Short-lived one-use enrollment digests. The raw pairing code is never stored; reservation/consumption is service-role-only.';
alter table public.printer_pairing_codes enable row level security;
revoke all on public.printer_pairing_codes from anon, authenticated;
grant select (
  id, organization_id, branch_id, printer_asset_id, device_type, issued_by,
  created_at, expires_at, attempt_count, consumed_at, consumed_device_id, revoked_at
) on public.printer_pairing_codes to authenticated;
grant insert (
  organization_id, branch_id, printer_asset_id, device_type, code_digest, issued_by, expires_at
) on public.printer_pairing_codes to authenticated;
grant update (revoked_at) on public.printer_pairing_codes to authenticated;
grant all on public.printer_pairing_codes to service_role;
create index printer_pairing_codes_expiry_idx
  on public.printer_pairing_codes (expires_at) where consumed_at is null and revoked_at is null;
create policy printer_pairing_codes_read
  on public.printer_pairing_codes for select to authenticated
  using (app_private.has_printer_control_access(organization_id, branch_id, 'manage'));
create policy printer_pairing_codes_issue
  on public.printer_pairing_codes for insert to authenticated
  with check (
    issued_by = (select auth.uid())
    and attempt_count = 0
    and reservation_id is null
    and consumed_at is null
    and revoked_at is null
    and expires_at > now()
    and expires_at <= now() + interval '30 minutes'
    and app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );
create policy printer_pairing_codes_revoke
  on public.printer_pairing_codes for update to authenticated
  using (
    consumed_at is null and revoked_at is null
    and app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  )
  with check (revoked_at is not null and consumed_at is null);

-- Service-role reservation is atomic so two devices cannot claim one code at
-- once. Failed attempts for a known code are counted and eventually lock it.
create or replace function public.reserve_printer_pairing_code(
  p_code_digest text,
  p_device_type text,
  p_device_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code public.printer_pairing_codes%rowtype;
  v_reservation_id uuid;
begin
  if p_code_digest is null or p_code_digest !~ '^[0-9a-f]{64}$'
     or p_device_type is null
     or p_device_type not in ('windows_bridge','android_controller')
     or p_device_id is null then
    return jsonb_build_object('ok', false, 'error', 'invalid_or_expired');
  end if;

  select * into v_code
  from public.printer_pairing_codes c
  where c.code_digest = p_code_digest
  for update;

  if not found
     or v_code.expires_at <= now()
     or v_code.revoked_at is not null
     or v_code.consumed_at is not null
     or v_code.attempt_count >= 5 then
    return jsonb_build_object('ok', false, 'error', 'invalid_or_expired');
  end if;

  if v_code.device_type <> p_device_type then
    update public.printer_pairing_codes
       set attempt_count = least(attempt_count + 1, 5)
     where id = v_code.id;
    return jsonb_build_object('ok', false, 'error', 'invalid_or_expired');
  end if;

  if v_code.reservation_id is not null and v_code.reservation_expires_at > now() then
    return jsonb_build_object('ok', false, 'error', 'invalid_or_expired');
  end if;

  v_reservation_id := gen_random_uuid();
  update public.printer_pairing_codes
     set attempt_count = least(attempt_count + 1, 5),
         reservation_id = v_reservation_id,
         reservation_device_id = p_device_id,
         reserved_at = now(),
         reservation_expires_at = now() + interval '3 minutes'
   where id = v_code.id;

  return jsonb_build_object(
    'ok', true,
    'pairing_code_id', v_code.id,
    'reservation_id', v_reservation_id,
    'organization_id', v_code.organization_id,
    'branch_id', v_code.branch_id,
    'printer_asset_id', v_code.printer_asset_id,
    'device_type', v_code.device_type,
    'device_id', p_device_id
  );
end;
$$;
revoke all on function public.reserve_printer_pairing_code(text,text,uuid) from public, anon, authenticated;
grant execute on function public.reserve_printer_pairing_code(text,text,uuid) to service_role;

create table public.printer_control_targets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  branch_id uuid not null,
  printer_asset_id uuid not null,
  bridge_device_id uuid,
  active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, organization_id, branch_id),
  unique (id, printer_asset_id, organization_id, branch_id),
  foreign key (branch_id, organization_id)
    references public.branches(id, organization_id) on delete restrict,
  foreign key (printer_asset_id, organization_id, branch_id)
    references public.equipment_assets(id, organization_id, branch_id) on delete restrict,
  foreign key (bridge_device_id, organization_id, branch_id)
    references public.printer_controller_devices(id, organization_id, branch_id) on delete restrict
);

create or replace function app_private.set_printer_control_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;
revoke all on function app_private.set_printer_control_updated_at() from public, anon, authenticated;

create or replace function public.consume_printer_pairing_code(
  p_pairing_code_id uuid,
  p_reservation_id uuid,
  p_device_id uuid,
  p_auth_user_id uuid,
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code public.printer_pairing_codes%rowtype;
  v_target public.printer_control_targets%rowtype;
begin
  if p_pairing_code_id is null or p_reservation_id is null or p_device_id is null
     or p_auth_user_id is null or p_display_name is null
     or length(trim(p_display_name)) not between 1 and 120 then
    raise exception 'El código de emparejamiento no es válido o expiró.' using errcode = '22023';
  end if;

  select * into v_code
  from public.printer_pairing_codes c
  where c.id = p_pairing_code_id
  for update;

  if not found
     or v_code.reservation_id is distinct from p_reservation_id
     or v_code.reservation_device_id is distinct from p_device_id
     or v_code.reservation_expires_at <= now()
     or v_code.expires_at <= now()
     or v_code.revoked_at is not null
     or v_code.consumed_at is not null then
    raise exception 'El código de emparejamiento no es válido o expiró.' using errcode = '22023';
  end if;

  insert into public.printer_controller_devices (
    id, organization_id, branch_id, device_type, auth_user_id,
    display_name, status, registered_by
  ) values (
    p_device_id, v_code.organization_id, v_code.branch_id, v_code.device_type,
    p_auth_user_id, trim(p_display_name), 'active', v_code.issued_by
  );

  -- If this code was issued for a concrete printer, attach the new bridge to
  -- an unassigned target or create the target. Never replace another active
  -- bridge mapping implicitly.
  if v_code.device_type = 'windows_bridge' and v_code.printer_asset_id is not null then
    select * into v_target
      from public.printer_control_targets t
     where t.organization_id = v_code.organization_id
       and t.branch_id = v_code.branch_id
       and t.printer_asset_id = v_code.printer_asset_id
       and t.active
     for update;

    if found then
      if v_target.bridge_device_id is not null then
        raise exception 'La impresora ya tiene un puente activo asignado.' using errcode = '23505';
      end if;
      update public.printer_control_targets
         set bridge_device_id = p_device_id, updated_at = now()
       where id = v_target.id;
    else
      insert into public.printer_control_targets (
        organization_id, branch_id, printer_asset_id, bridge_device_id, active, created_by
      ) values (
        v_code.organization_id, v_code.branch_id, v_code.printer_asset_id,
        p_device_id, true, v_code.issued_by
      );
    end if;
  end if;

  update public.printer_pairing_codes
     set consumed_at = now(),
         consumed_device_id = p_device_id,
         reservation_id = null,
         reservation_device_id = null,
         reserved_at = null,
         reservation_expires_at = null
   where id = v_code.id;

  return jsonb_build_object(
    'ok', true,
    'device_id', p_device_id,
    'organization_id', v_code.organization_id,
    'branch_id', v_code.branch_id,
    'printer_asset_id', v_code.printer_asset_id,
    'device_type', v_code.device_type
  );
end;
$$;
revoke all on function public.consume_printer_pairing_code(uuid,uuid,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.consume_printer_pairing_code(uuid,uuid,uuid,uuid,text) to service_role;

comment on table public.printer_control_targets is
  'Maps a real equipment asset to the active Windows bridge that controls it; one active bridge mapping per printer asset.';
alter table public.printer_control_targets enable row level security;
revoke all on public.printer_control_targets from anon, authenticated;
grant select, insert on public.printer_control_targets to authenticated;
grant update (bridge_device_id, active) on public.printer_control_targets to authenticated;
grant all on public.printer_control_targets to service_role;
create trigger printer_control_targets_set_updated_at
  before update on public.printer_control_targets
  for each row execute function app_private.set_printer_control_updated_at();
create unique index printer_control_targets_one_active_bridge_per_printer_uq
  on public.printer_control_targets (organization_id, branch_id, printer_asset_id) where active;
create index printer_control_targets_branch_idx
  on public.printer_control_targets (organization_id, branch_id, active);
create policy printer_control_targets_read
  on public.printer_control_targets for select to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );
create policy printer_control_targets_add
  on public.printer_control_targets for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    and (
      bridge_device_id is null
      or exists (
        select 1 from public.printer_controller_devices d
      where d.id = printer_control_targets.bridge_device_id
        and d.organization_id = printer_control_targets.organization_id
        and d.branch_id = printer_control_targets.branch_id
        and d.device_type = 'windows_bridge' and d.status = 'active'
      )
    )
  );
create policy printer_control_targets_edit
  on public.printer_control_targets for update to authenticated
  using (app_private.has_printer_control_access(organization_id, branch_id, 'manage'))
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    and (
      bridge_device_id is null
      or exists (
        select 1 from public.printer_controller_devices d
        where d.id = printer_control_targets.bridge_device_id
          and d.organization_id = printer_control_targets.organization_id
          and d.branch_id = printer_control_targets.branch_id
          and d.device_type = 'windows_bridge' and d.status = 'active'
      )
    )
  );

-- Enrolled devices may resolve the display name and asset code of printers
-- configured for their branch. They still cannot read unrelated equipment.
create policy equipment_assets_printer_device_read
  on public.equipment_assets for select to authenticated
  using (
    app_private.is_active_printer_device(organization_id, branch_id)
    and exists (
      select 1 from public.printer_control_targets t
      where t.organization_id = equipment_assets.organization_id
        and t.branch_id = equipment_assets.branch_id
        and t.printer_asset_id = equipment_assets.id
        and t.active
    )
  );

-- Device sessions can validate a branch target without exposing all device
-- rows through printer_controller_devices RLS. This is used by Android command
-- INSERT policy to confirm the selected bridge is still active and assigned.
create or replace function app_private.is_active_printer_target(
  p_organization_id uuid,
  p_branch_id uuid,
  p_target_id uuid,
  p_printer_asset_id uuid,
  p_device_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and (
      app_private.has_printer_control_access(p_organization_id, p_branch_id, 'view')
      or app_private.is_active_printer_device(p_organization_id, p_branch_id)
    )
    and exists (
      select 1
      from public.printer_control_targets t
      join public.printer_controller_devices d
        on d.id = t.bridge_device_id
       and d.organization_id = t.organization_id
       and d.branch_id = t.branch_id
      where t.organization_id = p_organization_id
        and t.branch_id = p_branch_id
        and t.id = p_target_id
        and t.printer_asset_id = p_printer_asset_id
        and t.bridge_device_id = p_device_id
        and t.active
        and d.device_type = 'windows_bridge'
        and d.status = 'active'
    );
$$;
revoke all on function app_private.is_active_printer_target(uuid,uuid,uuid,uuid,uuid) from public, anon;
grant execute on function app_private.is_active_printer_target(uuid,uuid,uuid,uuid,uuid) to authenticated;

create table public.printer_program_profiles (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  branch_id uuid not null,
  target_id uuid not null,
  profile_key text not null check (profile_key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  display_name text not null check (length(trim(display_name)) between 1 and 120),
  program_key text not null check (length(trim(program_key)) between 1 and 80),
  target_process_name text not null default '' check (length(target_process_name) <= 260),
  target_window_title text not null default '' check (length(target_window_title) <= 260),
  target_executable_path text not null default '' check (length(target_executable_path) <= 1024),
  settings jsonb not null default '{}'::jsonb check (
    jsonb_typeof(settings) = 'object' and octet_length(settings::text) <= 32768
  ),
  active boolean not null default true,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (target_id, profile_key),
  unique (id, target_id, organization_id, branch_id),
  foreign key (target_id, organization_id, branch_id)
    references public.printer_control_targets(id, organization_id, branch_id) on delete restrict
);
comment on column public.printer_program_profiles.target_executable_path is
  'Configuration data only; the Windows bridge must validate executable paths against its safe launch policy before use.';
comment on column public.printer_program_profiles.settings is
  'Per-program bridge config JSON (for example ripPresetId, targetProfile, clickAnchor, points, customMacros, macroSequences); triggerBindings are normalized in printer_trigger_bindings.';
alter table public.printer_program_profiles enable row level security;
revoke all on public.printer_program_profiles from anon, authenticated;
grant select, insert on public.printer_program_profiles to authenticated;
grant update (
  display_name, program_key, target_process_name, target_window_title,
  target_executable_path, settings, active
) on public.printer_program_profiles to authenticated;
grant all on public.printer_program_profiles to service_role;
create trigger printer_program_profiles_set_updated_at
  before update on public.printer_program_profiles
  for each row execute function app_private.set_printer_control_updated_at();
create index printer_program_profiles_branch_target_idx
  on public.printer_program_profiles (organization_id, branch_id, target_id, active);
create policy printer_program_profiles_read
  on public.printer_program_profiles for select to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );
create policy printer_program_profiles_add
  on public.printer_program_profiles for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );
create policy printer_program_profiles_edit
  on public.printer_program_profiles for update to authenticated
  using (app_private.has_printer_control_access(organization_id, branch_id, 'manage'))
  with check (app_private.has_printer_control_access(organization_id, branch_id, 'manage'));

create table public.printer_trigger_bindings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  branch_id uuid not null,
  target_id uuid not null,
  program_profile_id uuid not null,
  trigger_key text not null check (trigger_key ~ '^[a-z0-9][a-z0-9:_-]{0,63}$'),
  action_type text not null check (action_type in (
    'play','pause_resume','cancel','macro','sequence','hotkey','click','launch_app','wait'
  )),
  action_payload jsonb not null default '{}'::jsonb check (
    jsonb_typeof(action_payload) = 'object' and octet_length(action_payload::text) <= 16384
  ),
  enabled boolean not null default true,
  requires_confirmation boolean not null default false,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (program_profile_id, trigger_key),
  unique (id, program_profile_id, target_id, organization_id, branch_id),
  foreign key (target_id, organization_id, branch_id)
    references public.printer_control_targets(id, organization_id, branch_id) on delete restrict,
  foreign key (program_profile_id, target_id, organization_id, branch_id)
    references public.printer_program_profiles(id, target_id, organization_id, branch_id) on delete restrict,
  check (not enabled or action_type in ('play','pause_resume','cancel','macro','sequence'))
);
comment on table public.printer_trigger_bindings is
  'Branch/printer/program-specific mapping from physical or software triggers to validated bridge actions.';
comment on column public.printer_trigger_bindings.action_payload is
  'Bounded JSON parameters. Enabled types are currently limited to calibrated actions, macro, and sequence; unsupported types stay disabled until the bridge has a validated payload contract.';
alter table public.printer_trigger_bindings enable row level security;
revoke all on public.printer_trigger_bindings from anon, authenticated;
grant select, insert on public.printer_trigger_bindings to authenticated;
grant update (action_type, action_payload, enabled, requires_confirmation)
  on public.printer_trigger_bindings to authenticated;
grant all on public.printer_trigger_bindings to service_role;
create trigger printer_trigger_bindings_set_updated_at
  before update on public.printer_trigger_bindings
  for each row execute function app_private.set_printer_control_updated_at();
create index printer_trigger_bindings_branch_profile_idx
  on public.printer_trigger_bindings (organization_id, branch_id, program_profile_id, enabled);
create policy printer_trigger_bindings_read
  on public.printer_trigger_bindings for select to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );
create policy printer_trigger_bindings_add
  on public.printer_trigger_bindings for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );
create policy printer_trigger_bindings_edit
  on public.printer_trigger_bindings for update to authenticated
  using (app_private.has_printer_control_access(organization_id, branch_id, 'manage'))
  with check (app_private.has_printer_control_access(organization_id, branch_id, 'manage'));

create table public.printer_remote_commands (
  id uuid primary key,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  branch_id uuid not null,
  target_id uuid not null,
  printer_asset_id uuid not null,
  device_id uuid not null,
  controller_device_id uuid,
  program_profile_id uuid,
  trigger_id uuid,
  requested_by uuid not null references auth.users(id) on delete restrict,
  source text not null check (source in (
    'web','android-button','android-volume-1x','android-volume-2x','android-volume-3x'
  )),
  action_key text not null check (action_key in (
    'play','pause_resume','cancel','ping','custom_macro','rename_printer','run_sequence','trigger',
    'focus_app','inspect_app','capture_screenshot','run_maintenance','dismiss_alert'
  )),
  payload jsonb not null default '{}'::jsonb check (
    jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 32768
  ),
  status text not null default 'queued' check (status in (
    'queued','delivered','running','succeeded','failed','expired'
  )),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '5 minutes'),
  delivered_at timestamptz,
  started_at timestamptz,
  acknowledged_at timestamptz,
  ack_payload jsonb check (
    ack_payload is null or (jsonb_typeof(ack_payload) = 'object' and octet_length(ack_payload::text) <= 16384)
  ),
  error_message text check (error_message is null or length(error_message) <= 2000),
  foreign key (branch_id, organization_id)
    references public.branches(id, organization_id) on delete restrict,
  foreign key (target_id, printer_asset_id, organization_id, branch_id)
    references public.printer_control_targets(id, printer_asset_id, organization_id, branch_id) on delete restrict,
  foreign key (device_id, organization_id, branch_id)
    references public.printer_controller_devices(id, organization_id, branch_id) on delete restrict,
  foreign key (controller_device_id, organization_id, branch_id)
    references public.printer_controller_devices(id, organization_id, branch_id) on delete restrict,
  foreign key (program_profile_id, target_id, organization_id, branch_id)
    references public.printer_program_profiles(id, target_id, organization_id, branch_id) on delete restrict,
  foreign key (trigger_id, program_profile_id, target_id, organization_id, branch_id)
    references public.printer_trigger_bindings(id, program_profile_id, target_id, organization_id, branch_id) on delete restrict,
  check (expires_at > created_at and expires_at <= created_at + interval '15 minutes'),
  check (trigger_id is null or program_profile_id is not null),
  check (action_key not in ('custom_macro','run_sequence') or program_profile_id is not null),
  check (action_key <> 'trigger' or (program_profile_id is not null and trigger_id is not null)),
  check (status <> 'delivered' or delivered_at is not null),
  check (status <> 'running' or started_at is not null),
  check (status not in ('succeeded','failed') or acknowledged_at is not null)
);
comment on table public.printer_remote_commands is
  'Durable idempotent command history. Clients reuse id as the command ID on retries; expired commands are never replayed automatically.';
alter table public.printer_remote_commands enable row level security;
revoke all on public.printer_remote_commands from anon, authenticated;
grant select, insert on public.printer_remote_commands to authenticated;
grant update (status, delivered_at, started_at, acknowledged_at, ack_payload, error_message)
  on public.printer_remote_commands to authenticated;
grant all on public.printer_remote_commands to service_role;
create index printer_remote_commands_branch_history_idx
  on public.printer_remote_commands (organization_id, branch_id, created_at desc);
create index printer_remote_commands_target_status_idx
  on public.printer_remote_commands (target_id, status, created_at desc);
create index printer_remote_commands_expiry_idx
  on public.printer_remote_commands (expires_at) where status in ('queued','delivered','running');
create policy printer_remote_commands_read
  on public.printer_remote_commands for select to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or exists (
      select 1 from public.printer_controller_devices bridge
      join public.printer_control_targets target
        on target.bridge_device_id = bridge.id
       and target.organization_id = bridge.organization_id
       and target.branch_id = bridge.branch_id
       and target.id = printer_remote_commands.target_id
       and target.printer_asset_id = printer_remote_commands.printer_asset_id
       and target.active
      where bridge.id = printer_remote_commands.device_id
        and bridge.organization_id = printer_remote_commands.organization_id
        and bridge.branch_id = printer_remote_commands.branch_id
        and bridge.device_type = 'windows_bridge'
        and bridge.status = 'active' and bridge.auth_user_id = (select auth.uid())
    )
    or (
      printer_remote_commands.controller_device_id is not null
      and exists (
        select 1 from public.printer_controller_devices controller
        where controller.id = printer_remote_commands.controller_device_id
          and controller.organization_id = printer_remote_commands.organization_id
          and controller.branch_id = printer_remote_commands.branch_id
          and controller.status = 'active' and controller.auth_user_id = (select auth.uid())
      )
    )
  );
create policy printer_remote_commands_request
  on public.printer_remote_commands for insert to authenticated
  with check (
    requested_by = (select auth.uid())
    and status = 'queued'
    and delivered_at is null and started_at is null and acknowledged_at is null
    and ack_payload is null and error_message is null
    and app_private.is_active_printer_target(
      printer_remote_commands.organization_id,
      printer_remote_commands.branch_id,
      printer_remote_commands.target_id,
      printer_remote_commands.printer_asset_id,
      printer_remote_commands.device_id
    )
    and (
      (
        printer_remote_commands.source = 'web'
        and printer_remote_commands.controller_device_id is null
        and app_private.has_printer_control_access(
          printer_remote_commands.organization_id,
          printer_remote_commands.branch_id,
          'control'
        )
      )
      or
      (
        printer_remote_commands.source in (
          'android-button','android-volume-1x','android-volume-2x','android-volume-3x'
        )
        and printer_remote_commands.controller_device_id is not null
        and exists (
          select 1 from public.printer_controller_devices controller
          where controller.id = printer_remote_commands.controller_device_id
            and controller.organization_id = printer_remote_commands.organization_id
            and controller.branch_id = printer_remote_commands.branch_id
            and controller.device_type = 'android_controller'
            and controller.status = 'active'
            and controller.auth_user_id = (select auth.uid())
        )
      )
    )
  );
create policy printer_remote_commands_bridge_ack
  on public.printer_remote_commands for update to authenticated
  using (
    status in ('queued','delivered','running')
    and exists (
      select 1 from public.printer_controller_devices bridge
      join public.printer_control_targets target
        on target.bridge_device_id = bridge.id
       and target.organization_id = bridge.organization_id
       and target.branch_id = bridge.branch_id
       and target.id = printer_remote_commands.target_id
       and target.printer_asset_id = printer_remote_commands.printer_asset_id
       and target.active
      where bridge.id = printer_remote_commands.device_id
        and bridge.organization_id = printer_remote_commands.organization_id
        and bridge.branch_id = printer_remote_commands.branch_id
        and bridge.device_type = 'windows_bridge'
        and bridge.status = 'active' and bridge.auth_user_id = (select auth.uid())
    )
  )
  with check (
    status in ('delivered','running','succeeded','failed','expired')
    and exists (
      select 1 from public.printer_controller_devices bridge
      join public.printer_control_targets target
        on target.bridge_device_id = bridge.id
       and target.organization_id = bridge.organization_id
       and target.branch_id = bridge.branch_id
       and target.id = printer_remote_commands.target_id
       and target.printer_asset_id = printer_remote_commands.printer_asset_id
       and target.active
      where bridge.id = printer_remote_commands.device_id
        and bridge.organization_id = printer_remote_commands.organization_id
        and bridge.branch_id = printer_remote_commands.branch_id
        and bridge.device_type = 'windows_bridge'
        and bridge.status = 'active' and bridge.auth_user_id = (select auth.uid())
    )
  );
create policy printer_remote_commands_web_publish_failure
  on public.printer_remote_commands for update to authenticated
  using (
    status = 'queued'
    and source = 'web'
    and requested_by = (select auth.uid())
    and app_private.has_printer_control_access(organization_id, branch_id, 'control')
  )
  with check (
    status in ('failed','expired')
    and source = 'web'
    and requested_by = (select auth.uid())
    and app_private.has_printer_control_access(organization_id, branch_id, 'control')
  );

create or replace function app_private.enforce_printer_command_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if row(
    new.id, new.organization_id, new.branch_id, new.target_id, new.printer_asset_id,
    new.device_id, new.controller_device_id, new.program_profile_id, new.trigger_id,
    new.requested_by, new.source, new.action_key, new.payload, new.created_at, new.expires_at
  ) is distinct from row(
    old.id, old.organization_id, old.branch_id, old.target_id, old.printer_asset_id,
    old.device_id, old.controller_device_id, old.program_profile_id, old.trigger_id,
    old.requested_by, old.source, old.action_key, old.payload, old.created_at, old.expires_at
  ) then
    raise exception 'Los datos originales de una orden de impresión son inmutables.' using errcode = '42501';
  end if;

  if old.status in ('succeeded','failed','expired') then
    raise exception 'La orden ya tiene un estado final.' using errcode = '42501';
  end if;
  if old.status = new.status then
    raise exception 'La orden ya recibió este estado.' using errcode = '42501';
  end if;
  if not (
    (old.status = 'queued' and new.status in ('delivered','running','succeeded','failed','expired'))
    or (old.status = 'delivered' and new.status in ('running','succeeded','failed','expired'))
    or (old.status = 'running' and new.status in ('succeeded','failed','expired'))
  ) then
    raise exception 'Transición de estado de orden no permitida.' using errcode = '42501';
  end if;

  -- The human web requester may only close their own still-queued command if
  -- broadcast publication fails, or mark it expired after its server expiry.
  -- Bridge ACKs use a separate enrolled-device identity and policy.
  if (select auth.uid()) = old.requested_by and old.source = 'web' then
    if old.status <> 'queued'
       or new.status not in ('failed','expired')
       or new.delivered_at is distinct from old.delivered_at
       or new.started_at is distinct from old.started_at
       or new.ack_payload is distinct from old.ack_payload
       or new.acknowledged_at is null
       or new.error_message is null
       or (new.status = 'expired' and old.expires_at > pg_catalog.now()) then
      raise exception 'El solicitante web solo puede cerrar su orden fallida o vencida.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.enforce_printer_command_transition() from public, anon, authenticated;
create trigger printer_remote_commands_transition_guard
  before update on public.printer_remote_commands
  for each row execute function app_private.enforce_printer_command_transition();

-- Realtime's topic authorizer grants branch members with printer access and
-- enrolled devices whose auth user is still active. No anon/pair-code-only
-- connection can read or publish. Client channels must set private=true.
create or replace function app_private.can_access_printer_realtime_topic(
  p_topic text,
  p_extension text,
  p_operation text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[];
  v_organization_id uuid;
  v_branch_id uuid;
  v_has_device boolean;
begin
  if (select auth.uid()) is null
     or p_extension not in ('broadcast','presence')
     or p_operation not in ('read','write')
     or p_topic !~ '^printer-control:[0-9A-Fa-f-]{36}:[0-9A-Fa-f-]{36}$' then
    return false;
  end if;

  v_parts := string_to_array(p_topic, ':');
  begin
    v_organization_id := v_parts[2]::uuid;
    v_branch_id := v_parts[3]::uuid;
  exception when invalid_text_representation then
    return false;
  end;

  if not exists (
    select 1 from public.branches b
    where b.id = v_branch_id and b.organization_id = v_organization_id and b.active
  ) then
    return false;
  end if;

  select exists (
    select 1 from public.printer_controller_devices d
    where d.organization_id = v_organization_id and d.branch_id = v_branch_id
      and d.auth_user_id = (select auth.uid()) and d.status = 'active'
  ) into v_has_device;

  if p_operation = 'read' then
    return v_has_device
      or app_private.has_printer_control_access(v_organization_id, v_branch_id, 'view');
  end if;

  if p_extension = 'presence' then
    return v_has_device
      or app_private.has_printer_control_access(v_organization_id, v_branch_id, 'control');
  end if;

  return v_has_device
    or app_private.has_printer_control_access(v_organization_id, v_branch_id, 'control');
end;
$$;
revoke all on function app_private.can_access_printer_realtime_topic(text,text,text) from public, anon;
grant execute on function app_private.can_access_printer_realtime_topic(text,text,text) to authenticated;

drop policy if exists printer_control_private_receive on realtime.messages;
create policy printer_control_private_receive
  on realtime.messages for select to authenticated
  using (
    extension in ('broadcast','presence')
    and app_private.can_access_printer_realtime_topic(realtime.topic(), extension, 'read')
  );
drop policy if exists printer_control_private_publish on realtime.messages;
create policy printer_control_private_publish
  on realtime.messages for insert to authenticated
  with check (
    extension in ('broadcast','presence')
    and app_private.can_access_printer_realtime_topic(realtime.topic(), extension, 'write')
  );

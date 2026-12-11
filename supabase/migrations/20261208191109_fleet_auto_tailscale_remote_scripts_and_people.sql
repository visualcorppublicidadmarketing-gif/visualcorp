-- Auto-Tailscale zero-touch enrollment, PC operator/area assignment, and Remote PowerShell/CMD console

alter table app_private.fleet_tailscale_credentials
  add column if not exists auto_enroll_enabled boolean not null default true;

do $$
begin
  if exists (
    select 1
    from pg_constraint
    where conrelid = 'app_private.fleet_tailscale_pin_audit'::regclass
      and conname = 'fleet_tailscale_pin_audit_outcome_check'
  ) then
    alter table app_private.fleet_tailscale_pin_audit
      drop constraint fleet_tailscale_pin_audit_outcome_check;
  end if;

  alter table app_private.fleet_tailscale_pin_audit
    add constraint fleet_tailscale_pin_audit_outcome_check
    check (outcome in ('invalid_pin', 'issued', 'unavailable', 'auto_enroll_ok'));
end $$;

alter table public.printer_controller_devices
  add column if not exists assigned_person text,
  add column if not exists assigned_area text,
  add column if not exists station_role text;

create or replace function public.fleet_tailscale_admin_status(
  p_organization_id uuid,
  p_admin_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cred app_private.fleet_tailscale_credentials%rowtype;
  v_devices jsonb;
begin
  if not app_private.can_manage_fleet_tailscale(p_organization_id, p_admin_user_id) then
    return jsonb_build_object('error', 'access_denied');
  end if;

  select * into v_cred
  from app_private.fleet_tailscale_credentials
  where organization_id = p_organization_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'deviceId', d.id,
        'displayName', d.display_name,
        'assignedPerson', d.assigned_person,
        'assignedArea', d.assigned_area,
        'stationRole', d.station_role,
        'branchId', d.branch_id,
        'status', d.status,
        'lastSeenAt', d.last_seen_at,
        'approved', (a.device_id is not null and a.revoked_at is null and a.auth_user_id = d.auth_user_id),
        'approvedAt', a.approved_at
      )
      order by d.last_seen_at desc nulls last, d.display_name asc
    ),
    '[]'::jsonb
  )
  into v_devices
  from public.printer_controller_devices d
  left join app_private.fleet_tailscale_approvals a on a.device_id = d.id
  where d.organization_id = p_organization_id
    and d.device_type = 'windows_bridge'
    and d.revoked_at is null;

  return jsonb_build_object(
    'configured', v_cred.organization_id is not null,
    'enabled', coalesce(v_cred.enabled, false),
    'autoEnrollEnabled', coalesce(v_cred.auto_enroll_enabled, true),
    'tailnetDnsSuffix', v_cred.tailnet_dns_suffix,
    'configuredAt', v_cred.configured_at,
    'expiresAt', v_cred.expires_at,
    'hasAuthKey', v_cred.vault_secret_id is not null,
    'devices', v_devices
  );
end;
$function$;

drop function if exists public.fleet_tailscale_admin_configure(uuid, uuid, text, text, text, integer, boolean);

create or replace function public.fleet_tailscale_admin_configure(
  p_organization_id uuid,
  p_admin_user_id uuid,
  p_tailnet_dns_suffix text,
  p_auth_key text,
  p_pin_proof_hex text,
  p_expires_days integer default 85,
  p_enabled boolean default true,
  p_auto_enroll_enabled boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_suffix text;
  v_existing app_private.fleet_tailscale_credentials%rowtype;
  v_secret_id uuid;
  v_verifier bytea;
  v_now timestamptz := clock_timestamp();
  v_days integer := greatest(1, least(coalesce(p_expires_days, 85), 89));
begin
  if not app_private.can_manage_fleet_tailscale(p_organization_id, p_admin_user_id) then
    return jsonb_build_object('error', 'access_denied');
  end if;

  v_suffix := lower(regexp_replace(trim(coalesce(p_tailnet_dns_suffix, '')), '\.$', ''));
  if v_suffix !~ '^[a-z0-9][a-z0-9-]{0,62}\.ts\.net$' then
    return jsonb_build_object('error', 'invalid_tailnet_suffix');
  end if;

  select * into v_existing
  from app_private.fleet_tailscale_credentials
  where organization_id = p_organization_id;

  if p_pin_proof_hex is not null and length(trim(p_pin_proof_hex)) > 0 then
    if trim(p_pin_proof_hex) !~ '^[a-f0-9]{64}$' then
      return jsonb_build_object('error', 'invalid_pin_proof');
    end if;
    v_verifier := decode(trim(p_pin_proof_hex), 'hex');
  elsif v_existing.organization_id is not null then
    v_verifier := v_existing.pin_verifier;
  else
    return jsonb_build_object('error', 'pin_required');
  end if;

  if p_auth_key is not null and length(trim(p_auth_key)) > 0 then
    if trim(p_auth_key) !~ '^tskey-auth-[A-Za-z0-9_-]{10,240}$' then
      return jsonb_build_object('error', 'invalid_auth_key');
    end if;
    if v_existing.vault_secret_id is not null then
      perform vault.update_secret(v_existing.vault_secret_id, trim(p_auth_key));
      v_secret_id := v_existing.vault_secret_id;
    else
      v_secret_id := vault.create_secret(
        trim(p_auth_key),
        'fleet_tailscale_pin_' || p_organization_id::text || '_' || extract(epoch from v_now)::bigint::text,
        'Visual Corp Tailscale Auth Key'
      );
    end if;
  elsif v_existing.vault_secret_id is not null then
    v_secret_id := v_existing.vault_secret_id;
  else
    return jsonb_build_object('error', 'auth_key_required');
  end if;

  insert into app_private.fleet_tailscale_credentials (
    organization_id, vault_secret_id, tailnet_dns_suffix, pin_verifier, configured_at, expires_at, enabled, auto_enroll_enabled
  )
  values (
    p_organization_id,
    v_secret_id,
    v_suffix,
    v_verifier,
    v_now,
    v_now + make_interval(days => v_days),
    coalesce(p_enabled, true),
    coalesce(p_auto_enroll_enabled, true)
  )
  on conflict (organization_id) do update set
    vault_secret_id = excluded.vault_secret_id,
    tailnet_dns_suffix = excluded.tailnet_dns_suffix,
    pin_verifier = excluded.pin_verifier,
    configured_at = excluded.configured_at,
    expires_at = excluded.expires_at,
    enabled = excluded.enabled,
    auto_enroll_enabled = excluded.auto_enroll_enabled;

  insert into app_private.fleet_tailscale_approvals (device_id, auth_user_id, approved_at, revoked_at)
  select d.id, d.auth_user_id, v_now, null
  from public.printer_controller_devices d
  where d.organization_id = p_organization_id
    and d.device_type = 'windows_bridge'
    and d.status = 'active'
    and d.revoked_at is null
    and d.auth_user_id is not null
  on conflict (device_id) do update set
    auth_user_id = excluded.auth_user_id,
    approved_at = excluded.approved_at,
    revoked_at = null;

  return public.fleet_tailscale_admin_status(p_organization_id, p_admin_user_id);
end;
$function$;

create or replace function app_private.fleet_tailscale_pin_request(
  p_auth_user_id uuid,
  p_session_id uuid,
  p_device_id uuid,
  p_action text,
  p_pin_proof text,
  p_current_tailnet_dns_suffix text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_organization_id uuid;
  v_approval_revoked timestamptz;
  v_has_approval boolean;
  v_credentials app_private.fleet_tailscale_credentials%rowtype;
  v_now timestamptz;
  v_retry_seconds integer;
  v_difference integer := 0;
  v_proof bytea;
  v_key text;
  v_outcome text;
begin
  if p_action is null or p_action not in ('status', 'redeem') then
    return jsonb_build_object('error', 'invalid_request');
  end if;

  select
    device.organization_id,
    approval.revoked_at,
    (approval.device_id is not null and approval.auth_user_id = device.auth_user_id and approval.revoked_at is null)
  into v_organization_id, v_approval_revoked, v_has_approval
  from public.printer_controller_devices as device
  join public.branches as branch on branch.id = device.branch_id
    and branch.organization_id = device.organization_id and branch.active
  join auth.sessions as session on session.id = p_session_id and session.user_id = device.auth_user_id
  left join app_private.fleet_tailscale_approvals as approval
    on approval.device_id = device.id
  where device.id = p_device_id and device.auth_user_id = p_auth_user_id
    and device.device_type = 'windows_bridge' and device.status = 'active'
    and device.revoked_at is null
    and (session.not_after is null or session.not_after > clock_timestamp())
  for share of device, branch, session;

  if not found or v_approval_revoked is not null then
    return jsonb_build_object('error', 'access_denied');
  end if;

  if p_action = 'status' then
    select * into v_credentials from app_private.fleet_tailscale_credentials
    where organization_id = v_organization_id and enabled and expires_at > clock_timestamp();
    if not found then
      return jsonb_build_object('error', 'unavailable');
    end if;
    if not v_has_approval and not v_credentials.auto_enroll_enabled then
      return jsonb_build_object('error', 'access_denied');
    end if;
    return jsonb_build_object(
      'tailnetDnsSuffix', v_credentials.tailnet_dns_suffix,
      'autoEnrollEnabled', coalesce(v_credentials.auto_enroll_enabled, true)
    );
  end if;

  if not v_has_approval then
    return jsonb_build_object('error', 'access_denied');
  end if;

  select * into v_credentials from app_private.fleet_tailscale_credentials
  where organization_id = v_organization_id and enabled
  for update;

  v_now := clock_timestamp();
  if not found or v_credentials.expires_at <= v_now then
    return jsonb_build_object('error', 'unavailable');
  end if;
  if p_current_tailnet_dns_suffix is not null
    and p_current_tailnet_dns_suffix <> v_credentials.tailnet_dns_suffix then
    return jsonb_build_object('error', 'tailnet_mismatch');
  end if;

  select ceil(extract(epoch from (max(limits.oldest) + interval '15 minutes' - v_now)))::integer
    into v_retry_seconds
  from (
    select min(attempt.occurred_at) as oldest
    from (
      select occurred_at from app_private.fleet_tailscale_pin_audit
      where device_id = p_device_id and occurred_at > v_now - interval '15 minutes'
      order by occurred_at desc limit 5
    ) as attempt
    having count(*) = 5
    union all
    select min(attempt.occurred_at) as oldest
    from (
      select occurred_at from app_private.fleet_tailscale_pin_audit
      where organization_id = v_organization_id and occurred_at > v_now - interval '15 minutes'
      order by occurred_at desc limit 30
    ) as attempt
    having count(*) = 30
  ) as limits;

  if v_retry_seconds > 0 then
    return jsonb_build_object('error', 'rate_limited', 'retryAfterSeconds', v_retry_seconds);
  end if;

  if p_pin_proof is null or p_pin_proof !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('error', 'invalid_request');
  end if;
  v_proof := decode(p_pin_proof, 'hex');
  for i in 0..31 loop
    v_difference := v_difference | (get_byte(v_proof, i) # get_byte(v_credentials.pin_verifier, i));
  end loop;

  if v_difference <> 0 then
    v_outcome := 'invalid_pin';
  else
    select decrypted_secret into v_key
    from vault.decrypted_secrets where id = v_credentials.vault_secret_id;
    if v_key is not null and v_key ~ '^tskey-auth-[A-Za-z0-9_-]{10,240}$' then
      v_outcome := 'issued';
    else
      v_outcome := 'unavailable';
    end if;
  end if;

  insert into app_private.fleet_tailscale_pin_audit (organization_id, device_id, auth_user_id, outcome)
  values (v_organization_id, p_device_id, p_auth_user_id, v_outcome);

  if v_outcome <> 'issued' then
    return jsonb_build_object('error', v_outcome);
  end if;

  return jsonb_build_object(
    'authKey', v_key,
    'tailnetDnsSuffix', v_credentials.tailnet_dns_suffix,
    'expiresAt', v_credentials.expires_at
  );
end;
$function$;

create or replace function public.fleet_tailscale_auto_enroll_request(
  p_device_id uuid,
  p_current_tailnet_dns_suffix text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device public.printer_controller_devices%rowtype;
  v_approval_revoked timestamptz;
  v_credentials app_private.fleet_tailscale_credentials%rowtype;
  v_now timestamptz := clock_timestamp();
  v_key text;
begin
  if p_device_id is null then
    return jsonb_build_object('error', 'invalid_request');
  end if;

  select d.* into v_device
  from public.printer_controller_devices d
  join public.branches b on b.id = d.branch_id
    and b.organization_id = d.organization_id
    and b.active
  where d.id = p_device_id
    and d.device_type = 'windows_bridge'
    and d.status = 'active'
    and d.revoked_at is null
    and d.auth_user_id is not null;

  if not found then
    return jsonb_build_object('error', 'access_denied');
  end if;

  select a.revoked_at into v_approval_revoked
  from app_private.fleet_tailscale_approvals a
  where a.device_id = v_device.id;

  if v_approval_revoked is not null then
    return jsonb_build_object('error', 'access_denied');
  end if;

  select * into v_credentials
  from app_private.fleet_tailscale_credentials
  where organization_id = v_device.organization_id
    and enabled
  for update;

  if not found or v_credentials.expires_at <= v_now or not coalesce(v_credentials.auto_enroll_enabled, true) then
    return jsonb_build_object('error', 'unavailable');
  end if;

  if p_current_tailnet_dns_suffix is not null
    and lower(regexp_replace(trim(p_current_tailnet_dns_suffix), '\.$', '')) <> v_credentials.tailnet_dns_suffix then
    return jsonb_build_object('error', 'tailnet_mismatch');
  end if;

  select decrypted_secret into v_key
  from vault.decrypted_secrets
  where id = v_credentials.vault_secret_id;

  if v_key is null or v_key !~ '^tskey-auth-[A-Za-z0-9_-]{10,240}$' then
    insert into app_private.fleet_tailscale_pin_audit (organization_id, device_id, auth_user_id, outcome)
    values (v_device.organization_id, v_device.id, v_device.auth_user_id, 'unavailable');
    return jsonb_build_object('error', 'unavailable');
  end if;

  insert into app_private.fleet_tailscale_approvals (device_id, auth_user_id, approved_at, revoked_at)
  values (v_device.id, v_device.auth_user_id, v_now, null)
  on conflict (device_id) do update set
    auth_user_id = excluded.auth_user_id,
    approved_at = coalesce(app_private.fleet_tailscale_approvals.approved_at, excluded.approved_at),
    revoked_at = null;

  insert into app_private.fleet_tailscale_pin_audit (organization_id, device_id, auth_user_id, outcome)
  values (v_device.organization_id, v_device.id, v_device.auth_user_id, 'auto_enroll_ok');

  return jsonb_build_object(
    'tailnetDnsSuffix', v_credentials.tailnet_dns_suffix,
    'authKey', v_key,
    'expiresAt', v_credentials.expires_at
  );
end;
$function$;

revoke all on function public.fleet_tailscale_auto_enroll_request(uuid, text) from public, anon, authenticated;
grant execute on function public.fleet_tailscale_auto_enroll_request(uuid, text) to service_role;

drop function if exists public.rename_self_printer_device(text);

create or replace function public.rename_self_printer_device(
  p_display_name text,
  p_assigned_person text default null,
  p_assigned_area text default null,
  p_station_role text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_clean text := left(trim(coalesce(p_display_name, '')), 80);
  v_device public.printer_controller_devices%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if length(v_clean) < 2 then
    return jsonb_build_object('ok', false, 'error', 'invalid_name');
  end if;

  update public.printer_controller_devices
  set display_name = v_clean,
      assigned_person = case
        when p_assigned_person is null then assigned_person
        else nullif(left(trim(p_assigned_person), 80), '')
      end,
      assigned_area = case
        when p_assigned_area is null then assigned_area
        else nullif(left(trim(p_assigned_area), 100), '')
      end,
      station_role = case
        when p_station_role is null then station_role
        else nullif(left(trim(p_station_role), 40), '')
      end,
      last_seen_at = clock_timestamp()
  where auth_user_id = auth.uid()
    and device_type = 'windows_bridge'
    and status = 'active'
    and revoked_at is null
  returning * into v_device;

  if v_device.id is null then
    return jsonb_build_object('ok', false, 'error', 'device_not_found');
  end if;

  return jsonb_build_object(
    'ok', true,
    'deviceId', v_device.id,
    'displayName', v_device.display_name,
    'assignedPerson', v_device.assigned_person,
    'assignedArea', v_device.assigned_area,
    'stationRole', v_device.station_role
  );
end;
$function$;

revoke all on function public.rename_self_printer_device(text, text, text, text) from public, anon;
grant execute on function public.rename_self_printer_device(text, text, text, text) to authenticated, service_role;

create or replace function public.update_printer_device_assignment(
  p_device_id uuid,
  p_display_name text default null,
  p_assigned_person text default null,
  p_assigned_area text default null,
  p_station_role text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device public.printer_controller_devices%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if p_device_id is null then
    return jsonb_build_object('ok', false, 'error', 'device_id_required');
  end if;

  select * into v_device
  from public.printer_controller_devices
  where id = p_device_id
    and revoked_at is null;

  if v_device.id is null then
    return jsonb_build_object('ok', false, 'error', 'device_not_found');
  end if;

  if not app_private.has_printer_control_access(v_device.organization_id, v_device.branch_id, 'manage') then
    return jsonb_build_object('ok', false, 'error', 'access_denied');
  end if;

  update public.printer_controller_devices
  set display_name = coalesce(nullif(left(trim(coalesce(p_display_name, '')), 80), ''), display_name),
      assigned_person = case
        when p_assigned_person is null then assigned_person
        else nullif(left(trim(p_assigned_person), 80), '')
      end,
      assigned_area = case
        when p_assigned_area is null then assigned_area
        else nullif(left(trim(p_assigned_area), 100), '')
      end,
      station_role = case
        when p_station_role is null then station_role
        else nullif(left(trim(p_station_role), 40), '')
      end
  where id = v_device.id
  returning * into v_device;

  return jsonb_build_object(
    'ok', true,
    'deviceId', v_device.id,
    'displayName', v_device.display_name,
    'assignedPerson', v_device.assigned_person,
    'assignedArea', v_device.assigned_area,
    'stationRole', v_device.station_role
  );
end;
$function$;

revoke all on function public.update_printer_device_assignment(uuid, text, text, text, text) from public, anon;
grant execute on function public.update_printer_device_assignment(uuid, text, text, text, text) to authenticated, service_role;

create table if not exists public.fleet_remote_scripts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  branch_id uuid,
  target_device_id uuid not null references public.printer_controller_devices(id) on delete cascade,
  title text not null,
  shell text not null check (shell in ('powershell', 'cmd')),
  script_body text not null,
  run_as_admin boolean not null default true,
  timeout_seconds integer not null default 120,
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'failed', 'timeout', 'cancelled')),
  exit_code integer,
  stdout_log text,
  stderr_log text,
  requested_by uuid,
  requested_by_name text,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_fleet_remote_scripts_target_status_created
  on public.fleet_remote_scripts (target_device_id, status, created_at);

alter table public.fleet_remote_scripts enable row level security;

drop policy if exists fleet_remote_scripts_select on public.fleet_remote_scripts;
create policy fleet_remote_scripts_select on public.fleet_remote_scripts
  for select to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = fleet_remote_scripts.target_device_id
        and d.organization_id = fleet_remote_scripts.organization_id
        and (fleet_remote_scripts.branch_id is null or d.branch_id = fleet_remote_scripts.branch_id)
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
        and d.revoked_at is null
    )
  );

drop policy if exists fleet_remote_scripts_insert on public.fleet_remote_scripts;
create policy fleet_remote_scripts_insert on public.fleet_remote_scripts
  for insert to authenticated
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

drop policy if exists fleet_remote_scripts_update on public.fleet_remote_scripts;
create policy fleet_remote_scripts_update on public.fleet_remote_scripts
  for update to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = fleet_remote_scripts.target_device_id
        and d.organization_id = fleet_remote_scripts.organization_id
        and (fleet_remote_scripts.branch_id is null or d.branch_id = fleet_remote_scripts.branch_id)
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
        and d.revoked_at is null
    )
  )
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = fleet_remote_scripts.target_device_id
        and d.organization_id = fleet_remote_scripts.organization_id
        and (fleet_remote_scripts.branch_id is null or d.branch_id = fleet_remote_scripts.branch_id)
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
        and d.revoked_at is null
    )
  );

drop policy if exists fleet_remote_scripts_delete on public.fleet_remote_scripts;
create policy fleet_remote_scripts_delete on public.fleet_remote_scripts
  for delete to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

create or replace function public.claim_next_fleet_remote_script()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device public.printer_controller_devices%rowtype;
  v_script public.fleet_remote_scripts%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;

  select * into v_device
  from public.printer_controller_devices
  where auth_user_id = auth.uid()
    and device_type = 'windows_bridge'
    and status = 'active'
    and revoked_at is null
  limit 1;

  if v_device.id is null then
    return jsonb_build_object('ok', false, 'error', 'device_not_found');
  end if;

  select * into v_script
  from public.fleet_remote_scripts
  where target_device_id = v_device.id
    and status = 'pending'
  order by created_at asc
  limit 1
  for update skip locked;

  if v_script.id is null then
    return jsonb_build_object('ok', true, 'script', null);
  end if;

  update public.fleet_remote_scripts
  set status = 'running',
      started_at = coalesce(started_at, clock_timestamp())
  where id = v_script.id
  returning * into v_script;

  return jsonb_build_object(
    'ok', true,
    'script', jsonb_build_object(
      'id', v_script.id,
      'title', v_script.title,
      'shell', v_script.shell,
      'scriptBody', v_script.script_body,
      'runAsAdmin', v_script.run_as_admin,
      'timeoutSeconds', v_script.timeout_seconds,
      'requestedByName', v_script.requested_by_name,
      'createdAt', v_script.created_at
    )
  );
end;
$function$;

revoke all on function public.claim_next_fleet_remote_script() from public, anon;
grant execute on function public.claim_next_fleet_remote_script() to authenticated, service_role;

create or replace function public.complete_fleet_remote_script(
  p_script_id uuid,
  p_status text,
  p_exit_code integer,
  p_stdout text,
  p_stderr text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_device public.printer_controller_devices%rowtype;
  v_clean_status text := case
    when p_status in ('completed', 'failed', 'timeout', 'cancelled') then p_status
    else 'failed'
  end;
  v_updated public.fleet_remote_scripts%rowtype;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if p_script_id is null then
    return jsonb_build_object('ok', false, 'error', 'script_id_required');
  end if;

  select * into v_device
  from public.printer_controller_devices
  where auth_user_id = auth.uid()
    and device_type = 'windows_bridge'
    and status = 'active'
    and revoked_at is null
  limit 1;

  if v_device.id is null then
    return jsonb_build_object('ok', false, 'error', 'device_not_found');
  end if;

  update public.fleet_remote_scripts
  set status = v_clean_status,
      exit_code = p_exit_code,
      stdout_log = left(coalesce(p_stdout, ''), 65536),
      stderr_log = left(coalesce(p_stderr, ''), 65536),
      finished_at = clock_timestamp()
  where id = p_script_id
    and target_device_id = v_device.id
  returning * into v_updated;

  if v_updated.id is null then
    return jsonb_build_object('ok', false, 'error', 'script_not_found');
  end if;

  return jsonb_build_object(
    'ok', true,
    'id', v_updated.id,
    'status', v_updated.status,
    'exitCode', v_updated.exit_code
  );
end;
$function$;

revoke all on function public.complete_fleet_remote_script(uuid, text, integer, text, text) from public, anon;
grant execute on function public.complete_fleet_remote_script(uuid, text, integer, text, text) to authenticated, service_role;

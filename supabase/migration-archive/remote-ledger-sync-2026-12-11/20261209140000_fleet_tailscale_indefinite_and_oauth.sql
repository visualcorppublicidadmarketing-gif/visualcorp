-- Vigencia indefinida en Suite + soporte de Tailscale OAuth Client secrets (tskey-client-...)

alter table app_private.fleet_tailscale_credentials
  drop constraint if exists fleet_tailscale_credentials_check;

alter table app_private.fleet_tailscale_credentials
  add constraint fleet_tailscale_credentials_check
  check (expires_at > configured_at);

alter table app_private.fleet_tailscale_credentials
  add column if not exists oauth_tag text not null default 'tag:visualcorp';

update app_private.fleet_tailscale_credentials
set expires_at = '2099-12-31T23:59:59Z'::timestamptz
where expires_at < '2090-01-01T00:00:00Z'::timestamptz;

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
    'indefinite', coalesce(v_cred.expires_at >= '2090-01-01T00:00:00Z'::timestamptz, true),
    'oauthTag', coalesce(v_cred.oauth_tag, 'tag:visualcorp'),
    'hasAuthKey', v_cred.vault_secret_id is not null,
    'devices', v_devices
  );
end;
$function$;

drop function if exists public.fleet_tailscale_admin_configure(uuid, uuid, text, text, text, integer, boolean, boolean);

create or replace function public.fleet_tailscale_admin_configure(
  p_organization_id uuid,
  p_admin_user_id uuid,
  p_tailnet_dns_suffix text,
  p_auth_key text,
  p_pin_proof_hex text,
  p_expires_days integer default 0,
  p_enabled boolean default true,
  p_auto_enroll_enabled boolean default true,
  p_oauth_tag text default 'tag:visualcorp'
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
  v_expires_at timestamptz;
  v_tag text;
begin
  if not app_private.can_manage_fleet_tailscale(p_organization_id, p_admin_user_id) then
    return jsonb_build_object('error', 'access_denied');
  end if;

  v_suffix := lower(regexp_replace(trim(coalesce(p_tailnet_dns_suffix, '')), '\.$', ''));
  if v_suffix !~ '^[a-z0-9][a-z0-9-]{0,62}\.ts\.net$' then
    return jsonb_build_object('error', 'invalid_tailnet_suffix');
  end if;

  v_tag := lower(regexp_replace(trim(coalesce(p_oauth_tag, '')), '\s+', '', 'g'));
  if v_tag = '' then
    v_tag := 'tag:visualcorp';
  elsif left(v_tag, 4) <> 'tag:' then
    v_tag := 'tag:' || v_tag;
  end if;
  if v_tag !~ '^tag:[a-z0-9][a-z0-9_-]{0,48}$' then
    v_tag := 'tag:visualcorp';
  end if;

  if p_expires_days is null or p_expires_days <= 0 then
    v_expires_at := '2099-12-31T23:59:59Z'::timestamptz;
  else
    v_expires_at := v_now + make_interval(days => greatest(1, least(p_expires_days, 36500)));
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
    if trim(p_auth_key) !~ '^tskey-(auth|client)-[A-Za-z0-9_-]{10,240}$' then
      return jsonb_build_object('error', 'invalid_auth_key');
    end if;
    if v_existing.vault_secret_id is not null then
      perform vault.update_secret(v_existing.vault_secret_id, trim(p_auth_key));
      v_secret_id := v_existing.vault_secret_id;
    else
      v_secret_id := vault.create_secret(
        trim(p_auth_key),
        'fleet_tailscale_pin_' || p_organization_id::text || '_' || extract(epoch from v_now)::bigint::text,
        'Visual Corp Tailscale Auth/OAuth Key'
      );
    end if;
  elsif v_existing.vault_secret_id is not null then
    v_secret_id := v_existing.vault_secret_id;
  else
    return jsonb_build_object('error', 'auth_key_required');
  end if;

  insert into app_private.fleet_tailscale_credentials (
    organization_id, vault_secret_id, tailnet_dns_suffix, pin_verifier, configured_at, expires_at, enabled, auto_enroll_enabled, oauth_tag
  )
  values (
    p_organization_id,
    v_secret_id,
    v_suffix,
    v_verifier,
    v_now,
    v_expires_at,
    coalesce(p_enabled, true),
    coalesce(p_auto_enroll_enabled, true),
    v_tag
  )
  on conflict (organization_id) do update set
    vault_secret_id = excluded.vault_secret_id,
    tailnet_dns_suffix = excluded.tailnet_dns_suffix,
    pin_verifier = excluded.pin_verifier,
    configured_at = excluded.configured_at,
    expires_at = excluded.expires_at,
    enabled = excluded.enabled,
    auto_enroll_enabled = excluded.auto_enroll_enabled,
    oauth_tag = excluded.oauth_tag;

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
    if v_key is not null and v_key ~ '^tskey-(auth|client)-[A-Za-z0-9_-]{10,240}$' then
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
    'oauthTag', coalesce(v_credentials.oauth_tag, 'tag:visualcorp'),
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

  if v_key is null or v_key !~ '^tskey-(auth|client)-[A-Za-z0-9_-]{10,240}$' then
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
    'oauthTag', coalesce(v_credentials.oauth_tag, 'tag:visualcorp'),
    'expiresAt', v_credentials.expires_at
  );
end;
$function$;

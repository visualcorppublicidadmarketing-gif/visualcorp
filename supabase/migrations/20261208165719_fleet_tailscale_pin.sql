-- Runtime access is limited to a server RPC backed by Supabase Vault.
create extension if not exists supabase_vault with schema vault;

create table if not exists app_private.fleet_tailscale_credentials (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  vault_secret_id uuid not null unique references vault.secrets(id) on delete restrict,
  tailnet_dns_suffix text not null check (tailnet_dns_suffix ~ '^[a-z0-9][a-z0-9-]{0,62}\.ts\.net$'),
  pin_verifier bytea not null check (octet_length(pin_verifier) = 32),
  configured_at timestamptz not null default now(),
  expires_at timestamptz not null,
  enabled boolean not null default false,
  check (expires_at > configured_at and expires_at <= configured_at + interval '2160 hours')
);

create table if not exists app_private.fleet_tailscale_approvals (
  device_id uuid primary key references public.printer_controller_devices(id) on delete cascade,
  auth_user_id uuid not null references auth.users(id) on delete cascade,
  approved_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table if not exists app_private.fleet_tailscale_pin_audit (
  id bigint generated always as identity primary key,
  organization_id uuid not null,
  device_id uuid not null,
  auth_user_id uuid not null,
  outcome text not null check (outcome in ('invalid_pin', 'issued', 'unavailable')),
  occurred_at timestamptz not null default clock_timestamp()
);

create index if not exists fleet_tailscale_pin_audit_device_time
  on app_private.fleet_tailscale_pin_audit (device_id, occurred_at desc);
create index if not exists fleet_tailscale_pin_audit_org_time
  on app_private.fleet_tailscale_pin_audit (organization_id, occurred_at desc);

alter table app_private.fleet_tailscale_credentials enable row level security;
alter table app_private.fleet_tailscale_approvals enable row level security;
alter table app_private.fleet_tailscale_pin_audit enable row level security;

revoke all on app_private.fleet_tailscale_credentials,
  app_private.fleet_tailscale_approvals, app_private.fleet_tailscale_pin_audit
  from public, anon, authenticated, service_role;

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
as $$
declare
  v_organization_id uuid;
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

  select device.organization_id into v_organization_id
  from public.printer_controller_devices as device
  join public.branches as branch on branch.id = device.branch_id
    and branch.organization_id = device.organization_id and branch.active
  join app_private.fleet_tailscale_approvals as approval
    on approval.device_id = device.id and approval.auth_user_id = device.auth_user_id
  join auth.sessions as session on session.id = p_session_id and session.user_id = device.auth_user_id
  where device.id = p_device_id and device.auth_user_id = p_auth_user_id
    and device.device_type = 'windows_bridge' and device.status = 'active'
    and device.revoked_at is null and approval.revoked_at is null
    and (session.not_after is null or session.not_after > clock_timestamp())
  for share of device, branch, approval, session;

  if not found then
    return jsonb_build_object('error', 'access_denied');
  end if;

  if p_action = 'status' then
    select * into v_credentials from app_private.fleet_tailscale_credentials
    where organization_id = v_organization_id and enabled and expires_at > clock_timestamp();
    if not found then
      return jsonb_build_object('error', 'unavailable');
    end if;
    return jsonb_build_object('tailnetDnsSuffix', v_credentials.tailnet_dns_suffix);
  end if;

  -- Serialize release and attempts across all approved devices for this organization.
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

  -- Sliding windows: every accepted PIN attempt, successful or failed, counts.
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
$$;

revoke all on function app_private.fleet_tailscale_pin_request(uuid, uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant usage on schema app_private to service_role;
grant execute on function app_private.fleet_tailscale_pin_request(uuid, uuid, uuid, text, text, text)
  to service_role;

create or replace function public.fleet_tailscale_pin_request(
  p_auth_user_id uuid,
  p_session_id uuid,
  p_device_id uuid,
  p_action text,
  p_pin_proof text,
  p_current_tailnet_dns_suffix text
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select app_private.fleet_tailscale_pin_request(
    p_auth_user_id, p_session_id, p_device_id, p_action, p_pin_proof, p_current_tailnet_dns_suffix
  );
$$;

revoke all on function public.fleet_tailscale_pin_request(uuid, uuid, uuid, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.fleet_tailscale_pin_request(uuid, uuid, uuid, text, text, text)
  to service_role;

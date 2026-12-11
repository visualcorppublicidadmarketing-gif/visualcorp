-- 1. Grant execute on app_private.can_manage_fleet_tailscale so storage.objects RLS policies do not fail with permission denied during uploads/upserts
grant execute on function app_private.can_manage_fleet_tailscale(uuid, uuid) to authenticated;

-- 2. Reset any failed art queue thumbnails blocked by the permission denied error so workers re-upload WebP immediately
update public.fleet_art_queue
set
  status = 'pending',
  last_error = '',
  worker_hostname = ''
where status = 'failed'
  and last_error ilike '%can_manage_fleet_tailscale%';

-- 3. Align fleet_tailscale_credentials with the active corporate tailnet (visualcorp.publicidad.marketing@gmail.com)
update app_private.fleet_tailscale_credentials
set tailnet_dns_suffix = 'tailf81161.ts.net'
where organization_id = '57b8e2ab-9dd3-491b-9402-7176da9ba98c'
  and tailnet_dns_suffix = 'tail03e2af.ts.net';

-- 4. Also allow any active organization windows_bridge device to auto-approve cleanly when auto_enroll_enabled is true (no manual 403 block on new PCs)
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

  select * into v_credentials from app_private.fleet_tailscale_credentials
  where organization_id = v_organization_id and enabled
  for update;

  v_now := clock_timestamp();
  if not found or v_credentials.expires_at <= v_now then
    return jsonb_build_object('error', 'unavailable');
  end if;

  if not v_has_approval and not coalesce(v_credentials.auto_enroll_enabled, false) then
    return jsonb_build_object('error', 'access_denied');
  end if;

  if p_current_tailnet_dns_suffix is not null
    and lower(regexp_replace(trim(p_current_tailnet_dns_suffix), '\.$', '')) <> v_credentials.tailnet_dns_suffix then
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
      if not v_has_approval then
        insert into app_private.fleet_tailscale_approvals (device_id, auth_user_id, approved_at, revoked_at)
        values (p_device_id, p_auth_user_id, v_now, null)
        on conflict (device_id) do update set
          auth_user_id = excluded.auth_user_id,
          approved_at = coalesce(app_private.fleet_tailscale_approvals.approved_at, excluded.approved_at),
          revoked_at = null;
      end if;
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
$$;

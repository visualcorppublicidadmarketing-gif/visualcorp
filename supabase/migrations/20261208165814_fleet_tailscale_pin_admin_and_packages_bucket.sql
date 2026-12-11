-- Admin management RPCs for Tailscale PIN, device self-naming/share publishing, and installer storage bucket.

create or replace function app_private.can_manage_fleet_tailscale(
  p_organization_id uuid,
  p_admin_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships m
    left join public.access_profiles p
      on p.id = coalesce(m.profile_id, (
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
      ))
      and p.organization_id = m.organization_id
    left join public.access_profile_permissions perm
      on perm.profile_id = p.id
      and perm.module_key = 'printer_remote'
      and perm.action_key = 'manage'
      and perm.enabled
    where m.organization_id = p_organization_id
      and m.user_id = p_admin_user_id
      and m.active
      and (m.role in ('owner', 'admin') or (p.active and perm.profile_id is not null))
  );
$$;

revoke all on function app_private.can_manage_fleet_tailscale(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.fleet_tailscale_admin_status(
  p_organization_id uuid,
  p_admin_user_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
    'tailnetDnsSuffix', v_cred.tailnet_dns_suffix,
    'configuredAt', v_cred.configured_at,
    'expiresAt', v_cred.expires_at,
    'hasAuthKey', v_cred.vault_secret_id is not null,
    'devices', v_devices
  );
end;
$$;

create or replace function public.fleet_tailscale_admin_configure(
  p_organization_id uuid,
  p_admin_user_id uuid,
  p_tailnet_dns_suffix text,
  p_auth_key text,
  p_pin_proof_hex text,
  p_expires_days integer default 85,
  p_enabled boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
    organization_id, vault_secret_id, tailnet_dns_suffix, pin_verifier, configured_at, expires_at, enabled
  )
  values (
    p_organization_id,
    v_secret_id,
    v_suffix,
    v_verifier,
    v_now,
    v_now + make_interval(days => v_days),
    coalesce(p_enabled, true)
  )
  on conflict (organization_id) do update set
    vault_secret_id = excluded.vault_secret_id,
    tailnet_dns_suffix = excluded.tailnet_dns_suffix,
    pin_verifier = excluded.pin_verifier,
    configured_at = excluded.configured_at,
    expires_at = excluded.expires_at,
    enabled = excluded.enabled;

  -- Auto-approve active Windows bridges when configuring PIN if none approved yet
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
$$;

create or replace function public.fleet_tailscale_admin_set_approval(
  p_organization_id uuid,
  p_admin_user_id uuid,
  p_device_id uuid,
  p_approved boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
begin
  if not app_private.can_manage_fleet_tailscale(p_organization_id, p_admin_user_id) then
    return jsonb_build_object('error', 'access_denied');
  end if;

  if p_device_id is null then
    if coalesce(p_approved, true) then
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
    else
      update app_private.fleet_tailscale_approvals a
      set revoked_at = v_now
      from public.printer_controller_devices d
      where a.device_id = d.id
        and d.organization_id = p_organization_id;
    end if;
  else
    if coalesce(p_approved, true) then
      insert into app_private.fleet_tailscale_approvals (device_id, auth_user_id, approved_at, revoked_at)
      select d.id, d.auth_user_id, v_now, null
      from public.printer_controller_devices d
      where d.id = p_device_id
        and d.organization_id = p_organization_id
        and d.device_type = 'windows_bridge'
        and d.status = 'active'
        and d.revoked_at is null
        and d.auth_user_id is not null
      on conflict (device_id) do update set
        auth_user_id = excluded.auth_user_id,
        approved_at = excluded.approved_at,
        revoked_at = null;
    else
      update app_private.fleet_tailscale_approvals a
      set revoked_at = v_now
      from public.printer_controller_devices d
      where a.device_id = p_device_id
        and a.device_id = d.id
        and d.organization_id = p_organization_id;
    end if;
  end if;

  return public.fleet_tailscale_admin_status(p_organization_id, p_admin_user_id);
end;
$$;

revoke all on function public.fleet_tailscale_admin_status(uuid, uuid) from public, anon, authenticated, service_role;
revoke all on function public.fleet_tailscale_admin_configure(uuid, uuid, text, text, text, integer, boolean) from public, anon, authenticated, service_role;
revoke all on function public.fleet_tailscale_admin_set_approval(uuid, uuid, uuid, boolean) from public, anon, authenticated, service_role;
grant execute on function public.fleet_tailscale_admin_status(uuid, uuid) to service_role;
grant execute on function public.fleet_tailscale_admin_configure(uuid, uuid, text, text, text, integer, boolean) to service_role;
grant execute on function public.fleet_tailscale_admin_set_approval(uuid, uuid, uuid, boolean) to service_role;

-- Allow paired Windows bridge devices to update their own friendly display name
create or replace function public.rename_self_printer_device(
  p_display_name text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean text := left(trim(coalesce(p_display_name, '')), 80);
  v_device_id uuid;
begin
  if auth.uid() is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;
  if length(v_clean) < 2 then
    return jsonb_build_object('ok', false, 'error', 'invalid_name');
  end if;

  update public.printer_controller_devices
  set display_name = v_clean,
      last_seen_at = clock_timestamp()
  where auth_user_id = auth.uid()
    and device_type = 'windows_bridge'
    and status = 'active'
    and revoked_at is null
  returning id into v_device_id;

  if v_device_id is null then
    return jsonb_build_object('ok', false, 'error', 'device_not_found');
  end if;

  return jsonb_build_object('ok', true, 'deviceId', v_device_id, 'displayName', v_clean);
end;
$$;

revoke all on function public.rename_self_printer_device(text) from public, anon;
grant execute on function public.rename_self_printer_device(text) to authenticated;

-- Allow paired Windows bridge devices to register/update a shared folder from this PC
create or replace function public.register_self_network_share(
  p_name text,
  p_share_name text,
  p_default_letter text,
  p_lan_host text,
  p_tailscale_host text default null,
  p_notes text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_device public.printer_controller_devices%rowtype;
  v_share_clean text := trim(coalesce(p_share_name, ''));
  v_name_clean text := coalesce(nullif(trim(coalesce(p_name, '')), ''), v_share_clean);
  v_letter text := nullif(upper(left(regexp_replace(coalesce(p_default_letter, ''), '[^A-Za-z]', '', 'g'), 1)), '');
  v_lan text := nullif(trim(coalesce(p_lan_host, '')), '');
  v_ts text := nullif(trim(coalesce(p_tailscale_host, '')), '');
  v_share_id uuid;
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
  if length(v_share_clean) < 1 or (v_lan is null and v_ts is null) then
    return jsonb_build_object('ok', false, 'error', 'invalid_share');
  end if;
  if v_letter is not null then
    v_letter := v_letter || ':';
  end if;

  select id into v_share_id
  from public.fleet_network_shares
  where organization_id = v_device.organization_id
    and branch_id = v_device.branch_id
    and lower(share_name) = lower(v_share_clean)
  limit 1;

  if v_share_id is not null then
    update public.fleet_network_shares
    set host_device_id = v_device.id,
        name = v_name_clean,
        default_letter = coalesce(v_letter, default_letter),
        lan_host = coalesce(v_lan, lan_host),
        tailscale_host = coalesce(v_ts, tailscale_host),
        notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), notes),
        active = true,
        updated_at = clock_timestamp()
    where id = v_share_id;
  else
    insert into public.fleet_network_shares (
      organization_id, branch_id, host_device_id, name, share_name, default_letter, lan_host, tailscale_host, access_mode, auto_mount, active, notes
    ) values (
      v_device.organization_id, v_device.branch_id, v_device.id, v_name_clean, v_share_clean, v_letter, v_lan, v_ts, 'rw', true, true, p_notes
    )
    returning id into v_share_id;
  end if;

  return jsonb_build_object('ok', true, 'shareId', v_share_id);
end;
$$;

revoke all on function public.register_self_network_share(text, text, text, text, text, text) from public, anon;
grant execute on function public.register_self_network_share(text, text, text, text, text, text) to authenticated;

-- Public-read (SHA-256 verified by Windows client) installers bucket for fleet self-extracting / installer packages
insert into storage.buckets (id, name, public, file_size_limit)
values ('fleet-installers', 'fleet-installers', true, 157286400)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit;

do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'fleet_installers_insert'
  ) then
    create policy fleet_installers_insert on storage.objects
      for insert to authenticated
      with check (
        bucket_id = 'fleet-installers'
        and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        and app_private.can_manage_fleet_tailscale(((storage.foldername(name))[1])::uuid, auth.uid())
      );
  end if;

  if not exists (
    select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'fleet_installers_delete'
  ) then
    create policy fleet_installers_delete on storage.objects
      for delete to authenticated
      using (
        bucket_id = 'fleet-installers'
        and (storage.foldername(name))[1] ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        and app_private.can_manage_fleet_tailscale(((storage.foldername(name))[1])::uuid, auth.uid())
      );
  end if;
end $$;

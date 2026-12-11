-- 1. Promote Admin station Marketing (Esteban) to admin_marketing role
update public.printer_controller_devices
set station_role = 'admin_marketing'
where id = '6125555e-80f3-4975-a6e4-b6e858f7d6d7'
  and revoked_at is null;

-- 2. Allow organization admin OR active admin_marketing bridge device to save Zero-Touch Vault secrets
create or replace function public.admin_save_fleet_zero_touch_secrets(
  p_organization_id uuid,
  p_smb_username text default null,
  p_smb_password text default null,
  p_rustdesk_password text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_existing app_private.fleet_zero_touch_secrets%rowtype;
  v_smb_user text;
  v_smb_secret_id uuid;
  v_rd_secret_id uuid;
  v_now timestamptz := clock_timestamp();
  v_is_admin_device boolean := false;
begin
  if p_organization_id is null or v_uid is null then
    raise exception 'Sin autorización para administrar la bóveda 1-Clic.';
  end if;

  select exists (
    select 1
    from public.printer_controller_devices d
    where d.organization_id = p_organization_id
      and d.auth_user_id = v_uid
      and d.device_type = 'windows_bridge'
      and d.status = 'active'
      and d.revoked_at is null
      and d.station_role = 'admin_marketing'
  ) into v_is_admin_device;

  if not v_is_admin_device and not app_private.can_manage_fleet_tailscale(p_organization_id, v_uid) then
    raise exception 'Sin autorización para administrar la bóveda 1-Clic.';
  end if;

  select * into v_existing
  from app_private.fleet_zero_touch_secrets
  where organization_id = p_organization_id;

  v_smb_user := case
    when p_smb_username is not null then left(trim(p_smb_username), 120)
    else coalesce(v_existing.smb_username, '')
  end;

  v_smb_secret_id := v_existing.smb_vault_secret_id;
  if p_smb_password is not null and length(trim(p_smb_password)) > 0 then
    if v_smb_secret_id is not null then
      perform vault.update_secret(v_smb_secret_id, p_smb_password);
    else
      v_smb_secret_id := vault.create_secret(
        p_smb_password,
        'fleet_smb_' || p_organization_id::text || '_' || extract(epoch from v_now)::bigint::text,
        'Visual Corp Zero-Touch SMB Credential'
      );
    end if;
  end if;

  v_rd_secret_id := v_existing.rustdesk_vault_secret_id;
  if p_rustdesk_password is not null and length(trim(p_rustdesk_password)) > 0 then
    if v_rd_secret_id is not null then
      perform vault.update_secret(v_rd_secret_id, p_rustdesk_password);
    else
      v_rd_secret_id := vault.create_secret(
        p_rustdesk_password,
        'fleet_rustdesk_' || p_organization_id::text || '_' || extract(epoch from v_now)::bigint::text,
        'Visual Corp Zero-Touch RustDesk Password'
      );
    end if;
  end if;

  insert into app_private.fleet_zero_touch_secrets (
    organization_id, smb_username, smb_vault_secret_id, rustdesk_vault_secret_id, updated_by, updated_at
  )
  values (
    p_organization_id, v_smb_user, v_smb_secret_id, v_rd_secret_id, v_uid, v_now
  )
  on conflict (organization_id) do update set
    smb_username = excluded.smb_username,
    smb_vault_secret_id = excluded.smb_vault_secret_id,
    rustdesk_vault_secret_id = excluded.rustdesk_vault_secret_id,
    updated_by = excluded.updated_by,
    updated_at = excluded.updated_at;

  return jsonb_build_object(
    'ok', true,
    'smbUsername', v_smb_user,
    'hasSmbCredential', v_smb_secret_id is not null,
    'hasRustdeskPassword', v_rd_secret_id is not null
  );
end;
$$;

-- 3. Fix status/provisioning/auto-sync RPCs so null branch_id does not break device authorization
create or replace function public.get_fleet_zero_touch_status(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_rec app_private.fleet_zero_touch_secrets%rowtype;
begin
  if p_organization_id is null or v_uid is null or not (
    app_private.has_printer_control_access(p_organization_id, null, 'view')
    or exists (
      select 1 from public.printer_controller_devices d
      where d.organization_id = p_organization_id
        and d.auth_user_id = v_uid
        and d.status = 'active'
        and d.revoked_at is null
    )
  ) then
    raise exception 'Sin autorización para consultar el estado 1-Clic.';
  end if;

  select * into v_rec
  from app_private.fleet_zero_touch_secrets
  where organization_id = p_organization_id;

  return jsonb_build_object(
    'ok', true,
    'smbUsername', coalesce(v_rec.smb_username, ''),
    'hasSmbCredential', v_rec.smb_vault_secret_id is not null,
    'hasRustdeskPassword', v_rec.rustdesk_vault_secret_id is not null,
    'updatedAt', v_rec.updated_at
  );
end;
$$;

create or replace function public.get_fleet_provisioning_bundle_for_bridge(
  p_organization_id uuid,
  p_branch_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_rec app_private.fleet_zero_touch_secrets%rowtype;
  v_smb_pass text := '';
  v_rd_pass text := '';
begin
  if p_organization_id is null or v_uid is null or not (
    app_private.has_printer_control_access(p_organization_id, p_branch_id, 'control')
    or exists (
      select 1 from public.printer_controller_devices d
      where d.organization_id = p_organization_id
        and (p_branch_id is null or d.branch_id = p_branch_id)
        and d.auth_user_id = v_uid
        and d.status = 'active'
        and d.revoked_at is null
    )
  ) then
    raise exception 'Sin autorización para aprovisionamiento Zero-Touch.';
  end if;

  select * into v_rec
  from app_private.fleet_zero_touch_secrets
  where organization_id = p_organization_id;

  if v_rec.smb_vault_secret_id is not null then
    select coalesce(decrypted_secret, '') into v_smb_pass
    from vault.decrypted_secrets
    where id = v_rec.smb_vault_secret_id;
  end if;

  if v_rec.rustdesk_vault_secret_id is not null then
    select coalesce(decrypted_secret, '') into v_rd_pass
    from vault.decrypted_secrets
    where id = v_rec.rustdesk_vault_secret_id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'smbUsername', coalesce(v_rec.smb_username, ''),
    'smbPassword', v_smb_pass,
    'rustdeskPassword', v_rd_pass
  );
end;
$$;

create or replace function public.auto_sync_share_tailscale_host(
  p_organization_id uuid,
  p_lan_ip text,
  p_tailscale_ip text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_lan text := trim(coalesce(p_lan_ip, ''));
  v_ts text := trim(coalesce(p_tailscale_ip, ''));
  v_updated integer := 0;
begin
  if p_organization_id is null or v_uid is null or not (
    app_private.has_printer_control_access(p_organization_id, null, 'control')
    or exists (
      select 1 from public.printer_controller_devices d
      where d.organization_id = p_organization_id
        and d.auth_user_id = v_uid
        and d.status = 'active'
        and d.revoked_at is null
    )
  ) then
    raise exception 'Sin autorización para sincronizar host Tailscale.';
  end if;

  if v_lan = '' or v_ts !~ '^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\.(\d{1,3})\.(\d{1,3})$' then
    return jsonb_build_object('ok', true, 'updatedCount', 0);
  end if;

  update public.fleet_network_shares s
  set tailscale_host = v_ts, updated_at = now()
  where s.organization_id = p_organization_id
    and s.active = true
    and trim(coalesce(s.lan_host, '')) = v_lan
    and coalesce(trim(s.tailscale_host), '') <> v_ts;

  get diagnostics v_updated = row_count;
  return jsonb_build_object('ok', true, 'updatedCount', v_updated);
end;
$$;

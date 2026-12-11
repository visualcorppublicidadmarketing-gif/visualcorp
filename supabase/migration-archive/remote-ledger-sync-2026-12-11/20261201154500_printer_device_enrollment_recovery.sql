-- Re-enrollment rotates the device auth identity while preserving the stable
-- device row and any printer-target history. A failed attempt can be retried
-- with a fresh one-time code without creating a duplicate device.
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
  v_registered_device_id uuid;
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

  insert into public.printer_controller_devices as current_device (
    id, organization_id, branch_id, device_type, auth_user_id,
    display_name, status, registered_by
  ) values (
    p_device_id, v_code.organization_id, v_code.branch_id, v_code.device_type,
    p_auth_user_id, trim(p_display_name), 'active', v_code.issued_by
  )
  on conflict (id) do update
  set auth_user_id = excluded.auth_user_id,
      display_name = excluded.display_name,
      status = 'active',
      revoked_at = null
  where current_device.organization_id = excluded.organization_id
    and current_device.branch_id = excluded.branch_id
    and current_device.device_type = excluded.device_type
  returning id into v_registered_device_id;

  if not found then
    raise exception 'Este dispositivo ya está vinculado a otra sucursal o tipo.' using errcode = '23505';
  end if;

  -- Reusing the same bridge restores its existing assignment. A different
  -- bridge must still be released explicitly before it can take this printer.
  if v_code.device_type = 'windows_bridge' and v_code.printer_asset_id is not null then
    select * into v_target
      from public.printer_control_targets t
     where t.organization_id = v_code.organization_id
       and t.branch_id = v_code.branch_id
       and t.printer_asset_id = v_code.printer_asset_id
       and t.active
     for update;

    if found then
      if v_target.bridge_device_id is not null and v_target.bridge_device_id <> p_device_id then
        raise exception 'La impresora ya tiene otro puente asignado. Libera ese vínculo antes de reemplazarlo.' using errcode = '23505';
      end if;
      if v_target.bridge_device_id is null then
        update public.printer_control_targets
           set bridge_device_id = p_device_id, updated_at = now()
         where id = v_target.id;
      end if;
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

-- Retiring a printer removes its live control mapping without deleting the
-- asset, bridge, pairing records, or command history.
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
    raise exception 'Selecciona una impresora válida.' using errcode = '22023';
  end if;

  select * into v_asset
    from public.equipment_assets a
   where a.id = p_asset_id
     and (lower(a.equipment_type) like '%impresor%' or lower(a.equipment_type) like '%plotter%')
   for update;

  if not found or not app_private.has_printer_control_access(v_asset.organization_id, v_asset.branch_id, 'manage') then
    raise exception 'No tienes permiso para retirar esta impresora.' using errcode = '42501';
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
    raise exception 'Revisa el código, nombre y datos de la impresora.' using errcode = '22023';
  end if;

  select * into v_asset
    from public.equipment_assets a
   where a.id = p_asset_id
     and (lower(a.equipment_type) like '%impresor%' or lower(a.equipment_type) like '%plotter%')
   for update;

  if not found or not app_private.has_printer_control_access(v_asset.organization_id, v_asset.branch_id, 'manage') then
    raise exception 'No tienes permiso para editar esta impresora.' using errcode = '42501';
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
     and (lower(a.equipment_type) like '%impresor%' or lower(a.equipment_type) like '%plotter%')
   for update;

  if not found or not app_private.has_printer_control_access(v_asset.organization_id, v_asset.branch_id, 'manage') then
    raise exception 'No tienes permiso para reactivar esta impresora.' using errcode = '42501';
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

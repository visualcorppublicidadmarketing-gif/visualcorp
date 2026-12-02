-- Allow enrolled active devices (own auth_user_id) and authorized managers
-- to update printer_controller_devices.display_name without broadening table UPDATE grants.

create or replace function public.update_printer_device_display_name(
  p_display_name text,
  p_device_id uuid default null
)
returns table (
  id uuid,
  display_name text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_clean_name text := pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_display_name, ''), '\s+', ' ', 'g'));
  v_updated_id uuid;
  v_updated_name text;
begin
  if v_uid is null then
    raise exception 'Debes iniciar sesión para renombrar este dispositivo.'
      using errcode = '42501';
  end if;

  if pg_catalog.char_length(v_clean_name) < 1 or pg_catalog.char_length(v_clean_name) > 120 then
    raise exception 'El nombre personalizado debe tener entre 1 y 120 caracteres.'
      using errcode = '22023';
  end if;

  -- 1. Self-service update from the active enrolled Windows/Android device itself.
  update public.printer_controller_devices as d
     set display_name = v_clean_name
   where d.auth_user_id = v_uid
     and d.status = 'active'
     and (p_device_id is null or d.id = p_device_id)
  returning d.id, d.display_name
       into v_updated_id, v_updated_name;

  if v_updated_id is not null then
    return query select v_updated_id, v_updated_name;
    return;
  end if;

  -- 2. Manager update from Visual Corp Suite for a specific active device in the branch.
  if p_device_id is not null then
    update public.printer_controller_devices as d
       set display_name = v_clean_name
     where d.id = p_device_id
       and d.status = 'active'
       and app_private.has_printer_control_access(d.organization_id, d.branch_id, 'manage')
    returning d.id, d.display_name
         into v_updated_id, v_updated_name;

    if v_updated_id is not null then
      return query select v_updated_id, v_updated_name;
      return;
    end if;
  end if;

  raise exception 'No tienes permisos para renombrar este dispositivo o el dispositivo no está activo.'
    using errcode = '42501';
end;
$$;

revoke all on function public.update_printer_device_display_name(text, uuid) from public, anon;
grant execute on function public.update_printer_device_display_name(text, uuid) to authenticated;

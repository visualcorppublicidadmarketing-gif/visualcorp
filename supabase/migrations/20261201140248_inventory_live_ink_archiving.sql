alter table public.inventory_active_inks
  add column archived_at timestamptz,
  add column archived_by uuid references auth.users(id) on delete set null;

-- Preserve measurements when an old client attempts to delete a channel.
revoke delete on public.inventory_active_inks from public, anon, authenticated;

-- Both existing measurement RPCs (including batch calls) update the channel while
-- holding its row lock. An archived channel rejects the full transaction, including
-- any stock consumption made by a refill.
create function app_private.guard_archived_live_ink()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if old.archived_at is not null and new.archived_at is not null then
    raise exception 'El canal de tinta está archivado.';
  end if;

  if new.archived_at is distinct from old.archived_at then
    new.archived_by := case when new.archived_at is not null then auth.uid() else null end;
  end if;
  return new;
end;
$$;

create trigger inventory_active_inks_preserve_archive
before update of remaining_percent, last_measured_at, archived_at on public.inventory_active_inks
for each row execute function app_private.guard_archived_live_ink();

-- Save an edit as one transaction. RLS still controls which channels can be
-- edited and which branches can receive new channels.
create function public.save_live_ink_printer(
  p_organization_id uuid,
  p_original_name text,
  p_name text,
  p_ink_type text,
  p_branch_id uuid,
  p_channels jsonb,
  p_removed_ids uuid[] default '{}'
)
returns void
language plpgsql
security invoker
set search_path to ''
as $$
declare
  v_channel record;
  v_updated_count integer;
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para configurar tintas.';
  end if;
  if p_branch_id is null then
    raise exception 'Selecciona una sucursal para configurar la impresora.';
  end if;
  if nullif(trim(p_name), '') is null then
    raise exception 'Ingresa el nombre de la impresora.';
  end if;
  if p_channels is null or (jsonb_array_length(p_channels) = 0 and coalesce(cardinality(p_removed_ids), 0) = 0) then
    raise exception 'La impresora debe tener al menos un canal.';
  end if;

  for v_channel in
    select * from jsonb_to_recordset(p_channels) as draft(
      id uuid, color_code text, color_name text, color_hex text, operator_name text,
      tank_capacity_ml numeric, variant_id uuid, remaining_percent numeric
    )
    order by id
  loop
    if v_channel.id is null then
      insert into public.inventory_active_inks (
        organization_id, branch_id, machine_name, ink_type, color_code, color_name,
        color_hex, tank_capacity_ml, variant_id, remaining_percent, operator_name, notes, status
      ) values (
        p_organization_id, p_branch_id, trim(p_name), p_ink_type, v_channel.color_code, v_channel.color_name,
        v_channel.color_hex, v_channel.tank_capacity_ml, v_channel.variant_id,
        v_channel.remaining_percent, coalesce(v_channel.operator_name, ''), 'Canal añadido a ' || trim(p_name),
        case when v_channel.remaining_percent = 0 then 'agotado'
          when v_channel.remaining_percent <= 15 then 'critico'
          when v_channel.remaining_percent <= 30 then 'bajo'
          else 'en_uso' end
      );
    else
      update public.inventory_active_inks
      set machine_name = trim(p_name),
          ink_type = p_ink_type,
          color_code = v_channel.color_code,
          color_name = v_channel.color_name,
          color_hex = v_channel.color_hex,
          tank_capacity_ml = v_channel.tank_capacity_ml,
          variant_id = v_channel.variant_id,
          updated_at = now()
      where id = v_channel.id
        and organization_id = p_organization_id
        and branch_id = p_branch_id
        and machine_name = p_original_name
        and archived_at is null;

      if not found then
        raise exception 'Un canal cambió o ya no está disponible. Actualiza el monitor e inténtalo nuevamente.';
      end if;
    end if;
  end loop;

  if cardinality(p_removed_ids) > 0 then
    update public.inventory_active_inks
    set archived_at = now(), updated_at = now()
    where id = any(p_removed_ids)
      and organization_id = p_organization_id
      and branch_id = p_branch_id
      and machine_name = p_original_name
      and archived_at is null;

    get diagnostics v_updated_count = row_count;
    if v_updated_count <> cardinality(p_removed_ids) then
      raise exception 'Un canal cambió o ya no está disponible. Actualiza el monitor e inténtalo nuevamente.';
    end if;
  end if;
end;
$$;

revoke execute on function public.save_live_ink_printer(uuid, text, text, text, uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.save_live_ink_printer(uuid, text, text, text, uuid, jsonb, uuid[]) to authenticated;

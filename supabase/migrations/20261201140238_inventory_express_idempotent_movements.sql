create table app_private.inventory_express_requests (
  actor_id uuid not null,
  request_id uuid not null,
  payload jsonb not null,
  movement_id uuid,
  quantity_after numeric(14,3),
  primary key (actor_id, request_id),
  check ((movement_id is null) = (quantity_after is null))
);

alter table app_private.inventory_express_requests enable row level security;
revoke all on app_private.inventory_express_requests from public, anon, authenticated, service_role;

-- Both entry points use the same guarded movement and its stock/audit triggers.
create function app_private.write_inventory_movement(
  p_variant_id uuid,
  p_branch_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_reason text,
  p_location_code text,
  p_reference_type text,
  p_reference_id uuid
) returns table (movement_id uuid, quantity_after numeric)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_org uuid;
  v_delta numeric(14,3);
  v_location text;
  v_quantity numeric(14,3);
  v_reserved numeric(14,3);
begin
  if v_actor is null then
    raise exception 'Inicia sesión para registrar el movimiento.';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad debe ser mayor a cero.';
  end if;
  if p_movement_type not in ('receipt', 'consumption', 'return', 'waste') then
    raise exception 'Tipo de movimiento no permitido.';
  end if;

  select organization_id into v_org
  from public.inventory_variants
  where id = p_variant_id and active;

  if v_org is null or not app_private.has_visualcorp_access(v_org, 'inventory', 'edit', p_branch_id) then
    raise exception 'No tienes permiso para mover este artículo en esa sucursal.';
  end if;

  v_location := coalesce(nullif(trim(p_location_code), ''), 'MAIN');
  v_delta := case when p_movement_type in ('receipt', 'return') then p_quantity else -p_quantity end;

  if p_movement_type in ('consumption', 'waste') then
    select quantity, reserved_quantity
      into v_quantity, v_reserved
    from public.inventory_stock
    where organization_id = v_org
      and variant_id = p_variant_id
      and branch_id = p_branch_id
      and location_code = v_location
    for update;

    if not found or coalesce(v_quantity, 0) - coalesce(v_reserved, 0) < p_quantity then
      raise exception 'Existencia disponible insuficiente en la ubicación %.', v_location;
    end if;
  end if;

  insert into public.inventory_movements (
    organization_id, variant_id, branch_id, location_code,
    movement_type, quantity_delta, reason, reference_type, reference_id, created_by
  ) values (
    v_org, p_variant_id, p_branch_id, v_location,
    p_movement_type, v_delta, coalesce(p_reason, ''), p_reference_type, p_reference_id, v_actor
  ) returning id into movement_id;

  select quantity into quantity_after
  from public.inventory_stock
  where organization_id = v_org
    and variant_id = p_variant_id
    and branch_id = p_branch_id
    and location_code = v_location;

  quantity_after := coalesce(quantity_after, 0);
  return next;
end;
$$;

revoke all on function app_private.write_inventory_movement(uuid, uuid, text, numeric, text, text, text, uuid)
  from public, anon, authenticated, service_role;

create or replace function public.record_inventory_movement(
  p_variant_id uuid,
  p_branch_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_reason text,
  p_location_code text default 'MAIN',
  p_reference_type text default null,
  p_reference_id uuid default null
) returns numeric
language sql
security definer
set search_path = ''
as $$
  select movement.quantity_after
  from app_private.write_inventory_movement(
    p_variant_id, p_branch_id, p_movement_type, p_quantity, p_reason,
    p_location_code, p_reference_type, p_reference_id
  ) as movement;
$$;

create function app_private.record_inventory_express_movement(
  p_request_id uuid,
  p_variant_id uuid,
  p_branch_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_reason text,
  p_location_code text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_org uuid;
  v_location text := coalesce(nullif(trim(p_location_code), ''), 'MAIN');
  v_reason text := coalesce(p_reason, '');
  v_inventory_model text;
  v_payload jsonb;
  v_request app_private.inventory_express_requests%rowtype;
  v_movement_id uuid;
  v_quantity_after numeric;
  v_replayed boolean;
begin
  if v_actor is null then
    raise exception 'Inicia sesión para registrar el movimiento.' using errcode = '42501';
  end if;
  if p_request_id is null or p_variant_id is null or p_branch_id is null then
    raise exception 'Falta el identificador del movimiento, artículo o sucursal.' using errcode = '22023';
  end if;
  if p_movement_type is null or p_movement_type not in ('receipt', 'consumption') then
    raise exception 'El registro exprés admite entradas y consumos.' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 99999999999.999
    or p_quantity <> trunc(p_quantity, 3) then
    raise exception 'Ingresa una cantidad positiva válida con hasta tres decimales.' using errcode = '22023';
  end if;

  select organization_id into v_org
  from public.inventory_variants
  where id = p_variant_id;

  if v_org is null or not app_private.has_visualcorp_access(v_org, 'inventory', 'edit', p_branch_id) then
    raise exception 'No tienes permiso para mover este artículo en esa sucursal.' using errcode = '42501';
  end if;

  v_payload := jsonb_build_object(
    'organization_id', v_org,
    'variant_id', p_variant_id,
    'branch_id', p_branch_id,
    'movement_type', p_movement_type,
    'quantity', p_quantity,
    'reason', v_reason,
    'location_code', v_location
  );

  -- A conflicting request waits for the transaction that owns the key. A failed
  -- stock write rolls back the claim, so another attempt can claim it again.
  insert into app_private.inventory_express_requests (actor_id, request_id, payload)
  values (v_actor, p_request_id, v_payload)
  on conflict (actor_id, request_id) do nothing;

  v_replayed := not found;
  if v_replayed then
    select * into strict v_request
    from app_private.inventory_express_requests
    where actor_id = v_actor and request_id = p_request_id;

    if v_request.payload is distinct from v_payload then
      raise exception 'Este identificador ya pertenece a un movimiento con otros datos.' using errcode = '22023';
    end if;

    v_movement_id := v_request.movement_id;
    v_quantity_after := v_request.quantity_after;
  else
    select item.custom_fields->>'inventory_model' into v_inventory_model
    from public.inventory_variants variant
    join public.inventory_items item
      on item.id = variant.item_id and item.organization_id = variant.organization_id
    where variant.id = p_variant_id
    for share of item, variant;

    if v_inventory_model = 'roll' then
      raise exception 'Registra los movimientos de este material desde Libro de rollos.' using errcode = '22023';
    end if;

    select movement.movement_id, movement.quantity_after
      into strict v_movement_id, v_quantity_after
    from app_private.write_inventory_movement(
      p_variant_id, p_branch_id, p_movement_type, p_quantity, v_reason, v_location, null, null
    ) as movement;

    update app_private.inventory_express_requests
    set movement_id = v_movement_id, quantity_after = v_quantity_after
    where actor_id = v_actor and request_id = p_request_id;
  end if;

  return jsonb_build_object(
    'movement_id', v_movement_id,
    'quantity_after', v_quantity_after,
    'replayed', v_replayed
  );
end;
$$;

create function public.record_inventory_express_movement(
  p_request_id uuid,
  p_variant_id uuid,
  p_branch_id uuid,
  p_movement_type text,
  p_quantity numeric,
  p_reason text default null,
  p_location_code text default 'MAIN'
) returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select app_private.record_inventory_express_movement(
    p_request_id, p_variant_id, p_branch_id, p_movement_type, p_quantity, p_reason, p_location_code
  );
$$;

revoke all on function app_private.record_inventory_express_movement(uuid, uuid, uuid, text, numeric, text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.record_inventory_express_movement(uuid, uuid, uuid, text, numeric, text, text)
  from public, anon, authenticated, service_role;
grant execute on function app_private.record_inventory_express_movement(uuid, uuid, uuid, text, numeric, text, text)
  to authenticated;
grant execute on function public.record_inventory_express_movement(uuid, uuid, uuid, text, numeric, text, text)
  to authenticated;

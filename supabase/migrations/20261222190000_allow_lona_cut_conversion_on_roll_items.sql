-- Allow convert_inventory_lona_roll output receipts (reference_type = 'material_cut_conversion')
-- on inventory_model = 'roll' items while preserving every other physical-roll guard.
create or replace function app_private.apply_roll_material_movement()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_inventory_model text;
  v_needed numeric(14,3);
  v_take numeric(14,3);
  v_before numeric(14,3);
  v_after numeric(14,3);
  v_percent numeric(5,2);
  v_roll public.inventory_active_rolls%rowtype;
  v_work_reference text;
begin
  select i.custom_fields->>'inventory_model'
    into v_inventory_model
    from public.inventory_variants iv
    join public.inventory_items i on i.id=iv.item_id and i.organization_id=iv.organization_id
   where iv.id=new.variant_id and iv.organization_id=new.organization_id;
  if v_inventory_model is distinct from 'roll' then return new; end if;

  -- The roll RPC has already created or adjusted its physical row before it
  -- writes the matching aggregate movement.
  if new.reference_type='inventory_roll' then return new; end if;

  -- Longitudinal lona cut conversion creates aggregate output receipts for 107 cm
  -- and 203 cm variants tied to a recorded inventory_roll_cut_conversions row.
  if new.reference_type='material_cut_conversion'
     and new.movement_type='receipt'
     and new.quantity_delta>0
     and new.reference_id is not null
     and exists (
       select 1
         from public.inventory_roll_cut_conversions conv
        where conv.id=new.reference_id
          and conv.organization_id=new.organization_id
          and conv.branch_id=new.branch_id
          and conv.location_code=new.location_code
          and new.variant_id in (conv.output_107_variant_id, conv.output_203_variant_id)
          and new.quantity_delta=conv.input_length_m
     ) then
    return new;
  end if;

  if new.quantity_delta>0 then
    raise exception 'Registra las entradas de este material desde Libro de rollos para identificar cada rollo.';
  end if;
  if new.movement_type not in ('consumption','sale','waste') then
    raise exception 'Los movimientos de rollos deben registrarse desde Libro de rollos o mediante una receta POS.';
  end if;

  v_needed := round(abs(new.quantity_delta),3);
  v_work_reference := coalesce(new.reference_id::text,new.id::text);
  for v_roll in
    select * from public.inventory_active_rolls r
     where r.organization_id=new.organization_id
       and r.variant_id=new.variant_id
       and r.branch_id=new.branch_id
       and r.location_code=new.location_code
       and r.remaining_m>0
     order by case when r.roll_state='machine' then 0 else 1 end,r.created_at,r.id
     for update
  loop
    exit when v_needed<=0;
    v_before := v_roll.remaining_m;
    v_take := least(v_before,v_needed);
    v_after := round(v_before-v_take,3);
    v_percent := case when v_roll.standard_length_m is null then null else round(v_after*100/v_roll.standard_length_m,2) end;
    update public.inventory_active_rolls
       set remaining_m=v_after,remaining_percent=v_percent,remaining_is_estimate=true,
           status=case when v_after=0 then 'agotado' when roll_state='machine' then 'en_uso' else 'en_bodega' end,
           notes=left(coalesce(new.reason,'Consumo estimado de producción'),1000),updated_at=now()
     where id=v_roll.id;
    insert into public.inventory_roll_logs(
      organization_id,roll_id,previous_percent,new_percent,operator_name,notes,created_by,
      previous_m,new_m,event_type,reason,work_reference,previous_state,new_state
    ) values (
      v_roll.organization_id,v_roll.id,v_roll.remaining_percent,v_percent,v_roll.operator_name,
      left(coalesce(new.reason,'Consumo estimado de producción'),1000),new.created_by,
      v_before,v_after,'estimated_consumption',left(coalesce(new.reason,'Consumo estimado de producción'),1000),
      v_work_reference,v_roll.roll_state,v_roll.roll_state
    );
    v_needed := round(v_needed-v_take,3);
  end loop;
  if v_needed>0 then
    raise exception 'El saldo agregado de rollos no alcanza para cubrir el movimiento estimado; revisa el conteo físico antes de continuar.';
  end if;
  return new;
end;
$$;
revoke all on function app_private.apply_roll_material_movement() from public,anon,authenticated;

-- Roll specs presets (editable standard/real/printable widths, 50m default length),
-- non-blocking POS m2 demand tracking (no roll auto-deduction; printer manages roll %),
-- and confirmed reset of Visual Corp active rolls.

create table if not exists public.inventory_roll_presets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  material_name text not null,
  material_family text not null default 'lona' check (material_family in ('lona', 'vinil', 'papel', 'otro')),
  standard_label text not null,
  real_width_cm numeric(8,2) not null check (real_width_cm > 0),
  printable_width_cm numeric(8,2) check (printable_width_cm is null or printable_width_cm > 0),
  standard_length_m numeric(8,2) not null default 50.00 check (standard_length_m > 0),
  is_printable boolean not null default true,
  margin_each_side_cm numeric(6,2) not null default 5.00 check (margin_each_side_cm >= 0),
  notes text not null default '',
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists inventory_roll_presets_org_mat_width_idx
  on public.inventory_roll_presets (organization_id, lower(trim(material_name)), real_width_cm);

alter table public.inventory_roll_presets enable row level security;

drop policy if exists inventory_roll_presets_select on public.inventory_roll_presets;
create policy inventory_roll_presets_select on public.inventory_roll_presets
  for select using (
    app_private.has_visualcorp_access(organization_id, 'inventory', 'view', null)
    or app_private.has_visualcorp_access(organization_id, 'sales', 'view', null)
    or app_private.has_visualcorp_access(organization_id, 'workshop', 'view', null)
  );

drop policy if exists inventory_roll_presets_write on public.inventory_roll_presets;
create policy inventory_roll_presets_write on public.inventory_roll_presets
  for all using (
    app_private.has_visualcorp_access(organization_id, 'inventory', 'edit', null)
  )
  with check (
    app_private.has_visualcorp_access(organization_id, 'inventory', 'edit', null)
  );

-- Seed confirmed Visual Corp roll presets (idempotent)
do $$
declare
  v_org uuid;
begin
  select id into v_org from public.organizations where slug = 'visual-corp' limit 1;
  if v_org is null then return; end if;

  insert into public.inventory_roll_presets (
    organization_id, material_name, material_family, standard_label,
    real_width_cm, printable_width_cm, standard_length_m, is_printable, margin_each_side_cm, notes
  ) values
    (v_org, 'Lona Ec Standar', 'lona', '3,20 m', 320, 310, 50, true, 5, ''),
    (v_org, 'Lona Ec Standar', 'lona', '2,10 m', 210, 200, 50, true, 5, ''),
    (v_org, 'Lona Ec Standar', 'lona', '1,10 m', 110, 100, 50, true, 5, ''),
    (v_org, 'Op Mate', 'lona', '3,20 m', 320, 310, 50, true, 5, ''),
    (v_org, 'Microperforado', 'vinil', '1,20 m', 127, 100, 50, true, 5, 'Medida estándar 1,20 m · 127 cm real'),
    (v_org, 'Vinil', 'vinil', '1,06 m', 106, 100, 50, true, 5, ''),
    (v_org, 'Vinil', 'vinil', '1,27 m', 127, 120, 50, true, 5, ''),
    (v_org, 'Vinil Transparente', 'vinil', '1,06 m', 106, 100, 50, true, 5, ''),
    (v_org, 'Vinil Transparente', 'vinil', '1,27 m', 127, 120, 50, true, 5, ''),
    (v_org, 'Vinil Mate', 'vinil', '1,06 m', 106, 100, 50, true, 5, ''),
    (v_org, 'Vinil Mate', 'vinil', '1,27 m', 127, 120, 50, true, 5, ''),
    (v_org, 'Vinil Reflectivo', 'vinil', '1,27 m', 127, 120, 50, true, 5, ''),
    (v_org, 'Tela Sintética', 'otro', '1,27 m', 127, 120, 50, true, 5, ''),
    (v_org, 'Arenado', 'vinil', '1,27 m', 127, 120, 50, true, 5, ''),
    (v_org, 'Backlight', 'lona', '1,27 m', 127, 120, 50, true, 5, ''),
    (v_org, 'Traslúcida', 'vinil', '0,90 m', 90, 80, 50, true, 5, ''),
    (v_org, 'Traslúcida', 'vinil', '1,10 m', 110, 100, 50, true, 5, ''),
    (v_org, 'Traslúcida', 'vinil', '1,20 m', 120, 110, 50, true, 5, ''),
    (v_org, 'Transfer', 'otro', '1,20 m', 120, null, 50, false, 0, 'Solo para transferir vinil cortado; no se imprime.')
  on conflict (organization_id, lower(trim(material_name)), real_width_cm) do nothing;
end;
$$;

-- Non-blocking area demand tracking: POS records m2 demand without requiring roll width
-- or auto-deducting roll meters (printer decides roll & updates % manually).
CREATE OR REPLACE FUNCTION app_private.consume_catalog_recipe_materials()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := (select auth.uid());
  v_org uuid := new.organization_id;
  v_sale public.sales%rowtype;
  v_recipe record;
  v_location text;
  v_required numeric(14,3);
  v_available numeric(14,3);
  v_fulfilled numeric(14,3);
  v_reserved numeric(14,3);
  v_reserved_before numeric(14,3);
  v_backordered numeric(14,3);
begin
  if new.catalog_product_id is null then return new; end if;
  select * into v_sale from public.sales where id=new.sale_id and organization_id=v_org;
  if not found then raise exception 'No encontramos la venta vinculada al consumo.'; end if;

  for v_recipe in
    select r.id,r.inventory_variant_id,r.branch_id,r.location_code,r.calculation_mode,
           r.quantity_per_basis,r.waste_percent,r.fulfillment_stage,iv.attributes,i.base_unit
    from public.catalog_material_recipes r
    join public.inventory_variants iv on iv.id=r.inventory_variant_id and iv.organization_id=r.organization_id and iv.active
    join public.inventory_items i on i.id=iv.item_id and i.organization_id=iv.organization_id and i.active
    where r.organization_id=v_org and r.catalog_product_id=new.catalog_product_id
      and r.branch_id=v_sale.branch_id and r.active
    order by r.id
  loop
    if new.variant_id is not null and new.variant_id=v_recipe.inventory_variant_id then
      raise exception 'El mismo artículo está vinculado como producto vendido y material consumido. Revisa el vínculo de inventario.';
    end if;

    v_location := coalesce(nullif(v_recipe.location_code,''),'MAIN');

    if v_recipe.calculation_mode='area_to_linear' then
      -- Track exact m2 demand for the printer without blocking on roll width or auto-deducting roll meters.
      v_required := ceil((new.quantity * greatest(coalesce(v_recipe.quantity_per_basis, 1), 0)) * 1000) / 1000;
      if v_required <= 0 then continue; end if;
      insert into public.sale_material_consumptions
        (organization_id,sale_id,sale_line_id,recipe_id,variant_id,branch_id,location_code,calculation_mode,fulfillment_stage,quantity,fulfilled_quantity,reserved_quantity,backordered_quantity,released_quantity,status,created_by)
      values (v_org,new.sale_id,new.id,v_recipe.id,v_recipe.inventory_variant_id,v_recipe.branch_id,v_location,
        v_recipe.calculation_mode,v_recipe.fulfillment_stage,v_required,0,0,v_required,0,'backordered',v_user);
      continue;
    end if;

    if v_recipe.calculation_mode='explicit_quantity' then
      if (select count(*) from jsonb_array_elements(new.material_requests) entry(value)
          where entry.value->>'recipe_id'=v_recipe.id::text)<>1 then
        raise exception 'Ingresa una sola cantidad explícita para cada acabado variable.' using errcode='22023';
      end if;
      select nullif(entry.value->>'quantity','')::numeric into v_required
      from jsonb_array_elements(new.material_requests) entry(value)
      where entry.value->>'recipe_id'=v_recipe.id::text;
      if v_required is null or v_required<=0 or v_required>1000000 then
        raise exception 'Ingresa una cantidad total válida para cada acabado variable.' using errcode='22023';
      end if;
    else
      v_required := ceil((new.quantity*v_recipe.quantity_per_basis)*1000)/1000;
    end if;

    if v_required<=0 then continue; end if;
    perform 1 from public.inventory_variants where id=v_recipe.inventory_variant_id and organization_id=v_org for update;
    select coalesce(sum(s.quantity-s.reserved_quantity),0) into v_available
      from public.inventory_stock s where s.organization_id=v_org and s.variant_id=v_recipe.inventory_variant_id
        and s.branch_id=v_recipe.branch_id and s.location_code=v_location;
    v_fulfilled := case when v_recipe.fulfillment_stage='sale' then least(v_required,greatest(v_available,0)) else 0 end;
    v_reserved := case when v_recipe.fulfillment_stage='production' then least(v_required,greatest(v_available,0)) else 0 end;
    v_backordered := v_required-v_fulfilled-v_reserved;
    if v_reserved>0 then
      select coalesce(sum(s.reserved_quantity),0) into v_reserved_before
        from public.inventory_stock s where s.organization_id=v_org and s.variant_id=v_recipe.inventory_variant_id
          and s.branch_id=v_recipe.branch_id and s.location_code=v_location;
      update public.inventory_stock s set reserved_quantity=s.reserved_quantity+v_reserved,updated_at=now()
      where s.organization_id=v_org and s.variant_id=v_recipe.inventory_variant_id
        and s.branch_id=v_recipe.branch_id and s.location_code=v_location;
      insert into public.inventory_reservation_audits
        (organization_id,variant_id,branch_id,location_code,previous_quantity,reserved_quantity,note,changed_by)
      values (v_org,v_recipe.inventory_variant_id,v_recipe.branch_id,v_location,v_reserved_before,
        (select reserved_quantity from public.inventory_stock s where s.organization_id=v_org and s.variant_id=v_recipe.inventory_variant_id and s.branch_id=v_recipe.branch_id and s.location_code=v_location),
        'Reserva automática para orden POS '||coalesce(v_sale.sale_code,''),(select auth.uid()));
    end if;
    insert into public.sale_material_consumptions
      (organization_id,sale_id,sale_line_id,recipe_id,variant_id,branch_id,location_code,calculation_mode,fulfillment_stage,quantity,fulfilled_quantity,reserved_quantity,backordered_quantity,released_quantity,status,created_by)
    values (v_org,new.sale_id,new.id,v_recipe.id,v_recipe.inventory_variant_id,v_recipe.branch_id,v_location,
      v_recipe.calculation_mode,v_recipe.fulfillment_stage,v_required,v_fulfilled,v_reserved,v_backordered,0,
      case when v_reserved>0 and v_backordered=0 then 'reserved' when v_fulfilled>0 and v_backordered=0 then 'consumed' else 'backordered' end,v_user);
    if v_fulfilled>0 then
      insert into public.inventory_movements
        (organization_id,variant_id,branch_id,location_code,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
      values (v_org,v_recipe.inventory_variant_id,v_recipe.branch_id,v_location,'consumption',-v_fulfilled,
        'Consumo de materiales de la orden POS','sale',new.sale_id,v_user);
    end if;
  end loop;
  return new;
end;
$function$;

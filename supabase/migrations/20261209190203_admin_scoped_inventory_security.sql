-- Production material RPCs validate workshop, area, assignment, stock and
-- idempotency before writing the inventory ledger. Bypass the generic
-- inventory.edit trigger only for that already-authorized movement insert.
create or replace function app_private.record_production_job_material(
  p_job_id uuid,
  p_step_id uuid,
  p_variant_id uuid,
  p_quantity numeric,
  p_location_code text,
  p_reason text,
  p_idempotency_key uuid,
  p_equipment_asset_id uuid,
  p_kind text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  j public.production_jobs%rowtype;
  s public.production_job_steps%rowtype;
  previous public.production_job_material_usage%rowtype;
  a text;
  available numeric;
  movement uuid;
  result uuid;
  previous_bypass text;
begin
  select * into j from public.production_jobs where id=p_job_id for update;
  select * into s from public.production_job_steps
    where id=p_step_id and job_id=p_job_id and organization_id=j.organization_id for update;
  select code into a from public.areas where id=s.area_id and organization_id=j.organization_id;

  if auth.uid() is null or j.id is null or s.id is null
    or not app_private.has_visualcorp_access(j.organization_id,'workshop','edit',j.branch_id)
    or not app_private.can_work_production_area(j.organization_id,j.branch_id,a,auth.uid())
    or (s.assigned_to is distinct from auth.uid()
      and not app_private.can_coordinate_production(j.organization_id,j.branch_id,auth.uid())) then
    raise exception 'Solo el responsable autorizado puede registrar material de esta etapa.' using errcode='42501';
  end if;
  if p_idempotency_key is null then raise exception 'Falta clave de reintento.'; end if;

  select * into previous from public.production_job_material_usage
    where organization_id=j.organization_id and idempotency_key=p_idempotency_key;
  if found then
    if previous.job_id<>j.id or previous.step_id<>s.id or previous.kind<>p_kind
      or previous.quantity<>p_quantity or previous.equipment_asset_id is distinct from p_equipment_asset_id
      or not exists (select 1 from public.inventory_movements m
        where m.id=previous.movement_id and m.variant_id=p_variant_id and m.location_code=p_location_code) then
      raise exception 'La clave de reintento pertenece a otro movimiento.';
    end if;
    return previous.id;
  end if;
  if j.status not in ('open','needs_review') or s.status not in ('ready','in_progress','blocked') then
    raise exception 'El trabajo o la etapa ya están cerrados.';
  end if;
  if p_kind not in ('consumption','scrap') or p_quantity is null or p_quantity<=0
    or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity<>round(p_quantity,3)
    or length(btrim(p_reason))<3 then
    raise exception 'Indica cantidad válida y motivo.';
  end if;
  if not exists (select 1 from public.inventory_variants v
    join public.inventory_items i on i.id=v.item_id and i.organization_id=v.organization_id
    where v.id=p_variant_id and v.organization_id=j.organization_id and v.active and i.active) then
    raise exception 'Material inválido o inactivo.';
  end if;
  if not exists (select 1 from public.inventory_locations
    where organization_id=j.organization_id and branch_id=j.branch_id and code=p_location_code and active) then
    raise exception 'Ubicación inválida o inactiva.';
  end if;
  if p_equipment_asset_id is not null and not exists (select 1 from public.equipment_assets e
    where e.id=p_equipment_asset_id and e.organization_id=j.organization_id
      and e.branch_id=j.branch_id and e.status<>'Retirado') then
    raise exception 'El equipo no pertenece a esta sucursal.';
  end if;
  select quantity-reserved_quantity into available from public.inventory_stock
    where organization_id=j.organization_id and branch_id=j.branch_id
      and variant_id=p_variant_id and location_code=p_location_code for update;
  if available is null or available<p_quantity then
    raise exception 'Existencia disponible insuficiente después de reservas.';
  end if;

  previous_bypass := current_setting('app.pos_rpc_bypass', true);
  perform set_config('app.pos_rpc_bypass','true',true);
  insert into public.inventory_movements(
    organization_id,variant_id,branch_id,location_code,movement_type,
    quantity_delta,reason,reference_type,reference_id,created_by,equipment_asset_id
  ) values (
    j.organization_id,p_variant_id,j.branch_id,p_location_code,
    case when p_kind='scrap' then 'waste' else 'consumption' end,-p_quantity,
    left(p_reason,1000),case when p_kind='scrap' then 'production_job_scrap' else 'production_job' end,
    j.id,auth.uid(),p_equipment_asset_id
  ) returning id into movement;
  perform set_config('app.pos_rpc_bypass',coalesce(previous_bypass,'false'),true);

  insert into public.production_job_material_usage(
    organization_id,job_id,step_id,equipment_asset_id,movement_id,kind,
    quantity,idempotency_key,reason,created_by
  ) values (
    j.organization_id,j.id,s.id,p_equipment_asset_id,movement,p_kind,
    p_quantity,p_idempotency_key,left(p_reason,1000),auth.uid()
  ) returning id into result;
  insert into public.production_job_events(
    organization_id,job_id,step_id,event_type,details,created_by
  ) values (
    j.organization_id,j.id,s.id,
    case when p_kind='scrap' then 'material_scrap_recorded' else 'material_consumed' end,
    jsonb_build_object('material_usage_id',result,'variant_id',p_variant_id,
      'quantity',p_quantity,'equipment_asset_id',p_equipment_asset_id,'note',left(p_reason,1000)),
    auth.uid()
  );
  return result;
end;
$$;
-- Ink logs inherit the branch boundary of their parent active ink record.
-- The log table intentionally keeps organization_id for tenant filtering, but
-- branch access must be checked through inventory_active_inks.branch_id.
drop policy if exists inventory_ink_logs_select on public.inventory_ink_logs;
create policy inventory_ink_logs_select on public.inventory_ink_logs
  for select to authenticated
  using (
    exists (
      select 1
      from public.inventory_active_inks ink
      where ink.id = inventory_ink_logs.ink_id
        and ink.organization_id = inventory_ink_logs.organization_id
        and app_private.has_visualcorp_access(
          ink.organization_id, 'inventory', 'view', ink.branch_id
        )
    )
  );

drop policy if exists inventory_ink_logs_insert on public.inventory_ink_logs;
create policy inventory_ink_logs_insert on public.inventory_ink_logs
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.inventory_active_inks ink
      where ink.id = inventory_ink_logs.ink_id
        and ink.organization_id = inventory_ink_logs.organization_id
        and app_private.has_visualcorp_access(
          ink.organization_id, 'inventory', 'edit', ink.branch_id
        )
    )
  );
-- Roll logs inherit the branch boundary of their parent physical roll.
-- Keep the insert policy branch-scoped as defense in depth even though the
-- current authenticated role writes through authorized RPCs only.
drop policy if exists inventory_roll_logs_select on public.inventory_roll_logs;
create policy inventory_roll_logs_select on public.inventory_roll_logs
  for select to authenticated
  using (
    exists (
      select 1
      from public.inventory_active_rolls roll
      where roll.id = inventory_roll_logs.roll_id
        and roll.organization_id = inventory_roll_logs.organization_id
        and app_private.has_visualcorp_access(
          roll.organization_id, 'inventory', 'view', roll.branch_id
        )
    )
  );

drop policy if exists inventory_roll_logs_insert on public.inventory_roll_logs;
create policy inventory_roll_logs_insert on public.inventory_roll_logs
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.inventory_active_rolls roll
      where roll.id = inventory_roll_logs.roll_id
        and roll.organization_id = inventory_roll_logs.organization_id
        and app_private.has_visualcorp_access(
          roll.organization_id, 'inventory', 'edit', roll.branch_id
        )
    )
  );
REVOKE SELECT ON public.inventory_active_inks, public.inventory_roll_logs FROM anon;

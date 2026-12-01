-- Fix the purchasing overview query: every selected order field is grouped
-- explicitly so PostgreSQL does not reject the aggregate query.
create or replace function public.get_purchasing_dashboard(
  p_organization_id uuid, p_branch_id uuid, p_period_start date, p_period_end date
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb;
begin
  if auth.uid() is null or p_period_start is null or p_period_end is null
     or p_period_end<p_period_start or p_period_end-p_period_start>370 then
    raise exception 'El periodo seleccionado no es válido.' using errcode='22023';
  end if;
  if p_branch_id is not null and not app_private.has_visualcorp_access(p_organization_id,'purchases','view',p_branch_id) then
    raise exception 'No tienes acceso a la sucursal seleccionada.' using errcode='42501';
  end if;
  with scoped_orders as (
    select o.* from public.purchase_orders o
    where o.organization_id=p_organization_id and (p_branch_id is null or o.branch_id=p_branch_id)
      and app_private.has_visualcorp_access(o.organization_id,'purchases','view',o.branch_id)
  ),
  order_amounts as (
    select o.id,o.supplier_id,o.status,o.expected_date,o.submitted_at,
      (o.submitted_at at time zone 'America/Guayaquil')::date as submitted_local_date,
      coalesce(sum(l.quantity_ordered*l.unit_cost),0)::numeric(14,2) as ordered_value,
      coalesce(sum(l.quantity_received*l.unit_cost),0)::numeric(14,2) as received_value,
      coalesce(sum((l.quantity_ordered-l.quantity_received)*l.unit_cost),0)::numeric(14,2) as outstanding_value
    from scoped_orders o left join public.purchase_order_lines l on l.purchase_order_id=o.id and l.organization_id=o.organization_id
    group by o.id,o.supplier_id,o.status,o.expected_date,o.submitted_at
  ),
  final_receipts as (
    select r.purchase_order_id,max(r.received_at) as received_at
    from public.purchase_receipts r
    join scoped_orders o on o.id=r.purchase_order_id and o.organization_id=r.organization_id
    group by r.purchase_order_id
  ),
  supplier_payments as (
    select payment.id,payment.amount
    from public.finance_expense_payments payment
    join public.finance_expenses expense on expense.id=payment.expense_id and expense.organization_id=payment.organization_id
    join scoped_orders o on o.id=expense.purchase_order_id and o.organization_id=expense.organization_id
    where expense.status<>'void'
      and (payment.paid_at at time zone 'America/Guayaquil')::date between p_period_start and p_period_end
      and (
        (expense.branch_id is null and app_private.has_visualcorp_access_orgwide(expense.organization_id,'finance','view'))
        or (expense.branch_id is not null and app_private.has_visualcorp_access(expense.organization_id,'finance','view',expense.branch_id))
      )
      and (p_branch_id is null or expense.branch_id=p_branch_id)
  ),
  selected_period as (
    select a.* from order_amounts a where a.submitted_local_date between p_period_start and p_period_end and a.status<>'cancelled'
  ),
  monthly as (
    select to_char(date_trunc('month',a.submitted_local_date)::date,'YYYY-MM') as month,
      sum(a.ordered_value)::numeric(14,2) as committed,
      sum(a.received_value)::numeric(14,2) as received
    from selected_period a group by date_trunc('month',a.submitted_local_date)::date
    order by date_trunc('month',a.submitted_local_date)::date
  ),
  suppliers as (
    select s.id,s.name,count(*)::integer as orders,sum(a.ordered_value)::numeric(14,2) as committed
    from selected_period a join public.suppliers s on s.id=a.supplier_id and s.organization_id=p_organization_id
    group by s.id,s.name order by sum(a.ordered_value) desc,s.name limit 5
  ),
  punctuality as (
    select count(*)::integer as sample,
      count(*) filter (where (fr.received_at at time zone 'America/Guayaquil')::date<=a.expected_date)::integer as on_time
    from selected_period a join final_receipts fr on fr.purchase_order_id=a.id
    where a.status='received' and a.expected_date is not null
  ),
  lead_time as (
    select percentile_cont(0.5) within group (order by extract(epoch from (fr.received_at-a.submitted_at))::double precision/86400.0) as median_days,
      count(*)::integer as sample
    from selected_period a join final_receipts fr on fr.purchase_order_id=a.id
    where a.status='received' and a.submitted_at is not null and fr.received_at>=a.submitted_at
  )
  select jsonb_build_object(
    'confirmedValue',coalesce((select sum(ordered_value) from selected_period),0),
    'ordersInPeriod',coalesce((select count(*) from selected_period),0),
    'receivedValue',coalesce((select sum(received_value) from selected_period),0),
    'paidDocumented',coalesce((select sum(amount) from supplier_payments),0),
    'paymentSample',coalesce((select count(*) from supplier_payments),0),
    'outstandingValue',coalesce((select sum(outstanding_value) from order_amounts where status in ('ordered','partially_received')),0),
    'overdueCount',coalesce((select count(*) from order_amounts where status in ('ordered','partially_received') and expected_date<(now() at time zone 'America/Guayaquil')::date),0),
    'overdueValue',coalesce((select sum(outstanding_value) from order_amounts where status in ('ordered','partially_received') and expected_date<(now() at time zone 'America/Guayaquil')::date),0),
    'onTimeCount',coalesce((select on_time from punctuality),0),
    'onTimeSample',coalesce((select sample from punctuality),0),
    'onTimePercent',case when coalesce((select sample from punctuality),0)=0 then null else round(100.0*(select on_time from punctuality)/(select sample from punctuality),1) end,
    'medianLeadDays',case when (select sample from lead_time)=0 then null else round((select median_days from lead_time)::numeric,1) end,
    'leadTimeSample',coalesce((select sample from lead_time),0),
    'monthly',coalesce((select jsonb_agg(to_jsonb(monthly) order by month) from monthly),'[]'::jsonb),
    'suppliers',coalesce((select jsonb_agg(to_jsonb(suppliers) order by committed desc,name) from suppliers),'[]'::jsonb),
    'branches',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'code',b.code,'name',b.name) order by b.name)
      from public.branches b where b.organization_id=p_organization_id and b.active
        and app_private.has_visualcorp_access(b.organization_id,'purchases','view',b.id)),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.get_purchasing_dashboard(uuid,uuid,date,date) from public,anon;
grant execute on function public.get_purchasing_dashboard(uuid,uuid,date,date) to authenticated;

-- Equipment reads and writes follow the inventory permission profile and branch scope.
drop policy if exists equipment_areas_read on public.equipment_areas;
create policy equipment_areas_read on public.equipment_areas for select to authenticated
  using (
    app_private.has_visualcorp_access(organization_id,'inventory','view',null)
    or app_private.has_visualcorp_access(organization_id,'workshop','view',null)
  );
drop policy if exists equipment_areas_add on public.equipment_areas;
drop policy if exists equipment_areas_update on public.equipment_areas;
create policy equipment_areas_add on public.equipment_areas for insert to authenticated
  with check (app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit'));
create policy equipment_areas_update on public.equipment_areas for update to authenticated
  using (app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit'))
  with check (app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit'));

drop policy if exists equipment_assets_read on public.equipment_assets;
create policy equipment_assets_read on public.equipment_assets for select to authenticated
  using (
    (
      branch_id is null
      and (
        app_private.has_visualcorp_access_orgwide(organization_id,'inventory','view')
        or app_private.has_visualcorp_access_orgwide(organization_id,'workshop','view')
      )
    )
    or (
      branch_id is not null
      and (
        app_private.has_visualcorp_access(organization_id,'inventory','view',branch_id)
        or app_private.has_visualcorp_access(organization_id,'workshop','view',branch_id)
        or (
          (equipment_type ilike '%impresor%' or equipment_type ilike '%plotter%')
          and app_private.has_printer_control_access(organization_id,branch_id,'view')
        )
      )
    )
  );
drop policy if exists equipment_assets_add on public.equipment_assets;
drop policy if exists equipment_assets_update on public.equipment_assets;
create policy equipment_assets_add on public.equipment_assets for insert to authenticated
  with check (
    created_by=(select auth.uid())
    and (
      (branch_id is null and app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit'))
      or (branch_id is not null and app_private.has_visualcorp_access(organization_id,'inventory','edit',branch_id))
    )
  );
drop policy if exists equipment_assets_printer_control_add on public.equipment_assets;
create policy equipment_assets_printer_control_add on public.equipment_assets for insert to authenticated
  with check (
    created_by=(select auth.uid())
    and branch_id is not null
    and (equipment_type ilike '%impresor%' or equipment_type ilike '%plotter%')
    and app_private.has_printer_control_access(organization_id,branch_id,'manage')
  );
create policy equipment_assets_update on public.equipment_assets for update to authenticated
  using (
    (branch_id is null and app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit'))
    or (branch_id is not null and app_private.has_visualcorp_access(organization_id,'inventory','edit',branch_id))
  )
  with check (
    (branch_id is null and app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit'))
    or (branch_id is not null and app_private.has_visualcorp_access(organization_id,'inventory','edit',branch_id))
  );

create or replace function public.update_equipment_asset_status_from_operations(
  p_asset_id uuid,
  p_status text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_organization_id uuid; v_branch_id uuid; v_current_status text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para cambiar el estado del equipo.' using errcode='42501'; end if;
  if p_status is null or p_status not in ('Por verificar','Operativo','En mantenimiento','Fuera de servicio') then
    raise exception 'El estado operativo no es válido.' using errcode='22023';
  end if;
  select asset.organization_id,asset.branch_id,asset.status into v_organization_id,v_branch_id,v_current_status
  from public.equipment_assets asset where asset.id=p_asset_id for update;
  if not found then raise exception 'El equipo ya no está disponible.' using errcode='P0002'; end if;
  if v_current_status='Retirado' then raise exception 'No se puede cambiar el estado de un equipo retirado.' using errcode='42501'; end if;
  if v_branch_id is null then
    if not (
      app_private.has_visualcorp_access_orgwide(v_organization_id,'inventory','edit')
      or app_private.has_visualcorp_access_orgwide(v_organization_id,'workshop','edit')
    ) then raise exception 'No tienes permiso para cambiar este equipo.' using errcode='42501'; end if;
  elsif not (
    app_private.has_visualcorp_access(v_organization_id,'inventory','edit',v_branch_id)
    or app_private.has_visualcorp_access(v_organization_id,'workshop','edit',v_branch_id)
  ) then raise exception 'No tienes permiso para cambiar este equipo.' using errcode='42501';
  end if;
  update public.equipment_assets set status=p_status,updated_at=now() where id=p_asset_id;
  return p_asset_id;
end;
$$;
revoke all on function public.update_equipment_asset_status_from_operations(uuid,text) from public,anon;
grant execute on function public.update_equipment_asset_status_from_operations(uuid,text) to authenticated;

-- Seed only missing catalog rows; reruns must not overwrite operator changes.
create or replace function public.seed_visualcorp_ink_inventory()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_item_count integer; v_variant_count integer;
begin
  if (select auth.uid()) is null then raise exception 'Inicia sesión para preparar el catálogo de tintas.'; end if;
  select id into v_org from public.organizations where slug='visual-corp';
  if v_org is null or not app_private.has_visualcorp_access_orgwide(v_org,'inventory','edit') then
    raise exception 'Tu perfil no permite preparar el catálogo de tintas.';
  end if;

  insert into public.inventory_categories (organization_id,code,name)
  values (v_org,'CAT-IMP-TINTAS','Tintas de impresión'),(v_org,'CAT-SUB-TINTAS','Tintas de sublimación')
  on conflict (organization_id,code) do nothing;

  with seed(sku,name,description,item_type,category_code,area_code,base_unit,reference_image_url,custom_fields,tags) as (values
    ('VC-INK-GALAXY-TEE','Tinta Galaxy TEE Eco-Solvent','Tinta eco-solvente de la línea Galaxy TEE; mantener separada de sublimación y tinta acuosa. Compatibilidad exacta depende de tinta y cabezal confirmados.','Tinta eco-solvente','CAT-IMP-TINTAS','IMP_GRAN_FORMATO','botella','https://image.made-in-china.com/2f0j00oRkMGvcdMSqC/2-Years-Durability-Galaxy-Tee-Eco-Solvent-Ink-for-Dx4-Dx5-Dx7-I3200-XP600-Printheads.webp','{"technology":"eco-solvent","brand":"Galaxy","line":"TEE","source_status":"photo_identified_count_pending","count_scope":"photographed_supply_only","count_note":"2 Cyan, 3 Yellow, 1 Magenta explicitly reported by user; branch and shelf pending","compatibility_label_text":"Photo label lists DX4, DX5, DX7, I3200 and XP600; confirm exact formulation/head before use"}'::jsonb,ARRAY['tinta','eco-solvente','galaxy','tee']),
    ('VC-INK-GALAXY-DX-ECO','Tinta Galaxy DX-Eco','Botella observada con etiqueta Galaxy DX-Eco Eco Solvent Ink; color, presentación y existencia total por contar.','Tinta eco-solvente','CAT-IMP-TINTAS','IMP_GRAN_FORMATO','botella','https://tienda.suministrosag.mx/data/images/products/1694188979-TintaGalaxyDX4-DX5cian-min.jpg','{"technology":"eco-solvent","brand":"Galaxy","line":"DX-Eco","source_status":"photo_identified_count_pending","count_note":"Visible container is evidence of product only; total quantity and exact compatibility pending"}'::jsonb,ARRAY['tinta','eco-solvente','galaxy','dx-eco']),
    ('VC-INK-FUSION-SUB','Tinta FUSION para sublimación','Botellas FUSION con etiqueta de tinta para sublimación; las cuatro variantes de color se registran sin saldo hasta conteo.','Tinta de sublimación','CAT-SUB-TINTAS','Sublimación','botella',null,'{"technology":"sublimation","brand":"FUSION","source_status":"photo_identified_count_pending","compatibility_label_text":"Etiqueta indica Epson DX5, DX7, 5113, 4720 e i3200; confirmar modelo de impresora y tinta antes de cargar"}'::jsonb,ARRAY['tinta','sublimación','fusion','epson']),
    ('VC-INK-EPSON-T544','Tinta Epson T544','Botella Epson 544 Cyan visible en foto. Epson Ecuador lista T544 en cuatro colores y compatibilidad con EcoTank L3210.','Tinta acuosa para EcoTank','CAT-IMP-TINTAS','Impresión digital','botella','https://epson.com.ec/Para-el-hogar/Tintas/Botellas-de-Tinta-Epson-T544-AL/i/T544120-AL','{"technology":"aqueous-ink","brand":"Epson","ink_family":"T544","observed_color":"Cyan","photo_observed_count":1,"source_status":"photo_identified_count_pending","photo_count_is_total_stock":false,"compatible_models_verified":["EcoTank L3210"],"source_url":"https://epson.com.ec/i/C11CJ68301"}'::jsonb,ARRAY['tinta','epson','T544','ecotank'])
  )
  insert into public.inventory_items (organization_id,category_id,area_id,sku,name,description,base_unit,item_type,tags,reference_image_url,custom_fields,created_by)
  select v_org,cat.id,area.id,seed.sku,seed.name,seed.description,seed.base_unit,seed.item_type,seed.tags,seed.reference_image_url,seed.custom_fields,null
  from seed
  join public.inventory_categories cat on cat.organization_id=v_org and cat.code=seed.category_code
  left join public.areas area on area.organization_id=v_org and area.code=seed.area_code
  on conflict (organization_id,sku) do nothing;

  with variant_seed(item_sku,color,observed_count) as (values
    ('VC-INK-GALAXY-TEE','Cyan',2),('VC-INK-GALAXY-TEE','Yellow',3),('VC-INK-GALAXY-TEE','Magenta',1),('VC-INK-GALAXY-TEE','Black',null),
    ('VC-INK-GALAXY-DX-ECO','Color por identificar',null),
    ('VC-INK-FUSION-SUB','Cyan',null),('VC-INK-FUSION-SUB','Magenta',null),('VC-INK-FUSION-SUB','Yellow',null),('VC-INK-FUSION-SUB','Black',null),
    ('VC-INK-EPSON-T544','Cyan',1),('VC-INK-EPSON-T544','Magenta',null),('VC-INK-EPSON-T544','Yellow',null),('VC-INK-EPSON-T544','Black',null)
  )
  insert into public.inventory_variants (organization_id,item_id,sku,label,attributes,active)
  select v_org,item.id,item.sku||'-'||upper(regexp_replace(variant_seed.color,'[^A-Za-z0-9]+','-','g')),variant_seed.color,
    jsonb_build_object('color',variant_seed.color,'photo_observed_count',variant_seed.observed_count,'source_status','count_pending','stock_count_required',true,'count_is_stock',false),true
  from variant_seed join public.inventory_items item on item.organization_id=v_org and item.sku=variant_seed.item_sku
  on conflict (organization_id,sku) do nothing;

  select count(*) into v_item_count from public.inventory_items where organization_id=v_org and sku in ('VC-INK-GALAXY-TEE','VC-INK-GALAXY-DX-ECO','VC-INK-FUSION-SUB','VC-INK-EPSON-T544');
  select count(*) into v_variant_count from public.inventory_variants where organization_id=v_org and sku like 'VC-INK-%';
  return jsonb_build_object('items',v_item_count,'variants',v_variant_count,'stock_created',false);
end;
$$;
revoke all on function public.seed_visualcorp_ink_inventory() from public,anon;
grant execute on function public.seed_visualcorp_ink_inventory() to authenticated;

create or replace function public.seed_visualcorp_ink_catalog_extensions()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_items integer; v_variants integer;
begin
  if (select auth.uid()) is null then raise exception 'Inicia sesión para preparar el catálogo de consumibles.'; end if;
  select id into v_org from public.organizations where slug='visual-corp';
  if v_org is null or not app_private.has_visualcorp_access_orgwide(v_org,'inventory','edit') then
    raise exception 'Tu perfil no permite preparar el catálogo de consumibles.';
  end if;
  insert into public.inventory_categories (organization_id,code,name)
  values (v_org,'CAT-IMP-TINTAS','Tintas de impresión')
  on conflict (organization_id,code) do nothing;

  with seed(sku,name,description,item_type,custom_fields,tags) as (values
    ('VC-INK-EPSON-T664','Tinta Epson T664','Familia de botellas Epson T664; existencia y compatibilidad con impresoras Visual Corp pendientes de verificar. No confundir con el código 644, que no se ha podido confirmar en etiqueta ni catálogo oficial.','Tinta acuosa para EcoTank','{"brand":"Epson","ink_family":"T664","technology":"aqueous-ink","source_status":"catalog_suggestion","stock_count_required":true,"compatible_models_pending":true,"source_url":"https://epson.com.ec/Para-el-hogar/Tintas/Botellas-de-Tinta-Epson-T664/i/T664"}'::jsonb,ARRAY['tinta','epson','T664','existencia pendiente']),
    ('VC-TONER-RICOH-MPC3503','Tóner Ricoh MP C3503','Tóner de color para la multifunción Ricoh MP C3503 fotografiada. Registrar cada color por separado; cantidad y código del cartucho local pendientes de comprobar.','Tóner láser','{"brand":"Ricoh","family":"MP C3503","technology":"laser-toner","source_status":"catalog_suggestion","stock_count_required":true,"compatible_model_verified":"MP C3503","source_url":"https://assets.ricoh-usa.com/j2jqn9lauv41/2zrkgxs485tRgOCQWNKQK7/61de9b8e50e78c9d91670ed6ed1a14a3/mpc3503.pdf"}'::jsonb,ARRAY['tóner','láser','ricoh','MP C3503','existencia pendiente'])
  )
  insert into public.inventory_items (organization_id,category_id,sku,name,description,base_unit,item_type,tags,custom_fields,created_by)
  select v_org,c.id,seed.sku,seed.name,seed.description,'unidad',seed.item_type,seed.tags,seed.custom_fields,null
  from seed join public.inventory_categories c on c.organization_id=v_org and c.code='CAT-IMP-TINTAS'
  on conflict (organization_id,sku) do nothing;

  with ink(item_sku,color) as (values
    ('VC-INK-EPSON-T664','Cyan'),('VC-INK-EPSON-T664','Magenta'),('VC-INK-EPSON-T664','Yellow'),('VC-INK-EPSON-T664','Black'),
    ('VC-TONER-RICOH-MPC3503','Cyan'),('VC-TONER-RICOH-MPC3503','Magenta'),('VC-TONER-RICOH-MPC3503','Yellow'),('VC-TONER-RICOH-MPC3503','Black')
  )
  insert into public.inventory_variants (organization_id,item_id,sku,label,attributes,active)
  select v_org,i.id,i.sku||'-'||upper(ink.color),ink.color,jsonb_build_object('color',ink.color,'source_status','count_pending','stock_count_required',true),true
  from ink join public.inventory_items i on i.organization_id=v_org and i.sku=ink.item_sku
  on conflict (organization_id,sku) do nothing;

  select count(*) into v_items from public.inventory_items where organization_id=v_org and sku in ('VC-INK-EPSON-T664','VC-TONER-RICOH-MPC3503');
  select count(*) into v_variants from public.inventory_variants where organization_id=v_org and (sku like 'VC-INK-EPSON-T664-%' or sku like 'VC-TONER-RICOH-MPC3503-%');
  return jsonb_build_object('items',v_items,'variants',v_variants,'stock_created',false);
end;
$$;
revoke all on function public.seed_visualcorp_ink_catalog_extensions() from public,anon;
grant execute on function public.seed_visualcorp_ink_catalog_extensions() to authenticated;

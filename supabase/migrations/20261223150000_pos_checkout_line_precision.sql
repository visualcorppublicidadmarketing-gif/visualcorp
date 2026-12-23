-- Phase 1 (Task 0A): Preserve full unit_price (8 decimals) and area quantity (4 decimals)
-- during POS checkout so 3 x $5.00 + $1.00 finishing (= 3 x 5.33333333) stores $16.00,
-- not $15.99. Purely additive widening; existing rows remain unchanged.

drop trigger if exists sale_lines_physical_catalog_integer_quantity on public.sale_lines;
drop trigger if exists sale_lines_capture_inventory_cost on public.sale_lines;

alter table public.sale_lines
  alter column quantity type numeric(14,4),
  alter column fulfilled_quantity type numeric(14,4),
  alter column backordered_quantity type numeric(14,4),
  alter column returned_quantity type numeric(14,4),
  alter column unit_price type numeric(18,8);

do $$
begin
  if to_regprocedure('app_private.enforce_physical_catalog_integer_quantity()') is not null then
    create trigger sale_lines_physical_catalog_integer_quantity
      before insert or update of organization_id, catalog_product_id, quantity
      on public.sale_lines
      for each row execute function app_private.enforce_physical_catalog_integer_quantity();
  end if;
  if to_regprocedure('app_private.capture_sale_line_cost_snapshot()') is not null then
    create trigger sale_lines_capture_inventory_cost
      after insert or update of fulfilled_quantity
      on public.sale_lines
      for each row execute function app_private.capture_sale_line_cost_snapshot();
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.create_pos_sale_idempotent(
  p_idempotency_key text,
  p_branch_code text,
  p_customer_id uuid,
  p_customer_data jsonb,
  p_discount numeric,
  p_note text,
  p_allow_backorder boolean,
  p_lines jsonb,
  p_payments jsonb DEFAULT '[]'::jsonb
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_org uuid;
  v_branch uuid;
  v_user uuid := (select auth.uid());
  v_role text;
  v_customer uuid := p_customer_id;
  v_sale uuid;
  v_sale_code text;
  v_existing_fingerprint text;
  v_line jsonb;
  v_payment jsonb;
  v_variant uuid;
  v_product text;
  v_requested_variant uuid;
  v_active_link_count integer;
  v_link_count integer;
  v_quantity numeric(14,4);
  v_price numeric(18,8);
  v_fulfilled numeric(14,4);
  v_backordered numeric(14,4);
  v_available numeric(14,4);
  v_subtotal numeric(14,2) := 0;
  v_discount numeric(14,2) := coalesce(p_discount,0);
  v_tax_rate numeric(7,4) := null;
  v_tax_amount numeric(14,2) := 0;
  v_shipping_cost numeric(14,2) := 0;
  v_total numeric(14,2) := 0;
  v_advisor uuid;
  v_quote_id uuid;
  v_quote_status text;
  v_quote_confirmed boolean;
  v_quote_selected_total numeric(14,2);
  v_quote_items jsonb;
  v_quote_financial jsonb;
  v_paid numeric(14,2) := 0;
  v_backorder_total numeric(14,4) := 0;
  v_fingerprint text;
  v_location text;
  v_method text;
begin
  if v_user is null then raise exception 'Inicia sesión para registrar la orden.'; end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 12 and 160 then
    raise exception 'La clave de operación no es válida.';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines)=0 then
    raise exception 'Agrega al menos un artículo o servicio.';
  end if;
  if p_payments is null or jsonb_typeof(p_payments) <> 'array' then raise exception 'Los pagos no tienen un formato válido.'; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) l where l ? 'line_key'
    and (nullif(trim(l->>'line_key'),'') is null or length(trim(l->>'line_key'))>160)) then
    raise exception 'La clave de línea no es válida.';
  end if;
  if (select count(*) from jsonb_array_elements(p_lines) l where nullif(trim(l->>'line_key'),'') is not null)
     <> (select count(distinct trim(l->>'line_key')) from jsonb_array_elements(p_lines) l where nullif(trim(l->>'line_key'),'') is not null) then
    raise exception 'La clave de línea está duplicada.';
  end if;

  select id into v_org from public.organizations where slug='visual-corp';
  select id into v_branch from public.branches where organization_id=v_org and code=upper(trim(p_branch_code)) and active;
  if v_branch is null then raise exception 'La sucursal seleccionada no está activa.'; end if;
  if not app_private.has_visualcorp_access(v_org,'sales','edit',v_branch) then
    raise exception 'No tienes permiso para registrar órdenes en esta sucursal.';
  end if;
  if v_discount < 0 then raise exception 'El descuento no puede ser negativo.'; end if;

  v_fingerprint := md5(jsonb_build_object(
    'branch',upper(trim(p_branch_code)), 'customer',p_customer_id,
    'customer_data',coalesce(p_customer_data,'{}'::jsonb), 'discount',v_discount,
    'note',coalesce(p_note,''), 'allow_backorder',coalesce(p_allow_backorder,false),
    'lines',p_lines, 'payments',p_payments
  )::text);
  perform pg_advisory_xact_lock(hashtextextended(v_org::text || ':' || trim(p_idempotency_key),0));
  select id,sale_code,idempotency_fingerprint into v_sale,v_sale_code,v_existing_fingerprint
    from public.sales where organization_id=v_org and idempotency_key=trim(p_idempotency_key);
  if v_sale is not null then
    if v_existing_fingerprint is distinct from v_fingerprint then raise exception 'La clave ya fue usada con datos diferentes.'; end if;
    return jsonb_build_object('sale_id',v_sale,'sale_code',v_sale_code,'replayed',true);
  end if;

  v_quote_id := nullif(trim(p_customer_data->>'central_quote_id'),'')::uuid;
  if v_quote_id is not null then
    select q.status,q.price_confirmed,q.selected_total,q.items
      into v_quote_status,v_quote_confirmed,v_quote_selected_total,v_quote_items
      from public.central_quotes q
      where q.id=v_quote_id and q.organization_id=v_org
      for update;
    if not found or v_quote_status<>'accepted' or not coalesce(v_quote_confirmed,false) or v_quote_selected_total is null then
      raise exception 'La cotización debe seguir aceptada y tener su precio confirmado.' using errcode='22023';
    end if;
    select entry.value #> '{document_details,financial}' into v_quote_financial
      from jsonb_array_elements(coalesce(v_quote_items,'[]'::jsonb)) with ordinality entry(value,ordinality)
      where jsonb_typeof(entry.value #> '{document_details,financial}')='object'
      order by entry.ordinality limit 1;
    if v_quote_financial is null then
      v_tax_rate := 0;
      v_tax_amount := 0;
      v_shipping_cost := 0;
      if v_discount<>0 then raise exception 'La cotización no contiene un desglose validado para su descuento.' using errcode='22023'; end if;
    else
      v_tax_rate := coalesce(nullif(v_quote_financial->>'iva_rate','')::numeric,0);
      v_tax_amount := case when coalesce((v_quote_financial->>'iva_applied')::boolean,false)
        then round(coalesce(nullif(v_quote_financial->>'iva_amount','')::numeric,0),2) else 0 end;
      v_shipping_cost := round(coalesce(nullif(v_quote_financial->>'shipping_cost','')::numeric,0),2);
      if v_discount is distinct from round(coalesce(nullif(v_quote_financial->>'discount_amount','')::numeric,0),2) then
        raise exception 'El descuento de la venta debe coincidir con la cotización aprobada.' using errcode='22023';
      end if;
      if v_tax_rate<0 or v_tax_rate>100 or v_tax_amount<0 or v_shipping_cost<0 then
        raise exception 'El desglose tributario de la cotización no es válido.' using errcode='22023';
      end if;
      if coalesce((v_quote_financial->>'iva_applied')::boolean,false)
        and v_tax_amount<>round((coalesce(nullif(v_quote_financial->>'subtotal','')::numeric,0)-v_discount)*v_tax_rate/100,2) then
        raise exception 'El IVA de la cotización no coincide con su tasa y subtotal.' using errcode='22023';
      end if;
      if nullif(v_quote_financial->>'total','') is not null
        and round((v_quote_financial->>'total')::numeric,2)<>round(v_quote_selected_total,2) then
        raise exception 'El total guardado en la cotización no coincide con su precio confirmado.' using errcode='22023';
      end if;
    end if;
  else
    select coalesce(cs.tax_rate,15) into v_tax_rate
      from public.calculator_settings cs
      where cs.organization_id=v_org and cs.id='default';
    v_tax_rate := coalesce(v_tax_rate,15);
    if v_tax_rate<0 or v_tax_rate>100 then raise exception 'La tasa de IVA configurada no es válida.' using errcode='22023'; end if;
  end if;

  if v_customer is not null and not exists(select 1 from public.customers where id=v_customer and organization_id=v_org) then
    raise exception 'El cliente seleccionado no pertenece a Visual Corp.';
  end if;
  if v_customer is null and coalesce(trim(p_customer_data->>'full_name'),'') <> '' then
    if coalesce(trim(p_customer_data->>'phone'),'') <> '' then
      select id into v_customer from public.customers where organization_id=v_org and phone=trim(p_customer_data->>'phone') limit 1;
    end if;
    if v_customer is null then
      insert into public.customers (organization_id,full_name,phone,email,document_reference,notes,created_by)
      values (v_org,trim(p_customer_data->>'full_name'),coalesce(trim(p_customer_data->>'phone'),''),
        coalesce(trim(p_customer_data->>'email'),''),coalesce(trim(p_customer_data->>'document_reference'),''),
        coalesce(trim(p_customer_data->>'notes'),''),v_user) returning id into v_customer;
    end if;
  end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_quantity := nullif(v_line->>'quantity','')::numeric;
    v_price := nullif(v_line->>'unit_price','')::numeric;
    if v_quantity is null or v_quantity<=0 or v_price is null or v_price<0 then raise exception 'Cantidad o precio inválido.'; end if;
    v_subtotal := v_subtotal + round(v_quantity*v_price,2);
  end loop;
  if v_discount>v_subtotal then raise exception 'El descuento supera el subtotal.'; end if;
  if v_quote_id is not null and v_quote_financial is not null then
    if round(v_subtotal,2)<>round(coalesce(nullif(v_quote_financial->>'subtotal','')::numeric,v_subtotal),2) then
      raise exception 'El subtotal de las líneas no coincide con el de la cotización aprobada.' using errcode='22023';
    end if;
  else
    v_tax_amount := round((v_subtotal-v_discount)*v_tax_rate/100,2);
  end if;
  v_total := round(v_subtotal-v_discount+v_tax_amount+v_shipping_cost,2);
  if v_quote_id is not null and round(v_total,2)<>round(v_quote_selected_total,2) then
    raise exception 'El desglose no coincide con el total de la cotización aprobada.' using errcode='22023';
  end if;
  for v_payment in select value from jsonb_array_elements(p_payments) loop
    v_method := coalesce(v_payment->>'method','other');
    if v_method not in ('cash','transfer','card','other') then raise exception 'Método de pago no válido.'; end if;
    if coalesce(nullif(v_payment->>'amount','')::numeric,0)<0 then raise exception 'El valor de pago no puede ser negativo.'; end if;
    v_paid := v_paid + round(coalesce(nullif(v_payment->>'amount','')::numeric,0),2);
  end loop;
  if v_paid > v_total then raise exception 'Los pagos superan el total de la orden.'; end if;

  if v_quote_id is not null and exists (
    select 1 from public.central_quotes q join public.public_requests r on r.id=q.public_request_id
    where q.id=v_quote_id and q.organization_id=v_org and r.organization_id=v_org
      and r.branch_id is not null and r.branch_id<>v_branch
  ) then raise exception 'La sucursal no coincide con la solicitud de origen.' using errcode='22023'; end if;
  v_advisor := nullif(p_customer_data->>'advisor_id','')::uuid;
  if v_quote_id is not null then
    if v_advisor is not null and v_advisor is distinct from (select advisor_id from public.central_quotes where id=v_quote_id and organization_id=v_org) then
      raise exception 'El asesor indicado no coincide con la cotización.' using errcode='22023';
    end if;
    select advisor_id into v_advisor from public.central_quotes where id=v_quote_id and organization_id=v_org;
  end if;
  v_advisor := coalesce(v_advisor,v_user);
  if not exists (select 1 from public.organization_memberships m where m.organization_id=v_org and m.user_id=v_advisor and m.active and m.role in ('owner','admin','manager','advisor') and (m.branch_id is null or m.branch_id=v_branch)) then
    raise exception 'El asesor comercial no está habilitado para esta sucursal.' using errcode='22023';
  end if;
  if v_quote_id is null and v_advisor<>v_user and not app_private.has_org_role(v_org,v_branch,array['owner','admin','manager']) then
    raise exception 'No tienes permiso para seleccionar otro asesor.' using errcode='42501';
  end if;
  v_sale_code := 'VC-'||to_char(now() at time zone 'UTC','YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
  insert into public.sales (organization_id,branch_id,customer_id,status,urgent_backorder,subtotal,discount_total,tax_rate,tax_amount,shipping_cost,total,note,created_by,advisor_id,sale_code,payment_method,idempotency_key,idempotency_fingerprint)
  values (v_org,v_branch,v_customer,'confirmed',false,v_subtotal,v_discount,v_tax_rate,v_tax_amount,v_shipping_cost,v_total,coalesce(p_note,''),v_user,v_advisor,v_sale_code,'other',trim(p_idempotency_key),v_fingerprint)
  returning id into v_sale;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_quantity := nullif(v_line->>'quantity','')::numeric;
    v_price := nullif(v_line->>'unit_price','')::numeric;
    v_product := nullif(v_line->>'catalog_product_id','');
    v_variant := null;
    v_requested_variant := nullif(trim(v_line->>'variant_id'), '')::uuid;
    v_location := 'MAIN';
    if v_product is not null then
      select count(*) into v_active_link_count
      from public.catalog_inventory_links l
      where l.organization_id=v_org and l.catalog_product_id=v_product and l.branch_id=v_branch and l.active;

      select count(*) into v_link_count
      from public.catalog_inventory_links l
      join public.catalog_products c on c.id=l.catalog_product_id and c.organization_id=l.organization_id
      join public.inventory_variants iv on iv.id=l.inventory_variant_id and iv.organization_id=l.organization_id and iv.active
      join public.inventory_items i on i.id=iv.item_id and i.organization_id=iv.organization_id and i.active
      where l.organization_id=v_org and l.catalog_product_id=v_product and l.branch_id=v_branch and l.active and c.is_published;

      if v_link_count <> v_active_link_count then
        raise exception 'El producto tiene vínculos activos con fichas o variantes inactivas. Corrige el vínculo en Inventario antes de vender.' using errcode = '22023';
      end if;

      if v_requested_variant is not null then
        select l.inventory_variant_id, l.location_code into v_variant, v_location
        from public.catalog_inventory_links l
        join public.catalog_products c on c.id=l.catalog_product_id and c.organization_id=l.organization_id
        join public.inventory_variants iv on iv.id=l.inventory_variant_id and iv.organization_id=l.organization_id and iv.active
        join public.inventory_items i on i.id=iv.item_id and i.organization_id=iv.organization_id and i.active
        where l.organization_id=v_org
          and l.catalog_product_id=v_product
          and l.branch_id=v_branch
          and l.inventory_variant_id=v_requested_variant
          and l.active
          and c.is_published;
        if not found then
          raise exception 'La variante seleccionada no está vinculada a este producto y sucursal.' using errcode = '22023';
        end if;
      elsif v_link_count = 1 then
        select l.inventory_variant_id, l.location_code into v_variant, v_location
        from public.catalog_inventory_links l
        join public.catalog_products c on c.id=l.catalog_product_id and c.organization_id=l.organization_id
        join public.inventory_variants iv on iv.id=l.inventory_variant_id and iv.organization_id=l.organization_id and iv.active
        join public.inventory_items i on i.id=iv.item_id and i.organization_id=iv.organization_id and i.active
        where l.organization_id=v_org and l.catalog_product_id=v_product and l.branch_id=v_branch and l.active and c.is_published
        limit 1;
      elsif v_link_count > 1 then
        raise exception 'Selecciona una variante de inventario para %.', coalesce(v_line->>'description','artículo') using errcode = '22023';
      end if;
    elsif v_requested_variant is not null then
      raise exception 'La variante de inventario requiere un producto del catálogo.' using errcode = '22023';
    end if;
    if v_product is not null and v_variant is not null then
      if pg_catalog.upper(pg_catalog.btrim(coalesce(v_location, 'MAIN'))) <> 'MAIN' then
        raise exception 'Los productos del catálogo deben descontar desde MAIN hasta que la reversión de ventas conserve la ubicación.' using errcode = '22023';
      end if;
      v_location := 'MAIN';
    end if;
    v_fulfilled:=v_quantity; v_backordered:=0;
    if v_variant is not null then
      perform 1 from public.inventory_variants where id=v_variant and organization_id=v_org for update;
      select coalesce(sum(quantity-reserved_quantity),0) into v_available from public.inventory_stock
        where organization_id=v_org and variant_id=v_variant and branch_id=v_branch and location_code=v_location;
      if v_available<v_quantity then
        if not coalesce(p_allow_backorder,false) then raise exception 'Existencia disponible insuficiente para %.',coalesce(v_line->>'description','artículo'); end if;
        v_fulfilled:=greatest(v_available,0); v_backordered:=v_quantity-v_fulfilled;
        v_backorder_total:=v_backorder_total+v_backordered;
      end if;
    end if;
    insert into public.sale_lines (organization_id,sale_id,variant_id,catalog_product_id,client_line_key,sku_snapshot,description_snapshot,quantity,fulfilled_quantity,backordered_quantity,unit_price,line_total,material_requests,finishing_options)
    values (v_org,v_sale,v_variant,v_product,nullif(trim(v_line->>'line_key'),''),coalesce(v_line->>'sku',''),coalesce(v_line->>'description','Orden POS'),v_quantity,v_fulfilled,v_backordered,v_price,round(v_quantity*v_price,2),coalesce(v_line->'material_requests','[]'::jsonb),coalesce(v_line->'finishing_options','{}'::jsonb));
    if v_variant is not null and v_fulfilled>0 then
      insert into public.inventory_movements (organization_id,variant_id,branch_id,location_code,movement_type,quantity_delta,reason,reference_type,reference_id,created_by)
      values (v_org,v_variant,v_branch,v_location,'sale',-v_fulfilled,'Orden POS '||v_sale_code,'sale',v_sale,v_user);
    end if;
  end loop;
  update public.sales set urgent_backorder=(v_backorder_total>0) where id=v_sale;
  for v_payment in select value from jsonb_array_elements(p_payments) loop
    if coalesce(nullif(v_payment->>'amount','')::numeric,0)>0 then
      insert into public.sale_payments (organization_id,sale_id,method,amount,reference,note,created_by)
      values (v_org,v_sale,v_payment->>'method',round((v_payment->>'amount')::numeric,2),coalesce(v_payment->>'reference',''),coalesce(v_payment->>'note',''),v_user);
    end if;
  end loop;
  update public.sales set payment_method=coalesce((select min(method) from public.sale_payments where sale_id=v_sale),'other') where id=v_sale;
  return jsonb_build_object('sale_id',v_sale,'sale_code',v_sale_code,'subtotal',v_subtotal,'discount',v_discount,
    'tax_rate',v_tax_rate,'tax_amount',v_tax_amount,'shipping_cost',v_shipping_cost,
    'total',v_total,'paid',v_paid,'balance',v_total-v_paid,'backordered_quantity',v_backorder_total,'replayed',false);
end;
$function$;

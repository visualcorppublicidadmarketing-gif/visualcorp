-- One immutable confirmation command includes the original brief, parked order,
-- and checkout attachment manifest. Recoveries never reapply mutable follow-up data.
alter table public.sales
  add column pos_confirmation_fingerprint text,
  add column customer_checkout_snapshot jsonb;

comment on column public.sales.customer_checkout_snapshot is
  'Billing and customer-profile intent captured when confirming a POS sale. Null on pre-migration sales.';

create or replace function public.confirm_pos_sale_with_assets(
  p_idempotency_key text,p_branch_code text,p_customer_id uuid,p_customer_data jsonb,p_discount numeric,p_note text,p_allow_backorder boolean,
  p_lines jsonb,p_payments jsonb,p_fulfillment jsonb,p_production_jobs jsonb,p_client_brief_html text,p_parked_order uuid,p_expected_assets_manifest jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_result jsonb;
  v_sale public.sales%rowtype;
  v_quote public.central_quotes%rowtype;
  v_org uuid;
  v_branch uuid;
  v_user uuid := auth.uid();
  v_customer_data jsonb := coalesce(p_customer_data,'{}'::jsonb) - 'save_location_to_customer';
  v_save_location boolean := coalesce((p_customer_data->>'save_location_to_customer')::boolean,false);
  v_fingerprint text;
  v_core_payload jsonb;
  v_core_fingerprint text;
  v_production_fingerprint text;
  v_balance record;
  v_location jsonb;
  v_address text;
  v_latitude text;
  v_longitude text;
  v_maps text;
  v_customer_profile_status text := 'not_requested';
begin
  if v_user is null then raise exception 'Inicia sesión para confirmar la venta.' using errcode='42501'; end if;
  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) not between 12 and 160 then
    raise exception 'La clave de operación no es válida.' using errcode='22023';
  end if;
  select id into v_org from public.organizations where slug='visual-corp';
  select id into v_branch from public.branches where organization_id=v_org and code=upper(trim(p_branch_code)) and active;
  if v_branch is null or not app_private.has_visualcorp_access(v_org,'sales','edit',v_branch) then
    raise exception 'No tienes permiso para registrar órdenes en esta sucursal.' using errcode='42501';
  end if;

  v_core_payload:=jsonb_build_object(
    'branch',upper(trim(p_branch_code)), 'customer',p_customer_id,
    'customer_data',v_customer_data, 'discount',round(coalesce(p_discount,0),2),
    'note',coalesce(p_note,''), 'allow_backorder',coalesce(p_allow_backorder,false),
    'lines',p_lines, 'payments',p_payments
  );
  v_core_fingerprint:=md5(v_core_payload::text);
  v_production_fingerprint:=md5(jsonb_build_object('fulfillment',p_fulfillment,'jobs',p_production_jobs)::text);
  v_fingerprint:=encode(sha256(convert_to(jsonb_build_object(
    'core',v_core_payload,'fulfillment',p_fulfillment,'jobs',p_production_jobs,
    'brief',coalesce(p_client_brief_html,''),'parked_order',p_parked_order,
    'manifest',p_expected_assets_manifest,'save_location_to_customer',v_save_location
  )::text,'UTF8')),'hex');

  -- Match the inner sale creation lock, including concurrent callers with the same key.
  perform pg_advisory_xact_lock(hashtextextended(v_org::text||':'||trim(p_idempotency_key),0));
  select * into v_sale from public.sales
  where organization_id=v_org and idempotency_key=trim(p_idempotency_key) for update;
  if found then
    if v_sale.branch_id is distinct from v_branch or v_sale.status <> 'confirmed'
      or (v_sale.created_by is distinct from v_user
        and not app_private.can_coordinate_production(v_org,v_sale.branch_id,v_user)) then
      raise exception 'No puedes recuperar esta venta.' using errcode='42501';
    end if;
    if v_sale.pos_confirmation_fingerprint is not null then
      if v_sale.pos_confirmation_fingerprint is distinct from v_fingerprint then
        raise exception 'La clave de confirmación ya corresponde a otros datos.' using errcode='22023';
      end if;
    else
      -- Old confirmations have no full command digest. Verify all originally
      -- fingerprinted data and never apply new brief/asset/parked-order writes.
      if v_sale.idempotency_fingerprint is distinct from v_core_fingerprint
        or v_sale.production_confirmation_fingerprint is distinct from v_production_fingerprint
        or coalesce(v_sale.client_brief_html,'') is distinct from coalesce(p_client_brief_html,'')
        or jsonb_typeof(p_expected_assets_manifest) is distinct from 'array'
        or exists (
          select 1 from jsonb_array_elements(p_expected_assets_manifest) requested
          where not exists (
            select 1 from jsonb_array_elements(v_sale.expected_asset_manifest) saved where saved=requested
          )
        )
        or (p_parked_order is not null and not exists (
          select 1 from public.parked_pos_orders where id=p_parked_order
          and organization_id=v_org and converted_sale_id=v_sale.id and status='converted'
        ))
        or (p_parked_order is null and exists (
          select 1 from public.parked_pos_orders where organization_id=v_org
          and converted_sale_id=v_sale.id and status='converted'
        )) then
        raise exception 'La clave de una venta anterior no coincide con los datos guardados. Revisa la venta original.' using errcode='22023';
      end if;
    end if;
    v_result:=jsonb_build_object('sale_id',v_sale.id,'sale_code',v_sale.sale_code,'replayed',true,
      'workflows_created',0,'production_jobs_skipped',0,
      'production_workflow_ids',coalesce((select jsonb_agg(id order by created_at,id)
        from public.production_jobs where sale_id=v_sale.id),'[]'::jsonb),
      'central_quote_id',v_sale.central_quote_id);
  else
    v_result:=public.confirm_pos_sale_with_workflows(p_idempotency_key,p_branch_code,p_customer_id,v_customer_data,p_discount,p_note,p_allow_backorder,p_lines,p_payments,p_fulfillment,p_production_jobs,p_client_brief_html,p_parked_order);
    select * into v_sale from public.sales where id=(v_result->>'sale_id')::uuid for update;
    if not found then raise exception 'No se pudo recuperar la venta confirmada.' using errcode='55000'; end if;
    if v_sale.central_quote_id is not null then
      select * into v_quote from public.central_quotes where id=v_sale.central_quote_id and organization_id=v_sale.organization_id for update;
      if v_quote.customer_id is not null and v_quote.customer_id is distinct from v_sale.customer_id then
        raise exception 'El cliente seleccionado no coincide con el cliente confirmado de la cotización.' using errcode='22023';
      end if;
      update public.central_quotes set customer_id=coalesce(v_sale.customer_id,customer_id) where id=v_quote.id;
      perform public.register_commercial_asset_intent('sale',v_sale.id,v_quote.expected_asset_manifest);
      insert into public.commercial_document_assets(organization_id,document_kind,document_id,asset_client_id,asset_type,title,description,external_url,storage_path,mime_type,file_size,sort_order)
        select organization_id,'sale',v_sale.id,asset_client_id,asset_type,title,description,external_url,storage_path,mime_type,file_size,sort_order
        from public.commercial_document_assets where document_kind='quote' and document_id=v_quote.id and organization_id=v_sale.organization_id
        on conflict(document_kind,document_id,asset_client_id) do nothing;
    end if;
    perform public.register_commercial_asset_intent('sale',v_sale.id,p_expected_assets_manifest);

    -- A requested customer update commits with the sale. Fill only blank
    -- contact fields, preserve unrelated preferences, and retain CRM write guards.
    v_address:=trim(coalesce(p_fulfillment->>'installation_address',''));
    v_latitude:=trim(coalesce(p_fulfillment->>'installation_latitude',''));
    v_longitude:=trim(coalesce(p_fulfillment->>'installation_longitude',''));
    v_maps:=trim(coalesce(p_fulfillment->>'installation_maps_url',''));
    if v_save_location and coalesce((p_fulfillment->>'installation_required')::boolean,false)
      and (v_address<>'' or (v_latitude<>'' and v_longitude<>'')) then
      if v_maps='' and v_latitude<>'' and v_longitude<>''
        and v_latitude::numeric between -90 and 90 and v_longitude::numeric between -180 and 180 then
        v_maps:='https://www.google.com/maps?q='||round(v_latitude::numeric,6)::text||','||round(v_longitude::numeric,6)::text;
      end if;
      v_location:=jsonb_build_object('address',v_address,'latitude',v_latitude,
        'longitude',v_longitude,'maps_url',v_maps,'updated_at',now());
    end if;
    if v_sale.customer_id is not null
      and (v_location is not null or coalesce((v_customer_data->>'requires_invoice')::boolean,false))
      and exists (
        select 1 from public.customers c where c.id=v_sale.customer_id and c.organization_id=v_org
        and (v_location is not null
          or (trim(c.document_reference)='' and nullif(trim(v_customer_data->>'document_reference'),'') is not null)
          or (trim(c.phone)='' and nullif(trim(v_customer_data->>'phone'),'') is not null)
          or (trim(c.email)='' and nullif(trim(v_customer_data->>'email'),'') is not null))
      ) then
      if app_private.has_visualcorp_access(v_org,'crm','edit',v_branch) then
        update public.customers c set
          document_reference=case when trim(c.document_reference)='' then coalesce(nullif(trim(v_customer_data->>'document_reference'),''),c.document_reference) else c.document_reference end,
          phone=case when trim(c.phone)='' then coalesce(nullif(trim(v_customer_data->>'phone'),''),c.phone) else c.phone end,
          email=case when trim(c.email)='' then coalesce(nullif(trim(v_customer_data->>'email'),''),c.email) else c.email end,
          preferences=case when v_location is null then c.preferences
            else (case when jsonb_typeof(c.preferences)='object' then c.preferences else '{}'::jsonb end)||jsonb_build_object('location',v_location) end
        where c.id=v_sale.customer_id and c.organization_id=v_org
          and (v_location is not null
            or (trim(c.document_reference)='' and nullif(trim(v_customer_data->>'document_reference'),'') is not null)
            or (trim(c.phone)='' and nullif(trim(v_customer_data->>'phone'),'') is not null)
            or (trim(c.email)='' and nullif(trim(v_customer_data->>'email'),'') is not null));
        if found then v_customer_profile_status:='updated'; end if;
      else
        v_customer_profile_status:='permission_required';
      end if;
    end if;
    update public.sales set pos_confirmation_fingerprint=v_fingerprint,
      customer_checkout_snapshot=jsonb_build_object(
        'full_name',coalesce(trim(v_customer_data->>'full_name'),''),
        'phone',coalesce(trim(v_customer_data->>'phone'),''),
        'email',coalesce(trim(v_customer_data->>'email'),''),
        'document_reference',coalesce(trim(v_customer_data->>'document_reference'),''),
        'requires_invoice',coalesce((v_customer_data->>'requires_invoice')::boolean,false),
        'save_location_to_customer',v_save_location,'location',v_location,
        'customer_profile_update_status',v_customer_profile_status
      )
    where id=v_sale.id returning * into v_sale;
  end if;

  -- Fetch authoritative values for both initial and recovered confirmations.
  select * into v_balance from app_private.visualcorp_sale_balance(v_org,v_sale.id);
  return v_result||jsonb_build_object('customer_id',v_sale.customer_id,
    'customer_profile_update_status',v_sale.customer_checkout_snapshot->>'customer_profile_update_status',
    'customer_profile_updated',coalesce(v_sale.customer_checkout_snapshot->>'customer_profile_update_status'='updated',false),
    'subtotal',v_sale.subtotal,'discount',v_sale.discount_total,'tax_rate',v_sale.tax_rate,
    'tax_amount',v_sale.tax_amount,'shipping_cost',v_sale.shipping_cost,'total',v_sale.total,
    'paid',v_balance.paid,'balance',v_balance.balance,
    'backordered_quantity',coalesce((select sum(backordered_quantity) from public.sale_lines where sale_id=v_sale.id),0));
end $$;



-- Only the atomic asset-aware entry point is exposed to clients. Its SECURITY
-- DEFINER chain can still call these owner-owned helpers inside one transaction.
-- VisualCorpPOS.tsx is an unreferenced legacy screen and must be migrated before reuse.
revoke execute on function public.create_pos_sale_idempotent(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb) from public, anon, authenticated;
revoke execute on function public.confirm_pos_sale_with_workflows(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb,jsonb,jsonb) from public, anon, authenticated;
revoke execute on function public.confirm_pos_sale_with_workflows(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb,jsonb,jsonb,text,uuid) from public, anon, authenticated;
-- The legacy post-sale linker can convert a quote outside the checkout transaction.
revoke execute on function public.link_pos_sale_to_central_quote(uuid,uuid) from public, anon, authenticated;

-- A retry must contain exactly the original document and attachment intent.
alter table public.central_quotes add column save_operation_payload jsonb;
create or replace function public.create_commercial_quote_durable(p_payload jsonb,p_operation_key text,p_manifest jsonb,p_source_quote_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_org uuid; v_quote public.central_quotes%rowtype; v_source public.central_quotes%rowtype; v_result jsonb; v_request uuid; v_customer uuid;
begin
  select id into v_org from public.organizations where slug='visual-corp' limit 1;
  if auth.uid() is null or not app_private.has_visualcorp_access(v_org,'quotes','edit') then raise exception 'Sin permiso para crear cotizaciones.' using errcode='42501'; end if;
  if p_operation_key is null or length(p_operation_key) not between 1 and 150 then raise exception 'Clave de operación inválida.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_org::text||auth.uid()::text||p_operation_key,0));
  select * into v_quote from public.central_quotes where organization_id=v_org and created_by=auth.uid() and save_operation_key=p_operation_key;
  if found then
    if v_quote.save_operation_payload is distinct from jsonb_build_object('payload',p_payload,'manifest',p_manifest,'source_quote_id',p_source_quote_id) then
      raise exception 'La clave de cotización ya corresponde a otros datos o no puede verificarse.' using errcode='22023';
    end if;
    return jsonb_build_object('id',v_quote.id,'quote_code',v_quote.quote_code,'status',v_quote.status);
  end if;
  v_request:=nullif(p_payload->>'p_public_request_id','')::uuid; v_customer:=nullif(p_payload->>'p_customer_id','')::uuid;
  if p_source_quote_id is not null then
    perform app_private.commercial_document_access('quote',p_source_quote_id,'view');
    select * into v_source from public.central_quotes where id=p_source_quote_id and organization_id=v_org;
    if not found then raise exception 'Cotización origen no válida.' using errcode='42501'; end if;
    v_request:=coalesce(v_request,v_source.public_request_id); v_customer:=coalesce(v_customer,v_source.customer_id);
  end if;
  v_result:=public.create_central_quote_from_request(v_customer,p_payload->>'p_customer_name',p_payload->>'p_customer_phone',p_payload->'p_items',
    (p_payload->>'p_normal')::numeric,(p_payload->>'p_installation')::numeric,(p_payload->>'p_corporate')::numeric,p_payload->>'p_chosen',
    (p_payload->>'p_selected')::numeric,(p_payload->>'p_confirmed')::boolean,p_payload->>'p_notes',p_payload->>'p_client_brief_html',v_request);
  update public.central_quotes set save_operation_key=p_operation_key,parent_quote_id=p_source_quote_id,
    save_operation_payload=jsonb_build_object('payload',p_payload,'manifest',p_manifest,'source_quote_id',p_source_quote_id) where id=(v_result->>'id')::uuid;
  perform public.register_commercial_asset_intent('quote',(v_result->>'id')::uuid,p_manifest);
  return v_result;
end $$;
revoke all on function public.create_commercial_quote_durable(jsonb,text,jsonb,uuid) from public,anon;
grant execute on function public.create_commercial_quote_durable(jsonb,text,jsonb,uuid) to authenticated;


-- A confirmed quote customer cannot silently be replaced at checkout.
create or replace function public.confirm_pos_sale_with_assets(
  p_idempotency_key text,p_branch_code text,p_customer_id uuid,p_customer_data jsonb,p_discount numeric,p_note text,p_allow_backorder boolean,
  p_lines jsonb,p_payments jsonb,p_fulfillment jsonb,p_production_jobs jsonb,p_client_brief_html text,p_parked_order uuid,p_expected_assets_manifest jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_result jsonb; v_sale public.sales%rowtype; v_quote public.central_quotes%rowtype;
begin
  v_result:=public.confirm_pos_sale_with_workflows(p_idempotency_key,p_branch_code,p_customer_id,p_customer_data,p_discount,p_note,p_allow_backorder,p_lines,p_payments,p_fulfillment,p_production_jobs,p_client_brief_html,p_parked_order);
  select * into v_sale from public.sales where id=(v_result->>'sale_id')::uuid for update;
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
  return v_result;
end $$;

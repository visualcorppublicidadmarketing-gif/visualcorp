alter table public.admin_deletion_audits drop constraint admin_deletion_audits_entity_type_check;
alter table public.admin_deletion_audits add constraint admin_deletion_audits_entity_type_check check (entity_type in ('sale','cash_session','cash_register','cash_movement','test_batch','quote'));

create or replace function public.delete_commercial_quote(p_quote_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_quote public.central_quotes%rowtype; v_user uuid := auth.uid();
begin
  if v_user is null or p_quote_id is null or length(trim(coalesce(p_reason,''))) < 3 or length(p_reason)>1000 then
    raise exception 'Indica una cotización y un motivo válido.' using errcode='22023';
  end if;
  select * into v_quote from public.central_quotes where id=p_quote_id for update;
  if not found or not app_private.has_visualcorp_access(v_quote.organization_id,'quotes','delete_records',null) then
    raise exception 'Cotización no encontrada o sin permiso para eliminarla.' using errcode='42501';
  end if;
  lock table public.commercial_document_assets, public.parked_pos_orders in share row exclusive mode;
  if exists(select 1 from public.sales where central_quote_id=p_quote_id)
    or exists(select 1 from public.central_quotes where parent_quote_id=p_quote_id)
    or exists(select 1 from public.commercial_document_assets where document_kind='quote' and document_id=p_quote_id)
    or exists(select 1 from public.parked_pos_orders where payload #>> '{form,quoteId}' = p_quote_id::text) then
    raise exception 'No se puede eliminar: la cotización tiene una venta, versión, archivo u orden en espera vinculada.' using errcode='23503';
  end if;
  insert into public.admin_deletion_audits(organization_id,entity_type,entity_id,entity_code,reason,restore_inventory,snapshot,created_by)
  values(v_quote.organization_id,'quote',v_quote.id,v_quote.quote_code,trim(p_reason),false,to_jsonb(v_quote),v_user);
  delete from public.central_quote_events where quote_id=p_quote_id and organization_id=v_quote.organization_id;
  delete from public.commercial_history_exclusions where document_kind='quote' and document_id=p_quote_id and organization_id=v_quote.organization_id;
  delete from public.central_quotes where id=p_quote_id and organization_id=v_quote.organization_id;
  return jsonb_build_object('deleted',true,'id',p_quote_id);
end $$;
revoke all on function public.delete_commercial_quote(uuid,text) from public, anon;
grant execute on function public.delete_commercial_quote(uuid,text) to authenticated;

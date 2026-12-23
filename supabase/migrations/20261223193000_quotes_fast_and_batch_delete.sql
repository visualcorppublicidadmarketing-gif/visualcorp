create or replace function public.delete_commercial_quote(
  p_quote_id uuid,
  p_reason text default 'Eliminación desde POS'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.central_quotes%rowtype;
  v_user uuid := auth.uid();
  v_reason text;
begin
  v_reason := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Eliminación desde POS');
  if v_user is null or p_quote_id is null or length(v_reason) > 1000 then
    raise exception 'Indica una cotización válida.' using errcode = '22023';
  end if;

  select * into v_quote from public.central_quotes where id = p_quote_id for update;
  if not found or not app_private.has_visualcorp_access(v_quote.organization_id, 'quotes', 'delete_records', null) then
    raise exception 'Cotización no encontrada o sin permiso para eliminarla.' using errcode = '42501';
  end if;

  lock table public.commercial_document_assets, public.parked_pos_orders in share row exclusive mode;
  if exists(select 1 from public.sales where central_quote_id = p_quote_id)
    or exists(select 1 from public.central_quotes where parent_quote_id = p_quote_id)
    or exists(select 1 from public.commercial_document_assets where document_kind = 'quote' and document_id = p_quote_id)
    or exists(select 1 from public.parked_pos_orders where payload #>> '{form,quoteId}' = p_quote_id::text) then
    raise exception 'No se puede eliminar: la cotización tiene una venta, versión, archivo u orden en espera vinculada.' using errcode = '23503';
  end if;

  insert into public.admin_deletion_audits(
    organization_id,
    entity_type,
    entity_id,
    entity_code,
    reason,
    restore_inventory,
    snapshot,
    created_by
  )
  values(
    v_quote.organization_id,
    'quote',
    v_quote.id,
    v_quote.quote_code,
    v_reason,
    false,
    to_jsonb(v_quote),
    v_user
  );

  delete from public.central_quote_events where quote_id = p_quote_id and organization_id = v_quote.organization_id;
  delete from public.commercial_history_exclusions where document_kind = 'quote' and document_id = p_quote_id and organization_id = v_quote.organization_id;
  delete from public.central_quotes where id = p_quote_id and organization_id = v_quote.organization_id;

  return jsonb_build_object('deleted', true, 'id', p_quote_id);
end
$$;

revoke all on function public.delete_commercial_quote(uuid, text) from public, anon;
grant execute on function public.delete_commercial_quote(uuid, text) to authenticated;

create or replace function public.delete_commercial_quotes_batch(
  p_quote_ids uuid[],
  p_reason text default 'Eliminación múltiple desde POS'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_reason text;
  v_quote_id uuid;
  v_quote public.central_quotes%rowtype;
  v_deleted_ids uuid[] := '{}'::uuid[];
  v_skipped jsonb := '[]'::jsonb;
begin
  v_reason := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Eliminación múltiple desde POS');
  if v_user is null or coalesce(array_length(p_quote_ids, 1), 0) = 0 or length(v_reason) > 1000 then
    raise exception 'Indica al menos una cotización válida.' using errcode = '22023';
  end if;

  lock table public.commercial_document_assets, public.parked_pos_orders in share row exclusive mode;

  for v_quote_id in
    select distinct id
    from unnest(p_quote_ids) as t(id)
    where id is not null
  loop
    select * into v_quote from public.central_quotes where id = v_quote_id for update;
    if not found then
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object(
        'id', v_quote_id,
        'code', null,
        'reason', 'Cotización no encontrada.'
      ));
      continue;
    end if;

    if not app_private.has_visualcorp_access(v_quote.organization_id, 'quotes', 'delete_records', null) then
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object(
        'id', v_quote_id,
        'code', v_quote.quote_code,
        'reason', 'Sin permiso para eliminarla.'
      ));
      continue;
    end if;

    if exists(select 1 from public.sales where central_quote_id = v_quote_id)
      or exists(select 1 from public.central_quotes where parent_quote_id = v_quote_id)
      or exists(select 1 from public.commercial_document_assets where document_kind = 'quote' and document_id = v_quote_id)
      or exists(select 1 from public.parked_pos_orders where payload #>> '{form,quoteId}' = v_quote_id::text) then
      v_skipped := v_skipped || jsonb_build_array(jsonb_build_object(
        'id', v_quote_id,
        'code', v_quote.quote_code,
        'reason', 'Tiene venta, versión, archivo u orden en espera vinculada.'
      ));
      continue;
    end if;

    insert into public.admin_deletion_audits(
      organization_id,
      entity_type,
      entity_id,
      entity_code,
      reason,
      restore_inventory,
      snapshot,
      created_by
    )
    values(
      v_quote.organization_id,
      'quote',
      v_quote.id,
      v_quote.quote_code,
      v_reason,
      false,
      to_jsonb(v_quote),
      v_user
    );

    delete from public.central_quote_events where quote_id = v_quote_id and organization_id = v_quote.organization_id;
    delete from public.commercial_history_exclusions where document_kind = 'quote' and document_id = v_quote_id and organization_id = v_quote.organization_id;
    delete from public.central_quotes where id = v_quote_id and organization_id = v_quote.organization_id;

    v_deleted_ids := array_append(v_deleted_ids, v_quote_id);
  end loop;

  return jsonb_build_object(
    'deleted_ids', v_deleted_ids,
    'deleted_count', coalesce(array_length(v_deleted_ids, 1), 0),
    'skipped', v_skipped
  );
end
$$;

revoke all on function public.delete_commercial_quotes_batch(uuid[], text) from public, anon;
grant execute on function public.delete_commercial_quotes_batch(uuid[], text) to authenticated;

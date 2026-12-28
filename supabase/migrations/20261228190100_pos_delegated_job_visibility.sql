begin;

-- Delegates may read only jobs they created while attributed to their currently
-- linked principal. Revocation removes this additional access immediately; it
-- does not change attribution, and independent workshop rights remain intact.
create function app_private.delegated_job_read(p_org uuid, p_branch uuid, p_advisor uuid, p_creator uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_creator = (select auth.uid())
    and app_private.has_visualcorp_access(p_org, 'sales', 'view', p_branch)
    and exists (
      select 1 from app_private.directory_delegates d
      join app_private.directory_controller c on c.user_id = d.advisor_id
      join public.organizations o on o.id = p_org and o.slug = 'visual-corp'
      join public.organization_memberships operator on operator.organization_id = p_org
        and operator.user_id = d.user_id and operator.active
        and (operator.branch_id is null or operator.branch_id = p_branch)
      join public.organization_memberships principal on principal.organization_id = p_org
        and principal.user_id = d.advisor_id and principal.active
        and principal.role in ('owner','admin','manager','advisor')
        and (principal.branch_id is null or principal.branch_id = p_branch)
      where d.user_id = (select auth.uid()) and d.advisor_id = p_advisor
    );
$$;
revoke all on function app_private.delegated_job_read(uuid,uuid,uuid,uuid) from public, anon;
grant execute on function app_private.delegated_job_read(uuid,uuid,uuid,uuid) to authenticated;

create policy production_jobs_delegated_read on public.production_jobs for select to authenticated
  using (app_private.delegated_job_read(organization_id, branch_id, advisor_id, created_by));

-- Make the quote available to the existing BEFORE INSERT attribution trigger.
-- Refuse to migrate an unexpected function body rather than rewriting it blindly.
do $$
declare
  def text;
  original_columns constant text := 'advisor_id,sale_code,payment_method,idempotency_key,idempotency_fingerprint)';
  original_values constant text := 'v_user,v_advisor,v_sale_code,''other'',trim(p_idempotency_key),v_fingerprint)';
begin
  select pg_get_functiondef('public.create_pos_sale_idempotent(text,text,uuid,jsonb,numeric,text,boolean,jsonb,jsonb)'::regprocedure) into def;
  if position(original_columns in def) = 0 or position(original_values in def) = 0 then
    raise exception 'create_pos_sale_idempotent differs from the expected migration; review attribution manually';
  end if;
  def := replace(def, original_columns, 'advisor_id,sale_code,payment_method,idempotency_key,idempotency_fingerprint,central_quote_id)');
  def := replace(def, original_values, 'v_user,v_advisor,v_sale_code,''other'',trim(p_idempotency_key),v_fingerprint,v_quote_id)');
  execute def;
end $$;

create or replace function app_private.attribute_delegated_sale() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  principal uuid;
  source_advisor uuid;
begin
  if auth.uid() is null then return new; end if;
  principal := app_private.delegated_advisor(new.organization_id);
  if principal is null then return new; end if;
  if new.created_by is distinct from auth.uid() then
    raise exception 'La cuenta operadora no coincide con la sesión' using errcode='42501';
  end if;
  if tg_table_name='sales' then
    if new.central_quote_id is not null then
      select q.advisor_id into source_advisor from public.central_quotes q
        where q.id=new.central_quote_id and q.organization_id=new.organization_id;
      if source_advisor is null or new.advisor_id is distinct from source_advisor then
        raise exception 'El asesor de la venta no coincide con la cotización.' using errcode='22023';
      end if;
      return new;
    end if;
    if not exists (select 1 from public.organization_memberships m
      where m.organization_id=new.organization_id and m.user_id=principal and m.active
        and m.role in ('owner','admin','manager','advisor')
        and (m.branch_id is null or m.branch_id=new.branch_id)) then
      raise exception 'El asesor vinculado no está habilitado en esta sucursal' using errcode='42501';
    end if;
  elsif new.parent_quote_id is not null or new.public_request_id is not null then
    -- The earlier inheritance trigger already checked source consistency.
    return new;
  end if;
  new.advisor_id := principal;
  return new;
end;
$$;

notify pgrst, 'reload schema';
commit;

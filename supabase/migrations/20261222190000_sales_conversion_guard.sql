-- Permit the narrowly scoped traceability writes made by a confirmed POS sale.
-- Cashiers may have sales access without CRM or quote editing permissions.
do $migration$
declare
  definition text;
  anchor text := '  v_module := app_private.visualcorp_module_for_table(tg_table_name);';
  addition text := $guard$
  if tg_op = 'UPDATE' and tg_table_name = 'central_quotes' then
    v_branch := null;
    select s.branch_id into v_branch from public.sales s
      where s.central_quote_id=(to_jsonb(new)->>'id')::uuid
        and s.organization_id=v_org and s.status='confirmed' limit 1;
    if v_branch is not null
      and app_private.has_visualcorp_access(v_org,'sales','edit',v_branch)
      and (to_jsonb(new)-array['status','customer_id','updated_at'])=(to_jsonb(old)-array['status','customer_id','updated_at'])
      and (to_jsonb(new)->>'status')='converted'
      and exists(select 1 from public.sales s where s.central_quote_id=(to_jsonb(new)->>'id')::uuid
        and s.organization_id=v_org and s.status='confirmed'
        and s.customer_id is not distinct from nullif(to_jsonb(new)->>'customer_id','')::uuid)
    then return new; end if;
  end if;
  if tg_op = 'UPDATE' and tg_table_name = 'public_requests' and pg_trigger_depth()>1 then
    v_branch := nullif(to_jsonb(new)->>'branch_id','')::uuid;
    if app_private.has_visualcorp_access(v_org,'quotes','edit',v_branch)
      and (to_jsonb(new)-array['status','customer_id','updated_at'])=(to_jsonb(old)-array['status','customer_id','updated_at'])
      and (to_jsonb(new)->>'status')='quoted'
      and (to_jsonb(old)->>'status') in ('new','contacted','quoted')
      and exists(select 1 from public.central_quotes q where q.public_request_id=(to_jsonb(new)->>'id')::uuid
        and q.organization_id=v_org and q.customer_id is not distinct from nullif(to_jsonb(new)->>'customer_id','')::uuid)
    then return new; end if;
    select s.branch_id into v_branch from public.sales s
      join public.central_quotes q on q.id=s.central_quote_id and q.organization_id=s.organization_id
      where q.public_request_id=(to_jsonb(new)->>'id')::uuid and s.organization_id=v_org
        and s.status='confirmed' and (to_jsonb(new)->>'branch_id' is null or s.branch_id=(to_jsonb(new)->>'branch_id')::uuid)
        and s.customer_id is not distinct from nullif(to_jsonb(new)->>'customer_id','')::uuid
      limit 1;
    if v_branch is not null and app_private.has_visualcorp_access(v_org,'sales','edit',v_branch)
      and (to_jsonb(new)-array['status','customer_id','updated_at'])=(to_jsonb(old)-array['status','customer_id','updated_at'])
      and (to_jsonb(new)->>'status')='won'
    then return new; end if;
  end if;
$guard$;
begin
  select pg_get_functiondef('app_private.visualcorp_guard_write()'::regprocedure) into definition;
  if position(anchor in definition)=0 then raise exception 'Write guard definition changed'; end if;
  execute replace(definition,anchor,addition||anchor);
end $migration$;

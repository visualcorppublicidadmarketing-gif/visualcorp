-- Repairs customer-name filtering and collected-payment output without changing the RPC signature.
create or replace function public.search_visualcorp_pos_sales(
  p_organization_id uuid,
  p_branch_id uuid,
  p_query text default '',
  p_balance_filter text default 'all',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_limit integer default 40,
  p_offset integer default 0,
  p_include_sale_ids uuid[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_query text := left(trim(coalesce(p_query,'')),120);
  v_limit integer := least(100,greatest(1,coalesce(p_limit,40)));
  v_offset integer := greatest(0,coalesce(p_offset,0));
  v_result jsonb;
begin
  if v_user is null then raise exception 'Inicia sesión para consultar las ventas.' using errcode = '42501'; end if;
  if coalesce(p_balance_filter,'all') not in ('all','balance','paid') then raise exception 'Filtro de saldo no válido.' using errcode = '22023'; end if;
  if not exists(select 1 from public.branches b where b.id=p_branch_id and b.organization_id=p_organization_id and b.active)
    or not app_private.has_visualcorp_access(p_organization_id,'sales','view',p_branch_id) then
    raise exception 'No tienes permiso para consultar ventas en esta sucursal.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_include_sale_ids),0)>100 then raise exception 'Hay demasiadas ventas pendientes de recuperación.' using errcode = '22023'; end if;

  with matched as (
    select s.id,s.sale_code,s.customer_id,s.status,s.urgent_backorder,s.total,s.note,s.payment_method,s.created_at,
      c.full_name as customer_name,
      b.adjusted_total,b.returned_value,b.paid,b.settled_refund,b.collected,b.balance,b.customer_credit,
      (select coalesce(jsonb_agg(jsonb_build_object('description',left(sl.description_snapshot,240),'quantity',sl.quantity)
        order by sl.id),'[]'::jsonb) from public.sale_lines sl where sl.sale_id=s.id and sl.organization_id=s.organization_id) as sale_lines,
      (select coalesce(jsonb_agg(jsonb_build_object('method',sp.method,'amount',sp.amount)
        order by sp.created_at,sp.id),'[]'::jsonb) from public.sale_payments sp where sp.sale_id=s.id and sp.organization_id=s.organization_id) as sale_payments
    from public.sales s
    left join public.customers c on c.id=s.customer_id and c.organization_id=s.organization_id
    cross join lateral app_private.visualcorp_sale_balance(s.organization_id,s.id) b
    where s.organization_id=p_organization_id and s.branch_id=p_branch_id and s.status='confirmed'
      and ((p_from is null or s.created_at>=p_from) and (p_to is null or s.created_at<p_to)
        or s.id=any(coalesce(p_include_sale_ids,'{}'::uuid[])))
      and (v_query='' or s.sale_code ilike '%'||replace(replace(replace(v_query,'\','\\'),'%','\%'),'_','\_')||'%' escape '\'
        or coalesce(c.full_name,'') ilike '%'||replace(replace(replace(v_query,'\','\\'),'%','\%'),'_','\_')||'%' escape '\'
        or coalesce(s.note,'') ilike '%'||replace(replace(replace(v_query,'\','\\'),'%','\%'),'_','\_')||'%' escape '\'
        or exists(select 1 from public.sale_lines sl where sl.sale_id=s.id and sl.organization_id=s.organization_id
          and sl.description_snapshot ilike '%'||replace(replace(replace(v_query,'\','\\'),'%','\%'),'_','\_')||'%' escape '\')
        or s.id=any(coalesce(p_include_sale_ids,'{}'::uuid[])))
  ), filtered as (
    select * from matched
    where coalesce(p_balance_filter,'all')='all' or (p_balance_filter='balance' and balance>0) or (p_balance_filter='paid' and balance<=0)
      or id=any(coalesce(p_include_sale_ids,'{}'::uuid[]))
  ), paged as (
    select filtered.*,row_number() over(order by created_at desc,id desc) as row_number
    from filtered order by created_at desc,id desc limit v_limit+1 offset v_offset
  )
  select jsonb_build_object(
    'items',coalesce((select jsonb_agg(jsonb_build_object(
      'id',id,'code',coalesce(sale_code,left(id::text,8)),'customer_id',customer_id,'customer',coalesce(customer_name,''),
      'total',total,'adjusted_total',adjusted_total,'returned_value',returned_value,'paid',collected,
      'settled_refund',settled_refund,'balance',balance,'customer_credit',customer_credit,
      'date',created_at,'method',case when (select count(distinct payment.value->>'method') from jsonb_array_elements(sale_payments) as payment(value))>1 then 'Pago dividido'
        else coalesce((select case payment.value->>'method' when 'cash' then 'Efectivo' when 'transfer' then 'Transferencia' when 'card' then 'Tarjeta' else 'Otro' end from jsonb_array_elements(sale_payments) as payment(value) limit 1),
          case payment_method when 'cash' then 'Efectivo' when 'transfer' then 'Transferencia' when 'card' then 'Tarjeta' else 'Otro' end) end,
      'description',coalesce((select string_agg(line.value->>'description',', ') from jsonb_array_elements(sale_lines) as line(value)),''),
      'quantity',coalesce((select sum((line.value->>'quantity')::numeric) from jsonb_array_elements(sale_lines) as line(value)),0),
      'urgent',urgent_backorder,'status',status,'note',note
    ) order by created_at desc,id desc) from paged where row_number<=v_offset+v_limit),'[]'::jsonb),
    'has_more',(select count(*)>v_limit from paged),
    'total_count',(select count(*) from filtered),
    'total_amount',(select coalesce(sum(adjusted_total),0) from filtered),
    'total_balance',(select coalesce(sum(balance),0) from filtered),
    'common_method',(select method from (
      select f.id,case when count(distinct sp.method)>1 then 'Pago dividido'
        else coalesce(min(case when sp.method is null then null when sp.method='cash' then 'Efectivo' when sp.method='transfer' then 'Transferencia' when sp.method='card' then 'Tarjeta' else 'Otro' end),
          case f.payment_method when 'cash' then 'Efectivo' when 'transfer' then 'Transferencia' when 'card' then 'Tarjeta' else 'Otro' end) end as method
      from filtered f left join public.sale_payments sp on sp.sale_id=f.id and sp.organization_id=p_organization_id
      group by f.id,f.payment_method
    ) methods group by method order by count(*) desc,method limit 1)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.search_visualcorp_pos_sales(uuid,uuid,text,text,timestamptz,timestamptz,integer,integer,uuid[]) from public,anon;
grant execute on function public.search_visualcorp_pos_sales(uuid,uuid,text,text,timestamptz,timestamptz,integer,integer,uuid[]) to authenticated;

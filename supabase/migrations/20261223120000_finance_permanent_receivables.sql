-- Permanent receivables query across weeks, reusing the single balance rule
-- app_private.visualcorp_sale_balance and enforcing branch/advisor permissions.
create or replace function public.get_visualcorp_permanent_receivables(
  p_organization_id uuid,
  p_branch_id uuid default null,
  p_advisor_id uuid default null,
  p_limit integer default 100,
  p_offset integer default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_limit integer := least(500, greatest(1, coalesce(p_limit, 100)));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_has_org_view boolean := false;
  v_result jsonb;
begin
  if v_user is null then
    raise exception 'Inicia sesión para consultar la cartera de clientes.' using errcode = '42501';
  end if;
  if p_organization_id is null then
    raise exception 'Organización no especificada.' using errcode = '22023';
  end if;

  if p_branch_id is not null then
    if not app_private.has_visualcorp_access(p_organization_id, 'sales', 'view', p_branch_id) then
      raise exception 'No tienes permiso para consultar la cartera de esta sucursal.' using errcode = '42501';
    end if;
  else
    select exists (
      select 1 from public.branches b
      where b.organization_id = p_organization_id
        and b.active
        and app_private.has_visualcorp_access(p_organization_id, 'sales', 'view', b.id)
    ) into v_has_org_view;
    if not v_has_org_view then
      raise exception 'No tienes permiso para consultar la cartera de esta organización.' using errcode = '42501';
    end if;
  end if;

  with authorized_sales as (
    select
      s.id,
      s.sale_code,
      s.customer_id,
      c.full_name as customer_name,
      c.phone as customer_phone,
      s.branch_id,
      br.name as branch_name,
      s.advisor_id,
      s.created_at,
      b.adjusted_total,
      b.returned_value,
      b.settled_refund,
      b.collected,
      b.balance,
      b.customer_credit,
      coalesce((
        select sum(sr.refund_amount)
        from public.sale_returns sr
        where sr.organization_id = s.organization_id
          and sr.sale_id = s.id
          and sr.refund_status = 'pending'
      ), 0)::numeric(14,2) as pending_refund,
      (
        select max(sp.created_at)
        from public.sale_payments sp
        where sp.organization_id = s.organization_id
          and sp.sale_id = s.id
      ) as last_payment_at
    from public.sales s
    left join public.customers c on c.id = s.customer_id and c.organization_id = s.organization_id
    left join public.branches br on br.id = s.branch_id and br.organization_id = s.organization_id
    cross join lateral app_private.visualcorp_sale_balance(s.organization_id, s.id) b
    where s.organization_id = p_organization_id
      and s.status = 'confirmed'
      and (p_branch_id is null or s.branch_id = p_branch_id)
      and app_private.has_visualcorp_access(p_organization_id, 'sales', 'view', s.branch_id)
      and (p_advisor_id is null or s.advisor_id = p_advisor_id)
      and (b.balance > 0 or b.customer_credit > 0)
  ), paged as (
    select
      a.*,
      row_number() over (order by a.balance desc, a.created_at asc, a.id asc) as rn
    from authorized_sales a
    order by a.balance desc, a.created_at asc, a.id asc
    limit v_limit + 1 offset v_offset
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id,
        'sale_code', coalesce(sale_code, left(id::text, 8)),
        'customer_id', customer_id,
        'customer_name', customer_name,
        'customer_phone', customer_phone,
        'branch_id', branch_id,
        'branch_name', branch_name,
        'advisor_id', advisor_id,
        'created_at', created_at,
        'adjusted_total', adjusted_total,
        'returned_value', returned_value,
        'settled_refund', settled_refund,
        'pending_refund', pending_refund,
        'collected', collected,
        'balance', balance,
        'customer_credit', customer_credit,
        'last_payment_at', last_payment_at
      ) order by balance desc, created_at asc, id asc)
      from paged where rn <= v_limit
    ), '[]'::jsonb),
    'has_more', (select count(*) > v_limit from paged),
    'total_count', (select count(*) from authorized_sales),
    'total_balance', (select coalesce(sum(balance), 0) from authorized_sales),
    'total_credit', (select coalesce(sum(customer_credit), 0) from authorized_sales)
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_visualcorp_permanent_receivables(uuid, uuid, uuid, integer, integer) from public, anon;
grant execute on function public.get_visualcorp_permanent_receivables(uuid, uuid, uuid, integer, integer) to authenticated;

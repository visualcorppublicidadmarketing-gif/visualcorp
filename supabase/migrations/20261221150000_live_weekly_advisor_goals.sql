-- Weekly progress uses the existing branch/register assignment, confirmed sales and returned item values.
-- SECURITY INVOKER preserves all existing table RLS and explicitly limits team scope.
create or replace function public.get_weekly_advisor_goal_progress(
  p_organization_id uuid,
  p_week_start date,
  p_team_scope boolean default false
)
returns table (
  advisor_id uuid,
  advisor_name text,
  branch_id uuid,
  branch_name text,
  register_id uuid,
  register_name text,
  goal_amount numeric,
  net_sales numeric,
  sale_count bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  with visible_registers as (
    select r.id, r.branch_id, r.assigned_advisor_id, r.name, g.goal_amount
    from public.cash_registers r
    left join public.cash_register_weekly_goals g
      on g.organization_id = r.organization_id
      and g.cash_register_id = r.id and g.week_start = p_week_start
    where r.organization_id = p_organization_id
      and r.active
      and (select auth.uid()) is not null
      and extract(isodow from p_week_start) = 1
      and (
        r.assigned_advisor_id = (select auth.uid())
        or (p_team_scope and (
          app_private.has_visualcorp_access(r.organization_id, 'finance', 'view', r.branch_id)
          or app_private.has_visualcorp_access(r.organization_id, 'team', 'view', r.branch_id)
        ))
      )
  ), visible_sales as materialized (
    select s.id, s.organization_id, s.advisor_id, s.branch_id, s.total,
      s.subtotal, s.discount_total
    from public.sales s
    where s.organization_id = p_organization_id
      and s.status = 'confirmed' and s.advisor_id is not null
      and s.created_at >= (p_week_start::timestamp at time zone 'America/Guayaquil')
      and s.created_at < ((p_week_start + 7)::timestamp at time zone 'America/Guayaquil')
      and (select auth.uid()) is not null
      and extract(isodow from p_week_start) = 1
      and (
        s.advisor_id = (select auth.uid())
        or (p_team_scope and (
          app_private.has_visualcorp_access(s.organization_id, 'finance', 'view', s.branch_id)
          or app_private.has_visualcorp_access(s.organization_id, 'team', 'view', s.branch_id)
        ))
      )
  ), returned as (
    select s.id as sale_id,
      sum(rl.quantity * sl.unit_price * (1 - case when s.subtotal > 0
        then least(1, coalesce(s.discount_total, 0) / s.subtotal) else 0 end)) as amount
    from visible_sales s
    join public.sale_returns sr on sr.sale_id = s.id
      and sr.organization_id = s.organization_id and sr.kind <> 'cancellation'
    join public.sale_return_lines rl on rl.return_id = sr.id and rl.organization_id = sr.organization_id
    join public.sale_lines sl on sl.id = rl.sale_line_id and sl.organization_id = rl.organization_id and sl.sale_id = s.id
    group by s.id
  ), sales_totals as (
    select s.advisor_id, s.branch_id,
      round(sum(greatest(0, coalesce(s.total, 0) - coalesce(r.amount, 0))), 2) as net_sales,
      count(*) as sale_count
    from visible_sales s left join returned r on r.sale_id = s.id
    group by s.advisor_id, s.branch_id
  ), merged as (
    select coalesce(r.assigned_advisor_id, s.advisor_id) as advisor_id,
      coalesce(r.branch_id, s.branch_id) as branch_id,
      r.id as register_id, r.name as register_name,
      r.goal_amount, coalesce(s.net_sales, 0) as net_sales, coalesce(s.sale_count, 0) as sale_count
    from visible_registers r
    full join sales_totals s on s.advisor_id = r.assigned_advisor_id and s.branch_id = r.branch_id
  )
  select m.advisor_id, p.full_name, m.branch_id, b.name, m.register_id, m.register_name,
    m.goal_amount, m.net_sales, m.sale_count
  from merged m
  left join public.profiles p on p.user_id = m.advisor_id
  left join public.branches b on b.id = m.branch_id and b.organization_id = p_organization_id
  order by m.advisor_id, m.branch_id;
$$;

revoke all on function public.get_weekly_advisor_goal_progress(uuid, date, boolean) from public, anon;
grant execute on function public.get_weekly_advisor_goal_progress(uuid, date, boolean) to authenticated;

-- Add only RLS-enabled tables used to invalidate the weekly progress snapshot.
do $$
declare
  source text;
begin
  foreach source in array array['cash_registers', 'cash_register_weekly_goals', 'sale_return_lines']
  loop
    if not exists (
      select 1 from pg_catalog.pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = source
    ) then
      execute format('alter publication supabase_realtime add table public.%I', source);
    end if;
  end loop;
end;
$$;

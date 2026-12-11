-- Phase A: POS Order ID traceability & preflight metadata in fleet_art_queue
alter table public.fleet_art_queue
  add column if not exists order_code text not null default '',
  add column if not exists sale_id uuid references public.sales(id) on delete set null,
  add column if not exists customer_name text not null default '',
  add column if not exists customer_phone text not null default '',
  add column if not exists payment_status text not null default '',
  add column if not exists sale_total numeric(12,2),
  add column if not exists sale_paid numeric(12,2),
  add column if not exists sale_balance numeric(12,2),
  add column if not exists preflight_warnings text[] not null default '{}'::text[];

create index if not exists idx_fleet_art_queue_order_code
  on public.fleet_art_queue (organization_id, order_code)
  where order_code <> '';

create index if not exists idx_fleet_art_queue_sale_id
  on public.fleet_art_queue (sale_id)
  where sale_id is not null;

create or replace function public.sync_art_queue_pos_link(p_art_queue_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q public.fleet_art_queue%rowtype;
  v_code_clean text;
  v_suffix text;
  v_sale public.sales%rowtype;
  v_paid numeric(12,2) := 0;
  v_balance numeric(12,2) := 0;
  v_pay_status text := '';
  v_cust_name text := '';
  v_cust_phone text := '';
  v_adv_name text := '';
begin
  select * into v_q
  from public.fleet_art_queue q
  where q.id = p_art_queue_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  if not (
    app_private.has_printer_control_access(v_q.organization_id, v_q.branch_id, 'control')
    or app_private.is_active_printer_device(v_q.organization_id, v_q.branch_id)
  ) then
    raise exception 'Sin autorización para vincular venta POS con Cola de Artes.';
  end if;

  v_code_clean := upper(trim(coalesce(v_q.order_code, '')));
  if length(v_code_clean) < 3 then
    return jsonb_build_object('ok', true, 'linked', false, 'reason', 'no_order_code');
  end if;

  v_suffix := right(regexp_replace(v_code_clean, '[^A-Z0-9]', '', 'g'), 6);

  select s.* into v_sale
  from public.sales s
  where s.organization_id = v_q.organization_id
    and s.status <> 'cancelled'
    and (
      upper(s.sale_code) = v_code_clean
      or (length(v_suffix) = 6 and right(upper(s.sale_code), 6) = v_suffix and s.created_at >= now() - interval '60 days')
    )
  order by
    case when upper(s.sale_code) = v_code_clean then 0 else 1 end,
    s.created_at desc
  limit 1;

  if v_sale.id is null then
    return jsonb_build_object('ok', true, 'linked', false, 'order_code', v_code_clean);
  end if;

  select coalesce(sum(sp.amount), 0)::numeric(12,2)
  into v_paid
  from public.sale_payments sp
  where sp.sale_id = v_sale.id;

  v_balance := greatest(0, coalesce(v_sale.total, 0) - v_paid)::numeric(12,2);
  v_pay_status := case
    when coalesce(v_sale.total, 0) > 0 and v_paid >= coalesce(v_sale.total, 0) then 'paid'
    when v_paid > 0 then 'partial'
    else 'unpaid'
  end;

  if v_sale.customer_id is not null then
    select coalesce(c.full_name, ''), coalesce(c.phone, '')
    into v_cust_name, v_cust_phone
    from public.customers c
    where c.id = v_sale.customer_id;
  end if;

  if length(trim(coalesce(v_q.advisor_name, ''))) = 0 and v_sale.advisor_id is not null then
    select coalesce(nullif(trim(pr.full_name), ''), nullif(trim(p.full_name), ''), '')
    into v_adv_name
    from public.profiles p
    left join public.personnel_account_links pal on pal.user_id = p.user_id and pal.organization_id = v_sale.organization_id
    left join public.personnel_records pr on pr.id = pal.personnel_id
    where p.user_id = v_sale.advisor_id
    limit 1;
  end if;

  update public.fleet_art_queue q
  set
    sale_id = v_sale.id,
    order_code = v_sale.sale_code,
    customer_name = coalesce(nullif(trim(v_cust_name), ''), q.customer_name),
    customer_phone = coalesce(nullif(trim(v_cust_phone), ''), q.customer_phone),
    advisor_name = coalesce(nullif(trim(q.advisor_name), ''), nullif(trim(v_adv_name), ''), q.advisor_name),
    payment_status = v_pay_status,
    sale_total = v_sale.total,
    sale_paid = v_paid,
    sale_balance = v_balance,
    is_urgent = q.is_urgent or coalesce(v_sale.urgent_backorder, false),
    updated_at = now()
  where q.id = v_q.id;

  return jsonb_build_object(
    'ok', true,
    'linked', true,
    'sale_id', v_sale.id,
    'sale_code', v_sale.sale_code,
    'payment_status', v_pay_status,
    'sale_total', v_sale.total,
    'sale_paid', v_paid,
    'sale_balance', v_balance,
    'customer_name', v_cust_name
  );
end;
$$;

create or replace function public.get_pos_recent_orders_for_bridge(
  p_organization_id uuid,
  p_branch_id uuid default null,
  p_limit integer default 25
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lim integer := greatest(1, least(coalesce(p_limit, 25), 80));
  v_rows jsonb := '[]'::jsonb;
begin
  if not (
    app_private.has_printer_control_access(p_organization_id, p_branch_id, 'view')
    or app_private.is_active_printer_device(p_organization_id, p_branch_id)
  ) then
    raise exception 'Sin autorización para consultar ventas POS.';
  end if;

  with pay as (
    select sale_id, coalesce(sum(amount), 0)::numeric(12,2) as paid_amount
    from public.sale_payments
    where organization_id = p_organization_id
    group by sale_id
  ),
  lines_agg as (
    select
      sl.sale_id,
      string_agg(coalesce(sl.description_snapshot, sl.sku_snapshot, 'Ítem') || ' x' || coalesce(sl.quantity::text, '1'), ' · ' order by sl.id) as lines_summary
    from public.sale_lines sl
    where sl.organization_id = p_organization_id
    group by sl.sale_id
  ),
  recent as (
    select
      s.id,
      s.sale_code,
      s.branch_id,
      s.status,
      s.total,
      coalesce(p.paid_amount, 0)::numeric(12,2) as paid_amount,
      greatest(0, coalesce(s.total, 0) - coalesce(p.paid_amount, 0))::numeric(12,2) as balance_due,
      case
        when coalesce(s.total, 0) > 0 and coalesce(p.paid_amount, 0) >= coalesce(s.total, 0) then 'paid'
        when coalesce(p.paid_amount, 0) > 0 then 'partial'
        else 'unpaid'
      end as payment_status,
      coalesce(s.payment_method, '') as payment_method,
      coalesce(s.urgent_backorder, false) as urgent_backorder,
      coalesce(c.full_name, 'Consumidor Final') as customer_name,
      coalesce(c.phone, '') as customer_phone,
      coalesce(nullif(trim(pr.full_name), ''), nullif(trim(pf.full_name), ''), '') as advisor_name,
      coalesce(la.lines_summary, '') as lines_summary,
      s.created_at
    from public.sales s
    left join pay p on p.sale_id = s.id
    left join lines_agg la on la.sale_id = s.id
    left join public.customers c on c.id = s.customer_id
    left join public.profiles pf on pf.user_id = s.advisor_id
    left join public.personnel_account_links pal on pal.user_id = s.advisor_id and pal.organization_id = s.organization_id
    left join public.personnel_records pr on pr.id = pal.personnel_id
    where s.organization_id = p_organization_id
      and (p_branch_id is null or s.branch_id = p_branch_id)
      and s.status <> 'cancelled'
    order by s.created_at desc
    limit v_lim
  )
  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
  into v_rows
  from recent r;

  return jsonb_build_object('ok', true, 'orders', v_rows);
end;
$$;

create or replace function public.get_admin_executive_summary_for_bridge(
  p_organization_id uuid,
  p_branch_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (timezone('America/Guayaquil', now()))::date;
  v_sales_count integer := 0;
  v_sales_total numeric(12,2) := 0;
  v_paid_today numeric(12,2) := 0;
  v_open_cash integer := 0;
  v_art_pending integer := 0;
  v_art_urgent integer := 0;
  v_art_printed_7d integer := 0;
  v_online_pcs integer := 0;
begin
  if not (
    app_private.has_printer_control_access(p_organization_id, p_branch_id, 'view')
    or app_private.is_active_printer_device(p_organization_id, p_branch_id)
  ) then
    raise exception 'Sin autorización para consultar resumen ejecutivo.';
  end if;

  select count(*)::integer, coalesce(sum(total), 0)::numeric(12,2)
  into v_sales_count, v_sales_total
  from public.sales s
  where s.organization_id = p_organization_id
    and (p_branch_id is null or s.branch_id = p_branch_id)
    and s.status <> 'cancelled'
    and (timezone('America/Guayaquil', s.created_at))::date = v_today;

  select coalesce(sum(sp.amount), 0)::numeric(12,2)
  into v_paid_today
  from public.sale_payments sp
  join public.sales s on s.id = sp.sale_id
  where sp.organization_id = p_organization_id
    and (p_branch_id is null or s.branch_id = p_branch_id)
    and (timezone('America/Guayaquil', sp.created_at))::date = v_today;

  select count(*)::integer
  into v_open_cash
  from public.cash_sessions cs
  where cs.organization_id = p_organization_id
    and (p_branch_id is null or cs.branch_id = p_branch_id)
    and cs.status = 'open';

  select
    count(*) filter (where status in ('pending','processing','ready','failed'))::integer,
    count(*) filter (where status in ('pending','processing','ready','failed') and is_urgent)::integer,
    count(*) filter (where status = 'printed' and coalesce(printed_at, updated_at) >= now() - interval '7 days')::integer
  into v_art_pending, v_art_urgent, v_art_printed_7d
  from public.fleet_art_queue q
  where q.organization_id = p_organization_id
    and (p_branch_id is null or q.branch_id = p_branch_id);

  select count(*)::integer
  into v_online_pcs
  from public.printer_controller_devices d
  where d.organization_id = p_organization_id
    and (p_branch_id is null or d.branch_id = p_branch_id)
    and d.revoked_at is null
    and d.status = 'active'
    and d.last_seen_at >= now() - interval '3 minutes';

  return jsonb_build_object(
    'ok', true,
    'today', v_today,
    'salesCount', v_sales_count,
    'salesTotal', v_sales_total,
    'paidToday', v_paid_today,
    'openCashSessions', v_open_cash,
    'artPending', v_art_pending,
    'artUrgent', v_art_urgent,
    'artPrinted7d', v_art_printed_7d,
    'onlinePcs', v_online_pcs
  );
end;
$$;

grant execute on function public.sync_art_queue_pos_link(uuid) to authenticated;
grant execute on function public.get_pos_recent_orders_for_bridge(uuid, uuid, integer) to authenticated;
grant execute on function public.get_admin_executive_summary_for_bridge(uuid, uuid) to authenticated;

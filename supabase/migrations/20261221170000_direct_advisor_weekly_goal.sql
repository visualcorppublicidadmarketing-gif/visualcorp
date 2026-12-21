-- Assign a weekly goal without changing the existing register's name, assignment or activation.
create or replace function public.set_advisor_weekly_goal(
  p_organization_id uuid,
  p_branch_id uuid,
  p_advisor_id uuid,
  p_week_start date,
  p_goal_amount numeric
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_register_id uuid;
  v_advisor_name text;
  v_register_name text;
begin
  if v_user is null or p_week_start is null or extract(isodow from p_week_start) <> 1
    or p_goal_amount is null or p_goal_amount < 0.01 or p_goal_amount >= 1000000000000
    or p_goal_amount <> round(p_goal_amount, 2) then
    raise exception 'Selecciona una semana válida e ingresa una meta mayor a cero con máximo dos decimales.' using errcode = '22023';
  end if;

  if p_week_start < date_trunc('week', timezone('America/Guayaquil', now()))::date then
    raise exception 'No se pueden modificar metas de semanas anteriores.' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.branches b
    where b.id = p_branch_id and b.organization_id = p_organization_id and b.active
  ) then
    raise exception 'La sucursal no está disponible.' using errcode = '42501';
  end if;

  select a.full_name into v_advisor_name
  from public.list_visualcorp_cash_register_advisors(p_branch_id) a
  where a.user_id = p_advisor_id and a.role = 'advisor';
  if not found then
    raise exception 'La asesora no está habilitada para esta sucursal.' using errcode = '42501';
  end if;

  select r.id into v_register_id
  from public.cash_registers r
  where r.organization_id = p_organization_id and r.branch_id = p_branch_id
    and r.assigned_advisor_id = p_advisor_id and r.active
  for update;

  if v_register_id is null then
    v_register_name := left('Caja ' || coalesce(nullif(trim(v_advisor_name), ''), 'Asesora'), 80);
    if exists (select 1 from public.cash_registers r
      where r.organization_id = p_organization_id and r.branch_id = p_branch_id
        and r.active and lower(r.name) = lower(v_register_name)) then
      v_register_name := left(v_register_name, 42) || ' ' || p_advisor_id::text;
    end if;
    begin
      return public.create_cash_register_with_weekly_goal(
        p_organization_id, p_branch_id, v_register_name, p_advisor_id, p_week_start, p_goal_amount
      );
    exception when unique_violation then
      -- Another request may have created the assigned register first.
      select r.id into v_register_id
      from public.cash_registers r
      where r.organization_id = p_organization_id and r.branch_id = p_branch_id
        and r.assigned_advisor_id = p_advisor_id and r.active
      for update;
      if v_register_id is null then raise; end if;
    end;
  end if;

  insert into public.cash_register_weekly_goals (
    organization_id, cash_register_id, week_start, goal_amount, created_by, updated_by
  ) values (
    p_organization_id, v_register_id, p_week_start, p_goal_amount, v_user, v_user
  )
  on conflict (organization_id, cash_register_id, week_start)
  do update set goal_amount = excluded.goal_amount, updated_by = v_user, updated_at = now();

  return v_register_id;
end;
$$;

revoke all on function public.set_advisor_weekly_goal(uuid, uuid, uuid, date, numeric) from public, anon;
grant execute on function public.set_advisor_weekly_goal(uuid, uuid, uuid, date, numeric) to authenticated;

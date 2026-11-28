-- Roll logs inherit the branch boundary of their parent physical roll.
-- Keep the insert policy branch-scoped as defense in depth even though the
-- current authenticated role writes through authorized RPCs only.
drop policy if exists inventory_roll_logs_select on public.inventory_roll_logs;
create policy inventory_roll_logs_select on public.inventory_roll_logs
  for select to authenticated
  using (
    exists (
      select 1
      from public.inventory_active_rolls roll
      where roll.id = inventory_roll_logs.roll_id
        and roll.organization_id = inventory_roll_logs.organization_id
        and app_private.has_visualcorp_access(
          roll.organization_id, 'inventory', 'view', roll.branch_id
        )
    )
  );

drop policy if exists inventory_roll_logs_insert on public.inventory_roll_logs;
create policy inventory_roll_logs_insert on public.inventory_roll_logs
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.inventory_active_rolls roll
      where roll.id = inventory_roll_logs.roll_id
        and roll.organization_id = inventory_roll_logs.organization_id
        and app_private.has_visualcorp_access(
          roll.organization_id, 'inventory', 'edit', roll.branch_id
        )
    )
  );

-- Ink logs inherit the branch boundary of their parent active ink record.
-- The log table intentionally keeps organization_id for tenant filtering, but
-- branch access must be checked through inventory_active_inks.branch_id.
drop policy if exists inventory_ink_logs_select on public.inventory_ink_logs;
create policy inventory_ink_logs_select on public.inventory_ink_logs
  for select to authenticated
  using (
    exists (
      select 1
      from public.inventory_active_inks ink
      where ink.id = inventory_ink_logs.ink_id
        and ink.organization_id = inventory_ink_logs.organization_id
        and app_private.has_visualcorp_access(
          ink.organization_id, 'inventory', 'view', ink.branch_id
        )
    )
  );

drop policy if exists inventory_ink_logs_insert on public.inventory_ink_logs;
create policy inventory_ink_logs_insert on public.inventory_ink_logs
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.inventory_active_inks ink
      where ink.id = inventory_ink_logs.ink_id
        and ink.organization_id = inventory_ink_logs.organization_id
        and app_private.has_visualcorp_access(
          ink.organization_id, 'inventory', 'edit', ink.branch_id
        )
    )
  );

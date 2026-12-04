alter table public.fleet_hotfolder_events
  add column if not exists detected_order_code text null check (detected_order_code is null or char_length(detected_order_code) <= 48),
  add column if not exists matched_job_id uuid null references public.production_jobs(id) on delete set null;

create index if not exists idx_fleet_hotfolder_events_matched_job
  on public.fleet_hotfolder_events (matched_job_id);

create table if not exists public.fleet_print_tickets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  target_device_id uuid not null references public.printer_controller_devices(id) on delete cascade,
  ticket_type text not null default 'qr_label' check (ticket_type in ('qr_label','pos_receipt','work_order')),
  order_code text not null default '' check (char_length(order_code) <= 64),
  title text not null check (char_length(trim(title)) between 1 and 120),
  subtitle text null check (subtitle is null or char_length(subtitle) <= 240),
  qr_url text null check (qr_url is null or char_length(qr_url) <= 400),
  copies smallint not null default 1 check (copies between 1 and 10),
  printer_name text null check (printer_name is null or char_length(printer_name) <= 120),
  status text not null default 'queued' check (status in ('queued','printing','printed','failed','cancelled')),
  result_message text null,
  created_by uuid null default auth.uid(),
  created_at timestamptz not null default now(),
  completed_at timestamptz null
);

create index if not exists idx_fleet_print_tickets_org_branch
  on public.fleet_print_tickets (organization_id, branch_id, created_at desc);

create index if not exists idx_fleet_print_tickets_target_status
  on public.fleet_print_tickets (target_device_id, status, created_at asc);

alter table public.fleet_print_tickets enable row level security;

drop policy if exists "fleet_print_tickets_select" on public.fleet_print_tickets;
create policy "fleet_print_tickets_select"
  on public.fleet_print_tickets
  for select
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = target_device_id
        and d.organization_id = fleet_print_tickets.organization_id
        and d.branch_id = fleet_print_tickets.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  );

drop policy if exists "fleet_print_tickets_insert" on public.fleet_print_tickets;
create policy "fleet_print_tickets_insert"
  on public.fleet_print_tickets
  for insert
  to authenticated
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

drop policy if exists "fleet_print_tickets_update" on public.fleet_print_tickets;
create policy "fleet_print_tickets_update"
  on public.fleet_print_tickets
  for update
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = target_device_id
        and d.organization_id = fleet_print_tickets.organization_id
        and d.branch_id = fleet_print_tickets.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  )
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = target_device_id
        and d.organization_id = fleet_print_tickets.organization_id
        and d.branch_id = fleet_print_tickets.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  );

drop policy if exists "fleet_print_tickets_delete" on public.fleet_print_tickets;
create policy "fleet_print_tickets_delete"
  on public.fleet_print_tickets
  for delete
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

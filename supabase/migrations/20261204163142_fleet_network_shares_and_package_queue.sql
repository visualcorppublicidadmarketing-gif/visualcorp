create table if not exists public.fleet_network_shares (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  host_device_id uuid null references public.printer_controller_devices(id) on delete set null,
  name text not null check (char_length(trim(name)) between 1 and 80),
  share_name text not null check (share_name ~ '^[A-Za-z0-9._ -]{1,80}(\\[A-Za-z0-9._ -]{1,80})*$'),
  default_letter text not null check (default_letter ~ '^[E-Z]:$'),
  lan_host text null check (lan_host is null or lan_host ~ '^[A-Za-z0-9._-]{1,120}$'),
  tailscale_host text null check (tailscale_host is null or tailscale_host ~ '^[A-Za-z0-9._-]{1,120}$'),
  access_mode text not null default 'ro' check (access_mode in ('ro', 'rw')),
  auto_mount boolean not null default true,
  active boolean not null default true,
  notes text null check (notes is null or char_length(notes) <= 240),
  created_by uuid null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fleet_network_shares_host_required check (lan_host is not null or tailscale_host is not null)
);

drop trigger if exists trg_fleet_network_shares_updated_at on public.fleet_network_shares;
create trigger trg_fleet_network_shares_updated_at
  before update on public.fleet_network_shares
  for each row
  execute function app_private.set_printer_control_updated_at();

create table if not exists public.fleet_package_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  target_device_id uuid not null references public.printer_controller_devices(id) on delete cascade,
  package_id text not null check (package_id in ('powershell7','tailscale','anydesk','parsec','raycast','rclone','7zip','notepadpp','chrome')),
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','cancelled')),
  requested_by uuid null default auth.uid(),
  result_message text null,
  created_at timestamptz not null default now(),
  started_at timestamptz null,
  completed_at timestamptz null
);

create index if not exists idx_fleet_network_shares_org_branch
  on public.fleet_network_shares (organization_id, branch_id, active);

create index if not exists idx_fleet_network_shares_host_device
  on public.fleet_network_shares (host_device_id);

create index if not exists idx_fleet_package_requests_org_branch
  on public.fleet_package_requests (organization_id, branch_id, created_at desc);

create index if not exists idx_fleet_package_requests_target_status
  on public.fleet_package_requests (target_device_id, status, created_at asc);

alter table public.fleet_network_shares enable row level security;
alter table public.fleet_package_requests enable row level security;

drop policy if exists "fleet_network_shares_select" on public.fleet_network_shares;
create policy "fleet_network_shares_select"
  on public.fleet_network_shares
  for select
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );

drop policy if exists "fleet_network_shares_insert" on public.fleet_network_shares;
create policy "fleet_network_shares_insert"
  on public.fleet_network_shares
  for insert
  to authenticated
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

drop policy if exists "fleet_network_shares_update" on public.fleet_network_shares;
create policy "fleet_network_shares_update"
  on public.fleet_network_shares
  for update
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  )
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

drop policy if exists "fleet_network_shares_delete" on public.fleet_network_shares;
create policy "fleet_network_shares_delete"
  on public.fleet_network_shares
  for delete
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

drop policy if exists "fleet_package_requests_select" on public.fleet_package_requests;
create policy "fleet_package_requests_select"
  on public.fleet_package_requests
  for select
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = target_device_id
        and d.organization_id = fleet_package_requests.organization_id
        and d.branch_id = fleet_package_requests.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  );

drop policy if exists "fleet_package_requests_insert" on public.fleet_package_requests;
create policy "fleet_package_requests_insert"
  on public.fleet_package_requests
  for insert
  to authenticated
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

drop policy if exists "fleet_package_requests_update" on public.fleet_package_requests;
create policy "fleet_package_requests_update"
  on public.fleet_package_requests
  for update
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = target_device_id
        and d.organization_id = fleet_package_requests.organization_id
        and d.branch_id = fleet_package_requests.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  )
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = target_device_id
        and d.organization_id = fleet_package_requests.organization_id
        and d.branch_id = fleet_package_requests.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  );

drop policy if exists "fleet_package_requests_delete" on public.fleet_package_requests;
create policy "fleet_package_requests_delete"
  on public.fleet_package_requests
  for delete
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

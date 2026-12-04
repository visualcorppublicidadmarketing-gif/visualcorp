alter table public.fleet_device_telemetry
  add column if not exists disk_free_gb numeric(10,1) null,
  add column if not exists disk_total_gb numeric(10,1) null,
  add column if not exists disk_free_percent smallint null check (disk_free_percent is null or disk_free_percent between 0 and 100);

create table if not exists public.fleet_hotfolder_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  device_id uuid not null references public.printer_controller_devices(id) on delete cascade,
  folder_label text not null check (char_length(trim(folder_label)) between 1 and 80),
  file_name text not null check (char_length(trim(file_name)) between 1 and 200),
  file_ext text not null default '',
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0),
  status text not null default 'detected' check (status in ('detected','printing','done','dismissed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_fleet_hotfolder_events_org_branch
  on public.fleet_hotfolder_events (organization_id, branch_id, created_at desc);

create index if not exists idx_fleet_hotfolder_events_device
  on public.fleet_hotfolder_events (device_id, created_at desc);

alter table public.fleet_hotfolder_events enable row level security;

drop policy if exists "fleet_hotfolder_events_select" on public.fleet_hotfolder_events;
create policy "fleet_hotfolder_events_select"
  on public.fleet_hotfolder_events
  for select
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );

drop policy if exists "fleet_hotfolder_events_insert" on public.fleet_hotfolder_events;
create policy "fleet_hotfolder_events_insert"
  on public.fleet_hotfolder_events
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.printer_controller_devices d
      where d.id = device_id
        and d.organization_id = fleet_hotfolder_events.organization_id
        and d.branch_id = fleet_hotfolder_events.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  );

drop policy if exists "fleet_hotfolder_events_update" on public.fleet_hotfolder_events;
create policy "fleet_hotfolder_events_update"
  on public.fleet_hotfolder_events
  for update
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = device_id
        and d.organization_id = fleet_hotfolder_events.organization_id
        and d.branch_id = fleet_hotfolder_events.branch_id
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
      where d.id = device_id
        and d.organization_id = fleet_hotfolder_events.organization_id
        and d.branch_id = fleet_hotfolder_events.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  );

drop policy if exists "fleet_hotfolder_events_delete" on public.fleet_hotfolder_events;
create policy "fleet_hotfolder_events_delete"
  on public.fleet_hotfolder_events
  for delete
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

create table if not exists public.fleet_custom_apps (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  version text not null check (char_length(trim(version)) between 1 and 32),
  download_url text not null check (download_url ~ '^https://'),
  sha256 text not null check (sha256 ~ '^[a-fA-F0-9]{64}$'),
  silent_args text not null default '/S' check (char_length(silent_args) <= 120),
  active boolean not null default true,
  created_by uuid null default auth.uid(),
  created_at timestamptz not null default now()
);

create index if not exists idx_fleet_custom_apps_org_branch
  on public.fleet_custom_apps (organization_id, branch_id, active);

alter table public.fleet_custom_apps enable row level security;

drop policy if exists "fleet_custom_apps_select" on public.fleet_custom_apps;
create policy "fleet_custom_apps_select"
  on public.fleet_custom_apps
  for select
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );

drop policy if exists "fleet_custom_apps_insert" on public.fleet_custom_apps;
create policy "fleet_custom_apps_insert"
  on public.fleet_custom_apps
  for insert
  to authenticated
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

drop policy if exists "fleet_custom_apps_update" on public.fleet_custom_apps;
create policy "fleet_custom_apps_update"
  on public.fleet_custom_apps
  for update
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  )
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

drop policy if exists "fleet_custom_apps_delete" on public.fleet_custom_apps;
create policy "fleet_custom_apps_delete"
  on public.fleet_custom_apps
  for delete
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

alter table public.fleet_package_requests
  add column if not exists custom_app_id uuid null references public.fleet_custom_apps(id) on delete set null;

create index if not exists idx_fleet_package_requests_custom_app
  on public.fleet_package_requests (custom_app_id);

alter table public.fleet_package_requests
  drop constraint if exists fleet_package_requests_package_id_check;

alter table public.fleet_package_requests
  drop constraint if exists fleet_package_requests_package_target_check;

alter table public.fleet_package_requests
  add constraint fleet_package_requests_package_target_check check (
    (
      package_id in ('powershell7','tailscale','anydesk','parsec','raycast','rclone','7zip','notepadpp','chrome')
      and custom_app_id is null
    )
    or (
      package_id = 'custom_app'
      and custom_app_id is not null
    )
  );

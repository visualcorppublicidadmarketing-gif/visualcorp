create table if not exists public.fleet_device_telemetry (
  device_id uuid primary key references public.printer_controller_devices(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  hostname text not null default '',
  lan_ip text null,
  tailscale_ip text null,
  tailscale_online boolean not null default false,
  tailnet_name text null,
  cpu_percent smallint not null default 0 check (cpu_percent between 0 and 100),
  ram_percent smallint not null default 0 check (ram_percent between 0 and 100),
  ram_used_mb integer not null default 0,
  ram_total_mb integer not null default 0,
  uptime_seconds integer not null default 0,
  bridge_version text null,
  mounted_drives jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_fleet_device_telemetry_updated_at on public.fleet_device_telemetry;
create trigger trg_fleet_device_telemetry_updated_at
  before update on public.fleet_device_telemetry
  for each row
  execute function app_private.set_printer_control_updated_at();

create index if not exists idx_fleet_device_telemetry_org_branch
  on public.fleet_device_telemetry (organization_id, branch_id, updated_at desc);

alter table public.fleet_device_telemetry enable row level security;

drop policy if exists "fleet_device_telemetry_select" on public.fleet_device_telemetry;
create policy "fleet_device_telemetry_select"
  on public.fleet_device_telemetry
  for select
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = device_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
    )
  );

drop policy if exists "fleet_device_telemetry_insert" on public.fleet_device_telemetry;
create policy "fleet_device_telemetry_insert"
  on public.fleet_device_telemetry
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.printer_controller_devices d
      where d.id = device_id
        and d.organization_id = fleet_device_telemetry.organization_id
        and d.branch_id = fleet_device_telemetry.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  );

drop policy if exists "fleet_device_telemetry_update" on public.fleet_device_telemetry;
create policy "fleet_device_telemetry_update"
  on public.fleet_device_telemetry
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.printer_controller_devices d
      where d.id = device_id
        and d.organization_id = fleet_device_telemetry.organization_id
        and d.branch_id = fleet_device_telemetry.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  )
  with check (
    exists (
      select 1
      from public.printer_controller_devices d
      where d.id = device_id
        and d.organization_id = fleet_device_telemetry.organization_id
        and d.branch_id = fleet_device_telemetry.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
    )
  );

drop policy if exists "fleet_device_telemetry_delete" on public.fleet_device_telemetry;
create policy "fleet_device_telemetry_delete"
  on public.fleet_device_telemetry
  for delete
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

create table if not exists public.fleet_messages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  sender_type text not null check (sender_type in ('staff', 'device')),
  sender_name text not null check (char_length(trim(sender_name)) between 1 and 80),
  sender_user_id uuid null default auth.uid(),
  sender_device_id uuid null references public.printer_controller_devices(id) on delete set null,
  target_device_id uuid null references public.printer_controller_devices(id) on delete set null,
  priority text not null default 'normal' check (priority in ('normal', 'urgent')),
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists idx_fleet_messages_org_branch_created
  on public.fleet_messages (organization_id, branch_id, created_at desc);

create index if not exists idx_fleet_messages_target_device
  on public.fleet_messages (target_device_id, created_at desc);

create index if not exists idx_fleet_messages_sender_device
  on public.fleet_messages (sender_device_id);

alter table public.fleet_messages enable row level security;

drop policy if exists "fleet_messages_select" on public.fleet_messages;
create policy "fleet_messages_select"
  on public.fleet_messages
  for select
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.organization_id = fleet_messages.organization_id
        and d.branch_id = fleet_messages.branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
        and d.device_type = 'windows_bridge'
        and (
          fleet_messages.target_device_id is null
          or fleet_messages.target_device_id = d.id
          or fleet_messages.sender_device_id = d.id
        )
    )
  );

drop policy if exists "fleet_messages_insert" on public.fleet_messages;
create policy "fleet_messages_insert"
  on public.fleet_messages
  for insert
  to authenticated
  with check (
    (
      sender_type = 'staff'
      and (
        app_private.has_printer_control_access(organization_id, branch_id, 'control')
        or app_private.has_printer_control_access(organization_id, branch_id, 'manage')
      )
    )
    or (
      sender_type = 'device'
      and sender_device_id is not null
      and exists (
        select 1
        from public.printer_controller_devices d
        where d.id = sender_device_id
          and d.organization_id = fleet_messages.organization_id
          and d.branch_id = fleet_messages.branch_id
          and d.auth_user_id = (select auth.uid())
          and d.status = 'active'
          and d.device_type = 'windows_bridge'
      )
    )
  );

drop policy if exists "fleet_messages_delete" on public.fleet_messages;
create policy "fleet_messages_delete"
  on public.fleet_messages
  for delete
  to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

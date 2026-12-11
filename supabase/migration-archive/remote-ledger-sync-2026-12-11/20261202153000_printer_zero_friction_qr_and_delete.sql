-- v2.5.0: Zero-friction QR device approval sessions
-- and Google Sign-In Android command insert support.

-- 1. Ephemeral QR authentication sessions for Windows bridge devices.
create table if not exists public.printer_device_auth_sessions (
  id uuid primary key default gen_random_uuid(),
  session_token_hash text not null unique,
  short_code text not null,
  device_id uuid not null,
  hostname text not null check (length(trim(hostname)) between 1 and 120),
  status text not null default 'pending' check (status in ('pending','approved','consumed','expired','rejected')),
  organization_id uuid references public.organizations(id) on delete cascade,
  branch_id uuid,
  printer_asset_id uuid,
  approved_by uuid references auth.users(id) on delete set null,
  approved_at timestamptz,
  expires_at timestamptz not null default (now() + interval '3 minutes'),
  created_at timestamptz not null default now()
);

comment on table public.printer_device_auth_sessions is
  'Ephemeral 3-minute QR approval sessions for one-click Windows bridge enrollment. Managed exclusively via service_role.';

create index if not exists printer_device_auth_sessions_status_idx
  on public.printer_device_auth_sessions (status, expires_at);

alter table public.printer_device_auth_sessions enable row level security;
revoke all on public.printer_device_auth_sessions from anon, authenticated;
grant all on public.printer_device_auth_sessions to service_role;

-- 2. Allow authenticated staff (including Google Sign-In on Android without a paired controller_device_id)
-- to insert printer_remote_commands using web or android-* sources.
alter policy printer_remote_commands_request
  on public.printer_remote_commands
  with check (
    requested_by = (select auth.uid())
    and status = 'queued'
    and delivered_at is null and started_at is null and acknowledged_at is null
    and ack_payload is null and error_message is null
    and app_private.is_active_printer_target(
      printer_remote_commands.organization_id,
      printer_remote_commands.branch_id,
      printer_remote_commands.target_id,
      printer_remote_commands.printer_asset_id,
      printer_remote_commands.device_id
    )
    and (
      (
        printer_remote_commands.source in (
          'web','android-button','android-volume-1x','android-volume-2x','android-volume-3x'
        )
        and printer_remote_commands.controller_device_id is null
        and app_private.has_printer_control_access(
          printer_remote_commands.organization_id,
          printer_remote_commands.branch_id,
          'control'
        )
      )
      or
      (
        printer_remote_commands.source in (
          'android-button','android-volume-1x','android-volume-2x','android-volume-3x'
        )
        and printer_remote_commands.controller_device_id is not null
        and exists (
          select 1 from public.printer_controller_devices controller
          where controller.id = printer_remote_commands.controller_device_id
            and controller.organization_id = printer_remote_commands.organization_id
            and controller.branch_id = printer_remote_commands.branch_id
            and controller.device_type = 'android_controller'
            and controller.status = 'active'
            and controller.auth_user_id = (select auth.uid())
        )
      )
    )
  );

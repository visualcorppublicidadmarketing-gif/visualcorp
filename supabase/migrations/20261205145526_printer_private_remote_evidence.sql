-- Ephemeral replies from a registered Windows bridge to its web requester.
alter table public.printer_remote_commands
  drop constraint printer_remote_commands_action_key_check,
  add constraint printer_remote_commands_action_key_check check (action_key in (
    'play','pause_resume','cancel','ping','custom_macro','rename_printer',
    'run_sequence','trigger','focus_app','inspect_app','capture_screenshot',
    'run_maintenance','dismiss_alert','hardware_audit','pc_cleanup','pc_power',
    'wake_lan','bridge_diagnostics'
  ));

create policy printer_remote_commands_private_evidence_request
  on public.printer_remote_commands as restrictive for insert to authenticated
  with check (
    action_key not in ('capture_screenshot', 'bridge_diagnostics', 'inspect_app')
    or (
      source = 'web'
      and app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    )
  );

create table app_private.printer_remote_evidence (
  command_id uuid primary key references public.printer_remote_commands(id) on delete cascade,
  kind text not null check (kind in ('screenshot', 'diagnostics', 'inspection')),
  result jsonb not null,
  expires_at timestamptz not null
);
alter table app_private.printer_remote_evidence enable row level security;
revoke all on app_private.printer_remote_evidence from public, anon, authenticated;
create index printer_remote_evidence_expiry_idx on app_private.printer_remote_evidence(expires_at);

select cron.schedule(
  'printer-remote-evidence-expiry',
  '* * * * *',
  'delete from app_private.printer_remote_evidence where expires_at <= now()'
);

create function app_private.publish_printer_remote_evidence(
  p_command_id uuid, p_kind text, p_result jsonb
)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
begin
  insert into app_private.printer_remote_evidence (command_id, kind, result, expires_at)
  select command.id, p_kind, p_result, least(command.expires_at, now() + interval '2 minutes')
  from public.printer_remote_commands command
  join public.printer_controller_devices bridge
    on bridge.id = command.device_id
    and bridge.organization_id = command.organization_id
    and bridge.branch_id = command.branch_id
  where command.id = p_command_id
    and command.source = 'web'
    and command.status in ('queued', 'delivered', 'running')
    and command.expires_at > now()
    and (
      (p_kind = 'screenshot' and command.action_key in (
        'capture_screenshot', 'custom_macro', 'run_sequence', 'trigger'
      ))
      or (p_kind = 'diagnostics' and command.action_key = 'bridge_diagnostics')
      or (p_kind = 'inspection' and command.action_key = 'inspect_app')
    )
    and bridge.auth_user_id = (select auth.uid())
    and bridge.status = 'active'
    and bridge.device_type = 'windows_bridge'
    and app_private.is_active_printer_target(
      command.organization_id, command.branch_id, command.target_id, command.printer_asset_id, command.device_id
    )
  on conflict (command_id) do nothing;

  return found;
end;
$$;
revoke all on function app_private.publish_printer_remote_evidence(uuid, text, jsonb)
  from public, anon, authenticated;

create function public.publish_printer_screenshot(
  p_command_id uuid, p_data_url text, p_width integer, p_height integer, p_captured_at timestamptz
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_data_url is null or octet_length(p_data_url) not between 32 and 480000
    or p_data_url !~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]*={0,2}$'
    or length(substr(p_data_url, 24)) % 4 <> 0
    or p_width is null or p_width not between 1 and 4096
    or p_height is null or p_height not between 1 and 4096
    or p_captured_at is null or not isfinite(p_captured_at)
  then
    return false;
  end if;

  return app_private.publish_printer_remote_evidence(p_command_id, 'screenshot', jsonb_build_object(
    'dataUrl', p_data_url, 'width', p_width, 'height', p_height, 'capturedAt', p_captured_at
  ));
end;
$$;
revoke all on function public.publish_printer_screenshot(uuid, text, integer, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function public.publish_printer_screenshot(uuid, text, integer, integer, timestamptz)
  to authenticated;

create function public.publish_printer_diagnostics(p_command_id uuid, p_diagnostics jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  boolean_keys text[] := array[
    'workerActive', 'bridgeElevated', 'targetElevated', 'uipiBlocked', 'dpiAware',
    'multiMonitorNegativeOrigin', 'targetFound', 'playCalibrated', 'pauseResumeCalibrated',
    'cancelCalibrated', 'telemetryRulesValid', 'realtimeSubscribed'
  ];
  value_keys text[] := array[
    'version', 'measuredAt', 'durationMs', 'workerSamplesMs',
    'workerAvgLatencyMs', 'supabaseState', 'bridgeVersion'
  ];
begin
  if jsonb_typeof(p_diagnostics) is distinct from 'object'
    or octet_length(p_diagnostics::text) > 4096
    or not p_diagnostics ?& (boolean_keys || value_keys)
    or p_diagnostics - (boolean_keys || value_keys) <> '{}'::jsonb
  then
    return false;
  end if;

  if exists (
      select 1 from unnest(boolean_keys) as key(name)
      where jsonb_typeof(p_diagnostics -> key.name) <> 'boolean'
    )
    or p_diagnostics -> 'version' <> '1'::jsonb
    or jsonb_typeof(p_diagnostics -> 'measuredAt') <> 'string'
    or (p_diagnostics ->> 'measuredAt') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$'
    or jsonb_typeof(p_diagnostics -> 'durationMs') <> 'number'
    or jsonb_typeof(p_diagnostics -> 'workerAvgLatencyMs') not in ('number', 'null')
    or jsonb_typeof(p_diagnostics -> 'workerSamplesMs') <> 'array'
    or jsonb_typeof(p_diagnostics -> 'supabaseState') <> 'string'
    or jsonb_typeof(p_diagnostics -> 'bridgeVersion') <> 'string'
    or (p_diagnostics ->> 'supabaseState') not in (
      'connected', 'connecting', 'disconnected', 'unconfigured', 'error', 'other'
    )
    or (p_diagnostics ->> 'bridgeVersion') !~ '^\d{1,5}\.\d{1,5}\.\d{1,5}([-+][A-Za-z0-9.-]{1,32})?$'
  then
    return false;
  end if;

  if jsonb_array_length(p_diagnostics -> 'workerSamplesMs') > 3
    or exists (
      select 1 from jsonb_array_elements(p_diagnostics -> 'workerSamplesMs') as sample(value)
      where case when jsonb_typeof(sample.value) = 'number'
        then (sample.value::text)::numeric not between 0 and 120000
        else true
      end
    )
    or (p_diagnostics ->> 'durationMs')::numeric not between 0 and 120000
    or coalesce((p_diagnostics ->> 'workerAvgLatencyMs')::numeric, 0) not between 0 and 120000
  then
    return false;
  end if;

  return app_private.publish_printer_remote_evidence(p_command_id, 'diagnostics', p_diagnostics);
end;
$$;
revoke all on function public.publish_printer_diagnostics(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.publish_printer_diagnostics(uuid, jsonb) to authenticated;

create function public.publish_printer_inspection(p_command_id uuid, p_inspection jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  top_keys text[] := array['version', 'capturedAt', 'width', 'height', 'controls'];
  control_keys text[] := array['className', 'controlId', 'relX', 'relY', 'width', 'height', 'visible', 'label'];
  labels text[] := array[
    '', 'print', 'start print', 'test print', 'start', 'pause', 'resume', 'continue', 'stop',
    'cancel', 'reset', 'clean', 'cleaning', 'head cleaning', 'nozzle check', 'nozzle test',
    'home', 'feed', 'load', 'unload', 'print settings', 'speed', 'ink', 'imprimir', 'iniciar',
    'pausa', 'pausar', 'continuar', 'reanudar', 'detener', 'cancelar', 'limpieza', 'limpiar',
    'prueba de inyectores', 'velocidad', 'tinta',
    'job size', 'print progress', 'print length', 'print time', 'print speed', 'print direct',
    'x margin', 'x pos', 'job history list', 'print job list'
  ];
  control jsonb;
begin
  if jsonb_typeof(p_inspection) is distinct from 'object'
    or octet_length(p_inspection::text) > 32000
    or not p_inspection ?& top_keys
    or p_inspection - top_keys <> '{}'::jsonb
    or p_inspection -> 'version' <> '1'::jsonb
    or jsonb_typeof(p_inspection -> 'capturedAt') <> 'string'
    or (p_inspection ->> 'capturedAt') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$'
    or jsonb_typeof(p_inspection -> 'controls') <> 'array'
  then
    return false;
  end if;

  if exists (
      select 1 from unnest(array['width', 'height']) as dimensions(key)
      where jsonb_typeof(p_inspection -> dimensions.key) <> 'number'
        or (p_inspection ->> dimensions.key) !~ '^\d{1,5}$'
    )
    or jsonb_array_length(p_inspection -> 'controls') > 120
  then
    return false;
  end if;
  if (p_inspection ->> 'width')::integer > 32768 or (p_inspection ->> 'height')::integer > 32768 then
    return false;
  end if;

  for control in select value from jsonb_array_elements(p_inspection -> 'controls') loop
    if jsonb_typeof(control) <> 'object'
      or not control ?& control_keys
      or control - control_keys <> '{}'::jsonb
      or jsonb_typeof(control -> 'className') <> 'string'
      or (control ->> 'className') !~ '^[A-Za-z0-9_.+# -]{0,80}$'
      or jsonb_typeof(control -> 'label') <> 'string'
      or not ((control ->> 'label') = any(labels))
      or jsonb_typeof(control -> 'visible') <> 'boolean'
      or exists (
        select 1 from unnest(array['controlId', 'relX', 'relY', 'width', 'height']) as fields(key)
        where jsonb_typeof(control -> fields.key) <> 'number'
          or (control ->> fields.key) !~ '^-?\d{1,10}$'
      )
    then
      return false;
    end if;
    if (control ->> 'controlId')::bigint not between -2147483648 and 2147483647
      or (control ->> 'relX')::bigint not between -32768 and 32768
      or (control ->> 'relY')::bigint not between -32768 and 32768
      or (control ->> 'width')::bigint not between 0 and 32768
      or (control ->> 'height')::bigint not between 0 and 32768
    then
      return false;
    end if;
  end loop;

  return app_private.publish_printer_remote_evidence(p_command_id, 'inspection', p_inspection);
end;
$$;
revoke all on function public.publish_printer_inspection(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.publish_printer_inspection(uuid, jsonb) to authenticated;

create function app_private.take_printer_remote_evidence(p_command_id uuid, p_kind text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  delete from app_private.printer_remote_evidence evidence
  using public.printer_remote_commands command
  where evidence.command_id = p_command_id
    and evidence.kind = p_kind
    and evidence.expires_at > now()
    and command.id = evidence.command_id
    and command.requested_by = (select auth.uid())
    and command.source = 'web'
    and command.status = 'succeeded'
    and app_private.has_printer_control_access(command.organization_id, command.branch_id, 'manage')
    and app_private.is_active_printer_target(
      command.organization_id, command.branch_id, command.target_id, command.printer_asset_id, command.device_id
    )
  returning evidence.result;
$$;
revoke all on function app_private.take_printer_remote_evidence(uuid, text)
  from public, anon, authenticated;

create function public.take_printer_screenshot(p_command_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select app_private.take_printer_remote_evidence(p_command_id, 'screenshot');
$$;
revoke all on function public.take_printer_screenshot(uuid) from public, anon, authenticated;
grant execute on function public.take_printer_screenshot(uuid) to authenticated;

create function public.take_printer_diagnostics(p_command_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select app_private.take_printer_remote_evidence(p_command_id, 'diagnostics');
$$;
revoke all on function public.take_printer_diagnostics(uuid) from public, anon, authenticated;
grant execute on function public.take_printer_diagnostics(uuid) to authenticated;

create function public.take_printer_inspection(p_command_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select app_private.take_printer_remote_evidence(p_command_id, 'inspection');
$$;
revoke all on function public.take_printer_inspection(uuid) from public, anon, authenticated;
grant execute on function public.take_printer_inspection(uuid) to authenticated;

-- Old clients can still send their action ACK. Keep sensitive content out of branch history.
create function app_private.strip_printer_private_evidence_from_ack()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.ack_payload := new.ack_payload - array['screenshotDataUrl', 'inspection', 'diagnostics'];
  if new.action_key in ('capture_screenshot', 'bridge_diagnostics', 'inspect_app') then
    new.ack_payload := new.ack_payload - array['targetWindowTitle', 'letopWindowTitle'];
  end if;
  return new;
end;
$$;
revoke all on function app_private.strip_printer_private_evidence_from_ack() from public, anon, authenticated;
create trigger printer_remote_commands_strip_private_evidence
  before update of ack_payload on public.printer_remote_commands
  for each row execute function app_private.strip_printer_private_evidence_from_ack();

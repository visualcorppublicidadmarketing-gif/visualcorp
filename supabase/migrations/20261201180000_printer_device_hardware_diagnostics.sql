-- Hardware diagnostics catalog, device heartbeat RPC, remote hardware_audit command action,
-- PC usage roles, hardware change detection, AI review state, and audit history.

-- 1. Allow 'hardware_audit' in public.printer_remote_commands.action_key check constraint.
do $$
declare
  v_constraint record;
begin
  for v_constraint in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.printer_remote_commands'::regclass
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%action_key%'
  loop
    execute format('alter table public.printer_remote_commands drop constraint %I', v_constraint.conname);
  end loop;

  alter table public.printer_remote_commands
    add constraint printer_remote_commands_action_key_check
    check (action_key in (
      'play','pause_resume','cancel','ping','custom_macro','rename_printer',
      'run_sequence','trigger','focus_app','inspect_app','capture_screenshot',
      'run_maintenance','dismiss_alert','hardware_audit'
    ));
end
$$;

-- 2. Authenticated device heartbeat RPC (updates last_seen_at for active enrolled device).
create or replace function public.touch_printer_device_heartbeat()
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamptz := pg_catalog.now();
  v_seen_at timestamptz;
begin
  if v_uid is null then
    return null;
  end if;

  update public.printer_controller_devices
     set last_seen_at = v_now
   where auth_user_id = v_uid
     and status = 'active'
  returning last_seen_at into v_seen_at;

  return v_seen_at;
end;
$$;
revoke all on function public.touch_printer_device_heartbeat() from public, anon;
grant execute on function public.touch_printer_device_heartbeat() to authenticated;

-- Helper RPC for authenticated clients / Edge Functions to verify printer branch access.
create or replace function public.check_printer_control_access(
  p_organization_id uuid,
  p_branch_id uuid,
  p_action text default 'control'
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select app_private.has_printer_control_access(p_organization_id, p_branch_id, p_action);
$$;
revoke all on function public.check_printer_control_access(uuid, uuid, text) from public, anon;
grant execute on function public.check_printer_control_access(uuid, uuid, text) to authenticated;

-- 3. Branch-scoped hardware diagnostics table for Windows bridge PCs.
create table public.device_hardware_diagnostics (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  branch_id uuid not null,
  device_id uuid not null unique,
  hostname text not null check (length(trim(hostname)) between 1 and 120),
  usage_role text not null default 'impresion_rip' check (
    usage_role in (
      'diseno_grafico',
      'diseno_3d_video',
      'impresion_rip',
      'corte_cnc_laser',
      'ventas_atencion',
      'administracion',
      'taller_produccion',
      'general'
    )
  ),
  usage_notes text not null default '',
  hardware_fingerprint text not null default '',
  previous_hardware_fingerprint text,
  hardware_changed_at timestamptz,
  hardware_change_summary jsonb not null default '[]'::jsonb,
  overall_score integer not null check (overall_score between 0 and 100),
  health_grade text not null check (health_grade in ('optimo','bueno','requiere_mejora','obsoleto')),
  needs_upgrade boolean not null default false,
  summary text not null default '',
  component_grades jsonb not null default '{}'::jsonb,
  recommendations jsonb not null default '[]'::jsonb,
  hardware_snapshot jsonb not null default '{}'::jsonb,
  ai_review_pending boolean not null default true,
  ai_verdict text check (ai_verdict is null or ai_verdict in ('optimo','bueno','requiere_mejora','obsoleto')),
  ai_score integer check (ai_score is null or ai_score between 0 and 100),
  ai_summary text,
  ai_issues jsonb not null default '[]'::jsonb,
  ai_shopping_list jsonb not null default '[]'::jsonb,
  ai_model text,
  ai_analyzed_at timestamptz,
  collected_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (branch_id, organization_id)
    references public.branches(id, organization_id) on delete restrict,
  foreign key (device_id, organization_id, branch_id)
    references public.printer_controller_devices(id, organization_id, branch_id) on delete cascade
);

comment on table public.device_hardware_diagnostics is
  'Latest hardware health audit, usage role, hardware change fingerprint, and AI review per Windows bridge device.';

create trigger device_hardware_diagnostics_set_updated_at
  before update on public.device_hardware_diagnostics
  for each row execute function app_private.set_printer_control_updated_at();

create index device_hardware_diagnostics_branch_grade_idx
  on public.device_hardware_diagnostics (organization_id, branch_id, health_grade, needs_upgrade);

create index device_hardware_diagnostics_ai_pending_idx
  on public.device_hardware_diagnostics (organization_id, branch_id, ai_review_pending);

alter table public.device_hardware_diagnostics enable row level security;
revoke all on public.device_hardware_diagnostics from anon, authenticated;
grant select, insert, update on public.device_hardware_diagnostics to authenticated;
grant all on public.device_hardware_diagnostics to service_role;

create policy device_hardware_diagnostics_read
  on public.device_hardware_diagnostics for select to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );

create policy device_hardware_diagnostics_insert
  on public.device_hardware_diagnostics for insert to authenticated
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = device_id
        and d.organization_id = organization_id
        and d.branch_id = branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
    )
  );

create policy device_hardware_diagnostics_update
  on public.device_hardware_diagnostics for update to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = device_id
        and d.organization_id = organization_id
        and d.branch_id = branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
    )
  )
  with check (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    or exists (
      select 1
      from public.printer_controller_devices d
      where d.id = device_id
        and d.organization_id = organization_id
        and d.branch_id = branch_id
        and d.auth_user_id = (select auth.uid())
        and d.status = 'active'
    )
  );

-- 4. Hardware audit history table (records first scan and real hardware changes).
create table public.device_hardware_audit_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  branch_id uuid not null,
  device_id uuid not null,
  usage_role text not null,
  hardware_fingerprint text not null,
  change_summary jsonb not null default '[]'::jsonb,
  overall_score integer not null check (overall_score between 0 and 100),
  health_grade text not null check (health_grade in ('optimo','bueno','requiere_mejora','obsoleto')),
  hardware_snapshot jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default now(),
  foreign key (branch_id, organization_id)
    references public.branches(id, organization_id) on delete restrict,
  foreign key (device_id, organization_id, branch_id)
    references public.printer_controller_devices(id, organization_id, branch_id) on delete cascade
);

comment on table public.device_hardware_audit_history is
  'Historical snapshots whenever a Windows bridge PC records its first hardware scan or detects a real hardware change.';

create index device_hardware_audit_history_device_idx
  on public.device_hardware_audit_history (organization_id, branch_id, device_id, recorded_at desc);

alter table public.device_hardware_audit_history enable row level security;
revoke all on public.device_hardware_audit_history from anon, authenticated;
grant select on public.device_hardware_audit_history to authenticated;
grant all on public.device_hardware_audit_history to service_role;

create policy device_hardware_audit_history_read
  on public.device_hardware_audit_history for select to authenticated
  using (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );

-- 5. RPC to submit PC hardware diagnostics with fingerprint change detection and audit history tracking.
create or replace function public.submit_pc_hardware_diagnostic(
  p_device_id uuid,
  p_hostname text,
  p_usage_role text,
  p_usage_notes text,
  p_hardware_fingerprint text,
  p_overall_score integer,
  p_health_grade text,
  p_needs_upgrade boolean,
  p_summary text,
  p_component_grades jsonb,
  p_recommendations jsonb,
  p_hardware_snapshot jsonb,
  p_change_summary jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamptz := pg_catalog.now();
  v_device public.printer_controller_devices%rowtype;
  v_existing public.device_hardware_diagnostics%rowtype;
  v_has_existing boolean := false;
  v_is_device boolean := false;
  v_is_manager boolean := false;
  v_usage_role text;
  v_usage_notes text;
  v_fingerprint text := coalesce(p_hardware_fingerprint, '');
  v_change_summary jsonb := coalesce(p_change_summary, '[]'::jsonb);
  v_first_change_summary jsonb;
  v_next_pending boolean;
  v_role_changed boolean;
begin
  if v_uid is null then
    raise exception 'No autenticado.';
  end if;

  select *
    into v_device
    from public.printer_controller_devices
   where id = p_device_id;

  if not found then
    raise exception 'Dispositivo no encontrado.';
  end if;

  v_is_device := (v_device.auth_user_id = v_uid and v_device.status = 'active');
  v_is_manager := app_private.has_printer_control_access(v_device.organization_id, v_device.branch_id, 'manage');

  if not (v_is_device or v_is_manager) then
    raise exception 'No autorizado para enviar diagnósticos de este dispositivo.';
  end if;

  select *
    into v_existing
    from public.device_hardware_diagnostics
   where device_id = p_device_id
   for update;

  v_has_existing := found;

  v_usage_role := coalesce(
    nullif(btrim(coalesce(p_usage_role, '')), ''),
    case when v_has_existing then v_existing.usage_role else null end,
    'impresion_rip'
  );
  v_usage_notes := coalesce(
    p_usage_notes,
    case when v_has_existing then v_existing.usage_notes else null end,
    ''
  );

  if not v_has_existing then
    v_first_change_summary := case
      when p_change_summary is null or p_change_summary = '[]'::jsonb
        then '["Primer diagnóstico inicial"]'::jsonb
      else p_change_summary
    end;

    insert into public.device_hardware_diagnostics (
      organization_id,
      branch_id,
      device_id,
      hostname,
      usage_role,
      usage_notes,
      hardware_fingerprint,
      previous_hardware_fingerprint,
      hardware_changed_at,
      hardware_change_summary,
      overall_score,
      health_grade,
      needs_upgrade,
      summary,
      component_grades,
      recommendations,
      hardware_snapshot,
      ai_review_pending,
      collected_at
    ) values (
      v_device.organization_id,
      v_device.branch_id,
      p_device_id,
      p_hostname,
      v_usage_role,
      v_usage_notes,
      v_fingerprint,
      null,
      v_now,
      v_first_change_summary,
      p_overall_score,
      p_health_grade,
      coalesce(p_needs_upgrade, false),
      coalesce(p_summary, ''),
      coalesce(p_component_grades, '{}'::jsonb),
      coalesce(p_recommendations, '[]'::jsonb),
      coalesce(p_hardware_snapshot, '{}'::jsonb),
      true,
      v_now
    );

    insert into public.device_hardware_audit_history (
      organization_id,
      branch_id,
      device_id,
      usage_role,
      hardware_fingerprint,
      change_summary,
      overall_score,
      health_grade,
      hardware_snapshot,
      recorded_at
    ) values (
      v_device.organization_id,
      v_device.branch_id,
      p_device_id,
      v_usage_role,
      v_fingerprint,
      v_first_change_summary,
      p_overall_score,
      p_health_grade,
      coalesce(p_hardware_snapshot, '{}'::jsonb),
      v_now
    );

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'hardware_changed', true,
      'is_first_scan', true,
      'ai_review_pending', true
    );
  end if;

  if coalesce(v_existing.hardware_fingerprint, '') <> v_fingerprint then
    update public.device_hardware_diagnostics
       set hostname = p_hostname,
           usage_role = v_usage_role,
           usage_notes = v_usage_notes,
           previous_hardware_fingerprint = v_existing.hardware_fingerprint,
           hardware_fingerprint = v_fingerprint,
           hardware_changed_at = v_now,
           hardware_change_summary = v_change_summary,
           overall_score = p_overall_score,
           health_grade = p_health_grade,
           needs_upgrade = coalesce(p_needs_upgrade, false),
           summary = coalesce(p_summary, ''),
           component_grades = coalesce(p_component_grades, '{}'::jsonb),
           recommendations = coalesce(p_recommendations, '[]'::jsonb),
           hardware_snapshot = coalesce(p_hardware_snapshot, '{}'::jsonb),
           ai_review_pending = true,
           collected_at = v_now
     where id = v_existing.id;

    insert into public.device_hardware_audit_history (
      organization_id,
      branch_id,
      device_id,
      usage_role,
      hardware_fingerprint,
      change_summary,
      overall_score,
      health_grade,
      hardware_snapshot,
      recorded_at
    ) values (
      v_device.organization_id,
      v_device.branch_id,
      p_device_id,
      v_usage_role,
      v_fingerprint,
      v_change_summary,
      p_overall_score,
      p_health_grade,
      coalesce(p_hardware_snapshot, '{}'::jsonb),
      v_now
    );

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'hardware_changed', true,
      'is_first_scan', false,
      'ai_review_pending', true
    );
  end if;

  v_role_changed := (v_existing.usage_role is distinct from v_usage_role);
  v_next_pending := case
    when v_role_changed then true
    else v_existing.ai_review_pending
  end;

  update public.device_hardware_diagnostics
     set collected_at = v_now,
         hostname = p_hostname,
         usage_role = v_usage_role,
         usage_notes = v_usage_notes,
         overall_score = p_overall_score,
         health_grade = p_health_grade,
         needs_upgrade = coalesce(p_needs_upgrade, false),
         summary = coalesce(p_summary, ''),
         component_grades = coalesce(p_component_grades, '{}'::jsonb),
         recommendations = coalesce(p_recommendations, '[]'::jsonb),
         hardware_snapshot = coalesce(p_hardware_snapshot, '{}'::jsonb),
         ai_review_pending = v_next_pending
   where id = v_existing.id;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'hardware_changed', false,
    'is_first_scan', false,
    'ai_review_pending', v_next_pending
  );
end;
$$;
revoke all on function public.submit_pc_hardware_diagnostic(
  uuid, text, text, text, text, integer, text, boolean, text, jsonb, jsonb, jsonb, jsonb
) from public, anon;
grant execute on function public.submit_pc_hardware_diagnostic(
  uuid, text, text, text, text, integer, text, boolean, text, jsonb, jsonb, jsonb, jsonb
) to authenticated;

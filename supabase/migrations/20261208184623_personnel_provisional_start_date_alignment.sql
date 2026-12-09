-- Align the system start date to the provisional 2026-12-01 baseline.
-- This is not a verified employment date and must not drive payroll, debt, or salary calculations.

do $$
declare
  v_org_id uuid;
  v_actor_id uuid;
  v_actor_email text;
  v_actor_name text;
  v_actor_count integer;
  v_active_count integer;
  v_open_period_mismatches integer;
  v_unexpected_mismatches integer;
  v_record_count integer;
  v_period_count integer;
  v_trigger_count integer;
  v_personnel_id uuid;
  v_period_id uuid;
  v_record_start date;
  v_period_start date;
  v_pending_count integer := 0;
  v_changed_count integer := 0;
  v_rows integer;
  v_target record;
begin
  select count(*) into v_actor_count
  from public.organizations
  where slug = 'visual-corp';

  if v_actor_count <> 1 then
    raise exception 'Expected exactly one Visual Corp organization; found %.', v_actor_count;
  end if;

  select id into v_org_id
  from public.organizations
  where slug = 'visual-corp';

  select count(*) into v_actor_count
  from public.profiles p
  where lower(p.email) = 'estebanico10@gmail.com'
    and p.full_name = 'Esteban Nicola';

  if v_actor_count <> 1 then
    raise exception 'Could not resolve Esteban as a unique audit actor; found % profiles.', v_actor_count;
  end if;

  select p.user_id, p.email, p.full_name
    into v_actor_id, v_actor_email, v_actor_name
  from public.profiles p
  where lower(p.email) = 'estebanico10@gmail.com'
    and p.full_name = 'Esteban Nicola';

  perform set_config('request.jwt.claim.sub', v_actor_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config(
    'request.jwt.claims',
    jsonb_build_object('sub', v_actor_id, 'role', 'authenticated', 'email', v_actor_email)::text,
    true
  );

  if not coalesce(app_private.has_visualcorp_access(v_org_id, 'personnel', 'edit'), false) then
    raise exception 'The audit actor does not have Visual Corp personnel edit access.';
  end if;

  perform r.id
  from public.personnel_records r
  where r.organization_id = v_org_id
    and r.status = 'active'
    and (
      (r.full_name = 'Esteban Nicola' and r.department = 'Marketing' and r.job_title = 'Diseñador en Marketing')
      or
      (r.full_name = 'Jonathan' and r.department = 'Diseño' and r.job_title = 'Diseñador')
    )
  for update;

  perform p.id
  from public.personnel_employment_periods p
  join public.personnel_records r
    on r.id = p.personnel_id and r.organization_id = p.organization_id
  where p.organization_id = v_org_id
    and p.end_date is null
    and p.exit_type is null
    and r.status = 'active'
    and (
      (r.full_name = 'Esteban Nicola' and r.department = 'Marketing' and r.job_title = 'Diseñador en Marketing')
      or
      (r.full_name = 'Jonathan' and r.department = 'Diseño' and r.job_title = 'Diseñador')
    )
  for update of p;

  select count(*)
    into v_active_count
  from public.personnel_records r
  where r.organization_id = v_org_id
    and r.status = 'active';

  if v_active_count <> 12 then
    raise exception 'Expected 12 active Visual Corp personnel records; found %.', v_active_count;
  end if;

  select count(*)
    into v_open_period_mismatches
  from public.personnel_records r
  left join lateral (
    select count(*) as open_count
    from public.personnel_employment_periods p
    where p.organization_id = r.organization_id
      and p.personnel_id = r.id
      and p.end_date is null
      and p.exit_type is null
  ) op on true
  where r.organization_id = v_org_id
    and r.status = 'active'
    and op.open_count <> 1;

  if v_open_period_mismatches <> 0 then
    raise exception 'Each active record must have exactly one open period; mismatches: %.', v_open_period_mismatches;
  end if;

  select count(*)
    into v_unexpected_mismatches
  from public.personnel_records r
  join public.personnel_employment_periods p
    on p.organization_id = r.organization_id
   and p.personnel_id = r.id
   and p.end_date is null
   and p.exit_type is null
  where r.organization_id = v_org_id
    and r.status = 'active'
    and (r.start_date is distinct from date '2026-12-01'
      or p.start_date is distinct from date '2026-12-01')
    and not (
      (r.full_name = 'Esteban Nicola' and r.department = 'Marketing' and r.job_title = 'Diseñador en Marketing')
      or
      (r.full_name = 'Jonathan' and r.department = 'Diseño' and r.job_title = 'Diseñador')
    );

  if v_unexpected_mismatches <> 0 then
    raise exception 'Found % active date mismatch(es) outside the two verified correction targets.', v_unexpected_mismatches;
  end if;

  select count(*)
    into v_trigger_count
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid = t.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and t.tgenabled = 'O'
    and (
      (c.relname = 'personnel_employment_periods' and t.tgname in (
        'personnel_employment_period_guard',
        'personnel_employment_period_sync_record',
        'personnel_employment_period_event_log'
      ))
      or
      (c.relname = 'personnel_records' and t.tgname = 'personnel_records_change_log')
    );

  if v_trigger_count <> 4 then
    raise exception 'Expected all four correction-scoped triggers enabled; found %.', v_trigger_count;
  end if;

  for v_target in
    select *
    from (values
      ('Esteban Nicola'::text, 'Marketing'::text, 'Diseñador en Marketing'::text, date '2026-09-28'),
      ('Jonathan'::text, 'Diseño'::text, 'Diseñador'::text, date '2026-12-08')
    ) as t(full_name, department, job_title, expected_prior_start)
  loop
    select count(*)
      into v_record_count
    from public.personnel_records r
    where r.organization_id = v_org_id
      and r.full_name = v_target.full_name
      and r.department = v_target.department
      and r.job_title = v_target.job_title
      and r.status = 'active';

    if v_record_count <> 1 then
      raise exception 'Expected one active target record for %; found %.', v_target.full_name, v_record_count;
    end if;

    select r.id, r.start_date
      into v_personnel_id, v_record_start
    from public.personnel_records r
    where r.organization_id = v_org_id
      and r.full_name = v_target.full_name
      and r.department = v_target.department
      and r.job_title = v_target.job_title
      and r.status = 'active';

    select count(*)
      into v_period_count
    from public.personnel_employment_periods p
    where p.organization_id = v_org_id
      and p.personnel_id = v_personnel_id
      and p.end_date is null
      and p.exit_type is null;

    if v_period_count <> 1 then
      raise exception 'Expected one open period for %; found %.', v_target.full_name, v_period_count;
    end if;

    select p.id, p.start_date
      into v_period_id, v_period_start
    from public.personnel_employment_periods p
    where p.organization_id = v_org_id
      and p.personnel_id = v_personnel_id
      and p.end_date is null
      and p.exit_type is null;

    if v_record_start = date '2026-12-01'
       and v_period_start = date '2026-12-01' then
      continue;
    end if;

    if v_record_start is distinct from v_target.expected_prior_start
       or v_period_start is distinct from v_target.expected_prior_start then
      raise exception 'Unexpected prior start date for % (record %, period %); no changes applied.',
        v_target.full_name, v_record_start, v_period_start;
    end if;

    v_pending_count := v_pending_count + 1;
  end loop;

  if v_pending_count > 0 then
    execute 'alter table public.personnel_employment_periods disable trigger personnel_employment_period_guard';
    execute 'alter table public.personnel_employment_periods disable trigger personnel_employment_period_sync_record';
    execute 'alter table public.personnel_employment_periods disable trigger personnel_employment_period_event_log';
    execute 'alter table public.personnel_records disable trigger personnel_records_change_log';

    for v_target in
      select *
      from (values
        ('Esteban Nicola'::text, 'Marketing'::text, 'Diseñador en Marketing'::text, date '2026-09-28'),
        ('Jonathan'::text, 'Diseño'::text, 'Diseñador'::text, date '2026-12-08')
      ) as t(full_name, department, job_title, expected_prior_start)
    loop
      select r.id, r.start_date
        into v_personnel_id, v_record_start
      from public.personnel_records r
      where r.organization_id = v_org_id
        and r.full_name = v_target.full_name
        and r.department = v_target.department
        and r.job_title = v_target.job_title
        and r.status = 'active';

      select p.id, p.start_date
        into v_period_id, v_period_start
      from public.personnel_employment_periods p
      where p.organization_id = v_org_id
        and p.personnel_id = v_personnel_id
        and p.end_date is null
        and p.exit_type is null;

      if v_record_start = date '2026-12-01'
         and v_period_start = date '2026-12-01' then
        continue;
      end if;

      if v_record_start is distinct from v_target.expected_prior_start
         or v_period_start is distinct from v_target.expected_prior_start then
        raise exception 'Target % changed after validation; no changes applied.', v_target.full_name;
      end if;

      update public.personnel_employment_periods
         set start_date = date '2026-12-01'
       where id = v_period_id
         and organization_id = v_org_id;

      get diagnostics v_rows = row_count;
      if v_rows <> 1 then
        raise exception 'Could not update exactly one open period for %.', v_target.full_name;
      end if;

      update public.personnel_records
         set start_date = date '2026-12-01'
       where id = v_personnel_id
         and organization_id = v_org_id
         and status = 'active';

      get diagnostics v_rows = row_count;
      if v_rows <> 1 then
        raise exception 'Could not update exactly one active record for %.', v_target.full_name;
      end if;

      insert into public.personnel_events (
        organization_id,
        personnel_id,
        event_key,
        summary,
        changed_fields,
        salary_sensitive,
        actor_user_id,
        actor_label
      ) values (
        v_org_id,
        v_personnel_id,
        'record_updated',
        'Fecha inicial provisional del sistema corregida de '
          || to_char(v_target.expected_prior_start, 'YYYY-MM-DD')
          || ' a 2026-12-01. Dato de arranque del sistema, no usar para cálculos reales de pagos, deudas o salarios hasta confirmación explícita de Esteban.',
        array['start_date', 'employment_start_date'],
        false,
        v_actor_id,
        v_actor_name
      );

      v_changed_count := v_changed_count + 1;
    end loop;

    execute 'alter table public.personnel_employment_periods enable trigger personnel_employment_period_guard';
    execute 'alter table public.personnel_employment_periods enable trigger personnel_employment_period_sync_record';
    execute 'alter table public.personnel_employment_periods enable trigger personnel_employment_period_event_log';
    execute 'alter table public.personnel_records enable trigger personnel_records_change_log';
  end if;

  if exists (
    select 1
    from public.personnel_records r
    left join public.personnel_employment_periods p
      on p.organization_id = r.organization_id
     and p.personnel_id = r.id
     and p.end_date is null
     and p.exit_type is null
    where r.organization_id = v_org_id
      and r.status = 'active'
      and (r.start_date is distinct from date '2026-12-01'
        or p.start_date is distinct from date '2026-12-01')
  ) then
    raise exception 'Postcondition failed: an active record or open period is not aligned to 2026-12-01.';
  end if;

  raise notice 'Aligned % active personnel record(s) to provisional system baseline 2026-12-01.', v_changed_count;
end;
$$;

-- Multi-Area Work Orders (General Order ID + Short Descriptive Name -> Split by Area + TIFF Auto-Link)

alter table public.sales
  add column if not exists short_title text;

alter table public.production_jobs
  add column if not exists short_title text;

create or replace function app_private.create_production_job_steps(p_job uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_job public.production_jobs%rowtype;
  v_template public.production_workflow_templates%rowtype;
  v_step record;
  v_item jsonb;
  v_dependency text;
  v_step_id uuid;
  v_prerequisite_id uuid;
  v_prerequisite_order integer;
  v_base integer;
  v_area_id uuid;
  v_key text;
  v_minutes integer;
  v_index integer;
  v_selected jsonb;
  v_order integer := 0;
  v_has_design boolean := false;
  v_has_print boolean := false;
  v_has_structure boolean := false;
  v_structure_specs jsonb;
  v_install_specs jsonb;
  v_print_specs jsonb;
  v_fulfill public.sale_fulfillment_details%rowtype;
  v_design_id uuid;
  v_print_id uuid;
  v_structure_id uuid;
  v_notes text;
  v_created_custom boolean := false;
begin
  select * into v_job from public.production_jobs where id = p_job for update;
  if not found then
    raise exception 'Trabajo no encontrado.';
  end if;

  select coalesce(max(step_order), 0) into v_base from public.production_job_steps where job_id = p_job;
  v_selected := v_job.specifications->'selected_areas';

  if jsonb_typeof(v_selected) = 'array' and jsonb_array_length(v_selected) > 0 then
    v_has_design := exists(select 1 from jsonb_array_elements_text(v_selected) x where lower(trim(x)) in ('design', 'dis'));
    v_has_print := exists(select 1 from jsonb_array_elements_text(v_selected) x where lower(trim(x)) in ('print', 'imp'));
    v_has_structure := exists(select 1 from jsonb_array_elements_text(v_selected) x where lower(trim(x)) in ('structure', 'taller', 'tal'));
    v_structure_specs := case when jsonb_typeof(v_job.specifications->'structure_specs') = 'object' then v_job.specifications->'structure_specs' else '{}'::jsonb end;
    v_install_specs := case when jsonb_typeof(v_job.specifications->'installation_specs') = 'object' then v_job.specifications->'installation_specs' else '{}'::jsonb end;
    v_print_specs := case when jsonb_typeof(v_job.specifications->'print_specs') = 'object' then v_job.specifications->'print_specs' else '{}'::jsonb end;

    select * into v_fulfill from public.sale_fulfillment_details where sale_id = v_job.sale_id;

    if v_has_design then
      select id into v_area_id from public.areas where organization_id = v_job.organization_id and code = 'DIS' and active limit 1;
      if v_area_id is not null then
        v_order := v_order + 1;
        v_notes := left(trim(coalesce(v_job.specifications->>'design_notes', v_job.specifications->>'notes', '')), 3800);
        insert into public.production_job_steps(
          organization_id, job_id, step_key, step_order, area_id, title, status,
          assigned_to, due_at, estimated_minutes, notes, requirements
        ) values (
          v_job.organization_id, p_job, 'design', v_base + v_order, v_area_id,
          'Diseño y arte final', 'ready', v_job.advisor_id, v_job.due_at, 60, v_notes,
          '{"before_start":[],"before_complete":[]}'::jsonb
        ) returning id into v_design_id;
        v_created_custom := true;
      end if;
    end if;

    if v_has_print then
      select id into v_area_id from public.areas where organization_id = v_job.organization_id and code = 'IMP' and active limit 1;
      if v_area_id is not null then
        v_order := v_order + 1;
        v_notes := left(trim(concat_ws(' · ',
          nullif(trim(v_print_specs->>'material'), ''),
          nullif(trim(v_print_specs->>'dimensions'), ''),
          nullif(trim(v_print_specs->>'finishes'), ''),
          nullif(trim(v_print_specs->>'notes'), '')
        )), 3800);
        insert into public.production_job_steps(
          organization_id, job_id, step_key, step_order, area_id, title, status,
          due_at, estimated_minutes, notes, requirements
        ) values (
          v_job.organization_id, p_job, 'print', v_base + v_order, v_area_id,
          'Impresión gran formato', case when v_design_id is not null then 'waiting' else 'ready' end,
          v_job.due_at, 60, v_notes, '{"before_start":[],"before_complete":[]}'::jsonb
        ) returning id into v_print_id;
        if v_design_id is not null then
          insert into public.production_job_step_dependencies(organization_id, job_id, step_id, prerequisite_step_id)
          values (v_job.organization_id, p_job, v_print_id, v_design_id);
        end if;
        v_created_custom := true;
      end if;
    end if;

    if v_has_structure then
      select id into v_area_id from public.areas where organization_id = v_job.organization_id and code = 'TAL' and active limit 1;
      if v_area_id is not null then
        v_order := v_order + 1;
        v_notes := left(trim(concat_ws(' | ',
          case when nullif(trim(v_structure_specs->>'structure_type'), '') is not null then 'Tipo: ' || trim(v_structure_specs->>'structure_type') end,
          case when nullif(trim(v_structure_specs->>'dimensions'), '') is not null then 'Medidas: ' || trim(v_structure_specs->>'dimensions') end,
          case when nullif(trim(v_structure_specs->>'materials'), '') is not null then 'Material: ' || trim(v_structure_specs->>'materials') end,
          nullif(trim(v_structure_specs->>'notes'), '')
        )), 3800);
        insert into public.production_job_steps(
          organization_id, job_id, step_key, step_order, area_id, title, status,
          due_at, estimated_minutes, notes, requirements
        ) values (
          v_job.organization_id, p_job, 'structure', v_base + v_order, v_area_id,
          'Taller · Fabricación de estructura', 'ready',
          v_job.due_at, 120, v_notes, '{"before_start":[],"before_complete":[]}'::jsonb
        ) returning id into v_structure_id;
        v_created_custom := true;
      end if;
    end if;

    if exists(select 1 from jsonb_array_elements_text(v_selected) x where lower(trim(x)) in ('sublimation', 'sub')) then
      select id into v_area_id from public.areas where organization_id = v_job.organization_id and code = 'SUB' and active limit 1;
      if v_area_id is not null then
        v_order := v_order + 1;
        insert into public.production_job_steps(
          organization_id, job_id, step_key, step_order, area_id, title, status,
          due_at, estimated_minutes, notes, requirements
        ) values (
          v_job.organization_id, p_job, 'sublimation', v_base + v_order, v_area_id,
          'Sublimación', case when v_design_id is not null then 'waiting' else 'ready' end,
          v_job.due_at, 60, '', '{"before_start":[],"before_complete":[]}'::jsonb
        ) returning id into v_step_id;
        if v_design_id is not null then
          insert into public.production_job_step_dependencies(organization_id, job_id, step_id, prerequisite_step_id)
          values (v_job.organization_id, p_job, v_step_id, v_design_id);
        end if;
        v_created_custom := true;
      end if;
    end if;

    if exists(select 1 from jsonb_array_elements_text(v_selected) x where lower(trim(x)) in ('laser', 'las')) then
      select id into v_area_id from public.areas where organization_id = v_job.organization_id and code = 'LAS' and active limit 1;
      if v_area_id is not null then
        v_order := v_order + 1;
        insert into public.production_job_steps(
          organization_id, job_id, step_key, step_order, area_id, title, status,
          due_at, estimated_minutes, notes, requirements
        ) values (
          v_job.organization_id, p_job, 'laser', v_base + v_order, v_area_id,
          'Corte y armado láser', case when v_design_id is not null then 'waiting' else 'ready' end,
          v_job.due_at, 60, '', '{"before_start":[],"before_complete":[]}'::jsonb
        ) returning id into v_step_id;
        if v_design_id is not null then
          insert into public.production_job_step_dependencies(organization_id, job_id, step_id, prerequisite_step_id)
          values (v_job.organization_id, p_job, v_step_id, v_design_id);
        end if;
        v_created_custom := true;
      end if;
    end if;

    if exists(select 1 from jsonb_array_elements_text(v_selected) x where lower(trim(x)) in ('install', 'instalacion', 'ins')) then
      select id into v_area_id from public.areas where organization_id = v_job.organization_id and code = 'TAL' and active limit 1;
      if v_area_id is not null then
        v_order := v_order + 1;
        v_notes := left(trim(concat_ws(' | ',
          case when coalesce(nullif(trim(v_install_specs->>'address'), ''), v_fulfill.installation_address) is not null
            then 'Ubicación: ' || coalesce(nullif(trim(v_install_specs->>'address'), ''), v_fulfill.installation_address) end,
          case when coalesce(nullif(trim(v_install_specs->>'maps_url'), ''), v_fulfill.installation_maps_url) is not null
            then 'Maps: ' || coalesce(nullif(trim(v_install_specs->>'maps_url'), ''), v_fulfill.installation_maps_url) end,
          nullif(trim(v_install_specs->>'notes'), '')
        )), 3800);
        insert into public.production_job_steps(
          organization_id, job_id, step_key, step_order, area_id, title, status,
          due_at, estimated_minutes, notes, requirements
        ) values (
          v_job.organization_id, p_job, 'install', v_base + v_order, v_area_id,
          'Instalación en sitio',
          case when (v_print_id is not null or v_structure_id is not null) then 'waiting' else 'ready' end,
          coalesce(v_fulfill.installation_estimated_at, v_job.due_at), 120, v_notes,
          '{"before_start":[],"before_complete":[]}'::jsonb
        ) returning id into v_step_id;
        if v_print_id is not null then
          insert into public.production_job_step_dependencies(organization_id, job_id, step_id, prerequisite_step_id)
          values (v_job.organization_id, p_job, v_step_id, v_print_id);
        end if;
        if v_structure_id is not null then
          insert into public.production_job_step_dependencies(organization_id, job_id, step_id, prerequisite_step_id)
          values (v_job.organization_id, p_job, v_step_id, v_structure_id);
        end if;
        v_created_custom := true;
      end if;
    end if;

    if v_created_custom then
      perform app_private.refresh_production_job_readiness(p_job);
      return;
    end if;
  end if;

  select * into v_template from public.production_workflow_templates
    where organization_id = v_job.organization_id and code = v_job.workflow_code and active;
  if not found then
    raise exception 'La plantilla de producción no está activa.';
  end if;
  if jsonb_typeof(v_template.steps) <> 'array' or jsonb_array_length(v_template.steps) > 16 then
    raise exception 'La plantilla supera 16 etapas o no es válida.';
  end if;

  for v_step in select value, ordinality::integer as sequence from jsonb_array_elements(v_template.steps) with ordinality loop
    if jsonb_typeof(v_step.value) <> 'object' or jsonb_typeof(v_step.value->'depends_on') <> 'array' then
      raise exception 'La plantilla % contiene un paso inválido.', v_template.code;
    end if;
    v_key := v_step.value->>'key';
    select id into v_area_id from public.areas where organization_id = v_job.organization_id and code = v_step.value->>'area' and active;
    if v_area_id is null then
      raise exception 'Área no disponible en la plantilla %.', v_template.code;
    end if;
    v_minutes := case when coalesce(v_step.value->>'estimated_minutes', '') ~ '^[0-9]{1,5}$'
      then greatest(1, least(10080, (v_step.value->>'estimated_minutes')::integer)) else 60 end;
    insert into public.production_job_steps(organization_id, job_id, step_key, step_order, area_id, title, status,
      assigned_to, due_at, completed_at, estimated_minutes, requirements)
    values(v_job.organization_id, p_job, v_key, v_base + v_step.sequence, v_area_id, v_step.value->>'title',
      case when v_key = 'intake' and app_private.production_job_intake_complete(p_job) then 'completed'
        when v_key in ('intake', 'review') then 'ready' else 'waiting' end,
      case when v_key in ('intake', 'review') then v_job.advisor_id else null end, v_job.due_at,
      case when v_key = 'intake' and app_private.production_job_intake_complete(p_job) then now() else null end,
      v_minutes, case when jsonb_typeof(v_step.value->'requirements') = 'object' then v_step.value->'requirements'
        else '{"before_start":[],"before_complete":[]}'::jsonb end);
  end loop;

  for v_step in select value, ordinality::integer as sequence from jsonb_array_elements(v_template.steps) with ordinality loop
    select id into v_step_id from public.production_job_steps where job_id = p_job and step_key = v_step.value->>'key';
    for v_dependency in select value from jsonb_array_elements_text(v_step.value->'depends_on') loop
      select id, step_order into v_prerequisite_id, v_prerequisite_order from public.production_job_steps where job_id = p_job and step_key = v_dependency;
      if v_prerequisite_id is null or v_prerequisite_order >= v_base + v_step.sequence then
        raise exception 'Dependencia inválida en la plantilla %.', v_template.code;
      end if;
      insert into public.production_job_step_dependencies(organization_id, job_id, step_id, prerequisite_step_id)
      values(v_job.organization_id, p_job, v_step_id, v_prerequisite_id);
    end loop;
    if jsonb_typeof(v_step.value->'checklist') = 'array' then
      if jsonb_array_length(v_step.value->'checklist') > 20 then
        raise exception 'Cada etapa admite hasta 20 puntos de control.';
      end if;
      v_index := 0;
      for v_item in select value from jsonb_array_elements(v_step.value->'checklist') loop
        v_index := v_index + 1;
        insert into public.production_job_step_checks(organization_id, job_id, step_id, check_key, title, required, requires_evidence)
        values(v_job.organization_id, p_job, v_step_id,
          case when coalesce(v_item->>'key', '') ~ '^[a-z][a-z0-9_]{1,63}$' then v_item->>'key' else 'check_' || v_index end,
          coalesce(nullif(trim(v_item->>'title'), ''), 'Verificación ' || v_index),
          coalesce((v_item->>'required')::boolean, true), coalesce((v_item->>'requires_evidence')::boolean, false));
      end loop;
    end if;
  end loop;

  if v_job.due_at is not null then
    for v_step in select s.id, s.estimated_minutes from public.production_job_steps s where s.job_id = p_job order by s.step_order desc loop
      update public.production_job_steps s set due_at = (
        select coalesce(min(next_step.due_at), v_job.due_at) - make_interval(mins => v_step.estimated_minutes)
        from public.production_job_step_dependencies d join public.production_job_steps next_step on next_step.id = d.step_id
        where d.prerequisite_step_id = v_step.id)
      where s.id = v_step.id and not s.due_at_is_manual;
    end loop;
  end if;

  perform app_private.refresh_production_job_readiness(p_job);
end;
$function$;

create or replace function app_private.confirm_pos_sale_with_workflows(
  p_idempotency_key text,
  p_branch_code text,
  p_customer_id uuid,
  p_customer_data jsonb,
  p_discount numeric,
  p_note text,
  p_allow_backorder boolean,
  p_lines jsonb,
  p_payments jsonb,
  p_fulfillment jsonb,
  p_production_jobs jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_sale_result jsonb;
  v_sale public.sales%rowtype;
  v_line public.sale_lines%rowtype;
  v_customer public.customers%rowtype;
  v_entry jsonb;
  v_spec jsonb;
  v_template public.production_workflow_templates%rowtype;
  v_code text;
  v_index integer;
  v_line_key text;
  v_job_id uuid;
  v_fingerprint text;
  v_created integer := 0;
  v_skipped integer := 0;
  v_user uuid := (select auth.uid());
  v_install boolean;
  v_address text;
  v_maps text;
  v_quote_id uuid;
  v_sale_short_title text;
  v_job_short_title text;
begin
  if v_user is null then raise exception 'Inicia sesión para confirmar la venta.' using errcode = '42501'; end if;
  if p_fulfillment is null or jsonb_typeof(p_fulfillment) <> 'object'
     or octet_length(p_fulfillment::text) > 12000 then
    raise exception 'Los datos de entrega no son válidos.' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0
     or jsonb_array_length(p_lines) > 100 or octet_length(p_lines::text) > 100000 then
    raise exception 'La venta necesita de 1 a 100 artículos.' using errcode = '22023';
  end if;
  if p_production_jobs is null or jsonb_typeof(p_production_jobs) <> 'array'
     or jsonb_array_length(p_production_jobs) <> jsonb_array_length(p_lines)
     or octet_length(p_production_jobs::text) > 250000 then
    raise exception 'Cada artículo necesita una ruta de trabajo.' using errcode = '22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_lines) l
    where jsonb_typeof(l) <> 'object' or nullif(trim(l->>'line_key'), '') is null
      or length(l->>'line_key') > 160) then
    raise exception 'Cada artículo necesita una clave única.' using errcode = '22023';
  end if;
  if (select count(distinct l->>'line_key') from jsonb_array_elements(p_lines) l)
     <> jsonb_array_length(p_lines) then
    raise exception 'Hay claves de artículo repetidas.' using errcode = '22023';
  end if;
  if exists(select 1 from jsonb_array_elements(p_production_jobs) j
    where jsonb_typeof(j) <> 'object' or coalesce(j->>'line_index', '') !~ '^(0|[1-9][0-9]?)$'
      or case when coalesce(j->>'line_index', '') ~ '^(0|[1-9][0-9]?)$'
        then (j->>'line_index')::integer >= jsonb_array_length(p_lines) else true end
      or jsonb_typeof(j->'specifications') <> 'object'
      or octet_length((j->'specifications')::text) > 16000) then
    raise exception 'Una ficha de producción es inválida.' using errcode = '22023';
  end if;
  if (select count(distinct (j->>'line_index')::integer) from jsonb_array_elements(p_production_jobs) j)
     <> jsonb_array_length(p_lines) then
    raise exception 'Cada artículo debe tener una sola ficha de producción.' using errcode = '22023';
  end if;
  v_install := coalesce((p_fulfillment->>'installation_required')::boolean, false);
  v_address := nullif(trim(p_fulfillment->>'installation_address'), '');
  v_maps := nullif(trim(p_fulfillment->>'installation_maps_url'), '');
  if v_install and v_address is null then
    raise exception 'Agrega la ubicación de instalación.' using errcode = '22023';
  end if;
  if v_maps is not null and v_maps !~* '^https://(www[.])?google[.]com/maps/|^https://maps[.]app[.]goo[.]gl/|^https://goo[.]gl/maps/' then
    raise exception 'El enlace debe ser de Google Maps.' using errcode = '22023';
  end if;

  v_sale_short_title := left(nullif(trim(coalesce(p_fulfillment->>'work_order_short_name', '')), ''), 160);

  v_sale_result := public.create_pos_sale_idempotent(
    p_idempotency_key, p_branch_code, p_customer_id, p_customer_data, p_discount, p_note,
    p_allow_backorder, p_lines, p_payments
  );
  select * into v_sale from public.sales where id = (v_sale_result->>'sale_id')::uuid for update;
  if not found or v_sale.status <> 'confirmed' then
    raise exception 'No se pudo confirmar la venta.' using errcode = '55000';
  end if;
  if v_sale.advisor_id is distinct from v_user and not app_private.can_coordinate_production(
    v_sale.organization_id, v_sale.branch_id, v_user
  ) then
    raise exception 'No puedes confirmar el trabajo de otra asesora.' using errcode = '42501';
  end if;

  if v_sale_short_title is not null then
    update public.sales set short_title = v_sale_short_title where id = v_sale.id;
  end if;

  v_fingerprint := md5(jsonb_build_object('fulfillment', p_fulfillment, 'jobs', p_production_jobs)::text);
  if v_sale.production_confirmation_fingerprint is not null then
    if v_sale.production_confirmation_fingerprint is distinct from v_fingerprint then
      raise exception 'La clave de venta ya se usó con otra ficha de producción.' using errcode = '23505';
    end if;
    return v_sale_result || jsonb_build_object(
      'workflows_created', 0,
      'production_jobs_skipped', 0,
      'production_workflow_ids', coalesce((select jsonb_agg(id order by created_at, id)
        from public.production_jobs where sale_id = v_sale.id), '[]'::jsonb),
      'central_quote_id', v_sale.central_quote_id
    );
  end if;

  if coalesce((v_sale_result->>'replayed')::boolean, false) then
    raise exception 'La venta ya existe sin ficha de producción. Requiere revisión antes de reintentar.' using errcode = '55000';
  end if;

  insert into public.sale_fulfillment_details(
    sale_id, organization_id, installation_required, installation_address, installation_maps_url,
    installation_latitude, installation_longitude, installation_estimated_at, delivery_due_at, updated_by
  ) values (
    v_sale.id, v_sale.organization_id, v_install, v_address, v_maps,
    nullif(p_fulfillment->>'installation_latitude', '')::numeric,
    nullif(p_fulfillment->>'installation_longitude', '')::numeric,
    nullif(p_fulfillment->>'installation_estimated_at', '')::timestamptz,
    nullif(p_fulfillment->>'delivery_due_at', '')::timestamptz, v_user
  );

  if v_sale.customer_id is not null then
    select * into v_customer from public.customers where id = v_sale.customer_id;
  end if;

  for v_entry in select value from jsonb_array_elements(p_production_jobs) loop
    v_index := (v_entry->>'line_index')::integer;
    v_line_key := p_lines->v_index->>'line_key';
    v_code := v_entry->>'workflow_code';
    v_spec := v_entry->'specifications';
    select * into v_template from public.production_workflow_templates
      where organization_id = v_sale.organization_id and code = v_code and active;
    if not found then raise exception 'La ruta % no está disponible.', coalesce(v_code, 'sin nombre') using errcode = '22023'; end if;
    select * into v_line from public.sale_lines
      where sale_id = v_sale.id and organization_id = v_sale.organization_id and client_line_key = v_line_key;
    if not found then raise exception 'No se encontró el artículo % de la venta.', v_line_key using errcode = '55000'; end if;
    if v_code = 'none' and not (jsonb_typeof(v_spec->'selected_areas') = 'array' and jsonb_array_length(v_spec->'selected_areas') > 0) then
      v_skipped := v_skipped + 1;
      continue;
    end if;

    v_job_short_title := nullif(left(trim(coalesce(v_spec->>'work_order_short_name', v_sale_short_title, '')), 160), '');

    insert into public.production_jobs(
      organization_id, branch_id, sale_id, sale_line_id, advisor_id, catalog_product_id,
      workflow_code, sale_code, short_title, customer_name, customer_phone, title, specifications,
      deposit_required, approval_required, artwork_review_status, due_at, created_by
    ) values (
      v_sale.organization_id, v_sale.branch_id, v_sale.id, v_line.id, v_sale.advisor_id,
      v_line.catalog_product_id, v_code, coalesce(v_sale.sale_code, ''),
      v_job_short_title,
      coalesce(v_customer.full_name, ''), coalesce(v_customer.phone, ''), v_line.description_snapshot,
      v_spec, v_template.deposit_required,
      coalesce((v_spec->>'approval_required')::boolean, false),
      case when coalesce((v_spec->>'approval_required')::boolean, false) then 'awaiting_art' else 'not_required' end,
      nullif(p_fulfillment->>'delivery_due_at', '')::timestamptz, v_user
    ) returning id into v_job_id;

    insert into public.production_job_spec_versions(
      organization_id, job_id, version, specifications, note, created_by
    ) values (v_sale.organization_id, v_job_id, 1, v_spec, 'Ficha creada al confirmar la venta', v_user);

    perform app_private.create_production_job_steps(v_job_id);

    insert into public.production_job_events(organization_id, job_id, event_type, details, created_by)
    values (v_sale.organization_id, v_job_id, 'job_created',
      jsonb_build_object('workflow_code', v_code, 'sale_id', v_sale.id, 'short_title', v_job_short_title), v_user);

    v_created := v_created + 1;
  end loop;

  v_quote_id := coalesce(
    nullif(trim(v_sale_result->>'central_quote_id'), '')::uuid,
    nullif(trim(p_customer_data->>'central_quote_id'), '')::uuid
  );
  if v_quote_id is not null and v_sale.central_quote_id is distinct from v_quote_id then
    update public.sales set central_quote_id = v_quote_id where id = v_sale.id;
    insert into public.central_quote_events(organization_id, quote_id, from_status, to_status, note, created_by)
    values (v_sale.organization_id, v_quote_id, 'accepted', 'converted', 'Venta ' || coalesce(v_sale.sale_code, v_sale.id::text), v_user);
    update public.central_quotes
    set status = 'converted', updated_at = now()
    where id = v_quote_id and organization_id = v_sale.organization_id and status = 'accepted';
    v_sale.central_quote_id := v_quote_id;
  end if;

  update public.sales set production_confirmation_fingerprint = v_fingerprint where id = v_sale.id;

  return v_sale_result || jsonb_build_object(
    'workflows_created', v_created,
    'production_jobs_skipped', v_skipped,
    'production_workflow_ids', coalesce((select jsonb_agg(id order by created_at, id)
      from public.production_jobs where sale_id = v_sale.id), '[]'::jsonb),
    'central_quote_id', coalesce(v_sale.central_quote_id, v_quote_id)
  );
end;
$function$;

create or replace function public.link_art_queue_to_production_job(
  p_organization_id uuid,
  p_branch_id uuid,
  p_order_code text,
  p_file_name text,
  p_art_queue_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_code_clean text;
  v_suffix text;
  v_job public.production_jobs%rowtype;
  v_linked_jobs integer := 0;
  v_activated_prints integer := 0;
  v_actor uuid := (select auth.uid());
  v_next_specs jsonb;
begin
  if not (
    app_private.has_printer_control_access(p_organization_id, p_branch_id, 'control')
    or app_private.is_active_printer_device(p_organization_id, p_branch_id)
  ) then
    raise exception 'Sin autorización para enlazar artes con órdenes de producción.';
  end if;

  v_code_clean := upper(trim(coalesce(p_order_code, '')));
  if length(v_code_clean) < 3 or nullif(trim(p_file_name), '') is null then
    return jsonb_build_object('ok', true, 'linked', false, 'reason', 'invalid_args');
  end if;
  v_suffix := right(regexp_replace(v_code_clean, '[^A-Z0-9]', '', 'g'), 6);

  for v_job in
    select j.*
    from public.production_jobs j
    where j.organization_id = p_organization_id
      and j.branch_id = p_branch_id
      and j.status <> 'cancelled'
      and (
        upper(j.sale_code) = v_code_clean
        or (length(v_suffix) = 6 and right(upper(j.sale_code), 6) = v_suffix and j.created_at >= now() - interval '60 days')
      )
    order by j.created_at desc
  loop
    v_linked_jobs := v_linked_jobs + 1;
    v_next_specs := coalesce(v_job.specifications, '{}'::jsonb) || jsonb_build_object(
      'art_queue_file', left(trim(p_file_name), 300),
      'art_queue_id', p_art_queue_id,
      'art_linked_at', now()
    );
    if octet_length(v_next_specs::text) > 15800 then
      v_next_specs := v_job.specifications;
    end if;

    update public.production_jobs
    set
      artwork_reference = left(trim(p_file_name), 1000),
      artwork_submitted_at = coalesce(artwork_submitted_at, now()),
      specifications = v_next_specs,
      updated_at = now()
    where id = v_job.id;

    update public.production_job_steps s
    set
      status = 'completed',
      completed_at = coalesce(s.completed_at, now()),
      handoff_status = case when s.handoff_status = 'pending' then 'accepted' else s.handoff_status end,
      notes = left(trim(concat_ws(' · ', nullif(s.notes, ''), 'TIFF en NEW ARTES FINALES: ' || trim(p_file_name))), 3900),
      updated_at = now()
    from public.areas a
    where s.job_id = v_job.id
      and s.area_id = a.id
      and a.code = 'DIS'
      and s.status not in ('completed', 'cancelled');

    perform app_private.refresh_production_job_readiness(v_job.id);

    update public.production_job_steps s
    set
      status = case when s.status = 'waiting' then 'ready' else s.status end,
      readiness_reasons = '[]'::jsonb,
      handoff_status = case when s.handoff_status = 'pending' then 'accepted' else s.handoff_status end,
      notes = left(trim(concat_ws(' · ', nullif(s.notes, ''), 'Arte listo: ' || trim(p_file_name))), 3900),
      updated_at = now()
    from public.areas a
    where s.job_id = v_job.id
      and s.area_id = a.id
      and a.code = 'IMP'
      and s.status in ('waiting', 'ready');

    if found then
      v_activated_prints := v_activated_prints + 1;
    end if;

    insert into public.production_job_events(organization_id, job_id, event_type, details, created_by)
    values (
      v_job.organization_id,
      v_job.id,
      'art_queue_tiff_linked',
      jsonb_build_object('order_code', v_code_clean, 'file_name', trim(p_file_name), 'art_queue_id', p_art_queue_id),
      coalesce(v_actor, v_job.created_by)
    );
  end loop;

  return jsonb_build_object(
    'ok', true,
    'linked', v_linked_jobs > 0,
    'linked_jobs', v_linked_jobs,
    'activated_prints', v_activated_prints
  );
end;
$function$;

revoke all on function public.link_art_queue_to_production_job(uuid, uuid, text, text, uuid) from public, anon;
grant execute on function public.link_art_queue_to_production_job(uuid, uuid, text, text, uuid) to authenticated, service_role;

create or replace function public.get_bridge_work_orders(
  p_organization_id uuid,
  p_branch_id uuid,
  p_area_code text default null,
  p_limit integer default 60
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_area text := nullif(upper(trim(coalesce(p_area_code, ''))), '');
  v_lim integer := least(greatest(coalesce(p_limit, 60), 1), 120);
  v_rows jsonb;
begin
  if not (
    app_private.has_printer_control_access(p_organization_id, p_branch_id, 'control')
    or app_private.is_active_printer_device(p_organization_id, p_branch_id)
  ) then
    raise exception 'Sin autorización para consultar órdenes de trabajo.';
  end if;

  select coalesce(jsonb_agg(job_obj), '[]'::jsonb)
  into v_rows
  from (
    select jsonb_build_object(
      'id', j.id,
      'sale_id', j.sale_id,
      'sale_code', j.sale_code,
      'short_title', coalesce(nullif(trim(j.short_title), ''), nullif(trim(s.short_title), ''), nullif(trim(j.specifications->>'work_order_short_name'), ''), j.title),
      'title', j.title,
      'workflow_code', j.workflow_code,
      'status', j.status,
      'customer_name', j.customer_name,
      'customer_phone', j.customer_phone,
      'due_at', j.due_at,
      'created_at', j.created_at,
      'artwork_reference', j.artwork_reference,
      'specifications', j.specifications,
      'installation_required', coalesce(f.installation_required, (j.specifications->>'installation_required')::boolean, false),
      'installation_address', coalesce(nullif(trim(f.installation_address), ''), j.specifications->'installation_specs'->>'address', j.specifications->>'installation_address', ''),
      'installation_maps_url', coalesce(nullif(trim(f.installation_maps_url), ''), j.specifications->'installation_specs'->>'maps_url', ''),
      'steps', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', st.id,
            'step_key', st.step_key,
            'step_order', st.step_order,
            'area_code', ar.code,
            'area_name', ar.name,
            'title', st.title,
            'status', st.status,
            'notes', st.notes,
            'handoff_status', st.handoff_status,
            'started_at', st.started_at,
            'completed_at', st.completed_at
          ) order by st.step_order
        )
        from public.production_job_steps st
        join public.areas ar on ar.id = st.area_id
        where st.job_id = j.id
      ), '[]'::jsonb)
    ) as job_obj
    from public.production_jobs j
    left join public.sales s on s.id = j.sale_id
    left join public.sale_fulfillment_details f on f.sale_id = j.sale_id
    where j.organization_id = p_organization_id
      and j.branch_id = p_branch_id
      and j.status <> 'cancelled'
      and (
        v_area is null
        or exists(
          select 1
          from public.production_job_steps st2
          join public.areas ar2 on ar2.id = st2.area_id
          where st2.job_id = j.id
            and upper(ar2.code) = v_area
        )
      )
    order by
      case when j.status = 'completed' then 1 else 0 end asc,
      j.created_at desc
    limit v_lim
  ) sub;

  return jsonb_build_object('ok', true, 'jobs', v_rows);
end;
$function$;

revoke all on function public.get_bridge_work_orders(uuid, uuid, text, integer) from public, anon;
grant execute on function public.get_bridge_work_orders(uuid, uuid, text, integer) to authenticated, service_role;

create or replace function public.update_bridge_work_order_step(
  p_step_id uuid,
  p_status text,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_step public.production_job_steps%rowtype;
  v_job public.production_jobs%rowtype;
  v_status text := lower(trim(coalesce(p_status, '')));
  v_actor uuid := (select auth.uid());
  v_all_done boolean := false;
begin
  if v_status not in ('waiting', 'ready', 'in_progress', 'completed', 'blocked') then
    raise exception 'Estado de sub-orden inválido: %', v_status using errcode = '22023';
  end if;

  select * into v_step from public.production_job_steps where id = p_step_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Sub-orden no encontrada.');
  end if;

  select * into v_job from public.production_jobs where id = v_step.job_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'message', 'Orden general no encontrada.');
  end if;

  if not (
    app_private.has_printer_control_access(v_job.organization_id, v_job.branch_id, 'control')
    or app_private.is_active_printer_device(v_job.organization_id, v_job.branch_id)
  ) then
    raise exception 'Sin autorización para actualizar esta sub-orden.';
  end if;

  update public.production_job_steps
  set
    status = v_status,
    review_hold = case when v_status = 'blocked' then review_hold else false end,
    readiness_reasons = case when v_status in ('ready', 'in_progress', 'completed') then '[]'::jsonb else readiness_reasons end,
    started_at = case when v_status in ('in_progress', 'completed') then coalesce(started_at, now()) else started_at end,
    completed_at = case when v_status = 'completed' then coalesce(completed_at, now()) else null end,
    notes = case when nullif(trim(coalesce(p_note, '')), '') is not null
      then left(trim(concat_ws(' · ', nullif(notes, ''), trim(p_note))), 3900)
      else notes end,
    updated_at = now()
  where id = v_step.id;

  perform app_private.refresh_production_job_readiness(v_job.id);

  select not exists(
    select 1 from public.production_job_steps
    where job_id = v_job.id and status not in ('completed', 'cancelled')
  ) into v_all_done;

  update public.production_jobs
  set
    status = case when v_all_done then 'completed' else 'open' end,
    updated_at = now()
  where id = v_job.id and status in ('open', 'completed');

  insert into public.production_job_events(organization_id, job_id, step_id, event_type, details, created_by)
  values (
    v_job.organization_id,
    v_job.id,
    v_step.id,
    'bridge_step_status_updated',
    jsonb_build_object('status', v_status, 'note', nullif(trim(coalesce(p_note, '')), '')),
    coalesce(v_actor, v_job.created_by)
  );

  return jsonb_build_object('ok', true, 'job_id', v_job.id, 'step_id', v_step.id, 'status', v_status, 'job_completed', v_all_done);
end;
$function$;

revoke all on function public.update_bridge_work_order_step(uuid, text, text) from public, anon;
grant execute on function public.update_bridge_work_order_step(uuid, text, text) to authenticated, service_role;

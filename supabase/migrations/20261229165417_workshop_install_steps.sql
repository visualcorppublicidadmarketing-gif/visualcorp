insert into public.production_workflow_templates(organization_id,code,name,required_fields,steps)
select id,'installation_only','Solo instalación',array['installation_address'],
 '[{"key":"intake","area":"ASE","title":"Verificar datos de instalación","depends_on":[]},{"key":"install","area":"TAL","title":"Instalación en sitio","depends_on":["intake"]}]'::jsonb
from public.organizations where slug='visual-corp' on conflict(organization_id,code) do nothing;
create function app_private.ensure_workshop_install_step(p_job uuid) returns void
language plpgsql security definer set search_path='' as $$
declare j public.production_jobs%rowtype; area uuid; step uuid; seq integer;
begin
  select * into j from public.production_jobs where id=p_job;
  if not coalesce((j.specifications->>'installation_required')::boolean,false)
    and not exists(select 1 from public.sale_fulfillment_details where sale_id=j.sale_id and installation_required) then return; end if;
  if exists(select 1 from public.production_job_steps where job_id=p_job and step_key='install') then return; end if;
  select id into area from public.areas where organization_id=j.organization_id and code='TAL' and active;
  if area is null then raise exception 'Área de instalación no disponible.'; end if;
  select coalesce(max(step_order),0)+1 into seq from public.production_job_steps where job_id=p_job;
  if seq>16 then raise exception 'La ruta supera el máximo de etapas.'; end if;
  insert into public.production_job_steps(organization_id,job_id,step_key,step_order,area_id,title,status,estimated_minutes,notes)
    values(j.organization_id,p_job,'install',seq,area,'Instalación en sitio','waiting',60,
      left(coalesce(j.specifications->'installation_specs'->>'notes',''),3800)) returning id into step;
  insert into public.production_job_step_dependencies(organization_id,job_id,step_id,prerequisite_step_id)
    select j.organization_id,p_job,step,id from public.production_job_steps where job_id=p_job and id<>step;
end $$;
revoke all on function app_private.ensure_workshop_install_step(uuid) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION app_private.create_production_job_steps(p_job uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  v_sel_count integer := 0;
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
  if jsonb_typeof(v_selected)='array' and jsonb_array_length(v_selected)=1
    and lower(v_selected->>0) in ('install','instalacion','ins') then v_selected:=null; end if;

  if jsonb_typeof(v_selected) = 'array' and jsonb_array_length(v_selected) > 0 then
    select count(*) into v_sel_count from jsonb_array_elements_text(v_selected);
    v_has_design := exists(select 1 from jsonb_array_elements_text(v_selected) x where lower(trim(x)) in ('design', 'dis'));
    v_has_print := exists(select 1 from jsonb_array_elements_text(v_selected) x where lower(trim(x)) in ('print', 'imp'));
    v_has_structure := exists(select 1 from jsonb_array_elements_text(v_selected) x where lower(trim(x)) in ('structure', 'taller', 'tal'));
    v_structure_specs := case when jsonb_typeof(v_job.specifications->'structure_specs') = 'object' then v_job.specifications->'structure_specs' else '{}'::jsonb end;
    v_install_specs := case when jsonb_typeof(v_job.specifications->'installation_specs') = 'object' then v_job.specifications->'installation_specs' else '{}'::jsonb end;
    v_print_specs := case when jsonb_typeof(v_job.specifications->'print_specs') = 'object' then v_job.specifications->'print_specs' else '{}'::jsonb end;

    select * into v_fulfill from public.sale_fulfillment_details where sale_id = v_job.sale_id;

    -- a) Diseño (DIS)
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

    -- b) Impresión (IMP)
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

    -- c) Taller · Estructura (TAL) — runs in parallel with design/print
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

    -- d) Sublimación (SUB)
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

    -- e) Corte Láser (LAS)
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

    -- f) Instalación en sitio (TAL)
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
      perform app_private.ensure_workshop_install_step(p_job);
  perform app_private.refresh_production_job_readiness(p_job);
      return;
    end if;
  end if;

  -- Fallback: default workflow template steps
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

  perform app_private.ensure_workshop_install_step(p_job);
  perform app_private.refresh_production_job_readiness(p_job);
end;
$function$;

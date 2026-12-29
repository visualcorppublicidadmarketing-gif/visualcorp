create or replace function app_private.return_production_job_step(p_step_id uuid, p_expected_updated_at timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user uuid := (select auth.uid());
  v_job_id uuid;
  v_job public.production_jobs%rowtype;
  v_step public.production_job_steps%rowtype;
  v_area text;
  v_coordinator boolean;
begin
  if v_user is null then
    raise exception 'Inicia sesión para devolver una etapa.' using errcode='42501';
  end if;
  select job_id into v_job_id from public.production_job_steps where id=p_step_id;
  if not found then raise exception 'Etapa no encontrada.' using errcode='P0002'; end if;
  select * into v_job from public.production_jobs where id=v_job_id for update;
  select * into v_step from public.production_job_steps where id=p_step_id for update;
  if not found then raise exception 'Etapa no encontrada.' using errcode='P0002'; end if;
  select code into v_area from public.areas where id=v_step.area_id and organization_id=v_job.organization_id;
  v_coordinator := app_private.can_coordinate_production(v_job.organization_id,v_job.branch_id,v_user);
  if not coalesce(v_coordinator,false)
    and not coalesce(app_private.can_work_production_area(v_job.organization_id,v_job.branch_id,v_area,v_user),false) then
    raise exception 'No tienes permiso para devolver esta etapa.' using errcode='42501';
  end if;
  if v_step.assigned_to is not null and v_step.assigned_to<>v_user and not coalesce(v_coordinator,false) then
    raise exception 'La etapa está asignada a otra persona.' using errcode='42501';
  end if;
  if v_step.updated_at is distinct from p_expected_updated_at then
    raise exception 'La etapa cambió. Actualiza el tablero antes de moverla.' using errcode='40001';
  end if;
  if v_job.status<>'open' or v_step.status<>'in_progress' or coalesce(v_step.review_hold,false) then
    raise exception 'Solo se puede devolver una etapa activa sin revisión pendiente.' using errcode='55000';
  end if;
  if v_area='DIS' then
    raise exception 'Utiliza el flujo de Diseño para devolver esta etapa.' using errcode='55000';
  end if;
  if not coalesce(app_private.production_step_gate_open(v_step.id),false) then
    raise exception 'La etapa tiene requisitos pendientes. Revisa la ficha antes de devolverla.' using errcode='55000';
  end if;
  if exists (
    with recursive descendants(id) as (
      select d.step_id from public.production_job_step_dependencies d where d.prerequisite_step_id=v_step.id
      union
      select d.step_id from public.production_job_step_dependencies d join descendants x on d.prerequisite_step_id=x.id
    )
    select 1 from descendants x join public.production_job_steps s on s.id=x.id
    where s.status in ('in_progress','completed')
  ) then
    raise exception 'Ya hay etapas dependientes en curso o terminadas. Coordina el retrabajo desde la ficha.' using errcode='55000';
  end if;
  if v_step.step_key='install' and exists (
    select 1 from public.workshop_visits v where v.job_id=v_job.id and v.status in ('active','completed')
  ) then
    raise exception 'La instalación tiene visitas iniciadas o terminadas. Revisa la planificación.' using errcode='55000';
  end if;

  update public.production_job_steps set status='ready',started_at=null,updated_at=clock_timestamp()
    where id=v_step.id;
  update public.production_jobs set updated_at=clock_timestamp() where id=v_job.id;
  perform app_private.refresh_production_job_readiness(v_job.id);
  insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
  values(v_job.organization_id,v_job.id,v_step.id,'step_return',
    jsonb_build_object('from_status',v_step.status,'to_status','ready',
      'previous_started_at',v_step.started_at,'assigned_to',v_step.assigned_to),v_user);
  return jsonb_build_object('step_id',v_step.id,'job_id',v_job.id,'status','ready');
end;
$$;
revoke all on function app_private.return_production_job_step(uuid,timestamptz) from public,anon,authenticated;
grant execute on function app_private.return_production_job_step(uuid,timestamptz) to authenticated;
create or replace function public.return_production_job_step(p_step_id uuid,p_expected_updated_at timestamptz)
returns jsonb language sql security invoker set search_path='' as $$
  select app_private.return_production_job_step($1,$2);
$$;
revoke all on function public.return_production_job_step(uuid,timestamptz) from public,anon;
grant execute on function public.return_production_job_step(uuid,timestamptz) to authenticated;


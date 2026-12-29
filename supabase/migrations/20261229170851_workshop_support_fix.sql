create or replace function public.resolve_workshop_support(p_id uuid,p_action text,p_origin_note text,p_travel integer)
returns void language plpgsql security definer set search_path='' as $$
declare r public.workshop_staff_support%rowtype; j public.production_jobs%rowtype; actor uuid:=auth.uid(); v_origin jsonb;
begin
  select * into r from public.workshop_staff_support where id=p_id for update;
  select * into j from public.production_jobs where id=r.job_id;
  if actor is null or r.id is null or not coalesce(app_private.has_visualcorp_access(j.organization_id,'workshop','edit',j.branch_id)
    and (app_private.can_coordinate_production(j.organization_id,j.branch_id,actor)
      or app_private.can_work_production_area(j.organization_id,j.branch_id,r.source_area,actor)
      or (p_action='cancel' and r.requested_by=actor)),false) then
    raise exception 'Sin permiso para resolver el apoyo.' using errcode='42501'; end if;
  if p_action='cancel' and r.status in ('pending','confirmed') then
    update public.workshop_staff_support set status='cancelled',updated_at=clock_timestamp() where id=r.id; return;
  end if;
  if p_action<>'approve' or r.status<>'pending' or p_travel is null or p_travel not between 0 and 1440 then
    raise exception 'Solicitud o traslado inválido.'; end if;
  v_origin:=coalesce(r.origin,'{}'::jsonb);
  if nullif(trim(p_origin_note),'') is not null then
    v_origin:=v_origin||jsonb_build_object('verified_origin',left(p_origin_note,300));
  end if;
  if v_origin='{}'::jsonb then raise exception 'Verifica la sede o el origen del traslado.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(r.user_id::text,0));
  if public.workshop_person_availability(j.organization_id,r.user_id,r.starts_at-make_interval(mins=>p_travel),r.ends_at)='unavailable'
    or exists(select 1 from public.workshop_task_blocks b where b.user_id=r.user_id
      and b.starts_at<r.ends_at and r.starts_at-make_interval(mins=>p_travel)<b.ends_at)
    or exists(select 1 from public.workshop_visits v where r.user_id=any(v.assigned_users) and v.status in ('authorized','active')
      and v.arrival_at<r.ends_at and r.starts_at-make_interval(mins=>p_travel)<v.arrival_at+make_interval(mins=>v.estimated_minutes))
    or exists(select 1 from public.workshop_staff_support x where x.id<>r.id and x.user_id=r.user_id and x.status='confirmed'
      and x.starts_at-make_interval(mins=>coalesce(x.travel_minutes,0))<r.ends_at and r.starts_at-make_interval(mins=>p_travel)<x.ends_at) then
    raise exception 'El personal tiene un conflicto de horario o traslado.'; end if;
  update public.workshop_staff_support set status='confirmed',approved_by=actor,origin=v_origin,travel_minutes=p_travel,updated_at=clock_timestamp() where id=r.id;
end $$;

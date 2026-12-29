create or replace function public.save_workshop_route(p_id uuid,p_expected timestamptz,p_name text,p_origin jsonb,
  p_destination jsonb,p_departure timestamptz,p_stops jsonb,p_priority text,p_confirm boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); org uuid; branch uuid; item jsonb; visit public.workshop_visits%rowtype;
  job public.production_jobs%rowtype; prev_end timestamptz; travel integer; result uuid; old public.workshop_routes%rowtype;
  ids uuid[]:='{}'; vid uuid;
begin
  if actor is null or p_departure is null or jsonb_typeof(p_stops) is distinct from 'array'
    or jsonb_array_length(p_stops) not between 1 and 100 or length(coalesce(p_name,'')) not between 1 and 120
    or p_priority not in ('balanced','more_today','fewer_trips') then raise exception 'Datos de ruta inválidos.'; end if;
  if not (coalesce((p_origin->>'lat')::numeric between -90 and 90,false)
    and coalesce((p_origin->>'lng')::numeric between -180 and 180,false)) then raise exception 'Origen inválido.'; end if;
  if p_destination is not null and not (coalesce((p_destination->>'lat')::numeric between -90 and 90,false)
    and coalesce((p_destination->>'lng')::numeric between -180 and 180,false)) then raise exception 'Destino inválido.'; end if;
  prev_end:=p_departure;
  for item in select value from jsonb_array_elements(p_stops) loop
    vid:=(item->>'visit_id')::uuid;
    if vid is null or vid=any(ids) then raise exception 'Visita duplicada o inválida.'; end if;
    ids:=array_append(ids,vid);
    select * into visit from public.workshop_visits where id=vid for update;
    if not found then raise exception 'Visita no encontrada.'; end if;
    select * into job from public.production_jobs where id=visit.job_id;
    if org is null then org:=job.organization_id; branch:=job.branch_id; end if;
    if job.organization_id<>org or job.branch_id<>branch then raise exception 'La ruta debe pertenecer a una sucursal.'; end if;
    if not (app_private.can_coordinate_production(org,branch,actor)
      or (app_private.has_visualcorp_access(org,'workshop','edit',branch)
        and (app_private.can_work_production_area(org,branch,'TAL',actor) or exists(
          select 1 from public.production_job_steps st join public.areas a on a.id=st.area_id
          where st.job_id=job.id and app_private.can_work_production_area(org,branch,a.code,actor))))) then
      raise exception 'Coordinación o el responsable de área debe gestionar la ruta.' using errcode='42501'; end if;
    if visit.status not in ('draft','authorized') then raise exception 'Una visita ya no está disponible.'; end if;
    travel:=(item->>'travel_minutes')::integer;
    if travel is not null and travel not between 0 and 10080 then raise exception 'Traslado inválido.'; end if;
    if p_confirm and (visit.status<>'authorized' or travel is null or visit.arrival_at is null) then
      raise exception 'Confirma la validación de Taller y los minutos de cada traslado.'; end if;
    if p_confirm and prev_end+make_interval(mins=>travel)>visit.arrival_at then
      raise exception 'El traslado no permite llegar a la hora reservada.'; end if;
    if visit.arrival_at is not null then prev_end:=visit.arrival_at+make_interval(mins=>visit.estimated_minutes); end if;
  end loop;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(org::text,7));
  if p_id is not null then
    select * into old from public.workshop_routes where id=p_id for update;
    if not found or old.organization_id<>org or old.branch_id<>branch or old.updated_at is distinct from p_expected
      or old.status<>'draft' then raise exception 'La ruta cambió o ya está confirmada.' using errcode='40001'; end if;
  end if;
  if p_confirm and exists(select 1 from public.workshop_routes r
    where r.organization_id=org and r.status in ('confirmed','active') and r.id is distinct from p_id
      and exists(select 1 from jsonb_array_elements(r.stops) s where (s->>'visit_id')::uuid=any(ids))) then
    raise exception 'Una visita ya pertenece a otra ruta confirmada.'; end if;
  if p_id is null then
    insert into public.workshop_routes(organization_id,branch_id,name,origin,destination,departure_at,stops,priority,status,created_by)
    values(org,branch,p_name,p_origin,p_destination,p_departure,p_stops,p_priority,case when p_confirm then 'confirmed' else 'draft' end,actor)
    returning id into result;
  else
    update public.workshop_routes set name=p_name,origin=p_origin,destination=p_destination,departure_at=p_departure,
      stops=p_stops,priority=p_priority,status=case when p_confirm then 'confirmed' else 'draft' end,
      updated_at=clock_timestamp() where id=p_id returning id into result;
  end if;
  return result;
end $$;
create or replace function public.invalidate_workshop_route() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status in ('draft','cancelled') and (new.updated_at is distinct from old.updated_at) then
    update public.workshop_routes r set status='draft',updated_at=clock_timestamp()
      where r.status in ('confirmed','active') and exists(select 1 from jsonb_array_elements(r.stops) s where s->>'visit_id'=new.id::text);
  end if;
  return new;
end $$;

create function public.notify_workshop_route_confirmed() returns trigger
language plpgsql security definer set search_path='' as $$
declare s jsonb; v public.workshop_visits%rowtype; j public.production_jobs%rowtype;
  recipient uuid; ev bigint; actor uuid:=auth.uid();
begin
  if new.status<>'confirmed' or (tg_op='UPDATE' and old.status='confirmed') or actor is null then return new; end if;
  for s in select value from jsonb_array_elements(new.stops) loop
    select * into v from public.workshop_visits where id=(s->>'visit_id')::uuid;
    select * into j from public.production_jobs where id=v.job_id;
    insert into public.production_job_events(organization_id,job_id,event_type,details,created_by)
      values(j.organization_id,j.id,'workshop_route_confirmed',jsonb_build_object('route_id',new.id,'visit_id',v.id),actor) returning id into ev;
    for recipient in select distinct unnest(array_append(v.assigned_users,j.advisor_id)) loop
      if recipient is not null then
        insert into public.production_notifications(organization_id,branch_id,job_id,event_id,recipient_user_id,notification_type,title,message)
          values(j.organization_id,j.branch_id,j.id,ev,recipient,'fulfillment_changed','Ruta confirmada: '||left(new.name,100),
            'Revisa la salida y el horario de instalación.') on conflict(event_id,recipient_user_id) do nothing;
      end if;
    end loop;
  end loop;
  return new;
end $$;
revoke all on function public.notify_workshop_route_confirmed() from public,anon,authenticated;
create trigger workshop_route_confirmed after insert or update of status on public.workshop_routes
for each row execute function public.notify_workshop_route_confirmed();

create function public.ack_workshop_route(p_route uuid,p_expected timestamptz) returns void
language plpgsql security definer set search_path='' as $$
declare r public.workshop_routes%rowtype; actor uuid:=auth.uid(); version text;
begin
  select * into r from public.workshop_routes where id=p_route for update;
  if not found or actor is null or not exists(select 1 from jsonb_array_elements(r.stops) s
    join public.workshop_visits v on v.id=(s->>'visit_id')::uuid where actor=any(v.assigned_users)) then
    raise exception 'Solo el personal asignado puede acusar recibo.' using errcode='42501'; end if;
  if r.status not in ('confirmed','active') or r.updated_at is distinct from p_expected then
    raise exception 'La ruta cambió. Recarga antes de confirmar.' using errcode='40001'; end if;
  version:=md5(r.stops::text||r.origin::text||coalesce(r.destination::text,'')||r.departure_at::text);
  if not exists(select 1 from public.workshop_route_events where route_id=r.id and actor_id=actor
    and action='ack' and details->>'version'=version) then
    insert into public.workshop_route_events(route_id,organization_id,branch_id,action,details,actor_id)
      values(r.id,r.organization_id,r.branch_id,'ack',jsonb_build_object('version',version),actor);
  end if;
end $$;
revoke all on function public.ack_workshop_route(uuid,timestamptz) from public,anon;
grant execute on function public.ack_workshop_route(uuid,timestamptz) to authenticated;

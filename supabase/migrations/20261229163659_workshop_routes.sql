create table public.workshop_routes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  branch_id uuid not null references public.branches(id),
  name text not null check (length(name) between 1 and 120),
  origin jsonb not null,
  destination jsonb,
  departure_at timestamptz not null,
  stops jsonb not null,
  status text not null check (status in ('draft','confirmed')),
  priority text not null check (priority in ('balanced','more_today','fewer_trips')),
  created_by uuid not null references auth.users(id),
  updated_at timestamptz not null default now()
);
alter table public.workshop_routes enable row level security;
revoke all on public.workshop_routes from anon,authenticated;
create function public.can_read_workshop_route(p_org uuid,p_branch uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and app_private.has_visualcorp_access(p_org,'workshop','view',p_branch);
$$;
revoke all on function public.can_read_workshop_route(uuid,uuid) from public,anon;
grant execute on function public.can_read_workshop_route(uuid,uuid) to authenticated;
create policy workshop_routes_read on public.workshop_routes for select to authenticated
  using (public.can_read_workshop_route(organization_id,branch_id));
grant select on public.workshop_routes to authenticated;
create function public.save_workshop_route(p_id uuid,p_expected timestamptz,p_name text,p_origin jsonb,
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
    where r.organization_id=org and r.status='confirmed' and r.id is distinct from p_id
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
revoke all on function public.save_workshop_route(uuid,timestamptz,text,jsonb,jsonb,timestamptz,jsonb,text,boolean) from public,anon;
grant execute on function public.save_workshop_route(uuid,timestamptz,text,jsonb,jsonb,timestamptz,jsonb,text,boolean) to authenticated;


create function public.invalidate_workshop_route() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status in ('draft','cancelled') and (new.updated_at is distinct from old.updated_at) then
    update public.workshop_routes r set status='draft',updated_at=clock_timestamp()
      where r.status='confirmed' and exists(select 1 from jsonb_array_elements(r.stops) s where s->>'visit_id'=new.id::text);
  end if;
  return new;
end $$;
revoke all on function public.invalidate_workshop_route() from public,anon,authenticated;
create trigger workshop_visit_route_invalidation after update on public.workshop_visits
for each row execute function public.invalidate_workshop_route();

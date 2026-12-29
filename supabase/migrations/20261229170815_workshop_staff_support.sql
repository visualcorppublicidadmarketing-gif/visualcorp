create table public.workshop_staff_support (
  id uuid primary key default gen_random_uuid(), job_id uuid not null references public.production_jobs(id),
  step_id uuid not null references public.production_job_steps(id), user_id uuid not null references auth.users(id),
  source_area text not null, starts_at timestamptz not null, ends_at timestamptz not null,
  origin jsonb, travel_minutes integer check(travel_minutes between 0 and 1440),
  status text not null default 'pending' check(status in ('pending','confirmed','cancelled')),
  requested_by uuid not null references auth.users(id), approved_by uuid references auth.users(id),
  note text not null default '', updated_at timestamptz not null default now(), check(ends_at>starts_at)
);
create index workshop_support_person_idx on public.workshop_staff_support(user_id,starts_at,ends_at) where status='confirmed';
alter table public.workshop_staff_support enable row level security;
revoke all on public.workshop_staff_support from anon,authenticated;

create function public.workshop_support_people(p_job uuid)
returns table(user_id uuid,name text,area text)
language sql stable security definer set search_path='' as $$
  select distinct m.user_id,coalesce(p.full_name,'Personal'),a.code
  from public.production_jobs j join public.organization_memberships m on m.organization_id=j.organization_id and m.active
    and (m.branch_id is null or m.branch_id=j.branch_id)
  join public.areas a on a.organization_id=j.organization_id and a.active
  left join public.profiles p on p.user_id=m.user_id
  where j.id=p_job and public.can_read_workshop_visit(j.id)
    and app_private.can_work_production_area(j.organization_id,j.branch_id,a.code,m.user_id)
  order by 2,3;
$$;
revoke all on function public.workshop_support_people(uuid) from public,anon;
grant execute on function public.workshop_support_people(uuid) to authenticated;

create function public.request_workshop_support(p_step uuid,p_user uuid,p_area text,p_start timestamptz,p_end timestamptz,p_note text)
returns uuid language plpgsql security definer set search_path='' as $$
declare s public.production_job_steps%rowtype; j public.production_jobs%rowtype; a text; actor uuid:=auth.uid();
  previous record; location jsonb; result uuid;
begin
  select * into s from public.production_job_steps where id=p_step;
  select * into j from public.production_jobs where id=s.job_id;
  select code into a from public.areas where id=s.area_id;
  if actor is null or s.id is null or not coalesce(app_private.has_visualcorp_access(j.organization_id,'workshop','edit',j.branch_id)
    and (app_private.can_coordinate_production(j.organization_id,j.branch_id,actor)
      or app_private.can_work_production_area(j.organization_id,j.branch_id,a,actor)),false) then
    raise exception 'Sin permiso para solicitar apoyo.' using errcode='42501'; end if;
  if p_start is null or p_end is null or p_end<=p_start or p_end-p_start>interval '24 hours'
    or length(coalesce(p_note,''))>1000 or not exists(select 1 from public.workshop_support_people(j.id) x
      where x.user_id=p_user and x.area=p_area) then raise exception 'Personal u horario inválido.'; end if;
  select f.installation_latitude lat,f.installation_longitude lng,f.installation_address address into previous
    from public.workshop_task_blocks b join public.production_jobs pj on pj.id=b.job_id
    left join public.sale_fulfillment_details f on f.sale_id=pj.sale_id
    where b.user_id=p_user and b.ends_at<=p_start and
      (b.ends_at at time zone 'America/Guayaquil')::date=(p_start at time zone 'America/Guayaquil')::date
    order by b.ends_at desc limit 1;
  if found and previous.lat is not null and previous.lng is not null then
    location:=jsonb_build_object('lat',previous.lat,'lng',previous.lng,'address',previous.address,'source','last_task');
  end if;
  insert into public.workshop_staff_support(job_id,step_id,user_id,source_area,starts_at,ends_at,origin,requested_by,note)
    values(j.id,s.id,p_user,p_area,p_start,p_end,location,actor,coalesce(p_note,'')) returning id into result;
  return result;
end $$;
revoke all on function public.request_workshop_support(uuid,uuid,text,timestamptz,timestamptz,text) from public,anon;
grant execute on function public.request_workshop_support(uuid,uuid,text,timestamptz,timestamptz,text) to authenticated;

create function public.list_workshop_support()
returns table(id uuid,job_id uuid,user_id uuid,person text,source_area text,starts_at timestamptz,ends_at timestamptz,
  origin jsonb,status text,note text,can_approve boolean)
language sql stable security definer set search_path='' as $$
  select r.id,r.job_id,r.user_id,coalesce(p.full_name,'Personal'),r.source_area,r.starts_at,r.ends_at,r.origin,r.status,r.note,
    coalesce(app_private.can_coordinate_production(j.organization_id,j.branch_id,auth.uid()) or
      app_private.can_work_production_area(j.organization_id,j.branch_id,r.source_area,auth.uid()),false)
  from public.workshop_staff_support r join public.production_jobs j on j.id=r.job_id
    left join public.profiles p on p.user_id=r.user_id
  where auth.uid() is not null and app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id)
    and (r.requested_by=auth.uid() or r.user_id=auth.uid()
      or app_private.can_coordinate_production(j.organization_id,j.branch_id,auth.uid())
      or app_private.can_work_production_area(j.organization_id,j.branch_id,r.source_area,auth.uid()))
    and r.ends_at>now()-interval '1 day' order by r.starts_at limit 100;
$$;
revoke all on function public.list_workshop_support() from public,anon;
grant execute on function public.list_workshop_support() to authenticated;

create function public.resolve_workshop_support(p_id uuid,p_action text,p_origin_note text,p_travel integer)
returns void language plpgsql security definer set search_path='' as $$
declare r public.workshop_staff_support%rowtype; j public.production_jobs%rowtype; actor uuid:=auth.uid(); origin jsonb;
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
  origin:=coalesce(r.origin,'{}'::jsonb);
  if nullif(trim(p_origin_note),'') is not null then
    origin:=origin||jsonb_build_object('verified_origin',left(p_origin_note,300));
  end if;
  if origin='{}'::jsonb then raise exception 'Verifica la sede o el origen del traslado.'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(r.user_id::text,0));
  if public.workshop_person_availability(j.organization_id,r.user_id,r.starts_at-make_interval(mins=>p_travel),r.ends_at)='unavailable'
    or exists(select 1 from public.workshop_task_blocks b where b.user_id=r.user_id
      and b.starts_at<r.ends_at and r.starts_at-make_interval(mins=>p_travel)<b.ends_at)
    or exists(select 1 from public.workshop_visits v where r.user_id=any(v.assigned_users) and v.status in ('authorized','active')
      and v.arrival_at<r.ends_at and r.starts_at-make_interval(mins=>p_travel)<v.arrival_at+make_interval(mins=>v.estimated_minutes))
    or exists(select 1 from public.workshop_staff_support x where x.id<>r.id and x.user_id=r.user_id and x.status='confirmed'
      and x.starts_at-make_interval(mins=>coalesce(x.travel_minutes,0))<r.ends_at and r.starts_at-make_interval(mins=>p_travel)<x.ends_at) then
    raise exception 'El personal tiene un conflicto de horario o traslado.'; end if;
  update public.workshop_staff_support set status='confirmed',approved_by=actor,origin=resolve_workshop_support.origin,travel_minutes=p_travel,updated_at=clock_timestamp() where id=r.id;
end $$;
revoke all on function public.resolve_workshop_support(uuid,text,text,integer) from public,anon;
grant execute on function public.resolve_workshop_support(uuid,text,text,integer) to authenticated;

create function public.guard_workshop_support_reservation() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status in ('authorized','active') and old.status is distinct from new.status then
    if exists(select 1 from public.workshop_staff_support x where x.status='confirmed' and x.user_id=any(new.assigned_users)
      and x.starts_at-make_interval(mins=>coalesce(x.travel_minutes,0))<new.arrival_at+make_interval(mins=>new.estimated_minutes)
      and new.arrival_at<x.ends_at) then raise exception 'Una persona está reservada como refuerzo.'; end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_workshop_support_reservation() from public,anon,authenticated;
create trigger workshop_support_visit_guard before update on public.workshop_visits for each row execute function public.guard_workshop_support_reservation();

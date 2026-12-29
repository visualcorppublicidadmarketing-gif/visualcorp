create table public.workshop_material_readiness (
  step_id uuid primary key references public.production_job_steps(id),
  job_id uuid not null references public.production_jobs(id),
  ready_quantity integer not null default 0 check(ready_quantity>=0),
  expected_ready_at timestamptz, note text not null default '' check(length(note)<=1000),
  updated_by uuid not null references auth.users(id), updated_at timestamptz not null default now()
);
create table public.workshop_task_blocks (
  step_id uuid primary key references public.production_job_steps(id),
  job_id uuid not null references public.production_jobs(id),
  user_id uuid references auth.users(id), starts_at timestamptz not null, ends_at timestamptz not null,
  fixed boolean not null default false, updated_by uuid not null references auth.users(id), updated_at timestamptz not null default now(),
  check(ends_at>starts_at)
);
create index workshop_task_blocks_person_idx on public.workshop_task_blocks(user_id,starts_at,ends_at);
alter table public.workshop_material_readiness enable row level security;
alter table public.workshop_task_blocks enable row level security;
revoke all on public.workshop_material_readiness,public.workshop_task_blocks from anon,authenticated;
grant select on public.workshop_material_readiness,public.workshop_task_blocks to authenticated;
create policy workshop_material_read on public.workshop_material_readiness for select to authenticated
  using(public.can_read_workshop_visit(job_id));
create policy workshop_task_read on public.workshop_task_blocks for select to authenticated
  using(public.can_read_workshop_visit(job_id));
create function public.workshop_person_availability(p_org uuid,p_user uuid,p_start timestamptz,p_end timestamptz)
returns text language plpgsql stable security definer set search_path='' as $$
declare a timestamp:=p_start at time zone 'America/Guayaquil'; b timestamp:=p_end at time zone 'America/Guayaquil';
  ex public.team_work_exceptions%rowtype; sh public.personnel_shift_patterns%rowtype;
  wh public.team_work_hours%rowtype; person uuid; n integer; wd integer:=extract(dow from a);
begin
  if p_start is null or p_end is null or p_end<=p_start or a::date<>b::date then return 'unavailable'; end if;
  select * into ex from public.team_work_exceptions where organization_id=p_org and work_date=a::date
    and (user_id=p_user or user_id is null) order by (user_id is not null) desc limit 1;
  if found then
    return case when ex.kind='open' and a::time>=ex.opens_at and b::time<=ex.closes_at then 'available' else 'unavailable' end;
  end if;
  select count(*),min(p.id::text)::uuid into n,person from public.personnel_records p
    join auth.users u on lower(trim(u.email))=lower(trim(p.email))
    where p.organization_id=p_org and u.id=p_user and nullif(trim(p.email),'') is not null and p.status='active';
  if n>1 then return 'unknown'; end if;
  if person is not null then
    if exists(select 1 from public.personnel_attendance t where t.organization_id=p_org and t.personnel_id=person
      and t.work_date=a::date and t.voided_at is null and t.status in ('permiso','vacaciones','falta')) then return 'unavailable'; end if;
    select * into sh from public.personnel_shift_patterns where organization_id=p_org and personnel_id=person and weekday=wd;
    if found then return case when sh.is_working_day and a::time>=sh.starts_at and b::time<=sh.ends_at then 'available' else 'unavailable' end; end if;
  end if;
  select * into wh from public.team_work_hours where organization_id=p_org and weekday=wd;
  if not found then return 'unknown'; end if;
  return case when wh.is_open and a::time>=wh.opens_at and b::time<=wh.closes_at then 'available' else 'unavailable' end;
end $$;
revoke all on function public.workshop_person_availability(uuid,uuid,timestamptz,timestamptz) from public,anon,authenticated;
create function public.set_workshop_material_ready(p_step uuid,p_quantity integer,p_expected timestamptz,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare s public.production_job_steps%rowtype; j public.production_jobs%rowtype; a text; actor uuid:=auth.uid(); n integer;
begin
  select * into s from public.production_job_steps where id=p_step for update;
  select * into j from public.production_jobs where id=s.job_id;
  select code into a from public.areas where id=s.area_id;
  if actor is null or s.id is null or not coalesce(app_private.has_visualcorp_access(j.organization_id,'workshop','edit',j.branch_id)
    and (app_private.can_coordinate_production(j.organization_id,j.branch_id,actor)
      or app_private.can_work_production_area(j.organization_id,j.branch_id,a,actor)),false) then
    raise exception 'Solo el área responsable o coordinación puede registrar material.' using errcode='42501'; end if;
  n:=public.workshop_piece_quantity(j.id);
  if p_quantity is null or p_quantity<0 or n is null or p_quantity>n or length(coalesce(p_note,''))>1000 then raise exception 'Cantidad o nota inválida.'; end if;
  insert into public.workshop_material_readiness(step_id,job_id,ready_quantity,expected_ready_at,note,updated_by)
    values(s.id,j.id,p_quantity,p_expected,coalesce(p_note,''),actor)
    on conflict(step_id) do update set ready_quantity=excluded.ready_quantity,expected_ready_at=excluded.expected_ready_at,
      note=excluded.note,updated_by=actor,updated_at=clock_timestamp();
  insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
    values(j.organization_id,j.id,s.id,'workshop_material_updated',jsonb_build_object('quantity',p_quantity,'expected_ready_at',p_expected,'note',p_note),actor);
end $$;
revoke all on function public.set_workshop_material_ready(uuid,integer,timestamptz,text) from public,anon;
grant execute on function public.set_workshop_material_ready(uuid,integer,timestamptz,text) to authenticated;
create function public.guard_workshop_visit_resources() returns trigger language plpgsql security definer set search_path='' as $$
declare j public.production_jobs%rowtype; u uuid; availability text;
begin
  if new.status in ('authorized','active') and old.status is distinct from new.status then
    select * into j from public.production_jobs where id=new.job_id;
    if j.status='needs_review' then raise exception 'El trabajo requiere revisión antes de salir.'; end if;
    foreach u in array new.assigned_users loop
      availability:=public.workshop_person_availability(j.organization_id,u,new.arrival_at,new.arrival_at+make_interval(mins=>new.estimated_minutes));
      if availability='unavailable' then raise exception 'Una persona está fuera de su jornada.'; end if;
      if exists(select 1 from public.workshop_task_blocks b where b.user_id=u and b.starts_at<new.arrival_at+make_interval(mins=>new.estimated_minutes)
        and new.arrival_at<b.ends_at) then raise exception 'Una persona tiene una tarea programada en ese horario.'; end if;
    end loop;
    if new.status='active' and exists(
      select 1 from public.production_job_steps s left join public.workshop_material_readiness r on r.step_id=s.id
      where s.job_id=j.id and s.step_key not in ('intake','review','site_visit','install')
        and s.status not in ('completed','cancelled') and coalesce(r.ready_quantity,0)<new.quantity
    ) then raise exception 'Falta material listo en una o más áreas para esta visita.'; end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_workshop_visit_resources() from public,anon,authenticated;
create trigger workshop_visit_resources before update on public.workshop_visits for each row execute function public.guard_workshop_visit_resources();
create function public.schedule_workshop_task(p_step uuid,p_expected timestamptz,p_start timestamptz,p_minutes integer,
 p_user uuid,p_fixed boolean,p_note text,p_apply boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s public.production_job_steps%rowtype; j public.production_jobs%rowtype; a text; actor uuid:=auth.uid();
  finish timestamptz; conflicts jsonb:='[]'; availability text;
begin
  select * into s from public.production_job_steps where id=p_step for update;
  select * into j from public.production_jobs where id=s.job_id;
  select code into a from public.areas where id=s.area_id;
  if actor is null or s.id is null or not coalesce(app_private.has_visualcorp_access(j.organization_id,'workshop','edit',j.branch_id)
    and (app_private.can_coordinate_production(j.organization_id,j.branch_id,actor)
      or app_private.can_work_production_area(j.organization_id,j.branch_id,a,actor)),false) then
    raise exception 'Sin permiso para programar esta etapa.' using errcode='42501'; end if;
  if s.updated_at is distinct from p_expected or s.status not in ('waiting','ready','blocked') then
    raise exception 'La etapa cambió o ya está iniciada.' using errcode='40001'; end if;
  if p_start is null or p_minutes is null or p_minutes not between 1 and 10080 or length(coalesce(p_note,''))>1000 then
    raise exception 'Horario inválido.'; end if;
  finish:=p_start+make_interval(mins=>p_minutes);
  if p_user is not null then
    if not exists(select 1 from public.organization_memberships m where m.organization_id=j.organization_id and m.user_id=p_user and m.active
      and (m.branch_id is null or m.branch_id=j.branch_id)) then raise exception 'Personal sin acceso a la sucursal.'; end if;
    if not app_private.can_work_production_area(j.organization_id,j.branch_id,a,p_user) then
      raise exception 'El responsable debe pertenecer al área de la etapa.'; end if;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_user::text,0));
    availability:=public.workshop_person_availability(j.organization_id,p_user,p_start,finish);
    if availability<>'available' then conflicts:=conflicts||jsonb_build_array('Jornada: '||availability); end if;
    if exists(select 1 from public.workshop_task_blocks b where b.user_id=p_user and b.step_id<>s.id and b.starts_at<finish and p_start<b.ends_at)
      or exists(select 1 from public.workshop_visits v where p_user=any(v.assigned_users) and v.status in ('authorized','active')
        and v.arrival_at<finish and p_start<v.arrival_at+make_interval(mins=>v.estimated_minutes)) then
      conflicts:=conflicts||jsonb_build_array('Personal ocupado'); end if;
  end if;
  if exists(select 1 from public.production_job_step_dependencies d join public.production_job_steps prev on prev.id=d.prerequisite_step_id
    left join public.workshop_task_blocks b on b.step_id=prev.id
    where d.step_id=s.id and prev.status<>'completed' and b.step_id is null) then
    conflicts:=conflicts||jsonb_build_array('Una etapa anterior aún no tiene horario'); end if;
  if exists(select 1 from public.production_job_step_dependencies d join public.workshop_task_blocks b on b.step_id=d.prerequisite_step_id
    where d.step_id=s.id and b.ends_at>p_start) then conflicts:=conflicts||jsonb_build_array('Una etapa anterior termina después del inicio'); end if;
  if exists(select 1 from public.production_job_step_dependencies d join public.workshop_task_blocks b on b.step_id=d.step_id
    where d.prerequisite_step_id=s.id and b.starts_at<finish) then conflicts:=conflicts||jsonb_build_array('Una etapa dependiente comienza antes del fin'); end if;
  if not p_apply then return jsonb_build_object('conflicts',conflicts,'end',finish); end if;
  if jsonb_array_length(conflicts)>0 then raise exception 'Hay conflictos de horario. Revisa la propuesta.'; end if;
  insert into public.workshop_task_blocks(step_id,job_id,user_id,starts_at,ends_at,fixed,updated_by)
    values(s.id,j.id,p_user,p_start,finish,coalesce(p_fixed,false),actor)
    on conflict(step_id) do update set user_id=excluded.user_id,starts_at=excluded.starts_at,ends_at=excluded.ends_at,
      fixed=excluded.fixed,updated_by=actor,updated_at=clock_timestamp();
  update public.production_job_steps set assigned_to=p_user,updated_at=clock_timestamp() where id=s.id;
  insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
    values(j.organization_id,j.id,s.id,'workshop_task_scheduled',jsonb_build_object('start',p_start,'end',finish,'user_id',p_user,'note',p_note),actor);
  return jsonb_build_object('conflicts',conflicts,'end',finish);
end $$;
revoke all on function public.schedule_workshop_task(uuid,timestamptz,timestamptz,integer,uuid,boolean,text,boolean) from public,anon;
grant execute on function public.schedule_workshop_task(uuid,timestamptz,timestamptz,integer,uuid,boolean,text,boolean) to authenticated;

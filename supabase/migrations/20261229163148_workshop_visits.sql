create table public.workshop_visits (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  job_id uuid not null references public.production_jobs(id),
  quantity numeric(14,3) not null check(quantity>0),
  arrival_at timestamptz,
  estimated_minutes integer not null default 60 check(estimated_minutes between 1 and 10080),
  status text not null default 'draft' check(status in ('draft','authorized','active','completed','cancelled')),
  personnel_validated boolean not null default false,
  equipment_validated boolean not null default false,
  access_validated boolean not null default false,
  validated_by uuid references auth.users(id),
  authorized_by uuid references auth.users(id),
  client_accepted boolean not null default false,
  assigned_users uuid[] not null default '{}',
  note text not null default '',
  updated_at timestamptz not null default now()
);
create index workshop_visits_job_idx on public.workshop_visits(job_id);
alter table public.workshop_visits enable row level security;
create function public.can_read_workshop_visit(p_job uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.production_jobs j where j.id=p_job and auth.uid() is not null
    and (app_private.has_visualcorp_access(j.organization_id,'workshop','view',j.branch_id)
      or (j.advisor_id=auth.uid() and app_private.has_visualcorp_access(j.organization_id,'sales','view',j.branch_id))));
$$;
revoke all on function public.can_read_workshop_visit(uuid) from public,anon;
grant execute on function public.can_read_workshop_visit(uuid) to authenticated;
create policy workshop_visits_read on public.workshop_visits for select to authenticated
  using (public.can_read_workshop_visit(job_id));
revoke all on public.workshop_visits from anon,authenticated;
grant select on public.workshop_visits to authenticated;

create function public.manage_workshop_visit(
  p_job uuid,p_visit uuid,p_expected timestamptz,p_action text,p_quantity numeric,
  p_arrival timestamptz,p_users uuid[],p_note text,p_accepted boolean,p_minutes integer
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  j public.production_jobs%rowtype;
  v public.workshop_visits%rowtype;
  actor uuid:=(select auth.uid());
  coord boolean; advisor boolean; workshop boolean; area_editor boolean;
  total numeric; used numeric; ev bigint; result uuid; person uuid;
begin
  if actor is null then raise exception 'Inicia sesión.' using errcode='42501'; end if;
  select * into j from public.production_jobs where id=p_job for update;
  if not found or j.status='cancelled' then raise exception 'Trabajo no disponible.'; end if;
  coord:=app_private.can_coordinate_production(j.organization_id,j.branch_id,actor);
  advisor:=coalesce(j.advisor_id=actor and app_private.has_visualcorp_access(j.organization_id,'sales','edit',j.branch_id),false);
  workshop:=app_private.has_visualcorp_access(j.organization_id,'workshop','edit',j.branch_id)
    and app_private.can_work_production_area(j.organization_id,j.branch_id,'TAL',actor);
  area_editor:=app_private.has_visualcorp_access(j.organization_id,'workshop','edit',j.branch_id)
    and exists(select 1 from public.production_job_steps s join public.areas a on a.id=s.area_id
      where s.job_id=j.id and app_private.can_work_production_area(j.organization_id,j.branch_id,a.code,actor));
  if not (coord or advisor or workshop or area_editor) then raise exception 'Sin permiso para modificar la visita.' using errcode='42501'; end if;
  if length(coalesce(p_note,''))>1000 then raise exception 'La nota es demasiado larga.'; end if;
  if p_visit is not null then
    select * into v from public.workshop_visits where id=p_visit and job_id=j.id for update;
    if not found then raise exception 'Visita no encontrada.'; end if;
    if v.updated_at is distinct from p_expected then raise exception 'La visita cambió. Recarga antes de guardar.' using errcode='40001'; end if;
  end if;
  if p_action='schedule' then
    if p_minutes is null or p_minutes not between 1 and 10080 then raise exception 'Duración inválida.'; end if;
    if coalesce(p_accepted,false) and not (coord or advisor) then
      raise exception 'Solo asesoría responsable o coordinación registra aceptación.' using errcode='42501';
    end if;
    if v.status in ('active','completed','cancelled') then raise exception 'La visita está cerrada o en curso.'; end if;
    select quantity into total from public.sale_lines where id=j.sale_line_id and sale_id=j.sale_id;
    select coalesce(sum(quantity),0) into used from public.workshop_visits where job_id=j.id and status<>'cancelled' and id is distinct from p_visit;
    if p_quantity is null or p_quantity<=0 or used+p_quantity>coalesce(total,0) then raise exception 'La cantidad supera las unidades disponibles.'; end if;
    if exists(select 1 from unnest(coalesce(p_users,'{}')) u where not exists (
      select 1 from public.organization_memberships m where m.organization_id=j.organization_id and m.user_id=u and m.active
        and (m.branch_id is null or m.branch_id=j.branch_id))) then raise exception 'Hay personal sin acceso a la sucursal.'; end if;
    if p_visit is null then
      insert into public.workshop_visits(organization_id,job_id,quantity,arrival_at,assigned_users,note,client_accepted,estimated_minutes)
      values(j.organization_id,j.id,p_quantity,p_arrival,coalesce(p_users,'{}'),coalesce(p_note,''),coalesce(p_accepted,false),p_minutes) returning id into result;
    else
      update public.workshop_visits set quantity=p_quantity,arrival_at=p_arrival,assigned_users=coalesce(p_users,'{}'),
        note=coalesce(p_note,''),client_accepted=coalesce(p_accepted,false),estimated_minutes=p_minutes,status='draft',personnel_validated=false,equipment_validated=false,
        access_validated=false,validated_by=null,authorized_by=null,updated_at=clock_timestamp() where id=p_visit;
      result:=p_visit;
    end if;
  else
    if p_visit is null then raise exception 'Selecciona una visita.'; end if;
    result:=p_visit;
    if p_action='validate' then
      if not workshop or v.status<>'draft' then raise exception 'Taller debe validar una visita pendiente.' using errcode='42501'; end if;
      if cardinality(v.assigned_users)=0 or v.arrival_at is null then raise exception 'Asigna personal y fecha primero.'; end if;
      update public.workshop_visits set personnel_validated=true,equipment_validated=true,access_validated=true,
        validated_by=actor,updated_at=clock_timestamp() where id=result;
    elsif p_action='authorize' then
      if not (coord or advisor or area_editor) or v.status<>'draft' or not (v.personnel_validated and v.equipment_validated and v.access_validated)
        then raise exception 'Se requiere autorización y validación de Taller.' using errcode='42501'; end if;
      for person in select distinct unnest(v.assigned_users) order by 1 loop
        perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(person::text,0));
        if exists(select 1 from public.workshop_visits x where x.id<>v.id and x.status in ('authorized','active')
          and person=any(x.assigned_users) and x.arrival_at < v.arrival_at+make_interval(mins=>v.estimated_minutes)
          and v.arrival_at < x.arrival_at+make_interval(mins=>x.estimated_minutes)) then
          raise exception 'Una persona ya tiene una visita autorizada en ese horario.';
        end if;
      end loop;
      update public.workshop_visits set status='authorized',authorized_by=actor,updated_at=clock_timestamp() where id=result;
    elsif p_action='start' then
      if not (coord or workshop) or v.status<>'authorized' then raise exception 'Salida no autorizada.'; end if;
      update public.workshop_visits set status='active',updated_at=clock_timestamp() where id=result;
    elsif p_action='complete' then
      if not (coord or workshop) or v.status<>'active' then raise exception 'La visita debe estar en curso.'; end if;
      update public.workshop_visits set status='completed',updated_at=clock_timestamp() where id=result;
    elsif p_action='cancel' then
      if v.status in ('active','completed','cancelled') then raise exception 'La visita no se puede cancelar.'; end if;
      update public.workshop_visits set status='cancelled',updated_at=clock_timestamp() where id=result;
    else raise exception 'Acción desconocida.'; end if;
  end if;
  insert into public.production_job_events(organization_id,job_id,event_type,details,created_by)
  values(j.organization_id,j.id,'workshop_visit_'||p_action,jsonb_build_object('visit_id',result,'arrival_at',p_arrival,'note',p_note),actor)
  returning id into ev;
  if p_action in ('schedule','cancel') and j.advisor_id is not null then
    insert into public.production_notifications(organization_id,branch_id,job_id,event_id,recipient_user_id,notification_type,title,message)
    values(j.organization_id,j.branch_id,j.id,ev,j.advisor_id,'fulfillment_changed','Visita actualizada: '||left(j.title,120),
      'Revisa la fecha y comunica el cambio al cliente. '||left(coalesce(p_note,''),300))
    on conflict(event_id,recipient_user_id) do nothing;
  end if;
  return result;
end $$;
revoke all on function public.manage_workshop_visit(uuid,uuid,timestamptz,text,numeric,timestamptz,uuid[],text,boolean,integer) from public,anon;
grant execute on function public.manage_workshop_visit(uuid,uuid,timestamptz,text,numeric,timestamptz,uuid[],text,boolean,integer) to authenticated;

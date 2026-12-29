create table public.workshop_piece_counts (
  job_id uuid primary key references public.production_jobs(id), quantity integer not null check(quantity>0 and quantity<=1000000),
  recorded_by uuid not null references auth.users(id), updated_at timestamptz not null default now()
);
alter table public.workshop_piece_counts enable row level security;
revoke all on public.workshop_piece_counts from anon,authenticated;
create function public.workshop_piece_quantity(p_job uuid) returns integer
language plpgsql stable security definer set search_path='' as $$
declare n integer; raw text;
begin
  select quantity into n from public.workshop_piece_counts where job_id=p_job;
  if found then return n; end if;
  select specifications->>'piece_quantity' into raw from public.production_jobs where id=p_job;
  if raw ~ '^[0-9]{1,7}$' and raw::numeric between 1 and 1000000 then return raw::integer; end if;
  return null;
end $$;
revoke all on function public.workshop_piece_quantity(uuid) from public,anon,authenticated;
create function public.record_workshop_piece_count(p_job uuid,p_quantity integer) returns void
language plpgsql security definer set search_path='' as $$
declare j public.production_jobs%rowtype; actor uuid:=auth.uid();
begin
  select * into j from public.production_jobs where id=p_job for update;
  if not found or actor is null or not coalesce((app_private.can_coordinate_production(j.organization_id,j.branch_id,actor)
    or (j.advisor_id=actor and app_private.has_visualcorp_access(j.organization_id,'sales','edit',j.branch_id))),false) then
    raise exception 'Solo coordinación o la asesora responsable puede confirmar las piezas.' using errcode='42501'; end if;
  if p_quantity is null or p_quantity not between 1 and 1000000 then raise exception 'Cantidad inválida.'; end if;
  if public.workshop_piece_quantity(p_job) is not null then raise exception 'La cantidad ya está registrada. Revisa la ficha de venta.'; end if;
  insert into public.workshop_piece_counts(job_id,quantity,recorded_by) values(p_job,p_quantity,actor);
  insert into public.production_job_events(organization_id,job_id,event_type,details,created_by)
  values(j.organization_id,j.id,'workshop_piece_count_recorded',jsonb_build_object('quantity',p_quantity),actor);
end $$;
revoke all on function public.record_workshop_piece_count(uuid,integer) from public,anon;
grant execute on function public.record_workshop_piece_count(uuid,integer) to authenticated;
alter table public.workshop_visits add column site_height_m numeric check(site_height_m>0 and site_height_m<=1000),
  add column started_at timestamptz, add column completed_at timestamptz;
create function public.track_workshop_visit_times() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status='active' and old.status is distinct from new.status then new.started_at:=clock_timestamp(); end if;
  if new.status='completed' and old.status is distinct from new.status then new.completed_at:=clock_timestamp(); end if;
  return new;
end $$;
revoke all on function public.track_workshop_visit_times() from public,anon,authenticated;
create trigger workshop_visit_times before update on public.workshop_visits for each row execute function public.track_workshop_visit_times();
create or replace function public.manage_workshop_visit(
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
    total:=public.workshop_piece_quantity(j.id);
    select coalesce(sum(quantity),0) into used from public.workshop_visits where job_id=j.id and status<>'cancelled' and id is distinct from p_visit;
    if p_quantity is null or p_quantity<>trunc(p_quantity) or p_quantity<=0 or used+p_quantity>coalesce(total,0) then raise exception 'La cantidad supera las unidades disponibles.'; end if;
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
        if not coord and not app_private.can_work_production_area(j.organization_id,j.branch_id,'TAL',person)
          and not exists(select 1 from unnest(array['ASE','DIS','IMP','SUB','LAS','TAL']) as area(code)
            where app_private.can_work_production_area(j.organization_id,j.branch_id,area.code,person)
              and app_private.can_work_production_area(j.organization_id,j.branch_id,area.code,actor))
        then raise exception 'Coordinación o el área de origen debe aprobar el refuerzo.' using errcode='42501'; end if;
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
create or replace function public.workshop_visit_options(p_job uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare j public.production_jobs%rowtype; result jsonb;
begin
  select * into j from public.production_jobs where id=p_job;
  if not found or not public.can_read_workshop_visit(p_job) then raise exception 'Trabajo no disponible.' using errcode='42501'; end if;
  select jsonb_build_object('quantity',public.workshop_piece_quantity(j.id),
    'people',coalesce((select jsonb_agg(jsonb_build_object('id',x.user_id,'name',coalesce(p.full_name,'Personal')))
      from (select distinct m.user_id from public.organization_memberships m where m.organization_id=j.organization_id
        and m.active and (m.branch_id is null or m.branch_id=j.branch_id)) x
      left join public.profiles p on p.user_id=x.user_id),'[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.workshop_visit_options(uuid) from public,anon;
grant execute on function public.workshop_visit_options(uuid) to authenticated;

create or replace function public.review_workshop_visit(p_visit uuid,p_expected timestamptz,p_approve boolean,p_client_accepted boolean,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare v public.workshop_visits%rowtype; j public.production_jobs%rowtype; actor uuid:=auth.uid(); ev bigint;
begin
  select * into v from public.workshop_visits where id=p_visit for update;
  if not found then raise exception 'Visita no encontrada.'; end if;
  select * into j from public.production_jobs where id=v.job_id;
  if actor is null or not coalesce((app_private.can_coordinate_production(j.organization_id,j.branch_id,actor)
    or (j.advisor_id=actor and app_private.has_visualcorp_access(j.organization_id,'sales','edit',j.branch_id))),false) then
    raise exception 'Solo la asesora responsable o coordinación puede revisar el cambio.' using errcode='42501'; end if;
  if v.updated_at is distinct from p_expected or v.status<>'draft' or not v.agreement_review_required then
    raise exception 'La propuesta cambió. Recarga antes de revisar.' using errcode='40001'; end if;
  if length(coalesce(p_note,''))>1000 then raise exception 'Nota demasiado larga.'; end if;
  if p_approve then
    update public.workshop_visits set agreement_reviewed_by=actor,agreement_reviewed_at=clock_timestamp(),
      client_accepted=coalesce(p_client_accepted,false),updated_at=clock_timestamp() where id=v.id;
  else
    update public.workshop_visits set arrival_at=null,client_accepted=false,personnel_validated=false,
      equipment_validated=false,access_validated=false,validated_by=null,authorized_by=null,updated_at=clock_timestamp()
      where id=v.id;
  end if;
  insert into public.production_job_events(organization_id,job_id,event_type,details,created_by)
  values(j.organization_id,j.id,case when p_approve then 'workshop_change_approved' else 'workshop_change_rejected' end,
    jsonb_build_object('visit_id',v.id,'arrival_at',v.arrival_at,'client_accepted',coalesce(p_client_accepted,false),'note',left(coalesce(p_note,''),1000)),actor)
    returning id into ev;
  if j.advisor_id is not null and j.advisor_id<>actor then
    insert into public.production_notifications(organization_id,branch_id,job_id,event_id,recipient_user_id,notification_type,title,message)
    values(j.organization_id,j.branch_id,j.id,ev,j.advisor_id,'fulfillment_changed','Cambio de visita revisado',
      case when p_approve then 'El cambio fue autorizado. Comunica la actualización al cliente.' else 'La propuesta fue rechazada. Programa una nueva fecha.' end);
  end if;
end $$;
revoke all on function public.review_workshop_visit(uuid,timestamptz,boolean,boolean,text) from public,anon;
grant execute on function public.review_workshop_visit(uuid,timestamptz,boolean,boolean,text) to authenticated;
create function public.save_workshop_visit_details(p_job uuid,p_visit uuid,p_expected timestamptz,p_quantity numeric,
 p_arrival timestamptz,p_users uuid[],p_note text,p_accepted boolean,p_minutes integer,p_height numeric)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if p_height is not null and (p_height<=0 or p_height>1000) then raise exception 'Altura de instalación inválida.'; end if;
  result:=public.manage_workshop_visit(p_job,p_visit,p_expected,'schedule',p_quantity,p_arrival,p_users,p_note,p_accepted,p_minutes);
  update public.workshop_visits set site_height_m=p_height where id=result;
  return result;
end $$;
revoke all on function public.save_workshop_visit_details(uuid,uuid,timestamptz,numeric,timestamptz,uuid[],text,boolean,integer,numeric) from public,anon;
grant execute on function public.save_workshop_visit_details(uuid,uuid,timestamptz,numeric,timestamptz,uuid[],text,boolean,integer,numeric) to authenticated;
create function public.workshop_duration_hint(p_job uuid,p_height numeric,p_quantity numeric)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare j public.production_jobs%rowtype; n integer; minutes numeric;
begin
  if not public.can_read_workshop_visit(p_job) then raise exception 'Sin acceso.' using errcode='42501'; end if;
  select * into j from public.production_jobs where id=p_job;
  if j.catalog_product_id is null or p_height is null or p_quantity is null then return null; end if;
  select count(*),percentile_cont(0.5) within group(order by extract(epoch from (v.completed_at-v.started_at))/60)
  into n,minutes from public.workshop_visits v join public.production_jobs x on x.id=v.job_id
  where x.organization_id=j.organization_id and x.catalog_product_id=j.catalog_product_id
    and x.specifications->'width_cm' is not distinct from j.specifications->'width_cm'
    and x.specifications->'height_cm' is not distinct from j.specifications->'height_cm'
    and v.site_height_m=p_height and v.quantity=p_quantity and v.status='completed'
    and v.completed_at>v.started_at;
  if n=0 then return null; end if;
  return jsonb_build_object('samples',n,'minutes',greatest(1,round(minutes)));
end $$;
revoke all on function public.workshop_duration_hint(uuid,numeric,numeric) from public,anon;
grant execute on function public.workshop_duration_hint(uuid,numeric,numeric) to authenticated;

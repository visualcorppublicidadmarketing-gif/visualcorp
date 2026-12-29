alter table public.workshop_routes drop constraint workshop_routes_status_check;
alter table public.workshop_routes add constraint workshop_routes_status_check check(status in ('draft','confirmed','active','completed'));
create table public.workshop_route_events (
  id bigint generated always as identity primary key, route_id uuid not null references public.workshop_routes(id),
  organization_id uuid not null references public.organizations(id), branch_id uuid not null references public.branches(id),
  action text not null, details jsonb not null, actor_id uuid not null references auth.users(id), created_at timestamptz not null default now()
);
alter table public.workshop_route_events enable row level security;
revoke all on public.workshop_route_events from anon,authenticated;
grant select on public.workshop_route_events to authenticated;
create policy workshop_route_event_read on public.workshop_route_events for select to authenticated
  using(public.can_read_workshop_route(organization_id,branch_id));
create or replace function public.invalidate_workshop_route() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status in ('draft','cancelled') and (new.updated_at is distinct from old.updated_at) then
    update public.workshop_routes r set status='draft',updated_at=clock_timestamp()
      where r.status in ('confirmed','active') and exists(select 1 from jsonb_array_elements(r.stops) s where s->>'visit_id'=new.id::text);
  end if;
  return new;
end $$;
create function public.workshop_route_action(p_route uuid,p_expected timestamptz,p_action text,p_visit uuid,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare r public.workshop_routes%rowtype; v public.workshop_visits%rowtype; j public.production_jobs%rowtype;
 actor uuid:=auth.uid(); item jsonb; remaining jsonb:='[]'; recipient uuid; ev bigint;
begin
  select * into r from public.workshop_routes where id=p_route for update;
  if not found or actor is null or not coalesce(app_private.can_coordinate_production(r.organization_id,r.branch_id,actor)
    or (app_private.has_visualcorp_access(r.organization_id,'workshop','edit',r.branch_id)
      and app_private.can_work_production_area(r.organization_id,r.branch_id,'TAL',actor)),false) then
    raise exception 'Sin permiso para gestionar esta salida.' using errcode='42501'; end if;
  if r.updated_at is distinct from p_expected then raise exception 'La ruta cambió. Recarga.' using errcode='40001'; end if;
  if length(coalesce(p_note,''))>1000 then raise exception 'Nota demasiado larga.'; end if;
  if p_action='start' then
    if r.status<>'confirmed' then raise exception 'La ruta no está confirmada.'; end if;
    if exists(select 1 from jsonb_array_elements(r.stops) s join public.workshop_visits x on x.id=(s->>'visit_id')::uuid where x.status<>'authorized') then
      raise exception 'Una visita ya no está autorizada.'; end if;
    update public.workshop_routes set status='active',updated_at=clock_timestamp() where id=r.id;
  elsif p_action='cancel_stop' then
    if r.status not in ('confirmed','active') or nullif(trim(p_note),'') is null then raise exception 'Indica el motivo de cancelación de una salida activa.'; end if;
    if not exists(select 1 from jsonb_array_elements(r.stops) s where s->>'visit_id'=p_visit::text) then raise exception 'La parada no pertenece a la ruta.'; end if;
    select * into v from public.workshop_visits where id=p_visit for update;
    select * into j from public.production_jobs where id=v.job_id;
    if v.status not in ('draft','authorized') then raise exception 'La visita ya está iniciada o cerrada.'; end if;
    update public.workshop_visits set status='cancelled',updated_at=clock_timestamp() where id=v.id;
    for item in select value from jsonb_array_elements(r.stops) loop
      if (item->>'visit_id')::uuid<>p_visit and exists(select 1 from public.workshop_visits x
        where x.id=(item->>'visit_id')::uuid and x.status in ('draft','authorized')) then
        remaining:=remaining||jsonb_build_array(item-'travel_minutes'); end if;
    end loop;
    update public.workshop_routes set stops=remaining,status=case when jsonb_array_length(remaining)=0 then 'completed' else 'draft' end,
      updated_at=clock_timestamp() where id=r.id;
    insert into public.production_job_events(organization_id,job_id,event_type,details,created_by)
      values(j.organization_id,j.id,'workshop_route_stop_cancelled',jsonb_build_object('route_id',r.id,'visit_id',v.id,'note',p_note),actor) returning id into ev;
    for recipient in
      select distinct unnest(array_append(v.assigned_users,j.advisor_id))
      union select distinct unnest(x.assigned_users) from jsonb_array_elements(r.stops) z
        join public.workshop_visits x on x.id=(z->>'visit_id')::uuid
    loop
      if recipient is not null then
        insert into public.production_notifications(organization_id,branch_id,job_id,event_id,recipient_user_id,notification_type,title,message)
        values(j.organization_id,j.branch_id,j.id,ev,recipient,'fulfillment_changed','Parada cancelada',
          'Revisa la ruta y comunica el cambio al equipo. '||left(p_note,250)) on conflict(event_id,recipient_user_id) do nothing;
      end if;
    end loop;
  elsif p_action='complete' then
    if r.status<>'active' or exists(select 1 from jsonb_array_elements(r.stops) s join public.workshop_visits x
      on x.id=(s->>'visit_id')::uuid where x.status not in ('completed','cancelled')) then raise exception 'Aún hay visitas pendientes.'; end if;
    update public.workshop_routes set status='completed',updated_at=clock_timestamp() where id=r.id;
  else raise exception 'Acción inválida.'; end if;
  insert into public.workshop_route_events(route_id,organization_id,branch_id,action,details,actor_id)
    values(r.id,r.organization_id,r.branch_id,p_action,jsonb_build_object('visit_id',p_visit,'note',p_note,'previous_stops',r.stops),actor);
end $$;
revoke all on function public.workshop_route_action(uuid,timestamptz,text,uuid,text) from public,anon;
grant execute on function public.workshop_route_action(uuid,timestamptz,text,uuid,text) to authenticated;
create function public.guard_workshop_install_complete() returns trigger
language plpgsql security definer set search_path='' as $$
declare total integer; done numeric;
begin
  if new.step_key='install' and new.status='completed' and old.status<>'completed' then
    total:=public.workshop_piece_quantity(new.job_id);
    select coalesce(sum(quantity),0) into done from public.workshop_visits where job_id=new.job_id and status='completed';
    if total is null or done<total then raise exception 'Completa las visitas de todas las piezas antes de cerrar la instalación.'; end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_workshop_install_complete() from public,anon,authenticated;
create trigger workshop_install_completion_guard before update on public.production_job_steps
for each row execute function public.guard_workshop_install_complete();
create function app_private.finalize_workshop_install(p_job uuid) returns void
language plpgsql security definer set search_path='' as $$
declare total integer; done numeric; s public.production_job_steps%rowtype; org uuid; actor uuid:=auth.uid();
begin
  total:=public.workshop_piece_quantity(p_job);
  select coalesce(sum(quantity),0) into done from public.workshop_visits where job_id=p_job and status='completed';
  if total is null or done<total or actor is null then return; end if;
  select * into s from public.production_job_steps where job_id=p_job and step_key='install' for update;
  if not found or s.status not in ('ready','in_progress') or not app_private.production_step_gate_open(s.id) then return; end if;
  update public.production_job_steps set status='completed',started_at=coalesce(started_at,now()),completed_at=now(),updated_at=now() where id=s.id;
  select organization_id into org from public.production_jobs where id=p_job;
  insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
    values(org,p_job,s.id,'workshop_install_completed',jsonb_build_object('quantity',done),actor);
  perform app_private.refresh_production_job_readiness(p_job);
  if not exists(select 1 from public.production_job_steps where job_id=p_job and status<>'completed') then
    update public.production_jobs set status='completed',updated_at=now() where id=p_job;
  end if;
end $$;
revoke all on function app_private.finalize_workshop_install(uuid) from public,anon,authenticated;
create function public.finish_workshop_install_trigger() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='completed' and old.status is distinct from new.status then
    if tg_table_name='workshop_visits' then perform app_private.finalize_workshop_install(new.job_id);
    elsif new.step_key<>'install' then perform app_private.finalize_workshop_install(new.job_id); end if;
  end if;
  return new;
end $$;
revoke all on function public.finish_workshop_install_trigger() from public,anon,authenticated;
create trigger workshop_visit_finished after update on public.workshop_visits for each row execute function public.finish_workshop_install_trigger();
create trigger workshop_step_finished after update on public.production_job_steps for each row execute function public.finish_workshop_install_trigger();
create function public.guard_workshop_route_destination() returns trigger language plpgsql set search_path='' as $$
begin
  if new.status='confirmed' and new.destination is not null and
    (coalesce(new.destination->>'travel_minutes','') !~ '^[0-9]{1,5}$'
      or case when coalesce(new.destination->>'travel_minutes','') ~ '^[0-9]{1,5}$'
        then (new.destination->>'travel_minutes')::integer>10080 else true end) then
    raise exception 'Indica el tiempo de regreso o destino final.'; end if;
  return new;
end $$;
revoke all on function public.guard_workshop_route_destination() from public,anon,authenticated;
create trigger workshop_route_destination before insert or update on public.workshop_routes
for each row execute function public.guard_workshop_route_destination();
create or replace function app_private.ensure_workshop_install_step(p_job uuid) returns void
language plpgsql security definer set search_path='' as $$
declare j public.production_jobs%rowtype; area uuid; step uuid; seq integer;
begin
  select * into j from public.production_jobs where id=p_job;
  if not coalesce((j.specifications->>'installation_required')::boolean,false)
    and not exists(select 1 from public.sale_fulfillment_details where sale_id=j.sale_id and installation_required) then return; end if;
  select id into step from public.production_job_steps where job_id=p_job and step_key='install';
  if step is not null then
    insert into public.production_job_step_dependencies(organization_id,job_id,step_id,prerequisite_step_id)
      select j.organization_id,p_job,step,s.id from public.production_job_steps s
      where s.job_id=p_job and s.step_order<(select step_order from public.production_job_steps where id=step)
      on conflict(step_id,prerequisite_step_id) do nothing;
    return;
  end if;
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

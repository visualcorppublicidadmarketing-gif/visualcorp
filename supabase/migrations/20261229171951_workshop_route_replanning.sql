alter table public.workshop_routes drop constraint workshop_routes_status_check;
alter table public.workshop_routes add constraint workshop_routes_status_check check(status in ('draft','confirmed','active','awaiting','completed'));
alter table public.workshop_routes add column leader_id uuid references auth.users(id);
create or replace function public.workshop_route_action(p_route uuid,p_expected timestamptz,p_action text,p_visit uuid,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare r public.workshop_routes%rowtype; v public.workshop_visits%rowtype; j public.production_jobs%rowtype;
 actor uuid:=auth.uid(); item jsonb; remaining jsonb:='[]'; recipient uuid; ev bigint;
begin
  select * into r from public.workshop_routes where id=p_route for update;
  if not found or actor is null or not coalesce(app_private.can_coordinate_production(r.organization_id,r.branch_id,actor)
    or (app_private.has_visualcorp_access(r.organization_id,'workshop','edit',r.branch_id)
      and app_private.can_work_production_area(r.organization_id,r.branch_id,'TAL',actor)),false) then
    raise exception 'Sin permiso para gestionar esta salida.' using errcode='42501'; end if;
  if p_action='cancel_stop' and exists(select 1 from public.workshop_route_events e where e.route_id=r.id and e.action='cancel_stop'
    and e.details->>'visit_id'=p_visit::text) then return; end if;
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
    update public.workshop_routes set stops=remaining,status=case when jsonb_array_length(remaining)=0 then 'completed' when r.status='active' then 'awaiting' else 'draft' end,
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

create function public.can_manage_workshop_route(p_route uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.workshop_routes r where r.id=p_route and auth.uid() is not null
    and (app_private.can_coordinate_production(r.organization_id,r.branch_id,auth.uid())
      or (app_private.has_visualcorp_access(r.organization_id,'workshop','edit',r.branch_id)
        and (app_private.can_work_production_area(r.organization_id,r.branch_id,'TAL',auth.uid()) or exists(
          select 1 from jsonb_array_elements(r.stops) x join public.workshop_visits v on v.id=(x->>'visit_id')::uuid
          join public.production_job_steps s on s.job_id=v.job_id join public.areas a on a.id=s.area_id
          where app_private.can_work_production_area(r.organization_id,r.branch_id,a.code,auth.uid()))))));
$$;
revoke all on function public.can_manage_workshop_route(uuid) from public,anon;
grant execute on function public.can_manage_workshop_route(uuid) to authenticated;

create function public.set_workshop_route_leader(p_route uuid,p_expected timestamptz,p_leader uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r public.workshop_routes%rowtype;
begin
  select * into r from public.workshop_routes where id=p_route for update;
  if not found or not coalesce(public.can_manage_workshop_route(p_route),false) then
    raise exception 'Sin permiso para asignar la jefatura.' using errcode='42501'; end if;
  if r.updated_at is distinct from p_expected or r.status not in ('confirmed','active','awaiting') then
    raise exception 'La ruta cambió. Recarga.' using errcode='40001'; end if;
  if p_leader is not null and not exists(select 1 from jsonb_array_elements(r.stops) x
    join public.workshop_visits v on v.id=(x->>'visit_id')::uuid where p_leader=any(v.assigned_users)) then
    raise exception 'La persona debe estar asignada a una visita de la ruta.'; end if;
  update public.workshop_routes set leader_id=p_leader,updated_at=clock_timestamp() where id=r.id;
  insert into public.workshop_route_events(route_id,organization_id,branch_id,action,details,actor_id)
    values(r.id,r.organization_id,r.branch_id,'leader',jsonb_build_object('leader_id',p_leader),auth.uid());
end $$;
revoke all on function public.set_workshop_route_leader(uuid,timestamptz,uuid) from public,anon;
grant execute on function public.set_workshop_route_leader(uuid,timestamptz,uuid) to authenticated;

create function public.resume_workshop_route(p_route uuid,p_expected timestamptz,p_stops jsonb,p_return_minutes integer)
returns void language plpgsql security definer set search_path='' as $$
declare r public.workshop_routes%rowtype; v public.workshop_visits%rowtype; j public.production_jobs%rowtype;
  actor uuid:=auth.uid(); item jsonb; old_ids uuid[]; new_ids uuid[]:='{}'; vid uuid; travel integer;
  prev_end timestamptz:=clock_timestamp(); ev bigint; recipient uuid;
begin
  select * into r from public.workshop_routes where id=p_route for update;
  if not found or actor is null or not coalesce(public.can_manage_workshop_route(p_route) or r.leader_id=actor,false) then
    raise exception 'Sin permiso para reanudar la ruta.' using errcode='42501'; end if;
  if r.status<>'awaiting' or r.updated_at is distinct from p_expected or jsonb_typeof(p_stops) is distinct from 'array' then
    raise exception 'La ruta cambió o ya no espera instrucciones.' using errcode='40001'; end if;
  select array_agg((x->>'visit_id')::uuid) into old_ids from jsonb_array_elements(r.stops) x;
  if coalesce(cardinality(old_ids),0)=0 or jsonb_array_length(p_stops)<>cardinality(old_ids) then
    raise exception 'Conserva todas las paradas pendientes.'; end if;
  if r.destination is not null and (p_return_minutes is null or p_return_minutes not between 0 and 10080) then
    raise exception 'Indica el traslado al destino final.'; end if;
  for item in select value from jsonb_array_elements(p_stops) loop
    vid:=(item->>'visit_id')::uuid; travel:=(item->>'travel_minutes')::integer;
    if vid is null or not vid=any(old_ids) or vid=any(new_ids) or travel is null or travel not between 0 and 10080 then
      raise exception 'Parada o traslado inválido.'; end if;
    new_ids:=array_append(new_ids,vid);
    select * into v from public.workshop_visits where id=vid for update;
    select * into j from public.production_jobs where id=v.job_id;
    if v.id is null or j.organization_id<>r.organization_id or j.branch_id<>r.branch_id or v.status<>'authorized'
      or not v.personnel_validated or not v.equipment_validated or not v.access_validated
      or v.agreement_review_required or v.arrival_at is null or cardinality(v.assigned_users)=0 or j.status='needs_review' then
      raise exception 'Una parada ya no tiene validación vigente.'; end if;
    if exists(select 1 from public.production_job_steps s left join public.workshop_material_readiness m on m.step_id=s.id
      where s.job_id=j.id and s.step_key not in ('intake','review','site_visit','install')
        and s.status not in ('completed','cancelled') and coalesce(m.ready_quantity,0)<v.quantity) then
      raise exception 'Falta material listo para una parada.'; end if;
    if prev_end+make_interval(mins=>travel)>v.arrival_at then
      raise exception 'Una parada no permite llegar a la hora autorizada. Revisa con Coordinación.'; end if;
    prev_end:=v.arrival_at+make_interval(mins=>v.estimated_minutes);
  end loop;
  update public.workshop_routes set stops=p_stops,status='active',
    destination=case when destination is null then null else destination||jsonb_build_object('travel_minutes',p_return_minutes) end,
    updated_at=clock_timestamp() where id=r.id;
  insert into public.workshop_route_events(route_id,organization_id,branch_id,action,details,actor_id)
    values(r.id,r.organization_id,r.branch_id,'resume',jsonb_build_object('stops',p_stops,'previous_stops',r.stops),actor);
  for item in select value from jsonb_array_elements(p_stops) loop
    select * into v from public.workshop_visits where id=(item->>'visit_id')::uuid;
    select * into j from public.production_jobs where id=v.job_id;
    insert into public.production_job_events(organization_id,job_id,event_type,details,created_by)
      values(j.organization_id,j.id,'workshop_route_resumed',jsonb_build_object('route_id',r.id,'visit_id',v.id),actor) returning id into ev;
    for recipient in select distinct unnest(array_append(v.assigned_users,j.advisor_id)) loop
      if recipient is not null then
        insert into public.production_notifications(organization_id,branch_id,job_id,event_id,recipient_user_id,notification_type,title,message)
          values(j.organization_id,j.branch_id,j.id,ev,recipient,'fulfillment_changed','Ruta actualizada: '||left(r.name,100),
            'Revisa la siguiente parada de la salida.') on conflict(event_id,recipient_user_id) do nothing;
      end if;
    end loop;
  end loop;
end $$;
revoke all on function public.resume_workshop_route(uuid,timestamptz,jsonb,integer) from public,anon;
grant execute on function public.resume_workshop_route(uuid,timestamptz,jsonb,integer) to authenticated;

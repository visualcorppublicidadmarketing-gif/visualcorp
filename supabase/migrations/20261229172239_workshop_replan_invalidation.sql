create or replace function public.workshop_route_action(p_route uuid,p_expected timestamptz,p_action text,p_visit uuid,p_note text)
returns void language plpgsql security definer set search_path='' as $$
declare r public.workshop_routes%rowtype; v public.workshop_visits%rowtype; j public.production_jobs%rowtype;
 actor uuid:=auth.uid(); item jsonb; remaining jsonb:='[]'; recipient uuid; ev bigint;
begin
  select * into r from public.workshop_routes where id=p_route for update;
  if not found or actor is null or not coalesce(public.can_manage_workshop_route(p_route),false) then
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
    if r.status<>'active' then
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
    end if;
  elsif p_action='complete' then
    if r.status<>'active' or exists(select 1 from jsonb_array_elements(r.stops) s join public.workshop_visits x
      on x.id=(s->>'visit_id')::uuid where x.status not in ('completed','cancelled')) then raise exception 'Aún hay visitas pendientes.'; end if;
    update public.workshop_routes set status='completed',updated_at=clock_timestamp() where id=r.id;
  else raise exception 'Acción inválida.'; end if;
  insert into public.workshop_route_events(route_id,organization_id,branch_id,action,details,actor_id)
    values(r.id,r.organization_id,r.branch_id,p_action,jsonb_build_object('visit_id',p_visit,'note',p_note,'previous_stops',r.stops),actor);
end $$;

create or replace function public.invalidate_workshop_route() returns trigger
language plpgsql security definer set search_path='' as $$
declare r public.workshop_routes%rowtype; remaining jsonb; item jsonb; j public.production_jobs%rowtype;
  v public.workshop_visits%rowtype; actor uuid:=auth.uid(); recipient uuid; ev bigint;
begin
  if new.status not in ('draft','cancelled') or new.updated_at is not distinct from old.updated_at then return new; end if;
  for r in select * from public.workshop_routes x where x.status in ('confirmed','active','awaiting')
    and exists(select 1 from jsonb_array_elements(x.stops) s where s->>'visit_id'=new.id::text) for update loop
    remaining:='[]';
    for item in select value from jsonb_array_elements(r.stops) loop
      if new.status='cancelled' and item->>'visit_id'=new.id::text then continue; end if;
      remaining:=remaining||jsonb_build_array(item-'travel_minutes');
    end loop;
    update public.workshop_routes set stops=remaining,
      status=case when jsonb_array_length(remaining)=0 then 'completed' when r.status in ('active','awaiting') then 'awaiting' else 'draft' end,
      updated_at=clock_timestamp() where id=r.id;
    if r.status in ('active','awaiting') and actor is not null then
      select * into j from public.production_jobs where id=new.job_id;
      insert into public.production_job_events(organization_id,job_id,event_type,details,created_by)
        values(j.organization_id,j.id,'workshop_route_review',jsonb_build_object('route_id',r.id,'visit_id',new.id),actor) returning id into ev;
      for recipient in select distinct unnest(array_append(new.assigned_users,j.advisor_id))
        union select distinct unnest(x.assigned_users) from jsonb_array_elements(r.stops) z
          join public.workshop_visits x on x.id=(z->>'visit_id')::uuid loop
        if recipient is not null then
          insert into public.production_notifications(organization_id,branch_id,job_id,event_id,recipient_user_id,notification_type,title,message)
            values(j.organization_id,j.branch_id,j.id,ev,recipient,'fulfillment_changed','Ruta pendiente de revisión',
              'Revisa la salida y la siguiente parada en Cartelera.') on conflict(event_id,recipient_user_id) do nothing;
        end if;
      end loop;
    end if;
  end loop;
  return new;
end $$;

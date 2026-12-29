create function public.workshop_replan_inbox()
returns table(id uuid,name text,updated_at timestamptz,destination jsonb,priority text,stops jsonb)
language sql stable security definer set search_path='' as $$
  select r.id,r.name,r.updated_at,r.destination,r.priority,
    (select jsonb_agg(jsonb_build_object('visit_id',v.id,'job_id',j.id,'client',j.customer_name,'code',j.sale_code,
      'arrival_at',v.arrival_at,'minutes',v.estimated_minutes,'lat',f.installation_latitude,'lng',f.installation_longitude,
      'travel_minutes',x.value->'travel_minutes') order by x.ordinality)
      from jsonb_array_elements(r.stops) with ordinality x
      join public.workshop_visits v on v.id=(x.value->>'visit_id')::uuid
      join public.production_jobs j on j.id=v.job_id
      left join public.sale_fulfillment_details f on f.sale_id=j.sale_id)
  from public.workshop_routes r where auth.uid() is not null and r.status='awaiting'
    and (public.can_manage_workshop_route(r.id) or r.leader_id=auth.uid())
  order by r.updated_at desc limit 100;
$$;
revoke all on function public.workshop_replan_inbox() from public,anon;
grant execute on function public.workshop_replan_inbox() to authenticated;

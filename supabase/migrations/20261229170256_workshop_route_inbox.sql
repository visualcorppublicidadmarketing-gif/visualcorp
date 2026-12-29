create function public.my_workshop_route_inbox()
returns table(id uuid,name text,departure_at timestamptz,updated_at timestamptz,status text,acknowledged boolean)
language sql stable security definer set search_path='' as $$
  select r.id,r.name,r.departure_at,r.updated_at,r.status,
    exists(select 1 from public.workshop_route_events e where e.route_id=r.id and e.actor_id=auth.uid()
      and e.action='ack' and e.details->>'version'=md5(r.stops::text||r.origin::text||coalesce(r.destination::text,'')||r.departure_at::text))
  from public.workshop_routes r
  where auth.uid() is not null and r.status in ('confirmed','active') and exists(
    select 1 from jsonb_array_elements(r.stops) s join public.workshop_visits v on v.id=(s->>'visit_id')::uuid
    where auth.uid()=any(v.assigned_users))
  order by r.departure_at limit 100;
$$;
revoke all on function public.my_workshop_route_inbox() from public,anon;
grant execute on function public.my_workshop_route_inbox() to authenticated;

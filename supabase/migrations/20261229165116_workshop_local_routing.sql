create table public.workshop_road_requests (
  id uuid primary key default gen_random_uuid(), organization_id uuid not null references public.organizations(id),
  branch_id uuid not null references public.branches(id), requested_by uuid not null references auth.users(id),
  points jsonb not null, status text not null default 'queued' check(status in ('queued','working','done','failed')),
  result jsonb, error text, attempts integer not null default 0, created_at timestamptz not null default now(),
  claimed_at timestamptz, finished_at timestamptz
);
alter table public.workshop_road_requests enable row level security;
revoke all on public.workshop_road_requests from anon,authenticated;
grant select on public.workshop_road_requests to authenticated;
create policy workshop_road_read on public.workshop_road_requests for select to authenticated
  using(requested_by=auth.uid() and public.can_read_workshop_route(organization_id,branch_id));
create function public.request_workshop_road_matrix(p_visits uuid[],p_points jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); org uuid; branch uuid; j public.production_jobs%rowtype; v uuid; item jsonb; result uuid;
begin
  if actor is null or coalesce(cardinality(p_visits),0) not between 1 and 48 or jsonb_typeof(p_points) is distinct from 'array'
    or jsonb_array_length(p_points) not between 2 and 50 or jsonb_array_length(p_points) not between cardinality(p_visits)+1 and cardinality(p_visits)+2 then raise exception 'Solicitud de ruta inválida.'; end if;
  foreach v in array p_visits loop
    select j1.* into j from public.workshop_visits w join public.production_jobs j1 on j1.id=w.job_id where w.id=v;
    if not found then raise exception 'Visita no encontrada.'; end if;
    if org is null then org:=j.organization_id; branch:=j.branch_id; end if;
    if org<>j.organization_id or branch<>j.branch_id or not coalesce(app_private.has_visualcorp_access(org,'workshop','edit',branch),false) then
      raise exception 'Sin acceso a la ruta.' using errcode='42501'; end if;
  end loop;
  for item in select value from jsonb_array_elements(p_points) loop
    if not (coalesce((item->>'lat')::numeric between -90 and 90,false) and coalesce((item->>'lng')::numeric between -180 and 180,false)) then
      raise exception 'Coordenada inválida.'; end if;
  end loop;
  if (select count(*) from public.workshop_road_requests where requested_by=actor and status in ('queued','working')
    and created_at>now()-interval '5 minutes')>=3 then raise exception 'Ya hay solicitudes de ruta pendientes.'; end if;
  insert into public.workshop_road_requests(organization_id,branch_id,requested_by,points) values(org,branch,actor,(select jsonb_agg(jsonb_build_object('key',x.value->>'key','lat',(x.value->>'lat')::numeric,'lng',(x.value->>'lng')::numeric) order by x.ordinality)
      from jsonb_array_elements(p_points) with ordinality x)) returning id into result;
  return result;
end $$;
revoke all on function public.request_workshop_road_matrix(uuid[],jsonb) from public,anon;
grant execute on function public.request_workshop_road_matrix(uuid[],jsonb) to authenticated;
create function public.claim_workshop_road_request() returns jsonb
language plpgsql security definer set search_path='' as $$
declare r public.workshop_road_requests%rowtype;
begin
  select * into r from public.workshop_road_requests where created_at>now()-interval '10 minutes'
    and (status='queued' or (status='working' and claimed_at<now()-interval '1 minute')) and attempts<3
    order by created_at for update skip locked limit 1;
  if not found then return null; end if;
  update public.workshop_road_requests set status='working',claimed_at=now(),attempts=attempts+1 where id=r.id;
  return jsonb_build_object('id',r.id,'points',r.points,'attempt',r.attempts+1);
end $$;
create function public.finish_workshop_road_request(p_id uuid,p_attempt integer,p_result jsonb,p_error text)
returns void language plpgsql security definer set search_path='' as $$
begin
  update public.workshop_road_requests set status=case when p_error is null then 'done' else 'failed' end,
    result=case when p_error is null then p_result else null end,error=left(p_error,300),finished_at=now()
    where id=p_id and status='working' and attempts=p_attempt;
end $$;
revoke all on function public.claim_workshop_road_request(),public.finish_workshop_road_request(uuid,integer,jsonb,text) from public,anon,authenticated;
grant execute on function public.claim_workshop_road_request(),public.finish_workshop_road_request(uuid,integer,jsonb,text) to service_role;

create or replace function app_private.finalize_workshop_install(p_job uuid) returns void
language plpgsql security definer set search_path='' as $$
declare total integer; done numeric; s public.production_job_steps%rowtype; org uuid; actor uuid:=auth.uid();
begin
  total:=public.workshop_piece_quantity(p_job);
  select coalesce(sum(quantity),0) into done from public.workshop_visits where job_id=p_job and status='completed';
  if total is null or done<total or actor is null then return; end if;
  select * into s from public.production_job_steps where job_id=p_job and step_key='install' for update;
  if not found or s.status not in ('ready','in_progress') or not app_private.production_step_gate_open(s.id) then return; end if;
  if s.handoff_status='pending' then
    update public.production_job_steps set handoff_status='accepted',received_by=actor,received_at=now(),updated_at=now() where id=s.id;
    insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
      select organization_id,p_job,s.id,'step_received',jsonb_build_object('source','completed_workshop_visit'),actor
      from public.production_jobs where id=p_job;
  end if;
  update public.production_job_steps set status='completed',started_at=coalesce(started_at,now()),completed_at=now(),updated_at=now() where id=s.id;
  select organization_id into org from public.production_jobs where id=p_job;
  insert into public.production_job_events(organization_id,job_id,step_id,event_type,details,created_by)
    values(org,p_job,s.id,'workshop_install_completed',jsonb_build_object('quantity',done),actor);
  perform app_private.refresh_production_job_readiness(p_job);
  if not exists(select 1 from public.production_job_steps where job_id=p_job and status<>'completed') then
    update public.production_jobs set status='completed',updated_at=now() where id=p_job;
  end if;
end $$;

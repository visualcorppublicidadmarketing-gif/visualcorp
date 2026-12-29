create function public.workshop_task_impact(p_step uuid,p_start timestamptz,p_minutes integer)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.production_job_steps%rowtype; d record; ends jsonb:='{}'; result jsonb:='[]'; earliest timestamptz;
begin
  select * into s from public.production_job_steps where id=p_step;
  if s.id is null or not public.can_read_workshop_visit(s.job_id) or p_start is null or p_minutes not between 1 and 10080 then
    raise exception 'Sin acceso o horario inválido.' using errcode='42501'; end if;
  ends:=jsonb_build_object(s.id::text,p_start+make_interval(mins=>p_minutes));
  for d in select st.id,st.title,b.starts_at,b.ends_at,b.fixed from public.production_job_steps st
    left join public.workshop_task_blocks b on b.step_id=st.id
    where st.job_id=s.job_id and st.step_order>s.step_order and st.status not in ('completed','cancelled')
    order by st.step_order loop
    if exists(select 1 from public.production_job_step_dependencies dep where dep.step_id=d.id and ends ? dep.prerequisite_step_id::text) then
      select max(coalesce((ends->>dep.prerequisite_step_id::text)::timestamptz,b.ends_at)) into earliest
        from public.production_job_step_dependencies dep left join public.workshop_task_blocks b on b.step_id=dep.prerequisite_step_id
        where dep.step_id=d.id;
      if d.starts_at is null or earliest>d.starts_at then
        result:=result||jsonb_build_array(jsonb_build_object('step_id',d.id,'title',d.title,'suggested_start',earliest,
          'fixed',coalesce(d.fixed,false),'scheduled',d.starts_at is not null));
      end if;
      if d.ends_at is not null then
        ends:=ends||jsonb_build_object(d.id::text,greatest(d.ends_at,earliest+(d.ends_at-d.starts_at)));
      end if;
    end if;
  end loop;
  return result;
end $$;
revoke all on function public.workshop_task_impact(uuid,timestamptz,integer) from public,anon;
grant execute on function public.workshop_task_impact(uuid,timestamptz,integer) to authenticated;

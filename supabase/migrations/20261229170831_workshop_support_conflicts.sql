create function public.guard_workshop_support_task() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.user_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text,0));
    if exists(select 1 from public.workshop_staff_support x where x.user_id=new.user_id and x.status='confirmed'
      and x.starts_at-make_interval(mins=>coalesce(x.travel_minutes,0))<new.ends_at and new.starts_at<x.ends_at) then
      raise exception 'La persona está reservada como refuerzo en ese horario.'; end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_workshop_support_task() from public,anon,authenticated;
create trigger workshop_support_task_guard before insert or update on public.workshop_task_blocks
for each row execute function public.guard_workshop_support_task();

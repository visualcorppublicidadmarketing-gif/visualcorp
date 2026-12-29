create function public.resume_workshop_route_checked(p_route uuid,p_expected timestamptz,p_stops jsonb,p_return_minutes integer,p_origin_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_origin_at is null or p_origin_at<clock_timestamp()-interval '5 minutes' or p_origin_at>clock_timestamp()+interval '1 minute' then
    raise exception 'La ubicación temporal venció. Consulta o marca el origen otra vez.'; end if;
  perform public.resume_workshop_route(p_route,p_expected,p_stops,p_return_minutes);
end $$;
revoke execute on function public.resume_workshop_route(uuid,timestamptz,jsonb,integer) from authenticated;
revoke all on function public.resume_workshop_route_checked(uuid,timestamptz,jsonb,integer,timestamptz) from public,anon;
grant execute on function public.resume_workshop_route_checked(uuid,timestamptz,jsonb,integer,timestamptz) to authenticated;

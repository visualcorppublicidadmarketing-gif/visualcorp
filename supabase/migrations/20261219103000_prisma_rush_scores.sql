-- Only the replay service can read player identifiers or record a result.
create table public.prisma_rush_scores (
 pilot text not null check (length(pilot)=64),
 race_day date not null,
 points integer not null check(points between 0 and 999999),
 meters integer not null check(meters between 0 and 5400),
 ship smallint not null check(ship between 0 and 4),
 recorded_at timestamptz not null default now(),
 primary key (pilot,race_day)
);
alter table public.prisma_rush_scores enable row level security;
revoke all on public.prisma_rush_scores from public,anon,authenticated;
grant select,insert,update on public.prisma_rush_scores to service_role;
create index prisma_rush_daily on public.prisma_rush_scores(race_day,points desc,meters desc);
create function public.prisma_rush_board(
 p_pilot text, p_day date, p_daily boolean,
 p_points integer default null, p_meters integer default null, p_ship integer default null
) returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if p_points is not null then
   insert into public.prisma_rush_scores as scores(pilot,race_day,points,meters,ship)
   values(p_pilot,p_day,p_points,p_meters,p_ship)
   on conflict (pilot,race_day) do update set points=excluded.points,meters=excluded.meters,ship=excluded.ship,recorded_at=now()
   where (excluded.points,excluded.meters)>(scores.points,scores.meters);
 end if;
 with best as (
  select distinct on (pilot) pilot,points,meters,ship,recorded_at
  from public.prisma_rush_scores where not p_daily or race_day=p_day
  order by pilot,points desc,meters desc,recorded_at
 ), ranked as (
  select row_number() over(order by points desc, meters desc,recorded_at,pilot) as place,
   left(pilot,8) as tag,points,meters,ship,pilot=p_pilot as mine from best
 )
 select coalesce(jsonb_agg(to_jsonb(ranked) order by place),'[]'::jsonb) into result from ranked where place<=25 or mine;
 return result;
end $$;
revoke all on function public.prisma_rush_board(text,date,boolean,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.prisma_rush_board(text,date,boolean,integer,integer,integer) to service_role;

-- Shared content and admin-only notes use different RLS policies.
create function app_private.product_editorial_access(org uuid, editing boolean)
returns boolean language sql stable security invoker set search_path='' as $$
  with session_access as materialized (select public.get_my_visualcorp_access() as a)
  select exists(
    select 1 from session_access, jsonb_array_elements(a->'branch_scopes') s
    where a->>'organization_id'=org::text and (a->>'work_access_open')::boolean is true
    and s->>'profile_key' in ('owner','admin','super_admin','superadmin','asesoras','asesora','asesora_comercial_pos','encargado_local','encargada_local')
    and (s->>'role'='owner' or s#>>'{permissions,quotes,view}'='true' or s#>>'{permissions,quotes,edit}'='true')
    and (not editing or (s->>'profile_key' in ('owner','admin','superadmin','super_admin')
      and s->>'branch_id' is null and s#>>'{permissions,catalog_admin,edit}'='true'))
  )
$$;
revoke all on function app_private.product_editorial_access(uuid,boolean) from public,anon;
grant execute on function app_private.product_editorial_access(uuid,boolean) to authenticated;

create table public.product_editorial (
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 payload jsonb not null check (jsonb_typeof(payload) in ('object','array') and octet_length(payload::text)<=12000000),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now()
);
alter table public.product_editorial enable row level security;
revoke all on public.product_editorial from public,anon,authenticated;
grant select, insert, update on public.product_editorial to authenticated;
create policy read_editorial on public.product_editorial for select to authenticated
 using (app_private.product_editorial_access(organization_id,false));
create policy add_editorial on public.product_editorial for insert to authenticated
 with check (app_private.product_editorial_access(organization_id,true));
create policy update_editorial on public.product_editorial for update to authenticated
 using (app_private.product_editorial_access(organization_id,true))
 with check (app_private.product_editorial_access(organization_id,true));

create table public.product_editorial_private (
 organization_id uuid primary key references public.organizations(id) on delete cascade,
 payload jsonb not null check (jsonb_typeof(payload) in ('object','array') and octet_length(payload::text)<=12000000),
 revision uuid not null default gen_random_uuid(),
 updated_at timestamptz not null default now()
);
alter table public.product_editorial_private enable row level security;
revoke all on public.product_editorial_private from public,anon,authenticated;
grant select, insert, update on public.product_editorial_private to authenticated;
create policy read_editorial on public.product_editorial_private for select to authenticated
 using (app_private.product_editorial_access(organization_id,true));
create policy add_editorial on public.product_editorial_private for insert to authenticated
 with check (app_private.product_editorial_access(organization_id,true));
create policy update_editorial on public.product_editorial_private for update to authenticated
 using (app_private.product_editorial_access(organization_id,true))
 with check (app_private.product_editorial_access(organization_id,true));


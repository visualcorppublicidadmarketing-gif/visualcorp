begin;
create table app_private.directory_controller (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete cascade
);
create table app_private.hidden_directory_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
alter table app_private.directory_controller enable row level security;
alter table app_private.hidden_directory_accounts enable row level security;
revoke all on app_private.directory_controller, app_private.hidden_directory_accounts from public, anon, authenticated;

-- Bind once to the verified user. A new account with the same email cannot inherit control.
insert into app_private.directory_controller(user_id)
select id from auth.users where lower(email)='estebanico10@gmail.com' and email_confirmed_at is not null;

do $$
begin
  if not exists (select from app_private.directory_controller) then
    raise exception 'Falta la cuenta verificada del responsable del directorio';
  end if;
end $$;

create function app_private.controls_directory() returns boolean
language sql stable security definer set search_path='' as $$
  select exists (
    select from app_private.directory_controller c
    join public.organizations o on o.slug='visual-corp'
    where c.user_id=auth.uid() and app_private.has_visualcorp_access(o.id,'team','manage_members')
  );
$$;
revoke all on function app_private.controls_directory() from public, anon, authenticated;

create function public.directory_visibility() returns uuid[]
language sql stable security definer set search_path='' as $$
  select case when app_private.controls_directory() then
    array(select user_id from app_private.hidden_directory_accounts)
  end;
$$;

create function public.set_directory_hidden(p_user_id uuid, p_hidden boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not app_private.controls_directory() or p_hidden is null then
    raise exception 'Sin permiso para cambiar la visibilidad' using errcode='42501';
  end if;
  if p_hidden then
    insert into app_private.hidden_directory_accounts(user_id,changed_by)
    values(p_user_id,auth.uid()) on conflict do nothing;
  else
    delete from app_private.hidden_directory_accounts where user_id=p_user_id;
  end if;
end;
$$;
revoke all on function public.directory_visibility(), public.set_directory_hidden(uuid,boolean) from public, anon;
grant execute on function public.directory_visibility(), public.set_directory_hidden(uuid,boolean) to authenticated;
create or replace function public.list_visualcorp_team_members()
returns table(
  id uuid,
  user_id uuid,
  role text,
  profile_id uuid,
  active boolean,
  created_at timestamptz,
  full_name text,
  email text,
  last_sign_in_at timestamptz,
  access_profile_name text,
  access_profile_key text,
  branch_id uuid,
  branch_name text,
  branch_code text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_orgwide boolean;
begin
  select o.id into v_org
  from public.organizations o
  where o.slug = 'visual-corp'
  limit 1;

  if auth.uid() is null or v_org is null or not app_private.has_visualcorp_access(v_org, 'team', 'view') then
    return;
  end if;

  v_orgwide := app_private.has_org_role(v_org, null, array['owner'])
    or app_private.has_visualcorp_access_orgwide(v_org, 'team', 'view');

  return query
    select m.id, m.user_id, m.role, m.profile_id, m.active, m.created_at,
      p.full_name, p.email, u.last_sign_in_at, ap.name, ap.profile_key,
      m.branch_id, b.name, b.code
    from public.organization_memberships m
    left join public.profiles p on p.user_id = m.user_id
    left join auth.users u on u.id = m.user_id
    left join public.access_profiles ap on ap.id = m.profile_id and ap.organization_id = m.organization_id
    left join public.branches b on b.id = m.branch_id and b.organization_id = m.organization_id
    where m.organization_id = v_org
      and (
        v_orgwide
        or (m.branch_id is not null and app_private.has_visualcorp_access(v_org, 'team', 'view', m.branch_id))
      )
      and (app_private.controls_directory() or not exists (
        select from app_private.hidden_directory_accounts h where h.user_id=m.user_id
      ))
    order by m.created_at;
end;
$$;
create or replace function app_private.list_visualcorp_team_accounts_with_avatars()
returns table (
  user_id uuid,
  email text,
  full_name text,
  last_sign_in_at timestamptz,
  linked_personnel_name text,
  access_profiles text[],
  access_active boolean,
  avatar_url text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select id into v_org from public.organizations where slug = 'visual-corp' limit 1;
  if auth.uid() is null or not app_private.has_visualcorp_access(v_org, 'team', 'view') then
    raise exception 'No tienes permiso para consultar las cuentas del equipo.' using errcode = '42501';
  end if;
  return query
    select u.id, u.email::text,
      coalesce(nullif(trim(p.full_name), ''), u.email::text), u.last_sign_in_at,
      pr.full_name,
      coalesce(m.profiles, array[]::text[]), coalesce(m.access_active, false),
      coalesce(nullif(trim(u.raw_user_meta_data ->> 'picture'), ''), nullif(trim(u.raw_user_meta_data ->> 'avatar_url'), ''))
    from auth.users u
    left join public.profiles p on p.user_id = u.id
    left join public.personnel_account_links l on l.organization_id = v_org and l.user_id = u.id
    left join public.personnel_records pr on pr.organization_id = l.organization_id and pr.id = l.personnel_id
    left join lateral (
      select array_agg(distinct coalesce(ap.name, x.role) order by coalesce(ap.name, x.role)) profiles,
        bool_or(x.active and coalesce(ap.active, true)) access_active
      from public.organization_memberships x
      left join public.access_profiles ap on ap.id = x.profile_id and ap.organization_id = x.organization_id
      where x.organization_id = v_org and x.user_id = u.id
    ) m on true
    where u.last_sign_in_at is not null and u.email is not null
      and exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'google')
      and exists (select 1 from public.organization_memberships scoped where scoped.organization_id = v_org and scoped.user_id = u.id)
      and (app_private.controls_directory() or not exists (
        select from app_private.hidden_directory_accounts h where h.user_id=u.id
      ))
    order by lower(u.email);
end;
$$;
create or replace function app_private.list_organization_access_requests(p_organization_id uuid)
returns table(id uuid, user_id uuid, email text, full_name text, avatar_url text,
              requested_at timestamptz, last_seen_at timestamptz, request_count int)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_owner boolean;
begin
  if auth.uid() is null then
    raise exception 'No tienes permiso para consultar las solicitudes de acceso.' using errcode = '42501';
  end if;

  v_owner := exists (
    select 1 from public.organization_memberships om
    where om.organization_id = p_organization_id
      and om.user_id = auth.uid() and om.active and om.branch_id is null and om.role = 'owner'
  ) and app_private.has_org_role(p_organization_id, null, array['owner']);

  if not v_owner and not app_private.has_visualcorp_access_orgwide(p_organization_id, 'team', 'manage_members') then
    raise exception 'No tienes permiso para consultar las solicitudes de acceso.' using errcode = '42501';
  end if;

  return query
  select r.id, r.user_id, r.email, r.full_name, r.avatar_url, r.requested_at, r.last_seen_at, r.request_count
  from public.organization_access_requests r
  where r.organization_id = p_organization_id and r.status = 'pending'
      and (app_private.controls_directory() or not exists (
        select from app_private.hidden_directory_accounts h where h.user_id=r.user_id
      ))
  order by r.last_seen_at desc;
end;
$$;
create or replace function app_private.list_organization_access_invitations(p_organization_id uuid)
returns table(
  id uuid,
  invited_email text,
  profile_id uuid,
  profile_name text,
  branch_id uuid,
  branch_name text,
  branch_code text,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_orgwide boolean;
begin
  if auth.uid() is null or (
    not app_private.has_org_role(p_organization_id, null, array['owner'])
    and not app_private.has_visualcorp_access(p_organization_id, 'team', 'manage_members')
  ) then
    raise exception 'No tienes permiso para consultar las invitaciones.' using errcode = '42501';
  end if;

  v_orgwide := app_private.has_org_role(p_organization_id, null, array['owner'])
    or app_private.has_visualcorp_access_orgwide(p_organization_id, 'team', 'manage_members');

  return query
    select i.id, i.invited_email, i.profile_id, p.name, i.branch_id, b.name, b.code, i.created_at, i.expires_at
    from public.organization_access_invitations i
    join public.access_profiles p on p.id = i.profile_id and p.organization_id = i.organization_id
    left join public.branches b on b.id = i.branch_id and b.organization_id = i.organization_id
    where i.organization_id = p_organization_id
      and i.status = 'pending'
      and i.expires_at > now()
      and (
        v_orgwide
        or (i.branch_id is not null and app_private.has_visualcorp_access(p_organization_id, 'team', 'manage_members', i.branch_id))
      )
      and (app_private.controls_directory() or not exists (
        select from app_private.hidden_directory_accounts h where h.user_id=(select a.id from auth.users a where lower(a.email)=lower(i.invited_email) and a.deleted_at is null limit 1)
      ))
    order by i.created_at desc;
end;
$$;
commit;
begin;

alter table app_private.directory_delegates
  add column if not exists display_name text,
  add column if not exists contact_email text,
  add column if not exists updated_by uuid references auth.users(id) on delete set null,
  add column if not exists updated_at timestamptz not null default now();

create or replace function app_private.delegated_advisor(p_org uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  principal uuid;
begin
  select d.advisor_id into principal
  from app_private.directory_delegates d
  join public.organizations o on o.id = p_org and o.slug = 'visual-corp'
  where d.user_id = auth.uid();

  if principal is null then
    return null;
  end if;

  if not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org
      and m.user_id = principal
      and m.active
      and m.role in ('owner', 'admin', 'manager', 'advisor')
  ) or not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = p_org
      and m.user_id = auth.uid()
      and m.active
  ) then
    raise exception 'Revisa el acceso de las cuentas vinculadas' using errcode = '42501';
  end if;

  return principal;
end;
$$;

create or replace function app_private.delegated_job_read(
  p_org uuid,
  p_branch uuid,
  p_advisor uuid,
  p_creator uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_creator = (select auth.uid())
    and app_private.has_visualcorp_access(p_org, 'sales', 'view', p_branch)
    and exists (
      select 1
      from app_private.directory_delegates d
      join public.organizations o on o.id = p_org and o.slug = 'visual-corp'
      join public.organization_memberships operator on operator.organization_id = p_org
        and operator.user_id = d.user_id
        and operator.active
        and (operator.branch_id is null or operator.branch_id = p_branch)
      join public.organization_memberships principal on principal.organization_id = p_org
        and principal.user_id = d.advisor_id
        and principal.active
        and principal.role in ('owner', 'admin', 'manager', 'advisor')
        and (principal.branch_id is null or principal.branch_id = p_branch)
      where d.user_id = (select auth.uid())
        and d.advisor_id = p_advisor
    );
$$;

create or replace function public.my_sales_advisor()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', u.id,
    'full_name', coalesce(nullif(trim(d.display_name), ''), nullif(trim(p.full_name), ''), u.email::text),
    'email', coalesce(nullif(trim(d.contact_email), ''), u.email::text)
  )
  from public.organizations o
  join auth.users u on u.id = app_private.delegated_advisor(o.id)
  left join app_private.directory_delegates d on d.user_id = auth.uid() and d.advisor_id = u.id
  left join public.profiles p on p.user_id = u.id
  where o.slug = 'visual-corp';
$$;

create or replace function public.directory_delegates()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when app_private.controls_directory() then
    array(select d.user_id from app_private.directory_delegates d)
  end;
$$;

create or replace function public.list_directory_delegates()
returns table (
  user_id uuid,
  advisor_id uuid,
  advisor_email text,
  advisor_name text,
  display_name text,
  contact_email text,
  linked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app_private.controls_directory() then
    return;
  end if;

  return query
    select
      d.user_id,
      d.advisor_id,
      u.email::text as advisor_email,
      coalesce(nullif(trim(p.full_name), ''), u.email::text) as advisor_name,
      d.display_name,
      d.contact_email,
      d.linked_at
    from app_private.directory_delegates d
    join auth.users u on u.id = d.advisor_id
    left join public.profiles p on p.user_id = d.advisor_id
    order by d.linked_at desc;
end;
$$;

create or replace function public.set_directory_delegate_target(
  p_user_id uuid,
  p_advisor_email text,
  p_display_name text default null,
  p_contact_email text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_clean_email text;
  v_display_name text;
  v_contact_email text;
  v_advisor_id uuid;
  v_advisor_email text;
  v_advisor_name text;
begin
  if not app_private.controls_directory() or p_user_id is null then
    raise exception 'Solo el titular puede vincular otras cuentas' using errcode = '42501';
  end if;

  v_clean_email := lower(nullif(trim(coalesce(p_advisor_email, '')), ''));
  if v_clean_email is null then
    delete from app_private.directory_delegates where user_id = p_user_id;
    return jsonb_build_object('linked', false, 'user_id', p_user_id);
  end if;

  select o.id into v_org
  from public.organizations o
  where o.slug = 'visual-corp'
  limit 1;

  select u.id, u.email::text, coalesce(nullif(trim(p.full_name), ''), u.email::text)
    into v_advisor_id, v_advisor_email, v_advisor_name
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  where lower(u.email) = v_clean_email
    and u.email_confirmed_at is not null
    and u.deleted_at is null
  limit 1;

  if v_advisor_id is null then
    raise exception 'No encontramos una cuenta verificada con ese correo.' using errcode = '22023';
  end if;

  if v_advisor_id = p_user_id then
    raise exception 'No puedes vincular una cuenta consigo misma.' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.organization_memberships m
    join auth.users u on u.id = m.user_id and u.email_confirmed_at is not null and u.deleted_at is null
    where m.organization_id = v_org
      and m.user_id = p_user_id
      and m.active
  ) then
    raise exception 'Selecciona una cuenta verificada y activa del equipo' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.organization_memberships m
    where m.organization_id = v_org
      and m.user_id = v_advisor_id
      and m.active
      and m.role in ('owner', 'admin', 'manager', 'advisor')
  ) then
    raise exception 'El correo destino debe pertenecer a un asesor o administrador activo del equipo.' using errcode = '22023';
  end if;

  v_display_name := nullif(trim(coalesce(p_display_name, '')), '');
  if v_display_name is not null and char_length(v_display_name) > 120 then
    raise exception 'El nombre visible no puede superar los 120 caracteres.' using errcode = '22023';
  end if;

  v_contact_email := nullif(trim(coalesce(p_contact_email, '')), '');
  if v_contact_email is not null then
    if char_length(v_contact_email) > 160 or v_contact_email ~ '\s' or position('@' in v_contact_email) <= 1 then
      raise exception 'Ingresa un correo de contacto válido.' using errcode = '22023';
    end if;
  end if;

  insert into app_private.directory_delegates (
    user_id, advisor_id, display_name, contact_email, linked_at, updated_by, updated_at
  )
  values (
    p_user_id, v_advisor_id, v_display_name, v_contact_email, now(), auth.uid(), now()
  )
  on conflict (user_id) do update set
    advisor_id = excluded.advisor_id,
    display_name = excluded.display_name,
    contact_email = excluded.contact_email,
    linked_at = now(),
    updated_by = auth.uid(),
    updated_at = now();

  return jsonb_build_object(
    'linked', true,
    'user_id', p_user_id,
    'advisor_id', v_advisor_id,
    'advisor_email', v_advisor_email,
    'advisor_name', v_advisor_name,
    'display_name', v_display_name,
    'contact_email', v_contact_email
  );
end;
$$;

create or replace function public.set_directory_delegate(p_user_id uuid, p_linked boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.controls_directory() or p_linked is null or p_user_id is null then
    raise exception 'Solo el titular puede vincular otras cuentas' using errcode = '42501';
  end if;
  if p_linked then
    if p_user_id = auth.uid() then
      raise exception 'No puedes vincular una cuenta consigo misma.' using errcode = '22023';
    end if;
    if not exists (
      select 1
      from public.organization_memberships m
      join public.organizations o on o.id = m.organization_id and o.slug = 'visual-corp'
      join auth.users u on u.id = m.user_id and u.email_confirmed_at is not null and u.deleted_at is null
      where m.user_id = p_user_id and m.active
    ) then
      raise exception 'Selecciona una cuenta verificada y activa del equipo' using errcode = '22023';
    end if;
    insert into app_private.directory_delegates(user_id, advisor_id, updated_by, updated_at)
    values (p_user_id, auth.uid(), auth.uid(), now())
    on conflict (user_id) do update set
      advisor_id = excluded.advisor_id,
      updated_by = auth.uid(),
      updated_at = now();
  else
    delete from app_private.directory_delegates where user_id = p_user_id;
  end if;
end;
$$;

revoke all on function public.list_directory_delegates(), public.set_directory_delegate_target(uuid, text, text, text) from public, anon;
grant execute on function public.list_directory_delegates(), public.set_directory_delegate_target(uuid, text, text, text) to authenticated;

commit;

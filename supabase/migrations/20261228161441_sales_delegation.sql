begin;

-- Only the controller can manage links. The operator retains their own session.
create table app_private.directory_delegates (
  user_id uuid primary key references auth.users(id) on delete cascade,
  advisor_id uuid not null references auth.users(id) on delete cascade,
  linked_at timestamptz not null default now(),
  check (user_id <> advisor_id)
);
alter table app_private.directory_delegates enable row level security;
revoke all on app_private.directory_delegates from public, anon, authenticated;

create function public.directory_delegates() returns uuid[]
language sql stable security definer set search_path='' as $$
  select case when app_private.controls_directory() then
    array(select d.user_id from app_private.directory_delegates d where d.advisor_id=auth.uid())
  end;
$$;

create function public.set_directory_delegate(p_user_id uuid, p_linked boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not app_private.controls_directory() or p_linked is null or p_user_id is null or p_user_id=auth.uid() then
    raise exception 'Solo el titular puede vincular otras cuentas' using errcode='42501';
  end if;
  if p_linked then
    if not exists (
      select from public.organization_memberships m
      join public.organizations o on o.id=m.organization_id and o.slug='visual-corp'
      join auth.users u on u.id=m.user_id and u.email_confirmed_at is not null and u.deleted_at is null
      where m.user_id=p_user_id and m.active
    ) then
      raise exception 'Selecciona una cuenta verificada y activa del equipo' using errcode='22023';
    end if;
    insert into app_private.directory_delegates(user_id,advisor_id)
    values(p_user_id,auth.uid()) on conflict do nothing;
  else
    delete from app_private.directory_delegates where user_id=p_user_id and advisor_id=auth.uid();
  end if;
end;
$$;

create function app_private.delegated_advisor(p_org uuid) returns uuid
language plpgsql stable security definer set search_path='' as $$
declare
  principal uuid;
begin
  select d.advisor_id into principal from app_private.directory_delegates d
  join app_private.directory_controller c on c.user_id=d.advisor_id
  join public.organizations o on o.id=p_org and o.slug='visual-corp'
  where d.user_id=auth.uid();
  if principal is null then return null; end if;
  if not exists (select from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=principal and m.active
        and m.role in ('owner','admin','manager','advisor'))
    or not exists (select from public.organization_memberships m
      where m.organization_id=p_org and m.user_id=auth.uid() and m.active) then
    raise exception 'Revisa el acceso de las cuentas vinculadas' using errcode='42501';
  end if;
  return principal;
end;
$$;

create function public.my_sales_advisor() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id',u.id,'full_name','Esteban Nicola','email',u.email)
  from public.organizations o
  join auth.users u on u.id=app_private.delegated_advisor(o.id)
  where o.slug='visual-corp';
$$;

-- Preserve the authenticated actor for audit, shift, cash and fulfillment.
create function app_private.attribute_delegated_sale() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  principal uuid;
begin
  if auth.uid() is null then return new; end if;
  principal := app_private.delegated_advisor(new.organization_id);
  if principal is null then return new; end if;
  if new.created_by is distinct from auth.uid() then
    raise exception 'La cuenta operadora no coincide con la sesión' using errcode='42501';
  end if;
  if tg_table_name='sales' then
    if not exists (select from public.organization_memberships m
      where m.organization_id=new.organization_id and m.user_id=principal and m.active
        and m.role in ('owner','admin','manager','advisor')
        and (m.branch_id is null or m.branch_id=new.branch_id)) then
      raise exception 'El asesor vinculado no está habilitado en esta sucursal' using errcode='42501';
    end if;
  end if;
  new.advisor_id := principal;
  return new;
end;
$$;

-- Runs after quote_inherit_commercial_advisor, only on new documents.
create trigger zz_directory_sale before insert on public.sales
for each row execute function app_private.attribute_delegated_sale();
create trigger zz_directory_quote before insert on public.central_quotes
for each row execute function app_private.attribute_delegated_sale();
revoke all on function app_private.delegated_advisor(uuid), app_private.attribute_delegated_sale() from public, anon, authenticated;
revoke all on function public.directory_delegates(), public.set_directory_delegate(uuid,boolean), public.my_sales_advisor() from public, anon;
grant execute on function public.directory_delegates(), public.set_directory_delegate(uuid,boolean), public.my_sales_advisor() to authenticated;
notify pgrst, 'reload schema';
commit;

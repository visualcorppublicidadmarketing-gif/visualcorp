-- Prefer a valid advisor membership when a user also holds management roles.
create or replace function public.list_visualcorp_cash_register_advisors(p_branch_id uuid)
returns table(user_id uuid, role text, full_name text)
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_org uuid;
begin
  select organization.id into v_org
  from public.organizations organization
  where organization.slug = 'visual-corp'
  limit 1;

  if v_org is null or auth.uid() is null
    or not (
      app_private.has_visualcorp_access(v_org, 'finance', 'manage_finance', p_branch_id)
      or app_private.has_visualcorp_access(v_org, 'cash', 'manage_cash', p_branch_id)
    ) then
    raise exception 'No tienes permiso para consultar las asesoras habilitadas para esta sucursal.' using errcode = '42501';
  end if;

  if p_branch_id is null or not exists (
    select 1 from public.branches branch
    where branch.id = p_branch_id and branch.organization_id = v_org and branch.active
  ) then
    raise exception 'La sucursal no existe o está inactiva.' using errcode = '22023';
  end if;

  return query
    select distinct on (membership.user_id)
      membership.user_id,
      membership.role,
      coalesce(nullif(trim(profile.full_name), ''), 'Usuario ' || left(membership.user_id::text, 8))
    from public.organization_memberships membership
    left join public.profiles profile on profile.user_id = membership.user_id
    where membership.organization_id = v_org
      and membership.active
      and membership.role in ('advisor', 'owner', 'admin', 'manager')
      and (membership.branch_id is null or membership.branch_id = p_branch_id)
      and exists (
        select 1
        from public.access_profiles access_profile
        where access_profile.id = coalesce(membership.profile_id, (
          select legacy.id
          from public.access_profiles legacy
          where legacy.organization_id = membership.organization_id
            and legacy.profile_key = case membership.role
              when 'manager' then 'gerencia'
              when 'advisor' then 'asesoras'
              when 'warehouse' then 'inventario'
              when 'production' then 'personal_taller'
              else membership.role
            end
          limit 1
        ))
          and access_profile.organization_id = membership.organization_id
          and access_profile.active
      )
    order by membership.user_id,
      (membership.role = 'advisor') desc,
      (membership.branch_id = p_branch_id) desc nulls last,
      membership.created_at desc;
end;
$$;

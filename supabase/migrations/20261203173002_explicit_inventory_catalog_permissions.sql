-- Inventory and catalog use explicit access-profile grants, including for the
-- protected owner profile. Existing editable profiles retain their saved grants.
insert into public.access_profile_permissions (profile_id,module_key,action_key,enabled)
select profile.id,permission.module_key,permission.action_key,true
from public.access_profiles profile
cross join (values
  ('inventory','view'),('inventory','edit'),('inventory','delete_records'),
  ('inventory_costs','view'),('inventory_costs','edit'),('inventory_costs','delete_records'),
  ('inventory_costs','view_costs'),('inventory_costs','edit_costs'),
  ('catalog_admin','view'),('catalog_admin','edit'),('catalog_admin','edit_prices'),
  ('catalog_admin','delete_records')
) permission(module_key,action_key)
where profile.profile_key='owner' and profile.base_role='owner'
on conflict (profile_id,module_key,action_key) do update set enabled=true
where not access_profile_permissions.enabled;

create or replace function app_private.has_visualcorp_access(p_org uuid,p_module text,p_action text,p_branch uuid default null)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.organization_memberships m
    join public.access_profiles p on p.id=coalesce(m.profile_id,(
      select legacy.id from public.access_profiles legacy
      where legacy.organization_id=m.organization_id and legacy.profile_key=case m.role when 'manager' then 'gerencia' when 'advisor' then 'asesoras' when 'warehouse' then 'inventario' when 'production' then 'personal_taller' else m.role end limit 1
    )) and p.organization_id=m.organization_id
    left join public.access_profile_permissions permission
      on permission.profile_id=p.id and permission.module_key=p_module
      and permission.action_key=p_action and permission.enabled
    where m.organization_id=p_org and m.user_id=auth.uid() and m.active and p.active
      and (p_branch is null or m.branch_id is null or m.branch_id=p_branch)
      and (permission.profile_id is not null or (m.role='owner' and p_module not in ('inventory','inventory_costs','catalog_admin'))
        or (p_action='view' and p_module not in ('inventory','inventory_costs','catalog_admin') and exists(select 1 from public.access_profile_permissions ep
          where ep.profile_id=p.id and ep.module_key=p_module and ep.action_key='edit' and ep.enabled)))
  );
$$;

create or replace function app_private.has_visualcorp_access_orgwide(p_org uuid,p_module text,p_action text)
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from public.organization_memberships m
    join public.access_profiles p on p.id=coalesce(m.profile_id,(
      select legacy.id from public.access_profiles legacy
      where legacy.organization_id=m.organization_id and legacy.profile_key=case m.role when 'manager' then 'gerencia' when 'advisor' then 'asesoras' when 'warehouse' then 'inventario' when 'production' then 'personal_taller' else m.role end limit 1
    )) and p.organization_id=m.organization_id
    left join public.access_profile_permissions permission
      on permission.profile_id=p.id and permission.module_key=p_module
      and permission.action_key=p_action and permission.enabled
    where m.organization_id=p_org and m.user_id=auth.uid() and m.active and m.branch_id is null and p.active
      and (permission.profile_id is not null or (m.role='owner' and p_module not in ('inventory','inventory_costs','catalog_admin'))
        or (p_action='view' and p_module not in ('inventory','inventory_costs','catalog_admin') and exists(select 1 from public.access_profile_permissions ep
          where ep.profile_id=p.id and ep.module_key=p_module and ep.action_key='edit' and ep.enabled)))
  );
$$;

create or replace function public.get_my_visualcorp_access()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_user uuid := auth.uid();
  v_roles jsonb;
  v_permissions jsonb;
  v_owner_permissions jsonb := '{}'::jsonb;
  v_branch_scopes jsonb := '[]'::jsonb;
  v_open boolean;
  v_work_hours jsonb := '[]'::jsonb;
  v_work_exception jsonb := null;
  v_local timestamp;
begin
  if v_user is null then
    raise exception 'Inicia sesión para consultar el acceso.' using errcode = '42501';
  end if;

  select id into v_org from public.organizations where slug = 'visual-corp' limit 1;
  if v_org is null then
    return jsonb_build_object(
      'organization_id', null,
      'roles', '[]'::jsonb,
      'permissions', '{}'::jsonb,
      'branch_scopes', '[]'::jsonb,
      'work_access_open', false,
      'work_hours', '[]'::jsonb,
      'work_exception', null
    );
  end if;

  if to_regclass('public.team_work_hours') is not null then
    execute $q$
      select coalesce(jsonb_agg(
        jsonb_build_object(
          'weekday', h.weekday,
          'is_open', h.is_open,
          'opens_at', to_char(h.opens_at, 'HH24:MI'),
          'closes_at', to_char(h.closes_at, 'HH24:MI')
        ) order by h.weekday
      ), '[]'::jsonb)
      from public.team_work_hours h
      where h.organization_id = $1
    $q$ into v_work_hours using v_org;
  end if;

  if to_regclass('public.team_work_exceptions') is not null then
    v_local := now() at time zone 'America/Guayaquil';
    execute $q$
      select jsonb_build_object(
        'work_date', e.work_date::text,
        'kind', e.kind,
        'opens_at', to_char(e.opens_at, 'HH24:MI'),
        'closes_at', to_char(e.closes_at, 'HH24:MI'),
        'note', e.note,
        'personal', (e.user_id is not null)
      )
      from public.team_work_exceptions e
      where e.organization_id = $1
        and e.work_date = $2::date
        and (e.user_id = $3 or e.user_id is null)
      order by (e.user_id is not null) desc
      limit 1
    $q$ into v_work_exception using v_org, v_local::date, v_user;
  end if;

  v_open := app_private.is_work_access_open(v_org, v_user);

  select coalesce(jsonb_agg(distinct jsonb_build_object('key', p.profile_key, 'name', p.name, 'role', m.role)), '[]'::jsonb)
  into v_roles
  from public.organization_memberships m
  join public.access_profiles p on p.id = coalesce(m.profile_id, (
    select legacy.id
    from public.access_profiles legacy
    where legacy.organization_id = m.organization_id
      and legacy.profile_key = case m.role
        when 'manager' then 'gerencia'
        when 'advisor' then 'asesoras'
        when 'warehouse' then 'inventario'
        when 'production' then 'personal_taller'
        else m.role
      end
    limit 1
  )) and p.organization_id = m.organization_id
  where m.organization_id = v_org and m.user_id = v_user and m.active and p.active;

  select coalesce(jsonb_object_agg(module_key, permissions), '{}'::jsonb)
  into v_permissions
  from (
    select permission.module_key, jsonb_object_agg(permission.action_key, permission.enabled) as permissions
    from public.organization_memberships m
    join public.access_profiles p on p.id = coalesce(m.profile_id, (
      select legacy.id
      from public.access_profiles legacy
      where legacy.organization_id = m.organization_id
        and legacy.profile_key = case m.role
          when 'manager' then 'gerencia'
          when 'advisor' then 'asesoras'
          when 'warehouse' then 'inventario'
          when 'production' then 'personal_taller'
          else m.role
        end
      limit 1
    )) and p.organization_id = m.organization_id
    join public.access_profile_permissions permission on permission.profile_id = p.id and permission.enabled
    where m.organization_id = v_org and m.user_id = v_user and m.active and p.active
    group by permission.module_key
  ) granted;

  select coalesce(jsonb_object_agg(module_key, jsonb_build_object('view', true, 'edit', true)), '{}'::jsonb)
  into v_owner_permissions
  from (values
    ('dashboard'),('website'),('crm'),('sales'),('quotes'),
    ('purchases'),('workshop'),('marketing'),
    ('team'),('backup'),('cash'),('finance')
  ) modules(module_key);

  v_owner_permissions := v_owner_permissions || jsonb_build_object(
    'personnel', jsonb_build_object('view', true, 'edit', true, 'view_compensation', true, 'edit_compensation', true),
    'finance', jsonb_build_object('view', true, 'edit', true, 'manage_finance', true),
    'team', jsonb_build_object('view', true, 'edit', true, 'manage_members', true, 'manage_profiles', true, 'manage_suggestions', true),
    'team_schedule', jsonb_build_object('view', true, 'edit', true)
  );

  if exists (
    select 1 from public.organization_memberships m
    where m.organization_id = v_org and m.user_id = v_user and m.active and m.role = 'owner'
  ) then
    v_permissions := v_permissions || v_owner_permissions;
  end if;

  if exists (
    select 1
    from public.organization_memberships m
    left join public.access_profiles p on p.id = m.profile_id and p.organization_id = m.organization_id
    where m.organization_id = v_org
      and m.user_id = v_user
      and m.active
      and coalesce(p.active, true)
      and (m.role in ('owner','admin') or p.profile_key in ('owner','admin','encargado_local'))
  ) or coalesce((v_permissions->'team_schedule'->>'edit')::boolean, false) then
    v_permissions := v_permissions || jsonb_build_object('team_schedule', jsonb_build_object('view', true, 'edit', true));
  end if;

  select coalesce(
    jsonb_agg(
      scope_row
      order by (scope_row->>'branch_id' is not null), scope_row->>'branch_name', scope_row->>'profile_key'
    ),
    '[]'::jsonb
  )
  into v_branch_scopes
  from (
    select jsonb_build_object(
      'branch_id', m.branch_id,
      'branch_name', b.name,
      'branch_code', b.code,
      'role', m.role,
      'profile_key', p.profile_key,
      'permissions', coalesce((
          select jsonb_object_agg(mod_perms.module_key, mod_perms.actions)
          from (
            select perm.module_key, jsonb_object_agg(perm.action_key, perm.enabled) as actions
            from public.access_profile_permissions perm
            where perm.profile_id = p.id and perm.enabled
            group by perm.module_key
          ) mod_perms
        ), '{}'::jsonb) || case
          when m.role = 'owner' then v_owner_permissions
          when m.role = 'admin' or p.profile_key in ('admin', 'encargado_local')
            then jsonb_build_object('team_schedule', jsonb_build_object('view', true, 'edit', true))
          else '{}'::jsonb
        end
    ) as scope_row
    from public.organization_memberships m
    join public.access_profiles p on p.id = coalesce(m.profile_id, (
      select legacy.id
      from public.access_profiles legacy
      where legacy.organization_id = m.organization_id
        and legacy.profile_key = case m.role
          when 'manager' then 'gerencia'
          when 'advisor' then 'asesoras'
          when 'warehouse' then 'inventario'
          when 'production' then 'personal_taller'
          else m.role
        end
      limit 1
    )) and p.organization_id = m.organization_id
    left join public.branches b on b.id = m.branch_id and b.organization_id = m.organization_id
    where m.organization_id = v_org and m.user_id = v_user and m.active and p.active
  ) scopes;

  return jsonb_build_object(
    'organization_id', v_org,
    'roles', v_roles,
    'permissions', v_permissions,
    'branch_scopes', coalesce(v_branch_scopes, '[]'::jsonb),
    'work_access_open', v_open,
    'work_timezone', 'America/Guayaquil',
    'work_hours', coalesce(v_work_hours, '[]'::jsonb),
    'work_exception', v_work_exception
  );
end;
$$;

revoke all on function public.get_my_visualcorp_access() from public,anon;
grant execute on function public.get_my_visualcorp_access() to authenticated;


-- These built-in profiles use commercial or workshop projections. An
-- independent inventory profile remains assignable to the same person.
update public.access_profile_permissions permission
set enabled=false
from public.access_profiles profile
join public.organizations org on org.id=profile.organization_id and org.slug='visual-corp'
where permission.profile_id=profile.id and permission.enabled and (
  (permission.module_key='inventory' and permission.action_key='view'
    and profile.profile_key in ('asesoras','coordinador_ventas','personal_taller'))
  or (permission.module_key='catalog_admin' and permission.action_key='view'
    and profile.profile_key in ('asesoras','coordinador_ventas'))
);

-- Public readers use curated, published-only projections. The underlying
-- administration table is reserved for profiles with Catalog access.
alter view public.public_catalog_products set (security_invoker = false, security_barrier = true);
alter view public.public_quote_catalog_products set (security_invoker = false, security_barrier = true);

revoke all on public.catalog_products from public, anon;
revoke select (id, name, slug, description, product_type, category_id, subcategory_id, subcategory,
  calc_type, price, price_inst, price_corp, price_scales, custom_options, currency, is_featured,
  is_published, sort_order, image_url, images, features, product_kind, sku)
  on public.catalog_products from public, anon;

drop policy if exists catalog_products_public_read on public.catalog_products;
drop policy if exists catalog_products_staff_read on public.catalog_products;
drop policy if exists catalog_products_admin_insert on public.catalog_products;
drop policy if exists catalog_products_admin_update on public.catalog_products;
drop policy if exists catalog_products_admin_delete on public.catalog_products;
drop policy if exists vc_access_member on public.catalog_products;
drop policy if exists vc_access_select on public.catalog_products;
drop policy if exists vc_access_insert on public.catalog_products;
drop policy if exists vc_access_update on public.catalog_products;
drop policy if exists vc_access_delete on public.catalog_products;

create policy vc_access_select on public.catalog_products for select to authenticated
  using (app_private.has_visualcorp_access(organization_id,'catalog_admin','view'));
create policy vc_access_insert on public.catalog_products for insert to authenticated
  with check (app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit'));
create policy vc_access_update on public.catalog_products for update to authenticated
  using (
    app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit')
    or app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit_prices')
  )
  with check (
    app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit')
    or app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit_prices')
  );
create policy vc_access_delete on public.catalog_products for delete to authenticated
  using (app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','delete_records'));

-- Identify price configuration explicitly and retain unrelated service metadata.
create or replace function app_private.catalog_price_configuration(p_product public.catalog_products)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'price', p_product.price, 'price_inst', p_product.price_inst,
    'price_corp', p_product.price_corp, 'price_scales', p_product.price_scales,
    'currency', p_product.currency, 'calc_type', p_product.calc_type,
    'margin_type', p_product.margin_type, 'margin_value', p_product.margin_value,
    'quantity_pricing', p_product.custom_options->'quantity_pricing',
    'price_tiers', p_product.custom_options->'price_tiers',
    'option_prices', p_product.custom_options->'option_prices',
    'price_by_quantity', p_product.custom_options->'price_by_quantity',
    'service_packages', p_product.custom_options#>'{service,packages}',
    'service_change_fee', p_product.custom_options#>'{service,changeFee}',
    'service_change_fee_legacy', p_product.custom_options#>'{service,change_fee}',
    'standard_price_model', p_product.custom_options#>'{standard_details,price_model}'
  ));
$$;
revoke all on function app_private.catalog_price_configuration(public.catalog_products) from public, anon;
grant execute on function app_private.catalog_price_configuration(public.catalog_products) to authenticated;

create or replace function app_private.catalog_non_price_configuration(p_product public.catalog_products)
returns jsonb language sql stable set search_path = '' as $$
  select (to_jsonb(p_product)
    - array['updated_at','price','price_inst','price_corp','price_scales','currency','calc_type','margin_type','margin_value','custom_options'])
    || jsonb_build_object('custom_options',
      (p_product.custom_options - array['quantity_pricing','price_tiers','option_prices','price_by_quantity','service','standard_details'])
      || case
        when jsonb_typeof(p_product.custom_options->'service') = 'object' then
          case when ((p_product.custom_options->'service') - array['packages','changeFee','change_fee']) = '{}'::jsonb
            then '{}'::jsonb else jsonb_build_object('service',(p_product.custom_options->'service') - array['packages','changeFee','change_fee']) end
        when p_product.custom_options ? 'service' then jsonb_build_object('service',p_product.custom_options->'service')
        else '{}'::jsonb
      end
      || case
        when jsonb_typeof(p_product.custom_options->'standard_details') = 'object' then
          case when ((p_product.custom_options->'standard_details') - 'price_model') = '{}'::jsonb
            then '{}'::jsonb else jsonb_build_object('standard_details',(p_product.custom_options->'standard_details') - 'price_model') end
        when p_product.custom_options ? 'standard_details' then jsonb_build_object('standard_details',p_product.custom_options->'standard_details')
        else '{}'::jsonb
      end
    );
$$;
revoke all on function app_private.catalog_non_price_configuration(public.catalog_products) from public, anon;
grant execute on function app_private.catalog_non_price_configuration(public.catalog_products) to authenticated;

create or replace function app_private.guard_catalog_product_write()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  price_changed boolean;
  metadata_changed boolean;
begin
  if current_setting('app.pos_rpc_bypass', true) = 'true'
    and current_user in ('postgres','supabase_admin','service_role') then
    return case when tg_op='DELETE' then old else new end;
  end if;

  if tg_op='DELETE' then
    if not app_private.has_visualcorp_access_orgwide(old.organization_id,'catalog_admin','delete_records') then
      raise exception 'Eliminar productos requiere autorización.' using errcode='42501';
    end if;
    return old;
  end if;

  if tg_op='INSERT' then
    metadata_changed := true;
    price_changed := new.price <> 0 or new.price_inst is not null or new.price_corp is not null
      or new.price_scales is distinct from '[]'::jsonb
      or new.calc_type is distinct from 'unit' or new.currency is distinct from 'USD'
      or (app_private.catalog_price_configuration(new) - array['price','price_scales','calc_type','currency']) <> '{}'::jsonb;
  else
    if old.organization_id is distinct from new.organization_id then
      raise exception 'El producto debe permanecer en su organización.' using errcode='42501';
    end if;
    metadata_changed := app_private.catalog_non_price_configuration(new) is distinct from app_private.catalog_non_price_configuration(old);
    price_changed := app_private.catalog_price_configuration(new) is distinct from app_private.catalog_price_configuration(old);
  end if;

  if metadata_changed and not app_private.has_visualcorp_access_orgwide(new.organization_id,'catalog_admin','edit') then
    raise exception 'Editar la ficha del producto requiere autorización.' using errcode='42501';
  end if;
  if price_changed and not app_private.has_visualcorp_access_orgwide(new.organization_id,'catalog_admin','edit_prices') then
    raise exception 'Cambiar tarifas requiere el permiso de edición de precios.' using errcode='42501';
  end if;
  if new.is_published and (tg_op='INSERT' or not old.is_published)
    and not app_private.has_visualcorp_access_orgwide(new.organization_id,'website','publish_content') then
    raise exception 'Publicar contenido requiere un permiso específico.' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_catalog_product_write() from public, anon, authenticated;
drop trigger if exists vc_access_write_guard on public.catalog_products;
create trigger vc_access_write_guard before insert or update or delete on public.catalog_products
  for each row execute function app_private.guard_catalog_product_write();

drop policy if exists catalog_product_images_insert on storage.objects;
create policy catalog_product_images_insert on storage.objects for insert to authenticated
  with check (bucket_id='catalog-product-images'
    and app_private.has_visualcorp_access_orgwide(
      case when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then (storage.foldername(name))[1]::uuid end,
      'catalog_admin','edit'));
drop policy if exists catalog_product_images_update on storage.objects;
create policy catalog_product_images_update on storage.objects for update to authenticated
  using (bucket_id='catalog-product-images'
    and app_private.has_visualcorp_access_orgwide(
      case when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then (storage.foldername(name))[1]::uuid end,
      'catalog_admin','edit'))
  with check (bucket_id='catalog-product-images'
    and app_private.has_visualcorp_access_orgwide(
      case when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then (storage.foldername(name))[1]::uuid end,
      'catalog_admin','edit'));
drop policy if exists catalog_product_images_delete on storage.objects;
create policy catalog_product_images_delete on storage.objects for delete to authenticated
  using (bucket_id='catalog-product-images'
    and app_private.has_visualcorp_access_orgwide(
      case when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then (storage.foldername(name))[1]::uuid end,
      'catalog_admin','edit'));


-- Catalog links and production recipes may be maintained by a profile
-- authorized for both functions in the affected branch.
do $$
declare
  target text;
  action text;
  operation text;
  condition text;
  check_condition text;
begin
  foreach target in array array['catalog_inventory_links','catalog_material_recipes'] loop
    foreach action in array array['select','insert','update','delete'] loop
      execute format('drop policy if exists %I on public.%I','vc_access_' || action,target);
      execute format('drop policy if exists %I on public.%I','vc_member_' || action,target);
    end loop;
    execute format('drop policy if exists vc_access_member on public.%I',target);
    execute format('drop policy if exists %I on public.%I',target || '_staff_read',target);
    execute format('drop policy if exists %I on public.%I',target || '_admin_write',target);
    execute format('drop policy if exists %I on public.%I',target || '_admin_insert',target);
    execute format('drop policy if exists %I on public.%I',target || '_admin_update',target);

    foreach action in array array['select','insert','update','delete'] loop
      condition := case action
        when 'select' then $expr$(app_private.has_visualcorp_access(organization_id,'catalog_admin','view',branch_id)
          or app_private.has_visualcorp_access(organization_id,'inventory','view',branch_id))$expr$
        when 'delete' then $expr$(app_private.has_visualcorp_access(organization_id,'catalog_admin','delete_records',branch_id)
          and app_private.has_visualcorp_access(organization_id,'inventory','delete_records',branch_id))$expr$
        when 'update' then $expr$(
          (app_private.has_visualcorp_access(organization_id,'catalog_admin','edit',branch_id)
            and app_private.has_visualcorp_access(organization_id,'inventory','edit',branch_id))
          or (app_private.has_visualcorp_access(organization_id,'catalog_admin','delete_records',branch_id)
            and app_private.has_visualcorp_access(organization_id,'inventory','delete_records',branch_id)))$expr$
        else $expr$(app_private.has_visualcorp_access(organization_id,'catalog_admin','edit',branch_id)
          and app_private.has_visualcorp_access(organization_id,'inventory','edit',branch_id))$expr$
      end;
      check_condition := $expr$((active and app_private.has_visualcorp_access(organization_id,'catalog_admin','edit',branch_id)
          and app_private.has_visualcorp_access(organization_id,'inventory','edit',branch_id))
        or (not active and app_private.has_visualcorp_access(organization_id,'catalog_admin','delete_records',branch_id)
          and app_private.has_visualcorp_access(organization_id,'inventory','delete_records',branch_id)))$expr$;
      operation := case action
        when 'insert' then format('with check (%s)',condition)
        when 'update' then format('using (%s) with check (%s)',condition,check_condition)
        else format('using (%s)',condition)
      end;
      execute format('create policy %I on public.%I for %s to authenticated %s','vc_member_' || action,target,action,operation);
      execute format('create policy %I on public.%I as restrictive for %s to authenticated %s',
        'vc_access_' || action,target,action,operation);
    end loop;
  end loop;
end;
$$;

create or replace function app_private.guard_catalog_stock_configuration()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  row_org uuid;
  row_branch uuid;
  row_action text;
begin
  if current_setting('app.pos_rpc_bypass', true) = 'true'
    and current_user in ('postgres','supabase_admin','service_role') then
    return case when tg_op='DELETE' then old else new end;
  end if;
  if tg_op='DELETE' then
    row_org := old.organization_id;
    row_branch := old.branch_id;
    row_action := 'delete_records';
  else
    row_org := new.organization_id;
    row_branch := new.branch_id;
    row_action := 'edit';
    if tg_op='UPDATE' and old.active and not new.active then row_action := 'delete_records'; end if;
    if not exists (
      select 1 from public.catalog_products p
      where p.id=new.catalog_product_id and p.organization_id=row_org
    ) then
      raise exception 'El producto debe pertenecer a la organización del inventario.' using errcode='23503';
    end if;
    if tg_op='UPDATE' and (old.organization_id is distinct from row_org or old.branch_id is distinct from row_branch) then
      raise exception 'El vínculo debe permanecer en la organización y sucursal de origen.' using errcode='42501';
    end if;
  end if;
  if row_branch is null
    or not app_private.has_visualcorp_access(row_org,'catalog_admin',row_action,row_branch)
    or not app_private.has_visualcorp_access(row_org,'inventory',row_action,row_branch) then
    raise exception 'La configuración requiere acceso a Catálogo e Inventario en esta sucursal.' using errcode='42501';
  end if;
  return case when tg_op='DELETE' then old else new end;
end;
$$;
revoke all on function app_private.guard_catalog_stock_configuration() from public, anon, authenticated;

drop trigger if exists vc_access_write_guard on public.catalog_inventory_links;
create trigger vc_access_write_guard before insert or update or delete on public.catalog_inventory_links
  for each row execute function app_private.guard_catalog_stock_configuration();
drop trigger if exists vc_access_write_guard on public.catalog_material_recipes;
create trigger vc_access_write_guard before insert or update or delete on public.catalog_material_recipes
  for each row execute function app_private.guard_catalog_stock_configuration();

-- Groups are shared inventory metadata. Branch grants may read the shared
-- taxonomy, while organization-wide grants are required to change it.
drop policy if exists inventory_groups_read on public.inventory_groups;
drop policy if exists inventory_groups_add on public.inventory_groups;
drop policy if exists inventory_groups_update on public.inventory_groups;
drop policy if exists vc_access_member on public.inventory_groups;
drop policy if exists vc_access_select on public.inventory_groups;
drop policy if exists vc_access_insert on public.inventory_groups;
drop policy if exists vc_access_update on public.inventory_groups;
drop policy if exists vc_access_delete on public.inventory_groups;
create policy vc_access_member on public.inventory_groups for all to authenticated
  using (app_private.has_visualcorp_access(organization_id,'inventory','view'))
  with check (app_private.has_visualcorp_access(organization_id,'inventory','view'));
create policy vc_access_select on public.inventory_groups as restrictive for select to authenticated
  using (app_private.has_visualcorp_access(organization_id,'inventory','view'));
create policy vc_access_insert on public.inventory_groups as restrictive for insert to authenticated
  with check (created_by=(select auth.uid()) and archived_at is null
    and app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit'));
create policy vc_access_update on public.inventory_groups as restrictive for update to authenticated
  using (
    app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit')
    or app_private.has_visualcorp_access_orgwide(organization_id,'inventory','delete_records')
  )
  with check (
    app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit')
    or app_private.has_visualcorp_access_orgwide(organization_id,'inventory','delete_records')
  );
create policy vc_access_delete on public.inventory_groups as restrictive for delete to authenticated
  using (app_private.has_visualcorp_access_orgwide(organization_id,'inventory','delete_records'));
revoke delete on public.inventory_groups,public.catalog_inventory_links,public.catalog_material_recipes
  from public, anon, authenticated;

create or replace function app_private.guard_inventory_status_change()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  archive_changed boolean;
  metadata_changed boolean;
begin
  if current_setting('app.pos_rpc_bypass', true) = 'true'
    and current_user in ('postgres','supabase_admin','service_role') then
    return case when tg_op='DELETE' then old else new end;
  end if;

  if tg_op='INSERT' then
    if new.archived_at is not null or new.created_by is distinct from auth.uid()
      or not app_private.has_visualcorp_access_orgwide(new.organization_id,'inventory','edit') then
      raise exception 'Crear un grupo de inventario requiere autorización.' using errcode='42501';
    end if;
    return new;
  end if;

  if tg_op='DELETE' then
    if not app_private.has_visualcorp_access_orgwide(old.organization_id,'inventory','delete_records') then
      raise exception 'Eliminar grupos de inventario requiere autorización.' using errcode='42501';
    end if;
    return old;
  end if;

  if old.organization_id is distinct from new.organization_id then
    raise exception 'El registro debe permanecer en su organización.' using errcode='42501';
  end if;
  if tg_table_name='inventory_groups' then
    archive_changed := old.archived_at is distinct from new.archived_at and new.archived_at is not null;
    metadata_changed := (to_jsonb(new) - array['updated_at','archived_at']) is distinct from
      (to_jsonb(old) - array['updated_at','archived_at']) or (old.archived_at is not null and new.archived_at is null);
    if archive_changed and exists (
      select 1 from public.inventory_items i
      where i.organization_id=old.organization_id and i.inventory_group_id=old.id and i.active
    ) then
      raise exception 'Retira los artículos activos antes de archivar el grupo.' using errcode='23514';
    end if;
    if metadata_changed and not app_private.has_visualcorp_access_orgwide(new.organization_id,'inventory','edit') then
      raise exception 'Editar un grupo de inventario requiere autorización.' using errcode='42501';
    end if;
  else
    archive_changed := old.active and not new.active;
  end if;
  if archive_changed and not app_private.has_visualcorp_access_orgwide(new.organization_id,'inventory','delete_records') then
    raise exception 'Archivar registros de inventario requiere autorización.' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_inventory_status_change() from public, anon, authenticated;
drop trigger if exists vc_access_write_guard on public.inventory_groups;
create trigger vc_access_write_guard before insert or update or delete on public.inventory_groups
  for each row execute function app_private.guard_inventory_status_change();
drop trigger if exists vc_inventory_status_guard on public.inventory_items;
create trigger vc_inventory_status_guard before update on public.inventory_items
  for each row execute function app_private.guard_inventory_status_change();
drop trigger if exists vc_inventory_status_guard on public.inventory_variants;
create trigger vc_inventory_status_guard before update on public.inventory_variants
  for each row execute function app_private.guard_inventory_status_change();


-- Commercial projections use explicit columns and enforce organization and
-- branch at the database boundary. Private implementations can read the
-- minimum data required even when the caller cannot open either admin module.
create or replace function app_private.list_commercial_catalog(p_organization_id uuid)
returns setof public.public_quote_catalog_products
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
    or not (app_private.has_visualcorp_access(p_organization_id,'sales','view')
      or app_private.has_visualcorp_access(p_organization_id,'quotes','view')) then
    raise exception 'No tienes autorización para consultar el catálogo comercial.' using errcode='42501';
  end if;
  return query
    select p.id, p.name, p.slug, p.description, p.product_type as type,
      p.category_id, p.subcategory_id, coalesce(o.display_category, p.subcategory, p.category_id) as category,
      p.calc_type, p.price, p.price_inst, p.price_corp, p.price_scales, p.custom_options,
      p.currency, p.is_featured as featured, p.is_published,
      coalesce(o.sort_order, p.sort_order) as sort_order,
      coalesce(o.display_image_url, p.image_url) as image,
      coalesce(o.display_images, p.images) as images,
      coalesce(o.display_features, p.features) as features,
      p.sku, p.product_kind
    from public.catalog_products p
    left join public.website_product_overrides o
      on o.organization_id = p.organization_id and o.product_id = p.id
    where p.organization_id=p_organization_id and p.is_published
      and (p.product_kind='service' or coalesce(o.is_published,true))
    order by coalesce(o.sort_order, p.sort_order), p.id;
end;
$$;
revoke all on function app_private.list_commercial_catalog(uuid) from public, anon, authenticated;
grant execute on function app_private.list_commercial_catalog(uuid) to authenticated;

create or replace function public.list_commercial_catalog(p_organization_id uuid)
returns setof public.public_quote_catalog_products
language sql stable security definer set search_path = '' as $$
  select * from app_private.list_commercial_catalog(p_organization_id);
$$;
revoke all on function public.list_commercial_catalog(uuid) from public, anon, authenticated;
grant execute on function public.list_commercial_catalog(uuid) to authenticated;

create or replace function app_private.list_commercial_stock(p_organization_id uuid,p_branch_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if auth.uid() is null or p_branch_id is null
    or not exists (
      select 1 from public.branches b
      where b.id=p_branch_id and b.organization_id=p_organization_id and b.active
    )
    or not (
      app_private.has_visualcorp_access(p_organization_id,'sales','view',p_branch_id)
      or app_private.has_visualcorp_access(p_organization_id,'quotes','view',p_branch_id)
    ) then
    raise exception 'No tienes autorización para consultar disponibilidad en esta sucursal.' using errcode='42501';
  end if;

  with links as (
    select l.catalog_product_id,l.inventory_variant_id,l.branch_id,l.location_code,l.active
    from public.catalog_inventory_links l
    join public.catalog_products p on p.id=l.catalog_product_id and p.organization_id=l.organization_id
    left join public.website_product_overrides o on o.organization_id=p.organization_id and o.product_id=p.id
    where l.organization_id=p_organization_id and l.branch_id=p_branch_id and l.active and p.is_published
      and (p.product_kind='service' or coalesce(o.is_published,true))
  ), recipes as (
    select r.id,r.catalog_product_id,r.inventory_variant_id,r.branch_id,r.location_code,r.calculation_mode,
      r.fulfillment_stage,r.quantity_per_basis,r.waste_percent,r.active
    from public.catalog_material_recipes r
    join public.catalog_products p on p.id=r.catalog_product_id and p.organization_id=r.organization_id
    left join public.website_product_overrides o on o.organization_id=p.organization_id and o.product_id=p.id
    where r.organization_id=p_organization_id and r.branch_id=p_branch_id and r.active and p.is_published
      and (p.product_kind='service' or coalesce(o.is_published,true))
  ), referenced_stock as (
    select inventory_variant_id,branch_id,location_code from links
    union
    select inventory_variant_id,branch_id,location_code from recipes
  ), stock as (
    select ref.inventory_variant_id,ref.branch_id,ref.location_code,i.sku as item_sku,v.sku as variant_sku,
      i.name as item_name,v.label as variant_label,i.base_unit as unit,
      v.attributes->'width_cm' as width_cm,
      jsonb_strip_nulls(jsonb_build_object(
        'width_cm',v.attributes->'width_cm', 'color',v.attributes->'color',
        'size',v.attributes->'size', 'finish',v.attributes->'finish',
        'presentation',v.attributes->'presentation'
      )) as variant_attributes,
      case when not flags.count_pending or flags.opening_balance_intentional then s.quantity end as quantity,
      case when not flags.count_pending then s.quantity-s.reserved_quantity end as available_quantity,
      flags.count_pending,flags.opening_balance_intentional,not (i.active and v.active) as archived
    from referenced_stock ref
    join public.inventory_variants v on v.id=ref.inventory_variant_id and v.organization_id=p_organization_id
    join public.inventory_items i on i.id=v.item_id and i.organization_id=p_organization_id
    left join public.inventory_stock s on s.variant_id=v.id and s.organization_id=p_organization_id
      and s.branch_id=ref.branch_id and s.location_code=ref.location_code
    cross join lateral (
      select
        coalesce(v.attributes->'opening_balance_intentional'='true'::jsonb
          or v.attributes->>'source_status'='opening_balance_intentional',false) as opening_balance_intentional,
        s.variant_id is null or coalesce(v.attributes->'opening_balance_intentional'='true'::jsonb
          or v.attributes->>'source_status'='opening_balance_intentional'
          or (coalesce(v.attributes->>'source_status','') <> 'count_confirmed'
            and (v.attributes->'stock_count_required'='true'::jsonb or v.attributes->>'source_status'='count_pending')),false)
          as count_pending
    ) flags
  )
  select jsonb_build_object(
    'links',coalesce((select jsonb_agg(to_jsonb(l) order by l.catalog_product_id,l.inventory_variant_id,l.location_code) from links l),'[]'::jsonb),
    'recipes',coalesce((select jsonb_agg(to_jsonb(r) order by r.catalog_product_id,r.id) from recipes r),'[]'::jsonb),
    'stock',coalesce((select jsonb_agg(to_jsonb(s) order by s.inventory_variant_id,s.location_code) from stock s),'[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function app_private.list_commercial_stock(uuid,uuid) from public, anon, authenticated;
grant execute on function app_private.list_commercial_stock(uuid,uuid) to authenticated;

create or replace function public.list_commercial_stock(p_organization_id uuid,p_branch_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select app_private.list_commercial_stock(p_organization_id,p_branch_id);
$$;
revoke all on function public.list_commercial_stock(uuid,uuid) from public, anon, authenticated;
grant execute on function public.list_commercial_stock(uuid,uuid) to authenticated;


-- Costs are shared per variant. Scoped cost readers must have both grants
-- for a branch where the variant has stock or an initial assignment.
create or replace function app_private.can_view_inventory_variant_cost(p_org uuid,p_variant uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    (
      app_private.has_visualcorp_access_orgwide(p_org,'inventory_costs','view')
      and app_private.has_visualcorp_access_orgwide(p_org,'inventory_costs','view_costs')
    ) or exists (
      select 1
      from public.inventory_variants v
      join public.inventory_items i on i.id=v.item_id and i.organization_id=v.organization_id
      join public.branches b on b.organization_id=v.organization_id
      where v.id=p_variant and v.organization_id=p_org
        and app_private.has_visualcorp_access(p_org,'inventory_costs','view',b.id)
        and app_private.has_visualcorp_access(p_org,'inventory_costs','view_costs',b.id)
        and (b.id::text=coalesce(v.attributes->>'initial_branch_id',i.custom_fields->>'initial_branch_id')
          or exists (
            select 1 from public.inventory_stock s
            where s.organization_id=p_org and s.variant_id=p_variant and s.branch_id=b.id
          ))
    )
  );
$$;
revoke all on function app_private.can_view_inventory_variant_cost(uuid,uuid) from public, anon, authenticated;
grant execute on function app_private.can_view_inventory_variant_cost(uuid,uuid) to authenticated;

drop policy if exists vc_access_select on public.inventory_item_costs;
create policy vc_access_select on public.inventory_item_costs as restrictive for select to authenticated
  using (app_private.can_view_inventory_variant_cost(organization_id,variant_id));
drop policy if exists vc_access_select on public.inventory_item_cost_history;
create policy vc_access_select on public.inventory_item_cost_history as restrictive for select to authenticated
  using (app_private.can_view_inventory_variant_cost(organization_id,variant_id));

drop policy if exists vc_access_insert on public.inventory_item_costs;
create policy vc_access_insert on public.inventory_item_costs as restrictive for insert to authenticated
  with check (updated_by=(select auth.uid())
    and app_private.has_visualcorp_access_orgwide(organization_id,'inventory_costs','edit')
    and app_private.has_visualcorp_access_orgwide(organization_id,'inventory_costs','edit_costs'));
drop policy if exists vc_access_update on public.inventory_item_costs;
create policy vc_access_update on public.inventory_item_costs as restrictive for update to authenticated
  using (app_private.has_visualcorp_access_orgwide(organization_id,'inventory_costs','edit')
    and app_private.has_visualcorp_access_orgwide(organization_id,'inventory_costs','edit_costs'))
  with check (updated_by=(select auth.uid())
    and app_private.has_visualcorp_access_orgwide(organization_id,'inventory_costs','edit')
    and app_private.has_visualcorp_access_orgwide(organization_id,'inventory_costs','edit_costs'));
drop policy if exists vc_access_delete on public.inventory_item_costs;
create policy vc_access_delete on public.inventory_item_costs as restrictive for delete to authenticated
  using (app_private.has_visualcorp_access_orgwide(organization_id,'inventory_costs','delete_records')
    and app_private.has_visualcorp_access_orgwide(organization_id,'inventory_costs','edit_costs'));

-- Preserve historical costs and use archive operations for inventory metadata.
revoke insert, update, delete on public.inventory_item_cost_history from public, anon, authenticated;
revoke delete on public.inventory_items,public.inventory_variants from public, anon, authenticated;

drop policy if exists vc_scope_select on public.catalog_products;
create policy vc_scope_select on public.catalog_products as restrictive for select to authenticated
  using (app_private.has_visualcorp_access(organization_id,'catalog_admin','view'));
drop policy if exists vc_scope_insert on public.catalog_products;
create policy vc_scope_insert on public.catalog_products as restrictive for insert to authenticated
  with check (app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit'));
drop policy if exists vc_scope_update on public.catalog_products;
create policy vc_scope_update on public.catalog_products as restrictive for update to authenticated
  using (
    app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit')
    or app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit_prices')
  )
  with check (
    app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit')
    or app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','edit_prices')
  );
drop policy if exists vc_scope_delete on public.catalog_products;
create policy vc_scope_delete on public.catalog_products as restrictive for delete to authenticated
  using (app_private.has_visualcorp_access_orgwide(organization_id,'catalog_admin','delete_records'));


create or replace function public.set_inventory_reservation(
  p_variant_id uuid, p_branch_id uuid, p_reserved_quantity numeric,
  p_location_code text default 'MAIN', p_note text default ''
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_org uuid;
  v_location text := coalesce(nullif(trim(p_location_code), ''), 'MAIN');
  v_quantity numeric(14,3);
  v_previous numeric(14,3);
begin
  if (select auth.uid()) is null then raise exception 'Inicia sesión para modificar reservas.'; end if;
  if p_reserved_quantity is null or p_reserved_quantity < 0 then raise exception 'La reserva debe ser cero o mayor.'; end if;
  select organization_id into v_org from public.inventory_variants where id=p_variant_id and active for update;
  if v_org is null or p_branch_id is null or not app_private.has_visualcorp_access(v_org,'inventory','edit',p_branch_id) then raise exception 'No tienes permiso para administrar reservas en esa sucursal.'; end if;
  select quantity,reserved_quantity into v_quantity,v_previous from public.inventory_stock
    where organization_id=v_org and variant_id=p_variant_id and branch_id=p_branch_id and location_code=v_location for update;
  if not found then raise exception 'Registra primero un conteo físico para este artículo y ubicación.'; end if;
  if p_reserved_quantity > v_quantity then raise exception 'La reserva no puede superar las existencias contadas.'; end if;
  update public.inventory_stock set reserved_quantity=p_reserved_quantity,updated_at=now()
    where organization_id=v_org and variant_id=p_variant_id and branch_id=p_branch_id and location_code=v_location;
  insert into public.inventory_reservation_audits (organization_id,variant_id,branch_id,location_code,previous_quantity,reserved_quantity,note,changed_by)
  values (v_org,p_variant_id,p_branch_id,v_location,v_previous,p_reserved_quantity,coalesce(p_note,''),(select auth.uid()));
  return jsonb_build_object('previous_reserved_quantity',v_previous,'reserved_quantity',p_reserved_quantity,'available_quantity',v_quantity-p_reserved_quantity);
end;
$$;
revoke all on function public.set_inventory_reservation(uuid,uuid,numeric,text,text) from public,anon;
grant execute on function public.set_inventory_reservation(uuid,uuid,numeric,text,text) to authenticated;


create or replace function public.assign_catalog_product_skus()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_changed integer := 0;
begin
  select o.id into v_organization_id from public.organizations o where o.slug = 'visual-corp' limit 1;
  if v_organization_id is null then raise exception 'No se encontró la organización Visual Corp.' using errcode = 'P0002'; end if;
  if not app_private.has_visualcorp_access_orgwide(v_organization_id,'catalog_admin','edit') then
    raise exception 'Solo administración puede asignar o modificar códigos de producto.' using errcode = '42501';
  end if;
  with pending as (
    select p.id,
      app_private.catalog_product_sku_prefix(p.product_kind, p.product_type, p.subcategory_id, p.subcategory) as prefix,
      row_number() over (
        partition by app_private.catalog_product_sku_prefix(p.product_kind, p.product_type, p.subcategory_id, p.subcategory)
        order by (p.id = 'rollup_80x200_premium') desc, p.sort_order nulls last, p.name collate "C", p.id
      ) as position
    from public.catalog_products p where p.organization_id = v_organization_id and p.sku = p.id
  ), updated as (
    update public.catalog_products p set sku = pending.prefix || case when pending.position < 1000 then lpad(pending.position::text, 3, '0') else pending.position::text end
    from pending where p.organization_id = v_organization_id and p.id = pending.id and p.sku = p.id returning p.id
  ) select count(*)::integer into v_changed from updated;
  return v_changed;
end;
$$;

-- Branch inventory editors can create a ficha for their branch and finish
-- attaching images during that same creation flow. Shared edits and archive
-- actions use their corresponding organization-wide grants.
create or replace function app_private.can_create_inventory_for_branch(p_org uuid,p_branch text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.branches b
    where b.organization_id=p_org and b.id::text=p_branch and b.active
      and app_private.has_visualcorp_access(p_org,'inventory','edit',b.id)
  );
$$;
revoke all on function app_private.can_create_inventory_for_branch(uuid,text) from public, anon, authenticated;
grant execute on function app_private.can_create_inventory_for_branch(uuid,text) to authenticated;

drop policy if exists vc_access_insert on public.inventory_items;
create policy vc_access_insert on public.inventory_items as restrictive for insert to authenticated
  with check (created_by=(select auth.uid()) and active
    and (app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit')
      or app_private.can_create_inventory_for_branch(organization_id,custom_fields->>'initial_branch_id')));
drop policy if exists vc_access_update on public.inventory_items;
create policy vc_access_update on public.inventory_items as restrictive for update to authenticated
  using (
    app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit')
    or app_private.has_visualcorp_access_orgwide(organization_id,'inventory','delete_records')
    or (created_by=(select auth.uid()) and app_private.can_create_inventory_for_branch(organization_id,custom_fields->>'initial_branch_id'))
  )
  with check (
    app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit')
    or app_private.has_visualcorp_access_orgwide(organization_id,'inventory','delete_records')
    or (created_by=(select auth.uid()) and app_private.can_create_inventory_for_branch(organization_id,custom_fields->>'initial_branch_id'))
  );
drop policy if exists inventory_items_archive_member on public.inventory_items;
create policy inventory_items_archive_member on public.inventory_items for update to authenticated
  using (app_private.has_visualcorp_access_orgwide(organization_id,'inventory','delete_records'))
  with check (app_private.has_visualcorp_access_orgwide(organization_id,'inventory','delete_records'));

create or replace function app_private.guard_inventory_item_write()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare
  archive_changed boolean;
  metadata_changed boolean;
begin
  if current_setting('app.pos_rpc_bypass', true) = 'true'
    and current_user in ('postgres','supabase_admin','service_role') then
    return new;
  end if;
  if tg_op='INSERT' then
    if not (app_private.has_visualcorp_access_orgwide(new.organization_id,'inventory','edit')
      or (new.active and new.created_by=auth.uid()
        and app_private.can_create_inventory_for_branch(new.organization_id,new.custom_fields->>'initial_branch_id'))) then
      raise exception 'Crear la ficha requiere autorización para la sucursal.' using errcode='42501';
    end if;
    return new;
  end if;

  if new.organization_id is distinct from old.organization_id or new.created_by is distinct from old.created_by then
    raise exception 'La organización y el responsable de alta se conservan en la ficha.' using errcode='42501';
  end if;
  archive_changed := old.active and not new.active;
  metadata_changed := (to_jsonb(new) - array['updated_at','active']) is distinct from
    (to_jsonb(old) - array['updated_at','active']) or (not old.active and new.active);
  if archive_changed and not app_private.has_visualcorp_access_orgwide(new.organization_id,'inventory','delete_records') then
    raise exception 'Archivar una ficha de inventario requiere autorización.' using errcode='42501';
  end if;
  if metadata_changed and not app_private.has_visualcorp_access_orgwide(new.organization_id,'inventory','edit')
    and not (
      auth.uid() is not null and old.created_by is not distinct from auth.uid() and old.active and new.active
      and app_private.can_create_inventory_for_branch(old.organization_id,old.custom_fields->>'initial_branch_id')
      and (to_jsonb(new) - array['updated_at','reference_image_url','custom_fields']) =
          (to_jsonb(old) - array['updated_at','reference_image_url','custom_fields'])
      and (new.custom_fields - 'product_image_paths') = (old.custom_fields - 'product_image_paths')
    ) then
    raise exception 'Editar la ficha compartida requiere autorización en toda la organización.' using errcode='42501';
  end if;
  return new;
end;
$$;
revoke all on function app_private.guard_inventory_item_write() from public, anon, authenticated;
drop trigger if exists vc_inventory_status_guard on public.inventory_items;
drop trigger if exists vc_access_write_guard on public.inventory_items;
create trigger vc_access_write_guard before insert or update on public.inventory_items
  for each row execute function app_private.guard_inventory_item_write();

drop policy if exists vc_access_insert on public.inventory_variants;
create policy vc_access_insert on public.inventory_variants as restrictive for insert to authenticated
  with check (active and (
    app_private.has_visualcorp_access_orgwide(organization_id,'inventory','edit')
    or exists (
      select 1 from public.inventory_items i
      where i.id=item_id and i.organization_id=inventory_variants.organization_id and i.active
        and i.custom_fields->>'initial_branch_id'=inventory_variants.attributes->>'initial_branch_id'
        and app_private.can_create_inventory_for_branch(i.organization_id,i.custom_fields->>'initial_branch_id')
    )
  ));

-- The requester must be able to edit inventory in both selected branches.


create or replace function public.create_stock_transfer_request(
 p_from_branch uuid,p_to_branch uuid,p_variant uuid,p_quantity numeric,p_note text default '',
 p_from_location text default 'MAIN',p_to_location text default 'MAIN'
) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_org uuid; v_code text; v_transfer uuid;
begin
 if auth.uid() is null or p_from_branch=p_to_branch or p_quantity is null or p_quantity<=0 then raise exception 'Revisa sucursales y cantidad solicitada.'; end if;
 select organization_id into v_org from public.organizations where slug='visual-corp';
 if not exists(select 1 from public.branches where id=p_from_branch and organization_id=v_org and active)
    or not exists(select 1 from public.branches where id=p_to_branch and organization_id=v_org and active)
    or not exists(select 1 from public.inventory_variants where id=p_variant and organization_id=v_org and active) then raise exception 'Sucursal o variante no válida.'; end if;
 if not (
   app_private.has_visualcorp_access(v_org,'inventory','edit',p_from_branch)
   and app_private.has_visualcorp_access(v_org,'inventory','edit',p_to_branch)
 ) then raise exception 'Solicitar un traslado requiere editar inventario en las dos sucursales.' using errcode='42501'; end if;
 v_code:='TR-'||to_char(now() at time zone 'UTC','YYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6));
 insert into public.stock_transfers(organization_id,transfer_code,from_branch_id,to_branch_id,status,note,requested_by)
 values(v_org,v_code,p_from_branch,p_to_branch,'requested',left(coalesce(p_note,''),1000),auth.uid()) returning id into v_transfer;
 insert into public.stock_transfer_lines(organization_id,transfer_id,variant_id,requested_quantity,from_location_code,to_location_code)
 values(v_org,v_transfer,p_variant,p_quantity,coalesce(nullif(trim(p_from_location),''),'MAIN'),coalesce(nullif(trim(p_to_location),''),'MAIN'));
 insert into public.stock_transfer_events(organization_id,transfer_id,event_type,details,created_by)
 values(v_org,v_transfer,'requested',jsonb_build_object('variant_id',p_variant,'quantity',p_quantity),auth.uid());
 return jsonb_build_object('transfer_id',v_transfer,'transfer_code',v_code,'status','requested');
end $$;
revoke all on function public.create_stock_transfer_request(uuid,uuid,uuid,numeric,text,text,text) from public,anon;
grant execute on function public.create_stock_transfer_request(uuid,uuid,uuid,numeric,text,text,text) to authenticated;

-- Inventory records with physical stock or an initial branch assignment
-- follow that branch's access. Organization-wide readers also see unassigned
-- and legacy records that have yet to be placed.
create or replace function app_private.can_read_inventory_item(
  p_org uuid,p_item uuid,p_variant uuid default null
)
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    app_private.has_visualcorp_access_orgwide(p_org,'inventory','view')
    or exists (
      select 1
      from public.inventory_items i
      join public.branches b on b.organization_id=i.organization_id
      left join public.inventory_variants v
        on v.item_id=i.id and v.organization_id=i.organization_id and (p_variant is null or v.id=p_variant)
      where i.id=p_item and i.organization_id=p_org
        and (p_variant is null or v.id=p_variant)
        and app_private.has_visualcorp_access(p_org,'inventory','view',b.id)
        and (b.id::text=coalesce(v.attributes->>'initial_branch_id',i.custom_fields->>'initial_branch_id')
          or exists (
            select 1 from public.inventory_stock s
            where s.organization_id=p_org and s.variant_id=v.id and s.branch_id=b.id
          ))
    )
  );
$$;
revoke all on function app_private.can_read_inventory_item(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function app_private.can_read_inventory_item(uuid,uuid,uuid) to authenticated;
create or replace function app_private.can_read_inventory_initial_branch(p_org uuid,p_branch text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.branches b
    where b.organization_id=p_org and b.id::text=p_branch
      and app_private.has_visualcorp_access(p_org,'inventory','view',b.id)
  );
$$;
revoke all on function app_private.can_read_inventory_initial_branch(uuid,text) from public, anon, authenticated;
grant execute on function app_private.can_read_inventory_initial_branch(uuid,text) to authenticated;

drop policy if exists vc_access_select on public.inventory_items;
create policy vc_access_select on public.inventory_items as restrictive for select to authenticated
  using (app_private.can_read_inventory_initial_branch(organization_id,custom_fields->>'initial_branch_id')
    or app_private.can_read_inventory_item(organization_id,id));
drop policy if exists vc_access_select on public.inventory_variants;
create policy vc_access_select on public.inventory_variants as restrictive for select to authenticated
  using (app_private.can_read_inventory_initial_branch(organization_id,attributes->>'initial_branch_id')
    or app_private.can_read_inventory_item(organization_id,item_id,id));

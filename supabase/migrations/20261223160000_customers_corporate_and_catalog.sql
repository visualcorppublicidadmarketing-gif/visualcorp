-- Corporate customer classification, account type, business category, and audit fields.
alter table public.customers
  add column if not exists is_corporate boolean not null default false,
  add column if not exists corporate_updated_at timestamptz,
  add column if not exists corporate_updated_by uuid references auth.users(id),
  add column if not exists customer_type text,
  add column if not exists business_category text,
  add column if not exists tags text[] not null default '{}';

create index if not exists idx_customers_org_corporate
  on public.customers (organization_id, is_corporate)
  where is_corporate = true;

create index if not exists idx_customers_org_type_category
  on public.customers (organization_id, customer_type, business_category);

-- Only Owner, Admin, Management (owner/admin/manager) can toggle Corporate status
-- or update formal account classification.
create or replace function public.set_customer_corporate_status(
  p_customer_id uuid,
  p_is_corporate boolean,
  p_customer_type text default null,
  p_business_category text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_customer public.customers%rowtype;
begin
  if v_user is null then
    raise exception 'Inicia sesión para actualizar la clasificación del cliente.' using errcode = '42501';
  end if;

  select * into v_customer
  from public.customers
  where id = p_customer_id
  for update;

  if not found then
    raise exception 'No encontramos el cliente indicado.' using errcode = '22023';
  end if;

  if not app_private.has_org_role(v_customer.organization_id, null, array['owner', 'admin', 'manager']) then
    raise exception 'Solo Gerencia, Admin o Encargados del Local pueden cambiar el estado corporativo.' using errcode = '42501';
  end if;

  update public.customers
  set
    is_corporate = coalesce(p_is_corporate, false),
    corporate_updated_at = now(),
    corporate_updated_by = v_user,
    customer_type = coalesce(nullif(trim(coalesce(p_customer_type, '')), ''), customer_type),
    business_category = coalesce(nullif(trim(coalesce(p_business_category, '')), ''), business_category)
  where id = v_customer.id
  returning * into v_customer;

  return jsonb_build_object(
    'id', v_customer.id,
    'is_corporate', v_customer.is_corporate,
    'corporate_updated_at', v_customer.corporate_updated_at,
    'corporate_updated_by', v_customer.corporate_updated_by,
    'customer_type', v_customer.customer_type,
    'business_category', v_customer.business_category
  );
end;
$$;

revoke all on function public.set_customer_corporate_status(uuid, boolean, text, text) from public, anon;
grant execute on function public.set_customer_corporate_status(uuid, boolean, text, text) to authenticated;

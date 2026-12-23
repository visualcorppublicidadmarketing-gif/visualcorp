-- Public payment methods self-service management for /pagos and /admin/pagos.
-- Allows Visual Corp admins to add, edit, pause, reorder, and remove bank
-- accounts, Deuna/QR wallets, payment links, and cash instructions without code deploys.

create table if not exists public.public_payment_methods (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('bank_transfer', 'qr_wallet', 'payment_link', 'cash')),
  brand_scope text not null default 'visual_corp' check (brand_scope in ('visual_corp', 'gigaprint', 'all')),
  label text not null,
  subtitle text,
  badge text,
  brand_color text default '#64218c',
  account_type text,
  account_number text,
  beneficiary text,
  tax_id text,
  qr_image_url text,
  payment_url text,
  instructions text,
  is_active boolean not null default true,
  is_featured boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists public_payment_methods_org_sort_idx
  on public.public_payment_methods (organization_id, is_active, sort_order, created_at);

alter table public.site_settings
  add column if not exists payment_page_config jsonb not null default '{}'::jsonb;

alter table public.public_payment_methods enable row level security;

grant select on public.public_payment_methods to anon, authenticated;
grant insert, update, delete on public.public_payment_methods to authenticated;

drop policy if exists public_payment_methods_public_read on public.public_payment_methods;
create policy public_payment_methods_public_read
  on public.public_payment_methods
  for select to anon, authenticated
  using (
    is_active = true
    and exists (
      select 1
      from public.organizations org
      where org.id = organization_id
        and org.slug = 'visual-corp'
    )
  );

drop policy if exists public_payment_methods_admin_read on public.public_payment_methods;
create policy public_payment_methods_admin_read
  on public.public_payment_methods
  for select to authenticated
  using (
    app_private.has_visualcorp_access(organization_id, 'website', 'view', null)
    or app_private.has_visualcorp_access(organization_id, 'website', 'edit', null)
  );

drop policy if exists public_payment_methods_admin_insert on public.public_payment_methods;
create policy public_payment_methods_admin_insert
  on public.public_payment_methods
  for insert to authenticated
  with check (app_private.has_visualcorp_access(organization_id, 'website', 'edit', null));

drop policy if exists public_payment_methods_admin_update on public.public_payment_methods;
create policy public_payment_methods_admin_update
  on public.public_payment_methods
  for update to authenticated
  using (app_private.has_visualcorp_access(organization_id, 'website', 'edit', null))
  with check (app_private.has_visualcorp_access(organization_id, 'website', 'edit', null));

drop policy if exists public_payment_methods_admin_delete on public.public_payment_methods;
create policy public_payment_methods_admin_delete
  on public.public_payment_methods
  for delete to authenticated
  using (app_private.has_visualcorp_access(organization_id, 'website', 'edit', null));

-- Idempotent seed of confirmed Visual Corp payment methods from src/lib/publicPaymentDetails.ts.
-- Do NOT seed unconfirmed Gigaprint accounts; admins can add them from /admin/pagos.
set local app.pos_rpc_bypass = 'true';

insert into public.public_payment_methods (
  organization_id,
  kind,
  brand_scope,
  label,
  subtitle,
  badge,
  brand_color,
  account_type,
  account_number,
  beneficiary,
  tax_id,
  instructions,
  is_active,
  is_featured,
  sort_order
)
select
  o.id,
  'bank_transfer',
  'visual_corp',
  'Produbanco',
  'Grupo Promerica',
  'Principal',
  '#187344',
  'Cuenta de ahorros',
  '12006874466',
  'SAROMPRINTER S.A.S.',
  '0993383283001',
  'El banco de origen puede cobrar su propia comisión. Revisa el valor final antes de confirmar la transferencia.',
  true,
  true,
  0
from public.organizations o
where o.slug = 'visual-corp'
  and not exists (
    select 1
    from public.public_payment_methods m
    where m.organization_id = o.id
      and m.kind = 'bank_transfer'
      and m.account_number = '12006874466'
  );

insert into public.public_payment_methods (
  organization_id,
  kind,
  brand_scope,
  label,
  subtitle,
  badge,
  brand_color,
  account_number,
  qr_image_url,
  instructions,
  is_active,
  is_featured,
  sort_order
)
select
  o.id,
  'qr_wallet',
  'visual_corp',
  'Deuna!',
  'Pago inmediato',
  'QR',
  '#63248c',
  '7701974427',
  '/payments/deuna-qr.png',
  'Antes de confirmar, verifica el nombre del beneficiario y el valor en la app.',
  true,
  false,
  1
from public.organizations o
where o.slug = 'visual-corp'
  and not exists (
    select 1
    from public.public_payment_methods m
    where m.organization_id = o.id
      and m.kind = 'qr_wallet'
      and m.account_number = '7701974427'
  );

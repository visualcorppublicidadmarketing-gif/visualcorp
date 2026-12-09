-- Supabase's public-schema defaults grant table-level writes to anon and
-- authenticated. RLS does not protect TRUNCATE, REFERENCES or TRIGGER.
-- Require each future migration to grant only the access its table needs.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated;
-- PostgreSQL grants EXECUTE to PUBLIC on new functions by default; this global
-- revoke is required because schema-specific default privileges cannot subtract it.
alter default privileges for role postgres
  revoke execute on functions from public;

-- Public pages need reads, and unauthenticated quote requests need one narrow
-- insert. No anonymous CRUD or table-wide privileges are required.
revoke all on all tables in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke all on all sequences in schema public from anon;
revoke update on all sequences in schema public from authenticated;

grant select (id, slug) on public.organizations to anon;
-- Security-invoker storefront views need selected source columns. Do not grant
-- table-wide reads: catalog margin metadata and editor attribution are private.
grant select (
  id, organization_id, name, slug, description, product_type, category_id,
  subcategory_id, subcategory, calc_type, price, price_inst, price_corp,
  price_scales, custom_options, currency, is_featured, is_published,
  sort_order, image_url, images, features, product_kind, sku
) on public.catalog_products to anon;
grant select (
  organization_id, product_id, display_name, display_description,
  display_category, display_image_url, display_images, display_features,
  is_published, sort_order
) on public.website_product_overrides to anon;
grant select on public.pages, public.page_blocks, public.promotions, public.services,
  public.site_articles, public.site_settings,
  public.public_catalog_products, public.public_quote_catalog_products to anon;
grant insert (request_type, name, phone, email, service, message, quote_data, company)
  on public.public_requests to anon;

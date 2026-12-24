-- Allow production teams across all areas (Coordinación, Asesoría, Diseño,
-- Impresión, Sublimación, Corte láser, Taller, Cartelera) to view POS sale
-- reference images (public.commercial_document_assets + commercial-document-assets
-- storage bucket) linked to production jobs they are authorized to access.

drop policy if exists production_job_sale_assets_read on public.commercial_document_assets;
create policy production_job_sale_assets_read
  on public.commercial_document_assets
  for select
  to authenticated
  using (
    document_kind = 'sale'
    and exists (
      select 1
      from public.production_jobs j
      where j.organization_id = commercial_document_assets.organization_id
        and j.sale_id = commercial_document_assets.document_id
        and app_private.can_access_production_job_media(j.organization_id, j.id)
    )
  );

drop policy if exists production_job_sale_assets_storage_read on storage.objects;
create policy production_job_sale_assets_storage_read
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'commercial-document-assets'
    and exists (
      select 1
      from public.commercial_document_assets a
      join public.production_jobs j
        on j.organization_id = a.organization_id
       and j.sale_id = a.document_id
      where a.storage_path = storage.objects.name
        and a.document_kind = 'sale'
        and app_private.can_access_production_job_media(j.organization_id, j.id)
    )
  );

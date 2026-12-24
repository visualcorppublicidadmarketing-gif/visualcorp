-- Shared multi-image gallery for production work orders across all areas
-- (Coordinación, Asesoría, Diseño, Impresión, Sublimación, Corte láser, Taller, Cartelera).

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'production-job-media',
  'production-job-media',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.production_job_media (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  job_id uuid not null,
  step_id uuid null references public.production_job_steps(id) on delete set null,
  area_code text not null default 'COORD' check (length(trim(area_code)) between 2 and 16),
  storage_path text not null unique,
  file_name text not null default '' check (length(file_name) <= 240),
  mime_type text not null default 'image/webp' check (length(mime_type) <= 80),
  file_size integer not null default 0 check (file_size >= 0 and file_size <= 10485760),
  caption text not null default '' check (length(caption) <= 500),
  uploaded_by uuid not null references auth.users(id) on delete restrict,
  uploaded_by_name text not null default '' check (length(uploaded_by_name) <= 160),
  created_at timestamptz not null default now(),
  foreign key (job_id, organization_id) references public.production_jobs(id, organization_id) on delete cascade
);

create index if not exists production_job_media_job_idx
  on public.production_job_media (organization_id, job_id, created_at desc);

alter table public.production_job_media enable row level security;

revoke all on public.production_job_media from public, anon;
grant select, insert, delete on public.production_job_media to authenticated;

create or replace function app_private.can_access_production_job_media(
  p_org uuid,
  p_job uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.production_jobs j
    where j.id = p_job
      and j.organization_id = p_org
      and (
        app_private.has_visualcorp_access(j.organization_id, 'workshop', 'view', j.branch_id)
        or app_private.has_visualcorp_access(j.organization_id, 'sales', 'view', j.branch_id)
        or (j.design_group_id is not null and app_private.design_group_access(j.design_group_id))
        or j.advisor_id = (select auth.uid())
      )
  );
$$;

revoke all on function app_private.can_access_production_job_media(uuid, uuid) from public, anon;
grant execute on function app_private.can_access_production_job_media(uuid, uuid) to authenticated;

drop policy if exists production_job_media_select on public.production_job_media;
create policy production_job_media_select
  on public.production_job_media
  for select
  to authenticated
  using (app_private.can_access_production_job_media(organization_id, job_id));

drop policy if exists production_job_media_insert on public.production_job_media;
create policy production_job_media_insert
  on public.production_job_media
  for insert
  to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and storage_path ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](png|jpe?g|webp|gif)$'
    and split_part(storage_path, '/', 1)::uuid = organization_id
    and split_part(storage_path, '/', 2)::uuid = job_id
    and app_private.can_access_production_job_media(organization_id, job_id)
  );

drop policy if exists production_job_media_delete on public.production_job_media;
create policy production_job_media_delete
  on public.production_job_media
  for delete
  to authenticated
  using (
    uploaded_by = (select auth.uid())
    or exists (
      select 1
      from public.production_jobs j
      where j.id = production_job_media.job_id
        and j.organization_id = production_job_media.organization_id
        and app_private.can_coordinate_production(j.organization_id, j.branch_id, (select auth.uid()))
    )
  );

-- Storage RLS for bucket 'production-job-media'
drop policy if exists production_job_media_storage_select on storage.objects;
create policy production_job_media_storage_select
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'production-job-media'
    and split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and split_part(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and app_private.can_access_production_job_media(
      split_part(name, '/', 1)::uuid,
      split_part(name, '/', 2)::uuid
    )
  );

drop policy if exists production_job_media_storage_insert on storage.objects;
create policy production_job_media_storage_insert
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'production-job-media'
    and owner_id = (select auth.uid())::text
    and name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](png|jpe?g|webp|gif)$'
    and app_private.can_access_production_job_media(
      split_part(name, '/', 1)::uuid,
      split_part(name, '/', 2)::uuid
    )
  );

drop policy if exists production_job_media_storage_delete on storage.objects;
create policy production_job_media_storage_delete
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'production-job-media'
    and (
      owner_id = (select auth.uid())::text
      or (
        split_part(name, '/', 1) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and split_part(name, '/', 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        and exists (
          select 1
          from public.production_jobs j
          where j.id = split_part(name, '/', 2)::uuid
            and j.organization_id = split_part(name, '/', 1)::uuid
            and app_private.can_coordinate_production(j.organization_id, j.branch_id, (select auth.uid()))
        )
      )
    )
  );

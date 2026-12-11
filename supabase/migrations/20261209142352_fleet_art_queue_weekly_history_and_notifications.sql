-- Visual Corp Cola de Artes v2.20.0:
-- 1) Historial semanal impreso (retención 7 días solo para impresos/archivados; nunca borrar pendientes)
-- 2) Campos de urgencia, entrega, acabados y carpeta impresa
-- 3) Notificaciones dinámicas a cuenta Google asignada (personnel_records + personnel_account_links)

alter table public.fleet_art_queue
  add column if not exists printed_at timestamptz,
  add column if not exists printed_folder text not null default '',
  add column if not exists is_urgent boolean not null default false,
  add column if not exists delivery_time_text text not null default '',
  add column if not exists finish_tags jsonb not null default '[]'::jsonb,
  add column if not exists urgency_notified_at timestamptz,
  add column if not exists printed_notified_at timestamptz;

alter table public.fleet_art_queue
  drop constraint if exists fleet_art_queue_status_check;

alter table public.fleet_art_queue
  add constraint fleet_art_queue_status_check
  check (status = any (array['pending'::text, 'processing'::text, 'ready'::text, 'failed'::text, 'printed'::text, 'archived'::text]));

-- Reparar filas existentes marcadas 'ready' sin miniatura en Storage
update public.fleet_art_queue
set
  status = 'pending',
  attempts = 0,
  last_error = '',
  lease_expires_at = null,
  updated_at = now()
where status = 'ready'
  and thumb_path is null
  and lower(file_ext) = any (array['.tif', '.tiff', '.png', '.jpg', '.jpeg', '.webp', '.bmp']);

create index if not exists idx_fleet_art_queue_org_branch_status_detected
  on public.fleet_art_queue (organization_id, branch_id, status, detected_at desc);

create index if not exists idx_fleet_art_queue_org_branch_printed_at
  on public.fleet_art_queue (organization_id, branch_id, printed_at desc)
  where status = 'printed';

-- Solo purgar trabajos impresos o archivados con más de 7 días (nunca borrar pendientes sin imprimir)
create or replace function public.purge_expired_art_queue(
  p_organization_id uuid,
  p_branch_id uuid,
  p_keep_date date default (timezone('America/Guayaquil'::text, now()))::date,
  p_retention_days integer default 7
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_keep date := coalesce(p_keep_date, (timezone('America/Guayaquil', now()))::date);
  v_days integer := greatest(1, least(coalesce(p_retention_days, 7), 30));
  v_cutoff timestamptz := now() - make_interval(days => v_days);
  v_paths text[];
  v_count integer := 0;
begin
  if not (
    app_private.has_printer_control_access(p_organization_id, p_branch_id, 'control')
    or app_private.is_active_printer_device(p_organization_id, p_branch_id)
  ) then
    raise exception 'Sin autorización para depurar cola de artes.';
  end if;

  with deleted as (
    delete from public.fleet_art_queue q
    where q.organization_id = p_organization_id
      and q.branch_id = p_branch_id
      and q.status in ('printed', 'archived')
      and coalesce(q.printed_at, q.updated_at, q.detected_at) < v_cutoff
    returning q.thumb_path
  )
  select
    count(*)::integer,
    coalesce(array_agg(thumb_path) filter (where thumb_path is not null and length(thumb_path) > 0), array[]::text[])
  into v_count, v_paths
  from deleted;

  return jsonb_build_object(
    'deleted_count', v_count,
    'deleted_thumb_paths', to_jsonb(v_paths),
    'keep_date', v_keep,
    'retention_days', v_days,
    'cutoff', v_cutoff
  );
end;
$function$;

-- Reclamar miniaturas pendientes de cualquier día (y también impresos de últimos 7 días sin miniatura)
create or replace function public.claim_next_art_queue_job(
  p_organization_id uuid,
  p_branch_id uuid,
  p_device_id uuid default null::uuid,
  p_hostname text default ''::text,
  p_share_key text default null::text,
  p_max_concurrent_per_share integer default 2,
  p_lease_seconds integer default 60
)
returns setof public.fleet_art_queue
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_max_conc integer := greatest(1, least(coalesce(p_max_concurrent_per_share, 2), 8));
  v_lease integer := greatest(15, least(coalesce(p_lease_seconds, 60), 300));
  v_claimed_id uuid;
begin
  if not (
    app_private.has_printer_control_access(p_organization_id, p_branch_id, 'control')
    or app_private.is_active_printer_device(p_organization_id, p_branch_id)
  ) then
    raise exception 'Sin autorización para reclamar trabajos de cola de artes.';
  end if;

  select q.id
  into v_claimed_id
  from public.fleet_art_queue q
  where q.organization_id = p_organization_id
    and q.branch_id = p_branch_id
    and (p_share_key is null or q.share_key = p_share_key)
    and q.attempts < 5
    and (
      q.status = 'pending'
      or (q.status = 'processing' and (q.lease_expires_at is null or q.lease_expires_at < now()))
      or (
        q.status = 'ready'
        and q.thumb_path is null
        and lower(q.file_ext) = any (array['.tif', '.tiff', '.png', '.jpg', '.jpeg', '.webp', '.bmp'])
      )
      or (
        q.status = 'printed'
        and q.thumb_path is null
        and coalesce(q.printed_at, q.updated_at) >= now() - interval '7 days'
        and lower(q.file_ext) = any (array['.tif', '.tiff', '.png', '.jpg', '.jpeg', '.webp', '.bmp'])
      )
    )
    and (
      select count(*)
      from public.fleet_art_queue active_q
      where active_q.organization_id = q.organization_id
        and active_q.branch_id = q.branch_id
        and active_q.share_key = q.share_key
        and active_q.status = 'processing'
        and active_q.lease_expires_at >= now()
    ) < v_max_conc
  order by
    case
      when q.status = 'pending' and q.printed_at is null then 0
      when q.status = 'ready' and q.thumb_path is null then 1
      when q.status = 'processing' then 2
      when q.status = 'printed' and q.thumb_path is null then 3
      else 4
    end,
    q.is_urgent desc,
    q.detected_at asc
  limit 1
  for update skip locked;

  if v_claimed_id is null then
    return;
  end if;

  return query
  update public.fleet_art_queue q
  set
    status = 'processing',
    worker_device_id = p_device_id,
    worker_hostname = left(coalesce(p_hostname, ''), 120),
    lease_expires_at = now() + make_interval(secs => v_lease),
    attempts = q.attempts + 1,
    updated_at = now()
  where q.id = v_claimed_id
  returning q.*;
end;
$function$;

-- Tabla dedicada de notificaciones para Cola de Artes (impresos, urgentes, rezagados)
create table if not exists public.fleet_art_notifications (
  id bigserial primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  branch_id uuid not null,
  art_queue_id uuid references public.fleet_art_queue(id) on delete cascade,
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  advisor_name text not null default '',
  notification_type text not null check (notification_type in ('art_printed', 'art_urgent', 'art_overdue')),
  title text not null check (length(title) >= 2 and length(title) <= 180),
  message text not null check (length(message) <= 600),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint fleet_art_notifications_unique_event unique (art_queue_id, notification_type, recipient_user_id)
);

create index if not exists idx_fleet_art_notifications_recipient_created
  on public.fleet_art_notifications (recipient_user_id, created_at desc);

create index if not exists idx_fleet_art_notifications_org_branch_created
  on public.fleet_art_notifications (organization_id, branch_id, created_at desc);

alter table public.fleet_art_notifications enable row level security;

drop policy if exists fleet_art_notifications_select on public.fleet_art_notifications;
create policy fleet_art_notifications_select
  on public.fleet_art_notifications
  for select
  to public
  using (
    recipient_user_id = auth.uid()
    or app_private.has_printer_control_access(organization_id, branch_id, 'control')
    or app_private.is_active_printer_device(organization_id, branch_id)
  );

drop policy if exists fleet_art_notifications_update on public.fleet_art_notifications;
create policy fleet_art_notifications_update
  on public.fleet_art_notifications
  for update
  to public
  using (
    recipient_user_id = auth.uid()
    or app_private.has_printer_control_access(organization_id, branch_id, 'control')
  )
  with check (
    recipient_user_id = auth.uid()
    or app_private.has_printer_control_access(organization_id, branch_id, 'control')
  );

-- RPC dinámico que resuelve la cuenta Google actualmente asignada a la asesora en Personnel
create or replace function public.notify_art_queue_event(
  p_art_queue_id uuid,
  p_event_type text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_q public.fleet_art_queue%rowtype;
  v_event text := lower(trim(coalesce(p_event_type, '')));
  v_adv_norm text;
  v_adv_canon text;
  v_title text;
  v_msg text;
  v_size_txt text;
  v_mat_txt text;
  v_recipients uuid[] := array[]::uuid[];
  v_extra_recipients uuid[] := array[]::uuid[];
  v_inserted integer := 0;
  v_uid uuid;
begin
  if v_event not in ('art_printed', 'art_urgent', 'art_overdue') then
    raise exception 'Tipo de notificación inválido: %', p_event_type;
  end if;

  select * into v_q
  from public.fleet_art_queue q
  where q.id = p_art_queue_id;

  if not found then
    return jsonb_build_object('ok', false, 'reason', 'Arte no encontrado');
  end if;

  if not (
    app_private.has_printer_control_access(v_q.organization_id, v_q.branch_id, 'control')
    or app_private.is_active_printer_device(v_q.organization_id, v_q.branch_id)
  ) then
    raise exception 'Sin autorización para emitir notificaciones de cola de artes.';
  end if;

  v_adv_norm := regexp_replace(lower(trim(coalesce(v_q.advisor_name, ''))), '[^a-záéíóúñ0-9]', '', 'g');
  v_adv_canon := case
    when v_adv_norm in ('vic', 'vick', 'vicky', 'vicc', 'viccc', 'vicccc', 'victoria') then 'victoria'
    when v_adv_norm in ('karla', 'karala', 'karl') then 'karla'
    when v_adv_norm in ('jessy', 'jessica', 'jesica') then 'jessica'
    when v_adv_norm in ('esteban') then 'esteban'
    when v_adv_norm in ('arianna', 'ariana') then 'arianna'
    when v_adv_norm in ('camila', 'cami') then 'camila'
    when v_adv_norm in ('billy') then 'billy'
    when v_adv_norm in ('jonathan', 'jona') then 'jonathan'
    when v_adv_norm in ('diana') then 'diana'
    when v_adv_norm in ('gonza', 'gonzalo') then 'gonza'
    else v_adv_norm
  end;

  if length(v_adv_norm) >= 2 then
    select coalesce(array_agg(distinct pal.user_id), array[]::uuid[])
    into v_recipients
    from public.personnel_records pr
    join public.personnel_account_links pal
      on pal.personnel_id = pr.id
     and pal.organization_id = pr.organization_id
    left join public.profiles p
      on p.user_id = pal.user_id
    where pr.organization_id = v_q.organization_id
      and pr.status = 'active'
      and (
        lower(coalesce(pr.full_name, '')) like '%' || v_adv_norm || '%'
        or lower(coalesce(pr.full_name, '')) like '%' || v_adv_canon || '%'
        or lower(coalesce(p.full_name, '')) like '%' || v_adv_norm || '%'
        or lower(coalesce(p.full_name, '')) like '%' || v_adv_canon || '%'
      );
  end if;

  if v_event in ('art_urgent', 'art_overdue') then
    select coalesce(array_agg(distinct pal.user_id), array[]::uuid[])
    into v_extra_recipients
    from public.personnel_records pr
    join public.personnel_account_links pal
      on pal.personnel_id = pr.id
     and pal.organization_id = pr.organization_id
    where pr.organization_id = v_q.organization_id
      and pr.status = 'active'
      and (
        lower(coalesce(pr.department, '')) like '%impres%'
        or lower(coalesce(pr.job_title, '')) like '%coordinador%'
        or lower(coalesce(pr.job_title, '')) like '%impres%'
        or lower(coalesce(pr.job_title, '')) like '%admin%'
      );

    v_recipients := array(
      select distinct u
      from unnest(v_recipients || v_extra_recipients) as u
      where u is not null
    );
  end if;

  v_size_txt := case
    when v_q.width_cm is not null and v_q.height_cm is not null
      then format('%s×%s cm (%sV)', v_q.width_cm, v_q.height_cm, coalesce(v_q.copies, 1))
    else format('%s copias', coalesce(v_q.copies, 1))
  end;
  v_mat_txt := coalesce(nullif(v_q.material_label, ''), nullif(upper(v_q.material_code), ''), 'Material sin especificar');

  if v_event = 'art_printed' then
    v_title := left(format('Arte impreso: %s', coalesce(nullif(v_q.job_title, ''), v_q.file_name)), 180);
    v_msg := left(format('%s · %s · Asesor: %s%s',
      v_mat_txt,
      v_size_txt,
      coalesce(nullif(v_q.advisor_name, ''), 'Sin asignar'),
      case when length(coalesce(v_q.printed_folder, '')) > 0 then ' · Carpeta: ' || v_q.printed_folder else '' end
    ), 600);
  elsif v_event = 'art_urgent' then
    v_title := left(format('URGENTE en cola: %s', coalesce(nullif(v_q.job_title, ''), v_q.file_name)), 180);
    v_msg := left(format('%s · %s · Asesor: %s%s',
      v_mat_txt,
      v_size_txt,
      coalesce(nullif(v_q.advisor_name, ''), 'Sin asignar'),
      case when length(coalesce(v_q.delivery_time_text, '')) > 0 then ' · Entrega: ' || v_q.delivery_time_text else '' end
    ), 600);
  else
    v_title := left(format('Arte rezagado sin imprimir: %s', coalesce(nullif(v_q.job_title, ''), v_q.file_name)), 180);
    v_msg := left(format('Lleva esperando en New Artes Finales · %s · %s · Asesor: %s',
      v_mat_txt,
      v_size_txt,
      coalesce(nullif(v_q.advisor_name, ''), 'Sin asignar')
    ), 600);
  end if;

  foreach v_uid in array v_recipients loop
    insert into public.fleet_art_notifications (
      organization_id,
      branch_id,
      art_queue_id,
      recipient_user_id,
      advisor_name,
      notification_type,
      title,
      message,
      metadata
    ) values (
      v_q.organization_id,
      v_q.branch_id,
      v_q.id,
      v_uid,
      coalesce(v_q.advisor_name, ''),
      v_event,
      v_title,
      v_msg,
      jsonb_build_object(
        'file_name', v_q.file_name,
        'job_title', v_q.job_title,
        'material_code', v_q.material_code,
        'material_label', v_q.material_label,
        'advisor_name', v_q.advisor_name,
        'designer_name', v_q.designer_name,
        'printed_folder', v_q.printed_folder,
        'thumb_path', v_q.thumb_path
      )
    )
    on conflict (art_queue_id, notification_type, recipient_user_id) do nothing;

    if found then
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  if v_event = 'art_printed' then
    update public.fleet_art_queue set printed_notified_at = now() where id = v_q.id;
  else
    update public.fleet_art_queue set urgency_notified_at = now() where id = v_q.id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'event_type', v_event,
    'matched_users', coalesce(array_length(v_recipients, 1), 0),
    'inserted_count', v_inserted
  );
end;
$function$;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'fleet_art_queue'
  ) then
    alter publication supabase_realtime add table public.fleet_art_queue;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'fleet_art_notifications'
  ) then
    alter publication supabase_realtime add table public.fleet_art_notifications;
  end if;
end
$$;

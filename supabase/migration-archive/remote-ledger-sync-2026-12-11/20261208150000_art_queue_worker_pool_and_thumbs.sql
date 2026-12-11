-- Art Queue, Distributed Worker Pool, PC Role Mapping & Ephemeral WebP Thumbnails (24h TTL)

CREATE TABLE IF NOT EXISTS public.fleet_pc_roles_map (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  hostname_pattern text NOT NULL,
  designer_name text NOT NULL DEFAULT '',
  default_advisor_name text NOT NULL DEFAULT '',
  assignment_mode text NOT NULL DEFAULT 'paired' CHECK (assignment_mode IN ('paired', 'dynamic_pool')),
  active boolean NOT NULL DEFAULT true,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS fleet_pc_roles_map_org_branch_host_uidx
  ON public.fleet_pc_roles_map (organization_id, branch_id, lower(hostname_pattern));

ALTER TABLE public.fleet_pc_roles_map ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fleet_pc_roles_map_select ON public.fleet_pc_roles_map;
CREATE POLICY fleet_pc_roles_map_select ON public.fleet_pc_roles_map
  FOR SELECT
  USING (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    OR app_private.is_active_printer_device(organization_id, branch_id)
  );

DROP POLICY IF EXISTS fleet_pc_roles_map_manage_insert ON public.fleet_pc_roles_map;
CREATE POLICY fleet_pc_roles_map_manage_insert ON public.fleet_pc_roles_map
  FOR INSERT
  WITH CHECK (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

DROP POLICY IF EXISTS fleet_pc_roles_map_manage_update ON public.fleet_pc_roles_map;
CREATE POLICY fleet_pc_roles_map_manage_update ON public.fleet_pc_roles_map
  FOR UPDATE
  USING (app_private.has_printer_control_access(organization_id, branch_id, 'manage'))
  WITH CHECK (app_private.has_printer_control_access(organization_id, branch_id, 'manage'));

DROP POLICY IF EXISTS fleet_pc_roles_map_manage_delete ON public.fleet_pc_roles_map;
CREATE POLICY fleet_pc_roles_map_manage_delete ON public.fleet_pc_roles_map
  FOR DELETE
  USING (app_private.has_printer_control_access(organization_id, branch_id, 'manage'));


CREATE TABLE IF NOT EXISTS public.fleet_art_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  branch_id uuid NOT NULL,
  queue_date date NOT NULL DEFAULT (timezone('America/Guayaquil', now()))::date,
  share_key text NOT NULL DEFAULT 'default',
  file_key text NOT NULL,
  file_name text NOT NULL,
  file_ext text NOT NULL DEFAULT '',
  file_size_bytes bigint NOT NULL DEFAULT 0,
  file_mtime_at timestamptz,
  detected_at timestamptz NOT NULL DEFAULT now(),
  material_code text NOT NULL DEFAULT '',
  material_label text NOT NULL DEFAULT '',
  job_title text NOT NULL DEFAULT '',
  width_cm numeric(10, 2),
  height_cm numeric(10, 2),
  copies integer NOT NULL DEFAULT 1,
  total_sqm numeric(12, 4),
  advisor_name text NOT NULL DEFAULT '',
  designer_name text NOT NULL DEFAULT '',
  source_hostname text NOT NULL DEFAULT '',
  source_owner text NOT NULL DEFAULT '',
  tags jsonb NOT NULL DEFAULT '[]'::jsonb,
  tiff_meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'ready', 'failed', 'archived')),
  thumb_path text,
  thumb_size_bytes integer,
  worker_device_id uuid,
  worker_hostname text NOT NULL DEFAULT '',
  lease_expires_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  last_error text NOT NULL DEFAULT '',
  processed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS fleet_art_queue_unique_day_file_uidx
  ON public.fleet_art_queue (organization_id, branch_id, queue_date, file_key);

CREATE INDEX IF NOT EXISTS fleet_art_queue_lookup_idx
  ON public.fleet_art_queue (organization_id, branch_id, queue_date, status, detected_at DESC);

ALTER TABLE public.fleet_art_queue ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fleet_art_queue_select ON public.fleet_art_queue;
CREATE POLICY fleet_art_queue_select ON public.fleet_art_queue
  FOR SELECT
  USING (
    app_private.has_printer_control_access(organization_id, branch_id, 'view')
    OR app_private.is_active_printer_device(organization_id, branch_id)
  );

DROP POLICY IF EXISTS fleet_art_queue_insert ON public.fleet_art_queue;
CREATE POLICY fleet_art_queue_insert ON public.fleet_art_queue
  FOR INSERT
  WITH CHECK (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    OR app_private.is_active_printer_device(organization_id, branch_id)
  );

DROP POLICY IF EXISTS fleet_art_queue_update ON public.fleet_art_queue;
CREATE POLICY fleet_art_queue_update ON public.fleet_art_queue
  FOR UPDATE
  USING (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    OR app_private.is_active_printer_device(organization_id, branch_id)
  )
  WITH CHECK (
    app_private.has_printer_control_access(organization_id, branch_id, 'control')
    OR app_private.is_active_printer_device(organization_id, branch_id)
  );

DROP POLICY IF EXISTS fleet_art_queue_delete ON public.fleet_art_queue;
CREATE POLICY fleet_art_queue_delete ON public.fleet_art_queue
  FOR DELETE
  USING (
    app_private.has_printer_control_access(organization_id, branch_id, 'manage')
    OR app_private.is_active_printer_device(organization_id, branch_id)
  );


INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'art-queue-thumbs',
  'art-queue-thumbs',
  false,
  524288,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS art_queue_thumbs_select ON storage.objects;
CREATE POLICY art_queue_thumbs_select ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'art-queue-thumbs'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      app_private.has_printer_control_access(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid,
        'view'
      )
      OR app_private.is_active_printer_device(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid
      )
    )
  );

DROP POLICY IF EXISTS art_queue_thumbs_insert ON storage.objects;
CREATE POLICY art_queue_thumbs_insert ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'art-queue-thumbs'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      app_private.has_printer_control_access(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid,
        'control'
      )
      OR app_private.is_active_printer_device(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid
      )
    )
  );

DROP POLICY IF EXISTS art_queue_thumbs_update ON storage.objects;
CREATE POLICY art_queue_thumbs_update ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'art-queue-thumbs'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      app_private.has_printer_control_access(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid,
        'control'
      )
      OR app_private.is_active_printer_device(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid
      )
    )
  )
  WITH CHECK (
    bucket_id = 'art-queue-thumbs'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      app_private.has_printer_control_access(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid,
        'control'
      )
      OR app_private.is_active_printer_device(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid
      )
    )
  );

DROP POLICY IF EXISTS art_queue_thumbs_delete ON storage.objects;
CREATE POLICY art_queue_thumbs_delete ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'art-queue-thumbs'
    AND (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      app_private.has_printer_control_access(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid,
        'control'
      )
      OR app_private.is_active_printer_device(
        ((storage.foldername(name))[1])::uuid,
        ((storage.foldername(name))[2])::uuid
      )
    )
  );


CREATE OR REPLACE FUNCTION public.claim_next_art_queue_job(
  p_organization_id uuid,
  p_branch_id uuid,
  p_device_id uuid DEFAULT NULL,
  p_hostname text DEFAULT '',
  p_share_key text DEFAULT NULL,
  p_max_concurrent_per_share integer DEFAULT 2,
  p_lease_seconds integer DEFAULT 60
)
RETURNS SETOF public.fleet_art_queue
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_today date := (timezone('America/Guayaquil', now()))::date;
  v_max_conc integer := greatest(1, least(coalesce(p_max_concurrent_per_share, 2), 8));
  v_lease integer := greatest(15, least(coalesce(p_lease_seconds, 60), 300));
  v_claimed_id uuid;
BEGIN
  IF NOT (
    app_private.has_printer_control_access(p_organization_id, p_branch_id, 'control')
    OR app_private.is_active_printer_device(p_organization_id, p_branch_id)
  ) THEN
    RAISE EXCEPTION 'Sin autorización para reclamar trabajos de cola de artes.';
  END IF;

  SELECT q.id
  INTO v_claimed_id
  FROM public.fleet_art_queue q
  WHERE q.organization_id = p_organization_id
    AND q.branch_id = p_branch_id
    AND q.queue_date = v_today
    AND (p_share_key IS NULL OR q.share_key = p_share_key)
    AND q.attempts < 4
    AND (
      q.status = 'pending'
      OR (q.status = 'processing' AND (q.lease_expires_at IS NULL OR q.lease_expires_at < now()))
    )
    AND (
      SELECT count(*)
      FROM public.fleet_art_queue active_q
      WHERE active_q.organization_id = q.organization_id
        AND active_q.branch_id = q.branch_id
        AND active_q.queue_date = q.queue_date
        AND active_q.share_key = q.share_key
        AND active_q.status = 'processing'
        AND active_q.lease_expires_at >= now()
    ) < v_max_conc
  ORDER BY
    CASE WHEN q.status = 'pending' THEN 0 ELSE 1 END,
    q.detected_at ASC
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_claimed_id IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  UPDATE public.fleet_art_queue q
  SET
    status = 'processing',
    worker_device_id = p_device_id,
    worker_hostname = left(coalesce(p_hostname, ''), 120),
    lease_expires_at = now() + make_interval(secs => v_lease),
    attempts = q.attempts + 1,
    updated_at = now()
  WHERE q.id = v_claimed_id
  RETURNING q.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_next_art_queue_job(uuid, uuid, uuid, text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_next_art_queue_job(uuid, uuid, uuid, text, text, integer, integer) TO authenticated;


CREATE OR REPLACE FUNCTION public.purge_expired_art_queue(
  p_organization_id uuid,
  p_branch_id uuid,
  p_keep_date date DEFAULT (timezone('America/Guayaquil', now()))::date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_keep date := coalesce(p_keep_date, (timezone('America/Guayaquil', now()))::date);
  v_paths text[];
  v_count integer := 0;
BEGIN
  IF NOT (
    app_private.has_printer_control_access(p_organization_id, p_branch_id, 'control')
    OR app_private.is_active_printer_device(p_organization_id, p_branch_id)
  ) THEN
    RAISE EXCEPTION 'Sin autorización para depurar cola de artes.';
  END IF;

  WITH deleted AS (
    DELETE FROM public.fleet_art_queue q
    WHERE q.organization_id = p_organization_id
      AND q.branch_id = p_branch_id
      AND q.queue_date < v_keep
    RETURNING q.thumb_path
  )
  SELECT
    count(*)::integer,
    coalesce(array_agg(thumb_path) FILTER (WHERE thumb_path IS NOT NULL AND length(thumb_path) > 0), ARRAY[]::text[])
  INTO v_count, v_paths
  FROM deleted;

  RETURN jsonb_build_object(
    'deleted_count', v_count,
    'deleted_thumb_paths', to_jsonb(v_paths),
    'keep_date', v_keep
  );
END;
$$;

REVOKE ALL ON FUNCTION public.purge_expired_art_queue(uuid, uuid, date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.purge_expired_art_queue(uuid, uuid, date) TO authenticated;

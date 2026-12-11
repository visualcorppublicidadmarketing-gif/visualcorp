INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'art-queue-thumbs',
  'art-queue-thumbs',
  false,
  524288,
  ARRAY['image/webp', 'image/jpeg', 'image/png']
)
ON CONFLICT (id) DO NOTHING;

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

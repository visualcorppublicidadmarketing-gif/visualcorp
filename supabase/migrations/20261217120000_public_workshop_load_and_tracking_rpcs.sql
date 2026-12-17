-- Privacy-safe public RPCs for Quote Configurator load indicator and Order Tracking live status
-- Zero filenames, zero customer PII, zero private costs exposed.

CREATE OR REPLACE FUNCTION public.get_public_workshop_queue_load()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pending_count integer := 0;
  v_pending_sqm numeric := 0;
  v_active_printers integer := 0;
  v_roll_widths numeric[] := ARRAY[]::numeric[];
  v_est_hours numeric := 0;
  v_load_level text := 'low';
BEGIN
  SELECT
    count(*)::integer,
    COALESCE(sum(COALESCE(total_sqm, CASE WHEN width_cm > 0 AND height_cm > 0 THEN (width_cm * height_cm * GREATEST(1, COALESCE(copies, 1))) / 10000.0 ELSE 0 END)), 0)
  INTO v_pending_count, v_pending_sqm
  FROM public.fleet_art_queue
  WHERE status IN ('pending', 'processing', 'ready');

  SELECT count(*)::integer
  INTO v_active_printers
  FROM public.fleet_device_telemetry
  WHERE updated_at > now() - interval '5 minutes'
    AND (daily_printed_sqm IS NOT NULL OR active_print_speed_mode IS NOT NULL OR active_print_eta_seconds IS NOT NULL);

  SELECT COALESCE(array_agg(DISTINCT roll_width_cm ORDER BY roll_width_cm), ARRAY[]::numeric[])
  INTO v_roll_widths
  FROM public.fleet_consumables_stock
  WHERE kind = 'roll' AND roll_width_cm IS NOT NULL AND roll_width_cm > 0;

  v_est_hours := round((v_pending_sqm / GREATEST(1, v_active_printers) / 14.0)::numeric, 1);
  IF v_pending_sqm >= 80 OR v_est_hours >= 4.0 THEN
    v_load_level := 'high';
  ELSIF v_pending_sqm >= 25 OR v_est_hours >= 1.5 THEN
    v_load_level := 'medium';
  ELSE
    v_load_level := 'low';
  END IF;

  RETURN jsonb_build_object(
    'pending_count', v_pending_count,
    'pending_sqm', round(v_pending_sqm::numeric, 2),
    'estimated_hours', v_est_hours,
    'load_level', v_load_level,
    'active_printers', v_active_printers,
    'roll_widths_cm', to_jsonb(v_roll_widths),
    'updated_at', now()
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_workshop_queue_load() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_order_live_print(p_order_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean text := upper(trim(COALESCE(p_order_code, '')));
  v_result jsonb := '[]'::jsonb;
BEGIN
  IF length(v_clean) < 2 THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(row_obj ORDER BY detected_at DESC), '[]'::jsonb)
  INTO v_result
  FROM (
    SELECT
      detected_at,
      jsonb_build_object(
        'material_label', COALESCE(NULLIF(material_label, ''), NULLIF(material_code, ''), 'Gran Formato'),
        'width_cm', width_cm,
        'height_cm', height_cm,
        'copies', GREATEST(1, COALESCE(copies, 1)),
        'total_sqm', total_sqm,
        'status', status,
        'printed_at', printed_at,
        'scheduled_start_at', scheduled_start_at,
        'is_urgent', COALESCE(is_urgent, false)
      ) AS row_obj
    FROM public.fleet_art_queue
    WHERE upper(trim(COALESCE(order_code, ''))) = v_clean
    ORDER BY detected_at DESC
    LIMIT 20
  ) sub;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_order_live_print(text) TO anon, authenticated;

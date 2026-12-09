-- Persistencia compartida para entrada TIFF desde W:, medidas separadas (nombre vs PrintExp) y confirmacion de operador
ALTER TABLE public.fleet_hotfolder_events
  ADD COLUMN IF NOT EXISTS file_modified_at timestamptz,
  ADD COLUMN IF NOT EXISTS filename_measure text,
  ADD COLUMN IF NOT EXISTS printexp_measure text,
  ADD COLUMN IF NOT EXISTS operator_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS operator_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS operator_confirmed_by text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fleet_hotfolder_events_operator_status_check'
  ) THEN
    ALTER TABLE public.fleet_hotfolder_events
      ADD CONSTRAINT fleet_hotfolder_events_operator_status_check
      CHECK (operator_status IN ('pending', 'confirmed_ok', 'reprint', 'canceled'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS fleet_hotfolder_events_op_status_idx
  ON public.fleet_hotfolder_events (organization_id, branch_id, operator_status, created_at DESC);

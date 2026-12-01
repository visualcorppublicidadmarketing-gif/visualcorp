-- Extend only the one-time enrollment window. A successfully enrolled device
-- keeps its own persisted session until it is revoked from the control panel.
alter table public.printer_pairing_codes
  alter column expires_at set default (now() + interval '24 hours');

alter table public.printer_pairing_codes
  drop constraint if exists printer_pairing_codes_check,
  add constraint printer_pairing_codes_check
    check (expires_at > created_at and expires_at <= created_at + interval '24 hours');

comment on table public.printer_pairing_codes is
  '24-hour one-use enrollment digests. The raw pairing code is never stored; reservation/consumption is service-role-only.';

drop policy if exists printer_pairing_codes_issue on public.printer_pairing_codes;
create policy printer_pairing_codes_issue
  on public.printer_pairing_codes for insert to authenticated
  with check (
    issued_by = (select auth.uid())
    and attempt_count = 0
    and reservation_id is null
    and consumed_at is null
    and revoked_at is null
    and expires_at > now()
    and expires_at <= now() + interval '24 hours'
    and app_private.has_printer_control_access(organization_id, branch_id, 'manage')
  );

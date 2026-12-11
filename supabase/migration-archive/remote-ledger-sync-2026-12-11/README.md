# Supabase migration history reconciliation — 2026-12-11

Project: `visualcorp-suite` (`iomdmclkimfmvlzcrkyz`). Source of truth: rows in `supabase_migrations.schema_migrations` read from the connected Visual Corp Supabase project on 2026-12-11.

The remote ledger contained 236 applied versions. The active local migration folder had 234 SQL files and several historical files whose timestamps or contents did not match the applied version. These copies are preserved here so the active `supabase/migrations` folder can match the remote ledger exactly. Do not execute files from this archive.

Canonical files in `supabase/migrations` were restored from the SQL statements stored in the remote ledger. No SQL was applied to the database during this reconciliation.

| Archived source | Canonical applied version | Comparison |
| --- | --- | --- |
| 20261201061500_printer_control_multibranch.sql | 20261201062934_printer_control_multibranch.sql | Same normalized SQL |
| 20261201154500_printer_device_enrollment_recovery.sql | 20261201165251_printer_device_enrollment_recovery.sql | Same normalized SQL |
| 20261201180000_printer_device_hardware_diagnostics.sql | 20261201190241_printer_device_hardware_diagnostics.sql | Same normalized SQL |
| 20261202140000_workshop_v24_support_power_cleanup.sql | 20261202140904_workshop_v24_support_power_cleanup.sql | Same normalized SQL |
| 20261202153000_printer_zero_friction_qr_and_delete.sql | 20261202144616_printer_zero_friction_qr_sessions_and_policy.sql | Same normalized SQL |
| 20261205140602_printer_private_remote_evidence.sql | 20261205145526_printer_private_remote_evidence.sql | Same normalized SQL |
| 20261205180006_fleet_tailscale_pin.sql | 20261208165719_fleet_tailscale_pin.sql | Remote-applied SQL differs; canonical copy restored |
| 20261208150000_art_queue_worker_pool_and_thumbs.sql | 20261208145507_art_queue_tables_and_rpcs.sql; 20261208145524_art_queue_storage_bucket.sql; 20261209175709_fix_zero_touch_rpc_device_auth.sql | Replaced by three remote-applied versions |
| 20261208190000_fleet_tailscale_pin_admin_and_packages_bucket.sql | 20261208165814_fleet_tailscale_pin_admin_and_packages_bucket.sql | Same normalized SQL |
| 20261208210000_fleet_auto_tailscale_remote_scripts_and_people.sql | 20261208191109_fleet_auto_tailscale_remote_scripts_and_people.sql | Same normalized SQL |
| 20261209140000_fleet_tailscale_indefinite_and_oauth.sql | 20261209140926_fleet_tailscale_indefinite_and_oauth.sql | Same normalized SQL |
| 20261209160000_fleet_art_queue_weekly_history_and_notifications.sql | 20261209142352_fleet_art_queue_weekly_history_and_notifications.sql | Same normalized SQL |
| 20261209173000_fleet_art_queue_pos_traceability.sql | 20261209160544_fleet_art_queue_pos_traceability.sql | Remote-applied SQL differs; canonical copy restored |
| 20261209181500_fleet_storage_rls_and_tailscale_fixes.sql | 20261209171128_fleet_storage_rls_and_tailscale_fixes.sql | Same normalized SQL |
| 20261209190000_fleet_zero_touch_vault_and_remote_desktop.sql | 20261209172950_fleet_zero_touch_vault_and_remote_desktop.sql | Same normalized SQL |
| 20261210120000_catalog_etiquetas_vinil.sql | 20261210162824_20261210120000_catalog_etiquetas_vinil.sql | Same normalized SQL |

The remote-only migration `20261209175709_fix_zero_touch_rpc_device_auth` had no standalone local file before this sync; it is now present in the active folder.

The existing local file `20261201164200_purchasing_equipment_integrity.sql` was renamed to `20261201164200_20261201153000_purchasing_equipment_integrity.sql` so both version and migration name match the remote ledger. Its normalized SQL was verified identical to the applied remote statements.

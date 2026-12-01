import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { encodeSetupPayload, normalizePairCode } from '../src/features/tools/printer-remote/protocol.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const edgePath = path.join(root, 'supabase', 'functions', 'printer-device-enroll', 'index.ts');
const migrationPath = path.join(root, 'supabase', 'migrations', '20261201154500_printer_device_enrollment_recovery.sql');
const edgeSource = fs.readFileSync(edgePath, 'utf8');
const migration = fs.readFileSync(migrationPath, 'utf8');

test('la clave completa conserva el código y solo incluye la llave pública', () => {
  const code = 'VC-ABCDEFGH-JKMNPQRS-23456789';
  const url = 'https://project.supabase.co';
  const key = 'publishable-key';
  const quickLink = encodeSetupPayload({ code, url, key });
  const parsed = new URL(quickLink);
  const payload = JSON.parse(Buffer.from(parsed.searchParams.get('d'), 'base64url').toString('utf8'));

  assert.equal(parsed.protocol, 'vc-letop:');
  assert.equal(payload.code, code);
  assert.equal(payload.url, url);
  assert.equal(payload.key, key);
  assert.equal(normalizePairCode(code), code);
  assert.equal(Object.hasOwn(payload, 'service_role'), false);
});

test('la respuesta Edge conserva compatibilidad de tokens con Windows 2.2.0', () => {
  assert.match(edgeSource, /accessToken,\s*\r?\n\s*refreshToken,/);
  assert.match(edgeSource, /access_token:\s*accessToken/);
  assert.match(edgeSource, /refresh_token:\s*refreshToken/);
});

test('reintento reemplaza identidad del mismo equipo sin cambiar sucursal ni tipo', () => {
  assert.match(edgeSource, /from\('printer_controller_devices'\)/);
  assert.match(edgeSource, /deviceEmail\(String\(reservation\.reservation_id\)\)/);
  assert.match(edgeSource, /device-\$\{enrollmentId\}@printer-devices\.visualcorp\.invalid/);
  assert.match(migration, /on conflict \(id\) do update/i);
  assert.match(migration, /current_device\.organization_id = excluded\.organization_id/i);
  assert.match(migration, /current_device\.branch_id = excluded\.branch_id/i);
  assert.match(migration, /current_device\.device_type = excluded\.device_type/i);
  assert.match(migration, /bridge_device_id <> p_device_id/i);
});

test('retirar impresora desactiva vínculo sin borrar activos ni historial', () => {
  assert.match(migration, /function public\.retire_printer_control_asset\(p_asset_id uuid\)/i);
  assert.match(migration, /set active = false,/i);
  assert.match(migration, /set status = 'Retirado'/i);
  assert.doesNotMatch(migration, /delete from public\.equipment_assets/i);
  assert.doesNotMatch(migration, /delete from public\.printer_remote_commands/i);
});

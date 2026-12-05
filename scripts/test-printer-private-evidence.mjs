import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(
  new URL('../supabase/migrations/20261205140602_printer_private_remote_evidence.sql', import.meta.url),
  'utf8',
);
const uid = (id) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`;
const ids = {
  requester: uid(1), otherManager: uid(2), operator: uid(3), bridge: uid(4),
  wrongBridge: uid(5), organization: uid(6), branch: uid(7), target: uid(8), printer: uid(9),
  device: uid(10), shot: uid(11), inspection: uid(12), diagnostics: uid(13),
};
const forbiddenTable = /permission denied/;

test('private evidence requires a linked Windows bridge and current requester permission', async () => {
  const db = await PGlite.create();
  try {
    // Minimal fixture for the preceding Suite migrations, with a no-op Cron scheduler.
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create schema cron;
      create schema app_private;
      grant usage on schema auth, app_private to authenticated;
      create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
      create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
      create table public.printer_controller_devices (
        id uuid primary key, organization_id uuid, branch_id uuid, auth_user_id uuid,
        status text, device_type text
      );
      create table public.printer_remote_commands (
        id uuid primary key, requested_by uuid, organization_id uuid, branch_id uuid,
        target_id uuid, printer_asset_id uuid, device_id uuid, source text,
        status text default 'queued', expires_at timestamptz default now() + interval '2 minutes',
        action_key text constraint printer_remote_commands_action_key_check check (length(action_key) > 0),
        ack_payload jsonb
      );
      create table app_private.managers (id uuid primary key);
      insert into app_private.managers values ('${ids.requester}'), ('${ids.otherManager}');
      create function app_private.has_printer_control_access(uuid, uuid, text)
      returns boolean language sql stable security definer as
      $$select $1 = '${ids.organization}' and $2 = '${ids.branch}' and $3 = 'manage'
        and exists(select 1 from app_private.managers where id = auth.uid())$$;
      create function app_private.is_active_printer_target(uuid, uuid, uuid, uuid, uuid)
      returns boolean language sql stable security definer as
      $$select $1 = '${ids.organization}' and $2 = '${ids.branch}' and $3 = '${ids.target}'
        and $4 = '${ids.printer}' and $5 = '${ids.device}'
        and exists(select 1 from public.printer_controller_devices where id = $5 and status = 'active')$$;
      alter table public.printer_remote_commands enable row level security;
      grant insert on public.printer_remote_commands to authenticated;
      create policy base_request on public.printer_remote_commands for insert to authenticated
        with check (requested_by = auth.uid());
      insert into public.printer_controller_devices values
        ('${ids.device}', '${ids.organization}', '${ids.branch}', '${ids.bridge}', 'active', 'windows_bridge'),
        ('${uid(14)}', '${ids.organization}', '${ids.branch}', '${ids.wrongBridge}', 'active', 'windows_bridge');
    `);
    await db.exec(migration);

    async function actor(id, role = 'authenticated') {
      await db.exec('reset role');
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
      await db.exec(`set role ${role}`);
    }
    const call = async (functionName, args) => (await db.query(
      `select public.${functionName}(${args.map((_, index) => `$${index + 1}`).join(', ')}) as result`,
      args,
    )).rows[0].result;
    const insert = (commandId, action, requester, source = 'web') => db.query(`
      insert into public.printer_remote_commands
        (id, action_key, requested_by, source, organization_id, branch_id, target_id, printer_asset_id, device_id)
      values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    `, [commandId, action, requester, source, ids.organization, ids.branch, ids.target, ids.printer, ids.device]);
    const resolve = (command) => db.query("update public.printer_remote_commands set status = 'succeeded' where id = $1", [command]);

    await actor(ids.operator);
    await assert.rejects(insert(ids.shot, 'capture_screenshot', ids.operator), /row-level security/);
    await assert.rejects(insert(ids.inspection, 'inspect_app', ids.operator), /row-level security/);
    await insert(uid(15), 'play', ids.operator);
    await actor(ids.requester);
    await assert.rejects(insert(ids.diagnostics, 'bridge_diagnostics', ids.requester, 'android-button'), /row-level security/);
    await insert(ids.shot, 'capture_screenshot', ids.requester);
    await insert(ids.inspection, 'inspect_app', ids.requester);
    await insert(ids.diagnostics, 'bridge_diagnostics', ids.requester);
    await assert.rejects(db.exec('select * from app_private.printer_remote_evidence'), forbiddenTable);

    const capturedAt = '2026-12-05T14:00:00.000Z';
    const jpeg = 'data:image/jpeg;base64,/9j/AAAAAAAB';
    const shotArgs = [ids.shot, jpeg, 800, 450, capturedAt];
    assert.equal(await call('publish_printer_screenshot', shotArgs), false);
    await actor(ids.wrongBridge);
    assert.equal(await call('publish_printer_screenshot', shotArgs), false);
    await actor(ids.bridge);
    assert.equal(await call('publish_printer_screenshot', [ids.diagnostics, ...shotArgs.slice(1)]), false);
    assert.equal(await call('publish_printer_screenshot', [ids.shot, jpeg, 4097, 450, capturedAt]), false);
    assert.equal(await call('publish_printer_screenshot', [
      ids.shot, `data:image/jpeg;base64,/9j/${'A'.repeat(480000)}`, 800, 450, capturedAt,
    ]), false);
    assert.equal(await call('publish_printer_screenshot', shotArgs), true);
    assert.equal(await call('publish_printer_screenshot', shotArgs), false);
    await actor(ids.requester);
    assert.equal(await call('take_printer_screenshot', [ids.shot]), null);

    await db.exec('reset role');
    await resolve(ids.shot);
    await actor(ids.otherManager);
    assert.equal(await call('take_printer_screenshot', [ids.shot]), null);
    await actor('', 'anon');
    await assert.rejects(call('take_printer_screenshot', [ids.shot]), forbiddenTable);
    await actor(ids.requester);
    assert.deepEqual(await call('take_printer_screenshot', [ids.shot]), {
      dataUrl: jpeg, width: 800, height: 450, capturedAt: '2026-12-05T14:00:00+00:00',
    });
    assert.equal(await call('take_printer_screenshot', [ids.shot]), null);

    const control = {
      className: 'Button', controlId: 201, relX: -1, relY: 3, width: 42, height: 20,
      visible: true, label: 'print progress',
    };
    const inspection = { version: 1, capturedAt, width: 800, height: 450, controls: [control] };
    const diagnostics = {
      version: 1, measuredAt: capturedAt, durationMs: 132, workerActive: true,
      workerSamplesMs: [10, 12], workerAvgLatencyMs: 11, bridgeElevated: true,
      targetElevated: true, uipiBlocked: false, dpiAware: true, multiMonitorNegativeOrigin: false,
      targetFound: true, playCalibrated: true, pauseResumeCalibrated: true, cancelCalibrated: true,
      telemetryRulesValid: true, supabaseState: 'connected', bridgeVersion: '2.12.3', realtimeSubscribed: true,
    };
    await actor(ids.bridge);
    assert.equal(await call('publish_printer_inspection', [ids.inspection, {
      ...inspection, controls: [{ ...control, label: 'print progress:' }],
    }]), false);
    assert.equal(await call('publish_printer_inspection', [ids.inspection, {
      ...inspection, controls: [{ ...control, label: 'private order.pdf' }],
    }]), false);
    assert.equal(await call('publish_printer_inspection', [ids.inspection, {
      ...inspection, controls: [{ ...control, windowTitle: 'private order.pdf' }],
    }]), false);
    assert.equal(await call('publish_printer_inspection', [ids.inspection, inspection]), true);
    assert.equal(await call('publish_printer_diagnostics', [ids.diagnostics, {
      ...diagnostics, bridgeVersion: null,
    }]), false);
    assert.equal(await call('publish_printer_diagnostics', [ids.diagnostics, diagnostics]), true);

    await db.exec('reset role');
    await resolve(ids.inspection);
    await resolve(ids.diagnostics);
    await db.query("update app_private.printer_remote_evidence set expires_at = now() - interval '1 second' where command_id = $1", [ids.diagnostics]);
    await db.query(`
      update public.printer_remote_commands
      set ack_payload = '{"message":"OK","inspection":{"windowTitle":"private order"},"targetWindowTitle":"private order"}'
      where id = $1
    `, [ids.inspection]);
    const { rows: [stored] } = await db.query('select ack_payload from public.printer_remote_commands where id = $1', [ids.inspection]);
    assert.deepEqual(stored.ack_payload, { message: 'OK' });
    await db.query('delete from app_private.managers where id = $1', [ids.requester]);
    await actor(ids.requester);
    assert.equal(await call('take_printer_inspection', [ids.inspection]), null);
    await db.exec('reset role');
    await db.query('insert into app_private.managers values ($1)', [ids.requester]);
    await actor(ids.requester);
    assert.deepEqual(await call('take_printer_inspection', [ids.inspection]), inspection);
    assert.equal(await call('take_printer_diagnostics', [ids.diagnostics]), null);
  } finally {
    await db.close();
  }
});

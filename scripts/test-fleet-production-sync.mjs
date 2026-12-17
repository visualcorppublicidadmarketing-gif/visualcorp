import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildKanbanColumns,
  buildMonthDates,
  buildMonthlyProductionSummary,
  buildWhatsAppReadyUrl,
  compareSemverSimple,
  computeJobProductionCost,
  computeRollNestingPlan,
  detectPotentialDuplicates,
  evaluateQuoteRollFit,
  resolveArtCalendarEvent,
  shiftMonthDateKey,
} from '../src/features/tools/printer-remote/fleetProductionIntel.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('fleetProductionIntel: Roll Nesting calcula aprovechamiento y alerta excedentes de rollo', () => {
  const plans = computeRollNestingPlan(
    [
      { id: '1', material_code: 'VN', width_cm: 100, height_cm: 100, copies: 2, status: 'pending', job_title: 'Sticker A' },
      { id: '2', material_code: 'VN', width_cm: 185, height_cm: 200, copies: 1, status: 'pending', job_title: 'Mural Gigante' },
      { id: '3', material_code: 'VN', width_cm: 100, height_cm: 100, copies: 1, status: 'printed', job_title: 'Impreso' },
    ],
    { rollWidthsByMaterial: { VN: 152 } },
  );
  assert.equal(plans.length, 1);
  assert.equal(plans[0].rollWidthCm, 152);
  assert.equal(plans[0].oversizedItems.length, 1);
  assert.equal(plans[0].oversizedItems[0].jobTitle, 'Mural Gigante');
  assert.ok(plans[0].linearMeters > 0);
  assert.ok(plans[0].efficiencyPct > 0 && plans[0].efficiencyPct <= 100);
});

test('fleetProductionIntel: Detector de duplicados 48h y costos en $0 por defecto', () => {
  const nowIso = new Date().toISOString();
  const prevIso = new Date(Date.now() - 5 * 3600_000).toISOString();
  const dup = detectPotentialDuplicates([
    { id: 'a', job_title: 'Promo Navidad Dusal', material_code: 'EC', width_cm: 400, height_cm: 250, status: 'printed', printed_at: prevIso },
    { id: 'b', job_title: 'Promo Navidad Dusal', material_code: 'EC', width_cm: 400, height_cm: 250, status: 'pending', detected_at: nowIso },
    { id: 'c', job_title: 'Otro Banner', material_code: 'VN', width_cm: 100, height_cm: 100, status: 'pending', detected_at: nowIso },
  ]);
  assert.equal(dup.alerts.length, 1);
  assert.ok(dup.byItemKey.b);
  assert.equal(dup.byItemKey.c, undefined);

  const neutral = computeJobProductionCost(
    { material_code: 'EC', total_sqm: 4, sale_total: 40 },
    { stockMap: { EC: { unitCost: 0 } } },
  );
  assert.equal(neutral.hasConfiguredCosts, false);
  assert.equal(neutral.totalCost, 0);

  const priced = computeJobProductionCost(
    {
      material_code: 'EC',
      total_sqm: 4,
      sale_total: 50,
      tiff_meta: { inkEstimate: { channelsMl: { c: 10, m: 10, y: 0, k: 0 } } },
    },
    { stockMap: { EC: { unitCost: 3 }, INK_C: { unitCost: 0.1 }, INK_M: { unitCost: 0.1 } }, machineHourlyCost: 10, elapsedSeconds: 1800 },
  );
  assert.equal(priced.hasConfiguredCosts, true);
  assert.equal(priced.materialCost, 12);
  assert.equal(priced.inkCost, 2);
  assert.equal(priced.machineCost, 5);
  assert.equal(priced.totalCost, 19);
  assert.equal(priced.marginUsd, 31);
});

test('fleetProductionIntel: WhatsApp 593, roll fit cotizador, calendario mensual, Kanban cloud y resumen mensual', () => {
  const wa = buildWhatsAppReadyUrl({ job_title: 'Lona Dusal', customer_phone: '0991234567', order_code: '61930' });
  assert.equal(wa.hasPhone, true);
  assert.ok(wa.waUrl.startsWith('https://wa.me/593991234567?text='));

  const fitSmall = evaluateQuoteRollFit({ widthCm: 140, heightCm: 300, serviceLabel: 'Vinil adhesivo' });
  assert.equal(fitSmall?.requiresSplice, false);
  const fitBig = evaluateQuoteRollFit({ widthCm: 200, heightCm: 240, serviceLabel: 'Vinil adhesivo' });
  assert.equal(fitBig?.requiresSplice, true);

  assert.ok([35, 42].includes(buildMonthDates('2026-12-17').length));
  assert.equal(shiftMonthDateKey('2026-12-17', 1), '2027-01-17');

  const schedIso = new Date(2026, 11, 21, 15, 0, 0).toISOString();
  const ev = resolveArtCalendarEvent(
    { id: 's1', status: 'pending', queue_date: '2026-12-17', detected_at: '2026-12-17T08:00:00Z', scheduled_start_at: schedIso },
    { timeAxis: 'smart', todayKey: '2026-12-17' },
  );
  assert.equal(ev.dateKey, '2026-12-21');
  assert.equal(ev.startMin, 15 * 60);
  assert.equal(ev.timeOrigin, 'scheduled');

  const cols = buildKanbanColumns([{ id: 'k1', status: 'pending', kanban_column: 'urgent', total_sqm: 5 }]);
  assert.equal(cols.find((c) => c.key === 'urgent')?.items.length, 1);

  assert.ok(compareSemverSimple('2.41.0', '2.42.0') < 0);
  assert.equal(compareSemverSimple('2.42.0', '2.42.0'), 0);

  const monthly = buildMonthlyProductionSummary(
    [{ id: 'm1', material_code: 'EC', total_sqm: 10, status: 'printed', tiff_meta: { inkEstimate: { totalMl: 120 } } }],
    [{ effective_sqm_per_hour: 15 }],
    { EC: { unitCost: 2 } },
  );
  assert.equal(monthly.printedSqm, 10);
  assert.equal(monthly.avgSpeedSqmPerHour, 15);
  assert.equal(monthly.configuredTotalCost, 20);
});

test('visualcorp-suite wiring: migración RPC y componentes web integrados', () => {
  const mig = fs.readFileSync(
    path.join(ROOT, 'supabase', 'migrations', '20261217120000_public_workshop_load_and_tracking_rpcs.sql'),
    'utf8',
  );
  assert.match(mig, /get_public_workshop_queue_load/);
  assert.match(mig, /get_public_order_live_print/);

  const artQueue = fs.readFileSync(path.join(ROOT, 'src', 'features', 'tools', 'printer-remote', 'ArtQueuePanel.tsx'), 'utf8');
  assert.match(artQueue, /kanban_column/);
  assert.match(artQueue, /scheduled_start_at/);
  assert.match(artQueue, /FleetConsumablesAndCostPanel/);

  const tracking = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'pos', 'OrderTrackingPage.tsx'), 'utf8');
  assert.match(tracking, /get_public_order_live_print/);
  assert.match(tracking, /WorkshopLoadBanner/);

  const finance = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'operations', 'OperationsFinance.tsx'), 'utf8');
  assert.match(finance, /FleetConsumablesAndCostPanel/);

  const fleet = fs.readFileSync(path.join(ROOT, 'src', 'pages', 'operations', 'PrinterFleetWorkspace.tsx'), 'utf8');
  assert.match(fleet, /rip_alert_summary/);
  assert.match(fleet, /trigger_update/);

  const quote = fs.readFileSync(path.join(ROOT, 'src', 'public-site', 'quote', 'QuoteConfigurator.tsx'), 'utf8');
  assert.match(quote, /WorkshopLoadBanner/);
});

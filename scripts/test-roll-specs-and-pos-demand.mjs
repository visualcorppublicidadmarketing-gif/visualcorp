import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  computePrintableWidthCm,
  DEFAULT_ROLL_SPEC_PRESETS,
  formatRollDisplaySpec,
  getCompatibleMachinesForRoll,
  summarizePOSMaterialDemandM2,
} from '../src/lib/rollSpecsCatalog.ts';

test('catálogo de rollos incluye los 19 formatos confirmados de 50 m y Transfer no imprimible', () => {
  assert.equal(DEFAULT_ROLL_SPEC_PRESETS.length, 19);
  assert.ok(DEFAULT_ROLL_SPEC_PRESETS.every((p) => p.standardLengthM === 50));

  const lona320 = DEFAULT_ROLL_SPEC_PRESETS.find((p) => p.id === 'lona-ec-320');
  assert.equal(lona320?.realWidthCm, 320);
  assert.equal(lona320?.printableWidthCm, 310);

  const micro = DEFAULT_ROLL_SPEC_PRESETS.find((p) => p.id === 'micro-120');
  assert.equal(micro?.standardLabel, '1,20 m');
  assert.equal(micro?.realWidthCm, 127);
  assert.equal(micro?.printableWidthCm, 100);

  const transfer = DEFAULT_ROLL_SPEC_PRESETS.find((p) => p.id === 'transfer-120');
  assert.equal(transfer?.isPrintable, false);
  assert.equal(transfer?.printableWidthCm, null);

  assert.equal(computePrintableWidthCm(210, true, 5), 200);
  assert.equal(computePrintableWidthCm(120, false, 5), null);
});

test('formatRollDisplaySpec muestra medida estándar en grande y real/imprimible en pequeño', () => {
  const lona = formatRollDisplaySpec({ material_name: 'Lona Ec Standar', nominal_width_cm: 320, standard_length_m: 50 });
  assert.equal(lona.headline, 'Lona Ec Standar 3,20 m');
  assert.match(lona.subline, /320 cm real.*310 cm imprimible.*50 m largo/);

  const transfer = formatRollDisplaySpec({ material_name: 'Transfer', nominal_width_cm: 120, standard_length_m: 50 });
  assert.match(transfer.subline, /Solo transferencia/);
});

test('summarizePOSMaterialDemandM2 agrupa m² demandados por material sin exigir ancho de rollo', () => {
  const totals = summarizePOSMaterialDemandM2(
    [
      { line_key: 'l1', catalog_product_id: 'p-lona', quantity: 2.5 },
      { line_key: 'l2', catalog_product_id: 'p-lona', quantity: 1.5 },
    ],
    [
      { id: 'r1', catalog_product_id: 'p-lona', branch_id: 'b1', active: true, calculation_mode: 'area_to_linear', quantity_per_basis: 1, inventory_variant_id: 'v1' },
    ],
    [
      { variantId: 'v1', branchId: 'b1', name: 'Lona premium 13 oz brillante' },
    ],
    'b1',
  );
  assert.equal(totals.length, 1);
  assert.equal(totals[0].totalDemand, 4);
  assert.equal(totals[0].unit, 'm²');
  assert.equal(totals[0].jobsCount, 2);
});

test('POS no bloquea por ancho de rollo sin confirmar y movimientos no piden Responsable manual', async () => {
  const checkout = await readFile(new URL('../src/pages/pos/CheckoutWorkspace.tsx', import.meta.url), 'utf8');
  assert.equal(checkout.includes('Ancho del rollo sin confirmar'), false);
  assert.match(checkout, /const backorderPermissionMissing\s*=\s*false/);

  const modal = await readFile(new URL('../src/components/InventoryMovementModal.tsx', import.meta.url), 'utf8');
  assert.equal(modal.includes('ACTOR_PRESETS'), false);
  assert.match(modal, /registrado automáticamente a nombre de/);
});

test('getCompatibleMachinesForRoll filtra máquinas de 3.20m para lonas anchas y permite todas para angostos', () => {
  const machines = ['Plotter Gran Formato 3.20m', 'Plotter Roland 1.60m', 'Plotter EcoSolvente 1.60m'];
  const wide = getCompatibleMachinesForRoll(320, machines);
  assert.deepEqual(wide, ['Plotter Gran Formato 3.20m']);

  const narrow = getCompatibleMachinesForRoll(106, machines);
  assert.equal(narrow.length, 3);
});

test('RollInspectorPanel siempre abre como Sheet flotante e InventoryRollBook incluye slider inline y envío a impresión', async () => {
  const inspector = await readFile(new URL('../src/components/inventory/rolls/RollInspectorPanel.tsx', import.meta.url), 'utf8');
  assert.equal(inspector.includes('roll-inspector--desktop'), false);
  assert.match(inspector, /<Sheet/);

  const rollBook = await readFile(new URL('../src/components/InventoryRollBook.tsx', import.meta.url), 'utf8');
  assert.match(rollBook, /type="range"/);
  assert.match(rollBook, /Enviar a Impresión/);
  assert.match(rollBook, /PRINTING_AREA_LABEL/);
});

export type RollFamily = 'lona' | 'vinil' | 'papel' | 'otro';

export type RollSpecPreset = {
  id: string;
  materialName: string;
  materialFamily: RollFamily;
  standardLabel: string;
  realWidthCm: number;
  printableWidthCm: number | null;
  standardLengthM: number;
  isPrintable: boolean;
  marginEachSideCm: number;
  notes?: string;
  active?: boolean;
};

export function computePrintableWidthCm(
  realWidthCm: number,
  isPrintable: boolean,
  marginEachSideCm = 5,
): number | null {
  if (!isPrintable) return null;
  const real = Number(realWidthCm);
  const margin = Math.max(0, Number(marginEachSideCm) || 0);
  if (!Number.isFinite(real) || real <= 0) return null;
  return Math.max(0, Math.round((real - margin * 2) * 100) / 100);
}

export const DEFAULT_ROLL_SPEC_PRESETS: RollSpecPreset[] = [
  // Lonas (Ec)
  { id: 'lona-ec-320', materialName: 'Lona Ec Standar', materialFamily: 'lona', standardLabel: '3,20 m', realWidthCm: 320, printableWidthCm: 310, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'lona-ec-210', materialName: 'Lona Ec Standar', materialFamily: 'lona', standardLabel: '2,10 m', realWidthCm: 210, printableWidthCm: 200, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'lona-ec-110', materialName: 'Lona Ec Standar', materialFamily: 'lona', standardLabel: '1,10 m', realWidthCm: 110, printableWidthCm: 100, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  // Op Mate
  { id: 'op-mate-320', materialName: 'Op Mate', materialFamily: 'lona', standardLabel: '3,20 m', realWidthCm: 320, printableWidthCm: 310, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  // Microperforado
  { id: 'micro-120', materialName: 'Microperforado', materialFamily: 'vinil', standardLabel: '1,20 m', realWidthCm: 127, printableWidthCm: 100, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5, notes: 'Medida estándar 1,20 m · 127 cm real' },
  // Vinil, Vinil Transparente, Vinil Mate (106 & 127)
  { id: 'vinil-106', materialName: 'Vinil', materialFamily: 'vinil', standardLabel: '1,06 m', realWidthCm: 106, printableWidthCm: 100, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'vinil-127', materialName: 'Vinil', materialFamily: 'vinil', standardLabel: '1,27 m', realWidthCm: 127, printableWidthCm: 120, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'vinil-transp-106', materialName: 'Vinil Transparente', materialFamily: 'vinil', standardLabel: '1,06 m', realWidthCm: 106, printableWidthCm: 100, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'vinil-transp-127', materialName: 'Vinil Transparente', materialFamily: 'vinil', standardLabel: '1,27 m', realWidthCm: 127, printableWidthCm: 120, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'vinil-mate-106', materialName: 'Vinil Mate', materialFamily: 'vinil', standardLabel: '1,06 m', realWidthCm: 106, printableWidthCm: 100, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'vinil-mate-127', materialName: 'Vinil Mate', materialFamily: 'vinil', standardLabel: '1,27 m', realWidthCm: 127, printableWidthCm: 120, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  // Especialidades 127 -> 120
  { id: 'vinil-refl-127', materialName: 'Vinil Reflectivo', materialFamily: 'vinil', standardLabel: '1,27 m', realWidthCm: 127, printableWidthCm: 120, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'tela-sint-127', materialName: 'Tela Sintética', materialFamily: 'otro', standardLabel: '1,27 m', realWidthCm: 127, printableWidthCm: 120, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'arenado-127', materialName: 'Arenado', materialFamily: 'vinil', standardLabel: '1,27 m', realWidthCm: 127, printableWidthCm: 120, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'backlight-127', materialName: 'Backlight', materialFamily: 'lona', standardLabel: '1,27 m', realWidthCm: 127, printableWidthCm: 120, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  // Traslúcida (90 / 110 / 120)
  { id: 'trasl-90', materialName: 'Traslúcida', materialFamily: 'vinil', standardLabel: '0,90 m', realWidthCm: 90, printableWidthCm: 80, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'trasl-110', materialName: 'Traslúcida', materialFamily: 'vinil', standardLabel: '1,10 m', realWidthCm: 110, printableWidthCm: 100, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  { id: 'trasl-120', materialName: 'Traslúcida', materialFamily: 'vinil', standardLabel: '1,20 m', realWidthCm: 120, printableWidthCm: 110, standardLengthM: 50, isPrintable: true, marginEachSideCm: 5 },
  // Transfer (solo transferencia, no imprimible)
  { id: 'transfer-120', materialName: 'Transfer', materialFamily: 'otro', standardLabel: '1,20 m', realWidthCm: 120, printableWidthCm: null, standardLengthM: 50, isPrintable: false, marginEachSideCm: 0, notes: 'Solo para transferir vinil cortado; no se imprime.' },
];

export const BATCH_COUNT_QUICK_OPTIONS = [1, 5, 10, 20, 30] as const;

export const PRINTING_AREA_LABEL = 'Área de Impresión';

export function getCompatibleMachinesForRoll(
  widthCm: number | null | undefined,
  availableMachines: readonly string[],
): string[] {
  const machines = availableMachines.filter((name) => Boolean(String(name || '').trim()));
  if (machines.length === 0) return [];
  const width = Number(widthCm);
  if (Number.isFinite(width) && width >= 200) {
    const wideMatches = machines.filter((name) => /3\.?20|320|gran formato|lona/i.test(name));
    return wideMatches.length > 0 ? wideMatches : machines;
  }
  return machines;
}

const normalizeName = (value: unknown) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export function mapDbPresetRow(row: Record<string, any>): RollSpecPreset {
  const realWidthCm = Number(row.real_width_cm) || 0;
  const isPrintable = row.is_printable !== false;
  const printableWidthCm = isPrintable && row.printable_width_cm != null
    ? Number(row.printable_width_cm)
    : null;
  return {
    id: String(row.id),
    materialName: String(row.material_name || '').trim(),
    materialFamily: (['lona', 'vinil', 'papel', 'otro'].includes(row.material_family) ? row.material_family : 'otro') as RollFamily,
    standardLabel: String(row.standard_label || `${(realWidthCm / 100).toFixed(2).replace('.', ',')} m`),
    realWidthCm,
    printableWidthCm,
    standardLengthM: Number(row.standard_length_m) > 0 ? Number(row.standard_length_m) : 50,
    isPrintable,
    marginEachSideCm: isPrintable && printableWidthCm !== null && realWidthCm > printableWidthCm
      ? Math.round(((realWidthCm - printableWidthCm) / 2) * 100) / 100
      : 0,
    notes: String(row.notes || '').trim(),
    active: row.active !== false,
  };
}

export function formatRollDisplaySpec(
  roll: { material_name?: string; nominal_width_cm?: number | null; standard_length_m?: number | null },
  presets: readonly RollSpecPreset[] = DEFAULT_ROLL_SPEC_PRESETS,
): {
  headline: string;
  subline: string;
  standardLabel: string;
  realWidthCm: number | null;
  printableWidthCm: number | null;
  isPrintable: boolean;
} {
  const materialName = String(roll.material_name || 'Rollo').trim();
  const widthCm = roll.nominal_width_cm != null && Number(roll.nominal_width_cm) > 0
    ? Number(roll.nominal_width_cm)
    : null;
  const lengthM = roll.standard_length_m != null && Number(roll.standard_length_m) > 0
    ? Number(roll.standard_length_m)
    : 50;

  const targetName = normalizeName(materialName);
  const matched = presets.find((preset) => {
    if (widthCm !== null && Math.abs(preset.realWidthCm - widthCm) > 0.5) return false;
    const presetName = normalizeName(preset.materialName);
    return presetName === targetName || targetName.includes(presetName) || presetName.includes(targetName);
  }) || (widthCm !== null ? presets.find((preset) => Math.abs(preset.realWidthCm - widthCm) <= 0.5) : undefined);

  const realWidthCm = matched?.realWidthCm ?? widthCm;
  const isPrintable = matched ? matched.isPrintable : !targetName.includes('transfer');
  const printableWidthCm = matched
    ? matched.printableWidthCm
    : (realWidthCm !== null ? computePrintableWidthCm(realWidthCm, isPrintable, 5) : null);

  const standardLabel = matched?.standardLabel
    ?? (realWidthCm !== null ? `${(realWidthCm / 100).toFixed(2).replace('.', ',')} m` : 'Estándar');

  const headline = `${materialName} ${standardLabel}`;
  const realLabel = realWidthCm !== null ? `${realWidthCm} cm real` : 'Ancho estándar';
  const printLabel = !isPrintable
    ? 'Solo transferencia'
    : printableWidthCm !== null
      ? `${printableWidthCm} cm imprimible`
      : 'Imprimible por confirmar';
  const subline = `${realLabel} · ${printLabel} · ${lengthM} m largo`;

  return {
    headline,
    subline,
    standardLabel,
    realWidthCm,
    printableWidthCm,
    isPrintable,
  };
}

export function summarizePOSMaterialDemandM2(
  lines: readonly Record<string, any>[],
  recipes: readonly Record<string, any>[],
  inventory: readonly Record<string, any>[],
  branchId: string,
): Array<{ key: string; materialName: string; unit: string; totalDemand: number; jobsCount: number }> {
  const byMaterial = new Map<string, { key: string; materialName: string; unit: string; totalDemand: number; jobKeys: Set<string> }>();

  for (const line of lines) {
    if (!line.catalog_product_id) continue;
    const lineRecipes = recipes.filter(
      (recipe) => recipe.active && recipe.branch_id === branchId && recipe.catalog_product_id === line.catalog_product_id,
    );
    for (const recipe of lineRecipes) {
      if (recipe.calculation_mode !== 'area_to_linear') continue;
      const basis = Number(line.quantity) || 0;
      const rate = Number(recipe.quantity_per_basis) || 1;
      if (basis <= 0 || rate <= 0) continue;
      const m2 = Math.ceil(basis * rate * 1000) / 1000;
      const stock = inventory.find((item) => item.variantId === recipe.inventory_variant_id && item.branchId === recipe.branch_id);
      const materialName = String(stock?.name || recipe.material_name || 'Material en rollo').trim();
      const key = `${recipe.inventory_variant_id || materialName.toLowerCase()}:m2`;
      const existing = byMaterial.get(key);
      const lineKey = String(line.line_key || line.catalog_product_id);
      if (existing) {
        existing.totalDemand = Math.round((existing.totalDemand + m2 + Number.EPSILON) * 1000) / 1000;
        existing.jobKeys.add(lineKey);
      } else {
        byMaterial.set(key, { key, materialName, unit: 'm²', totalDemand: m2, jobKeys: new Set([lineKey]) });
      }
    }
  }

  return [...byMaterial.values()]
    .map((entry) => ({
      key: entry.key,
      materialName: entry.materialName,
      unit: entry.unit,
      totalDemand: entry.totalDemand,
      jobsCount: entry.jobKeys.size,
    }))
    .sort((a, b) => b.totalDemand - a.totalDemand);
}

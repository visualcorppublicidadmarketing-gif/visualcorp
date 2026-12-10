import {
  findOptimalSheetCombination,
  LABEL_PRICING,
  type LabelMaterialId,
  type LabelSheetKind,
  type OptimalSheetBreakdown,
} from './labelPricing.ts';

export type LabelShape =
  | 'cuadrada'
  | 'rectangular'
  | 'cuadrada-redondeada'
  | 'circular'
  | 'personalizada-png';

export type SheetPreset = {
  id: string;
  kind: LabelSheetKind;
  label: string;
  shortLabel: string;
  widthCm: number;
  heightCm: number;
  internalOnly?: boolean;
};

export const PUBLIC_SHEET_PRESETS: SheetPreset[] = [
  {
    id: 'full-90x90',
    kind: 'full',
    label: '1 Plancha completa (90 × 90 cm)',
    shortLabel: '1 Plancha (90×90)',
    widthCm: 90,
    heightCm: 90,
  },
  {
    id: 'half-90x45',
    kind: 'half',
    label: 'Media plancha (90 × 45 cm)',
    shortLabel: '½ Plancha (90×45)',
    widthCm: 90,
    heightCm: 45,
  },
  {
    id: 'quarter-45x45',
    kind: 'quarter',
    label: 'Cuarto de plancha (45 × 45 cm)',
    shortLabel: '¼ Plancha (45×45)',
    widthCm: 45,
    heightCm: 45,
  },
];

export const INTERNAL_SHEET_PRESETS: SheetPreset[] = [
  ...PUBLIC_SHEET_PRESETS,
  {
    id: 'internal-100x100',
    kind: 'custom',
    label: 'Plancha interna 100 × 100 cm',
    shortLabel: '100 × 100 cm',
    widthCm: 100,
    heightCm: 100,
    internalOnly: true,
  },
  {
    id: 'internal-115x100',
    kind: 'custom',
    label: 'Plancha interna 115 × 100 cm',
    shortLabel: '115 × 100 cm',
    widthCm: 115,
    heightCm: 100,
    internalOnly: true,
  },
  {
    id: 'internal-120x100',
    kind: 'custom',
    label: 'Plancha interna 120 × 100 cm',
    shortLabel: '120 × 100 cm',
    widthCm: 120,
    heightCm: 100,
    internalOnly: true,
  },
  {
    id: 'internal-custom',
    kind: 'custom',
    label: 'Medida personalizada (interna)',
    shortLabel: 'Personalizada',
    widthCm: 100,
    heightCm: 100,
    internalOnly: true,
  },
];

export type SheetFitResult = {
  sheetWidthCm: number;
  sheetHeightCm: number;
  usableWidthCm: number;
  usableHeightCm: number;
  labelWidthCm: number;
  labelHeightCm: number;
  placedWidthCm: number;
  placedHeightCm: number;
  rotated: boolean;
  columns: number;
  rows: number;
  totalLabels: number;
  efficiencyPercent: number;
  gapMm: number;
  marginMm: number;
};

export function calculateSheetFit(params: {
  sheetWidthCm: number;
  sheetHeightCm: number;
  labelWidthCm: number;
  labelHeightCm: number;
  gapMm?: number;
  marginMm?: number;
  allowRotation?: boolean;
}): SheetFitResult {
  const sheetW = Math.max(1, Number(params.sheetWidthCm) || 90);
  const sheetH = Math.max(1, Number(params.sheetHeightCm) || 90);
  const labelW = Math.max(0.3, Number(params.labelWidthCm) || 5);
  const labelH = Math.max(0.3, Number(params.labelHeightCm) || 5);
  const gapMm = Math.max(0, Math.min(30, Number(params.gapMm ?? 1)));
  const marginMm = Math.max(0, Math.min(50, Number(params.marginMm ?? 0)));
  const allowRotation = params.allowRotation !== false;

  const gapCm = gapMm / 10;
  const marginCm = marginMm / 10;
  const usableW = Math.max(0, sheetW - marginCm * 2);
  const usableH = Math.max(0, sheetH - marginCm * 2);

  const fitOrientation = (w: number, h: number) => {
    if (usableW < w || usableH < h) {
      return { columns: 0, rows: 0, total: 0 };
    }
    const columns = Math.floor((usableW + gapCm + 1e-6) / (w + gapCm));
    const rows = Math.floor((usableH + gapCm + 1e-6) / (h + gapCm));
    return {
      columns: Math.max(0, columns),
      rows: Math.max(0, rows),
      total: Math.max(0, columns * rows),
    };
  };

  const normal = fitOrientation(labelW, labelH);
  const rotated = allowRotation && Math.abs(labelW - labelH) > 0.001
    ? fitOrientation(labelH, labelW)
    : { columns: 0, rows: 0, total: -1 };

  const useRotated = rotated.total > normal.total;
  const best = useRotated ? rotated : normal;
  const placedWidthCm = useRotated ? labelH : labelW;
  const placedHeightCm = useRotated ? labelW : labelH;

  const sheetArea = sheetW * sheetH;
  const labelsArea = best.total * (labelW * labelH);
  const efficiencyPercent = sheetArea > 0
    ? Math.min(100, Math.round((labelsArea / sheetArea) * 1000) / 10)
    : 0;

  return {
    sheetWidthCm: sheetW,
    sheetHeightCm: sheetH,
    usableWidthCm: Number(usableW.toFixed(2)),
    usableHeightCm: Number(usableH.toFixed(2)),
    labelWidthCm: labelW,
    labelHeightCm: labelH,
    placedWidthCm,
    placedHeightCm,
    rotated: useRotated,
    columns: best.columns,
    rows: best.rows,
    totalLabels: best.total,
    efficiencyPercent,
    gapMm,
    marginMm,
  };
}

export type StandardYieldSummary = {
  full: SheetFitResult;
  half: SheetFitResult;
  quarter: SheetFitResult;
  custom?: SheetFitResult;
};

export function calculateStandardYields(params: {
  labelWidthCm: number;
  labelHeightCm: number;
  gapMm: number;
  marginMm?: number;
  allowRotation?: boolean;
  customSheet?: { widthCm: number; heightCm: number };
}): StandardYieldSummary {
  const base = {
    labelWidthCm: params.labelWidthCm,
    labelHeightCm: params.labelHeightCm,
    gapMm: params.gapMm,
    marginMm: params.marginMm ?? 0,
    allowRotation: params.allowRotation ?? true,
  };
  return {
    full: calculateSheetFit({ ...base, sheetWidthCm: 90, sheetHeightCm: 90 }),
    half: calculateSheetFit({ ...base, sheetWidthCm: 90, sheetHeightCm: 45 }),
    quarter: calculateSheetFit({ ...base, sheetWidthCm: 45, sheetHeightCm: 45 }),
    custom: params.customSheet
      ? calculateSheetFit({
          ...base,
          sheetWidthCm: params.customSheet.widthCm,
          sheetHeightCm: params.customSheet.heightCm,
        })
      : undefined,
  };
}

export type ReverseSheetPlan = {
  targetLabels: number;
  labelsPerFullSheet: number;
  labelsPerHalfSheet: number;
  labelsPerQuarterSheet: number;
  exactFullSheetsNeeded: number;
  exactDecimalSheets: number;
  optimalByMaterial: Record<LabelMaterialId, OptimalSheetBreakdown | null>;
};

export function calculateReverseSheets(params: {
  targetLabels: number;
  labelWidthCm: number;
  labelHeightCm: number;
  gapMm: number;
  marginMm?: number;
  allowRotation?: boolean;
  customFullSheet?: { widthCm: number; heightCm: number };
}): ReverseSheetPlan {
  const yields = calculateStandardYields({
    labelWidthCm: params.labelWidthCm,
    labelHeightCm: params.labelHeightCm,
    gapMm: params.gapMm,
    marginMm: params.marginMm,
    allowRotation: params.allowRotation,
    customSheet: params.customFullSheet,
  });

  const referenceFull = yields.custom ? yields.custom.totalLabels : yields.full.totalLabels;
  const target = Math.max(1, Math.ceil(Number(params.targetLabels) || 1));
  const exactFullSheetsNeeded = referenceFull > 0 ? Math.ceil(target / referenceFull) : 0;
  const exactDecimalSheets = referenceFull > 0 ? Number((target / referenceFull).toFixed(2)) : 0;

  return {
    targetLabels: target,
    labelsPerFullSheet: referenceFull,
    labelsPerHalfSheet: yields.half.totalLabels,
    labelsPerQuarterSheet: yields.quarter.totalLabels,
    exactFullSheetsNeeded,
    exactDecimalSheets,
    optimalByMaterial: {
      vinil_normal: findOptimalSheetCombination(
        'vinil_normal',
        target,
        yields.full.totalLabels,
        yields.half.totalLabels,
      ),
      vinil_laminado: findOptimalSheetCombination(
        'vinil_laminado',
        target,
        yields.full.totalLabels,
        yields.half.totalLabels,
      ),
    },
  };
}

export function describeLabelMaterialComparison(labelsCount: number, material: LabelMaterialId) {
  return `${LABEL_PRICING[material].shortLabel} · ${labelsCount} etiquetas`;
}

export type PrintDpiQuality = 'optimal' | 'acceptable' | 'low';

export type PrintDpiEvaluation = {
  dpiX: number;
  dpiY: number;
  effectiveDpi: number;
  quality: PrintDpiQuality;
  label: string;
  maxRecommendedWidthCm: number;
  maxRecommendedHeightCm: number;
};

export function evaluatePrintDpi(
  widthPx: number,
  heightPx: number,
  widthCm: number,
  heightCm: number,
): PrintDpiEvaluation {
  const safePxW = Math.max(1, Number(widthPx) || 1);
  const safePxH = Math.max(1, Number(heightPx) || 1);
  const safeCmW = Math.max(0.1, Number(widthCm) || 0.1);
  const safeCmH = Math.max(0.1, Number(heightCm) || 0.1);

  const dpiX = Math.round(safePxW / (safeCmW / 2.54));
  const dpiY = Math.round(safePxH / (safeCmH / 2.54));
  const effectiveDpi = Math.min(dpiX, dpiY);

  const maxRecommendedWidthCm = Number(((safePxW / 300) * 2.54).toFixed(1));
  const maxRecommendedHeightCm = Number(((safePxH / 300) * 2.54).toFixed(1));

  if (effectiveDpi >= 300) {
    return {
      dpiX,
      dpiY,
      effectiveDpi,
      quality: 'optimal',
      label: `Óptimo para impresión (${effectiveDpi} DPI)`,
      maxRecommendedWidthCm,
      maxRecommendedHeightCm,
    };
  }
  if (effectiveDpi >= 150) {
    return {
      dpiX,
      dpiY,
      effectiveDpi,
      quality: 'acceptable',
      label: `Aceptable (${effectiveDpi} DPI)`,
      maxRecommendedWidthCm,
      maxRecommendedHeightCm,
    };
  }
  return {
    dpiX,
    dpiY,
    effectiveDpi,
    quality: 'low',
    label: `Resolución baja (${effectiveDpi} DPI · ideal ≤ ${maxRecommendedWidthCm}×${maxRecommendedHeightCm} cm)`,
    maxRecommendedWidthCm,
    maxRecommendedHeightCm,
  };
}


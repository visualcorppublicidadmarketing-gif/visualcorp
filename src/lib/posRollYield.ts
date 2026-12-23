export type POSRollYieldInput = {
  pieceWidthCm: number;
  pieceHeightCm: number;
  quantity: number;
  rollWidthCm: number;
  marginCm?: number;
  gapCm?: number;
};

export type POSRollYieldResult = {
  isValid: boolean;
  orientation: 'normal' | 'rotated' | null;
  piecesPerRow: number;
  rows: number;
  linearMeters: number;
  usedAreaM2: number;
  rollAreaM2: number;
  yieldPercent: number;
  wastePercent: number;
  usableRollWidthCm: number;
  note: string;
};

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const round4 = (value: number) => Math.round((value + Number.EPSILON) * 10000) / 10000;

function computeLayout(
  acrossCm: number,
  alongCm: number,
  quantity: number,
  usableWidthCm: number,
  marginCm: number,
  gapCm: number,
) {
  if (acrossCm <= 0 || alongCm <= 0 || acrossCm > usableWidthCm) return null;
  const piecesPerRow = Math.floor((usableWidthCm + gapCm) / (acrossCm + gapCm));
  if (piecesPerRow < 1) return null;
  const rows = Math.ceil(quantity / piecesPerRow);
  const lengthCm = rows * alongCm + Math.max(0, rows - 1) * gapCm + marginCm * 2;
  return { piecesPerRow, rows, linearMeters: lengthCm / 100 };
}

export function calculatePOSRollYield(input: POSRollYieldInput): POSRollYieldResult {
  const pieceW = Number(input.pieceWidthCm);
  const pieceH = Number(input.pieceHeightCm);
  const quantity = Math.floor(Number(input.quantity));
  const rollW = Number(input.rollWidthCm);
  const marginCm = Math.max(0, Number(input.marginCm) || 0);
  const gapCm = Math.max(0, Number(input.gapCm) || 0);
  const usableRollWidthCm = Math.max(0, rollW - marginCm * 2);

  if (
    !Number.isFinite(pieceW) || pieceW <= 0
    || !Number.isFinite(pieceH) || pieceH <= 0
    || !Number.isFinite(quantity) || quantity < 1
    || !Number.isFinite(rollW) || rollW <= 0
    || usableRollWidthCm <= 0
  ) {
    return {
      isValid: false,
      orientation: null,
      piecesPerRow: 0,
      rows: 0,
      linearMeters: 0,
      usedAreaM2: 0,
      rollAreaM2: 0,
      yieldPercent: 0,
      wastePercent: 0,
      usableRollWidthCm: round2(usableRollWidthCm),
      note: 'Ingresa medidas válidas de pieza, cantidad y ancho de rollo.',
    };
  }

  const normal = computeLayout(pieceW, pieceH, quantity, usableRollWidthCm, marginCm, gapCm);
  const rotated = computeLayout(pieceH, pieceW, quantity, usableRollWidthCm, marginCm, gapCm);

  if (!normal && !rotated) {
    return {
      isValid: false,
      orientation: null,
      piecesPerRow: 0,
      rows: 0,
      linearMeters: 0,
      usedAreaM2: 0,
      rollAreaM2: 0,
      yieldPercent: 0,
      wastePercent: 0,
      usableRollWidthCm: round2(usableRollWidthCm),
      note: 'La pieza supera el ancho útil del rollo en ambas orientaciones.',
    };
  }

  const pickRotated = Boolean(rotated && (!normal || rotated.linearMeters < normal.linearMeters));
  const chosen = pickRotated ? rotated! : normal!;
  const usedAreaM2 = ((pieceW * pieceH) / 10000) * quantity;
  const rollAreaM2 = (rollW / 100) * chosen.linearMeters;
  const yieldPercent = rollAreaM2 > 0 ? Math.min(100, (usedAreaM2 / rollAreaM2) * 100) : 0;
  const wastePercent = Math.max(0, 100 - yieldPercent);

  return {
    isValid: true,
    orientation: pickRotated ? 'rotated' : 'normal',
    piecesPerRow: chosen.piecesPerRow,
    rows: chosen.rows,
    linearMeters: round2(chosen.linearMeters),
    usedAreaM2: round4(usedAreaM2),
    rollAreaM2: round4(rollAreaM2),
    yieldPercent: round2(yieldPercent),
    wastePercent: round2(wastePercent),
    usableRollWidthCm: round2(usableRollWidthCm),
    note: 'Cálculo orientativo. No reserva ni descuenta existencias de rollo.',
  };
}

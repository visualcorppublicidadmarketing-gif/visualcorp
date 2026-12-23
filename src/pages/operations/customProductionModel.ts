export type DimensionPreview = {
  widthCm: number;
  heightCm: number;
  bleedCm: number;
  totalWidthCm: number;
  totalHeightCm: number;
  areaM2: number;
  orientation: 'horizontal' | 'vertical' | 'square';
  aspectRatio: number;
};

export function computeDimensionPreview(params: {
  widthCm: number;
  heightCm: number;
  bleedCm?: number;
}): DimensionPreview {
  const widthCm = Math.max(1, Number(params.widthCm || 0));
  const heightCm = Math.max(1, Number(params.heightCm || 0));
  const bleedCm = Math.max(0, Number(params.bleedCm ?? 0));
  const totalWidthCm = Number((widthCm + bleedCm * 2).toFixed(2));
  const totalHeightCm = Number((heightCm + bleedCm * 2).toFixed(2));
  const areaM2 = Number(((widthCm * heightCm) / 10_000).toFixed(3));
  const orientation: 'horizontal' | 'vertical' | 'square' = widthCm > heightCm
    ? 'horizontal'
    : heightCm > widthCm
      ? 'vertical'
      : 'square';
  const aspectRatio = Number((widthCm / heightCm).toFixed(2));

  return {
    widthCm,
    heightCm,
    bleedCm,
    totalWidthCm,
    totalHeightCm,
    areaM2,
    orientation,
    aspectRatio,
  };
}

export type VersionedApprovalStatus = {
  approved: boolean;
  requiresReapproval: boolean;
  reason: string;
};

export function evaluateVersionedApproval(params: {
  approvedVersion?: number | null;
  currentVersion: number;
  approvedFileRef?: string | null;
  currentFileRef?: string | null;
}): VersionedApprovalStatus {
  if (!params.approvedVersion || !params.approvedFileRef) {
    return {
      approved: false,
      requiresReapproval: true,
      reason: 'Sin versión autorizada registrada',
    };
  }
  const fileChanged = String(params.approvedFileRef).trim() !== String(params.currentFileRef || '').trim();
  const versionChanged = params.currentVersion !== params.approvedVersion;
  if (fileChanged || versionChanged) {
    return {
      approved: false,
      requiresReapproval: true,
      reason: `El arte cambió desde la versión autorizada (${params.approvedVersion}); requiere nueva aprobación`,
    };
  }
  return {
    approved: true,
    requiresReapproval: false,
    reason: `Versión ${params.approvedVersion} autorizada exactamente`,
  };
}

export function calculateChangeImpact(params: {
  oldAreaM2: number;
  newAreaM2: number;
  unitPricePerM2Cents: number;
  completedStages: string[];
}): {
  areaDeltaM2: number;
  priceDeltaCents: number;
  stagesToReview: string[];
} {
  const areaDeltaM2 = Number((params.newAreaM2 - params.oldAreaM2).toFixed(3));
  const priceDeltaCents = Math.round(areaDeltaM2 * params.unitPricePerM2Cents);
  return {
    areaDeltaM2,
    priceDeltaCents,
    stagesToReview: [...params.completedStages],
  };
}

export type VariableDataSummary = {
  columns: string[];
  rowCount: number;
  emptyCellRows: number;
  valid: boolean;
};

export function parseVariableDataTable(rawText: string): VariableDataSummary {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { columns: [], rowCount: 0, emptyCellRows: 0, valid: false };
  }
  const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const columns = lines[0].split(sep).map((c) => c.trim()).filter(Boolean);
  let emptyCellRows = 0;
  const dataLines = lines.slice(1);
  for (const line of dataLines) {
    const cells = line.split(sep).map((c) => c.trim());
    if (cells.length < columns.length || cells.slice(0, columns.length).some((c) => !c)) {
      emptyCellRows += 1;
    }
  }
  return {
    columns,
    rowCount: dataLines.length,
    emptyCellRows,
    valid: columns.length > 0 && dataLines.length > 0 && emptyCellRows === 0,
  };
}

export type DestinationDelivery = {
  destinationName: string;
  assignedQty: number;
  deliveredQty: number;
};

export function summarizeMultiDestinationDelivery(destinations: DestinationDelivery[]): {
  totalAssigned: number;
  totalDelivered: number;
  totalPending: number;
  completedDestinations: number;
  totalDestinations: number;
} {
  let totalAssigned = 0;
  let totalDelivered = 0;
  let completedDestinations = 0;
  for (const d of destinations) {
    const assigned = Math.max(0, Number(d.assignedQty || 0));
    const delivered = Math.max(0, Math.min(assigned, Number(d.deliveredQty || 0)));
    totalAssigned += assigned;
    totalDelivered += delivered;
    if (assigned > 0 && delivered >= assigned) completedDestinations += 1;
  }
  return {
    totalAssigned,
    totalDelivered,
    totalPending: Math.max(0, totalAssigned - totalDelivered),
    completedDestinations,
    totalDestinations: destinations.length,
  };
}

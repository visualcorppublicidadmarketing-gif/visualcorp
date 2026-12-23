import { evaluateArtworkPreflight } from '../pages/operations/operationsWorkflowHelpers.ts';

export type POSArtworkPreflightSummary = {
  readyForProduction: boolean;
  fileCount: number;
  latestFileName: string | null;
  revisionLabel: string;
  missingItems: string[];
  nextStepLabel: string;
};

export function summarizePOSArtworkPreflight(input: {
  assets: readonly Record<string, any>[];
  cartLines: readonly Record<string, any>[];
  approvalRequired?: boolean;
  approvalStatus?: string | null;
}): POSArtworkPreflightSummary {
  const fileCount = input.assets.length;
  const latestAsset = fileCount > 0 ? input.assets[fileCount - 1] : null;
  const latestFileName = latestAsset
    ? String(latestAsset.fileName || latestAsset.name || latestAsset.file?.name || 'Archivo adjunto')
    : null;

  const areaLines = input.cartLines.filter((line) => line.mode === 'area');
  const firstArea = areaLines[0];
  const widthCm = firstArea ? Number(firstArea.widthCm) : (input.cartLines.length > 0 ? 1 : null);
  const heightCm = firstArea ? Number(firstArea.heightCm) : (input.cartLines.length > 0 ? 1 : null);

  const preflight = evaluateArtworkPreflight({
    hasFile: fileCount > 0,
    widthCm: Number.isFinite(widthCm) && Number(widthCm) > 0 ? Number(widthCm) : null,
    heightCm: Number.isFinite(heightCm) && Number(heightCm) > 0 ? Number(heightCm) : null,
    revision: fileCount || 1,
    approvalRequired: Boolean(input.approvalRequired),
    approvalStatus: input.approvalStatus ?? null,
  });

  const nextStepLabel = preflight.readyForProduction
    ? 'Arte listo para pasar a revisión de producción.'
    : preflight.missingItems[0] === 'Archivo de arte pendiente'
      ? 'Sube el archivo de arte o confirma que el diseño se hará en taller.'
      : preflight.missingItems[0];

  return {
    readyForProduction: preflight.readyForProduction,
    fileCount,
    latestFileName,
    revisionLabel: preflight.revisionLabel,
    missingItems: preflight.missingItems,
    nextStepLabel,
  };
}

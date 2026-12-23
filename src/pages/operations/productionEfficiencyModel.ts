export type PrintableJobInput = {
  jobId: string;
  jobCode: string;
  material: string;
  machine: string;
  finish: string;
  areaM2: number;
};

export type PrintGangGroup = {
  key: string;
  material: string;
  machine: string;
  finish: string;
  jobCount: number;
  jobCodes: string[];
  totalAreaM2: number;
  estimatedLinearMeters: number;
};

export function groupCompatiblePrintJobs(
  jobs: PrintableJobInput[],
  rollWidthMeters = 1.6,
): PrintGangGroup[] {
  const safeRollWidth = Math.max(0.3, rollWidthMeters);
  const groups = new Map<string, PrintGangGroup>();

  for (const job of jobs) {
    const material = String(job.material || '').trim();
    const machine = String(job.machine || '').trim();
    const finish = String(job.finish || 'Estándar').trim();
    if (!material || !machine) continue;

    const key = `${material.toLowerCase()}|${machine.toLowerCase()}|${finish.toLowerCase()}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        material,
        machine,
        finish,
        jobCount: 0,
        jobCodes: [],
        totalAreaM2: 0,
        estimatedLinearMeters: 0,
      };
      groups.set(key, group);
    }

    group.jobCount += 1;
    group.jobCodes.push(job.jobCode);
    group.totalAreaM2 = Number((group.totalAreaM2 + Math.max(0, Number(job.areaM2 || 0))).toFixed(2));
    group.estimatedLinearMeters = Number((group.totalAreaM2 / safeRollWidth).toFixed(2));
  }

  return [...groups.values()]
    .filter((g) => g.jobCount >= 2)
    .sort((a, b) => b.jobCount - a.jobCount || b.totalAreaM2 - a.totalAreaM2);
}

export type DeliveryWindowEstimate = {
  earliestDate: string;
  latestDate: string;
  daysNeeded: number;
  blockedByMaterial: boolean;
};

function addIsoDays(dateStr: string, days: number): string {
  const ms = Date.parse(`${dateStr.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(ms)) return dateStr.slice(0, 10);
  return new Date(ms + days * 86_400_000).toISOString().slice(0, 10);
}

export function estimateDeliveryWindow(params: {
  pendingHours: number;
  dailyCapacityHours: number;
  materialsReady: boolean;
  startDate: string;
}): DeliveryWindowEstimate {
  const capacity = Math.max(1, Number(params.dailyCapacityHours || 8));
  const hours = Math.max(0, Number(params.pendingHours || 0));
  const baseDays = Math.max(1, Math.ceil(hours / capacity));
  const materialBuffer = params.materialsReady ? 0 : 2;
  const daysNeeded = baseDays + materialBuffer;

  return {
    earliestDate: addIsoDays(params.startDate, daysNeeded),
    latestDate: addIsoDays(params.startDate, daysNeeded + 1),
    daysNeeded,
    blockedByMaterial: !params.materialsReady,
  };
}

export type ControlledReprintInput = {
  id: string;
  jobCode: string;
  reason: string;
  materialConsumedQty: number;
  wasteCostCents: number;
};

export function summarizeControlledReprints(reprints: ControlledReprintInput[]): {
  count: number;
  totalMaterialQty: number;
  totalWasteCostCents: number;
  byReason: Array<{ reason: string; count: number; wasteCostCents: number }>;
} {
  const reasons = new Map<string, { reason: string; count: number; wasteCostCents: number }>();
  let totalMaterialQty = 0;
  let totalWasteCostCents = 0;

  for (const r of reprints) {
    totalMaterialQty = Number((totalMaterialQty + Math.max(0, Number(r.materialConsumedQty || 0))).toFixed(2));
    totalWasteCostCents += Math.max(0, Math.round(r.wasteCostCents || 0));
    const key = String(r.reason || 'Sin motivo').trim();
    const bucket = reasons.get(key) || { reason: key, count: 0, wasteCostCents: 0 };
    bucket.count += 1;
    bucket.wasteCostCents += Math.max(0, Math.round(r.wasteCostCents || 0));
    reasons.set(key, bucket);
  }

  return {
    count: reprints.length,
    totalMaterialQty,
    totalWasteCostCents,
    byReason: [...reasons.values()].sort((a, b) => b.wasteCostCents - a.wasteCostCents || b.count - a.count),
  };
}

export function compareEstimatedVsActualCost(params: {
  estimatedMaterialCents: number;
  actualMaterialCents: number;
  estimatedMinutes: number;
  actualMinutes: number;
  laborRatePerHourCents: number;
}): {
  materialDeltaCents: number;
  laborDeltaCents: number;
  totalDeltaCents: number;
  overBudget: boolean;
} {
  const materialDeltaCents = Math.round(params.actualMaterialCents - params.estimatedMaterialCents);
  const estLabor = Math.round((params.estimatedMinutes / 60) * params.laborRatePerHourCents);
  const actLabor = Math.round((params.actualMinutes / 60) * params.laborRatePerHourCents);
  const laborDeltaCents = actLabor - estLabor;
  const totalDeltaCents = materialDeltaCents + laborDeltaCents;

  return {
    materialDeltaCents,
    laborDeltaCents,
    totalDeltaCents,
    overBudget: totalDeltaCents > 0,
  };
}

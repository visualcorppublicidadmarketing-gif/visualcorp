export function computeMachineCapacity(
  machines: ReadonlyArray<{ id: string; name: string; availableHours: number }>,
  assignments: ReadonlyArray<{ machineId: string; estimatedHours: number }>,
): Array<{ machineId: string; name: string; availableHours: number; assignedHours: number; remainingHours: number; saturationPct: number; overloaded: boolean }> {
  return machines.map((machine) => {
    const assignedHours = Math.round(
      assignments
        .filter((a) => a.machineId === machine.id)
        .reduce((sum, a) => sum + Math.max(0, Number(a.estimatedHours) || 0), 0) * 10,
    ) / 10;
    const availableHours = Math.max(0, Number(machine.availableHours) || 0);
    const remainingHours = Math.round((availableHours - assignedHours) * 10) / 10;
    const saturationPct = availableHours > 0 ? Math.round((assignedHours / availableHours) * 1000) / 10 : (assignedHours > 0 ? 100 : 0);
    return {
      machineId: machine.id,
      name: machine.name,
      availableHours,
      assignedHours,
      remainingHours,
      saturationPct,
      overloaded: assignedHours > availableHours,
    };
  });
}

export function simulateUrgentOrderImpact(input: {
  queue: ReadonlyArray<{ id: string; code: string; estimatedHours: number; dueDayOffset: number }>;
  urgentHours: number;
  dailyCapacityHours: number;
}): {
  affectedJobs: Array<{ id: string; code: string; originalDueDay: number; projectedDay: number; delayDays: number }>;
  totalDelayedCount: number;
} {
  const cap = Math.max(0.5, Number(input.dailyCapacityHours) || 8);
  let cumulativeHours = Math.max(0, Number(input.urgentHours) || 0);
  const affectedJobs: Array<{ id: string; code: string; originalDueDay: number; projectedDay: number; delayDays: number }> = [];

  for (const job of input.queue) {
    cumulativeHours += Math.max(0, Number(job.estimatedHours) || 0);
    const projectedDay = Math.ceil(cumulativeHours / cap);
    const delayDays = Math.max(0, projectedDay - job.dueDayOffset);
    if (delayDays > 0) {
      affectedJobs.push({ id: job.id, code: job.code, originalDueDay: job.dueDayOffset, projectedDay, delayDays });
    }
  }

  return { affectedJobs, totalDelayedCount: affectedJobs.length };
}

export function evaluateFirstPieceGate(checks: {
  dimensionsOk: boolean;
  colorOk: boolean;
  finishOk: boolean;
  approvedBy?: string | null;
}): { releaseBatch: boolean; pendingItems: string[] } {
  const pendingItems: string[] = [];
  if (!checks.dimensionsOk) pendingItems.push('Verificar dimensiones de la muestra');
  if (!checks.colorOk) pendingItems.push('Aprobar fidelidad de color');
  if (!checks.finishOk) pendingItems.push('Confirmar corte y acabado');
  if (!String(checks.approvedBy || '').trim()) pendingItems.push('Registrar responsable de aprobación');
  return { releaseBatch: pendingItems.length === 0, pendingItems };
}

export function summarizeReworkLog(
  entries: ReadonlyArray<{ id: string; reason: string; cost: number }>,
): { count: number; totalCost: number; topReason: string | null } {
  if (!entries.length) return { count: 0, totalCost: 0, topReason: null };
  const reasonCounts = new Map<string, number>();
  let totalCost = 0;
  for (const entry of entries) {
    totalCost += Math.max(0, Number(entry.cost) || 0);
    const key = String(entry.reason || 'Sin causa').trim().toLowerCase();
    reasonCounts.set(key, (reasonCounts.get(key) || 0) + 1);
  }
  const topReason = [...reasonCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return {
    count: entries.length,
    totalCost: Math.round((totalCost + Number.EPSILON) * 100) / 100,
    topReason,
  };
}

export function analyzeEstimatedVsActualTime(
  records: ReadonlyArray<{ estimatedHours: number; actualHours: number }>,
): { sampleCount: number; averageDeviationPct: number; bias: 'subestimado' | 'sobreestimado' | 'preciso'; suggestedMultiplier: number } {
  const valid = records.filter((r) => r.estimatedHours > 0 && r.actualHours >= 0);
  if (!valid.length) return { sampleCount: 0, averageDeviationPct: 0, bias: 'preciso', suggestedMultiplier: 1 };

  const totalEst = valid.reduce((s, r) => s + r.estimatedHours, 0);
  const totalAct = valid.reduce((s, r) => s + r.actualHours, 0);
  const ratio = totalAct / totalEst;
  const averageDeviationPct = Math.round((ratio - 1) * 1000) / 10;
  const bias: 'subestimado' | 'sobreestimado' | 'preciso' = averageDeviationPct > 10
    ? 'subestimado'
    : averageDeviationPct < -10
      ? 'sobreestimado'
      : 'preciso';

  return {
    sampleCount: valid.length,
    averageDeviationPct,
    bias,
    suggestedMultiplier: Math.round(ratio * 100) / 100,
  };
}

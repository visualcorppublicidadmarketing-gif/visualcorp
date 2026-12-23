export type StageTimingInput = {
  jobId: string;
  jobCode?: string;
  areaName: string;
  stageTitle: string;
  status: string;
  startedAt: string;
  completedAt?: string | null;
  dueAt?: string | null;
};

export type DepartmentBottleneck = {
  areaName: string;
  activeCount: number;
  blockedCount: number;
  overdueCount: number;
  stalledCount: number;
  avgDurationHours: number;
};

export type StageBottleneckReport = {
  departments: DepartmentBottleneck[];
  stalledJobs: Array<{ jobId: string; jobCode: string; areaName: string; stageTitle: string; elapsedHours: number }>;
  slowestStage: { stageTitle: string; avgDurationHours: number } | null;
};

export function analyzeStageBottlenecks(params: {
  stages: StageTimingInput[];
  nowIso: string;
  stalledHoursThreshold?: number;
}): StageBottleneckReport {
  const nowMs = Date.parse(params.nowIso);
  const threshold = params.stalledHoursThreshold ?? 24;

  const deptMap = new Map<string, {
    areaName: string;
    activeCount: number;
    blockedCount: number;
    overdueCount: number;
    stalledCount: number;
    durationHoursSum: number;
    durationCount: number;
  }>();

  const stageDurations = new Map<string, { sum: number; count: number }>();
  const stalledJobs: StageBottleneckReport['stalledJobs'] = [];

  for (const stage of params.stages) {
    if (stage.status === 'cancelled') continue;
    const startMs = Date.parse(stage.startedAt);
    const endMs = stage.completedAt ? Date.parse(stage.completedAt) : nowMs;
    const elapsedHours = Number.isFinite(startMs) && Number.isFinite(endMs)
      ? Math.max(0, (endMs - startMs) / 3_600_000)
      : 0;

    let dept = deptMap.get(stage.areaName);
    if (!dept) {
      dept = {
        areaName: stage.areaName,
        activeCount: 0,
        blockedCount: 0,
        overdueCount: 0,
        stalledCount: 0,
        durationHoursSum: 0,
        durationCount: 0,
      };
      deptMap.set(stage.areaName, dept);
    }

    dept.durationHoursSum += elapsedHours;
    dept.durationCount += 1;

    const stageBucket = stageDurations.get(stage.stageTitle) || { sum: 0, count: 0 };
    stageBucket.sum += elapsedHours;
    stageBucket.count += 1;
    stageDurations.set(stage.stageTitle, stageBucket);

    if (stage.status !== 'completed') {
      dept.activeCount += 1;
      if (stage.status === 'blocked') dept.blockedCount += 1;
      if (stage.dueAt && Date.parse(stage.dueAt) < nowMs) dept.overdueCount += 1;
      if (elapsedHours >= threshold) {
        dept.stalledCount += 1;
        stalledJobs.push({
          jobId: stage.jobId,
          jobCode: stage.jobCode || stage.jobId.slice(0, 8),
          areaName: stage.areaName,
          stageTitle: stage.stageTitle,
          elapsedHours: Number(elapsedHours.toFixed(1)),
        });
      }
    }
  }

  const departments: DepartmentBottleneck[] = [...deptMap.values()]
    .map((d) => ({
      areaName: d.areaName,
      activeCount: d.activeCount,
      blockedCount: d.blockedCount,
      overdueCount: d.overdueCount,
      stalledCount: d.stalledCount,
      avgDurationHours: d.durationCount > 0 ? Number((d.durationHoursSum / d.durationCount).toFixed(1)) : 0,
    }))
    .sort((a, b) => (
      b.blockedCount - a.blockedCount
      || b.overdueCount - a.overdueCount
      || b.stalledCount - a.stalledCount
      || b.activeCount - a.activeCount
      || a.areaName.localeCompare(b.areaName, 'es')
    ));

  stalledJobs.sort((a, b) => b.elapsedHours - a.elapsedHours || a.jobId.localeCompare(b.jobId));

  let slowestStage: StageBottleneckReport['slowestStage'] = null;
  for (const [stageTitle, data] of stageDurations.entries()) {
    const avg = data.count > 0 ? Number((data.sum / data.count).toFixed(1)) : 0;
    if (!slowestStage || avg > slowestStage.avgDurationHours) {
      slowestStage = { stageTitle, avgDurationHours: avg };
    }
  }

  return { departments, stalledJobs, slowestStage };
}

export type ExecutiveCard = {
  id: 'sales_cash' | 'deliveries' | 'blockers' | 'losses' | 'support';
  question: string;
  value: string;
  detail: string;
  tone: 'ok' | 'warning' | 'danger';
  href: string;
};

const money = (cents: number) => new Intl.NumberFormat('es-EC', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
}).format(cents / 100);

export function buildExecutiveBrief(params: {
  salesCents: number | null;
  collectedCents: number | null;
  deliveriesDueToday: number;
  overdueDeliveries: number;
  blockedCount: number;
  bottlenecks: StageBottleneckReport;
  negativeMarginCount: number;
  agedDebtCents: number;
}): ExecutiveCard[] {
  const topDept = params.bottlenecks.departments[0];

  const salesValue = params.salesCents !== null && params.collectedCents !== null
    ? `${money(params.salesCents)} / ${money(params.collectedCents)}`
    : 'Consultar Finanzas';
  const salesDetail = params.salesCents !== null && params.collectedCents !== null
    ? 'Ventas confirmadas vs cobros del periodo'
    : 'Abre Finanzas para el corte semanal';

  return [
    {
      id: 'sales_cash',
      question: '¿Cuánto vendimos y cobramos?',
      value: salesValue,
      detail: salesDetail,
      tone: 'ok',
      href: '/operaciones/finanzas?tab=resumen',
    },
    {
      id: 'deliveries',
      question: '¿Qué entregamos hoy?',
      value: `${params.deliveriesDueToday} hoy`,
      detail: params.overdueDeliveries > 0 ? `${params.overdueDeliveries} vencidas por atender` : 'Sin entregas vencidas',
      tone: params.overdueDeliveries > 0 ? 'danger' : params.deliveriesDueToday > 0 ? 'warning' : 'ok',
      href: '/operaciones/trabajos/coordinacion',
    },
    {
      id: 'blockers',
      question: '¿Qué bloquea la producción?',
      value: `${params.blockedCount} bloqueos`,
      detail: params.bottlenecks.stalledJobs.length > 0
        ? `${params.bottlenecks.stalledJobs.length} trabajos detenidos`
        : 'Flujo sin detenciones largas',
      tone: params.blockedCount > 0 ? 'danger' : params.bottlenecks.stalledJobs.length > 0 ? 'warning' : 'ok',
      href: '/operaciones/trabajos/coordinacion',
    },
    {
      id: 'losses',
      question: '¿Dónde perdemos dinero?',
      value: params.negativeMarginCount > 0
        ? `${params.negativeMarginCount} con pérdida`
        : params.agedDebtCents > 0
          ? money(params.agedDebtCents)
          : 'Sin alertas',
      detail: params.negativeMarginCount > 0
        ? 'Trabajos o productos con margen negativo'
        : params.agedDebtCents > 0
          ? 'Cartera vencida de 31+ días'
          : 'Sin margen negativo ni mora crítica',
      tone: params.negativeMarginCount > 0 ? 'danger' : params.agedDebtCents > 0 ? 'warning' : 'ok',
      href: '/operaciones/finanzas?tab=cartera',
    },
    {
      id: 'support',
      question: '¿Quién necesita apoyo?',
      value: topDept && (topDept.blockedCount > 0 || topDept.overdueCount > 0 || topDept.stalledCount > 0)
        ? topDept.areaName
        : 'Equipos al día',
      detail: topDept && (topDept.blockedCount > 0 || topDept.overdueCount > 0 || topDept.stalledCount > 0)
        ? `${topDept.activeCount} activos · ${topDept.blockedCount} bloq. · ${topDept.avgDurationHours} h prom.`
        : 'Sin áreas saturadas en este corte',
      tone: topDept && topDept.blockedCount > 0 ? 'danger' : topDept && (topDept.overdueCount > 0 || topDept.stalledCount > 0) ? 'warning' : 'ok',
      href: '/operaciones/trabajos/coordinacion',
    },
  ];
}

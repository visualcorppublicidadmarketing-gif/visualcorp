import { PRIVATE_ADVISOR, PRIVATE_ADVISOR_LABEL } from '../../lib/financeAdvisorPrivacy.ts';

export type WeeklyGoalRow = {
  advisor_id: string;
  advisor_name: string | null;
  branch_id: string;
  branch_name: string | null;
  register_id: string | null;
  register_name: string | null;
  goal_amount: number | string | null;
  net_sales: number | string;
  sale_count: number | string;
};

export type GoalAdvisor = { id: string; name: string };
const toCents = (value: number | string | null | undefined) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? Math.max(0, Math.round(amount * 100)) : 0;
};

export function goalProgress(target: number | string | null | undefined, sold: number | string) {
  const targetCents = toCents(target);
  const soldCents = toCents(sold);
  if (!targetCents) return { target: null, sold: soldCents / 100, remaining: null, surplus: 0, percent: null, reached: false };
  const remaining = Math.max(0, targetCents - soldCents);
  // Never display a rounded 100% while there is still money missing.
  const raw = Math.round(soldCents / targetCents * 10000) / 100;
  const percent = remaining > 0 ? Math.min(99.99, raw) : raw;
  return {
    target: targetCents / 100, sold: soldCents / 100, remaining: remaining / 100,
    surplus: Math.max(0, soldCents - targetCents) / 100, percent, reached: remaining === 0,
  };
}

export function aggregateWeeklyGoals(rows: WeeklyGoalRow[], advisors: GoalAdvisor[]) {
  const directory = new Map(advisors.map(advisor => [advisor.id, advisor.name]));
  const groups = new Map<string, WeeklyGoalRow[]>();
  advisors.forEach(advisor => groups.set(advisor.id, []));
  rows.forEach(row => {
    const id = directory.has(row.advisor_id) || row.advisor_name ? row.advisor_id : PRIVATE_ADVISOR;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(id === PRIVATE_ADVISOR ? { ...row, advisor_id: id, advisor_name: null } : row);
  });
  return [...groups.entries()].map(([id, branches]) => {
    const configured = branches.filter(row => row.register_id && toCents(row.goal_amount) > 0);
    const eligible = configured.reduce((sum, row) => sum + toCents(row.net_sales), 0);
    const totalTarget = configured.reduce((sum, row) => sum + toCents(row.goal_amount), 0);
    const allSales = branches.reduce((sum, row) => sum + toCents(row.net_sales), 0);
    const progress = goalProgress(totalTarget / 100, eligible / 100);
    return {
      id, name: directory.get(id) || branches.find(row => row.advisor_name)?.advisor_name || PRIVATE_ADVISOR_LABEL,
      ...progress, totalSales: allSales / 100, saleCount: branches.reduce((sum, row) => sum + Number(row.sale_count || 0), 0),
      missing: branches.filter(row => !row.register_id || toCents(row.goal_amount) === 0).length,
      branches: branches.map(row => ({ ...row, progress: goalProgress(row.goal_amount, row.net_sales) })),
    };
  }).sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.name.localeCompare(b.name, 'es'));
}

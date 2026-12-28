export const PRIVATE_ADVISOR = 'private-commercial';
export const PRIVATE_ADVISOR_LABEL = 'Ventas sin detalle de asesor';

export function reportAdvisorId(id: string | null | undefined, visible: ReadonlySet<string> | ReadonlyMap<string, unknown>) {
  if (!id) return 'unassigned';
  return visible.has(id) ? id : PRIVATE_ADVISOR;
}

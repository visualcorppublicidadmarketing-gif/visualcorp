import type { useAuth } from '../../auth/AuthProvider';
const profiles = new Set([
  'admin',
  'owner',
  'super_admin',
  'superadmin',
  'encargado_local',
  'encargada_local',
  'asesoras',
  'asesora',
  'asesora_comercial_pos',
]);
type Access = ReturnType<typeof useAuth>;
export function allowed(a: Access) {
  if (
    a.workAccessOpen === false ||
    !a.user ||
    !a.organizationId ||
    a.loading ||
    a.accessError ||
    !a.hasPermission('quotes', 'view')
  )
    return false;
  if (a.branchScopes?.length)
    return a.branchScopes.some(
      (s) =>
        profiles.has(s.profile_key) &&
        (s.role === 'owner' ||
          s.permissions.quotes?.view === true ||
          s.permissions.quotes?.edit === true),
    );
  return a.profiles.some((p) => profiles.has(p.key));
}

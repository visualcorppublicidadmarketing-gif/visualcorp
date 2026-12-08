export type HomeProfileKey =
  | 'impresor'
  | 'disenador_grafico'
  | 'asesoras'
  | 'inventario'
  | 'admin';

export type HomeModule = {
  id: string;
  label?: string;
  to?: string;
  module?: string;
  anyOf?: string[];
};

export type HomeProfileInput =
  | string
  | {
      key?: string | null;
      profile_key?: string | null;
      role?: string | null;
      name?: string | null;
    };

export type HomeWidgets = {
  kpis: boolean;
  priorities: boolean;
  leads: boolean;
  inventoryReplenishment: boolean;
  advisorJobs: boolean;
  changelog: boolean;
};

export type HomeProfilePreset = {
  key: HomeProfileKey;
  label: string;
  badgeLabel: string;
  eyebrow: string;
  description: string;
  preferredMetricModules: string[];
  preferredGroupIds: string[];
  preferredModuleIds: string[];
};

export const HOME_PROFILE_PRESETS: Record<HomeProfileKey, HomeProfilePreset> = {
  impresor: {
    key: 'impresor',
    label: 'Impresor',
    badgeLabel: 'Impresión y taller',
    eyebrow: 'MI TRABAJO · IMPRESIÓN',
    description: 'Prioriza la cola de impresión, el control de impresoras, el terminal de taller y la cartelera.',
    preferredMetricModules: ['inventory', 'sales', 'crm', 'quotes'],
    preferredGroupIds: ['workshop-areas', 'tools', 'production-planning', 'inventory-purchasing'],
    preferredModuleIds: [
      '/operaciones/trabajos/impresion',
      '/operaciones/herramientas/control-impresora',
      '/operaciones/kiosk',
      '/operaciones/cartelera-taller',
      '/operaciones/coordinacion-trabajos',
      '/operaciones/trabajos/sublimacion',
      '/operaciones/trabajos/laser',
      '/operaciones/trabajos/taller',
      '/operaciones/archivos',
      '/operaciones/inventario',
    ],
  },
  disenador_grafico: {
    key: 'disenador_grafico',
    label: 'Diseñador gráfico',
    badgeLabel: 'Diseño y artes',
    eyebrow: 'MI TRABAJO · DISEÑO',
    description: 'Accede directo a la cola de diseño, archivos y artes, aprobación de clientes y herramientas creativas.',
    preferredMetricModules: ['crm', 'quotes', 'inventory', 'sales'],
    preferredGroupIds: ['workshop-areas', 'tools', 'production-planning', 'commercial'],
    preferredModuleIds: [
      '/operaciones/trabajos/diseno',
      '/operaciones/archivos',
      '/seguimiento',
      '/operaciones/herramientas/vector-modelo',
      '/operaciones/herramientas/monogramas',
      '/operaciones/herramientas/generador-cajas',
      '/operaciones/herramientas/solidos-3d',
      '/operaciones/cartelera-taller',
      '/operaciones/coordinacion-trabajos',
      '/operaciones/rutas-productos',
    ],
  },
  asesoras: {
    key: 'asesoras',
    label: 'Asesoras',
    badgeLabel: 'Atención comercial',
    eyebrow: 'MI TRABAJO · ASESORÍA',
    description: 'Sigue tu semana comercial, punto de venta, cotizador, solicitudes y trabajos asignados.',
    preferredMetricModules: ['quotes', 'crm', 'sales', 'inventory'],
    preferredGroupIds: ['commercial', 'finance', 'production-planning', 'workshop-areas'],
    preferredModuleIds: [
      '/operaciones/mi-semana',
      '/operaciones/pos',
      '/operaciones/cotizador',
      '/operaciones/calculadora-expres',
      '/operaciones/crm',
      '/operaciones/trabajos/asesoria',
      '/operaciones/clientes',
      '/seguimiento',
      '/operaciones/cajas-abiertas',
    ],
  },
  inventario: {
    key: 'inventario',
    label: 'Inventario',
    badgeLabel: 'Bodega y reposición',
    eyebrow: 'MI TRABAJO · INVENTARIO',
    description: 'Controla existencias, alertas de reposición, compras, solicitudes de materiales y equipos.',
    preferredMetricModules: ['inventory', 'sales', 'crm', 'quotes'],
    preferredGroupIds: ['inventory-purchasing', 'production-planning', 'workshop-areas', 'commercial'],
    preferredModuleIds: [
      '/operaciones/inventario',
      '/operaciones/compras',
      '/operaciones/solicitudes-compras',
      '/operaciones/equipos',
      '/operaciones/flujos',
      '/operaciones/catalogo',
      '/operaciones/kiosk',
    ],
  },
  admin: {
    key: 'admin',
    label: 'Administración',
    badgeLabel: 'Dirección y coordinación',
    eyebrow: 'MI TRABAJO · GESTIÓN',
    description: 'Supervisa finanzas, ventas, solicitudes comerciales, coordinación de taller e inventario.',
    preferredMetricModules: ['sales', 'crm', 'quotes', 'inventory'],
    preferredGroupIds: [
      'commercial',
      'finance',
      'production-planning',
      'inventory-purchasing',
      'workshop-areas',
      'people',
      'administration',
      'marketing',
      'website',
      'tools',
    ],
    preferredModuleIds: [
      '/operaciones/finanzas',
      '/operaciones/pos',
      '/operaciones/crm',
      '/operaciones/coordinacion-trabajos',
      '/operaciones/inventario',
      '/operaciones/compras',
      '/operaciones/equipo',
      '/operaciones/personal',
    ],
  },
};

const PROFILE_TOKEN_MAP: Record<string, HomeProfileKey> = {
  owner: 'admin',
  admin: 'admin',
  gerencia: 'admin',
  manager: 'admin',
  coordinador_taller: 'admin',
  encargado_local: 'admin',
  marketing: 'admin',
  website_admin: 'admin',
  coordinador_ventas: 'asesoras',
  asesoras: 'asesoras',
  advisor: 'asesoras',
  inventario: 'inventario',
  warehouse: 'inventario',
  impresor: 'impresor',
  personal_taller: 'impresor',
  production: 'impresor',
  disenador_grafico: 'disenador_grafico',
};

function normalizeProfileToken(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function mapTokenToHomeProfile(value: unknown): HomeProfileKey | null {
  const token = normalizeProfileToken(value);
  return token ? PROFILE_TOKEN_MAP[token] || null : null;
}

export function orderHomeModules<T extends Pick<HomeModule, 'id'>>(
  modules: readonly T[],
  preferredIds: readonly string[],
  canView: (module: T) => boolean = () => true,
): T[] {
  const rank = new Map<string, number>();
  preferredIds.forEach((id, index) => {
    if (!rank.has(id)) rank.set(id, index);
  });

  return modules
    .filter((item) => Boolean(canView(item)))
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const rankA = rank.has(a.item.id) ? (rank.get(a.item.id) as number) : Number.MAX_SAFE_INTEGER;
      const rankB = rank.has(b.item.id) ? (rank.get(b.item.id) as number) : Number.MAX_SAFE_INTEGER;
      return rankA - rankB || a.index - b.index;
    })
    .map(({ item }) => item);
}

export function resolveHomeProfiles(
  profiles: readonly HomeProfileInput[] = [],
  roles: readonly string[] = [],
): HomeProfileKey[] {
  const resolved: HomeProfileKey[] = [];
  const coveredRoles = new Set<string>();

  const pushUnique = (key: HomeProfileKey | null) => {
    if (key && !resolved.includes(key)) {
      resolved.push(key);
    }
  };

  for (const entry of profiles) {
    if (typeof entry === 'string') {
      pushUnique(mapTokenToHomeProfile(entry));
      continue;
    }
    if (!entry || typeof entry !== 'object') continue;

    const keyToken = normalizeProfileToken(entry.key ?? entry.profile_key);
    const roleToken = normalizeProfileToken(entry.role);
    const fromKey = mapTokenToHomeProfile(keyToken);

    if (fromKey) {
      pushUnique(fromKey);
      if (roleToken) coveredRoles.add(roleToken);
    } else {
      const fromRole = mapTokenToHomeProfile(roleToken);
      if (fromRole) {
        pushUnique(fromRole);
        if (roleToken) coveredRoles.add(roleToken);
      }
    }
  }

  for (const role of roles) {
    const token = normalizeProfileToken(role);
    if (!token || coveredRoles.has(token)) continue;
    pushUnique(mapTokenToHomeProfile(token));
  }

  return resolved;
}

export function resolveHomeWidgets(
  activeProfileKey: HomeProfileKey,
  hasPermission: (module: string, action: string, branchId?: string | null) => boolean,
): HomeWidgets {
  const canDashboard = Boolean(hasPermission('dashboard', 'view'));
  const canCrm = Boolean(hasPermission('crm', 'view'));
  const canInventory = Boolean(hasPermission('inventory', 'view'));
  const canSales = Boolean(hasPermission('sales', 'view'));
  const canTeam = Boolean(hasPermission('team', 'view'));

  const kpis = canDashboard;
  const priorities = canDashboard && (canCrm || canInventory);
  const changelog = canTeam;

  switch (activeProfileKey) {
    case 'asesoras':
      return {
        kpis,
        priorities,
        leads: canCrm,
        inventoryReplenishment: false,
        advisorJobs: canSales,
        changelog,
      };
    case 'inventario':
      return {
        kpis,
        priorities,
        leads: false,
        inventoryReplenishment: canInventory,
        advisorJobs: false,
        changelog,
      };
    case 'admin':
      return {
        kpis,
        priorities,
        leads: canCrm,
        inventoryReplenishment: canInventory,
        advisorJobs: false,
        changelog,
      };
    case 'impresor':
    case 'disenador_grafico':
    default:
      return {
        kpis,
        priorities,
        leads: false,
        inventoryReplenishment: false,
        advisorJobs: false,
        changelog,
      };
  }
}

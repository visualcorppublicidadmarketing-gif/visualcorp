import {
  BookOpen, Boxes, BriefcaseBusiness, Calculator, ChartNoAxesCombined,
  CalendarClock, CalendarDays, ClipboardList, Database, FileText, FolderOpen, Globe2, History, Image, Inbox, LayoutDashboard, Megaphone,
  Newspaper, Palette, Printer, ShieldCheck, ShoppingBag, ShoppingCart, Sparkles, Tag, Target, Truck, Users, Wallet, WalletCards, Radio, Workflow, MapPin, Monitor, Box, Eraser, Type, Wrench, Lightbulb, Layers3, Shapes, Download, type LucideIcon,
} from 'lucide-react';

export type AppNavLink = {
  to: string;
  label: string;
  icon: LucideIcon;
  module: string;
  end?: boolean;
  anyOf?: string[];
  keywords?: string[];
  /** Legacy or equivalent entry paths that share the same protected page. */
  aliases?: string[];
  /** Hidden from the main sidebar menu (still reachable via ModuleSubTabs, Ctrl+K, or direct URL). */
  hiddenFromSidebar?: boolean;
};

export type AppNavGroup = { id: string; label: string; icon: LucideIcon; paths: string[] };

export const navigationStyleOptions = [
  {
    id: 'categories',
    label: 'Por categorías',
    description: 'Secciones agrupadas en una barra lateral desplegable.',
  },
  {
    id: 'rail',
    label: 'Rail compacto',
    description: 'Acceso con iconos y paneles emergentes por categoría.',
  },
  {
    id: 'grid',
    label: 'Cuadrícula',
    description: 'Accesos en tarjetas para recorrer varias secciones.',
  },
  {
    id: 'dropdown',
    label: 'Lista desplegable',
    description: 'Busca y abre una sección desde una lista compacta.',
  },
  {
    id: 'adaptive',
    label: 'Adaptable',
    description: 'Barra lateral, rail en tableta y cajón en móvil.',
  },
] as const;

export type NavigationStyle = (typeof navigationStyleOptions)[number]['id'];

export const DEFAULT_NAVIGATION_STYLE: NavigationStyle = 'categories';
export type NavigationDensity = 'comfortable' | 'compact';
export type NavigationWidth = 'narrow' | 'standard' | 'wide';
export type NavigationPreferences = {
  style: NavigationStyle;
  density: NavigationDensity;
  width: NavigationWidth;
};

export const DEFAULT_NAVIGATION_PREFERENCES: NavigationPreferences = {
  style: 'categories',
  density: 'comfortable',
  width: 'standard',
};

const NAVIGATION_STYLE_STORAGE_PREFIX = 'vc-suite-navigation-style:';
const NAVIGATION_DENSITY_STORAGE_PREFIX = 'vc-suite-navigation-density:';
const NAVIGATION_WIDTH_STORAGE_PREFIX = 'vc-suite-navigation-width:';

export function isNavigationStyle(value: unknown): value is NavigationStyle {
  return typeof value === 'string'
    && navigationStyleOptions.some((option) => option.id === value);
}

export function readNavigationStylePreference(userId?: string | null): NavigationStyle {
  if (!userId || typeof window === 'undefined') return DEFAULT_NAVIGATION_STYLE;
  try {
    const stored = window.localStorage.getItem(NAVIGATION_STYLE_STORAGE_PREFIX + userId);
    return isNavigationStyle(stored) ? stored : DEFAULT_NAVIGATION_STYLE;
  } catch {
    return DEFAULT_NAVIGATION_STYLE;
  }
}

export function saveNavigationStylePreference(userId: string | null | undefined, style: NavigationStyle) {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NAVIGATION_STYLE_STORAGE_PREFIX + userId, style);
  } catch {
    // Keep the preference for this session if browser storage is unavailable.
  }
}

export function readNavigationDensityPreference(userId?: string | null): NavigationDensity {
  if (!userId || typeof window === 'undefined') return DEFAULT_NAVIGATION_PREFERENCES.density;
  try {
    return window.localStorage.getItem(NAVIGATION_DENSITY_STORAGE_PREFIX + userId) === 'compact'
      ? 'compact'
      : DEFAULT_NAVIGATION_PREFERENCES.density;
  } catch {
    return DEFAULT_NAVIGATION_PREFERENCES.density;
  }
}

export function readNavigationWidthPreference(userId?: string | null): NavigationWidth {
  if (!userId || typeof window === 'undefined') return DEFAULT_NAVIGATION_PREFERENCES.width;
  try {
    const stored = window.localStorage.getItem(NAVIGATION_WIDTH_STORAGE_PREFIX + userId);
    return stored === 'narrow' || stored === 'wide' ? stored : DEFAULT_NAVIGATION_PREFERENCES.width;
  } catch {
    return DEFAULT_NAVIGATION_PREFERENCES.width;
  }
}

export function readNavigationPreferences(userId?: string | null): NavigationPreferences {
  return {
    style: readNavigationStylePreference(userId),
    density: readNavigationDensityPreference(userId),
    width: readNavigationWidthPreference(userId),
  };
}

export function saveNavigationPreferences(userId: string | null | undefined, preferences: NavigationPreferences) {
  if (!userId || typeof window === 'undefined') return;
  saveNavigationStylePreference(userId, preferences.style);
  try {
    window.localStorage.setItem(NAVIGATION_DENSITY_STORAGE_PREFIX + userId, preferences.density);
    window.localStorage.setItem(NAVIGATION_WIDTH_STORAGE_PREFIX + userId, preferences.width);
  } catch {
    // Keep the preferences in memory if browser storage is unavailable.
  }
}

/** One user-facing navigation index for every navigation style. */
export const workspaceNavigation: AppNavLink[] = [
  { to: '/panel', aliases: ['/admin/presentacion'], label: 'Inicio', icon: LayoutDashboard, module: 'dashboard', end: true },
  // A personal overview is a frequent shortcut, not a sales category.
  { to: '/operaciones/mi-semana', label: 'Mi semana', icon: ChartNoAxesCombined, module: 'sales' },
  { to: '/operaciones/pos', label: 'POS y Cotizador', icon: ShoppingCart, module: 'sales', anyOf: ['sales', 'quotes'] },
  { to: '/operaciones/cotizador', label: 'Cotizador', icon: FileText, module: 'quotes', hiddenFromSidebar: true },
  { to: '/operaciones/calculadora-expres', label: 'Calculadora Exprés', icon: Calculator, module: 'quotes', hiddenFromSidebar: true, keywords: ['calculadora', 'rapida', 'exprés', 'm2', 'medidas', 'pvp'] },
  { to: '/operaciones/crm', label: 'Solicitudes', icon: Inbox, module: 'crm' },
  { to: '/operaciones/clientes', label: 'Directorio de clientes', icon: Users, module: 'crm', hiddenFromSidebar: true },
  { to: '/operaciones/trabajos/asesoria', label: 'Trabajos de asesoría', icon: ClipboardList, module: 'sales', anyOf: ['sales', 'workshop'] },
  { to: '/seguimiento', label: 'Portal de aprobación', icon: ShieldCheck, module: 'workshop', anyOf: ['sales', 'workshop', 'quotes', 'crm'] },
  { to: '/operaciones/catalogo', label: 'Catálogo', icon: ShoppingBag, module: 'catalog_admin' },
  { to: '/operaciones/servicios', label: 'Catálogo de servicios', icon: BriefcaseBusiness, module: 'catalog_admin', hiddenFromSidebar: true },
  { to: '/operaciones/finanzas', label: 'Finanzas', icon: ChartNoAxesCombined, module: 'finance', end: true },
  { to: '/operaciones/finanzas/resumen-diario', label: 'Resumen diario', icon: CalendarDays, module: 'finance', hiddenFromSidebar: true, keywords: ['hoy', 'ventas', 'cobros', 'pagos', 'día'] },
  { to: '/operaciones/finanzas/resumen-semanal', label: 'Resumen semanal', icon: CalendarDays, module: 'finance', hiddenFromSidebar: true, keywords: ['ventas', 'cobros', 'asesoras', 'semana', 'pagos'] },
  { to: '/operaciones/cajas-abiertas', label: 'Cajas abiertas', icon: Radio, module: 'sales', anyOf: ['sales', 'cash'], hiddenFromSidebar: true },
  { to: '/operaciones/rutas-productos', label: 'Rutas por producto', icon: Workflow, module: 'workshop', anyOf: ['sales', 'workshop'], hiddenFromSidebar: true },
  { to: '/operaciones/herramientas', label: 'Herramientas creativas', icon: Wrench, module: 'workshop', keywords: ['generadores', 'caja', 'monogramas', 'fabricación', 'corte láser'] },
  { to: '/operaciones/herramientas/etiquetas', label: 'Etiquetas y planchas', icon: Tag, module: 'workshop', hiddenFromSidebar: true, keywords: ['etiquetas', 'stickers', 'plancha', 'signmaster', 'troquel', 'vinil'] },
  { to: '/operaciones/herramientas/quitar-fondo', label: 'PNG y quitafondos IA', icon: Eraser, module: 'workshop', hiddenFromSidebar: true, keywords: ['png', 'quitar fondo', 'lote', 'transparente', 'webp', 'jpg'] },
  { to: '/operaciones/herramientas/generador-cajas', label: 'Generador de cajas', icon: Box, module: 'workshop', hiddenFromSidebar: true, keywords: ['caja', 'cajas', 'encastres', 'nesting', 'láser', 'CAM', 'MakerCase'] },
  { to: '/operaciones/herramientas/monogramas', label: 'Editor de monogramas', icon: Type, module: 'workshop', hiddenFromSidebar: true, keywords: ['monograma', 'monogramas', 'iniciales', 'texto', 'tipografía', 'SVG', 'corte láser'] },
  { to: '/operaciones/herramientas/vector-modelo', label: 'Importador vectorial', icon: Layers3, module: 'workshop', hiddenFromSidebar: true, keywords: ['vector', 'vectorial', 'SVG', 'EPS', 'AI', 'capas', 'extrusión', 'JSON', '3D'] },
  { to: '/operaciones/herramientas/solidos-3d', label: 'Editor 3D', icon: Shapes, module: 'workshop', hiddenFromSidebar: true, keywords: ['sólidos', 'figuras', 'primitivas', 'vaciado', 'booleanas', '3D', 'paramétrico'] },
  { to: '/operaciones/herramientas/control-impresora', label: 'Control', icon: Printer, module: 'printer_remote', keywords: ['control', 'visual corp control', 'impresora', 'galaxy', 'letop', 'programas', 'sucursales', 'celular', 'remoto', 'cola de artes'] },
  { to: '/operaciones/taller-tv', label: 'Pantalla TV taller', icon: Monitor, module: 'printer_remote', hiddenFromSidebar: true, keywords: ['tv', 'taller', 'pantalla', 'monitoreo', 'hot folders', 'disco'] },
  { to: '/admin/aplicaciones', aliases: ['/operaciones/aplicaciones'], label: 'Apps descargables', icon: Download, module: 'dashboard', hiddenFromSidebar: true, keywords: ['descargar', 'windows', 'apk', 'android', 'celular', 'letop', 'instalador', 'impresora'] },
  { to: '/operaciones/automatizaciones', label: 'Automatizaciones', icon: Sparkles, module: 'workshop', anyOf: ['sales', 'inventory', 'workshop', 'quotes', 'purchases'], hiddenFromSidebar: true },
  { to: '/operaciones/flujos', label: 'Flujos y producción', icon: ClipboardList, module: 'workshop', anyOf: ['sales', 'inventory', 'workshop', 'quotes', 'purchases'], hiddenFromSidebar: true },
  { to: '/operaciones/coordinacion-trabajos', aliases: ['/operaciones/trabajos'], label: 'Coordinación de trabajos', icon: ClipboardList, module: 'workshop', anyOf: ['sales', 'workshop'] },
  { to: '/operaciones/cartelera-taller', label: 'Cartelera y Mapa de Taller', icon: MapPin, module: 'workshop', anyOf: ['sales', 'workshop'], hiddenFromSidebar: true },
  { to: '/operaciones/kiosk', label: 'Terminal de taller (Kiosk)', icon: Radio, module: 'workshop', anyOf: ['sales', 'inventory', 'workshop'], hiddenFromSidebar: true },
  { to: '/operaciones/archivos', label: 'Archivos y artes (Vault)', icon: FolderOpen, module: 'workshop', anyOf: ['sales', 'workshop', 'quotes', 'crm'] },
  { to: '/operaciones/trabajos/diseno', label: 'Diseño', icon: ClipboardList, module: 'workshop', hiddenFromSidebar: true },
  { to: '/operaciones/trabajos/impresion', label: 'Impresión', icon: ClipboardList, module: 'workshop', hiddenFromSidebar: true },
  { to: '/operaciones/trabajos/sublimacion', label: 'Sublimación', icon: ClipboardList, module: 'workshop', hiddenFromSidebar: true },
  { to: '/operaciones/trabajos/laser', label: 'Corte láser', icon: ClipboardList, module: 'workshop', hiddenFromSidebar: true },
  { to: '/operaciones/trabajos/taller', label: 'Taller', icon: ClipboardList, module: 'workshop', hiddenFromSidebar: true },
  { to: '/operaciones/inventario', label: 'Inventario', icon: Boxes, module: 'inventory' },
  { to: '/operaciones/solicitudes-compras', label: 'Solicitudes de materiales', icon: ClipboardList, module: 'purchases', anyOf: ['purchases', 'workshop', 'sales'] },
  { to: '/operaciones/compras', label: 'Compras', icon: Truck, module: 'purchases' },
  { to: '/operaciones/equipos', label: 'Equipos', icon: BriefcaseBusiness, module: 'inventory' },
  { to: '/operaciones/equipo/biblioteca-ui', label: 'Biblioteca de interfaz', icon: Palette, module: 'team', hiddenFromSidebar: true },
  { to: '/operaciones/marketing', label: 'Bandeja y flujo', icon: Megaphone, module: 'marketing' },
  { to: '/operaciones/marketing/calendario', label: 'Calendario editorial', icon: CalendarDays, module: 'marketing' },
  { to: '/operaciones/marketing/campanas', label: 'Campañas y estrategia', icon: Target, module: 'marketing' },
  { to: '/operaciones/marketing/editor', label: 'Editor de diseño', icon: Palette, module: 'marketing' },
  { to: '/admin/sitio', label: 'Inicio del sitio', icon: Globe2, module: 'website', hiddenFromSidebar: true },
  { to: '/admin/servicios', label: 'Servicios', icon: BriefcaseBusiness, module: 'website', hiddenFromSidebar: true },
  { to: '/admin/tienda', label: 'Sitio Web', icon: ShoppingBag, module: 'website' },
  { to: '/admin/contenido', label: 'Contenido del sitio', icon: FileText, module: 'website', hiddenFromSidebar: true },
  { to: '/admin/blog', label: 'Contenido', icon: BookOpen, module: 'website' },
  { to: '/admin/publicaciones', label: 'Publicaciones', icon: Newspaper, module: 'website', hiddenFromSidebar: true },
  { to: '/admin/portafolio', label: 'Portafolio', icon: Image, module: 'website', hiddenFromSidebar: true },
  { to: '/admin/contacto', label: 'Contacto web', icon: Users, module: 'website', hiddenFromSidebar: true },
  { to: '/admin/pagos', label: 'Pagos web', icon: WalletCards, module: 'website' },
  { to: '/operaciones/personal', label: 'Personal', icon: Users, module: 'personnel' },
  { to: '/operaciones/equipo/horarios', label: 'Horarios y turnos', icon: CalendarClock, module: 'team_schedule' },
  { to: '/operaciones/manual-aprendizaje', label: 'Manuales y ayuda', icon: BookOpen, module: 'dashboard' },
  { to: '/admin/manual-aprendizaje', label: 'Manual de administración web', icon: BookOpen, module: 'website', hiddenFromSidebar: true },
  { to: '/operaciones/equipo', aliases: ['/operaciones/equipo/usuarios'], label: 'Usuarios, perfiles y permisos', icon: ShieldCheck, module: 'team' },
  { to: '/operaciones/cambios', label: 'Novedades', icon: History, module: 'team' },
  { to: '/admin/sugerencias', label: 'Sugerencias', icon: Lightbulb, module: 'team', keywords: ['mejoras', 'ideas', 'local', 'sitio web', 'procesos'] },
  { to: '/admin/respaldo', label: 'Respaldo y migración', icon: Database, module: 'backup' },
];

export const workspaceNavGroups: AppNavGroup[] = [
  { id: 'control', label: 'Control', icon: Printer, paths: ['/operaciones/herramientas/control-impresora', '/operaciones/taller-tv', '/admin/aplicaciones'] },
  { id: 'production', label: 'Taller y Producción', icon: Workflow, paths: ['/operaciones/coordinacion-trabajos', '/operaciones/archivos', '/operaciones/trabajos/diseno', '/operaciones/trabajos/impresion', '/operaciones/trabajos/sublimacion', '/operaciones/trabajos/laser', '/operaciones/trabajos/taller', '/operaciones/cartelera-taller', '/operaciones/rutas-productos', '/operaciones/kiosk', '/operaciones/flujos', '/operaciones/automatizaciones'] },
  { id: 'tools', label: 'Herramientas Creativas', icon: Wrench, paths: ['/operaciones/herramientas', '/operaciones/herramientas/etiquetas', '/operaciones/herramientas/quitar-fondo', '/operaciones/herramientas/generador-cajas', '/operaciones/herramientas/monogramas', '/operaciones/herramientas/vector-modelo', '/operaciones/herramientas/solidos-3d'] },
  { id: 'finance', label: 'Finanzas', icon: Wallet, paths: ['/operaciones/finanzas', '/operaciones/finanzas/resumen-diario', '/operaciones/finanzas/resumen-semanal', '/operaciones/cajas-abiertas'] },
  { id: 'catalog', label: 'Catálogo', icon: ShoppingBag, paths: ['/operaciones/catalogo', '/operaciones/servicios'] },
  { id: 'inventory-purchasing', label: 'Inventario y compras', icon: Boxes, paths: ['/operaciones/inventario', '/operaciones/solicitudes-compras', '/operaciones/compras', '/operaciones/equipos'] },
  { id: 'marketing', label: 'Marketing', icon: Megaphone, paths: ['/operaciones/marketing', '/operaciones/marketing/calendario', '/operaciones/marketing/campanas', '/operaciones/marketing/editor'] },
  { id: 'website', label: 'Sitio Web y Contenido', icon: Globe2, paths: ['/admin/tienda', '/admin/servicios', '/admin/pagos', '/admin/blog', '/admin/publicaciones', '/admin/portafolio', '/admin/sitio', '/admin/contenido', '/admin/contacto'] },
  { id: 'commercial', label: 'Comercial, Equipo y Manuales', icon: BriefcaseBusiness, paths: ['/operaciones/pos', '/operaciones/cotizador', '/operaciones/calculadora-expres', '/operaciones/crm', '/operaciones/clientes', '/operaciones/trabajos/asesoria', '/seguimiento', '/operaciones/personal', '/operaciones/equipo/horarios', '/operaciones/manual-aprendizaje', '/admin/manual-aprendizaje', '/operaciones/equipo', '/operaciones/equipo/biblioteca-ui', '/operaciones/cambios', '/admin/sugerencias', '/admin/respaldo'] },
];

/**
 * Route-to-module index shared by the route guard and sidebar.
 * Existing /admin and /operaciones roots are compatibility aliases to /panel.
 */
export const permissionByPath: Record<string, string> = Object.fromEntries(
  [
    ...workspaceNavigation.flatMap(({ to, aliases, module }) => [
      [to, module],
      ...(aliases || []).map((alias) => [alias, module]),
    ]),
    ['/operaciones/herramientas/', 'workshop'], ['/operaciones/herramientas/etiquetas/', 'workshop'], ['/operaciones/herramientas/quitar-fondo/', 'workshop'], ['/operaciones/herramientas/generador-cajas/', 'workshop'], ['/operaciones/herramientas/monogramas/', 'workshop'], ['/operaciones/herramientas/vector-modelo/', 'workshop'], ['/operaciones/herramientas/solidos-3d/', 'workshop'], ['/operaciones/herramientas/control-impresora/', 'printer_remote'], ['/operaciones/taller-tv', 'printer_remote'], ['/operaciones/taller-tv/', 'printer_remote'], ['/admin/aplicaciones/', 'dashboard'],
    ['/admin/solicitudes', 'crm'], ['/admin/marketing', 'marketing'],
    ['/admin/cambios', 'team'], ['/admin/catalogo', 'catalog_admin'],
    ['/admin', 'dashboard'], ['/operaciones', 'dashboard'],
  ],
);

export const legacyPanelPaths = new Set(['/admin', '/operaciones']);

export function canViewNavigationItem(
  item: AppNavLink,
  hasPermission: (module: string, action: string, branchId?: string | null) => boolean,
) {
  if (item.to === '/panel') {
    return hasPermission('dashboard', 'view')
      || workspaceNavigation.some((link) => link.to !== '/panel' && canViewNavigationItem(link, hasPermission));
  }
  return item.anyOf
    ? item.anyOf.some((module) => hasPermission(module, 'view'))
    : hasPermission(item.module, 'view');
}

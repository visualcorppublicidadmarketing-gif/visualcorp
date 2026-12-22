import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  CloudDrizzle,
  CloudLightning,
  CloudRain,
  CloudSun,
  FileText,
  Info,
  LayoutGrid,
  MapPin,
  Palette,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  Snowflake,
  Sun,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { formatMoney, useWorkspace } from '../../app/workspace';
import { AppFrame } from '../../app/layout';
import { workspaceNavigation, workspaceNavGroups, canViewNavigationItem } from '../../app/navigation';
import {
  HOME_PROFILE_PRESETS,
  orderHomeModules,
  resolveHomeProfiles,
  resolveHomeWidgets,
  type HomeProfileKey,
} from '../../app/homeModules';
import { legacyRoleNames } from '../../auth/accessCatalog';
import { WorkspaceLauncher } from '../../components/workspace';
import { AnimatedList, clearSpotlight, GlassSparkline, NumberTicker, SpotlightLayer, updateSpotlight } from '../../components/ui/MagicComponents';
import { WidgetErrorBoundary } from '../../components/ui/ResilienceKit';
import { useAuth, type DesignGroupAccess } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { Skeleton } from '../../components/ui/Skeleton';
import { UiLiquidGlassAccent } from '../../components/ui/DesignSystemPrimitives';
import './unified-home.css';

const LazyLeadsTable = lazy(() =>
  import('./CRMRequestsWidget').then((module) => ({ default: module.CRMRequestsWidget })),
);
const LazyInventoryReplenishment = lazy(() =>
  import('../../components/InventoryReplenishment').then((module) => ({
    default: module.InventoryReplenishment,
  })),
);
const LazyAdvisorJobsSection = lazy(() =>
  import('../operations/AdvisorJobsSection').then((module) => ({
    default: module.AdvisorJobsSection,
  })),
);
const LazyChangeLogPanel = lazy(() =>
  import('../../components/ChangeLog').then((module) => ({
    default: module.ChangeLogPanel,
  })),
);

const HOME_PROFILE_STORAGE_PREFIX = 'vc-home-profile-v1:';

const HOME_PROFILE_ICONS: Record<HomeProfileKey, typeof Printer> = {
  impresor: Printer,
  disenador_grafico: Palette,
  asesoras: BriefcaseBusiness,
  inventario: Boxes,
  admin: ShieldCheck,
};

const metricCards = [
  { module: 'sales', to: '/operaciones/pos', key: 'sales_today_total', label: 'Ventas de hoy', scope: 'HOY', noteKey: 'sales_today_count', note: 'ventas confirmadas', icon: Wallet, tone: 'blue', money: true },
  { module: 'crm', to: '/operaciones/crm', key: 'open_leads', label: 'Solicitudes abiertas', scope: 'SEGUIMIENTO', note: 'Pendientes de atención comercial', icon: Users, tone: 'violet' },
  { module: 'quotes', to: '/operaciones/cotizador', key: 'quotes_this_month', label: 'Cotizaciones del mes', scope: 'MES ACTUAL', note: 'Propuestas creadas este mes', icon: FileText, tone: 'amber' },
  { module: 'inventory', to: '/operaciones/inventario', key: 'inventory_items', label: 'Artículos activos', scope: 'INVENTARIO', noteKey: 'inventory_low_stock', note: 'en nivel mínimo', icon: Boxes, tone: 'rose' },
];

const weatherDetails = (code: number) => {
  if (code === 0) return { label: 'Despejado', Icon: Sun };
  if (code <= 2) return { label: 'Parcialmente nublado', Icon: CloudSun };
  if (code === 3 || code === 45 || code === 48) return { label: code === 3 ? 'Nublado' : 'Neblina', Icon: Cloud };
  if (code <= 57) return { label: 'Llovizna', Icon: CloudDrizzle };
  if (code <= 67 || (code >= 80 && code <= 82)) return { label: 'Lluvia', Icon: CloudRain };
  if (code <= 77) return { label: 'Frío', Icon: Snowflake };
  if (code >= 95) return { label: 'Tormenta', Icon: CloudLightning };
  return { label: 'Nublado', Icon: Cloud };
};

function firstNameFromGoogle(user: any) {
  const identity = user?.identities?.find((item: any) => item.provider === 'google')?.identity_data;
  const name = user?.user_metadata?.given_name || identity?.given_name || user?.user_metadata?.full_name
    || user?.user_metadata?.name || identity?.full_name || identity?.name || user?.email?.split('@')[0] || 'Visual Corp';
  return String(name).trim().split(/\s+/)[0] || 'Visual Corp';
}

function weatherCityFromLocation(location: string) {
  const parts = location.split(',').map((part) => part.trim()).filter(Boolean);
  const countryIndex = parts.findIndex((part) => /ecuador/i.test(part));
  if (countryIndex > 0) return parts[countryIndex - 1];
  return parts.length > 1 ? parts[parts.length - 1] : parts[0] || 'Milagro';
}

function isHomeProfileKey(value: unknown): value is HomeProfileKey {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(HOME_PROFILE_PRESETS, value);
}

function readStoredHomeProfile(storageKey: string): HomeProfileKey | null {
  try {
    const saved = window.localStorage.getItem(storageKey);
    return isHomeProfileKey(saved) ? saved : null;
  } catch {
    return null;
  }
}

const descriptions: Record<string, string> = {
  '/operaciones/pos': 'Registra ventas y administra la caja.',
  '/operaciones/mi-semana': 'Revisa tus resultados comerciales de la semana.',
  '/operaciones/rutas-productos': 'Consulta las etapas de trabajo de cada producto.',
  '/operaciones/trabajos/asesoria': 'Da seguimiento a los trabajos del área comercial.',
  '/operaciones/cajas-abiertas': 'Revisa los turnos de caja abiertos.',
  '/operaciones/kiosk': 'Accede a las tareas desde la terminal del taller.',
  '/operaciones/coordinacion-trabajos': 'Organiza responsables, fechas y avances de producción.',
  '/operaciones/cartelera-taller': 'Consulta prioridades y tiempos de entrega en cartelera.',
  '/operaciones/herramientas/control-impresora': 'Centro de control de impresoras, cola de artes WebP y flota conectada.',
  '/operaciones/trabajos/diseno': 'Consulta los trabajos pendientes de diseño.',
  '/operaciones/trabajos/impresion': 'Consulta la cola de impresión y sus avances.',
  '/operaciones/trabajos/sublimacion': 'Consulta los trabajos del área de sublimación.',
  '/operaciones/trabajos/laser': 'Consulta los trabajos de corte láser.',
  '/operaciones/trabajos/taller': 'Revisa las tareas y entregables del taller.',
  '/operaciones/finanzas': 'Consulta ventas y pagos registrados.',
  '/operaciones/cotizador': 'Prepara propuestas con el catálogo compartido.',
  '/operaciones/calculadora-expres': 'Calcula precios al instante por medida, cantidad y tarifa.',
  '/operaciones/crm': 'Da seguimiento a solicitudes y oportunidades.',
  '/operaciones/clientes': 'Consulta el directorio y las fichas 360° de clientes.',
  '/operaciones/automatizaciones': 'Configura reglas de trabajo y alertas de materiales.',
  '/operaciones/archivos': 'Encuentra diseños, bocetos y evidencias de entrega.',
  '/seguimiento': 'Consulta el avance de pedidos y la aprobación de diseños.',
  '/operaciones/flujos': 'Coordina caja, producción, traslados y entregas.',
  '/operaciones/inventario': 'Revisa existencias, movimientos y reposición.',
  '/operaciones/compras': 'Organiza compras y registra recepciones.',
  '/operaciones/solicitudes-compras': 'Revisa y registra solicitudes de reposición y materiales.',
  '/operaciones/equipos': 'Consulta equipos y maquinaria por área.',
  '/operaciones/catalogo': 'Gestiona artículos y tarifas del catálogo.',
  '/operaciones/equipo/horarios': 'Administra horarios laborales, excepciones y turnos de limpieza.',
  '/operaciones/marketing': 'Organiza campañas y calendario.',
  '/admin/sitio': 'Edita el contenido principal del sitio.',
  '/admin/servicios': 'Mantén la información de servicios.',
  '/admin/tienda': 'Administra productos de la tienda web.',
  '/admin/blog': 'Gestiona artículos del blog.',
  '/admin/publicaciones': 'Administra publicaciones del sitio.',
  '/admin/portafolio': 'Actualiza proyectos del portafolio.',
  '/admin/contacto': 'Edita la información y canales de contacto.',
  '/operaciones/personal': 'Consulta y administra fichas de personal.',
  '/operaciones/equipo': 'Configura usuarios, perfiles y permisos.',
  '/operaciones/equipo/biblioteca-ui': 'Explora componentes, tokens y patrones de interfaz de la Suite.',
  '/operaciones/cambios': 'Revisa novedades compartidas del equipo.',
  '/admin/sugerencias': 'Registra y da seguimiento a sugerencias de mejora del equipo.',
  '/admin/respaldo': 'Consulta respaldos locales y el alcance de sincronización.',
};

type TrendPoint = { key: string; shortLabel: string; fullLabel: string; value: number };
type MetricTrend = { points: TrendPoint[]; currentWeek: number; previousWeek: number; changePercent: number | null };

const guayaquilDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit',
});
const trendShortDateFormatter = new Intl.DateTimeFormat('es-EC', { timeZone: 'UTC', weekday: 'short' });
const trendFullDateFormatter = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long',
});

function guayaquilDateKey(date: Date) {
  const parts = Object.fromEntries(guayaquilDateFormatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function shiftDateKey(key: string, amount: number) {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + amount));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function mondayDateKey(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

function dailyMetricTrend(rows: Array<{ created_at: string; total?: number | string }>, kind: 'sales' | 'quotes', todayKey = guayaquilDateKey(new Date())): MetricTrend {
  const keys = Array.from({ length: 14 }, (_, index) => shiftDateKey(todayKey, index - 13));
  const totals = new Map(keys.map((key) => [key, 0]));

  for (const row of rows) {
    const createdAt = Date.parse(row.created_at);
    if (!Number.isFinite(createdAt)) continue;
    const key = guayaquilDateKey(new Date(createdAt));
    if (!totals.has(key)) continue;
    const value = kind === 'sales' ? Number(row.total) : 1;
    if (Number.isFinite(value)) totals.set(key, (totals.get(key) || 0) + value);
  }

  const points = keys.map((key) => {
    const atNoonUtc = new Date(`${key}T12:00:00Z`);
    return {
      key,
      shortLabel: trendShortDateFormatter.format(atNoonUtc).replace(/\.$/, ''),
      fullLabel: trendFullDateFormatter.format(atNoonUtc),
      value: totals.get(key) || 0,
    };
  });
  const previousWeek = points.slice(0, 7).reduce((sum, point) => sum + point.value, 0);
  const currentWeek = points.slice(7).reduce((sum, point) => sum + point.value, 0);
  const changePercent = previousWeek > 0 ? Math.round(((currentWeek - previousWeek) / previousWeek) * 100) : null;
  return { points, currentWeek, previousWeek, changePercent };
}

function metricTrendLabel(trend: MetricTrend) {
  if (trend.changePercent === null) return trend.currentWeek > 0 ? 'Actividad reciente' : 'Sin movimientos';
  return `${trend.changePercent > 0 ? '+' : ''}${trend.changePercent}% vs. semana previa`;
}

function metricTrendAccessibleLabel(trend: MetricTrend, isMoney: boolean) {
  const current = isMoney ? formatMoney(trend.currentWeek) : String(trend.currentWeek);
  const previous = isMoney ? formatMoney(trend.previousWeek) : String(trend.previousWeek);
  return `Últimos siete días: ${current}; siete días anteriores: ${previous}. ${metricTrendLabel(trend)}.`;
}

function metricValue(summary: any, key: string) {
  return summary?.[key] ?? '—';
}

function WidgetSuspenseFallback({ label }: { label: string }) {
  return (
    <div className="panel unified-widget-skeleton" role="status">
      <span className="sr-only">{label}</span>
      <Skeleton className="dashboard-priority-skeleton" />
      <Skeleton className="dashboard-priority-skeleton is-short" />
    </div>
  );
}

export function UnifiedHome() {
  const { user, roles, profiles, designGroups, organizationId, hasPermission } = useAuth();
  const { data } = useWorkspace();
  const navigate = useNavigate();
  const [now, setNow] = useState(() => new Date());
  const [weather, setWeather] = useState<{ temperature: number; code: number } | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(true);
  const [summary, setSummary] = useState<any>(null);
  const [metricTrends, setMetricTrends] = useState<Partial<Record<'sales_today_total' | 'quotes_this_month', MetricTrend>>>({});
  const [trendLimitReached, setTrendLimitReached] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  const resolvedProfiles = useMemo(() => resolveHomeProfiles(profiles, roles), [profiles, roles]);
  const canPreviewAllProfiles = resolvedProfiles.includes('admin') || roles.includes('owner') || roles.includes('admin');
  const availableProfiles = useMemo<HomeProfileKey[]>(
    () => (canPreviewAllProfiles ? ['admin', 'impresor', 'disenador_grafico', 'asesoras', 'inventario'] : resolvedProfiles),
    [canPreviewAllProfiles, resolvedProfiles],
  );
  const profileStorageKey = `${HOME_PROFILE_STORAGE_PREFIX}${user?.id || 'anonymous'}`;
  const [selectedProfile, setSelectedProfile] = useState<HomeProfileKey | null>(() => readStoredHomeProfile(profileStorageKey));

  useEffect(() => {
    setSelectedProfile(readStoredHomeProfile(profileStorageKey));
  }, [profileStorageKey]);

  const activeProfileKey: HomeProfileKey = selectedProfile && availableProfiles.includes(selectedProfile)
    ? selectedProfile
    : (availableProfiles[0] ?? 'admin');
  const activePreset = HOME_PROFILE_PRESETS[activeProfileKey];

  const handleSelectProfile = (nextKey: HomeProfileKey) => {
    if (!availableProfiles.includes(nextKey)) return;
    setSelectedProfile(nextKey);
    try {
      window.localStorage.setItem(profileStorageKey, nextKey);
    } catch {
      // Keep selection in session state if localStorage is restricted.
    }
  };

  const widgets = useMemo(
    () => resolveHomeWidgets(activeProfileKey, hasPermission),
    [activeProfileKey, hasPermission],
  );
  const canViewSummary = widgets.kpis;
  const [loading, setLoading] = useState(Boolean(supabase) && canViewSummary);
  const [liveArtQueueCount, setLiveArtQueueCount] = useState<number | null>(null);
  const [pendingDesignCount, setPendingDesignCount] = useState<number | null>(null);

  const canViewArtQueuePulse = Boolean(
    hasPermission('printer_remote', 'view')
    && (activeProfileKey === 'impresor' || activeProfileKey === 'disenador_grafico' || activeProfileKey === 'admin'),
  );
  const canViewDesignQueuePulse = Boolean(
    hasPermission('workshop', 'view') && activeProfileKey === 'disenador_grafico',
  );

  const greetingName = firstNameFromGoogle(user);
  const primaryRole = profiles.find((profile: any) => profile.name)?.name
    || roles.map((role: string) => legacyRoleNames[role] || role.replaceAll('_', ' ')).join(' · ')
    || activePreset.label;
  const city = weatherCityFromLocation(String(data?.settings?.location || 'Milagro, Ecuador'));

  const availableLinks = useMemo(
    () => orderHomeModules(
      workspaceNavigation.map((item) => ({ ...item, id: item.to })),
      activePreset.preferredModuleIds,
      (item) => item.to !== '/panel' && canViewNavigationItem(item, hasPermission),
    ),
    [activePreset.preferredModuleIds, hasPermission],
  );

  const visibleGroups = useMemo(() => {
    const grouped = workspaceNavGroups.flatMap((group) => {
      const items = availableLinks.filter((item) => !item.hiddenFromSidebar && group.paths.includes(item.to));
      return items.length ? [{ ...group, items }] : [];
    });
    return orderHomeModules(grouped, activePreset.preferredGroupIds, () => true);
  }, [availableLinks, activePreset.preferredGroupIds]);

  const workspaceToolCount = visibleGroups.reduce((count, group) => count + group.items.length, 0);

  const visibleMetrics = useMemo(() => {
    if (!widgets.kpis) return [];
    return orderHomeModules(
      metricCards.map((card) => ({ ...card, id: card.module })),
      activePreset.preferredMetricModules,
      (card) => hasPermission(card.module, 'view') && availableLinks.some((item) => item.to === card.to),
    );
  }, [widgets.kpis, activePreset.preferredMetricModules, hasPermission, availableLinks]);

  const canViewSalesTrend = visibleMetrics.some(({ key }) => key === 'sales_today_total');
  const canViewQuotesTrend = visibleMetrics.some(({ key }) => key === 'quotes_this_month');

  const groupLabelByPath = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of workspaceNavGroups) {
      for (const path of group.paths) map.set(path, group.label);
    }
    return map;
  }, []);

  const quickLinks = useMemo(
    () => availableLinks
      .slice(0, 4)
      .map((item) => ({ ...item, groupLabel: groupLabelByPath.get(item.to) || activePreset.badgeLabel })),
    [availableLinks, groupLabelByPath, activePreset.badgeLabel],
  );

  const priorityDataComplete = (!hasPermission('crm', 'view') || typeof summary?.open_leads === 'number')
    && (!hasPermission('inventory', 'view') || typeof summary?.inventory_low_stock === 'number');

  const priorities = useMemo(() => {
    const items: { key: string; to: string; icon: typeof Users; title: string; detail: string; count: number }[] = [];
    const openLeads = summary?.open_leads;
    const lowStock = summary?.inventory_low_stock;
    if (hasPermission('crm', 'view') && typeof openLeads === 'number' && openLeads > 0) {
      items.push({
        key: 'crm',
        to: '/operaciones/crm',
        icon: Users,
        title: `${openLeads} ${openLeads === 1 ? 'solicitud necesita' : 'solicitudes necesitan'} seguimiento`,
        detail: 'Revisa su etapa y define el siguiente contacto.',
        count: openLeads,
      });
    }
    if (hasPermission('inventory', 'view') && typeof lowStock === 'number' && lowStock > 0) {
      items.push({
        key: 'inventory',
        to: '/operaciones/inventario',
        icon: ClipboardCheck,
        title: `${lowStock} ${lowStock === 1 ? 'artículo requiere' : 'artículos requieren'} revisión de existencias`,
        detail: 'Confirma el conteo físico antes de iniciar una reposición.',
        count: lowStock,
      });
    }
    return items;
  }, [hasPermission, summary]);

  const inventoryItems = useMemo(() => {
    if (!widgets.inventoryReplenishment) return [];
    return (data?.inventory || []).filter((item: any) => hasPermission('inventory', 'view', item.branchId ?? null));
  }, [data?.inventory, hasPermission, widgets.inventoryReplenishment]);

  const isGraphicDesigner = resolvedProfiles.includes('disenador_grafico');
  const resolveDesignGroupTarget = (groupRole: DesignGroupAccess['role']) => {
    const canWorkshop = hasPermission('workshop', 'view');
    const canSales = hasPermission('sales', 'view');
    if (groupRole === 'designer') {
      if (canWorkshop) return { to: '/operaciones/trabajos/diseno', cta: 'Abrir cola de diseño' };
      if (canSales) return { to: '/operaciones/mi-semana', cta: 'Abrir mi semana' };
      return null;
    }
    if (canSales) return { to: '/operaciones/mi-semana', cta: 'Abrir mi semana' };
    if (canWorkshop) return { to: '/operaciones/trabajos/diseno', cta: 'Abrir cola de diseño' };
    return null;
  };

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const loadWeather = async () => {
      setWeatherLoading(true);
      setWeather(null);
      try {
        const placeResponse = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=5&language=es&format=json`, { signal: controller.signal });
        if (!placeResponse.ok) throw new Error('Location unavailable');
        const places = await placeResponse.json();
        const place = (places.results || []).find((item: any) => item.country_code === 'EC' && /guayas/i.test(`${item.admin1 || ''} ${item.name || ''}`))
          || (places.results || []).find((item: any) => item.country_code === 'EC');
        if (!place) throw new Error('Location unavailable');
        const weatherResponse = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code&timezone=America%2FGuayaquil`, { signal: controller.signal });
        if (!weatherResponse.ok) throw new Error('Weather unavailable');
        const result = await weatherResponse.json();
        if (active && Number.isFinite(result.current?.temperature_2m) && Number.isFinite(result.current?.weather_code)) {
          setWeather({ temperature: Math.round(result.current.temperature_2m), code: result.current.weather_code });
        }
      } catch {
        if (active && !controller.signal.aborted) setWeather(null);
      } finally {
        if (active) setWeatherLoading(false);
      }
    };
    void loadWeather();
    const timer = window.setInterval(() => void loadWeather(), 30 * 60 * 1000);
    return () => { active = false; controller.abort(); window.clearInterval(timer); };
  }, [city]);

  useEffect(() => {
    if (!canViewSummary) { setLoading(false); setError(''); setSummary(null); return undefined; }
    if (!supabase) { setLoading(false); setError('No hay conexión con la base compartida.'); return undefined; }
    let active = true;
    setLoading(true);
    setError('');
    void (async () => {
      try {
        const { data: summaryData, error: queryError } = await supabase.rpc('get_visualcorp_operations_summary');
        if (!active) return;
        if (queryError) setError('No se pudo actualizar el resumen. Comprueba la conexión e inténtalo de nuevo.');
        else setSummary(summaryData);
      } catch {
        if (active) setError('No se pudo actualizar el resumen. Comprueba la conexión e inténtalo de nuevo.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [canViewSummary, refreshKey]);

  useEffect(() => {
    setTrendLimitReached([]);
    if (!supabase || !organizationId || (!canViewSalesTrend && !canViewQuotesTrend)) {
      setMetricTrends({});
      return undefined;
    }

    const controller = new AbortController();
    let active = true;
    setMetricTrends({});
    const todayKey = guayaquilDateKey(new Date());
    const from = `${shiftDateKey(todayKey, -13)}T00:00:00-05:00`;
    const to = `${shiftDateKey(todayKey, 1)}T00:00:00-05:00`;

    void (async () => {
      const salesQuery = canViewSalesTrend
        ? supabase.from('sales').select('created_at,total', { count: 'exact' })
          .eq('organization_id', organizationId).eq('status', 'confirmed')
          .gte('created_at', from).lt('created_at', to).order('created_at', { ascending: true })
          .limit(1000).abortSignal(controller.signal)
        : Promise.resolve(null);
      const quotesQuery = canViewQuotesTrend
        ? supabase.from('central_quotes').select('created_at', { count: 'exact' })
          .eq('organization_id', organizationId).gte('created_at', from).lt('created_at', to)
          .order('created_at', { ascending: true }).limit(1000).abortSignal(controller.signal)
        : Promise.resolve(null);

      const [salesResult, quotesResult] = await Promise.all([salesQuery, quotesQuery]);
      if (!active) return;

      const limitReached: string[] = [];
      if (salesResult && !salesResult.error && salesResult.data?.length === 1000
        && (salesResult.count === null || salesResult.count > salesResult.data.length)) {
        limitReached.push('ventas');
      }
      if (quotesResult && !quotesResult.error && quotesResult.data?.length === 1000
        && (quotesResult.count === null || quotesResult.count > quotesResult.data.length)) {
        limitReached.push('cotizaciones');
      }
      setTrendLimitReached(limitReached);

      const nextTrends: Partial<Record<'sales_today_total' | 'quotes_this_month', MetricTrend>> = {};
      if (salesResult && !salesResult.error && salesResult.data
        && (salesResult.count === null || salesResult.count <= salesResult.data.length)
        && (salesResult.count !== null || salesResult.data.length < 1000)) {
        nextTrends.sales_today_total = dailyMetricTrend(salesResult.data, 'sales', todayKey);
      }
      if (quotesResult && !quotesResult.error && quotesResult.data
        && (quotesResult.count === null || quotesResult.count <= quotesResult.data.length)
        && (quotesResult.count !== null || quotesResult.data.length < 1000)) {
        nextTrends.quotes_this_month = dailyMetricTrend(quotesResult.data, 'quotes', todayKey);
      }
      setMetricTrends(nextTrends);
    })().catch(() => {
      if (active) {
        setMetricTrends({});
        setTrendLimitReached([]);
      }
    });

    return () => { active = false; controller.abort(); };
  }, [canViewSalesTrend, canViewQuotesTrend, organizationId, refreshKey]);

  useEffect(() => {
    if (!supabase || !organizationId || (!canViewArtQueuePulse && !canViewDesignQueuePulse)) {
      setLiveArtQueueCount(null);
      setPendingDesignCount(null);
      return undefined;
    }
    let active = true;
    void (async () => {
      try {
        if (canViewArtQueuePulse) {
          const { count, error: artErr } = await supabase
            .from('fleet_art_queue')
            .select('id', { count: 'exact', head: true })
            .eq('organization_id', organizationId)
            .neq('status', 'archived');
          if (active && !artErr && typeof count === 'number') {
            setLiveArtQueueCount(count);
          }
        } else if (active) {
          setLiveArtQueueCount(null);
        }

        if (canViewDesignQueuePulse) {
          const { count, error: designErr } = await supabase
            .from('design_queue_jobs')
            .select('id', { count: 'exact', head: true })
            .eq('organization_id', organizationId)
            .in('status', ['waiting', 'ready', 'in_progress', 'paused', 'blocked']);
          if (active && !designErr && typeof count === 'number') {
            setPendingDesignCount(count);
          }
        } else if (active) {
          setPendingDesignCount(null);
        }
      } catch {
        // Keep home summary resilient if auxiliary counters are unavailable.
      }
    })();
    return () => { active = false; };
  }, [canViewArtQueuePulse, canViewDesignQueuePulse, organizationId, refreshKey]);

  const updatedAt = summary?.as_of && Number.isFinite(Date.parse(summary.as_of))
    ? new Intl.DateTimeFormat('es-EC', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Guayaquil' }).format(new Date(summary.as_of))
    : '';
  const currentTime = new Intl.DateTimeFormat('es-EC', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Guayaquil' }).format(now).replace(/\s/g, '\u00a0');
  const currentDate = new Intl.DateTimeFormat('es-EC', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Guayaquil' }).format(now);
  const todayKey = guayaquilDateKey(now);
  const currentWeekStart = useMemo(() => mondayDateKey(todayKey), [todayKey]);
  const currentWeekEnd = useMemo(() => shiftDateKey(currentWeekStart, 6), [currentWeekStart]);
  const weatherView = weather ? weatherDetails(weather.code) : null;
  const WeatherIcon = weatherView?.Icon || CloudSun;
  const ActiveProfileIcon = HOME_PROFILE_ICONS[activeProfileKey] ?? BriefcaseBusiness;
  const primaryQuickLink = quickLinks[0];
  const canPresentSuite = activeProfileKey === 'admin' && hasPermission('dashboard', 'view');

  const handleOpenCommandSearch = () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true }));
  };

  return <AppFrame area="operations">
    <div className="unified-dashboard">
      <header className="unified-dashboard-hero">
        <UiLiquidGlassAccent />
        <div className="unified-dashboard-hero-copy">
          <div className="unified-dashboard-eyebrow">
            <span className="unified-dashboard-mark"><ClipboardCheck size={17} aria-hidden="true" /></span>
            <span>HOLA, {greetingName.toUpperCase()}</span>
          </div>
          <h1>Mi trabajo<span className="unified-greeting-dot">.</span></h1>
          <p>{activePreset.description}</p>
          <div className="unified-dashboard-badges">
            <span><ActiveProfileIcon size={14} aria-hidden="true" />Perfil · {activePreset.label}</span>
            {primaryRole !== activePreset.label && <span>{primaryRole}</span>}
            <span><MapPin size={14} aria-hidden="true" />{data?.settings?.location || 'Milagro, Ecuador'}</span>
          </div>
          {availableProfiles.length > 1 && (
            <div className="home-profile-switcher" role="group" aria-label="Perfil de inicio">
              <span className="home-profile-switcher-label">
                {canPreviewAllProfiles && resolvedProfiles.length <= 1 ? 'Vista por perfil' : 'Perfil de inicio'}
              </span>
              <div className="home-profile-switcher-chips">
                {availableProfiles.map((profileKey) => {
                  const preset = HOME_PROFILE_PRESETS[profileKey];
                  const ProfileIcon = HOME_PROFILE_ICONS[profileKey];
                  const isActive = profileKey === activeProfileKey;
                  return (
                    <button
                      key={profileKey}
                      type="button"
                      className={`home-profile-chip${isActive ? ' is-active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => handleSelectProfile(profileKey)}
                    >
                      <ProfileIcon size={14} aria-hidden="true" className="home-profile-chip-icon" />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="unified-dashboard-hero-side">
          <div className="unified-dashboard-context">
            <div className="unified-clock-card"><span className="unified-context-label">HORA LOCAL</span><strong>{currentTime}</strong><small>{currentDate}</small></div>
            <div className="unified-weather-card" aria-label={weatherView ? `${weatherView.label}, ${weather?.temperature} grados en ${city}` : `Clima de ${city}`}>
              <span className="unified-context-label"><MapPin size={12} aria-hidden="true"/>{city}</span>
              <WeatherIcon size={25} aria-hidden="true"/>
              <strong>{weatherLoading && !weather ? '···' : weather ? `${weather.temperature}°` : '—'}</strong>
              <small>{weatherView?.label || (weatherLoading ? 'Buscando clima' : 'Clima no disponible')}</small>
            </div>
          </div>
          <div className="unified-dashboard-hero-actions">
            {(loading || updatedAt) && <div className="unified-summary-meta" role="status" aria-live="polite"><span className={`status-dot${error ? ' is-warning' : ''}`}/>{loading ? 'Actualizando información…' : error ? `Última consulta: ${updatedAt} · sin actualizar` : `Información actualizada a las ${updatedAt}`}</div>}
            {primaryQuickLink ? (
              <Link className="unified-dashboard-action is-primary" to={primaryQuickLink.to}>
                <span>Abrir {primaryQuickLink.label}</span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </Link>
            ) : (
              <a className="unified-dashboard-action is-primary" href="#dashboard-all-tools">
                <span>Explorar herramientas</span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            )}
            <button type="button" className="unified-dashboard-action" onClick={handleOpenCommandSearch}>
              <Search size={16} aria-hidden="true" />
              <span>Buscar herramienta</span>
              <kbd className="home-kbd-hint">Ctrl+K</kbd>
            </button>
            {canPresentSuite && (
              <Link className="unified-dashboard-action is-subtle" to="/admin/presentacion">
                <span>Presentar la Suite</span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      </header>

      {designGroups.length > 0 && (
        <section className="home-design-groups" aria-label="Grupos Asesor–Diseñador asignados">
          <div className="home-design-groups-head">
            <span className="eyebrow">GRUPOS ASESOR–DISEÑADOR</span>
            <small>Tus células de trabajo asignadas</small>
          </div>
          <div className="home-design-groups-list">
            {designGroups.map((group) => {
              const target = resolveDesignGroupTarget(group.role);
              const roleLabel = group.role === 'designer' ? 'Diseñador' : 'Asesoría';
              if (!target) {
                return (
                  <span key={group.id} className="home-design-group-chip">
                    <span className="home-design-group-name">{group.name}</span>
                    <span className="home-design-group-role">{roleLabel}</span>
                  </span>
                );
              }
              return (
                <Link key={group.id} className="home-design-group-chip is-link" to={target.to}>
                  <span className="home-design-group-name">{group.name}</span>
                  <span className="home-design-group-role">{roleLabel}</span>
                  <span className="home-design-group-cta">{target.cta} <ArrowUpRight size={13} aria-hidden="true"/></span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {isGraphicDesigner && designGroups.length === 0 && (
        <p className="home-design-groups-notice" role="status">
          <Info size={16} aria-hidden="true"/>
          <span>Coordinación aún debe asignarte a un grupo Asesor–Diseñador para ver aquí tus células de diseño directas.</span>
        </p>
      )}

      {(canViewArtQueuePulse || canViewDesignQueuePulse) && (
        <section className="home-design-groups" aria-label="Pulso operativo del taller">
          <div className="home-design-groups-head">
            <span className="eyebrow">PULSO EN VIVO · {activePreset.label.toUpperCase()}</span>
            <small>Accesos directos según tu carga activa de hoy</small>
          </div>
          <div className="home-design-groups-list">
            {canViewDesignQueuePulse && (
              <Link className="home-design-group-chip is-link" to="/operaciones/trabajos/diseno">
                <span className="home-design-group-name">Mis diseños pendientes</span>
                <span className="home-design-group-role">
                  {pendingDesignCount !== null ? `${pendingDesignCount} activos` : 'Cola Diseño'}
                </span>
                <span className="home-design-group-cta">Abrir <ArrowUpRight size={13} aria-hidden="true" /></span>
              </Link>
            )}
            {canViewArtQueuePulse && (
              <Link className="home-design-group-chip is-link" to="/operaciones/herramientas/control-impresora?tab=art-queue">
                <span className="home-design-group-name">Cola de Artes WebP (hoy)</span>
                <span className="home-design-group-role">
                  {liveArtQueueCount !== null ? `${liveArtQueueCount} archivos` : 'Ver miniaturas'}
                </span>
                <span className="home-design-group-cta">Abrir <ArrowUpRight size={13} aria-hidden="true" /></span>
              </Link>
            )}
          </div>
        </section>
      )}

      {error && <div className="unified-summary-error" role="alert"><span>{error}</span><button type="button" className="button button-outline" onClick={() => setRefreshKey((value) => value + 1)} disabled={loading}><RefreshCw size={14}/> {loading ? 'Actualizando…' : 'Reintentar'}</button></div>}
      {trendLimitReached.length > 0 && <p className="unified-trend-limit" role="status">No se muestra la tendencia de {trendLimitReached.join(' y ')} porque la consulta alcanzó el límite de 1.000 registros. El resumen principal sigue disponible.</p>}

      {(visibleMetrics.length > 0 || widgets.priorities) && (
        <div className={`dashboard-overview-layout${visibleMetrics.length === 0 ? ' is-priorities-only' : ''}`}>
          {visibleMetrics.length > 0 && <section className="unified-overview" aria-labelledby="unified-overview-heading"><div className="unified-overview-heading"><div><h2 className="unified-overview-title" id="unified-overview-heading">Resumen de operación</h2><p>Cifras del periodo, ordenadas para {activePreset.label.toLowerCase()} según tus permisos.</p></div><button type="button" className="unified-refresh" onClick={() => setRefreshKey(value => value + 1)} disabled={loading}><RefreshCw size={14} aria-hidden="true"/>{loading ? 'Actualizando…' : 'Actualizar resumen'}</button></div><div className="stat-grid unified-stat-grid">{visibleMetrics.map(({ module, to, key, label, scope, note, noteKey, icon: Icon, tone, money }, metricIndex) => {
            const value = metricValue(summary, key);
            const trend = key === 'sales_today_total' || key === 'quotes_this_month' ? metricTrends[key] : undefined;
            const initialLoading = loading && !summary;
            const displayValue = initialLoading
              ? <Skeleton className="dashboard-metric-skeleton"/>
              : money && typeof value === 'number'
                ? formatMoney(value)
                : typeof value === 'number' ? <NumberTicker value={value}/> : value;
            const noteValue = noteKey ? summary?.[noteKey] : null;
            const detail = error
              ? 'Dato anterior · sin actualizar'
              : typeof noteValue === 'number' && noteKey === 'sales_today_count'
                ? `${noteValue} ${noteValue === 1 ? 'venta confirmada' : 'ventas confirmadas'} hoy`
                : typeof noteValue === 'number' && noteKey === 'inventory_low_stock'
                  ? `${noteValue} ${noteValue === 1 ? 'artículo en' : 'artículos en'} nivel mínimo`
                  : note;
            const trendMax = trend ? Math.max(0, ...trend.points.map((point) => point.value)) : 0;
            const trendAccessibleLabel = trend ? metricTrendAccessibleLabel(trend, Boolean(money)) : '';
            return <Link key={module} className={`unified-metric-link vc-magic-card metric-${tone}${metricIndex === 0 ? ' is-featured-kpi' : ''}`} to={to} onPointerMove={updateSpotlight} onPointerLeave={clearSpotlight} aria-label={`${label}: ${typeof value === 'number' ? value : value}. ${detail}. ${trendAccessibleLabel} Abrir módulo`}>
              <SpotlightLayer/>
              <span className={`dashboard-metric-icon tone-${tone}`}><Icon size={19} aria-hidden="true"/></span><span className="dashboard-metric-scope">{error ? 'SIN ACTUALIZAR' : scope}</span><span className="unified-metric-open" aria-hidden="true"><ArrowUpRight size={16}/></span>
              <strong className="dashboard-metric-value">{displayValue}</strong><span className="dashboard-metric-label">{label}</span><small className="dashboard-metric-note">{detail}</small>
              {trend && <span className="dashboard-metric-trend">
                <span className="dashboard-metric-trend-heading"><span>{money ? 'VENTAS' : 'COTIZACIONES'} · 14 DÍAS</span><strong>{trend.changePercent !== null && trend.changePercent !== 0 && (trend.changePercent > 0 ? <TrendingUp size={12} aria-hidden="true"/> : <TrendingDown size={12} aria-hidden="true"/>)}{metricTrendLabel(trend)}</strong></span>
                <span className="dashboard-metric-spark-wrap" aria-hidden="true">
                  <GlassSparkline values={trend.points.map((point) => point.value)} stroke={metricIndex === 0 ? 'currentColor' : tone === 'blue' ? 'var(--vc-brand-blue, #069cdb)' : 'var(--vc-brand, #a51091)'} />
                </span>
                <span className="dashboard-metric-trend-bars" aria-hidden="true">{trend.points.map((point, index) => {
                  const height = trendMax > 0 ? Math.max(8, Math.round((point.value / trendMax) * 100)) : 5;
                  const valueLabel = money ? formatMoney(point.value) : `${point.value} ${point.value === 1 ? 'cotización' : 'cotizaciones'}`;
                  return <span key={point.key} className={index === trend.points.length - 1 ? 'is-today' : ''} style={{ height: `${height}%` }} title={`${point.fullLabel}: ${valueLabel}`}/>;
                })}</span>
                <span className="dashboard-metric-trend-axis" aria-hidden="true"><span>Hace 13 días</span><span>Hoy</span></span>
              </span>}
            </Link>;
          })}</div></section>}
          {widgets.priorities ? <section className="panel unified-priority-panel" aria-labelledby="unified-priority-heading">
            <div className="panel-heading"><div><span className="eyebrow">SIGUIENTE PASO</span><h2 id="unified-priority-heading">Pendientes que puedes atender</h2></div>{loading ? <span className="unified-priority-state">Actualizando</span> : error ? <span className="unified-priority-state">Sin actualizar</span> : priorities.length ? <span className="unified-priority-state has-items">{priorities.length} {priorities.length === 1 ? 'pendiente' : 'pendientes'}</span> : priorityDataComplete ? <span className="unified-priority-state is-clear"><CheckCircle2 size={15}/> Sin alertas</span> : <span className="unified-priority-state">Sin datos</span>}</div>
            {error ? <p className="unified-priority-empty">No se muestran pendientes hasta confirmar que la información está actualizada.</p> : loading ? <div className="unified-priority-loading" role="status"><span className="sr-only">Consultando los registros autorizados para tu perfil</span><Skeleton className="dashboard-priority-skeleton"/><Skeleton className="dashboard-priority-skeleton is-short"/></div> : priorities.length ? <div className="unified-priority-list">{priorities.map(({ key, to, icon: Icon, title, detail, count }) => <Link className="unified-priority-item" to={to} key={key}><span className={`unified-priority-icon ${key}`}><Icon size={18}/></span><span className="unified-priority-copy"><b>{title}</b><small>{detail}</small></span><span className="unified-priority-count">{count}</span><ArrowUpRight size={16} aria-hidden="true"/></Link>)}</div> : priorityDataComplete ? <p className="unified-priority-empty">No se detectan pendientes en los módulos visibles para tu perfil.</p> : <p className="unified-priority-empty">No se recibieron datos suficientes para confirmar si hay pendientes.</p>}
          </section> : null}
        </div>
      )}

      {quickLinks.length > 0 && <section className="dashboard-shortcuts" aria-labelledby="dashboard-shortcuts-heading" id="dashboard-shortcuts">
        <div className="dashboard-section-heading"><div><span className="eyebrow">ACCESOS CLAVE · {activePreset.label.toUpperCase()}</span><h2 id="dashboard-shortcuts-heading">Tus herramientas para empezar</h2><p>Atajos priorizados para {activePreset.label.toLowerCase()} según tus permisos; las demás herramientas siguen disponibles más abajo.</p></div><span className="dashboard-shortcut-count">{quickLinks.length} de {workspaceToolCount} herramientas</span></div>
        <AnimatedList className={`dashboard-shortcut-grid${quickLinks.length === 4 ? ' has-four-shortcuts' : ''}`} itemClassName="dashboard-shortcut-item" stagger={0.055}>
          {quickLinks.map(({ to, label, icon: Icon, groupLabel }, index) => <Link key={to} className={`dashboard-shortcut vc-magic-card${index === 0 ? ' is-featured' : ''}`} to={to} onPointerMove={updateSpotlight} onPointerLeave={clearSpotlight}>
            <SpotlightLayer/>
            {index === 0 && <span className="dashboard-shortcut-art" aria-hidden="true"><span className="dashboard-shortcut-art-back"/><span className="dashboard-shortcut-art-orbit"/><span className="dashboard-shortcut-art-front"><Icon size={46}/></span></span>}
            <span className="dashboard-shortcut-top">{index !== 0 && <span className="dashboard-shortcut-icon"><Icon size={19} aria-hidden="true"/></span>}<span className="dashboard-shortcut-area">{groupLabel}</span><ArrowUpRight className="dashboard-shortcut-open" size={17} aria-hidden="true"/></span>
            <strong>{label}</strong><small>{descriptions[to] || 'Consulta y gestiona los registros de este módulo.'}</small>
            <span className="dashboard-shortcut-cta">Abrir herramienta <ArrowUpRight size={14} aria-hidden="true"/></span>
          </Link>)}
          <a className="dashboard-shortcut dashboard-shortcut-explore vc-magic-card" href="#dashboard-all-tools" onPointerMove={updateSpotlight} onPointerLeave={clearSpotlight}>
            <SpotlightLayer/>
            <span className="dashboard-shortcut-top"><span className="dashboard-shortcut-icon"><LayoutGrid size={19} aria-hidden="true"/></span><span className="dashboard-shortcut-area">TU ESPACIO</span><ArrowUpRight className="dashboard-shortcut-open" size={17} aria-hidden="true"/></span>
            <strong>Explora tus herramientas</strong><small>Busca por área, filtra opciones y guarda tus favoritas.</small>
            <span className="dashboard-shortcut-cta">Ver todas las áreas <ArrowUpRight size={14} aria-hidden="true"/></span>
          </a>
        </AnimatedList>
      </section>}

      {widgets.advisorJobs && user?.id && (
        <WidgetErrorBoundary title="Seguimiento de trabajos asignados">
          <Suspense fallback={<WidgetSuspenseFallback label="Cargando seguimiento de trabajos asignados…" />}>
            <LazyAdvisorJobsSection
              advisorId={user.id}
              advisorName={greetingName}
              weekStart={currentWeekStart}
              weekEnd={currentWeekEnd}
              refreshKey={refreshKey}
            />
          </Suspense>
        </WidgetErrorBoundary>
      )}

      {widgets.inventoryReplenishment && (
        <WidgetErrorBoundary title="Control de reposición de inventario">
          <Suspense fallback={<WidgetSuspenseFallback label="Cargando control de reposición de inventario…" />}>
            <LazyInventoryReplenishment
              items={inventoryItems}
              onInspect={() => navigate('/operaciones/inventario')}
              onCounts={() => navigate('/operaciones/inventario')}
              onAssign={() => navigate('/operaciones/inventario')}
            />
          </Suspense>
        </WidgetErrorBoundary>
      )}

      {widgets.leads && (
        <section className="panel unified-recent-panel">
          <div className="panel-heading"><div><span className="eyebrow">SEGUIMIENTO COMERCIAL</span><h2>Solicitudes prioritarias</h2></div><Link className="text-link" to="/operaciones/crm">Abrir CRM <ArrowUpRight size={14}/></Link></div>
          <WidgetErrorBoundary title="Solicitudes recientes">
            <Suspense fallback={<WidgetSuspenseFallback label="Cargando solicitudes recientes…" />}>
              <LazyLeadsTable />
            </Suspense>
          </WidgetErrorBoundary>
        </section>
      )}

      <div id="dashboard-all-tools" className="dashboard-all-tools"><WorkspaceLauncher key={user?.id || 'anonymous'} userId={user?.id || 'anonymous'} groups={visibleGroups} descriptions={descriptions} heading={`Herramientas para ${activePreset.label}`}/></div>

      {widgets.changelog && (
        <WidgetErrorBoundary title="Novedades compartidas">
          <Suspense fallback={<WidgetSuspenseFallback label="Cargando novedades compartidas del equipo…" />}>
            <LazyChangeLogPanel area="operations" compact />
          </Suspense>
        </WidgetErrorBoundary>
      )}
    </div>
  </AppFrame>;
}

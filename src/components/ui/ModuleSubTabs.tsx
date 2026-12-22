import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { Layers, ClipboardList, PenTool, Printer, Shirt, ScanLine, Hammer, MapPin, Route, type LucideIcon } from 'lucide-react';
import './module-sub-tabs.css';

export type ModuleSubTab = {
  to: string;
  label: string;
  badge?: string | number;
  end?: boolean;
  icon?: LucideIcon;
};

type ModuleSubTabsProps = {
  tabs: ModuleSubTab[];
  actions?: ReactNode;
  ariaLabel?: string;
  className?: string;
};

export const PRODUCTION_SUB_TABS: ModuleSubTab[] = [
  { to: '/operaciones/coordinacion-trabajos', label: 'Coordinación', icon: Layers, end: true },
  { to: '/operaciones/trabajos/asesoria', label: 'Asesoría', icon: ClipboardList, end: true },
  { to: '/operaciones/trabajos/diseno', label: 'Diseño', icon: PenTool, end: true },
  { to: '/operaciones/trabajos/impresion', label: 'Impresión', icon: Printer, end: true },
  { to: '/operaciones/trabajos/sublimacion', label: 'Sublimación', icon: Shirt, end: true },
  { to: '/operaciones/trabajos/laser', label: 'Corte láser', icon: ScanLine, end: true },
  { to: '/operaciones/trabajos/taller', label: 'Taller', icon: Hammer, end: true },
  { to: '/operaciones/cartelera-taller', label: 'Cartelera', icon: MapPin },
  { to: '/operaciones/rutas-productos', label: 'Rutas', icon: Route },
];

export const FINANCE_SUB_TABS: ModuleSubTab[] = [
  { to: '/operaciones/finanzas', label: 'General', end: true },
  { to: '/operaciones/finanzas/resumen-diario', label: 'Diario' },
  { to: '/operaciones/finanzas/resumen-semanal', label: 'Semanal' },
  { to: '/operaciones/cajas-abiertas', label: 'Cajas abiertas' },
];

export const CATALOG_SUB_TABS: ModuleSubTab[] = [
  { to: '/operaciones/catalogo', label: 'Productos' },
  { to: '/operaciones/servicios', label: 'Servicios' },
];

export const QUOTES_SUB_TABS: ModuleSubTab[] = [
  { to: '/operaciones/cotizador', label: 'Cotizador' },
  { to: '/operaciones/calculadora-expres', label: 'Calculadora Exprés' },
];

export const CRM_SUB_TABS: ModuleSubTab[] = [
  { to: '/operaciones/crm', label: 'Solicitudes (CRM)' },
  { to: '/operaciones/clientes', label: 'Clientes' },
];

export const MANUAL_SUB_TABS: ModuleSubTab[] = [
  { to: '/operaciones/manual-aprendizaje', label: 'Manual operativo' },
  { to: '/admin/manual-aprendizaje', label: 'Manual web' },
];

export function ModuleSubTabs({
  tabs,
  actions,
  ariaLabel = 'Subsecciones del módulo',
  className = '',
}: ModuleSubTabsProps) {
  return (
    <div className={`vc-module-subtabs-wrap${className ? ` ${className}` : ''}`}>
      <nav className="vc-module-subtabs" aria-label={ariaLabel}>
        {tabs.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) => `vc-module-subtab${isActive ? ' is-active' : ''}`}
          >
            {tab.icon && <tab.icon size={15} aria-hidden="true" />}
            <span>{tab.label}</span>
            {tab.badge !== undefined && tab.badge !== null && tab.badge !== '' && (
              <span className="vc-module-subtab-badge">{tab.badge}</span>
            )}
          </NavLink>
        ))}
      </nav>
      {actions ? <div className="vc-module-subtabs-actions">{actions}</div> : null}
    </div>
  );
}

export function ProductionModuleSubTabs() {
  return (
    <ModuleSubTabs
      tabs={PRODUCTION_SUB_TABS}
      className="vc-production-navigation"
      ariaLabel="Áreas de taller y producción"
    />
  );
}

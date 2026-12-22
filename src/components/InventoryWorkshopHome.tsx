import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  ClipboardCheck,
  Search,
} from 'lucide-react';
import './InventoryWorkshopHome.css';

export type InventoryBrandScope = 'general' | 'visual' | 'giga';

type InventoryWorkshopHomeProps = {
  scopeLabel?: string;
  brandScope?: InventoryBrandScope;
  brandCounts?: { general: number; visual: number; giga: number };
  onBrandScopeChange?: (scope: InventoryBrandScope) => void;
  canMove: boolean;
  onEntry: () => void;
  onExit: () => void;
  onSearch: (term: string) => void;
  onHistory?: () => void;
  onCount?: () => void;
  onLiveInks?: () => void;
  onLiveRolls?: () => void;
  onOpenCatalog?: () => void;
  onOpenReplenishment?: () => void;
  onOpenImports?: () => void;
  metrics?: {
    activeItems: number;
    lowStock: number;
    pendingCounts: number;
    provisionalUnits?: number;
  };
  countProgress?: { completed: number; total: number };
  pendingImports: number | null;
  actions: ReactNode;
};

export function InventoryWorkshopHome({
  scopeLabel,
  brandScope,
  brandCounts,
  onBrandScopeChange,
  canMove,
  onEntry,
  onExit,
  onSearch,
  onCount,
  onOpenCatalog,
  onOpenReplenishment,
  onOpenImports,
  metrics,
  countProgress,
  pendingImports,
  actions,
}: InventoryWorkshopHomeProps) {
  const [term, setTerm] = useState('');
  const hasProgress =
    countProgress &&
    Number.isFinite(countProgress.completed) &&
    Number.isFinite(countProgress.total) &&
    countProgress.total > 0;
  const completed = hasProgress
    ? Math.max(0, Math.min(countProgress.completed, countProgress.total))
    : 0;

  return (
    <section className="inventory-workshop-home" aria-labelledby="inventory-workshop-title">
      <header className="iw-top-row">
        <div className="iw-title-group">
          <div>
            <h1 id="inventory-workshop-title">Inventario</h1>
            {scopeLabel && !onBrandScopeChange && <p className="iw-scope-label">{scopeLabel}</p>}
          </div>
          {onBrandScopeChange && brandScope && (
            <div className="iw-brand-segment" role="group" aria-label="Filtrar por marca">
              {(
                [
                  { id: 'general', label: 'General', count: brandCounts?.general },
                  { id: 'visual', label: 'Visual', count: brandCounts?.visual },
                  { id: 'giga', label: 'Giga', count: brandCounts?.giga },
                ] as Array<{ id: InventoryBrandScope; label: string; count?: number }>
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={brandScope === option.id}
                  className={brandScope === option.id ? 'is-active' : ''}
                  onClick={() => onBrandScopeChange(option.id)}
                >
                  <span>{option.label}</span>
                  {option.count !== undefined && <i>{option.count}</i>}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="iw-primary-actions">
          <div className="iw-moves" role="group" aria-label="Movimientos rápidos">
            <button
              type="button"
              className="iw-move-btn is-entry"
              onClick={onEntry}
              disabled={!canMove}
              title="Registrar entrada de material"
            >
              <ArrowDownToLine size={16} strokeWidth={1.7} aria-hidden="true" />
              <span>Entrada</span>
            </button>
            <button
              type="button"
              className="iw-move-btn is-exit"
              onClick={onExit}
              disabled={!canMove}
              title="Registrar salida o consumo"
            >
              <ArrowUpFromLine size={16} strokeWidth={1.7} aria-hidden="true" />
              <span>Salida</span>
            </button>
          </div>
          {actions}
        </div>
      </header>

      <div className="iw-bottom-row">
        <form
          className="iw-search-form"
          role="search"
          aria-label="Búsqueda rápida de inventario"
          onSubmit={(event) => {
            event.preventDefault();
            onSearch(term.trim());
            setTerm('');
          }}
        >
          <Search size={16} strokeWidth={1.6} aria-hidden="true" />
          <input
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Buscar por nombre, SKU, ubicación o etiqueta"
            aria-label="Buscar artículo en todas las colecciones de la marca"
          />
          <button type="submit">Buscar</button>
        </form>

        {metrics && (
          <div className="iw-kpi-strip" role="group" aria-label="Resumen operativo">
            <button type="button" className="iw-kpi-item" onClick={onOpenCatalog} disabled={!onOpenCatalog}>
              <span className="iw-kpi-label">Artículos</span>
              <b className="iw-kpi-value">{metrics.activeItems}</b>
            </button>

            <button
              type="button"
              className={`iw-kpi-item${metrics.lowStock > 0 ? ' is-danger' : ''}`}
              onClick={onOpenReplenishment}
              disabled={!onOpenReplenishment}
            >
              {metrics.lowStock > 0 && <AlertTriangle size={14} strokeWidth={1.7} aria-hidden="true" />}
              <span className="iw-kpi-label">Stock bajo</span>
              <b className="iw-kpi-value">{metrics.lowStock}</b>
            </button>

            <button
              type="button"
              className={`iw-kpi-item${metrics.pendingCounts > 0 ? ' is-warning' : ''}`}
              onClick={onCount}
              disabled={!onCount}
              title={
                metrics.provisionalUnits
                  ? `${metrics.provisionalUnits} unidades provisionales pendientes de conciliar`
                  : undefined
              }
            >
              <ClipboardCheck size={14} strokeWidth={1.6} aria-hidden="true" />
              <span className="iw-kpi-label">
                {hasProgress ? 'Conteo en curso' : 'Conteos'}
              </span>
              <b className="iw-kpi-value">
                {hasProgress ? `${completed}/${countProgress.total}` : metrics.pendingCounts}
              </b>
            </button>

            {pendingImports != null && pendingImports > 0 && (
              <button
                type="button"
                className="iw-kpi-item is-info"
                onClick={onOpenImports}
                disabled={!onOpenImports}
              >
                <span className="iw-kpi-label">Importaciones</span>
                <b className="iw-kpi-value">{pendingImports}</b>
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Droplets, History, Scroll, Search } from 'lucide-react';
import './InventoryWorkshopHome.css';

type InventoryWorkshopHomeProps = {
  scopeLabel: string;
  canMove: boolean;
  onEntry: () => void;
  onExit: () => void;
  onSearch: () => void;
  onHistory: () => void;
  onCount?: () => void;
  onLiveInks?: () => void;
  onLiveRolls?: () => void;
  countProgress?: { completed: number; total: number };
};

export function InventoryWorkshopHome({
  scopeLabel, canMove, onEntry, onExit, onSearch, onHistory, onCount, onLiveInks, onLiveRolls, countProgress,
}: InventoryWorkshopHomeProps) {
  const hasProgress = countProgress && Number.isFinite(countProgress.completed)
    && Number.isFinite(countProgress.total) && countProgress.total > 0;
  const completed = hasProgress ? Math.max(0, Math.min(countProgress.completed, countProgress.total)) : 0;

  return (
    <section className="inventory-workshop-home" aria-labelledby="inventory-workshop-title">
      <div className="inventory-workshop-heading">
        <div>
          <p className="inventory-workshop-eyebrow">Inventario</p>
          <h2 id="inventory-workshop-title">¿Qué vas a hacer?</h2>
          <p className="inventory-workshop-scope">{scopeLabel}</p>
        </div>
      </div>
      <div className="inventory-workshop-actions">
        <button type="button" className="inventory-workshop-action inventory-workshop-action-primary" onClick={onEntry} disabled={!canMove}>
          <span className="inventory-workshop-icon"><ArrowDownToLine aria-hidden="true" /></span>
          <span><strong>Entrada</strong><small>Recibir material</small></span>
        </button>
        <button type="button" className="inventory-workshop-action" onClick={onExit} disabled={!canMove}>
          <span className="inventory-workshop-icon"><ArrowUpFromLine aria-hidden="true" /></span>
          <span><strong>Salida</strong><small>Registrar consumo</small></span>
        </button>
        <button type="button" className="inventory-workshop-action" onClick={onSearch}>
          <span className="inventory-workshop-icon"><Search aria-hidden="true" /></span>
          <span><strong>Buscar artículo</strong><small>Consultar saldo y ubicación</small></span>
        </button>
        <button type="button" className="inventory-workshop-action" onClick={onHistory}>
          <span className="inventory-workshop-icon"><History aria-hidden="true" /></span>
          <span><strong>Últimos movimientos</strong><small>Comprobar lo registrado</small></span>
        </button>
      </div>
      {(onLiveInks || onLiveRolls) && (
        <div className="inventory-workshop-live-links">
          {onLiveInks && <button type="button" className="button button-outline" onClick={onLiveInks}>
            <Droplets size={17} aria-hidden="true" /> Tintas en uso
          </button>}
          {onLiveRolls && <button type="button" className="button button-outline" onClick={onLiveRolls}>
            <Scroll size={17} aria-hidden="true" /> Rollos en uso
          </button>}
        </div>
      )}
      {onCount && (
        <div className="inventory-workshop-count">
          <div className="inventory-workshop-count-copy">
            <span className="inventory-workshop-icon"><ClipboardCheck aria-hidden="true" /></span>
            <div>
              <h3>Conteo físico</h3>
              {hasProgress && <p>{completed} de {countProgress.total} artículos revisados</p>}
            </div>
          </div>
          {hasProgress && <progress aria-label="Artículos revisados" max={countProgress.total} value={completed} />}
          <button type="button" className="inventory-workshop-count-button" onClick={onCount}>{hasProgress ? 'Continuar conteo' : 'Abrir conteo'}</button>
        </div>
      )}
    </section>
  );
}

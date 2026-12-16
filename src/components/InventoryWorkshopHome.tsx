import { useState, type ReactNode } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, ClipboardCheck, Droplets, History, Scroll, Search, Warehouse } from 'lucide-react';
import './InventoryWorkshopHome.css';

type InventoryWorkshopHomeProps = {
  scopeLabel: string;
  canMove: boolean;
  onEntry: () => void;
  onExit: () => void;
  onSearch: (term: string) => void;
  onHistory: () => void;
  onCount?: () => void;
  onLiveInks?: () => void;
  onLiveRolls?: () => void;
  countProgress?: { completed: number; total: number };
  pendingImports: number | null;
  actions: ReactNode;
};

export function InventoryWorkshopHome({
  scopeLabel, canMove, onEntry, onExit, onSearch, onHistory, onCount, onLiveInks, onLiveRolls,
  countProgress, pendingImports, actions,
}: InventoryWorkshopHomeProps) {
  const [term, setTerm] = useState('');
  const hasProgress = countProgress && Number.isFinite(countProgress.completed)
    && Number.isFinite(countProgress.total) && countProgress.total > 0;
  const completed = hasProgress ? Math.max(0, Math.min(countProgress.completed, countProgress.total)) : 0;
  return (
    <section className="inventory-workshop-home" aria-labelledby="inventory-workshop-title">
      <header>
        <div className="iw-heading">
          <span><Warehouse size={23} aria-hidden="true"/></span>
          <div><h1 id="inventory-workshop-title">Inventario</h1><p>{scopeLabel}</p></div>
        </div>
        {actions}
      </header>
      <div className="iw-tools">
        <form role="search" aria-label="Búsqueda rápida de inventario" onSubmit={event => {
          event.preventDefault();
          onSearch(term.trim());
          setTerm('');
        }}>
          <Search size={18} aria-hidden="true"/>
          <input type="search" value={term} onChange={event => setTerm(event.target.value)}
            placeholder="Nombre, SKU, ubicación o etiqueta" aria-label="Buscar artículo en todas las colecciones de la marca"/>
          <button type="submit">Buscar</button>
        </form>
        <div className="iw-moves">
          <button type="button" onClick={onEntry} disabled={!canMove}>
            <ArrowDownToLine aria-hidden="true"/><span>Entrada<small>Recibir material</small></span>
          </button>
          <button type="button" onClick={onExit} disabled={!canMove}>
            <ArrowUpFromLine aria-hidden="true"/><span>Salida<small>Registrar consumo</small></span>
          </button>
        </div>
      </div>
      <div className="iw-shortcuts">
        <button type="button" onClick={onHistory}><History size={16}/>Últimos movimientos</button>
        {onCount && <button type="button" onClick={onCount}><ClipboardCheck size={16}/>
          {hasProgress ? 'Continuar conteo' : 'Conteo físico'}
          {hasProgress && <><progress aria-label="Artículos revisados" max={countProgress.total} value={completed}/>{completed}/{countProgress.total}</>}
        </button>}
        {onLiveInks && <button type="button" onClick={onLiveInks}><Droplets size={16}/>Tintas en uso</button>}
        {onLiveRolls && <button type="button" onClick={onLiveRolls}><Scroll size={16}/>Rollos en uso</button>}
      </div>
      {pendingImports != null && pendingImports > 0 && <p className="iw-import-note">
        <b>{pendingImports}</b> filas de importación pendientes de revisión. No se incluyen en las existencias.
      </p>}
    </section>
  );
}
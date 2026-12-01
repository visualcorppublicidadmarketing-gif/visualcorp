import React, { useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Image as ImageIcon, Trash2 } from 'lucide-react';
import { inventoryImageCandidatesForItem } from '../data/inventoryProductImages';
import { formatInventoryQuantity, getInventoryBalance, matchesInventorySearch, type InventoryEntry } from '../lib/inventoryModel';
import { Dialog } from './ui/OperationalKit';
import './inventory-quick-mobile-pad.css';

type QuickMode = 'entrada' | 'consumo' | 'merma';

const modes = [
  { value: 'entrada', label: 'Entrada', Icon: ArrowDownToLine },
  { value: 'consumo', label: 'Salida', Icon: ArrowUpFromLine },
  { value: 'merma', label: 'Merma', Icon: Trash2 },
] as const;

function InventoryExpressThumbnail({ item }: { item: InventoryEntry }) {
  const [failedSources, setFailedSources] = useState<Set<string>>(() => new Set());
  const imageSources = inventoryImageCandidatesForItem(item);
  const imageSource = imageSources.find(source => !failedSources.has(source));

  return (
    <span className="inventory-express-thumb" aria-hidden="true">
      {imageSource ? (
        <img
          key={imageSource}
          src={imageSource}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedSources(previous => {
            if (previous.has(imageSource)) return previous;
            const next = new Set(previous);
            next.add(imageSource);
            return next;
          })}
        />
      ) : (
        <span className="inventory-express-thumb-empty">
          <ImageIcon size={17} strokeWidth={1.8} />
          <small>Sin imagen</small>
        </span>
      )}
    </span>
  );
}

export function InventoryQuickMobilePad({ items, initialMode = 'entrada', onClose, onSelect }: {
  items: InventoryEntry[];
  initialMode?: QuickMode;
  onClose: () => void;
  onSelect: (item: InventoryEntry, mode: QuickMode) => void;
}) {
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<QuickMode>(initialMode);
  const results = search.trim() ? items.filter(item => matchesInventorySearch(item, search)) : items;

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }} title="Movimiento exprés" size="sm">
      <div className="inventory-express-picker">
        <div className="inventory-express-modes" role="group" aria-label="Tipo de movimiento">
          {modes.map(({ value, label, Icon }) => (
            <button type="button" key={value} className={`button ${mode === value ? 'button-dark' : 'button-outline'}`}
              aria-pressed={mode === value} onClick={() => setMode(value)}>
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        <label>
          Buscar artículo
          <input type="search" value={search} data-autofocus
            placeholder="Nombre, variante o SKU"
            onChange={event => setSearch(event.target.value)} />
        </label>
        {results.length === 0 && <p className="inventory-express-empty" role="status">No hay coincidencias. Prueba otro nombre, variante o SKU.</p>}
        {results.slice(0, 20).map(item => {
          const { physical, available } = getInventoryBalance(item);
          return <button type="button" key={item.id} className="button button-outline inventory-express-result"
            onClick={() => onSelect(item, mode)}>
            <InventoryExpressThumbnail item={item} />
            <span className="inventory-express-result-content">
              <strong className="inventory-express-result-title">{[item.name, item.variant].filter(Boolean).join(' · ')}</strong>
              <small className="inventory-express-result-meta">{[item.variantSku || item.sku, item.branch, item.location].filter(Boolean).join(' · ')}</small>
              <small className="inventory-express-result-balance">{physical === null ? 'Sin conteo físico' : available === null
                ? 'Disponibilidad por verificar'
                : `Disponible: ${formatInventoryQuantity(available, item.unit)}`}</small>
            </span>
          </button>;
        })}
        {results.length > 20 && <p>Escribe el nombre o SKU para acotar la búsqueda.</p>}
      </div>
    </Dialog>
  );
}

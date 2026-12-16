import { Building2, Grid2X2, Tag, Wrench } from 'lucide-react';
import { matchesRate, type RateFilter } from '../lib/rateFilter';
import './rate-selector.css';

const options = [
  ['all', 'Todos', Grid2X2],
  ['normal', 'Solo normal', Tag],
  ['corporativo', 'Corporativo', Building2],
  ['instalacion', 'Con instalación', Wrench],
] as const;

export function RateSelector({ items, value, onChange }: {
  items: Parameters<typeof matchesRate>[0][];
  value: RateFilter;
  onChange: (next: RateFilter) => void;
}) {
  const installation = value === 'instalacion' || value === 'installationOnly';
  return <div className="vc-rate-filter" role="group" aria-label="Filtrar por tarifa disponible">
    <div className="vc-rate-options">
      {options.map(([id, label, Icon]) => (
        <button key={id} type="button" data-rate={id} aria-pressed={id === value || (installation && id === 'instalacion')}
          onClick={() => onChange(id)}>
          <Icon size={16} aria-hidden="true"/><span>{label}</span>
          <b>{items.filter(item => matchesRate(item, id)).length}</b>
        </button>
      ))}
    </div>
    {installation && <button type="button" className="vc-rate-exclusive" aria-pressed={value === 'installationOnly'}
      onClick={() => onChange(value === 'installationOnly' ? 'instalacion' : 'installationOnly')}>
      Sin tarifa corporativa · {items.filter(item => matchesRate(item, 'installationOnly')).length}
    </button>}
  </div>;
}

export function SpecialRates({ items }: { items: Parameters<typeof matchesRate>[0][] }) {
  const corporate = items.filter(item => matchesRate(item, 'corporativo')).length;
  const installation = items.filter(item => matchesRate(item, 'instalacion')).length;
  if (!corporate && !installation) return null;
  return <span className="vc-special-rates">
    {corporate > 0 && <span><Building2 size={12} aria-hidden="true"/>{items.length > 1 && corporate} Corporativo</span>}
    {installation > 0 && <span><Wrench size={12} aria-hidden="true"/>{items.length > 1 && installation} Instalación</span>}
  </span>;
}

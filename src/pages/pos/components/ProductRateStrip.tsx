import { formatMoney } from '../../../app/workspace';
import { previewRate, rateTier, type RateFilter } from '../../../lib/rateFilter';
import type { POSSearchProduct } from '../../../lib/posProductSearch';
import './product-rate-strip.css';

const rates = [
  ['normal', 'Normal'],
  ['corporativo', 'Corporativo'],
  ['instalacion', 'Con instalación'],
] as const;

export function ProductRateStrip({product, filter}: {
  product: POSSearchProduct & Parameters<typeof previewRate>[0] & { priceBasis?: string };
  filter: RateFilter;
}) {
  const availableRates = rates
    .map(([key, label]) => {
      const { amount, scaled } = previewRate(product, key);
      const available = Boolean(amount && (product.confirmed || product.published));
      return { key, label, amount, scaled, available };
    })
    .filter((rate) => rate.available);
  if (!availableRates.length) return null;
  const basis = product.priceBasis === 'total' ? 'por lote' : product.mode === 'area' ? 'por m²' : 'por ' + (product.unit || 'unidad');
  const variable = Boolean(product.tiers?.length || product.optionPrices?.length);
  return <span className="product-rates">
    <span className="product-rates-caption">Precios {basis}{variable && ' · según cantidad u opción'}</span>
    <span className="product-rates-values">
      {availableRates.map(({ key, label, amount, scaled }) => (
        <span key={key} data-tier={key} data-active={filter !== 'all' && rateTier(key) === rateTier(filter)} data-available="true">
          <span>{label}</span>
          <strong>{(scaled ? 'Desde ' : '') + formatMoney(amount)}</strong>
        </span>
      ))}
    </span>
  </span>;
}
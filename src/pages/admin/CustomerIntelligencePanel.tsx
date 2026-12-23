import { useState } from 'react';
import { Award, Building2, Clock, Info, Package, TrendingUp } from 'lucide-react';
import {
  BUSINESS_CATEGORIES,
  CUSTOMER_TYPES,
  type CustomerIntelligenceSummary,
} from './customerIntelligenceModel';
import './customer-intelligence-panel.css';

const money = (cents: number) => new Intl.NumberFormat('es-EC', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(cents / 100);

type Props = {
  summary: CustomerIntelligenceSummary;
  canManageCorporate: boolean;
  saving?: boolean;
  onSaveClassification: (patch: {
    isCorporate: boolean;
    customerType: string | null;
    businessCategory: string | null;
  }) => Promise<void> | void;
};

export function CustomerIntelligencePanel({
  summary,
  canManageCorporate,
  saving = false,
  onSaveClassification,
}: Props) {
  const [customerType, setCustomerType] = useState(summary.customerType || '');
  const [businessCategory, setBusinessCategory] = useState(summary.businessCategory || '');

  const handleToggleCorporate = () => {
    if (!canManageCorporate || saving) return;
    void onSaveClassification({
      isCorporate: !summary.isCorporate,
      customerType: customerType || null,
      businessCategory: businessCategory || null,
    });
  };

  const handleTypeChange = (value: string) => {
    setCustomerType(value);
    if (canManageCorporate) {
      void onSaveClassification({
        isCorporate: summary.isCorporate,
        customerType: value || null,
        businessCategory: businessCategory || null,
      });
    }
  };

  const handleCategoryChange = (value: string) => {
    setBusinessCategory(value);
    if (canManageCorporate) {
      void onSaveClassification({
        isCorporate: summary.isCorporate,
        customerType: customerType || null,
        businessCategory: value || null,
      });
    }
  };

  return (
    <section className="cust-intel" aria-label={`Inteligencia comercial de ${summary.customerName}`}>
      <div className="cust-intel-head">
        <div>
          <h3>
            <Building2 size={16} strokeWidth={1.6} aria-hidden="true" />
            Perfil y tarifa automática
          </h3>
          <p>
            {summary.isCorporate
              ? 'Al elegir este cliente en POS, los productos con tarifa corporativa se configuran automáticamente.'
              : 'Tarifa normal (PVP) por defecto en POS.'}
          </p>
        </div>

        {canManageCorporate ? (
          <button
            type="button"
            className={`cust-intel-toggle ${summary.isCorporate ? 'is-corporate' : ''}`}
            aria-pressed={summary.isCorporate}
            disabled={saving}
            onClick={handleToggleCorporate}
          >
            {summary.isCorporate ? 'Corporativo activo' : 'Marcar como Corporativo'}
          </button>
        ) : (
          <span className={`cust-intel-badge ${summary.isCorporate ? 'is-corporate' : ''}`}>
            {summary.isCorporate ? 'Corporativo' : 'Normal (PVP)'}
          </span>
        )}
      </div>

      {summary.corporateCandidate && canManageCorporate && (
        <div className="cust-intel-suggestion" role="status">
          <Info size={15} strokeWidth={1.6} aria-hidden="true" />
          <span>
            Candidato a Corporativo por historial ({summary.totalSalesCount} ventas · {money(summary.netRevenueCents)} acumulados).
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={handleToggleCorporate}
          >
            Activar
          </button>
        </div>
      )}

      <div className="cust-intel-catalog">
        <label>
          <span>Tipo de cuenta</span>
          <select
            value={customerType}
            disabled={!canManageCorporate || saving}
            onChange={(e) => handleTypeChange(e.target.value)}
          >
            <option value="">Sin definir</option>
            {CUSTOMER_TYPES.map((t) => (
              <option key={t.id} value={t.id}>{t.label}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Rubro / categoría</span>
          <select
            value={businessCategory}
            disabled={!canManageCorporate || saving}
            onChange={(e) => handleCategoryChange(e.target.value)}
          >
            <option value="">Sin definir</option>
            {BUSINESS_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="cust-intel-metrics">
        <article>
          <span><TrendingUp size={13} aria-hidden="true" /> Ingresos netos</span>
          <b>{money(summary.netRevenueCents)}</b>
          <small>{summary.totalSalesCount} ventas confirmadas</small>
        </article>
        <article>
          <span>Ticket promedio</span>
          <b>{money(summary.averageTicketCents)}</b>
          <small>Por venta confirmada</small>
        </article>
        <article>
          <span><Award size={13} aria-hidden="true" /> Venta récord</span>
          <b>{summary.recordSaleCents > 0 ? money(summary.recordSaleCents) : '—'}</b>
          <small>{summary.recordSaleCode || 'Sin compras aún'}</small>
        </article>
        <article className={summary.coolingRisk ? 'is-cooling' : ''}>
          <span><Clock size={13} aria-hidden="true" /> Última compra</span>
          <b>{summary.lastPurchaseDate || '—'}</b>
          <small>
            {summary.daysSinceLastPurchase !== null
              ? `Hace ${summary.daysSinceLastPurchase} días${summary.coolingRisk ? ' · Enfriamiento' : ''}`
              : 'Sin historial'}
          </small>
        </article>
      </div>

      {summary.topProducts.length > 0 && (
        <div className="cust-intel-products">
          <h4>
            <Package size={14} strokeWidth={1.6} aria-hidden="true" />
            Productos que más compra
          </h4>
          <ul>
            {summary.topProducts.map((item) => (
              <li key={item.key}>
                <span>{item.label}</span>
                <small>{item.units} cant.</small>
                <b>{money(item.netCents)}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

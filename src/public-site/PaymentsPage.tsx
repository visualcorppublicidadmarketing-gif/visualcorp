import { useEffect, useMemo, useState } from 'react';
import {
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { PaymentMethodCard } from '../components/payments/PaymentMethodCard';
import {
  PAYMENT_BRAND_LABELS,
  buildReceiptMailtoUrl,
  buildWhatsAppReceiptUrl,
  formatEcuadorPhoneDisplay,
  type PaymentBrandScope,
  type PaymentMethodKind,
  type PaymentPageConfig,
  type PublicPaymentMethod,
} from '../lib/paymentPresets';
import {
  DEFAULT_PAYMENT_CONFIG,
  DEFAULT_PAYMENT_METHODS,
  fetchPublicPaymentsData,
} from '../lib/publicPaymentsRepository';
import './payments-page.css';

type BrandFilter = 'all' | 'visual_corp' | 'gigaprint';
type KindFilter = 'all' | 'bank_transfer' | 'qr_wallet' | 'other';

export function PaymentsPage() {
  const { hasPermission } = useAuth();
  const canEditPayments = hasPermission('website', 'edit');

  const [methods, setMethods] = useState<PublicPaymentMethod[]>(DEFAULT_PAYMENT_METHODS);
  const [config, setConfig] = useState<PaymentPageConfig>(DEFAULT_PAYMENT_CONFIG);
  const [loading, setLoading] = useState(true);
  const [brandFilter, setBrandFilter] = useState<BrandFilter>('all');
  const [kindFilter, setKindFilter] = useState<KindFilter>('all');
  const [statusMessage, setStatusMessage] = useState('');
  const [copyError, setCopyError] = useState(false);

  useEffect(() => {
    document.title = 'Medios de pago · Visual Corp';
    let mounted = true;
    void fetchPublicPaymentsData()
      .then((result) => {
        if (!mounted) return;
        setMethods(result.methods);
        setConfig(result.config);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const hasGigaprintMethods = useMemo(
    () => methods.some((method) => method.brand_scope === 'gigaprint'),
    [methods],
  );

  const showKindFilters = methods.length >= 4;

  const filteredMethods = useMemo(() => {
    return methods.filter((method) => {
      if (brandFilter !== 'all') {
        const matchesBrand = method.brand_scope === 'all' || method.brand_scope === brandFilter;
        if (!matchesBrand) return false;
      }
      if (kindFilter === 'bank_transfer' && method.kind !== 'bank_transfer') return false;
      if (kindFilter === 'qr_wallet' && method.kind !== 'qr_wallet') return false;
      if (kindFilter === 'other' && method.kind !== 'payment_link' && method.kind !== 'cash') return false;
      return true;
    });
  }, [methods, brandFilter, kindFilter]);

  const activeBrandLabel = brandFilter === 'gigaprint' ? 'Gigaprint' : 'Visual Corp';
  const receiptMailUrl = buildReceiptMailtoUrl(config.receiptEmail, activeBrandLabel);

  const visibleAdvisors = useMemo(() => {
    const list = (Array.isArray(config.receiptAdvisors) ? config.receiptAdvisors : []).filter(
      (advisor) => advisor.is_active !== false,
    );
    if (brandFilter === 'all') return list;
    return list.filter((advisor) => advisor.brand_scope === 'all' || advisor.brand_scope === brandFilter);
  }, [config.receiptAdvisors, brandFilter]);

  const showAdvisorBrandTag = useMemo(() => {
    const hasVc = visibleAdvisors.some((a) => a.brand_scope === 'visual_corp');
    const hasGp = visibleAdvisors.some((a) => a.brand_scope === 'gigaprint');
    return hasVc && hasGp;
  }, [visibleAdvisors]);

  const handleCopySuccess = (label: string) => {
    setCopyError(false);
    setStatusMessage(`Se copió ${label}.`);
    window.setTimeout(() => {
      setStatusMessage((current) => (current === `Se copió ${label}.` ? '' : current));
    }, 2400);
  };

  const handleCopyError = () => {
    setCopyError(true);
    setStatusMessage('');
  };

  const hasFilters = hasGigaprintMethods || showKindFilters;
  const activeAddress =
    brandFilter === 'gigaprint' && config.gigaprintAddress
      ? config.gigaprintAddress
      : config.serviceAddress;

  const brandOptions: Array<{ id: PaymentBrandScope; label: string }> = [
    { id: 'all', label: 'Todos' },
    { id: 'visual_corp', label: 'Visual Corp' },
    { id: 'gigaprint', label: 'Gigaprint' },
  ];

  const kindOptions: Array<{ id: KindFilter; label: string }> = [
    { id: 'all', label: 'Todos los medios' },
    { id: 'bank_transfer', label: 'Transferencias' },
    { id: 'qr_wallet', label: 'Deuna / QR' },
    { id: 'other', label: 'Otros' },
  ];

  const hasKind = (kind: PaymentMethodKind) => methods.some((m) => m.kind === kind);

  return (
    <div className="vc-payments-page">
      <section className="vc-payments-hero" aria-labelledby="payments-title">
        <div className="vc-payments-hero-inner">
          <div className="vc-payments-hero-copy">
            <h1 id="payments-title">{config.heroTitle}</h1>
            <p>{config.heroSubtitle}</p>
          </div>
          {canEditPayments && (
            <Link className="vc-payments-admin-shortcut" to="/admin/pagos">
              <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>Editar métodos de pago</span>
            </Link>
          )}
        </div>
      </section>

      <div className="vc-payments-main" id="opciones-de-pago">
        <div className="vc-payments-section-head">
          <div>
            <h2>Opciones disponibles</h2>
            <p>Usa el valor exacto de tu proforma y guarda el comprobante para confirmar tu pedido.</p>
          </div>
          {hasFilters && (
            <div className="vc-payments-filters" aria-label="Filtrar métodos de pago">
              {hasGigaprintMethods && (
                <div className="vc-payments-filter-group" role="tablist" aria-label="Filtrar por marca">
                  {brandOptions.map((option) => (
                    <button
                      key={option.id}
                      type="button"
                      role="tab"
                      aria-selected={brandFilter === option.id}
                      className={`vc-payments-filter-btn ${brandFilter === option.id ? 'is-active' : ''}`}
                      onClick={() => setBrandFilter(option.id)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              )}
              {showKindFilters && (
                <div className="vc-payments-filter-group" role="tablist" aria-label="Filtrar por tipo">
                  {kindOptions
                    .filter((opt) => {
                      if (opt.id === 'all') return true;
                      if (opt.id === 'other') return hasKind('payment_link') || hasKind('cash');
                      return hasKind(opt.id);
                    })
                    .map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        role="tab"
                        aria-selected={kindFilter === option.id}
                        className={`vc-payments-filter-btn ${kindFilter === option.id ? 'is-active' : ''}`}
                        onClick={() => setKindFilter(option.id)}
                      >
                        {option.label}
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>

        {loading && !methods.length ? (
          <div className="vc-payments-grid" aria-busy="true">
            <div className="vc-payments-skeleton" />
            <div className="vc-payments-skeleton" />
          </div>
        ) : filteredMethods.length ? (
          <div className={`vc-payments-grid ${filteredMethods.length === 1 ? 'is-single' : ''}`}>
            {filteredMethods.map((method) => (
              <PaymentMethodCard
                key={method.id}
                method={method}
                showBrandTag={hasGigaprintMethods}
                onCopySuccess={handleCopySuccess}
                onCopyError={handleCopyError}
              />
            ))}
          </div>
        ) : methods.length === 0 ? (
          <div className="vc-payments-empty">
            <p>Los métodos de pago en línea están temporalmente pausados. Escríbenos por WhatsApp para coordinar tu pago.</p>
          </div>
        ) : (
          <div className="vc-payments-empty">
            <p>No hay métodos de pago visibles para este filtro.</p>
            <button
              type="button"
              className="vc-payments-filter-btn is-active"
              onClick={() => {
                setBrandFilter('all');
                setKindFilter('all');
              }}
            >
              Ver todos
            </button>
          </div>
        )}

        <section className="vc-payment-next" aria-labelledby="payment-next-title">
          <div className="vc-payment-next-head">
            <h2 id="payment-next-title">Envía tu comprobante</h2>
            <p>Así validamos tu pago y lo vinculamos de inmediato a tu orden.</p>
          </div>

          <ol className="vc-payment-steps">
            {config.receiptSteps.map((step, index) => (
              <li key={index}>
                <span className="vc-payment-step-num">0{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          <div className="vc-payment-receipt-actions">
            {visibleAdvisors.length ? (
              <div className="vc-payment-advisors" aria-label="Números de WhatsApp de asesoras">
                {visibleAdvisors.map((advisor) => {
                  const brandName = advisor.brand_scope === 'gigaprint' ? 'Gigaprint' : 'Visual Corp';
                  const href = buildWhatsAppReceiptUrl(advisor.phone, brandName);
                  return (
                    <a
                      key={advisor.id}
                      className={`vc-payment-advisor-btn ${advisor.brand_scope === 'gigaprint' ? 'is-gigaprint' : ''}`}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageCircle size={17} strokeWidth={1.75} aria-hidden="true" />
                      <span className="vc-payment-advisor-text">
                        <strong>{advisor.label}</strong>
                        <span className="vc-payment-advisor-phone">{formatEcuadorPhoneDisplay(advisor.phone)}</span>
                      </span>
                      {showAdvisorBrandTag && (
                        <span className={`vc-payment-advisor-brand is-${advisor.brand_scope}`}>
                          {PAYMENT_BRAND_LABELS[advisor.brand_scope]}
                        </span>
                      )}
                    </a>
                  );
                })}
              </div>
            ) : (
              <Link className="vc-payment-cta-primary" to="/contacto">
                <MessageCircle size={17} strokeWidth={1.75} aria-hidden="true" />
                <span>Enviar comprobante por WhatsApp</span>
              </Link>
            )}

            {receiptMailUrl && (
              <a className="vc-payment-cta-secondary" href={receiptMailUrl}>
                <Mail size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>Enviar por correo</span>
              </a>
            )}
          </div>

          {config.receiptEmail && (
            <p className="vc-payment-receipt-note">
              Correo alternativo: <strong>{config.receiptEmail}</strong>
            </p>
          )}
          {copyError && (
            <p className="vc-payment-copy-error" role="status">
              No se pudo copiar automáticamente. Selecciona el dato manualmente para copiarlo.
            </p>
          )}
          <p className="vc-payment-copy-status" role="status" aria-live="polite">
            {statusMessage}
          </p>
        </section>

        <aside className="vc-payment-help">
          <div className="vc-payment-help-copy">
            <MapPin size={18} strokeWidth={1.75} aria-hidden="true" />
            <div>
              <strong>Atención presencial</strong>
              <p>{activeAddress}</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Link className="vc-payment-help-link" to="/registro-cliente">
              Registrar datos de facturación
            </Link>
            <Link className="vc-payment-help-link" to="/contacto">
              Ver contacto
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}

export default PaymentsPage;

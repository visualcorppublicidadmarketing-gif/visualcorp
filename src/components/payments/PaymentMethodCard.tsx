import { useState } from 'react';
import {
  Building2,
  Check,
  ClipboardCheck,
  Copy,
  ExternalLink,
  MapPin,
  QrCode,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import {
  PAYMENT_BRAND_LABELS,
  PAYMENT_KIND_LABELS,
  getEntityInitials,
  type PublicPaymentMethod,
} from '../../lib/paymentPresets';
import './payment-method-card.css';

interface PaymentMethodCardProps {
  method: PublicPaymentMethod;
  isPreview?: boolean;
  showBrandTag?: boolean;
  onCopySuccess?: (label: string) => void;
  onCopyError?: () => void;
}

async function writeClipboard(value: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  textarea.remove();
  if (!ok) throw new Error('Clipboard unavailable');
}

export function PaymentMethodCard({
  method,
  isPreview = false,
  showBrandTag = false,
  onCopySuccess,
  onCopyError,
}: PaymentMethodCardProps) {
  const [copiedKey, setCopiedKey] = useState('');

  const handleCopy = async (key: string, value: string, friendlyLabel: string) => {
    if (!value) return;
    try {
      await writeClipboard(value);
      setCopiedKey(key);
      onCopySuccess?.(friendlyLabel);
      window.setTimeout(() => setCopiedKey((current) => (current === key ? '' : current)), 2200);
    } catch {
      onCopyError?.();
    }
  };

  const accentColor = method.brand_color || '#64218c';
  const entityMark = getEntityInitials(method.label);
  const isLegacyDeunaScreenshot = method.qr_image_url === '/payments/deuna-qr.png';

  const bankCopyPayload = [
    method.label ? `Banco: ${method.label}` : '',
    method.account_type ? `Tipo de cuenta: ${method.account_type}` : '',
    method.account_number ? `Número de cuenta: ${method.account_number}` : '',
    method.beneficiary ? `Titular: ${method.beneficiary}` : '',
    method.tax_id ? `RUC / Cédula: ${method.tax_id}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const KindIcon =
    method.kind === 'bank_transfer'
      ? Building2
      : method.kind === 'qr_wallet'
        ? QrCode
        : method.kind === 'payment_link'
          ? ExternalLink
          : Wallet;

  return (
    <article
      className={`vc-pm-card ${method.is_featured ? 'is-featured' : ''} ${!method.is_active ? 'is-paused' : ''} ${isPreview ? 'is-preview' : ''}`}
      style={{ '--pm-accent': accentColor } as React.CSSProperties}
    >
      <header className="vc-pm-header">
        <div className="vc-pm-identity">
          <span className="vc-pm-mark" aria-hidden="true">
            {method.kind === 'bank_transfer' || method.kind === 'qr_wallet' ? entityMark : <KindIcon size={17} strokeWidth={1.75} />}
          </span>
          <div className="vc-pm-title-group">
            <div className="vc-pm-meta-line">
              <span className="vc-pm-kind">{PAYMENT_KIND_LABELS[method.kind]}</span>
              {(showBrandTag || method.brand_scope === 'gigaprint') && (
                <span className={`vc-pm-brand-pill is-${method.brand_scope}`}>
                  {PAYMENT_BRAND_LABELS[method.brand_scope]}
                </span>
              )}
            </div>
            <h3>{method.label || 'Nuevo método de pago'}</h3>
            {method.subtitle && <p className="vc-pm-subtitle">{method.subtitle}</p>}
          </div>
        </div>
        {method.badge && <span className="vc-pm-badge">{method.badge}</span>}
      </header>

      {method.kind === 'bank_transfer' && (
        <div className="vc-pm-body">
          <div className="vc-pm-number-box">
            <span className="vc-pm-field-label">Número de cuenta</span>
            <div className="vc-pm-number-row">
              <strong>{method.account_number || 'Sin número'}</strong>
              <button
                type="button"
                className="vc-pm-copy-btn"
                disabled={!method.account_number}
                onClick={() => void handleCopy('account', method.account_number, 'el número de cuenta')}
                aria-label={`Copiar número de cuenta de ${method.label}`}
              >
                {copiedKey === 'account' ? <Check size={15} /> : <Copy size={15} />}
                <span>{copiedKey === 'account' ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          </div>

          <dl className="vc-pm-details">
            {method.beneficiary && (
              <div>
                <dt>Titular</dt>
                <dd>{method.beneficiary}</dd>
              </div>
            )}
            {method.tax_id && (
              <div>
                <dt>RUC / Cédula</dt>
                <dd className="vc-pm-tabular">{method.tax_id}</dd>
              </div>
            )}
            {method.account_type && (
              <div>
                <dt>Tipo de cuenta</dt>
                <dd>{method.account_type}</dd>
              </div>
            )}
          </dl>

          {method.instructions && (
            <p className="vc-pm-note">
              <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{method.instructions}</span>
            </p>
          )}

          <button
            type="button"
            className="vc-pm-primary-btn"
            disabled={!bankCopyPayload}
            onClick={() => void handleCopy('all', bankCopyPayload, `los datos de ${method.label}`)}
          >
            {copiedKey === 'all' ? <Check size={15} /> : <ClipboardCheck size={15} />}
            <span>{copiedKey === 'all' ? 'Datos copiados' : 'Copiar todos los datos'}</span>
          </button>
        </div>
      )}

      {method.kind === 'qr_wallet' && (
        <div className="vc-pm-body">
          <div className={`vc-pm-qr-layout ${method.qr_image_url ? '' : 'is-no-qr'}`}>
            {method.qr_image_url && (
              <div
                className={`vc-pm-qr-frame ${isLegacyDeunaScreenshot ? 'is-legacy-screenshot' : ''}`}
                aria-label={`Código QR de ${method.label}`}
              >
                <img src={method.qr_image_url} alt={`Código QR para pagar con ${method.label}`} />
              </div>
            )}
            <div className="vc-pm-qr-info">
              <span className="vc-pm-field-label">
                {method.qr_image_url ? '¿No puedes escanear el QR? Usa este número' : 'Número para pagar'}
              </span>
              {method.account_number && (
                <div className="vc-pm-number-row is-compact">
                  <strong>{method.account_number}</strong>
                  <button
                    type="button"
                    className="vc-pm-copy-btn"
                    onClick={() => void handleCopy('wallet', method.account_number, `el número de ${method.label}`)}
                    aria-label={`Copiar número de ${method.label}`}
                  >
                    {copiedKey === 'wallet' ? <Check size={15} /> : <Copy size={15} />}
                    <span>{copiedKey === 'wallet' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              )}
              {method.beneficiary && (
                <p className="vc-pm-inline-meta">
                  Beneficiario: <strong>{method.beneficiary}</strong>
                </p>
              )}
            </div>
          </div>

          {method.instructions && (
            <p className="vc-pm-note">
              <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{method.instructions}</span>
            </p>
          )}
        </div>
      )}

      {method.kind === 'payment_link' && (
        <div className="vc-pm-body">
          {method.beneficiary && (
            <dl className="vc-pm-details">
              <div>
                <dt>Beneficiario</dt>
                <dd>{method.beneficiary}</dd>
              </div>
            </dl>
          )}
          {method.instructions && (
            <p className="vc-pm-note">
              <ShieldCheck size={15} strokeWidth={1.75} aria-hidden="true" />
              <span>{method.instructions}</span>
            </p>
          )}
          <div className="vc-pm-link-actions">
            {method.payment_url ? (
              <a
                className="vc-pm-primary-btn"
                href={method.payment_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={15} />
                <span>Abrir enlace de pago</span>
              </a>
            ) : (
              <span className="vc-pm-placeholder-msg">Agrega un enlace de pago válido</span>
            )}
            {method.payment_url && (
              <button
                type="button"
                className="vc-pm-copy-btn"
                onClick={() => void handleCopy('link', method.payment_url, 'el enlace de pago')}
              >
                {copiedKey === 'link' ? <Check size={15} /> : <Copy size={15} />}
                <span>{copiedKey === 'link' ? 'Copiado' : 'Copiar enlace'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {method.kind === 'cash' && (
        <div className="vc-pm-body">
          {method.beneficiary && (
            <dl className="vc-pm-details">
              <div>
                <dt>Sucursal / referencia</dt>
                <dd>{method.beneficiary}</dd>
              </div>
            </dl>
          )}
          <p className="vc-pm-note">
            <MapPin size={15} strokeWidth={1.75} aria-hidden="true" />
            <span>{method.instructions || 'Cancela directamente en caja al momento de ingresar o retirar tu pedido.'}</span>
          </p>
        </div>
      )}
    </article>
  );
}

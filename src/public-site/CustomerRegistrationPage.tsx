import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ChevronDown, MapPin } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import type { CustomerBrandKey } from '../lib/customerIntake';
import './customer-registration.css';

const CUSTOMER_TYPES = [
  { value: '', label: 'Sin clasificar' },
  { value: 'person', label: 'Persona' },
  { value: 'business', label: 'Negocio o emprendimiento' },
  { value: 'organization', label: 'Empresa o institución' },
  { value: 'reseller', label: 'Agencia o revendedor' },
] as const;

const CHANNELS = [
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'call', label: 'Llamada' },
  { value: 'email', label: 'Correo electrónico' },
  { value: 'in_person', label: 'Presencial' },
] as const;

type FormState = {
  fullName: string;
  phone: string;
  documentReference: string;
  email: string;
  customerType: string;
  company: string;
  contactPerson: string;
  city: string;
  address: string;
  mapsUrl: string;
  interests: string;
  preferredChannel: string;
  websiteHp: string;
};

const EMPTY_FORM: FormState = {
  fullName: '',
  phone: '',
  documentReference: '',
  email: '',
  customerType: '',
  company: '',
  contactPerson: '',
  city: '',
  address: '',
  mapsUrl: '',
  interests: '',
  preferredChannel: 'whatsapp',
  websiteHp: '',
};

export function CustomerRegistrationPage() {
  const [searchParams] = useSearchParams();
  const brandParam = (searchParams.get('marca') || '').toLowerCase();
  const brand: CustomerBrandKey = brandParam === 'gigaprint' ? 'gigaprint' : 'visualcorp';
  const advisor = (searchParams.get('asesora') || '').trim();
  const isGigaprint = brand === 'gigaprint';
  const brandName = isGigaprint ? 'Gigaprint' : 'Visual Corp';

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [showOptional, setShowOptional] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [resultMode, setResultMode] = useState<'created' | 'updated' | null>(null);

  useEffect(() => {
    document.title = `Registro de cliente · ${brandName}`;
  }, [brandName]);

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');

    if (form.fullName.trim().length < 2) {
      setError('Ingresa tu nombre completo o razón social.');
      return;
    }
    const phoneDigits = form.phone.replace(/\D/g, '');
    if (phoneDigits.length < 7) {
      setError('Ingresa un número de WhatsApp o teléfono válido.');
      return;
    }
    if (!supabase) {
      setError('El registro no está disponible en este momento. Escríbenos por WhatsApp.');
      return;
    }

    setSubmitting(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('register_public_customer', {
        payload: {
          full_name: form.fullName.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          document_reference: form.documentReference.trim(),
          customer_type: form.customerType,
          company: form.company.trim(),
          contact_person: form.contactPerson.trim(),
          city: form.city.trim(),
          address: form.address.trim(),
          maps_url: form.mapsUrl.trim(),
          interests: form.interests.trim(),
          preferred_channel: form.preferredChannel,
          brand,
          advisor_label: advisor,
          website_hp: form.websiteHp,
        },
      });
      if (rpcError) throw rpcError;
      const mode = data?.mode === 'updated' ? 'updated' : 'created';
      setResultMode(mode);
    } catch (err: any) {
      setError(err?.message || 'No pudimos guardar tus datos. Intenta nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`vc-reg-page ${isGigaprint ? 'is-gigaprint' : ''}`}>
      <div className="vc-reg-shell">
        <header className="vc-reg-header">
          <img
            className="vc-reg-logo"
            src={isGigaprint ? '/brand/gigaprint-wordmark.png' : '/brand/visualcorp-wordmark.png'}
            alt={brandName}
          />
          {advisor && <span className="vc-reg-advisor">Atención: {advisor}</span>}
        </header>

        {resultMode ? (
          <section className="vc-reg-card vc-reg-success" aria-live="polite">
            <CheckCircle2 size={32} strokeWidth={1.75} className="vc-reg-success-icon" aria-hidden="true" />
            <h1>{resultMode === 'updated' ? 'Datos actualizados' : 'Registro completado'}</h1>
            <p>
              {resultMode === 'updated'
                ? `Ya teníamos tu contacto en ${brandName}. Completamos la información faltante para agilizar tus pedidos.`
                : `Gracias. Tus datos quedaron listos en ${brandName} para facturación y seguimiento de tus pedidos.`}
            </p>
            <div className="vc-reg-success-actions">
              <Link className="vc-reg-btn is-primary" to="/pagos">
                Ver medios de pago
              </Link>
              <button
                type="button"
                className="vc-reg-btn"
                onClick={() => {
                  setForm(EMPTY_FORM);
                  setShowOptional(false);
                  setResultMode(null);
                  setError('');
                }}
              >
                Registrar otro contacto
              </button>
            </div>
          </section>
        ) : (
          <section className="vc-reg-card" aria-labelledby="reg-title">
            <div className="vc-reg-card-head">
              <h1 id="reg-title">Tus datos de cliente</h1>
              <p>Toma menos de 1 minuto. Usaremos esta información para tu factura y seguimiento de pedidos.</p>
            </div>

            {error && (
              <div className="vc-reg-error" role="alert">
                {error}
              </div>
            )}

            <form className="vc-reg-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
              {/* Honeypot anti-bot field */}
              <div className="vc-reg-hp" aria-hidden="true">
                <label htmlFor="reg-website-hp">Sitio web</label>
                <input
                  id="reg-website-hp"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.websiteHp}
                  onChange={(e) => setField('websiteHp', e.target.value)}
                />
              </div>

              <label className="vc-reg-field">
                <span>Nombre o razón social *</span>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Ej. María Gómez o Comercial Sol S.A."
                  value={form.fullName}
                  onChange={(e) => setField('fullName', e.target.value)}
                />
              </label>

              <div className="vc-reg-grid-2">
                <label className="vc-reg-field">
                  <span>WhatsApp o teléfono *</span>
                  <input
                    type="tel"
                    required
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="099 123 4567"
                    value={form.phone}
                    onChange={(e) => setField('phone', e.target.value)}
                  />
                </label>

                <label className="vc-reg-field">
                  <span>Cédula o RUC</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Para facturación"
                    value={form.documentReference}
                    onChange={(e) => setField('documentReference', e.target.value)}
                  />
                </label>
              </div>

              <label className="vc-reg-field">
                <span>Correo electrónico</span>
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="Para recibir tu factura electrónica"
                  value={form.email}
                  onChange={(e) => setField('email', e.target.value)}
                />
              </label>

              <div className="vc-reg-optional">
                <button
                  type="button"
                  className="vc-reg-optional-toggle"
                  aria-expanded={showOptional}
                  onClick={() => setShowOptional((v) => !v)}
                >
                  <span>Agregar datos de empresa, ubicación y preferencias</span>
                  <ChevronDown
                    size={16}
                    strokeWidth={1.75}
                    className={showOptional ? 'is-open' : ''}
                    aria-hidden="true"
                  />
                </button>

                {showOptional && (
                  <div className="vc-reg-optional-body">
                    <div className="vc-reg-grid-2">
                      <label className="vc-reg-field">
                        <span>Tipo de cliente</span>
                        <select
                          value={form.customerType}
                          onChange={(e) => setField('customerType', e.target.value)}
                        >
                          {CUSTOMER_TYPES.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="vc-reg-field">
                        <span>Canal preferido</span>
                        <select
                          value={form.preferredChannel}
                          onChange={(e) => setField('preferredChannel', e.target.value)}
                        >
                          {CHANNELS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <div className="vc-reg-grid-2">
                      <label className="vc-reg-field">
                        <span>Empresa o institución</span>
                        <input
                          type="text"
                          autoComplete="organization"
                          placeholder="Nombre comercial"
                          value={form.company}
                          onChange={(e) => setField('company', e.target.value)}
                        />
                      </label>

                      <label className="vc-reg-field">
                        <span>Persona de contacto</span>
                        <input
                          type="text"
                          placeholder="Quien coordina el pedido"
                          value={form.contactPerson}
                          onChange={(e) => setField('contactPerson', e.target.value)}
                        />
                      </label>
                    </div>

                    <div className="vc-reg-grid-2">
                      <label className="vc-reg-field">
                        <span>Ciudad</span>
                        <input
                          type="text"
                          placeholder="Ej. Milagro"
                          value={form.city}
                          onChange={(e) => setField('city', e.target.value)}
                        />
                      </label>

                      <label className="vc-reg-field">
                        <span>Dirección</span>
                        <input
                          type="text"
                          autoComplete="street-address"
                          placeholder="Calle, número o sector"
                          value={form.address}
                          onChange={(e) => setField('address', e.target.value)}
                        />
                      </label>
                    </div>

                    <label className="vc-reg-field">
                      <span className="vc-reg-label-inline">
                        <MapPin size={14} strokeWidth={1.75} aria-hidden="true" />
                        <span>Enlace de Google Maps</span>
                      </span>
                      <input
                        type="url"
                        placeholder="Pega el enlace compartido desde Maps"
                        value={form.mapsUrl}
                        onChange={(e) => setField('mapsUrl', e.target.value)}
                      />
                    </label>

                    <label className="vc-reg-field">
                      <span>Productos o servicios de interés</span>
                      <textarea
                        rows={2}
                        placeholder="Ej. lonas, rótulos, camisetas, etiquetas..."
                        value={form.interests}
                        onChange={(e) => setField('interests', e.target.value)}
                      />
                    </label>
                  </div>
                )}
              </div>

              <button type="submit" className="vc-reg-btn is-primary is-submit" disabled={submitting}>
                {submitting ? 'Guardando...' : 'Guardar mis datos'}
              </button>
              <p className="vc-reg-privacy">
                Tus datos se usan únicamente para atención comercial y facturación en {brandName}.
              </p>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}

export default CustomerRegistrationPage;

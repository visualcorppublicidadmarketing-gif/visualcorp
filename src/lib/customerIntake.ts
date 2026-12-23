export type CustomerBrandKey = 'visualcorp' | 'gigaprint';

export interface CustomerIntakeDraft {
  fullName: string;
  phone: string;
  email: string;
  documentReference: string;
  customerType: '' | 'person' | 'business' | 'organization' | 'reseller';
  company: string;
  contactPerson: string;
  city: string;
  address: string;
  mapsUrl: string;
  interests: string;
  preferredChannel: string;
  brand: CustomerBrandKey;
  advisorLabel: string;
  websiteHp?: string;
}

export interface ParsedCustomerSnippet {
  name?: string;
  phone?: string;
  email?: string;
  documentReference?: string;
  company?: string;
  city?: string;
  address?: string;
  mapsUrl?: string;
}

export function buildCustomerRegistrationUrl({
  origin,
  brand = 'visualcorp',
  advisor = '',
}: {
  origin: string;
  brand?: CustomerBrandKey;
  advisor?: string;
}): string {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const params = new URLSearchParams();
  if (brand === 'gigaprint') params.set('marca', 'gigaprint');
  const cleanAdvisor = String(advisor || '').trim();
  if (cleanAdvisor) params.set('asesora', cleanAdvisor);
  const qs = params.toString();
  return `${cleanOrigin}/registro-cliente${qs ? `?${qs}` : ''}`;
}

export function buildCustomerShareWhatsAppUrl({
  registrationUrl,
  brand = 'visualcorp',
  advisor = '',
  recipientPhone = '',
}: {
  registrationUrl: string;
  brand?: CustomerBrandKey;
  advisor?: string;
  recipientPhone?: string;
}): string {
  const brandName = brand === 'gigaprint' ? 'Gigaprint' : 'Visual Corp';
  const greeting = advisor.trim() ? `Hola, soy ${advisor.trim()} de ${brandName}.` : `Hola, te saluda el equipo de ${brandName}.`;
  const text = `${greeting}\nPara dejarte registrado para facturación y agilizar tus pedidos, completa tus datos en 30 segundos aquí:\n${registrationUrl}`;

  const digits = String(recipientPhone || '').replace(/\D/g, '');
  const normalized = digits
    ? digits.startsWith('593')
      ? digits
      : digits.startsWith('0')
        ? `593${digits.slice(1)}`
        : digits.length === 9
          ? `593${digits}`
          : digits
    : '';

  return normalized
    ? `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Extracts customer contact and billing fields from a pasted WhatsApp message.
 * Only populates explicitly matched values; never invents missing fields.
 */
export function parseCustomerWhatsAppSnippet(rawText: string): ParsedCustomerSnippet {
  const text = String(rawText || '').trim();
  if (!text) return {};

  const result: ParsedCustomerSnippet = {};

  const mapsMatch = text.match(/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps)[^\s<>"']*/i);
  if (mapsMatch) {
    result.mapsUrl = mapsMatch[0];
  }

  const emailMatch = text.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i);
  if (emailMatch) {
    result.email = emailMatch[0].toLowerCase();
  }

  const taxMatch = text.match(/(?:ruc|c[eé]dula|c\.?\s*i\.?|ci|id)\s*[:#\-]?\s*([0-9][0-9\s\-]{8,16}[0-9])/i);
  if (taxMatch) {
    const digits = taxMatch[1].replace(/\D/g, '');
    if (digits.length === 10 || digits.length === 13) {
      result.documentReference = digits;
    }
  } else {
    const bareRuc = text.match(/\b\d{13}\b/);
    if (bareRuc) result.documentReference = bareRuc[0];
  }

  const textWithoutTaxId = result.documentReference
    ? text.replace(result.documentReference, ' ')
    : text;

  const phoneMatch = textWithoutTaxId.match(/(?:\+?593[\s\-]?9\d[\d\s\-]{6,9}\b|\b09\d(?:[\s\-]?\d){7}\b)/);
  if (phoneMatch) {
    const digits = phoneMatch[0].replace(/\D/g, '');
    if (digits.length === 10 || (digits.startsWith('593') && digits.length === 12)) {
      result.phone = digits.startsWith('593') ? `0${digits.slice(3)}` : digits;
    }
  }

  const nameMatch = text.match(/(?:nombre(?:\s+completo)?|raz[oó]n\s+social|cliente|facturar\s+a)\s*[:\-]\s*([^\r\n]+)/i);
  if (nameMatch) {
    const cleaned = nameMatch[1].trim().replace(/[;,]+$/, '').replace(/(?<!\b(?:S\.A\.S|S\.A|LTDA|C[IÍ]A|INC|CORP))\.$/i, '');
    if (cleaned.length >= 2 && cleaned.length <= 140) result.name = cleaned;
  }

  const companyMatch = text.match(/(?:empresa|negocio|local|instituci[oó]n|organizaci[oó]n)\s*[:\-]\s*([^\r\n]+)/i);
  if (companyMatch) {
    const cleaned = companyMatch[1].trim().replace(/[;,]+$/, '');
    if (cleaned.length >= 2 && cleaned.length <= 140) result.company = cleaned;
  }

  const cityMatch = text.match(/(?:ciudad|cant[oó]n)\s*[:\-]\s*([^\r\n]+)/i);
  if (cityMatch) {
    const cleaned = cityMatch[1].trim().replace(/[.,;]+$/, '');
    if (cleaned.length >= 2 && cleaned.length <= 100) result.city = cleaned;
  }

  const addressMatch = text.match(/(?:direcci[oó]n|ubicaci[oó]n)\s*[:\-]\s*([^\r\n]+)/i);
  if (addressMatch) {
    const cleaned = addressMatch[1].trim().replace(/https?:\/\/\S+/gi, '').trim().replace(/[;,]+$/, '');
    if (cleaned.length >= 3 && cleaned.length <= 240) result.address = cleaned;
  }

  return result;
}

export type DocumentBrandKey = 'visualcorp' | 'gigaprint';

export interface DocumentBrandInfo {
  key: DocumentBrandKey;
  brandName: string;
  tagline: string;
  logoLight: string;
  logoDark: string;
  logoAlt: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  website: string;
  filePrefix: string;
  whatsappTitle: string;
  whatsappFooter: string;
  cssClass: string;
  accentHex: string;
  accentDarkHex: string;
}

export function isGigaprintBranch(branchCode?: string | null, branchName?: string | null): boolean {
  const code = String(branchCode || '').trim().toLocaleLowerCase('es');
  const name = String(branchName || '').trim().toLocaleLowerCase('es');
  return code === 'giga' || code === 'gigaprint' || code.startsWith('giga-') || name.includes('gigaprint') || name.includes('giga print');
}

export function resolveDocumentBrand({
  branchCode,
  branchName,
  settings,
}: {
  branchCode?: string | null;
  branchName?: string | null;
  settings?: Record<string, any> | null;
}): DocumentBrandInfo {
  const s = settings || {};
  const sharedPhone = String(s.contactPhone || '0967872396').trim();
  const sharedWhatsapp = String(s.whatsappSecondary || '0997078212').trim();
  const sharedEmail = String(s.email || '').trim();

  if (isGigaprintBranch(branchCode, branchName)) {
    return {
      key: 'gigaprint',
      brandName: 'Gigaprint',
      tagline: 'Tus ideas en grande',
      logoLight: '/brand/gigaprint-wordmark.png',
      logoDark: '/brand/gigaprint-wordmark-dark.png',
      logoAlt: 'Gigaprint · Tus ideas en grande',
      address: 'Av. García Moreno y 9 de Octubre, Milagro, Ecuador',
      phone: sharedPhone,
      whatsapp: sharedWhatsapp,
      email: sharedEmail,
      website: 'https://gigaprint-ec.github.io/gigaprint-webpage/',
      filePrefix: 'Gigaprint',
      whatsappTitle: 'PROFORMA EJECUTIVA GIGAPRINT',
      whatsappFooter: 'Gigaprint · Milagro, Guayas, Ecuador',
      cssClass: 'is-brand-gigaprint',
      accentHex: '#ea580c',
      accentDarkHex: '#c2410c',
    };
  }

  return {
    key: 'visualcorp',
    brandName: String(s.name || 'Visual Corp').trim(),
    tagline: 'Agencia Creativa',
    logoLight: '/brand/visualcorp-wordmark.png',
    logoDark: '/brand/visualcorp-wordmark-white-original.png',
    logoAlt: 'Visual Corp · Agencia Creativa',
    address: String(s.address || 'Av. Jaime Roldós y General Andrade, Milagro, Ecuador').trim(),
    phone: sharedPhone,
    whatsapp: sharedWhatsapp,
    email: sharedEmail,
    website: String(s.website || '').trim(),
    filePrefix: 'VisualCorp',
    whatsappTitle: 'PROFORMA EJECUTIVA VISUAL CORP',
    whatsappFooter: 'Visual Corp · Milagro, Guayas, Ecuador',
    cssClass: 'is-brand-visualcorp',
    accentHex: '#a51091',
    accentDarkHex: '#7e1977',
  };
}

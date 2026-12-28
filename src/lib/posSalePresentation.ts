export interface SaleTitleInput {
  customer?: string | null;
  description?: string | null;
  code?: string | null;
}

export interface CompactSaleTitleResult {
  primaryTitle: string;
  itemsSummary: string;
}

function cleanLineName(raw: string): string {
  const head = raw.split('·')[0]?.trim() || raw.trim();
  return head.replace(/\s+/g, ' ');
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return `${text.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

/**
 * Formats verbose POS sale snapshots into a crisp 1-line title and compact item summary
 * for the "Ventas confirmadas" list.
 */
export function formatCompactSaleTitle(sale: SaleTitleInput): CompactSaleTitleResult {
  const customer = String(sale.customer || '').trim();
  const description = String(sale.description || '').trim();
  const code = String(sale.code || '').trim();

  const rawItems = description
    ? description
        .split(/,\s+(?=[A-ZÁÉÍÓÚÑa-záéíóúñ0-9][^,]{2,})/)
        .map(cleanLineName)
        .filter(Boolean)
    : [];

  let itemsSummary = '';
  if (rawItems.length === 1) {
    itemsSummary = truncateText(rawItems[0], 68);
  } else if (rawItems.length > 1) {
    const first = truncateText(rawItems[0], 46);
    const extraCount = rawItems.length - 1;
    itemsSummary = `${first} + ${extraCount} ${extraCount === 1 ? 'artículo' : 'artículos'}`;
  }

  const isGenericCustomer = !customer || /^venta de mostrador$/i.test(customer);
  if (!isGenericCustomer) {
    return {
      primaryTitle: truncateText(customer, 56),
      itemsSummary,
    };
  }

  if (rawItems.length > 0) {
    return {
      primaryTitle: truncateText(rawItems[0], 56),
      itemsSummary: rawItems.length > 1
        ? `+ ${rawItems.length - 1} ${rawItems.length - 1 === 1 ? 'artículo más' : 'artículos más'}`
        : 'Venta de mostrador',
    };
  }

  return {
    primaryTitle: code ? `Venta ${code}` : 'Venta de mostrador',
    itemsSummary: '',
  };
}

/**
 * Builds a canonical Google Maps link from decimal latitude/longitude coordinates.
 */
export function buildGoogleMapsPinUrl(lat: number | string, lng: number | string): string {
  const latNum = typeof lat === 'number' ? lat : Number(String(lat).trim());
  const lngNum = typeof lng === 'number' ? lng : Number(String(lng).trim());
  if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) return '';
  if (latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) return '';
  return `https://www.google.com/maps/?q=${latNum.toFixed(6)},${lngNum.toFixed(6)}`;
}

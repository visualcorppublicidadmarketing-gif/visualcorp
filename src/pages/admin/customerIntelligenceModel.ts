export const CUSTOMER_TYPES = [
  { id: 'empresa', label: 'Empresa' },
  { id: 'negocio_personal', label: 'Negocio personal' },
  { id: 'emprendimiento', label: 'Emprendimiento' },
  { id: 'institucion', label: 'Institución' },
  { id: 'consumidor_final', label: 'Consumidor final' },
] as const;

export type CustomerTypeId = (typeof CUSTOMER_TYPES)[number]['id'];

export const BUSINESS_CATEGORIES = [
  { id: 'comidas', label: 'Comidas y bebidas' },
  { id: 'decoraciones', label: 'Decoraciones y eventos' },
  { id: 'comercio', label: 'Comercio / retail' },
  { id: 'salud', label: 'Salud' },
  { id: 'educacion', label: 'Educación' },
  { id: 'construccion', label: 'Construcción' },
  { id: 'servicios', label: 'Servicios profesionales' },
  { id: 'otro', label: 'Otro' },
] as const;

export type BusinessCategoryId = (typeof BUSINESS_CATEGORIES)[number]['id'];

export type CartLineForCorporatePricing = {
  key: string;
  productId?: string | null;
  pricingTier?: 'pvp' | 'instalacion' | 'corporativo';
  customUnitPriceApplied?: boolean;
  hasCorporatePrice?: boolean;
};

export type CartPricingResolution = {
  defaultTier: 'pvp' | 'corporativo';
  updatedKeys: string[];
  fallbackPvpKeys: string[];
  skippedManualKeys: string[];
  skippedInstallKeys: string[];
};

export function resolveCustomerPricingForCart(params: {
  isCorporate: boolean;
  lines: CartLineForCorporatePricing[];
}): CartPricingResolution {
  if (!params.isCorporate) {
    return {
      defaultTier: 'pvp',
      updatedKeys: [],
      fallbackPvpKeys: [],
      skippedManualKeys: [],
      skippedInstallKeys: [],
    };
  }

  const updatedKeys: string[] = [];
  const fallbackPvpKeys: string[] = [];
  const skippedManualKeys: string[] = [];
  const skippedInstallKeys: string[] = [];

  for (const line of params.lines) {
    if (!line.productId) continue;
    if (line.customUnitPriceApplied) {
      skippedManualKeys.push(line.key);
      continue;
    }
    if (line.pricingTier === 'instalacion') {
      skippedInstallKeys.push(line.key);
      continue;
    }
    if (!line.hasCorporatePrice) {
      fallbackPvpKeys.push(line.key);
      continue;
    }
    if (line.pricingTier !== 'corporativo') {
      updatedKeys.push(line.key);
    }
  }

  return {
    defaultTier: 'corporativo',
    updatedKeys,
    fallbackPvpKeys,
    skippedManualKeys,
    skippedInstallKeys,
  };
}

export type CustomerSaleHistoryLine = {
  productKey?: string | null;
  label: string;
  quantity: number;
  netCents: number;
};

export type CustomerSaleHistoryInput = {
  id: string;
  saleCode?: string | null;
  status: string;
  createdAt: string;
  netTotalCents: number;
  lines?: CustomerSaleHistoryLine[];
};

export type CustomerTopProduct = {
  key: string;
  label: string;
  units: number;
  netCents: number;
};

export type CustomerIntelligenceSummary = {
  customerId: string;
  customerName: string;
  isCorporate: boolean;
  customerType: string | null;
  businessCategory: string | null;
  totalSalesCount: number;
  netRevenueCents: number;
  averageTicketCents: number;
  recordSaleCents: number;
  recordSaleId: string | null;
  recordSaleCode: string | null;
  lastPurchaseDate: string | null;
  daysSinceLastPurchase: number | null;
  averageCycleDays: number | null;
  coolingRisk: boolean;
  corporateCandidate: boolean;
  topProducts: CustomerTopProduct[];
};

function dayMs(iso: string): number {
  const dateOnly = iso.slice(0, 10);
  return Date.parse(`${dateOnly}T12:00:00Z`);
}

export function computeCustomerIntelligence(params: {
  customerId: string;
  customerName: string;
  isCorporate: boolean;
  customerType?: string | null;
  businessCategory?: string | null;
  sales: CustomerSaleHistoryInput[];
  today: string;
}): CustomerIntelligenceSummary {
  const confirmed = params.sales
    .filter((s) => s.status === 'confirmed')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const totalSalesCount = confirmed.length;
  let netRevenueCents = 0;
  let recordSaleCents = 0;
  let recordSaleId: string | null = null;
  let recordSaleCode: string | null = null;
  const productBuckets = new Map<string, CustomerTopProduct>();

  for (const sale of confirmed) {
    const saleNet = Math.max(0, Math.round(sale.netTotalCents || 0));
    netRevenueCents += saleNet;
    if (saleNet > recordSaleCents) {
      recordSaleCents = saleNet;
      recordSaleId = sale.id;
      recordSaleCode = sale.saleCode || sale.id.slice(0, 8);
    }
    for (const line of sale.lines || []) {
      const key = (line.productKey || line.label || '').trim().toLowerCase();
      if (!key) continue;
      const existing = productBuckets.get(key) || {
        key,
        label: line.label || 'Producto',
        units: 0,
        netCents: 0,
      };
      existing.units += Math.max(0, Number(line.quantity || 0));
      existing.netCents += Math.max(0, Math.round(line.netCents || 0));
      productBuckets.set(key, existing);
    }
  }

  const averageTicketCents = totalSalesCount > 0 ? Math.round(netRevenueCents / totalSalesCount) : 0;
  const lastSale = confirmed.length > 0 ? confirmed[confirmed.length - 1] : null;
  const lastPurchaseDate = lastSale ? lastSale.createdAt.slice(0, 10) : null;
  const daysSinceLastPurchase = lastPurchaseDate
    ? Math.max(0, Math.round((dayMs(params.today) - dayMs(lastPurchaseDate)) / 86_400_000))
    : null;

  let averageCycleDays: number | null = null;
  if (confirmed.length >= 2) {
    const spanDays = Math.max(0, Math.round((dayMs(confirmed[confirmed.length - 1].createdAt) - dayMs(confirmed[0].createdAt)) / 86_400_000));
    averageCycleDays = Math.max(1, Math.round(spanDays / (confirmed.length - 1)));
  }

  const coolingRisk = Boolean(
    totalSalesCount >= 2
      && averageCycleDays !== null
      && daysSinceLastPurchase !== null
      && daysSinceLastPurchase > averageCycleDays * 2,
  );

  // Suggest Corporate status for review (never auto-apply) when non-corporate
  // reaches >= 3 confirmed sales OR >= $500 accumulated net revenue.
  const corporateCandidate = !params.isCorporate && (totalSalesCount >= 3 || netRevenueCents >= 50_000);

  const topProducts = [...productBuckets.values()]
    .sort((a, b) => b.netCents - a.netCents || b.units - a.units || a.label.localeCompare(b.label, 'es'))
    .slice(0, 5);

  return {
    customerId: params.customerId,
    customerName: params.customerName,
    isCorporate: params.isCorporate,
    customerType: params.customerType || null,
    businessCategory: params.businessCategory || null,
    totalSalesCount,
    netRevenueCents,
    averageTicketCents,
    recordSaleCents,
    recordSaleId,
    recordSaleCode,
    lastPurchaseDate,
    daysSinceLastPurchase,
    averageCycleDays,
    coolingRisk,
    corporateCandidate,
    topProducts,
  };
}

export type CustomerSortKey = 'revenue' | 'sales' | 'averageTicket' | 'recordSale' | 'daysInactive';

export function rankCustomersIntelligence(
  items: CustomerIntelligenceSummary[],
  sortBy: CustomerSortKey,
): CustomerIntelligenceSummary[] {
  return [...items].sort((a, b) => {
    switch (sortBy) {
      case 'sales':
        return b.totalSalesCount - a.totalSalesCount || b.netRevenueCents - a.netRevenueCents;
      case 'averageTicket':
        return b.averageTicketCents - a.averageTicketCents || b.netRevenueCents - a.netRevenueCents;
      case 'recordSale':
        return b.recordSaleCents - a.recordSaleCents || b.netRevenueCents - a.netRevenueCents;
      case 'daysInactive':
        return (b.daysSinceLastPurchase ?? -1) - (a.daysSinceLastPurchase ?? -1) || b.netRevenueCents - a.netRevenueCents;
      case 'revenue':
      default:
        return b.netRevenueCents - a.netRevenueCents || b.totalSalesCount - a.totalSalesCount;
    }
  });
}

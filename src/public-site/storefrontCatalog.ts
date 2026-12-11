import type { PublicServiceId } from './content';

export type StorefrontProductGroup =
  | 'Textil'
  | 'Gran formato'
  | 'Rótulos y materiales'
  | 'Imprenta'
  | 'Displays y eventos'
  | 'Promocionales'
  | 'Otros productos';

export type StorefrontServiceId = PublicServiceId | '';

export type PublicQuantityTier = {
  min_qty: number;
  max_qty: number;
};

export type StorefrontQuoteSourceChannel = 'storefront' | 'quote_page';

/** Visible catalog fields used by storefront discovery and filtering. */
export type StorefrontProductRecord = {
  id?: string | null;
  sku?: string | null;
  name: string;
  description?: string | null;
  category?: string | null;
  features?: readonly string[] | null;
};

export type StorefrontCatalogItem = StorefrontProductRecord & {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  category_id?: string | null;
  calc_type?: string | null;
  image?: string | null;
  images?: string[] | null;
  featured?: boolean;
  sort_order?: number | null;
  quantity_tiers?: readonly PublicQuantityTier[] | null;
  custom_options?: { quantity_pricing?: { legacy_skus?: string[]; legacy_ids?: string[] } };
  price_scales?: unknown;
  quantityTiers?: string[];
  sourceIds?: string[];
  sourceSkus?: string[];
};

export type ConsolidatedStorefrontCatalogItem = StorefrontCatalogItem & {
  quantityTiers?: string[];
  sourceIds?: string[];
  sourceSkus?: string[];
};

export const STOREFRONT_SEARCH_PARAM = 'buscar';
export const STOREFRONT_FAMILY_PARAM = 'familia';
export const STOREFRONT_SKU_PARAM = 'sku';
export const STOREFRONT_SORT_PARAM = 'orden';

/**
 * Columns explicitly exposed by `public.public_catalog_products`.
 * Pricing columns (`price`, `price_inst`, `price_corp`, `price_scales`) and internal
 * `custom_options` are excluded from the public storefront view by design.
 */
export const PUBLIC_CATALOG_SELECT_COLUMNS =
  'id,sku,name,slug,description,type,category_id,category,calc_type,featured,sort_order,image,images,features,quantity_tiers';

export type StorefrontSortOrder = 'relevance' | 'az' | 'za';

const storefrontSortOrders = new Set<StorefrontSortOrder>(['relevance', 'az', 'za']);

export function getStorefrontSortOrder(searchParams: URLSearchParams): StorefrontSortOrder {
  const value = searchParams.get(STOREFRONT_SORT_PARAM);
  return value && storefrontSortOrders.has(value as StorefrontSortOrder)
    ? value as StorefrontSortOrder
    : 'relevance';
}

export function withStorefrontSortOrder(searchParams: URLSearchParams, value: StorefrontSortOrder) {
  const next = new URLSearchParams(searchParams);
  next.set(STOREFRONT_SORT_PARAM, value);
  return next;
}

export function getStorefrontSearchQuery(searchParams: URLSearchParams) {
  return searchParams.get(STOREFRONT_SEARCH_PARAM) || '';
}

export function withStorefrontSearchQuery(searchParams: URLSearchParams, value: string) {
  const next = new URLSearchParams(searchParams);
  if (value.trim()) next.set(STOREFRONT_SEARCH_PARAM, value);
  else next.delete(STOREFRONT_SEARCH_PARAM);
  return next;
}

export function clearStorefrontSearchAndFamily(searchParams: URLSearchParams) {
  const next = new URLSearchParams(searchParams);
  next.delete(STOREFRONT_SEARCH_PARAM);
  next.delete(STOREFRONT_FAMILY_PARAM);
  return next;
}

export function clearStorefrontCatalogState(searchParams: URLSearchParams) {
  const next = clearStorefrontSearchAndFamily(searchParams);
  next.delete(STOREFRONT_SORT_PARAM);
  return next;
}

export function resolveQuoteSourceChannel(searchParams: URLSearchParams): StorefrontQuoteSourceChannel {
  return searchParams.has(STOREFRONT_SKU_PARAM)
    || searchParams.has(STOREFRONT_FAMILY_PARAM)
    || searchParams.has('cantidad')
    ? 'storefront'
    : 'quote_page';
}

export function buildInitialQuoteItemFromUrl(params: {
  service: string;
  project: string;
  sku?: string;
  quantityRange?: string;
}) {
  const trimmedSku = params.sku?.trim() || undefined;
  const trimmedRange = params.quantityRange?.trim() || undefined;
  const firstNumber = trimmedRange?.match(/[\d]+(?:[.,][\d]+)?/)?.[0];
  const quantity = firstNumber ? Math.max(1, Math.floor(Number(firstNumber.replace(',', '.')) || 1)) : 1;
  return {
    service: params.service,
    project: params.project,
    sku: trimmedSku,
    quantity,
    quantityRange: trimmedRange,
  };
}

export function reconcileStorefrontSelection(
  products: readonly StorefrontCatalogItem[],
  selectedIds: readonly string[],
  selectedTiers: Readonly<Record<string, string>>,
) {
  const uniqueSelectedIds = [...new Set(selectedIds)];
  const productByAnyId = new Map<string, StorefrontCatalogItem>();
  products.forEach((product) => {
    productByAnyId.set(product.id, product);
    product.sourceIds?.forEach((sourceId) => productByAnyId.set(sourceId, product));
  });

  const ids = [...new Set(uniqueSelectedIds.flatMap((id) => {
    const product = productByAnyId.get(id);
    return product ? [product.id] : [];
  }))];
  const quantityTiers: Record<string, string> = {};
  Object.entries(selectedTiers).forEach(([id, tier]) => {
    const product = productByAnyId.get(id);
    if (product?.quantityTiers?.includes(tier)) quantityTiers[product.id] = tier;
  });

  return {
    ids,
    quantityTiers,
    removedCount: uniqueSelectedIds.filter((id) => !productByAnyId.has(id)).length,
  };
}

export function buildStorefrontQuoteUrl(
  items: readonly StorefrontCatalogItem[],
  selectedTiers: Readonly<Record<string, string>>,
  labelsById: Readonly<Record<string, string>>,
  multiProductServiceLabel: string,
  quantityTier = '',
) {
  const params = new URLSearchParams();
  const itemServiceIds = items.map((product) => getStorefrontServiceId(getStorefrontProductGroup(product)));
  const serviceIds = [...new Set(itemServiceIds.filter(Boolean))];
  if (items.length === 1 && itemServiceIds[0]) params.set('servicio', itemServiceIds[0]);
  else if (items.length > 1) {
    const oneSharedService = itemServiceIds.every(Boolean) && serviceIds.length === 1;
    params.set('servicio', oneSharedService ? serviceIds[0] : multiProductServiceLabel);
  }

  items.forEach((product, index) => {
    params.append('producto', labelsById[product.id] || product.name);
    params.append(STOREFRONT_SKU_PARAM, product.sku || '');
    params.append('familia', itemServiceIds[index]);
  });
  if (items.length === 1) {
    const tier = quantityTier || selectedTiers[items[0].id] || '';
    if (tier) params.set('cantidad', tier);
  } else if (items.length > 1) {
    items.forEach((product) => params.append('cantidad', selectedTiers[product.id] || ''));
  }

  return `/cotizador?${params.toString()}`;
}

export function normalizeStorefrontSearch(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
}

export function getStorefrontProductNameKey(name: string) {
  return normalizeStorefrontSearch(name).replace(/[^a-z0-9]+/g, ' ').trim();
}

export type CatalogIdentityRecord = {
  id?: string | null;
  sku?: string | null;
  name?: string | null;
  slug?: string | null;
};

export type CatalogIdentityCollision<T extends CatalogIdentityRecord = CatalogIdentityRecord> = {
  record: T;
  skuCollision: boolean;
  nameCollision: boolean;
};

function normalizedCatalogSku(value: unknown) {
  return normalizeStorefrontSearch(String(value ?? '')).replace(/\s+/g, '').trim();
}

/** Finds same-catalog collisions across display names, slugs and staff-facing SKUs. */
export function findCatalogIdentityCollisions<T extends CatalogIdentityRecord>(
  candidate: CatalogIdentityRecord,
  records: readonly T[],
): CatalogIdentityCollision<T>[] {
  const candidateSku = normalizedCatalogSku(candidate.sku);
  const candidateKeys = new Set(
    [candidate.name, candidate.slug]
      .map((value) => getStorefrontProductNameKey(String(value ?? '')))
      .filter(Boolean),
  );

  if (!candidateSku && !candidateKeys.size) return [];

  return records.flatMap((record) => {
    if (candidate.id && record.id === candidate.id) return [];
    const skuCollision = Boolean(candidateSku && candidateSku === normalizedCatalogSku(record.sku));
    const recordKeys = [record.name, record.slug]
      .map((value) => getStorefrontProductNameKey(String(value ?? '')))
      .filter(Boolean);
    const nameCollision = [...candidateKeys].some((key) => recordKeys.includes(key));
    return skuCollision || nameCollision ? [{ record, skuCollision, nameCollision }] : [];
  });
}

export type CatalogCommercialHealthIssue = 'missing-price' | 'missing-options' | 'missing-inventory-link';

function positiveCatalogAmount(value: unknown) {
  if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) return false;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0;
}

/** Mirrors the minimum pricing/option/link data consumed by POS, quote and express sales. */
export function getCatalogCommercialHealthIssues(
  product: any,
  inventoryLinks: readonly any[] | null = null,
  branchId: string | null = null,
): CatalogCommercialHealthIssue[] {
  const issues: CatalogCommercialHealthIssue[] = [];
  const kind = String(product?.productKind ?? product?.product_kind ?? product?.kind ?? '').trim().toLowerCase();
  const type = String(product?.productType ?? product?.product_type ?? product?.type ?? '').trim().toLowerCase();
  const isService = kind === 'service' || type === 'service';
  const quantityPricing = Boolean(product?.customOptions?.quantity_pricing ?? product?.custom_options?.quantity_pricing);
  const scales = Array.isArray(product?.priceScales) ? product.priceScales
    : Array.isArray(product?.price_scales) ? product.price_scales
      : Array.isArray(product?.tiers) ? product.tiers : [];
  const hasValidBase = positiveCatalogAmount(product?.price);
  const hasValidTier = scales.some((scale: any) => {
    if (!scale || scale.option != null) return false;
    const minimum = scale.qty ?? scale.min_qty;
    return positiveCatalogAmount(minimum) && positiveCatalogAmount(scale.pvp ?? scale.price ?? scale.unit_price);
  });
  const optionPrices = Array.isArray(product?.optionPrices)
    ? product.optionPrices
    : scales.filter((scale: any) => scale?.option != null && scale?.price != null)
      .map((scale: any) => ({ label: scale.option, price: scale.price }));
  const hasValidOptionPrice = optionPrices.some((option: any) => {
    const label = String(option?.label ?? option?.option ?? '').trim();
    return Boolean(label && getStorefrontProductNameKey(label) !== 'cambio adicional'
      && positiveCatalogAmount(option?.price));
  });

  if (!hasValidBase && !hasValidTier && !((isService || quantityPricing) && hasValidOptionPrice)) {
    issues.push('missing-price');
  }
  if ((isService || quantityPricing) && !hasValidOptionPrice) issues.push('missing-options');

  if (type === 'physical' && inventoryLinks) {
    const hasBranchLink = inventoryLinks.some((link) => link?.catalog_product_id === product?.id
      && link?.active !== false
      && (!branchId || link?.branch_id === branchId));
    if (!hasBranchLink) issues.push('missing-inventory-link');
  }

  return issues;
}

function numericProductVariantLabel(product: StorefrontCatalogItem) {
  const categoryText = normalizeStorefrontSearch(product.category || '');
  if (categoryText === 'radiografia alta densidad') return `Radiografía Alta Densidad · Pliego ${product.name.trim()}`;
  if (categoryText === 'boutique manija baja densidad') return `Boutique Manija Baja Densidad · Tamaño ${product.name.trim()}`;
  return '';
}

export function formatPublicQuantityTiers(tiers: readonly PublicQuantityTier[] | null | undefined): string[] {
  if (!Array.isArray(tiers)) return [];
  const formatted = tiers.flatMap((tier) => {
    if (!tier || typeof tier !== 'object') return [];
    const minQty = Number(tier.min_qty);
    const maxQty = Number(tier.max_qty);
    if (!Number.isSafeInteger(minQty) || minQty < 1 || !Number.isSafeInteger(maxQty) || maxQty < minQty) {
      return [];
    }
    return [minQty === maxQty ? String(minQty) : `${minQty} - ${maxQty}`];
  });
  return [...new Set(formatted)];
}

/**
 * Keeps quantity tiers as one product in every public catalog surface.
 * Reads safe public `quantity_tiers` (`[{ min_qty, max_qty }]`) without needing
 * internal `price_scales` or `custom_options`, while remaining compatible with
 * internal quote catalog rows and legacy `calc_type === 'scale'` rows.
 * Size/pliego variants in the two named families remain separate products.
 */
export function consolidateStorefrontQuantityTiers<T extends StorefrontCatalogItem>(rows: readonly T[]) {
  const tierGroups = new Map<string, T[]>();
  const products: Array<T & ConsolidatedStorefrontCatalogItem> = [];

  rows.forEach((product) => {
    const publicTiers = formatPublicQuantityTiers(product.quantity_tiers);
    const volume = product.custom_options?.quantity_pricing;
    if (publicTiers.length > 0 || volume) {
      const scales = Array.isArray(product.price_scales) ? product.price_scales : [];
      const scaleTiers = scales.flatMap((scale) => {
        if (!scale || typeof scale !== 'object') return [];
        const entry = scale as { qty?: unknown; max_qty?: unknown };
        return Number.isSafeInteger(entry.qty) && Number.isSafeInteger(entry.max_qty)
          ? [entry.qty === entry.max_qty ? String(entry.qty) : `${entry.qty} - ${entry.max_qty}`]
          : [];
      });
      products.push({
        ...product,
        ...(volume?.legacy_ids ? { sourceIds: volume.legacy_ids } : {}),
        ...(volume?.legacy_skus ? { sourceSkus: volume.legacy_skus } : {}),
        quantityTiers: publicTiers.length > 0 ? publicTiers : [...new Set(scaleTiers)],
      });
      return;
    }
    const calcType = product.calc_type?.trim().toLocaleLowerCase('es');
    const isTier = calcType === 'scale'
      && /^[\d\s.,–-]+$/.test(product.name.trim())
      && !numericProductVariantLabel(product);
    if (!isTier) {
      const variantLabel = numericProductVariantLabel(product);
      products.push({ ...product, ...(variantLabel ? { name: variantLabel } : {}) });
      return;
    }

    const baseSlug = product.slug.replace(/-\d+(?:-\d+)?$/, '');
    const key = `${product.category_id || ''}:${baseSlug || product.slug}`;
    tierGroups.set(key, [...(tierGroups.get(key) || []), product]);
  });

  tierGroups.forEach((tiers) => {
    const first = tiers[0];
    const baseSlug = first.slug.replace(/-\d+(?:-\d+)?$/, '');
    const descriptionTitle = (first.description || '').split(/[.!?]\s/)[0]?.trim().replace(/[.!?]+$/, '');
    const title = descriptionTitle && descriptionTitle.length <= 72
      ? descriptionTitle
      : first.category || descriptionTitle || 'Producto personalizado';
    products.push({
      ...first,
      slug: baseSlug || first.slug,
      name: title,
      sourceIds: tiers.map((tier) => tier.id),
      sourceSkus: [...new Set(tiers.map((tier) => tier.sku?.trim()).filter((sku): sku is string => Boolean(sku)))],
      quantityTiers: [...new Set(tiers.map((tier) => tier.name.trim()).filter(Boolean))],
      sort_order: Math.min(...tiers.map((tier) => tier.sort_order ?? Number.MAX_SAFE_INTEGER)),
      featured: tiers.some((tier) => Boolean(tier.featured)),
      images: [...new Set(tiers.flatMap((tier) => tier.images || []).filter((image): image is string => typeof image === 'string' && Boolean(image)))],
      features: [...new Set(tiers.flatMap((tier) => tier.features || []).filter((feature): feature is string => typeof feature === 'string' && Boolean(feature.trim())))],
    });
  });

  return products.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name, 'es'));
}

export function getStorefrontProductGroup(product: StorefrontProductRecord): StorefrontProductGroup {
  const categoryText = normalizeStorefrontSearch(product.category || '');
  const nameText = normalizeStorefrontSearch(product.name);
  const identityText = `${nameText} ${categoryText}`;

  if (/fundas? .*camiseta/.test(categoryText)) return 'Promocionales';
  if (/sustrato.*rigid/.test(categoryText)) return 'Rótulos y materiales';
  if (/displays? importados/.test(categoryText)) return 'Displays y eventos';
  if (/impresiones|campana lonas?/.test(categoryText) || categoryText === 'gran formato') return 'Gran formato';
  if (/ropa y textiles|textil|camiseta|polo|uniforme|sublim|\bdtf\b|body recien|almohad|campana camisetas?|polo bordado/.test(categoryText)) return 'Textil';
  if (/fundas? promocionales?|souvenirs?|campana promo|bolso|mochila|boutique/.test(categoryText)) return 'Promocionales';
  if (/imprenta|credenciales?|radiografia alta densidad/.test(categoryText)) return 'Imprenta';

  // Primero se identifica el producto; palabras como lona y vinil suelen nombrar materiales.
  if (/banner x|roll.?up|pop.?up|banner arana|banner en a|porta.?banner|stand publicitario|photocall|display|exhibidor|menudero|circulo led|pancarta|banderola|pendon|totem/.test(nameText)) return 'Displays y eventos';
  if (/rotulo|letrero|senal|placa|corporeo|acrilico|sustrato|alucobond|cintra|foamboard|corte|grabado/.test(nameText)) return 'Rótulos y materiales';
  if (/ropa y textiles|camiseta|polo|uniforme|sublim|\bdtf\b|body recien|almohad/.test(identityText)) return 'Textil';
  if (/imprenta|impresion|tarjeta|volante|papeleria|credencial|factura|carpeta|afiche|triptico|diptico|etiqueta|calendario|radiografia/.test(identityText)) return 'Imprenta';
  if (/promo|souvenir|jarro|taza|funda|bolso|mochila|regalo|llavero|mouse.?pad|tomatodo|gorra|boligrafo|lapiz ecologico|pin publicitario|porta taza|sello personalizado/.test(identityText)) return 'Promocionales';
  if (/gran formato|lona|vinil|gigantografia|microperforado|backlight|valla/.test(identityText)) return 'Gran formato';
  return 'Otros productos';
}

/** Maps storefront groups to service IDs that are published in the public quote configurator. */
export function getStorefrontServiceId(group: StorefrontProductGroup): StorefrontServiceId {
  const serviceByGroup: Record<StorefrontProductGroup, StorefrontServiceId> = {
    'Gran formato': 'gran-formato',
    'Rótulos y materiales': 'rotulos',
    'Imprenta': 'impresion',
    'Textil': 'textil',
    'Displays y eventos': 'eventos',
    'Promocionales': 'textil',
    'Otros productos': '',
  };
  return serviceByGroup[group];
}

export function getStorefrontProductSearchText(product: StorefrontProductRecord) {
  return [
    product.name,
    product.sku || product.id || '',
    product.description || '',
    product.category || '',
    ...(product.features || []),
  ].join(' ');
}

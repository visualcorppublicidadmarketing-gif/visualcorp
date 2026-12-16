export type POSSearchProduct = {
  id: string;
  name: string;
  sku?: string;
  family?: string;
  description?: string;
  unit?: string;
  image?: string;
  price?: number;
  confirmed?: boolean;
  published?: boolean;
  mode?: string;
  productKind?: string;
  productType?: string;
  customOptions?: { search_tags?: string[] };
};

const normalize = (value: unknown) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
const matchesToken = (text: string, token: string) => text.includes(token)
  || (token.length > 3 && token.endsWith('s') && text.includes(token.slice(0, -1)));
const workshopAliases: Record<string, string> = {
  vn: 'vinil',
  ec: 'lona economica',
  lc: 'lona campana',
  bl: 'backlight',
  tl: 'traslucida',
};
const isPOSServiceSearchProduct = (product: POSSearchProduct) => String(product.productKind || '').trim().toLocaleLowerCase('es') === 'service'
  || String(product.productType || '').trim().toLocaleLowerCase('es') === 'service';

export function shouldApplyPOSQuickFilters(query: string): boolean {
  return query.trim().length === 0;
}

export function selectPOSSearchProducts<T>(catalog: T[], contextProducts: T[], query: string): T[] {
  return query.trim().length > 0 ? catalog : contextProducts;
}

export function getPOSSearchResultLabel(product: POSSearchProduct): string {
  if (isPOSServiceSearchProduct(product)) return 'Servicio';
  return product.mode === 'area' ? 'Producto · m²' : 'Producto · und';
}

export function resolvePOSProductContext(product: POSSearchProduct): {
  catalogKind: 'product' | 'service';
  cartMode: 'area' | 'quantity';
} {
  return {
    catalogKind: isPOSServiceSearchProduct(product) ? 'service' : 'product',
    cartMode: product.mode === 'area' ? 'area' : 'quantity',
  };
}

function searchFields(product: POSSearchProduct, codesByProduct: Record<string, string[]>) {
  const sku = normalize(product.sku || product.id);
  const stockCodes = (codesByProduct[product.id] || []).map(normalize);
  const codeValues = [sku, ...stockCodes];
  const name = normalize(product.name);
  const combined = `${name} ${sku} ${normalize(product.family)} ${normalize(product.description)} ${normalize(Array.isArray(product.customOptions?.search_tags) ? product.customOptions.search_tags.join(' ') : '')} ${stockCodes.join(' ')}`;
  return { name, codeValues, combined };
}

export function buildPOSSearchIndex(products: POSSearchProduct[], codes: Record<string, string[]>) {
  return new Map(products.map(product => [product, searchFields(product, codes)]));
}

export function rankPOSProducts<T extends POSSearchProduct>(products: T[], query: string, codesByProduct: Record<string, string[]>, index?: ReturnType<typeof buildPOSSearchIndex>): T[] {
  const normalized = normalize(query);
  if (!normalized) return products;
  const rawTokens = normalized.split(/\s+/).filter(Boolean);
  const expandedTokens = rawTokens.flatMap((token) => (workshopAliases[token] || token).split(/\s+/));
  const expandedQuery = expandedTokens.join(' ');
  return products.map((product) => {
    const { name, codeValues, combined } = index?.get(product) ?? searchFields(product, codesByProduct);
    const matchesQuery = rawTokens.every((token) => {
      const alias = workshopAliases[token];
      if (!alias) return matchesToken(combined, token);
      const expandedAlias = alias.split(/\s+/);
      return expandedAlias.every((word) => matchesToken(combined, word))
        || codeValues.some((code) => matchesToken(code, token));
    });
    if (!matchesQuery) return null;
    const exactCode = codeValues.includes(normalized);
    const codeStarts = codeValues.some((code) => code.startsWith(normalized));
    const nameMatches = expandedTokens.every((token) => matchesToken(name, token));
    const score = exactCode ? 0 : codeStarts ? 1 : name === expandedQuery ? 2 : name.startsWith(expandedQuery) ? 3 : nameMatches ? 4 : 5;
    return { product, score };
  }).filter((entry): entry is { product: T; score: number } => entry !== null)
    .sort((a, b) => a.score - b.score || a.product.name.localeCompare(b.product.name, 'es'))
    .map((entry) => entry.product);
}

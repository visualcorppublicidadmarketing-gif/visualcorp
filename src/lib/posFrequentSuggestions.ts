export type POSFrequentSuggestion = {
  productId: string;
  name: string;
  sku: string;
  salesCount: number;
};

export function computePOSFrequentProducts(input: {
  sales: readonly Record<string, any>[];
  catalogProducts: readonly Record<string, any>[];
  branchId: string;
  favoriteIds: readonly string[];
  limit?: number;
}): POSFrequentSuggestion[] {
  const limit = Math.max(1, Math.min(8, input.limit ?? 4));
  const favSet = new Set(input.favoriteIds.map((id) => String(id)));
  const productMap = new Map<string, Record<string, any>>();
  for (const product of input.catalogProducts) {
    if (product?.id && product.active !== false && (product.confirmed || product.published)) {
      productMap.set(String(product.id), product);
    }
  }

  const counts = new Map<string, number>();
  for (const sale of input.sales) {
    if (input.branchId && sale.branch_id && String(sale.branch_id) !== input.branchId) continue;
    const status = String(sale.status || '').toLowerCase();
    if (status === 'void' || status === 'cancelled' || status === 'canceled') continue;
    const lines = Array.isArray(sale.lines) ? sale.lines : Array.isArray(sale.sale_lines) ? sale.sale_lines : [];
    for (const line of lines) {
      const pid = String(line.catalog_product_id || line.productId || '').trim();
      if (!pid || favSet.has(pid) || !productMap.has(pid)) continue;
      counts.set(pid, (counts.get(pid) || 0) + 1);
    }
  }

  return [...counts.entries()]
    .map(([productId, salesCount]) => {
      const product = productMap.get(productId)!;
      return {
        productId,
        name: String(product.name || 'Producto'),
        sku: String(product.sku || ''),
        salesCount,
      };
    })
    .sort((a, b) => b.salesCount - a.salesCount || a.name.localeCompare(b.name, 'es'))
    .slice(0, limit);
}

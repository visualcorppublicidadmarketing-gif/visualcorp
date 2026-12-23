import { prepareSmartReorder } from '../pages/operations/operationsWorkflowHelpers.ts';
import { calculatePOSLine } from './posPricing.ts';

export type POSRepeatOrderLineResult = {
  catalogProductId: string;
  name: string;
  available: boolean;
  quantity: number;
  mode: 'quantity' | 'area';
  widthCm?: number | null;
  heightCm?: number | null;
  originalUnitPrice: number;
  currentUnitPrice: number | null;
  priceChanged: boolean;
  requiresReview: boolean;
  reason?: string;
};

export type POSRepeatOrderDraft = {
  sourceOrderCode: string;
  items: POSRepeatOrderLineResult[];
  availableCount: number;
  unavailableCount: number;
  requiresReview: boolean;
  excludedNotice: string;
};

export function buildPOSRepeatOrderDraft(
  saleLines: readonly Record<string, any>[],
  catalogProducts: readonly Record<string, any>[],
  orderCode: string,
): POSRepeatOrderDraft {
  const items: POSRepeatOrderLineResult[] = saleLines.map((line) => {
    const catalogProductId = String(line.catalog_product_id || line.productId || '').trim();
    const product = catalogProducts.find((candidate) => String(candidate?.id || '') === catalogProductId);
    const quantity = Math.max(1, Math.round(Number(line.quantity) || 1));
    const originalUnitPrice = Math.max(0, Number(line.unit_price ?? line.unitPrice) || 0);
    const name = String(line.description_snapshot || line.name || product?.name || 'Artículo anterior');
    const mode: 'quantity' | 'area' = line.mode === 'area' || (Number(line.widthCm) > 0 && Number(line.heightCm) > 0)
      ? 'area'
      : 'quantity';

    if (!product || product.active === false || (product.confirmed === false && product.published !== true)) {
      return {
        catalogProductId,
        name,
        available: false,
        quantity,
        mode,
        widthCm: line.widthCm ?? null,
        heightCm: line.heightCm ?? null,
        originalUnitPrice,
        currentUnitPrice: null,
        priceChanged: false,
        requiresReview: true,
        reason: 'Producto no disponible actualmente en el catálogo.',
      };
    }

    const calc = calculatePOSLine({
      product,
      mode,
      quantity,
      widthCm: Number(line.widthCm) || undefined,
      heightCm: Number(line.heightCm) || undefined,
      tier: 'pvp',
    });

    if (!calc) {
      return {
        catalogProductId,
        name: String(product.name || name),
        available: false,
        quantity,
        mode,
        widthCm: line.widthCm ?? null,
        heightCm: line.heightCm ?? null,
        originalUnitPrice,
        currentUnitPrice: null,
        priceChanged: false,
        requiresReview: true,
        reason: 'Requiere recalcular medida o confirmar tarifa vigente.',
      };
    }

    const reorder = prepareSmartReorder({
      originalOrderCode: orderCode,
      specs: {
        mode,
        widthCm: line.widthCm ?? null,
        heightCm: line.heightCm ?? null,
      },
      originalUnitPriceCents: Math.round(originalUnitPrice * 100),
      currentUnitPriceCents: Math.round(calc.baseUnitPrice * 100),
      quantity,
    });

    return {
      catalogProductId,
      name: String(product.name || name),
      available: true,
      quantity: reorder.quantity,
      mode,
      widthCm: line.widthCm ?? null,
      heightCm: line.heightCm ?? null,
      originalUnitPrice,
      currentUnitPrice: calc.baseUnitPrice,
      priceChanged: reorder.priceChanged,
      requiresReview: reorder.requiresReview,
      ...(reorder.priceChanged ? { reason: 'La tarifa actual difiere de la compra anterior.' } : {}),
    };
  });

  const availableCount = items.filter((item) => item.available).length;
  const unavailableCount = items.length - availableCount;

  return {
    sourceOrderCode: orderCode,
    items,
    availableCount,
    unavailableCount,
    requiresReview: items.some((item) => item.requiresReview),
    excludedNotice: 'No copia pagos, documentos fiscales ni archivos de arte anteriores.',
  };
}

import { snapshotCommercialFinishing } from './commercialFinishing.ts';
import { resolveAutoOptionChoice } from './commercialHandoff.ts';
import { calculatePOSLine } from './posPricing.ts';

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function normalizePOSRequestDimensionCm(item: any, dimension: 'width' | 'height'): number {
  const explicitCm = item?.[`${dimension}Cm`];
  const hasExplicitCm = explicitCm !== undefined && explicitCm !== null && explicitCm !== '';
  const raw = Number(hasExplicitCm ? explicitCm : item?.[dimension]);
  if (!Number.isFinite(raw) || raw <= 0) return 100;
  const centimeters = !hasExplicitCm && String(item?.measurementUnit || 'cm').trim().toLowerCase() === 'm'
    ? raw * 100
    : raw;
  return Math.max(1, centimeters);
}

export function preparePOSPublicRequestLines(request: any, catalog: any[], calculatorSettings: any) {
  const quoteRequest = request?.quote_data?.request || request?.quote_data || null;
  const rawItems = Array.isArray(quoteRequest?.items) && quoteRequest.items.length > 0
    ? quoteRequest.items
    : quoteRequest && (quoteRequest.productName || quoteRequest.productId || quoteRequest.widthCm || quoteRequest.heightCm || quoteRequest.width || quoteRequest.height)
      ? [quoteRequest]
      : [];

  const cartLines = rawItems.map((item: any) => {
    const matched = catalog.find((product: any) =>
      (item.productId && (product.source_key === item.productId || product.id === item.productId))
      || (item.productName && String(product.name || '').toLowerCase().trim() === String(item.productName || '').toLowerCase().trim()),
    );
    const quantity = Math.max(1, Math.floor(Number(item.quantity || item.piece_quantity) || 1));
    const widthCm = normalizePOSRequestDimensionCm(item, 'width');
    const heightCm = normalizePOSRequestDimensionCm(item, 'height');
    const isArea = matched
      ? matched.mode === 'area'
      : item.pricingMode === 'area' || Boolean(item.widthCm || item.heightCm || item.width || item.height);
    const optionChoice = resolveAutoOptionChoice(matched, String(item.option || ''));
    const calculation = matched ? calculatePOSLine({
      product: matched,
      mode: isArea ? 'area' : 'quantity',
      quantity,
      widthCm: isArea ? widthCm : undefined,
      heightCm: isArea ? heightCm : undefined,
      tier: 'pvp',
      optionChoice,
    }) : null;
    const unitPrice = calculation ? calculation.unitPrice : Math.max(0, Number(item.unitPrice || item.customUnitPrice) || 0);
    const billingQuantity = calculation
      ? calculation.billedQuantity
      : isArea
        ? Math.round(((widthCm * heightCm) / 10000) * quantity * 10000) / 10000
        : quantity;
    const lineTotal = calculation ? calculation.total : roundMoney(billingQuantity * unitPrice);

    return {
      key: globalThis.crypto?.randomUUID?.() || `req-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      productId: matched?.id || '',
      sku: matched?.sku || 'SOLICITUD',
      name: matched?.name || String(item.productName || item.name || request?.service || 'Artículo solicitado'),
      family: matched?.family || 'Solicitud web',
      image: matched?.image || '',
      inventoryVariantId: '',
      mode: isArea ? 'area' : 'quantity',
      quantity,
      billingQuantity,
      unit: isArea ? 'm²' : matched?.unit || 'unidad',
      unitPrice,
      baseUnitPrice: calculation ? calculation.baseUnitPrice : unitPrice,
      total: lineTotal,
      finishing: snapshotCommercialFinishing(item.finishing, quantity, calculatorSettings || {}),
      widthCm: isArea ? widthCm : null,
      heightCm: isArea ? heightCm : null,
      areaPerPiece: calculation ? calculation.areaPerPiece : null,
      areaTotal: calculation ? calculation.areaTotal : null,
      pricingTier: 'pvp',
      pricingTierLabel: 'Normal',
      optionChoice: String(item.option || ''),
      customUnitPriceApplied: !calculation,
      description: String(item.description || item.productName || request?.service || 'Solicitud web'),
    };
  }).filter((line: any) => line.total > 0 || line.productId);

  return { rawItems, cartLines, unimportedCount: Math.max(0, rawItems.length - cartLines.length) };
}

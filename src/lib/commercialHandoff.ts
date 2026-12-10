import { sanitizeCommercialFinishing, type CommercialFinishingValue } from './commercialFinishing.ts';

export const COMMERCIAL_HANDOFF_STORAGE_KEY = 'visualcorp:commercial-handoff:v1';
export const COMMERCIAL_HANDOFF_TTL_MS = 15 * 60 * 1000;

export type CommercialHandoffTarget = 'quote' | 'pos';

export type CommercialHandoffPayload = {
  target: CommercialHandoffTarget;
  productId: string;
  mode: 'area' | 'quantity';
  widthCm?: number;
  heightCm?: number;
  quantity: number;
  priceTier: string;
  optionChoice?: string;
  finishing?: CommercialFinishingValue;
  discountPercent?: number;
  applyIva?: boolean;
  createdAt: number;
};

export function resolveConfiguredTaxRate(settings?: Record<string, any> | null, fallback = 15): number {
  const safeFallback = Number.isFinite(Number(fallback)) ? Math.min(100, Math.max(0, Number(fallback))) : 15;
  if (!settings || typeof settings !== 'object') return safeFallback;
  const raw = settings.ivaPercent ?? settings.iva_percent ?? settings.taxRate ?? settings.tax_rate;
  if (raw === '' || raw === null || raw === undefined) return safeFallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) return safeFallback;
  return parsed;
}

export function resolveDepositPercent(raw: string | number | null | undefined, fallback = 50): number {
  const safeFallback = Number.isFinite(Number(fallback)) ? Math.min(100, Math.max(0, Number(fallback))) : 50;
  if (raw === '' || raw === null || raw === undefined) return safeFallback;
  const parsed = Number(String(raw).trim());
  if (!Number.isFinite(parsed)) return safeFallback;
  return Math.min(100, Math.max(0, parsed));
}

export function isServiceLikeCatalogProduct(product: any): boolean {
  if (!product || typeof product !== 'object') return false;
  const kind = String(product.productKind ?? product.kind ?? '').trim().toLowerCase();
  const type = String(product.productType ?? product.type ?? '').trim().toLowerCase();
  return kind === 'service' || type === 'service' || product.category === 'Servicios';
}

export function resolveAutoOptionChoice(product: any, currentChoice = ''): string {
  const rawOptions = Array.isArray(product?.optionPrices) ? product.optionPrices : [];
  const isService = isServiceLikeCatalogProduct(product);
  const options = rawOptions.filter(
    (option: any) => option && typeof option.label === 'string' && (!isService || option.label !== 'Cambio adicional'),
  );
  if (!options.length) return '';
  const trimmed = String(currentChoice || '').trim();
  if (trimmed && options.some((option: any) => option.label === trimmed)) {
    return trimmed;
  }
  const requiresExplicitOption = Boolean(product?.customOptions?.quantity_pricing) || isService;
  return requiresExplicitOption ? String(options[0].label || '') : '';
}

export function saveCommercialHandoff(
  payload: Omit<CommercialHandoffPayload, 'createdAt'>,
  storage?: Pick<Storage, 'setItem'> | null,
): boolean {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
  if (!targetStorage || !payload.productId) return false;
  const normalized: CommercialHandoffPayload = {
    target: payload.target,
    productId: String(payload.productId),
    mode: payload.mode === 'area' ? 'area' : 'quantity',
    ...(payload.mode === 'area'
      ? {
          widthCm: Math.max(1, Number(payload.widthCm) || 100),
          heightCm: Math.max(1, Number(payload.heightCm) || 100),
        }
      : {}),
    quantity: Math.max(1, Math.floor(Number(payload.quantity) || 1)),
    priceTier: String(payload.priceTier || 'pvp'),
    ...(payload.optionChoice ? { optionChoice: String(payload.optionChoice) } : {}),
    ...(payload.finishing ? { finishing: sanitizeCommercialFinishing(payload.finishing) } : {}),
    ...(Number.isFinite(Number(payload.discountPercent))
      ? { discountPercent: Math.min(40, Math.max(0, Number(payload.discountPercent))) }
      : {}),
    ...(typeof payload.applyIva === 'boolean' ? { applyIva: payload.applyIva } : {}),
    createdAt: Date.now(),
  };
  try {
    targetStorage.setItem(COMMERCIAL_HANDOFF_STORAGE_KEY, JSON.stringify(normalized));
    return true;
  } catch {
    return false;
  }
}

export function consumeCommercialHandoff(
  expectedTarget: CommercialHandoffTarget,
  maxAgeMs = COMMERCIAL_HANDOFF_TTL_MS,
  storage?: Pick<Storage, 'getItem' | 'removeItem'> | null,
): CommercialHandoffPayload | null {
  const targetStorage = storage ?? (typeof window !== 'undefined' ? window.sessionStorage : null);
  if (!targetStorage) return null;
  try {
    const raw = targetStorage.getItem(COMMERCIAL_HANDOFF_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || parsed.target !== expectedTarget || !parsed.productId) {
      return null;
    }
    const createdAt = Number(parsed.createdAt) || 0;
    targetStorage.removeItem(COMMERCIAL_HANDOFF_STORAGE_KEY);
    if (createdAt <= 0 || Date.now() - createdAt > maxAgeMs) {
      return null;
    }
    return {
      target: expectedTarget,
      productId: String(parsed.productId),
      mode: parsed.mode === 'area' ? 'area' : 'quantity',
      ...(parsed.widthCm ? { widthCm: Math.max(1, Number(parsed.widthCm) || 100) } : {}),
      ...(parsed.heightCm ? { heightCm: Math.max(1, Number(parsed.heightCm) || 100) } : {}),
      quantity: Math.max(1, Math.floor(Number(parsed.quantity) || 1)),
      priceTier: String(parsed.priceTier || 'pvp'),
      ...(parsed.optionChoice ? { optionChoice: String(parsed.optionChoice) } : {}),
      ...(parsed.finishing ? { finishing: sanitizeCommercialFinishing(parsed.finishing) } : {}),
      ...(Number.isFinite(Number(parsed.discountPercent))
        ? { discountPercent: Math.min(40, Math.max(0, Number(parsed.discountPercent))) }
        : {}),
      ...(typeof parsed.applyIva === 'boolean' ? { applyIva: parsed.applyIva } : {}),
      createdAt,
    };
  } catch {
    return null;
  }
}

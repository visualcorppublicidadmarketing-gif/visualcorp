import { calculatePOSLine, type POSPriceTier } from './posPricing.ts';

export type POSWorkTemplate = {
  id: string;
  name: string;
  productId: string;
  mode: 'quantity' | 'area';
  quantity: number;
  widthCm?: number | null;
  heightCm?: number | null;
  tier: POSPriceTier;
  optionChoice?: string;
  finishing?: Record<string, unknown>;
  updatedAt: string;
};

const STORAGE_PREFIX = 'vc_pos_work_templates_v1:';
const MAX_TEMPLATES = 20;

const sanitizeTemplate = (raw: any): POSWorkTemplate | null => {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const name = String(raw.name || '').trim().slice(0, 60);
  const productId = String(raw.productId || '').trim();
  if (!id || !name || !productId) return null;

  const mode: 'quantity' | 'area' = raw.mode === 'area' ? 'area' : 'quantity';
  const quantity = Math.max(1, Math.round(Number(raw.quantity) || 1));
  const tier: POSPriceTier = raw.tier === 'instalacion' || raw.tier === 'corporativo' ? raw.tier : 'pvp';
  const widthCm = mode === 'area' && Number(raw.widthCm) > 0 ? Number(raw.widthCm) : null;
  const heightCm = mode === 'area' && Number(raw.heightCm) > 0 ? Number(raw.heightCm) : null;
  const optionChoice = typeof raw.optionChoice === 'string' ? raw.optionChoice.trim().slice(0, 80) : '';
  const finishing = raw.finishing && typeof raw.finishing === 'object' ? { ...raw.finishing } : undefined;

  // Intentionally omit customer, payments, permissions, and historical prices.
  return {
    id,
    name,
    productId,
    mode,
    quantity,
    widthCm,
    heightCm,
    tier,
    optionChoice,
    finishing,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
  };
};

export function loadPOSWorkTemplates(scopeKey: string, storage?: Storage | null): POSWorkTemplate[] {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!store || !scopeKey) return [];
  try {
    const raw = store.getItem(`${STORAGE_PREFIX}${scopeKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeTemplate).filter((item): item is POSWorkTemplate => Boolean(item)).slice(0, MAX_TEMPLATES);
  } catch {
    return [];
  }
}

export function savePOSWorkTemplate(
  scopeKey: string,
  template: Omit<POSWorkTemplate, 'updatedAt'> & { updatedAt?: string },
  storage?: Storage | null,
): POSWorkTemplate[] {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  const clean = sanitizeTemplate({ ...template, updatedAt: template.updatedAt || new Date().toISOString() });
  if (!clean) return loadPOSWorkTemplates(scopeKey, store);
  const current = loadPOSWorkTemplates(scopeKey, store).filter((item) => item.id !== clean.id);
  const next = [clean, ...current].slice(0, MAX_TEMPLATES);
  if (store && scopeKey) {
    try {
      store.setItem(`${STORAGE_PREFIX}${scopeKey}`, JSON.stringify(next));
    } catch {
      // Storage unavailable or full; return computed list without crashing POS.
    }
  }
  return next;
}

export function deletePOSWorkTemplate(scopeKey: string, templateId: string, storage?: Storage | null): POSWorkTemplate[] {
  const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  const next = loadPOSWorkTemplates(scopeKey, store).filter((item) => item.id !== templateId);
  if (store && scopeKey) {
    try {
      if (next.length) store.setItem(`${STORAGE_PREFIX}${scopeKey}`, JSON.stringify(next));
      else store.removeItem(`${STORAGE_PREFIX}${scopeKey}`);
    } catch {
      // Ignore storage error cleanly.
    }
  }
  return next;
}

export type ResolvedPOSWorkTemplate =
  | { status: 'ready'; template: POSWorkTemplate; product: Record<string, any>; calculation: NonNullable<ReturnType<typeof calculatePOSLine>> }
  | { status: 'missing_product'; template: POSWorkTemplate; reason: string }
  | { status: 'price_unavailable'; template: POSWorkTemplate; product: Record<string, any>; reason: string };

export function resolvePOSWorkTemplate(
  template: POSWorkTemplate,
  catalogProducts: readonly Record<string, any>[],
): ResolvedPOSWorkTemplate {
  const product = catalogProducts.find((item) => String(item?.id || '') === template.productId);
  if (!product || (product.active === false) || (product.confirmed === false && product.published !== true)) {
    return {
      status: 'missing_product',
      template,
      reason: 'El producto de esta plantilla ya no está activo en el catálogo.',
    };
  }

  const calculation = calculatePOSLine({
    product,
    mode: template.mode,
    quantity: template.quantity,
    widthCm: template.widthCm ?? undefined,
    heightCm: template.heightCm ?? undefined,
    tier: template.tier,
    optionChoice: template.optionChoice || '',
  });

  if (!calculation) {
    return {
      status: 'price_unavailable',
      template,
      product,
      reason: 'La tarifa actual requiere revisión antes de agregar al pedido.',
    };
  }

  return { status: 'ready', template, product, calculation };
}

export function buildRecoverableQuoteLink(input: {
  baseUrl: string;
  quoteCode: string;
  token: string;
  expiresAtIso: string;
}): string {
  const url = new URL('/cotizador', input.baseUrl);
  url.searchParams.set('resume', input.quoteCode);
  url.searchParams.set('token', input.token);
  url.searchParams.set('exp', input.expiresAtIso);
  return url.toString();
}

export function parseRecoverableQuoteToken(
  search: string,
  nowIso?: string,
): { valid: boolean; expired: boolean; quoteCode: string | null; token: string | null } {
  const params = new URLSearchParams(search);
  const quoteCode = params.get('resume')?.trim() || null;
  const token = params.get('token')?.trim() || null;
  const exp = params.get('exp')?.trim() || null;
  if (!quoteCode || !token || token.length < 8) {
    return { valid: false, expired: false, quoteCode: null, token: null };
  }
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  const expMs = exp ? Date.parse(exp) : NaN;
  const expired = Number.isFinite(expMs) && nowMs > expMs;
  return { valid: !expired, expired, quoteCode, token };
}

export function buildPublicOrderTrackingSummary(order: Record<string, any>): {
  code: string;
  publicStage: string;
  estimatedDelivery: string | null;
  milestones: Array<{ label: string; done: boolean }>;
} {
  // Strictly exclude internal costs, margins, staff notes, and private contact details.
  const rawStage = String(order.public_stage || order.stage || 'received').toLowerCase();
  const orderStages = ['received', 'design', 'production', 'ready', 'delivered'];
  const activeIdx = Math.max(0, orderStages.indexOf(rawStage));
  const labels = ['Recibido', 'Diseño', 'Producción', 'Listo para entrega', 'Entregado'];

  return {
    code: String(order.sale_code || order.code || 'Pedido'),
    publicStage: labels[activeIdx],
    estimatedDelivery: order.delivery_at || order.estimated_delivery || null,
    milestones: labels.map((label, idx) => ({ label, done: idx <= activeIdx })),
  };
}

export function comparePublicProducts(
  products: ReadonlyArray<{ id: string; name: string; material?: string; sizeRange?: string; finishes?: string[]; referencePrice?: number | null }>,
) {
  return products.slice(0, 4).map((product) => ({
    id: product.id,
    name: product.name,
    material: product.material || 'Consultar',
    sizeRange: product.sizeRange || 'Personalizable',
    finishes: product.finishes?.length ? product.finishes.join(', ') : 'Estándar',
    referencePrice: product.referencePrice != null && Number.isFinite(product.referencePrice) ? product.referencePrice : null,
  }));
}

export function analyzeQuoteFunnelDropoff(
  steps: ReadonlyArray<{ step: string; users: number }>,
): {
  steps: Array<{ step: string; users: number; retentionFromPreviousPct: number; dropoffCount: number }>;
  biggestDropoffStep: string | null;
} {
  const analyzed = steps.map((item, idx) => {
    const prev = idx === 0 ? item.users : steps[idx - 1].users;
    const dropoffCount = Math.max(0, prev - item.users);
    const retentionFromPreviousPct = prev > 0 ? Math.round((item.users / prev) * 1000) / 10 : 100;
    return { ...item, retentionFromPreviousPct, dropoffCount };
  });

  const biggest = analyzed.slice(1).sort((a, b) => b.dropoffCount - a.dropoffCount)[0];
  return {
    steps: analyzed,
    biggestDropoffStep: biggest && biggest.dropoffCount > 0 ? biggest.step : null,
  };
}

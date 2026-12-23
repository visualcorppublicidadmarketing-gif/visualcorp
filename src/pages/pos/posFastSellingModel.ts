export type ParsedWhatsAppOrder = {
  quantity: number;
  productKeyword: string;
  widthCm: number | null;
  heightCm: number | null;
  finishes: string[];
  missingFields: string[];
  rawText: string;
};

const PRODUCT_KEYWORDS = [
  'lona',
  'lonas',
  'banner',
  'banners',
  'vinil',
  'vinilo',
  'adhesivo',
  'tarjeta',
  'tarjetas',
  'credencial',
  'credenciales',
  'volante',
  'volantes',
  'camiseta',
  'camisetas',
  'rotulo',
  'rótulo',
  'rotulos',
  'rótulos',
  'letrero',
  'letreros',
  'sticker',
  'stickers',
];

const FINISH_KEYWORDS = [
  'ojales',
  'laminado',
  'tubo',
  'tubos',
  'instalacion',
  'instalación',
  'diseño',
  'diseno',
  'corte',
  'troquelado',
  'dobladillo',
];

export function parseWhatsAppOrderText(rawText: string): ParsedWhatsAppOrder {
  const clean = String(rawText || '').trim();
  const normalized = clean.toLowerCase();

  // Quantity: first integer before a product word or at start of message
  const qtyMatch = normalized.match(/\b(\d{1,5})\s*(?:x\s+)?(?:unidades?|pzas?|piezas?|[a-záéíóúñ]+)/i);
  const quantity = qtyMatch ? Math.max(1, Number(qtyMatch[1])) : 1;

  // Product keyword
  const productKeyword = PRODUCT_KEYWORDS.find((kw) => normalized.includes(kw)) || '';

  // Dimensions: e.g. "2 x 1 m", "2.5x1.2m", "80 x 50 cm"
  let widthCm: number | null = null;
  let heightCm: number | null = null;
  const dimMatch = normalized.match(/(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(cm|m|mts?|metros?)?\b/i);
  if (dimMatch) {
    const rawW = Number(dimMatch[1].replace(',', '.'));
    const rawH = Number(dimMatch[2].replace(',', '.'));
    const unit = (dimMatch[3] || '').toLowerCase();
    const factor = unit === 'cm' ? 1 : unit === 'm' || unit.startsWith('mt') || unit.startsWith('metro') ? 100 : (rawW <= 20 && rawH <= 20 ? 100 : 1);
    if (Number.isFinite(rawW) && rawW > 0 && Number.isFinite(rawH) && rawH > 0) {
      widthCm = Math.round(rawW * factor);
      heightCm = Math.round(rawH * factor);
    }
  }

  const finishes = [...new Set(
    FINISH_KEYWORDS
      .filter((kw) => normalized.includes(kw))
      .map((kw) => kw === 'instalacion' ? 'instalación' : kw === 'diseno' ? 'diseño' : kw),
  )];

  const missingFields: string[] = [];
  if (!productKeyword) missingFields.push('Producto');
  if (['lona', 'lonas', 'banner', 'banners', 'vinil', 'vinilo', 'rotulo', 'rótulo', 'letrero'].includes(productKeyword) && (!widthCm || !heightCm)) {
    missingFields.push('Medidas');
  }

  return {
    quantity,
    productKeyword,
    widthCm,
    heightCm,
    finishes,
    missingFields,
    rawText: clean,
  };
}

export type ComplementarySuggestion = {
  id: string;
  label: string;
  searchQuery: string;
  reason: string;
};

export function suggestComplementaryServices(params: {
  productName: string;
  alreadyHasInstall?: boolean;
}): ComplementarySuggestion[] {
  const lower = String(params.productName || '').toLowerCase();
  const suggestions: ComplementarySuggestion[] = [];

  if (lower.includes('lona') || lower.includes('banner')) {
    suggestions.push({ id: 'ojales', label: 'Ojales / acabado', searchQuery: 'ojales', reason: 'Facilita sujeción' });
    suggestions.push({ id: 'estructura', label: 'Estructura / tubo', searchQuery: 'estructura', reason: 'Soporte listo para instalar' });
    if (!params.alreadyHasInstall) {
      suggestions.push({ id: 'instalacion', label: 'Servicio de instalación', searchQuery: 'instalacion', reason: 'Entrega instalada' });
    }
  } else if (lower.includes('vinil') || lower.includes('adhesivo')) {
    suggestions.push({ id: 'laminado', label: 'Laminado protector', searchQuery: 'laminado', reason: 'Mayor durabilidad exterior' });
    if (!params.alreadyHasInstall) {
      suggestions.push({ id: 'instalacion', label: 'Instalación de vinil', searchQuery: 'instalacion', reason: 'Acabado sin burbujas' });
    }
  } else if (lower.includes('tarjeta') || lower.includes('volante') || lower.includes('credencial')) {
    suggestions.push({ id: 'diseno', label: 'Servicio de diseño', searchQuery: 'diseno', reason: 'Ajuste de arte listo para imprenta' });
    suggestions.push({ id: 'laminado', label: 'Laminado', searchQuery: 'laminado', reason: 'Mejor presentación' });
  }

  return suggestions.slice(0, 3);
}

export type RecentQuoteLite = {
  id: string;
  quoteCode: string;
  customerId: string;
  createdAt: string;
  summaryText: string;
  totalCents: number;
};

export function detectSimilarRecentQuotes(params: {
  customerId: string;
  productKeyword: string;
  recentQuotes: RecentQuoteLite[];
  today: string;
  windowDays?: number;
}): RecentQuoteLite[] {
  if (!params.customerId || !params.productKeyword.trim()) return [];
  const windowDays = params.windowDays ?? 14;
  const kw = params.productKeyword.trim().toLowerCase();
  const todayMs = Date.parse(`${params.today.slice(0, 10)}T12:00:00Z`);

  return params.recentQuotes.filter((q) => {
    if (q.customerId !== params.customerId) return false;
    const qMs = Date.parse(`${q.createdAt.slice(0, 10)}T12:00:00Z`);
    if (!Number.isFinite(qMs)) return false;
    const diffDays = (todayMs - qMs) / 86_400_000;
    if (diffDays < 0 || diffDays > windowDays) return false;
    return q.summaryText.toLowerCase().includes(kw);
  });
}

export function getGuidedProductQuestions(productKeyword: string): string[] {
  const kw = String(productKeyword || '').toLowerCase();
  if (kw.includes('lona') || kw.includes('banner')) {
    return ['Medidas finales (ancho × alto)', 'Tipo de acabado (ojales, tubo o bastidor)', 'Uso interior o exterior', 'Fecha requerida'];
  }
  if (kw.includes('vinil')) {
    return ['Superficie donde se instalará', 'Medidas finales', 'Requiere laminado protector', 'Incluye instalación'];
  }
  if (kw.includes('credencial')) {
    return ['Cantidad total', 'Lleva datos variables (Excel / QR / fotos)', 'Requiere porta credencial o cinta'];
  }
  return ['Cantidad requerida', 'Especificaciones o medidas', 'Arte listo o requiere diseño'];
}

export function normalizePurchaseOrderMeta(input: {
  poNumber?: string;
  paymentTerms?: string;
  referenceDoc?: string;
}): { poNumber: string; paymentTerms: string; referenceDoc: string; hasPo: boolean } {
  const poNumber = String(input.poNumber || '').trim().toUpperCase().slice(0, 60);
  const paymentTerms = String(input.paymentTerms || '').trim().slice(0, 120);
  const referenceDoc = String(input.referenceDoc || '').trim().slice(0, 120);
  return {
    poNumber,
    paymentTerms,
    referenceDoc,
    hasPo: Boolean(poNumber || referenceDoc),
  };
}

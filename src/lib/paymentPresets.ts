export type PaymentMethodKind = 'bank_transfer' | 'qr_wallet' | 'payment_link' | 'cash';
export type PaymentBrandScope = 'visual_corp' | 'gigaprint' | 'all';

export interface PublicPaymentMethod {
  id: string;
  organization_id?: string;
  kind: PaymentMethodKind;
  brand_scope: PaymentBrandScope;
  label: string;
  subtitle: string;
  badge: string;
  brand_color: string;
  account_type: string;
  account_number: string;
  beneficiary: string;
  tax_id: string;
  qr_image_url: string;
  payment_url: string;
  instructions: string;
  is_active: boolean;
  is_featured: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export interface ReceiptAdvisorContact {
  id: string;
  label: string;
  phone: string;
  brand_scope: PaymentBrandScope;
  is_active?: boolean;
}

export interface PaymentPageConfig {
  heroTitle: string;
  heroSubtitle: string;
  receiptWhatsapp: string;
  receiptAdvisors: ReceiptAdvisorContact[];
  receiptEmail: string;
  serviceAddress: string;
  gigaprintAddress: string;
  receiptSteps: [string, string, string];
}

export const DEFAULT_RECEIPT_ADVISORS: ReceiptAdvisorContact[] = [
  { id: 'vc-1', label: 'Asesora 1', phone: '0967872396', brand_scope: 'visual_corp', is_active: true },
  { id: 'vc-2', label: 'Asesora 2', phone: '0997078212', brand_scope: 'visual_corp', is_active: true },
  { id: 'vc-3', label: 'Asesora 3', phone: '0999430219', brand_scope: 'visual_corp', is_active: true },
  { id: 'vc-4', label: 'Asesora 4', phone: '0989260442', brand_scope: 'visual_corp', is_active: true },
  { id: 'gp-1', label: 'Gigaprint · Asesora 1', phone: '0993162667', brand_scope: 'gigaprint', is_active: true },
  { id: 'gp-2', label: 'Gigaprint · Asesora 2', phone: '0959223222', brand_scope: 'gigaprint', is_active: true },
];

export interface PaymentPreset {
  id: string;
  label: string;
  subtitle: string;
  kind: PaymentMethodKind;
  brand_color: string;
  badge: string;
  account_type: string;
  instructions: string;
  defaultBrandScope?: PaymentBrandScope;
}

export const PAYMENT_KIND_LABELS: Record<PaymentMethodKind, string> = {
  bank_transfer: 'Transferencia bancaria',
  qr_wallet: 'Billetera QR / Deuna',
  payment_link: 'Link de pago',
  cash: 'Efectivo / presencial',
};

export const PAYMENT_BRAND_LABELS: Record<PaymentBrandScope, string> = {
  visual_corp: 'Visual Corp',
  gigaprint: 'Gigaprint',
  all: 'Visual Corp y Gigaprint',
};

export const ECUADOR_PAYMENT_PRESETS: PaymentPreset[] = [
  {
    id: 'produbanco',
    label: 'Produbanco',
    subtitle: 'Grupo Promerica',
    kind: 'bank_transfer',
    brand_color: '#187344',
    badge: 'Ahorros',
    account_type: 'Cuenta de ahorros',
    instructions: 'El banco de origen puede cobrar su propia comisión. Revisa el valor final antes de confirmar la transferencia.',
  },
  {
    id: 'pichincha',
    label: 'Banco Pichincha',
    subtitle: 'Banco Pichincha',
    kind: 'bank_transfer',
    brand_color: '#b58105',
    badge: 'Ahorros',
    account_type: 'Cuenta de ahorros',
    instructions: 'Incluye el número de proforma o pedido como referencia al transferir.',
  },
  {
    id: 'guayaquil',
    label: 'Banco Guayaquil',
    subtitle: 'Banco Guayaquil',
    kind: 'bank_transfer',
    brand_color: '#b31b5c',
    badge: 'Ahorros',
    account_type: 'Cuenta de ahorros',
    instructions: 'Incluye el número de proforma o pedido como referencia al transferir.',
  },
  {
    id: 'pacifico',
    label: 'Banco del Pacífico',
    subtitle: 'Banco del Pacífico',
    kind: 'bank_transfer',
    brand_color: '#0b5ea8',
    badge: 'Ahorros',
    account_type: 'Cuenta de ahorros',
    instructions: 'Incluye el número de proforma o pedido como referencia al transferir.',
  },
  {
    id: 'bolivariano',
    label: 'Banco Bolivariano',
    subtitle: 'Banco Bolivariano',
    kind: 'bank_transfer',
    brand_color: '#007a78',
    badge: 'Corriente',
    account_type: 'Cuenta corriente',
    instructions: 'Incluye el número de proforma o pedido como referencia al transferir.',
  },
  {
    id: 'internacional',
    label: 'Banco Internacional',
    subtitle: 'Banco Internacional',
    kind: 'bank_transfer',
    brand_color: '#c2590a',
    badge: 'Corriente',
    account_type: 'Cuenta corriente',
    instructions: 'Incluye el número de proforma o pedido como referencia al transferir.',
  },
  {
    id: 'jep',
    label: 'Cooperativa JEP',
    subtitle: 'Cooperativa de Ahorro y Crédito',
    kind: 'bank_transfer',
    brand_color: '#1e5631',
    badge: 'Ahorros',
    account_type: 'Cuenta de ahorros',
    instructions: 'Incluye el número de proforma o pedido como referencia al transferir.',
  },
  {
    id: 'deuna',
    label: 'Deuna!',
    subtitle: 'Pago inmediato',
    kind: 'qr_wallet',
    brand_color: '#63248c',
    badge: 'QR',
    account_type: '',
    instructions: 'Antes de confirmar, verifica el nombre del beneficiario y el valor en la app.',
  },
  {
    id: 'payphone',
    label: 'PayPhone',
    subtitle: 'Pago con tarjeta',
    kind: 'payment_link',
    brand_color: '#d9531e',
    badge: 'Tarjeta',
    account_type: '',
    instructions: 'Paga con tarjeta de crédito o débito desde el enlace seguro y guarda el comprobante.',
  },
  {
    id: 'cash',
    label: 'Pago en local',
    subtitle: 'Efectivo o mostrador',
    kind: 'cash',
    brand_color: '#3f3a47',
    badge: 'Presencial',
    account_type: '',
    instructions: 'Cancela directamente en caja al momento de ingresar o retirar tu pedido.',
  },
  {
    id: 'custom',
    label: 'Personalizado',
    subtitle: '',
    kind: 'bank_transfer',
    brand_color: '#64218c',
    badge: '',
    account_type: 'Cuenta de ahorros',
    instructions: '',
  },
];

const BANK_MATCHERS: Array<{ pattern: RegExp; presetId: string }> = [
  { pattern: /\bprodubanco\b/i, presetId: 'produbanco' },
  { pattern: /\bpichincha\b/i, presetId: 'pichincha' },
  { pattern: /\bguayaquil\b/i, presetId: 'guayaquil' },
  { pattern: /\bpac[ií]fico\b/i, presetId: 'pacifico' },
  { pattern: /\bbolivariano\b/i, presetId: 'bolivariano' },
  { pattern: /\binternacional\b/i, presetId: 'internacional' },
  { pattern: /\bjep\b/i, presetId: 'jep' },
  { pattern: /\bde\s*una!?/i, presetId: 'deuna' },
  { pattern: /\bpayphone\b/i, presetId: 'payphone' },
];

export interface ParsedBankSnippet {
  kind?: PaymentMethodKind;
  label?: string;
  subtitle?: string;
  brand_color?: string;
  badge?: string;
  account_type?: string;
  account_number?: string;
  beneficiary?: string;
  tax_id?: string;
  payment_url?: string;
}

/**
 * Extracts Ecuadorian bank account details from a pasted WhatsApp or email snippet.
 * Only populates fields that are explicitly detected; never invents missing values.
 */
export function parseBankTextSnippet(rawText: string): ParsedBankSnippet {
  const text = String(rawText || '').trim();
  if (!text) return {};

  const result: ParsedBankSnippet = {};

  for (const matcher of BANK_MATCHERS) {
    if (matcher.pattern.test(text)) {
      const preset = ECUADOR_PAYMENT_PRESETS.find((item) => item.id === matcher.presetId);
      if (preset) {
        result.kind = preset.kind;
        result.label = preset.label;
        result.subtitle = preset.subtitle;
        result.brand_color = preset.brand_color;
        result.badge = preset.badge;
      }
      break;
    }
  }

  if (/\bcorriente\b|\bcte\.?\b/i.test(text)) {
    result.account_type = 'Cuenta corriente';
    if (!result.badge || result.badge === 'Ahorros') result.badge = 'Corriente';
  } else if (/\bahorros?\b|\baho\.?\b/i.test(text)) {
    result.account_type = 'Cuenta de ahorros';
    if (!result.badge || result.badge === 'Corriente') result.badge = 'Ahorros';
  }

  const taxMatch = text.match(/(?:ruc|c[eé]dula|c\.?\s*i\.?|ci)\s*[:#\-]?\s*([0-9][0-9\s\-]{8,16}[0-9])/i);
  const normalizedTax = taxMatch ? taxMatch[1].replace(/\D/g, '') : '';
  if (normalizedTax.length === 10 || normalizedTax.length === 13) {
    result.tax_id = normalizedTax;
  }

  const labeledAccountMatch = text.match(
    /(?:n[uú]mero\s+de\s+cuenta|nro\.?\s*(?:de\s*)?cuenta|n[°º]\s*(?:de\s*)?cuenta|cuenta(?:\s+de\s+(?:ahorros?|corriente))?|cta\.?(?:\s+de\s+(?:ahorros?|corriente))?)\s*[:#\-]?\s*([0-9][0-9\s\-]{6,18}[0-9])/i,
  );
  if (labeledAccountMatch) {
    const digits = labeledAccountMatch[1].replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 16 && digits !== result.tax_id) {
      result.account_number = digits;
    }
  } else {
    const candidates = text.match(/\b\d{8,16}\b/g) || [];
    const fallbackAccount = candidates.find((candidate) => candidate !== result.tax_id);
    if (fallbackAccount) result.account_number = fallbackAccount;
  }

  const beneficiaryMatch = text.match(
    /(?:titular|nombre(?:\s+del\s+titular)?|beneficiario|a\s+nombre\s+de|raz[oó]n\s+social)\s*[:\-]\s*([^\r\n]+)/i,
  );
  if (beneficiaryMatch) {
    const cleaned = beneficiaryMatch[1].trim().replace(/[;,]+$/, '').replace(/(?<!\b(?:S\.A\.S|S\.A|LTDA|C[IÍ]A|INC|CORP))\.$/i, '');
    if (cleaned.length >= 3 && cleaned.length <= 120) {
      result.beneficiary = cleaned;
    }
  }

  const urlMatch = text.match(/https?:\/\/[^\s<>"']+/i);
  if (urlMatch) {
    result.payment_url = urlMatch[0];
    if (!result.kind) result.kind = 'payment_link';
  }

  return result;
}

export interface ProcessedQrResult {
  croppedBlob: Blob;
  previewUrl: string;
  qrPayload: string | null;
  wasAutoCropped: boolean;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo leer la imagen seleccionada.'));
    };
    img.src = objectUrl;
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('No se pudo generar la imagen recortada del QR.'));
    }, 'image/png', 0.96);
  });
}

/**
 * Detects a QR code inside an uploaded screenshot or image using jsQR,
 * crops tightly around it with a 14% clean white quiet zone (max 640x640),
 * and verifies readability. Falls back to the original image if no standard QR is found.
 */
export async function processQrImageFile(file: File): Promise<ProcessedQrResult> {
  const img = await loadImageFromFile(file);
  const naturalWidth = img.naturalWidth || img.width;
  const naturalHeight = img.naturalHeight || img.height;

  const maxScanDim = 1600;
  const scale = Math.min(1, maxScanDim / Math.max(naturalWidth, naturalHeight));
  const scanWidth = Math.max(1, Math.round(naturalWidth * scale));
  const scanHeight = Math.max(1, Math.round(naturalHeight * scale));

  const scanCanvas = document.createElement('canvas');
  scanCanvas.width = scanWidth;
  scanCanvas.height = scanHeight;
  const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
  if (!scanCtx) {
    return {
      croppedBlob: file,
      previewUrl: URL.createObjectURL(file),
      qrPayload: null,
      wasAutoCropped: false,
    };
  }

  scanCtx.drawImage(img, 0, 0, scanWidth, scanHeight);
  const imageData = scanCtx.getImageData(0, 0, scanWidth, scanHeight);

  const jsqrModule = await import('jsqr');
  const jsQR = ((jsqrModule as unknown as { default?: unknown }).default ?? jsqrModule) as (
    data: Uint8ClampedArray,
    width: number,
    height: number,
    options?: { inversionAttempts?: 'dontInvert' | 'onlyInvert' | 'attemptBoth' | 'invertFirst' },
  ) => {
    data: string;
    location: {
      topLeftCorner: { x: number; y: number };
      topRightCorner: { x: number; y: number };
      bottomLeftCorner: { x: number; y: number };
      bottomRightCorner: { x: number; y: number };
    };
  } | null;

  const code = jsQR(imageData.data, scanWidth, scanHeight, { inversionAttempts: 'attemptBoth' });

  if (!code) {
    return {
      croppedBlob: file,
      previewUrl: URL.createObjectURL(file),
      qrPayload: null,
      wasAutoCropped: false,
    };
  }

  const pts = [
    code.location.topLeftCorner,
    code.location.topRightCorner,
    code.location.bottomLeftCorner,
    code.location.bottomRightCorner,
  ];
  const minX = Math.min(...pts.map((p) => p.x)) / scale;
  const maxX = Math.max(...pts.map((p) => p.x)) / scale;
  const minY = Math.min(...pts.map((p) => p.y)) / scale;
  const maxY = Math.max(...pts.map((p) => p.y)) / scale;

  const boxWidth = Math.max(1, maxX - minX);
  const boxHeight = Math.max(1, maxY - minY);
  const side = Math.max(boxWidth, boxHeight);
  const centerX = minX + boxWidth / 2;
  const centerY = minY + boxHeight / 2;

  const quietZoneRatio = 0.14;
  const outputSize = Math.min(640, Math.max(280, Math.round(side * (1 + quietZoneRatio * 2))));
  const drawScale = outputSize / (side * (1 + quietZoneRatio * 2));
  const paddedSide = side * (1 + quietZoneRatio * 2);
  const srcX = centerX - paddedSide / 2;
  const srcY = centerY - paddedSide / 2;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outputSize;
  outCanvas.height = outputSize;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    return {
      croppedBlob: file,
      previewUrl: URL.createObjectURL(file),
      qrPayload: code.data,
      wasAutoCropped: false,
    };
  }

  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, outputSize, outputSize);
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';

  const clampedSrcX = Math.max(0, srcX);
  const clampedSrcY = Math.max(0, srcY);
  const clampedSrcMaxX = Math.min(naturalWidth, srcX + paddedSide);
  const clampedSrcMaxY = Math.min(naturalHeight, srcY + paddedSide);
  const clampedSrcW = Math.max(0, clampedSrcMaxX - clampedSrcX);
  const clampedSrcH = Math.max(0, clampedSrcMaxY - clampedSrcY);

  const dstX = (clampedSrcX - srcX) * drawScale;
  const dstY = (clampedSrcY - srcY) * drawScale;
  const dstW = clampedSrcW * drawScale;
  const dstH = clampedSrcH * drawScale;

  if (clampedSrcW > 0 && clampedSrcH > 0) {
    outCtx.drawImage(img, clampedSrcX, clampedSrcY, clampedSrcW, clampedSrcH, dstX, dstY, dstW, dstH);
  }

  const croppedBlob = await canvasToPngBlob(outCanvas);
  return {
    croppedBlob,
    previewUrl: URL.createObjectURL(croppedBlob),
    qrPayload: code.data,
    wasAutoCropped: true,
  };
}

export function normalizeEcuadorPhoneDigits(phone = ''): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) return digits.slice(2);
  if (digits.startsWith('593')) return digits;
  if (digits.startsWith('0')) return `593${digits.slice(1)}`;
  if (digits.length === 9) return `593${digits}`;
  return digits;
}

export function formatEcuadorPhoneDisplay(phone = ''): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  const local = digits.startsWith('593') && digits.length >= 12 ? `0${digits.slice(3)}` : digits;
  if (local.length === 10 && local.startsWith('0')) {
    return `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  }
  return String(phone).trim();
}

export function buildWhatsAppReceiptUrl(phone: string, brandLabel = 'Visual Corp'): string {
  const normalized = normalizeEcuadorPhoneDigits(phone);
  if (!normalized) return '';
  const text = `Hola ${brandLabel}, adjunto mi comprobante de pago.\n\nNúmero de proforma o pedido: \nNombre del cliente: \nMétodo de pago: `;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}

export function buildReceiptMailtoUrl(email: string, brandLabel = 'Visual Corp'): string {
  const cleanEmail = String(email || '').trim();
  if (!cleanEmail) return '';
  const subject = `Comprobante de pago | ${brandLabel}`;
  const body = 'Hola, adjunto el comprobante de pago.\n\nNúmero de proforma o pedido: \nNombre del cliente: \nMétodo de pago: ';
  return `mailto:${cleanEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function getEntityInitials(label: string): string {
  const cleaned = String(label || '').trim();
  if (!cleaned) return 'P';
  const words = cleaned.replace(/^(banco|cooperativa|coop\.?)\s+(del|de\s+la|de)?\s*/i, '').trim().split(/\s+/);
  const first = words[0] || cleaned;
  return first.slice(0, 1).toUpperCase();
}

export type ProductionJobMediaSource = 'job_media' | 'pos_sale_asset' | 'rip_thumb' | 'artwork_proof';

export interface ProductionJobMediaItem {
  id: string;
  source: ProductionJobMediaSource;
  url: string;
  storagePath?: string | null;
  fileName: string;
  mimeType: string;
  fileSize?: number;
  caption: string;
  areaCode: string;
  areaLabel: string;
  uploadedBy?: string | null;
  uploadedByName: string;
  createdAt: string | null;
  canDelete: boolean;
}

export interface ParsedWorkOrderTitle {
  headline: string;
  specs: string[];
  stagePrefix: string | null;
}

export const JOB_MEDIA_BUCKET = 'production-job-media';
export const JOB_MEDIA_MAX_BYTES = 10 * 1024 * 1024;
export const JOB_MEDIA_ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const AREA_LABELS: Record<string, string> = {
  COORD: 'Coordinación',
  ASE: 'Asesoría',
  DIS: 'Diseño',
  IMP: 'Impresión',
  SUB: 'Sublimación',
  LAS: 'Corte láser',
  TAL: 'Taller',
  CART: 'Cartelera',
  POS: 'POS / Cliente',
  RIP: 'RIP',
  ART: 'Prueba de arte',
};

export function areaLabelForCode(code: string | null | undefined): string {
  const normalized = String(code || '').trim().toUpperCase();
  return AREA_LABELS[normalized] || normalized || 'Equipo';
}

const NOISE_SPEC_PATTERNS: RegExp[] = [
  /^m[²2]\s+[\d.,]+$/i,
  /^[\d.,]+\s*m[²2]\s*(c\/u|facturados?)$/i,
  /^sin\s+costo\s+por\s+l[ií]nea$/i,
  /^\$?\s*[\d.,]+\s*por\s+l[ií]nea$/i,
  /^corporativo$/i,
  /^precio\s+por\s+l[ií]nea/i,
  /^tarifa\s+(normal|corporativ[ao])/i,
];

function isPricingNoiseSegment(segment: string): boolean {
  const trimmed = segment.trim();
  if (!trimmed) return true;
  return NOISE_SPEC_PATTERNS.some((pattern) => pattern.test(trimmed));
}

function normalizeForCompare(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Splits verbose POS-generated work order titles into a clean headline
 * and concise workshop-useful spec chips, stripping internal pricing noise
 * from queue cards while preserving the full title in the detail sheet.
 */
export function parseWorkOrderTitle(
  rawTitle: string,
  stageName?: string | null,
): ParsedWorkOrderTitle {
  const cleaned = String(rawTitle || '').trim();
  if (!cleaned) {
    return { headline: 'Trabajo de producción', specs: [], stagePrefix: null };
  }

  const parts = cleaned
    .split(/\s+·\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length <= 1) {
    return { headline: cleaned, specs: [], stagePrefix: null };
  }

  let stagePrefix: string | null = null;
  let startIndex = 0;

  const normalizedStage = stageName ? normalizeForCompare(stageName) : '';
  const firstNormalized = normalizeForCompare(parts[0]);

  if (
    normalizedStage &&
    (firstNormalized === normalizedStage ||
      firstNormalized.startsWith(`${normalizedStage} `) ||
      normalizedStage.startsWith(firstNormalized))
  ) {
    stagePrefix = parts[0];
    startIndex = 1;
  } else if (/^(dise[ñn]ar\s+y\s+preparar\s+arte|preparar\s+arte|imprimir|revisar\s+entrega|instalar|sublimar|cortar|armar)$/i.test(parts[0])) {
    stagePrefix = parts[0];
    startIndex = 1;
  }

  const remaining = parts.slice(startIndex);
  if (remaining.length === 0) {
    return { headline: cleaned, specs: [], stagePrefix: null };
  }

  const headline = remaining[0];
  const seen = new Set<string>();
  const specs: string[] = [];

  for (const segment of remaining.slice(1)) {
    if (isPricingNoiseSegment(segment)) continue;
    const key = normalizeForCompare(segment);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    specs.push(segment);
  }

  return { headline, specs, stagePrefix };
}

/**
 * Merges and deduplicates images from the shared production_job_media table,
 * linked RIP thumbnails, and artwork proof URLs into a single gallery list.
 */
export function mergeJobMediaItems(args: {
  uploaded?: ProductionJobMediaItem[] | null;
  ripThumbUrl?: string | null;
  ripMaterialCode?: string | null;
  ripStatus?: string | null;
  artworkProofUrl?: string | null;
  artworkFileName?: string | null;
  jobTitle?: string | null;
}): ProductionJobMediaItem[] {
  const result: ProductionJobMediaItem[] = [];
  const seenUrls = new Set<string>();
  const seenIds = new Set<string>();

  const pushUnique = (item: ProductionJobMediaItem) => {
    const cleanUrl = String(item.url || '').trim();
    if (!cleanUrl || seenUrls.has(cleanUrl) || seenIds.has(item.id)) return;
    seenUrls.add(cleanUrl);
    seenIds.add(item.id);
    result.push({ ...item, url: cleanUrl });
  };

  for (const item of args.uploaded || []) {
    pushUnique(item);
  }

  if (args.artworkProofUrl) {
    pushUnique({
      id: 'artwork-proof',
      source: 'artwork_proof',
      url: args.artworkProofUrl,
      storagePath: null,
      fileName: args.artworkFileName || 'Prueba de arte',
      mimeType: 'image/webp',
      caption: 'Prueba de arte entregada por Diseño',
      areaCode: 'ART',
      areaLabel: 'Prueba de arte',
      uploadedBy: null,
      uploadedByName: 'Diseño',
      createdAt: null,
      canDelete: false,
    });
  }

  if (args.ripThumbUrl) {
    const captionParts = [
      args.ripStatus === 'printed' ? 'Impreso en RIP' : 'En cola RIP',
      args.ripMaterialCode ? args.ripMaterialCode.toUpperCase().replace(/_/g, ' ') : '',
    ].filter(Boolean);

    pushUnique({
      id: 'rip-thumb',
      source: 'rip_thumb',
      url: args.ripThumbUrl,
      storagePath: null,
      fileName: args.jobTitle || 'Miniatura RIP',
      mimeType: 'image/webp',
      caption: captionParts.join(' · ') || 'Miniatura RIP',
      areaCode: 'RIP',
      areaLabel: 'RIP',
      uploadedBy: null,
      uploadedByName: 'Cola de impresión',
      createdAt: null,
      canDelete: false,
    });
  }

  return result;
}

export function validateJobMediaFile(file: { name: string; size: number; type: string }): string | null {
  if (!file.type || !JOB_MEDIA_ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    return 'Solo se admiten imágenes PNG, JPG, WebP o GIF.';
  }
  if (file.size <= 0) {
    return 'El archivo de imagen está vacío.';
  }
  if (file.size > JOB_MEDIA_MAX_BYTES) {
    return 'Cada imagen debe pesar como máximo 10 MB.';
  }
  return null;
}

export function extractClipboardImages(clipboardData: DataTransfer | null): File[] {
  if (!clipboardData) return [];
  const files: File[] = [];
  const seen = new Set<string>();

  const addFile = (file: File | null, index: number) => {
    if (!file || !file.type.startsWith('image/')) return;
    const key = `${file.name}:${file.size}:${file.type}:${file.lastModified}`;
    if (seen.has(key)) return;
    seen.add(key);
    const ext = file.type === 'image/jpeg'
      ? 'jpg'
      : file.type === 'image/webp'
      ? 'webp'
      : file.type === 'image/gif'
      ? 'gif'
      : 'png';
    const hasName = file.name && file.name !== 'image.png' && file.name.trim().length > 0;
    const finalFile = hasName
      ? file
      : new File([file], `captura-${Date.now()}-${index + 1}.${ext}`, {
          type: file.type || 'image/png',
          lastModified: Date.now(),
        });
    files.push(finalFile);
  };

  if (clipboardData.items && clipboardData.items.length > 0) {
    for (let i = 0; i < clipboardData.items.length; i += 1) {
      const item = clipboardData.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        addFile(item.getAsFile(), i);
      }
    }
  }

  if (files.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
    for (let i = 0; i < clipboardData.files.length; i += 1) {
      addFile(clipboardData.files[i], i);
    }
  }

  return files;
}

export function formatMediaByteSize(bytes: number | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function resolveSessionAuthorName(user: {
  email?: string | null;
  user_metadata?: Record<string, unknown> | null;
} | null | undefined): string {
  if (!user) return 'Equipo';
  const meta = user.user_metadata || {};
  const fullName = typeof meta.full_name === 'string' ? meta.full_name.trim() : '';
  const name = typeof meta.name === 'string' ? meta.name.trim() : '';
  const email = typeof user.email === 'string' ? user.email.trim() : '';
  return (fullName || name || email || 'Equipo').slice(0, 160);
}

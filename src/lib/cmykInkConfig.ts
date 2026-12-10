export type ColorConfig = {
  name: string;
  hex: string;
  bgGradient: string;
  badgeBg: string;
  textDark?: boolean;
};

export type CmykInkStockLevel = 'empty' | 'critical' | 'low' | 'optimal' | 'unknown';

export const CMYK_INK_STOCK_THRESHOLDS = Object.freeze({
  criticalMaxPercent: 15,
  lowMaxPercent: 30,
});

export function getCmykInkStockPercent(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const percent = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(percent)) return null;
  return Math.max(0, Math.min(100, percent));
}

export function getCmykInkStockLevel(value: unknown): CmykInkStockLevel {
  const percent = getCmykInkStockPercent(value);
  if (percent === null) return 'unknown';
  if (percent === 0) return 'empty';
  if (percent <= CMYK_INK_STOCK_THRESHOLDS.criticalMaxPercent) return 'critical';
  if (percent <= CMYK_INK_STOCK_THRESHOLDS.lowMaxPercent) return 'low';
  return 'optimal';
}

export function getCmykInkStockLabel(level: CmykInkStockLevel): string {
  switch (level) {
    case 'empty': return 'Terminado';
    case 'critical': return 'Crítico';
    case 'low': return 'Bajo';
    case 'optimal': return 'Óptimo';
    default: return 'Sin medición';
  }
}

export function getCmykInkStatusClass(level: CmykInkStockLevel): string {
  switch (level) {
    case 'empty':
    case 'critical': return 'is-critical';
    case 'low': return 'is-warning';
    case 'optimal': return 'is-healthy';
    default: return 'is-unknown';
  }
}

export const CMYK_COLOR_CONFIG: Record<string, ColorConfig> = {
  C: {
    name: 'Cian',
    hex: '#00AEEF',
    bgGradient: 'linear-gradient(180deg, #38bdf8 0%, #0284c7 60%, #0369a1 100%)',
    badgeBg: '#e0f2fe',
  },
  M: {
    name: 'Magenta',
    hex: '#EC008C',
    bgGradient: 'linear-gradient(180deg, #f43f5e 0%, #e11d48 60%, #9f1239 100%)',
    badgeBg: '#ffe4e6',
  },
  Y: {
    name: 'Amarillo',
    hex: '#FACC15',
    bgGradient: 'linear-gradient(180deg, #fef08a 0%, #facc15 60%, #ca8a04 100%)',
    badgeBg: '#fef9c3',
    textDark: true,
  },
  K: {
    name: 'Negro',
    hex: '#18181B',
    bgGradient: 'linear-gradient(180deg, #3f3f46 0%, #27272a 60%, #09090b 100%)',
    badgeBg: '#f4f4f5',
  },
  LC: {
    name: 'Light Cyan',
    hex: '#7dd3fc',
    bgGradient: 'linear-gradient(180deg, #bae6fd 0%, #7dd3fc 100%)',
    badgeBg: '#f0f9ff',
  },
  LM: {
    name: 'Light Magenta',
    hex: '#fda4af',
    bgGradient: 'linear-gradient(180deg, #fecdd3 0%, #fda4af 100%)',
    badgeBg: '#fff1f2',
  },
  W: {
    name: 'Blanco',
    hex: '#ffffff',
    bgGradient: 'linear-gradient(180deg, #ffffff 0%, #e2e8f0 60%, #cbd5e1 100%)',
    badgeBg: '#f1f5f9',
    textDark: true,
  },
  V: {
    name: 'Barniz / Gloss',
    hex: '#a855f7',
    bgGradient: 'linear-gradient(180deg, #e9d5ff 0%, #c084fc 60%, #9333ea 100%)',
    badgeBg: '#f3e8ff',
  },
  FL: {
    name: 'Limpiador Flush',
    hex: '#10b981',
    bgGradient: 'linear-gradient(180deg, #a7f3d0 0%, #34d399 60%, #059669 100%)',
    badgeBg: '#ecfdf5',
  },
  OTRO: {
    name: 'Especial',
    hex: '#f97316',
    bgGradient: 'linear-gradient(180deg, #fdba74 0%, #fb923c 60%, #ea580c 100%)',
    badgeBg: '#fff7ed',
  },
};

export function getColorConfig(code: string, fallbackName = '', fallbackHex = '#00AEEF'): ColorConfig {
  if (CMYK_COLOR_CONFIG[code]) return CMYK_COLOR_CONFIG[code];
  return {
    name: fallbackName || code,
    hex: fallbackHex,
    bgGradient: fallbackHex,
    badgeBg: '#f3f4f6',
    textDark: false,
  };
}

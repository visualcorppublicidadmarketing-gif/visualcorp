import type { LabelShape, SheetFitResult } from './sheetCalculator.ts';

export type CutFinishStyle = 'normal' | 'redondeado' | 'inglete' | 'bisel' | 'punteado';

export type CutFinishOption = {
  id: CutFinishStyle;
  label: string;
  signMasterName: string;
  description: string;
};

export const CUT_FINISH_OPTIONS: CutFinishOption[] = [
  {
    id: 'normal',
    label: 'Normal',
    signMasterName: 'Estándar / Contorno directo',
    description: 'Sigue fielmente el contorno de la máscara con suavizado equilibrado.',
  },
  {
    id: 'redondeado',
    label: 'Redondeado',
    signMasterName: 'Esquinas redondeadas (Round)',
    description: 'Suaviza picos y vértices para facilitar el pelado y evitar puntas que se despeguen.',
  },
  {
    id: 'inglete',
    label: 'Inglete',
    signMasterName: 'Esquinas en ángulo vivo (Miter)',
    description: 'Conserva esquinas rectas y aristas definidas en logos geométricos o tipográficos.',
  },
  {
    id: 'bisel',
    label: 'Bisel',
    signMasterName: 'Esquinas achaflanadas (Bevel)',
    description: 'Recorta los ángulos agudos con un chaflán limpio para plotter de corte.',
  },
  {
    id: 'punteado',
    label: 'Punteado',
    signMasterName: 'Corte punteado / semicorte',
    description: 'Trazo discontinuo ideal para desprendimiento rápido o cupones/sellos de seguridad.',
  },
];

export type Point2D = [number, number];

export type AlphaMaskAnalysis = {
  gridWidth: number;
  gridHeight: number;
  paddingCells: number;
  imageBoundsInGrid: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  signedDistance: Float32Array; // negative inside mask, positive outside mask (in grid cells)
  cellsPerMm: number;
  hasTransparency: boolean;
  opaqueRatio: number;
  contentBoundsNormalized: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
};

const INF = 1e20;

/**
 * 1D Squared Euclidean Distance Transform (Felzenszwalb & Huttenlocher, 2012)
 */
function edt1d(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;

  for (let q = 1; q < n; q++) {
    let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }

  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dx = q - v[k];
    d[q] = dx * dx + f[v[k]];
  }
}

/**
 * 2D Euclidean Distance Transform for binary foreground (`targetValue = 1` or `0`)
 */
function computeEdt2d(binaryMask: Uint8Array, width: number, height: number, targetValue: 0 | 1): Float32Array {
  const size = width * height;
  const distSq = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    distSq[i] = binaryMask[i] === targetValue ? 0 : INF;
  }

  const maxDim = Math.max(width, height);
  const f = new Float32Array(maxDim);
  const d = new Float32Array(maxDim);
  const v = new Int32Array(maxDim);
  const z = new Float32Array(maxDim + 1);

  // Columns
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      f[y] = distSq[y * width + x];
    }
    edt1d(f, height, d, v, z);
    for (let y = 0; y < height; y++) {
      distSq[y * width + x] = d[y];
    }
  }

  // Rows
  for (let y = 0; y < height; y++) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x++) {
      f[x] = distSq[rowOffset + x];
    }
    edt1d(f, width, d, v, z);
    for (let x = 0; x < width; x++) {
      distSq[rowOffset + x] = Math.sqrt(d[x]);
    }
  }

  return distSq;
}

/**
 * Builds a Signed Distance Field from a binary mask (`1` = opaque inside, `0` = transparent outside).
 * Positive values are outside the mask; negative values are inside the mask.
 */
export function buildSignedDistanceFromBinaryMask(
  mask: Uint8Array,
  gridWidth: number,
  gridHeight: number,
): Float32Array {
  const distToForeground = computeEdt2d(mask, gridWidth, gridHeight, 1);
  const distToBackground = computeEdt2d(mask, gridWidth, gridHeight, 0);
  const signed = new Float32Array(gridWidth * gridHeight);
  for (let i = 0; i < signed.length; i++) {
    signed[i] = mask[i] === 1 ? -distToBackground[i] : distToForeground[i];
  }
  return signed;
}

/**
 * Analyzes an RGBA image buffer (or HTMLImageElement via canvas) to create a padded SDF mask.
 */
export function analyzeAlphaMaskFromRgba(params: {
  rgba: Uint8ClampedArray;
  width: number;
  height: number;
  labelWidthMm: number;
  labelHeightMm: number;
  alphaThreshold?: number;
  paddingCells?: number;
}): AlphaMaskAnalysis {
  const { rgba, width, height } = params;
  const alphaThreshold = params.alphaThreshold ?? 32;
  const paddingCells = params.paddingCells ?? 28;
  const gridWidth = width + paddingCells * 2;
  const gridHeight = height + paddingCells * 2;

  const binary = new Uint8Array(gridWidth * gridHeight);
  let transparentPixels = 0;
  let opaquePixels = 0;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (a >= alphaThreshold) {
        binary[(y + paddingCells) * gridWidth + (x + paddingCells)] = 1;
        opaquePixels++;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      } else {
        transparentPixels++;
      }
    }
  }

  const totalPixels = Math.max(1, width * height);
  const hasTransparency = transparentPixels / totalPixels > 0.015;
  const opaqueRatio = opaquePixels / totalPixels;

  const contentBoundsNormalized =
    maxX >= minX && maxY >= minY
      ? {
          x: minX / width,
          y: minY / height,
          width: (maxX - minX + 1) / width,
          height: (maxY - minY + 1) / height,
        }
      : { x: 0, y: 0, width: 1, height: 1 };

  const signedDistance = buildSignedDistanceFromBinaryMask(binary, gridWidth, gridHeight);
  const cellsPerMm = width / Math.max(1, params.labelWidthMm);

  return {
    gridWidth,
    gridHeight,
    paddingCells,
    imageBoundsInGrid: {
      x: paddingCells,
      y: paddingCells,
      width,
      height,
    },
    signedDistance,
    cellsPerMm,
    hasTransparency,
    opaqueRatio,
    contentBoundsNormalized,
  };
}

export function analyzeAlphaMaskFromImage(
  img: HTMLImageElement,
  labelWidthMm: number,
  labelHeightMm: number,
  maxMaskDim = 180,
): AlphaMaskAnalysis {
  const natW = img.naturalWidth || img.width || 100;
  const natH = img.naturalHeight || img.height || 100;
  const scale = Math.min(1, maxMaskDim / Math.max(natW, natH));
  const w = Math.max(24, Math.round(natW * scale));
  const h = Math.max(24, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo inicializar el análisis de máscara PNG.');
  }
  ctx.clearRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const rgba = ctx.getImageData(0, 0, w, h).data;

  return analyzeAlphaMaskFromRgba({
    rgba,
    width: w,
    height: h,
    labelWidthMm,
    labelHeightMm,
  });
}

function pointKey(p: Point2D): string {
  return `${Math.round(p[0] * 100)}:${Math.round(p[1] * 100)}`;
}

/**
 * Marching Squares isoline extraction for `sdf[idx] <= threshold`.
 * Returns closed polygon loops in grid coordinates.
 */
export function extractContourPolygons(
  sdf: Float32Array,
  width: number,
  height: number,
  thresholdCells: number,
): Point2D[][] {
  type Segment = [Point2D, Point2D];
  const segments: Segment[] = [];

  const val = (x: number, y: number) => sdf[y * width + x] - thresholdCells;

  const interp = (x1: number, y1: number, v1: number, x2: number, y2: number, v2: number): Point2D => {
    const denom = v2 - v1;
    const t = Math.abs(denom) < 1e-6 ? 0.5 : Math.max(0, Math.min(1, -v1 / denom));
    return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
  };

  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const vTL = val(x, y);
      const vTR = val(x + 1, y);
      const vBR = val(x + 1, y + 1);
      const vBL = val(x, y + 1);

      const bTL = vTL <= 0 ? 8 : 0;
      const bTR = vTR <= 0 ? 4 : 0;
      const bBR = vBR <= 0 ? 2 : 0;
      const bBL = vBL <= 0 ? 1 : 0;
      const code = bTL | bTR | bBR | bBL;

      if (code === 0 || code === 15) continue;

      const top = () => interp(x, y, vTL, x + 1, y, vTR);
      const right = () => interp(x + 1, y, vTR, x + 1, y + 1, vBR);
      const bottom = () => interp(x, y + 1, vBL, x + 1, y + 1, vBR);
      const left = () => interp(x, y, vTL, x, y + 1, vBL);

      switch (code) {
        case 1:
        case 14:
          segments.push([left(), bottom()]);
          break;
        case 2:
        case 13:
          segments.push([bottom(), right()]);
          break;
        case 3:
        case 12:
          segments.push([left(), right()]);
          break;
        case 4:
        case 11:
          segments.push([top(), right()]);
          break;
        case 5: {
          const center = (vTL + vTR + vBR + vBL) / 4;
          if (center <= 0) {
            segments.push([left(), top()]);
            segments.push([bottom(), right()]);
          } else {
            segments.push([left(), bottom()]);
            segments.push([top(), right()]);
          }
          break;
        }
        case 6:
        case 9:
          segments.push([top(), bottom()]);
          break;
        case 7:
        case 8:
          segments.push([left(), top()]);
          break;
        case 10: {
          const center = (vTL + vTR + vBR + vBL) / 4;
          if (center <= 0) {
            segments.push([top(), right()]);
            segments.push([left(), bottom()]);
          } else {
            segments.push([left(), top()]);
            segments.push([bottom(), right()]);
          }
          break;
        }
      }
    }
  }

  // Stitch segments into closed loops
  const adjacency = new Map<string, number[]>();
  segments.forEach((seg, idx) => {
    const k1 = pointKey(seg[0]);
    const k2 = pointKey(seg[1]);
    if (!adjacency.has(k1)) adjacency.set(k1, []);
    if (!adjacency.has(k2)) adjacency.set(k2, []);
    adjacency.get(k1)!.push(idx);
    adjacency.get(k2)!.push(idx);
  });

  const used = new Uint8Array(segments.length);
  const loops: Point2D[][] = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const poly: Point2D[] = [segments[i][0], segments[i][1]];
    let currentEnd = segments[i][1];

    while (true) {
      const key = pointKey(currentEnd);
      const candidates = adjacency.get(key) || [];
      let foundNext = -1;
      for (const idx of candidates) {
        if (!used[idx]) {
          foundNext = idx;
          break;
        }
      }
      if (foundNext === -1) break;
      used[foundNext] = 1;
      const [a, b] = segments[foundNext];
      const nextPt = pointKey(a) === key ? b : a;
      if (pointKey(nextPt) === pointKey(poly[0])) {
        break;
      }
      poly.push(nextPt);
      currentEnd = nextPt;
    }

    if (poly.length >= 4) {
      loops.push(poly);
    }
  }

  return loops;
}

function perpendicularDistance(pt: Point2D, lineStart: Point2D, lineEnd: Point2D): number {
  const dx = lineEnd[0] - lineStart[0];
  const dy = lineEnd[1] - lineStart[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) {
    return Math.hypot(pt[0] - lineStart[0], pt[1] - lineStart[1]);
  }
  const t = ((pt[0] - lineStart[0]) * dx + (pt[1] - lineStart[1]) * dy) / lenSq;
  const projX = lineStart[0] + t * dx;
  const projY = lineStart[1] + t * dy;
  return Math.hypot(pt[0] - projX, pt[1] - projY);
}

export function simplifyClosedPolygon(points: Point2D[], epsilon: number): Point2D[] {
  if (points.length < 4) return points;

  const rdp = (pts: Point2D[]): Point2D[] => {
    if (pts.length <= 2) return pts;
    let maxDist = 0;
    let index = 0;
    const end = pts.length - 1;
    for (let i = 1; i < end; i++) {
      const dist = perpendicularDistance(pts[i], pts[0], pts[end]);
      if (dist > maxDist) {
        maxDist = dist;
        index = i;
      }
    }
    if (maxDist > epsilon) {
      const left = rdp(pts.slice(0, index + 1));
      const right = rdp(pts.slice(index));
      return [...left.slice(0, -1), ...right];
    }
    return [pts[0], pts[end]];
  };

  // Split at farthest point from index 0 to preserve closed topology
  let splitIdx = 1;
  let bestDist = -1;
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i][0] - points[0][0], points[i][1] - points[0][1]);
    if (d > bestDist) {
      bestDist = d;
      splitIdx = i;
    }
  }

  const firstHalf = rdp(points.slice(0, splitIdx + 1));
  const secondHalf = rdp([...points.slice(splitIdx), points[0]]);
  return [...firstHalf.slice(0, -1), ...secondHalf.slice(0, -1)];
}

export function smoothClosedPolygonChaikin(points: Point2D[], iterations = 2): Point2D[] {
  let current = points;
  for (let iter = 0; iter < iterations; iter++) {
    if (current.length < 3) break;
    const next: Point2D[] = [];
    for (let i = 0; i < current.length; i++) {
      const p0 = current[i];
      const p1 = current[(i + 1) % current.length];
      next.push([0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]]);
      next.push([0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]]);
    }
    current = next;
  }
  return current;
}

export function chamferClosedPolygon(points: Point2D[], ratio = 0.22): Point2D[] {
  if (points.length < 3) return points;
  const next: Point2D[] = [];
  for (let i = 0; i < points.length; i++) {
    const p0 = points[i];
    const p1 = points[(i + 1) % points.length];
    next.push([p0[0] + (p1[0] - p0[0]) * ratio, p0[1] + (p1[1] - p0[1]) * ratio]);
    next.push([p0[0] + (p1[0] - p0[0]) * (1 - ratio), p0[1] + (p1[1] - p0[1]) * (1 - ratio)]);
  }
  return next;
}

export function polygonToSvgPath(points: Point2D[]): string {
  if (!points.length) return '';
  return `${points.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ')} Z`;
}

export type SignMasterCutGeometry = {
  viewBoxWidthMm: number;
  viewBoxHeightMm: number;
  imageOffsetXMm: number;
  imageOffsetYMm: number;
  imageWidthMm: number;
  imageHeightMm: number;
  paths: string[];
  contourCount: number;
  strokeLinejoin: 'round' | 'miter' | 'bevel';
  strokeDasharray?: string;
};

/**
 * Generates SignMaster-ready vector cut geometry in real millimeters.
 * Supports positive (outside bleed) and negative (inside trim) cut offset in mm.
 */
export function buildSignMasterCutGeometry(params: {
  shape: LabelShape;
  labelWidthCm: number;
  labelHeightCm: number;
  cornerRadiusMm?: number;
  offsetMm: number;
  finish: CutFinishStyle;
  alphaAnalysis?: AlphaMaskAnalysis | null;
}): SignMasterCutGeometry {
  const imageWidthMm = Math.max(3, params.labelWidthCm * 10);
  const imageHeightMm = Math.max(3, params.labelHeightCm * 10);
  const padMm = Math.max(4, Math.abs(params.offsetMm) + 6);
  const viewBoxWidthMm = imageWidthMm + padMm * 2;
  const viewBoxHeightMm = imageHeightMm + padMm * 2;

  const strokeLinejoin: 'round' | 'miter' | 'bevel' =
    params.finish === 'inglete'
      ? 'miter'
      : params.finish === 'bisel'
        ? 'bevel'
        : 'round';
  const strokeDasharray = params.finish === 'punteado' ? '2.2 1.6' : undefined;

  if (params.shape === 'personalizada-png' && params.alphaAnalysis) {
    const analysis = params.alphaAnalysis;
    const offsetCells = params.offsetMm * analysis.cellsPerMm;
    const rawLoops = extractContourPolygons(
      analysis.signedDistance,
      analysis.gridWidth,
      analysis.gridHeight,
      offsetCells,
    );

    const scaleX = imageWidthMm / Math.max(1, analysis.imageBoundsInGrid.width);
    const scaleY = imageHeightMm / Math.max(1, analysis.imageBoundsInGrid.height);
    const epsilon = params.finish === 'inglete' ? 0.9 : params.finish === 'redondeado' ? 1.15 : 0.75;

    const processedPaths: string[] = [];
    for (const loop of rawLoops) {
      let pts = simplifyClosedPolygon(loop, epsilon);
      if (pts.length < 3) continue;

      if (params.finish === 'redondeado') {
        pts = smoothClosedPolygonChaikin(pts, 2);
      } else if (params.finish === 'bisel') {
        pts = chamferClosedPolygon(pts, 0.2);
      }

      const mmPts: Point2D[] = pts.map(([gx, gy]) => [
        (gx - analysis.imageBoundsInGrid.x) * scaleX + padMm,
        (gy - analysis.imageBoundsInGrid.y) * scaleY + padMm,
      ]);
      const d = polygonToSvgPath(mmPts);
      if (d) processedPaths.push(d);
    }

    if (processedPaths.length > 0) {
      return {
        viewBoxWidthMm,
        viewBoxHeightMm,
        imageOffsetXMm: padMm,
        imageOffsetYMm: padMm,
        imageWidthMm,
        imageHeightMm,
        paths: processedPaths,
        contourCount: processedPaths.length,
        strokeLinejoin,
        strokeDasharray,
      };
    }
  }

  // Geometric shapes (cuadrada, rectangular, cuadrada-redondeada, circular, or fallback)
  const cutW = Math.max(2, imageWidthMm + params.offsetMm * 2);
  const cutH = Math.max(2, imageHeightMm + params.offsetMm * 2);
  const x = padMm - params.offsetMm;
  const y = padMm - params.offsetMm;

  let path = '';
  if (params.shape === 'circular') {
    const rx = cutW / 2;
    const ry = cutH / 2;
    const cx = x + rx;
    const cy = y + ry;
    path = `M${(cx - rx).toFixed(2)},${cy.toFixed(2)} A${rx.toFixed(2)},${ry.toFixed(2)} 0 1,0 ${(cx + rx).toFixed(2)},${cy.toFixed(2)} A${rx.toFixed(2)},${ry.toFixed(2)} 0 1,0 ${(cx - rx).toFixed(2)},${cy.toFixed(2)} Z`;
  } else {
    let radius =
      params.shape === 'cuadrada-redondeada'
        ? Math.max(1, Number(params.cornerRadiusMm ?? 5))
        : params.finish === 'redondeado'
          ? 4
          : 0;
    if (params.finish === 'inglete') radius = 0;
    const r = Math.min(radius, cutW / 2, cutH / 2);

    if (params.finish === 'bisel' && r === 0) {
      const c = Math.min(3.5, cutW * 0.14, cutH * 0.14);
      path = `M${(x + c).toFixed(2)},${y.toFixed(2)} L${(x + cutW - c).toFixed(2)},${y.toFixed(2)} L${(x + cutW).toFixed(2)},${(y + c).toFixed(2)} L${(x + cutW).toFixed(2)},${(y + cutH - c).toFixed(2)} L${(x + cutW - c).toFixed(2)},${(y + cutH).toFixed(2)} L${(x + c).toFixed(2)},${(y + cutH).toFixed(2)} L${x.toFixed(2)},${(y + cutH - c).toFixed(2)} L${x.toFixed(2)},${(y + c).toFixed(2)} Z`;
    } else if (r > 0) {
      path = [
        `M${(x + r).toFixed(2)},${y.toFixed(2)}`,
        `L${(x + cutW - r).toFixed(2)},${y.toFixed(2)}`,
        `A${r.toFixed(2)},${r.toFixed(2)} 0 0,1 ${(x + cutW).toFixed(2)},${(y + r).toFixed(2)}`,
        `L${(x + cutW).toFixed(2)},${(y + cutH - r).toFixed(2)}`,
        `A${r.toFixed(2)},${r.toFixed(2)} 0 0,1 ${(x + cutW - r).toFixed(2)},${(y + cutH).toFixed(2)}`,
        `L${(x + r).toFixed(2)},${(y + cutH).toFixed(2)}`,
        `A${r.toFixed(2)},${r.toFixed(2)} 0 0,1 ${x.toFixed(2)},${(y + cutH - r).toFixed(2)}`,
        `L${x.toFixed(2)},${(y + r).toFixed(2)}`,
        `A${r.toFixed(2)},${r.toFixed(2)} 0 0,1 ${(x + r).toFixed(2)},${y.toFixed(2)}`,
        'Z',
      ].join(' ');
    } else {
      path = `M${x.toFixed(2)},${y.toFixed(2)} L${(x + cutW).toFixed(2)},${y.toFixed(2)} L${(x + cutW).toFixed(2)},${(y + cutH).toFixed(2)} L${x.toFixed(2)},${(y + cutH).toFixed(2)} Z`;
    }
  }

  return {
    viewBoxWidthMm,
    viewBoxHeightMm,
    imageOffsetXMm: padMm,
    imageOffsetYMm: padMm,
    imageWidthMm,
    imageHeightMm,
    paths: [path],
    contourCount: 1,
    strokeLinejoin,
    strokeDasharray,
  };
}

export function buildSignMasterSvgDocument(params: {
  geometry: SignMasterCutGeometry;
  artworkDataUrl?: string | null;
  labelName?: string;
}): string {
  const { geometry, artworkDataUrl } = params;
  const strokeDashAttr = geometry.strokeDasharray
    ? ` stroke-dasharray="${geometry.strokeDasharray}"`
    : '';
  const imageTag = artworkDataUrl
    ? `  <g id="Artwork">
    <image href="${artworkDataUrl.replace(/"/g, '&quot;')}" x="${geometry.imageOffsetXMm.toFixed(2)}" y="${geometry.imageOffsetYMm.toFixed(2)}" width="${geometry.imageWidthMm.toFixed(2)}" height="${geometry.imageHeightMm.toFixed(2)}" preserveAspectRatio="none" />
  </g>\n`
    : '';

  const cutTags = geometry.paths
    .map(
      (d) =>
        `    <path d="${d}" fill="none" stroke="#FF00FF" stroke-width="0.35" stroke-linejoin="${geometry.strokeLinejoin}" stroke-linecap="round"${strokeDashAttr} />`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${geometry.viewBoxWidthMm.toFixed(2)}mm" height="${geometry.viewBoxHeightMm.toFixed(2)}mm" viewBox="0 0 ${geometry.viewBoxWidthMm.toFixed(2)} ${geometry.viewBoxHeightMm.toFixed(2)}">
  <!-- Visual Corp · Trazado SignMaster CutContour (${params.labelName || 'Etiqueta'}) -->
${imageTag}  <g id="CutContour">
${cutTags}
  </g>
</svg>`;
}

export function buildFullSheetSignMasterSvg(params: {
  fit: SheetFitResult;
  geometry: SignMasterCutGeometry;
  artworkDataUrl?: string | null;
  includeRegistrationMarks?: boolean;
}): string {
  const { fit, geometry, artworkDataUrl, includeRegistrationMarks = true } = params;
  const sheetWmm = Math.max(10, fit.sheetWidthCm * 10);
  const sheetHmm = Math.max(10, fit.sheetHeightCm * 10);
  const cellWmm = fit.placedWidthCm * 10;
  const cellHmm = fit.placedHeightCm * 10;
  const gapMm = fit.gapMm;

  const totalUsedW = fit.columns * cellWmm + Math.max(0, fit.columns - 1) * gapMm;
  const totalUsedH = fit.rows * cellHmm + Math.max(0, fit.rows - 1) * gapMm;
  const startX = (sheetWmm - totalUsedW) / 2;
  const startY = (sheetHmm - totalUsedH) / 2;

  const strokeDashAttr = geometry.strokeDasharray
    ? ` stroke-dasharray="${geometry.strokeDasharray}"`
    : '';

  const includeArtworkInstances = Boolean(artworkDataUrl) && fit.totalLabels <= 400;
  const defs = includeArtworkInstances
    ? `  <defs>
    <image id="label-art" href="${artworkDataUrl!.replace(/"/g, '&quot;')}" x="0" y="0" width="${geometry.imageWidthMm.toFixed(2)}" height="${geometry.imageHeightMm.toFixed(2)}" preserveAspectRatio="none" />
  </defs>\n`
    : '';

  const artUses: string[] = [];
  const cutInstances: string[] = [];

  for (let r = 0; r < fit.rows; r++) {
    for (let c = 0; c < fit.columns; c++) {
      const cellX = startX + c * (cellWmm + gapMm);
      const cellY = startY + r * (cellHmm + gapMm);

      let transformAttr: string;
      if (fit.rotated) {
        const cx = cellX + cellWmm / 2;
        const cy = cellY + cellHmm / 2;
        const imgCx = geometry.imageOffsetXMm + geometry.imageWidthMm / 2;
        const imgCy = geometry.imageOffsetYMm + geometry.imageHeightMm / 2;
        transformAttr = `translate(${cx.toFixed(2)}, ${cy.toFixed(2)}) rotate(90) translate(${(-imgCx).toFixed(2)}, ${(-imgCy).toFixed(2)})`;
      } else {
        const tx = cellX - geometry.imageOffsetXMm;
        const ty = cellY - geometry.imageOffsetYMm;
        transformAttr = `translate(${tx.toFixed(2)}, ${ty.toFixed(2)})`;
      }

      if (includeArtworkInstances) {
        const artTransform = fit.rotated
          ? `translate(${(cellX + cellWmm / 2).toFixed(2)}, ${(cellY + cellHmm / 2).toFixed(2)}) rotate(90) translate(${(-geometry.imageWidthMm / 2).toFixed(2)}, ${(-geometry.imageHeightMm / 2).toFixed(2)})`
          : `translate(${cellX.toFixed(2)}, ${cellY.toFixed(2)})`;
        artUses.push(`    <use href="#label-art" transform="${artTransform}" />`);
      }

      for (const d of geometry.paths) {
        cutInstances.push(
          `    <path d="${d}" transform="${transformAttr}" fill="none" stroke="#FF00FF" stroke-width="0.25" stroke-linejoin="${geometry.strokeLinejoin}" stroke-linecap="round"${strokeDashAttr} />`,
        );
      }
    }
  }

  let regMarks = '';
  if (includeRegistrationMarks) {
    const m = Math.max(4, fit.marginMm > 0 ? fit.marginMm / 2 : 5);
    const arm = 2.5;
    const corners = [
      [m, m],
      [sheetWmm - m, m],
      [m, sheetHmm - m],
      [sheetWmm - m, sheetHmm - m],
    ];
    regMarks = `  <g id="RegistrationMarks" stroke="#000000" stroke-width="0.35" fill="none">
${corners
  .map(
    ([cx, cy]) =>
      `    <circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="1.4" /><line x1="${(cx - arm).toFixed(2)}" y1="${cy.toFixed(2)}" x2="${(cx + arm).toFixed(2)}" y2="${cy.toFixed(2)}" /><line x1="${cx.toFixed(2)}" y1="${(cy - arm).toFixed(2)}" x2="${cx.toFixed(2)}" y2="${(cy + arm).toFixed(2)}" />`,
  )
  .join('\n')}
  </g>\n`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${sheetWmm.toFixed(2)}mm" height="${sheetHmm.toFixed(2)}mm" viewBox="0 0 ${sheetWmm.toFixed(2)} ${sheetHmm.toFixed(2)}">
  <!-- Visual Corp · Plancha SignMaster ${fit.sheetWidthCm}x${fit.sheetHeightCm}cm (${fit.totalLabels} etiquetas) -->
${defs}${regMarks}${
    includeArtworkInstances
      ? `  <g id="Artwork">\n${artUses.join('\n')}\n  </g>\n`
      : ''
  }  <g id="CutContour">
${cutInstances.join('\n')}
  </g>
</svg>`;
}


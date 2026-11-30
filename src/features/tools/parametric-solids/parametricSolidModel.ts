export const PARAMETRIC_SOLIDS_FORMAT = 'visualcorp.parametric-solids' as const;
export const PARAMETRIC_SOLIDS_VERSION = 5 as const;
export const PARAMETRIC_SOLIDS_MAX_PRIMITIVES = 32;
export const PARAMETRIC_SOLIDS_MAX_BOOLEAN_OPERATIONS = 16;
export const PARAMETRIC_FACE_DESIGNS_MAX = 64;
export const PARAMETRIC_FACE_DESIGNS_PER_PRIMITIVE_MAX = 24;
export const PARAMETRIC_PROFILE_MAX_POINTS = 64;
export const PARAMETRIC_TEXTURE_MAX_DATA_URL_CHARS = 350_000;
export const PARAMETRIC_TEXTURES_MAX_TOTAL_CHARS = 1_500_000;

export type SurfacePattern = 'none' | 'checker' | 'stripes' | 'dots' | 'brick' | 'wood' | 'noise' | 'image';
export interface PrimitiveSurfaceSettings {
  pattern: SurfacePattern;
  repeatX: number;
  repeatY: number;
  rotationDeg: number;
  roughness: number;
  metalness: number;
  bumpScale: number;
  imageDataUrl: string;
}

export interface ParametricFaceDesignAsset {
  id: string;
  name: string;
  dataUrl: string;
  aspectRatio: number;
  width: number;
  height: number;
}

export interface ParametricFaceDesign {
  id: string;
  assetId: string;
  faceSignature?: string;
  anchorLocal: [number, number, number];
  normalLocal: [number, number, number];
  tangentLocal: [number, number, number];
  offsetU?: number;
  offsetV?: number;
  fitRatio: number;
  rotationDeg: number;
}

export type LightingPreset = 'studio' | 'daylight' | 'warm' | 'dramatic' | 'custom';
export interface SceneLightingSettings {
  preset: LightingPreset;
  ambientColor: string;
  ambientIntensity: number;
  keyColor: string;
  keyIntensity: number;
  fillColor: string;
  fillIntensity: number;
  keyAzimuthDeg: number;
  keyElevationDeg: number;
  environmentIntensity: number;
  shadowsEnabled: boolean;
  shadowOpacity: number;
}

export const DEFAULT_PRIMITIVE_SURFACE: PrimitiveSurfaceSettings = {
  pattern: 'none', repeatX: 2, repeatY: 2, rotationDeg: 0, roughness: 0.52, metalness: 0.02, bumpScale: 0.12, imageDataUrl: '',
};

export const DEFAULT_SCENE_LIGHTING: SceneLightingSettings = {
  preset: 'studio', ambientColor: '#e9edff', ambientIntensity: 2.1,
  keyColor: '#ffe6c5', keyIntensity: 3.2, fillColor: '#9cb9ff', fillIntensity: 1.2,
  keyAzimuthDeg: 42, keyElevationDeg: 44, environmentIntensity: 0.55,
  shadowsEnabled: true, shadowOpacity: 0.24,
};

export function sceneLightingPreset(preset: LightingPreset): SceneLightingSettings {
  if (preset === 'daylight') return {
    ...DEFAULT_SCENE_LIGHTING, preset, ambientColor: '#f4f8ff', ambientIntensity: 2.3,
    keyColor: '#fff7e8', keyIntensity: 3.8, fillColor: '#dcecff', fillIntensity: 0.8,
    environmentIntensity: 0.7, shadowOpacity: 0.2,
  };
  if (preset === 'warm') return {
    ...DEFAULT_SCENE_LIGHTING, preset, ambientColor: '#fff1dd', ambientIntensity: 1.8,
    keyColor: '#ffcb8d', keyIntensity: 3.4, fillColor: '#ee9d63', fillIntensity: 0.7,
    keyAzimuthDeg: 35, keyElevationDeg: 38, environmentIntensity: 0.45, shadowOpacity: 0.28,
  };
  if (preset === 'dramatic') return {
    ...DEFAULT_SCENE_LIGHTING, preset, ambientColor: '#b9c2e8', ambientIntensity: 0.9,
    keyColor: '#ffe0ba', keyIntensity: 4.2, fillColor: '#8ea9ff', fillIntensity: 0.35,
    keyAzimuthDeg: 130, keyElevationDeg: 32, environmentIntensity: 0.35, shadowOpacity: 0.38,
  };
  return { ...DEFAULT_SCENE_LIGHTING, preset: 'studio' };
}

export type PrimitiveKind =
  | 'box' | 'cylinder' | 'cone' | 'sphere' | 'prism' | 'pyramid'
  | 'torus' | 'capsule' | 'tetrahedron' | 'octahedron' | 'dodecahedron' | 'icosahedron'
  | 'rectangle2d' | 'circle2d' | 'ellipse2d' | 'polygon2d' | 'star2d' | 'ring2d' | 'customPolygon2d';
export type PrimitiveOperation = 'solid' | 'hole' | 'profile';
export type ParametricBooleanOperationKind = 'union' | 'subtract' | 'reverseSubtract' | 'intersection' | 'symmetricDifference' | 'weld';
export type PrimitiveTransformMode = 'translate' | 'rotate' | 'scale';
export type PrimitiveTransformSpace = 'world' | 'local';

export interface ParametricBooleanOperation {
  id: string;
  kind: ParametricBooleanOperationKind;
  leftPrimitiveId: string;
  rightPrimitiveId: string;
  weldToleranceMm: number;
}

export const BOOLEAN_OPERATION_KINDS: ParametricBooleanOperationKind[] = ['union', 'subtract', 'reverseSubtract', 'intersection', 'symmetricDifference', 'weld'];
export const BOOLEAN_OPERATION_LABELS: Record<ParametricBooleanOperationKind, string> = {
  union: 'Unión',
  subtract: 'Resta A − B',
  reverseSubtract: 'Resta B − A',
  intersection: 'Intersección',
  symmetricDifference: 'Diferencia simétrica',
  weld: 'Soldadura de vértices',
};

export const PRIMITIVE_KIND_GROUPS: Array<{ label: string; dimension: '2D' | '3D'; types: PrimitiveKind[] }> = [
  { label: 'Perfiles 2D', dimension: '2D', types: ['rectangle2d', 'circle2d', 'ellipse2d', 'polygon2d', 'star2d', 'ring2d', 'customPolygon2d'] },
  { label: 'Sólidos 3D', dimension: '3D', types: ['box', 'sphere', 'cylinder', 'cone', 'torus', 'capsule', 'prism', 'pyramid', 'tetrahedron', 'octahedron', 'dodecahedron', 'icosahedron'] },
];

export interface PrimitiveTransform {
  xMm: number;
  yMm: number;
  zMm: number;
  rotationXDeg: number;
  rotationYDeg: number;
  rotationZDeg: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

export interface ProfilePoint2D {
  xMm: number;
  yMm: number;
}

interface PrimitiveBase {
  id: string;
  name: string;
  operation: PrimitiveOperation;
  visible: boolean;
  color: string;
  surface: PrimitiveSurfaceSettings;
  faceDesigns: ParametricFaceDesign[];
  transform: PrimitiveTransform;
}

type PrimitiveGeometry =
  | { widthMm: number; heightMm: number; depthMm: number }
  | { topRadiusMm: number; bottomRadiusMm: number; heightMm: number; sides: number }
  | { radiusMm: number; heightMm: number; sides: number }
  | { radiusMm: number }
  | { radiusMm: number; tubeRadiusMm: number; radialSegments: number; tubularSegments: number }
  | { radiusMm: number; cylinderHeightMm: number; radialSegments: number; capSegments: number }
  | { radiusMm: number; detail: number }
  | { depthMm: number; widthMm: number; heightMm: number }
  | { depthMm: number; radiusMm: number }
  | { depthMm: number; radiusXmm: number; radiusYmm: number }
  | { depthMm: number; radiusMm: number; sides: number }
  | { depthMm: number; outerRadiusMm: number; innerRadiusMm: number; points: number }
  | { depthMm: number; innerRadiusMm: number; outerRadiusMm: number }
  | { depthMm: number; points: ProfilePoint2D[] };

export type ParametricPrimitive = PrimitiveBase & (
  | { type: 'box'; geometry: { widthMm: number; heightMm: number; depthMm: number } }
  | { type: 'cylinder'; geometry: { topRadiusMm: number; bottomRadiusMm: number; heightMm: number; sides: number } }
  | { type: 'cone'; geometry: { radiusMm: number; heightMm: number; sides: number } }
  | { type: 'sphere'; geometry: { radiusMm: number; widthSegments: number; heightSegments: number } }
  | { type: 'prism'; geometry: { radiusMm: number; heightMm: number; sides: number } }
  | { type: 'pyramid'; geometry: { radiusMm: number; heightMm: number; sides: number } }
  | { type: 'torus'; geometry: { radiusMm: number; tubeRadiusMm: number; radialSegments: number; tubularSegments: number } }
  | { type: 'capsule'; geometry: { radiusMm: number; cylinderHeightMm: number; radialSegments: number; capSegments: number } }
  | { type: 'tetrahedron' | 'octahedron' | 'dodecahedron' | 'icosahedron'; geometry: { radiusMm: number; detail: number } }
  | { type: 'rectangle2d'; geometry: { widthMm: number; heightMm: number; depthMm: number } }
  | { type: 'circle2d'; geometry: { radiusMm: number; depthMm: number } }
  | { type: 'ellipse2d'; geometry: { radiusXmm: number; radiusYmm: number; depthMm: number } }
  | { type: 'polygon2d'; geometry: { radiusMm: number; sides: number; depthMm: number } }
  | { type: 'star2d'; geometry: { outerRadiusMm: number; innerRadiusMm: number; points: number; depthMm: number } }
  | { type: 'ring2d'; geometry: { innerRadiusMm: number; outerRadiusMm: number; depthMm: number } }
  | { type: 'customPolygon2d'; geometry: { points: ProfilePoint2D[]; depthMm: number } }
);
export type ParametricProfilePrimitive = Extract<ParametricPrimitive, { type: 'rectangle2d' | 'circle2d' | 'ellipse2d' | 'polygon2d' | 'star2d' | 'ring2d' | 'customPolygon2d' }>;

export interface ParametricSolidsDocument {
  format: typeof PARAMETRIC_SOLIDS_FORMAT;
  version: typeof PARAMETRIC_SOLIDS_VERSION;
  id: string;
  title: string;
  units: 'mm';
  coordinateSystem: 'right-handed-y-up';
  primitives: ParametricPrimitive[];
  faceDesignAssets: ParametricFaceDesignAsset[];
  booleanOperations: ParametricBooleanOperation[];
  lighting: SceneLightingSettings;
}

const labels: Record<PrimitiveKind, string> = {
  box: 'Caja', cylinder: 'Cilindro', cone: 'Cono', sphere: 'Esfera', prism: 'Prisma regular', pyramid: 'Pirámide',
  torus: 'Toro', capsule: 'Cápsula', tetrahedron: 'Tetraedro', octahedron: 'Octaedro', dodecahedron: 'Dodecaedro', icosahedron: 'Icosaedro',
  rectangle2d: 'Rectángulo 2D', circle2d: 'Círculo 2D', ellipse2d: 'Elipse 2D', polygon2d: 'Polígono regular 2D', star2d: 'Estrella 2D', ring2d: 'Anillo 2D', customPolygon2d: 'Polígono editable 2D',
};

const twoDimensionalKinds: PrimitiveKind[] = ['rectangle2d', 'circle2d', 'ellipse2d', 'polygon2d', 'star2d', 'ring2d', 'customPolygon2d'];
const colors = ['#9b83d5', '#55a9bd', '#e1a85f', '#75ad83', '#d9798d', '#798dcc'];

function makeId(prefix: string) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`}`;
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function numeric(value: unknown, fallback: number, minimum: number, maximum: number, integer = false) {
  const parsed = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const bounded = Math.min(maximum, Math.max(minimum, parsed));
  return integer ? Math.round(bounded) : bounded;
}

function safeText(value: unknown, fallback: string, maximum: number) {
  if (typeof value !== 'string') return fallback;
  const text = value.trim().slice(0, maximum);
  return text || fallback;
}

function vector3(value: unknown, fallback: [number, number, number], normalize = false): [number, number, number] {
  const source = Array.isArray(value) && value.length === 3 ? value : fallback;
  const values = source.map((entry, index) => numeric(entry, fallback[index], -10000, 10000));
  const length = Math.hypot(values[0], values[1], values[2]);
  if (normalize && length < 1e-6) return fallback;
  return normalize ? [values[0] / length, values[1] / length, values[2] / length] : values as [number, number, number];
}

function normalizeFaceDesigns(value: unknown): ParametricFaceDesign[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > PARAMETRIC_FACE_DESIGNS_PER_PRIMITIVE_MAX) {
    throw new Error(`Cada pieza admite hasta ${PARAMETRIC_FACE_DESIGNS_PER_PRIMITIVE_MAX} diseños por cara.`);
  }
  return value.map((entry, index) => {
    if (!record(entry)) throw new Error(`El diseño por cara ${index + 1} no es válido.`);
    return {
      id: safeText(entry.id, makeId('face-design'), 100),
      assetId: safeText(entry.assetId, '', 100),
      ...(typeof entry.faceSignature === 'string' && entry.faceSignature.startsWith('face-v1:')
        ? { faceSignature: entry.faceSignature.slice(0, 160) } : {}),
      anchorLocal: vector3(entry.anchorLocal, [0, 0, 0]),
      normalLocal: vector3(entry.normalLocal, [0, 0, 1], true),
      tangentLocal: vector3(entry.tangentLocal, [1, 0, 0], true),
      offsetU: numeric(entry.offsetU, 0, -1, 1),
      offsetV: numeric(entry.offsetV, 0, -1, 1),
      fitRatio: numeric(entry.fitRatio, 0.9, 0.1, 1),
      rotationDeg: numeric(entry.rotationDeg, 0, -180, 180),
    };
  });
}

function normalizeFaceDesignAssets(value: unknown): ParametricFaceDesignAsset[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > PARAMETRIC_FACE_DESIGNS_MAX) {
    throw new Error(`El proyecto admite hasta ${PARAMETRIC_FACE_DESIGNS_MAX} diseños por cara.`);
  }
  return value.map((entry, index) => {
    if (!record(entry)) throw new Error(`La imagen del diseño por cara ${index + 1} no es válida.`);
    const dataUrl = typeof entry.dataUrl === 'string'
      && entry.dataUrl.length <= PARAMETRIC_TEXTURE_MAX_DATA_URL_CHARS
      && /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z\d+/]+=*$/i.test(entry.dataUrl)
      ? entry.dataUrl
      : '';
    if (!dataUrl) throw new Error(`La imagen del diseño por cara ${index + 1} no es compatible o supera el límite por archivo.`);
    return {
      id: safeText(entry.id, makeId('face-asset'), 100),
      name: safeText(entry.name, `Diseño ${index + 1}`, 120),
      dataUrl,
      aspectRatio: numeric(entry.aspectRatio, 1, 0.05, 20),
      width: numeric(entry.width, 512, 1, 512, true),
      height: numeric(entry.height, 512, 1, 512, true),
    };
  });
}

function normalizeSurface(value: unknown): PrimitiveSurfaceSettings {
  const source = record(value) ? value : {};
  const requestedPattern = source.pattern as SurfacePattern;
  const pattern: SurfacePattern = ['none', 'checker', 'stripes', 'dots', 'brick', 'wood', 'noise', 'image'].includes(requestedPattern)
    ? requestedPattern
    : 'none';
  const imageDataUrl = typeof source.imageDataUrl === 'string'
    && source.imageDataUrl.length <= PARAMETRIC_TEXTURE_MAX_DATA_URL_CHARS
    && /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z\d+/]+=*$/i.test(source.imageDataUrl)
    ? source.imageDataUrl
    : '';
  return {
    pattern: pattern === 'image' && !imageDataUrl ? 'none' : pattern,
    repeatX: numeric(source.repeatX, DEFAULT_PRIMITIVE_SURFACE.repeatX, 0.1, 20),
    repeatY: numeric(source.repeatY, DEFAULT_PRIMITIVE_SURFACE.repeatY, 0.1, 20),
    rotationDeg: numeric(source.rotationDeg, DEFAULT_PRIMITIVE_SURFACE.rotationDeg, -180, 180),
    roughness: numeric(source.roughness, DEFAULT_PRIMITIVE_SURFACE.roughness, 0, 1),
    metalness: numeric(source.metalness, DEFAULT_PRIMITIVE_SURFACE.metalness, 0, 1),
    bumpScale: numeric(source.bumpScale, DEFAULT_PRIMITIVE_SURFACE.bumpScale, 0, 2),
    imageDataUrl,
  };
}

function normalizeLighting(value: unknown): SceneLightingSettings {
  const source = record(value) ? value : {};
  const color = (entry: unknown, fallback: string) => typeof entry === 'string' && /^#[\da-f]{6}$/i.test(entry) ? entry : fallback;
  const preset = ['studio', 'daylight', 'warm', 'dramatic', 'custom'].includes(source.preset as string) ? source.preset as LightingPreset : DEFAULT_SCENE_LIGHTING.preset;
  return {
    preset,
    ambientColor: color(source.ambientColor, DEFAULT_SCENE_LIGHTING.ambientColor),
    ambientIntensity: numeric(source.ambientIntensity, DEFAULT_SCENE_LIGHTING.ambientIntensity, 0, 5),
    keyColor: color(source.keyColor, DEFAULT_SCENE_LIGHTING.keyColor),
    keyIntensity: numeric(source.keyIntensity, DEFAULT_SCENE_LIGHTING.keyIntensity, 0, 8),
    fillColor: color(source.fillColor, DEFAULT_SCENE_LIGHTING.fillColor),
    fillIntensity: numeric(source.fillIntensity, DEFAULT_SCENE_LIGHTING.fillIntensity, 0, 5),
    keyAzimuthDeg: numeric(source.keyAzimuthDeg, DEFAULT_SCENE_LIGHTING.keyAzimuthDeg, -180, 180),
    keyElevationDeg: numeric(source.keyElevationDeg, DEFAULT_SCENE_LIGHTING.keyElevationDeg, 5, 85),
    environmentIntensity: numeric(source.environmentIntensity, DEFAULT_SCENE_LIGHTING.environmentIntensity, 0, 2),
    shadowsEnabled: typeof source.shadowsEnabled === 'boolean' ? source.shadowsEnabled : DEFAULT_SCENE_LIGHTING.shadowsEnabled,
    shadowOpacity: numeric(source.shadowOpacity, DEFAULT_SCENE_LIGHTING.shadowOpacity, 0, 1),
  };
}

function transform(value: unknown): PrimitiveTransform {
  const source = record(value) ? value : {};
  return {
    xMm: numeric(source.xMm, 0, -10000, 10000),
    yMm: numeric(source.yMm, 0, -10000, 10000),
    zMm: numeric(source.zMm, 0, -10000, 10000),
    rotationXDeg: numeric(source.rotationXDeg, 0, -3600, 3600),
    rotationYDeg: numeric(source.rotationYDeg, 0, -3600, 3600),
    rotationZDeg: numeric(source.rotationZDeg, 0, -3600, 3600),
    scaleX: numeric(source.scaleX, 1, 0.01, 100),
    scaleY: numeric(source.scaleY, 1, 0.01, 100),
    scaleZ: numeric(source.scaleZ, 1, 0.01, 100),
  };
}

function normalizePoints(value: unknown): ProfilePoint2D[] {
  if (!Array.isArray(value)) return [{ xMm: -20, yMm: -18 }, { xMm: 20, yMm: -18 }, { xMm: 0, yMm: 20 }];
  if (value.length < 3 || value.length > PARAMETRIC_PROFILE_MAX_POINTS) {
    throw new Error(`El polígono editable debe tener entre 3 y ${PARAMETRIC_PROFILE_MAX_POINTS} vértices.`);
  }
  return value.map((point) => {
    const source = record(point) ? point : {};
    return { xMm: numeric(source.xMm, 0, -2500, 2500), yMm: numeric(source.yMm, 0, -2500, 2500) };
  });
}

function operationForProfile(type: PrimitiveKind, geometry: PrimitiveGeometry, operation: PrimitiveOperation) {
  return twoDimensionalKinds.includes(type) && 'depthMm' in geometry && geometry.depthMm === 0 && operation !== 'profile'
    ? 'profile'
    : operation;
}

function primitive(value: unknown, index: number): ParametricPrimitive {
  if (!record(value)) throw new Error(`La pieza ${index + 1} no es válida.`);
  const type = value.type as PrimitiveKind;
  const requestedOperation = value.operation as PrimitiveOperation;
  if (!Object.hasOwn(labels, type)) throw new Error(`La pieza ${index + 1} usa una forma no compatible.`);
  if (requestedOperation !== 'solid' && requestedOperation !== 'hole' && requestedOperation !== 'profile') throw new Error(`La operación de la pieza ${index + 1} no es compatible.`);
  const geometry = record(value.geometry) ? value.geometry : {};
  const base: PrimitiveBase = {
    id: safeText(value.id, makeId('piece'), 100),
    name: safeText(value.name, `${labels[type]} ${index + 1}`, 80),
    operation: requestedOperation,
    visible: typeof value.visible === 'boolean' ? value.visible : true,
    color: typeof value.color === 'string' && /^#[\da-f]{6}$/i.test(value.color) ? value.color : colors[index % colors.length],
    surface: normalizeSurface(value.surface),
    faceDesigns: normalizeFaceDesigns(value.faceDesigns),
    transform: transform(value.transform),
  };
  const finish = <T extends PrimitiveGeometry>(normalized: T) => ({ ...base, operation: operationForProfile(type, normalized, requestedOperation), type, geometry: normalized }) as ParametricPrimitive;
  if (type === 'box') return finish({ widthMm: numeric(geometry.widthMm, 40, 0.1, 5000), heightMm: numeric(geometry.heightMm, 28, 0.1, 5000), depthMm: numeric(geometry.depthMm, 36, 0.1, 5000) });
  if (type === 'cylinder') return finish({ topRadiusMm: numeric(geometry.topRadiusMm, 12, 0.1, 2500), bottomRadiusMm: numeric(geometry.bottomRadiusMm, 12, 0.1, 2500), heightMm: numeric(geometry.heightMm, 32, 0.1, 5000), sides: numeric(geometry.sides, 32, 8, 128, true) });
  if (type === 'cone') return finish({ radiusMm: numeric(geometry.radiusMm, 14, 0.1, 2500), heightMm: numeric(geometry.heightMm, 32, 0.1, 5000), sides: numeric(geometry.sides, 32, 8, 128, true) });
  if (type === 'sphere') return finish({ radiusMm: numeric(geometry.radiusMm, 14, 0.1, 2500), widthSegments: numeric(geometry.widthSegments, 32, 8, 128, true), heightSegments: numeric(geometry.heightSegments, 20, 6, 64, true) });
  if (type === 'prism') return finish({ radiusMm: numeric(geometry.radiusMm, 14, 0.1, 2500), heightMm: numeric(geometry.heightMm, 32, 0.1, 5000), sides: numeric(geometry.sides, 3, 3, 64, true) });
  if (type === 'pyramid') return finish({ radiusMm: numeric(geometry.radiusMm, 18, 0.1, 2500), heightMm: numeric(geometry.heightMm, 32, 0.1, 5000), sides: numeric(geometry.sides, 4, 3, 64, true) });
  if (type === 'torus') return finish({ radiusMm: numeric(geometry.radiusMm, 18, 0.1, 2500), tubeRadiusMm: numeric(geometry.tubeRadiusMm, 5, 0.1, 1000), radialSegments: numeric(geometry.radialSegments, 12, 3, 64, true), tubularSegments: numeric(geometry.tubularSegments, 48, 8, 128, true) });
  if (type === 'capsule') return finish({ radiusMm: numeric(geometry.radiusMm, 10, 0.1, 2000), cylinderHeightMm: numeric(geometry.cylinderHeightMm, 24, 0, 4000), radialSegments: numeric(geometry.radialSegments, 12, 3, 64, true), capSegments: numeric(geometry.capSegments, 6, 1, 32, true) });
  if (type === 'tetrahedron' || type === 'octahedron' || type === 'dodecahedron' || type === 'icosahedron') return finish({ radiusMm: numeric(geometry.radiusMm, 18, 0.1, 2500), detail: numeric(geometry.detail, 0, 0, 3, true) });
  if (type === 'rectangle2d') return finish({ widthMm: numeric(geometry.widthMm, 60, 0.1, 5000), heightMm: numeric(geometry.heightMm, 40, 0.1, 5000), depthMm: numeric(geometry.depthMm, 0, 0, 5000) });
  if (type === 'circle2d') return finish({ radiusMm: numeric(geometry.radiusMm, 22, 0.1, 2500), depthMm: numeric(geometry.depthMm, 0, 0, 5000) });
  if (type === 'ellipse2d') return finish({ radiusXmm: numeric(geometry.radiusXmm, 30, 0.1, 2500), radiusYmm: numeric(geometry.radiusYmm, 20, 0.1, 2500), depthMm: numeric(geometry.depthMm, 0, 0, 5000) });
  if (type === 'polygon2d') return finish({ radiusMm: numeric(geometry.radiusMm, 24, 0.1, 2500), sides: numeric(geometry.sides, 6, 3, 64, true), depthMm: numeric(geometry.depthMm, 0, 0, 5000) });
  if (type === 'star2d') {
    const outerRadiusMm = numeric(geometry.outerRadiusMm, 26, 0.1, 2500);
    return finish({ outerRadiusMm, innerRadiusMm: numeric(geometry.innerRadiusMm, 12, 0.1, outerRadiusMm), points: numeric(geometry.points, 5, 3, 32, true), depthMm: numeric(geometry.depthMm, 0, 0, 5000) });
  }
  if (type === 'ring2d') {
    const outerRadiusMm = numeric(geometry.outerRadiusMm, 24, 0.2, 2500);
    return finish({ innerRadiusMm: numeric(geometry.innerRadiusMm, 12, 0.1, Math.max(0.1, outerRadiusMm - 0.1)), outerRadiusMm, depthMm: numeric(geometry.depthMm, 0, 0, 5000) });
  }
  return finish({ depthMm: numeric(geometry.depthMm, 0, 0, 5000), points: normalizePoints(geometry.points) });
}

export function isTwoDimensionalPrimitive(type: PrimitiveKind): type is 'rectangle2d' | 'circle2d' | 'ellipse2d' | 'polygon2d' | 'star2d' | 'ring2d' | 'customPolygon2d';
export function isTwoDimensionalPrimitive(item: ParametricPrimitive): item is ParametricProfilePrimitive;
export function isTwoDimensionalPrimitive(value: PrimitiveKind | ParametricPrimitive) {
  const type = typeof value === 'string' ? value : value.type;
  return twoDimensionalKinds.includes(type);
}

export function normalizeParametricSolidsDocument(value: unknown): ParametricSolidsDocument {
  if (!record(value) || value.format !== PARAMETRIC_SOLIDS_FORMAT || ![1, 2, 3, 4, PARAMETRIC_SOLIDS_VERSION].includes(value.version as number)) {
    throw new Error('El archivo no es un modelo paramétrico de sólidos compatible.');
  }
  if (!Array.isArray(value.primitives) || value.primitives.length > PARAMETRIC_SOLIDS_MAX_PRIMITIVES) {
    throw new Error(`El modelo debe tener hasta ${PARAMETRIC_SOLIDS_MAX_PRIMITIVES} piezas.`);
  }
  const faceDesignAssets = normalizeFaceDesignAssets(value.faceDesignAssets);
  const primitives = value.primitives.map(primitive);
  const totalFaceDesigns = primitives.reduce((total, item) => total + item.faceDesigns.length, 0);
  if (totalFaceDesigns > PARAMETRIC_FACE_DESIGNS_MAX) throw new Error(`El proyecto admite hasta ${PARAMETRIC_FACE_DESIGNS_MAX} diseños por cara.`);
  const assetIds = new Set(faceDesignAssets.map((asset) => asset.id));
  if (assetIds.size !== faceDesignAssets.length) throw new Error('El proyecto contiene IDs de imágenes repetidos.');
  const faceDesignIds = new Set(primitives.flatMap((item) => item.faceDesigns.map((design) => design.id)));
  if (faceDesignIds.size !== totalFaceDesigns) throw new Error('El proyecto contiene IDs de diseños por cara repetidos.');
  if (primitives.some((item) => item.faceDesigns.some((design) => !assetIds.has(design.assetId)))) {
    throw new Error('Un diseño por cara referencia una imagen que no existe en el proyecto.');
  }
  const totalTextureChars = primitives.reduce((total, item) => total + item.surface.imageDataUrl.length, 0)
    + faceDesignAssets.reduce((total, asset) => total + asset.dataUrl.length, 0);
  if (totalTextureChars > PARAMETRIC_TEXTURES_MAX_TOTAL_CHARS) {
    throw new Error('El modelo supera el límite de imágenes de textura integradas. Reduce el número o el tamaño de las imágenes.');
  }
  const ids = new Set(primitives.map((item) => item.id));
  if (ids.size !== primitives.length) throw new Error('El modelo contiene IDs de pieza repetidos.');
  if (value.booleanOperations !== undefined && !Array.isArray(value.booleanOperations)) throw new Error('Las operaciones booleanas del modelo no son válidas.');
  const rawOperations = Array.isArray(value.booleanOperations) ? value.booleanOperations : [];
  if (rawOperations.length > PARAMETRIC_SOLIDS_MAX_BOOLEAN_OPERATIONS) {
    throw new Error(`El modelo admite hasta ${PARAMETRIC_SOLIDS_MAX_BOOLEAN_OPERATIONS} operaciones booleanas.`);
  }
  const operationIds = new Set<string>();
  const operatedPrimitiveIds = new Set<string>();
  const booleanOperations = rawOperations.map((entry, index): ParametricBooleanOperation => {
    if (!record(entry)) throw new Error(`La operación booleana ${index + 1} no es válida.`);
    const kind = entry.kind as ParametricBooleanOperationKind;
    if (!BOOLEAN_OPERATION_KINDS.includes(kind)) throw new Error(`La operación booleana ${index + 1} usa un tipo no compatible.`);
    const id = safeText(entry.id, makeId('boolean'), 100);
    const leftPrimitiveId = safeText(entry.leftPrimitiveId, '', 100);
    const rightPrimitiveId = safeText(entry.rightPrimitiveId, '', 100);
    if (!ids.has(leftPrimitiveId) || !ids.has(rightPrimitiveId) || leftPrimitiveId === rightPrimitiveId) {
      throw new Error(`La operación booleana ${index + 1} debe referirse a dos piezas distintas del modelo.`);
    }
    if (operatedPrimitiveIds.has(leftPrimitiveId) || operatedPrimitiveIds.has(rightPrimitiveId)) {
      throw new Error('Cada pieza puede pertenecer a una sola operación CSG. Separa las operaciones para evitar resultados ambiguos.');
    }
    if (operationIds.has(id)) throw new Error('El modelo contiene IDs de operación repetidos.');
    operationIds.add(id);
    operatedPrimitiveIds.add(leftPrimitiveId);
    operatedPrimitiveIds.add(rightPrimitiveId);
    return { id, kind, leftPrimitiveId, rightPrimitiveId, weldToleranceMm: numeric(entry.weldToleranceMm, 0.1, 0, 10) };
  });
  return {
    format: PARAMETRIC_SOLIDS_FORMAT,
    version: PARAMETRIC_SOLIDS_VERSION,
    id: safeText(value.id, makeId('model'), 100),
    title: safeText(value.title, 'Modelo paramétrico', 100),
    units: 'mm',
    coordinateSystem: 'right-handed-y-up',
    primitives,
    faceDesignAssets,
    booleanOperations,
    lighting: normalizeLighting(value.lighting),
  };
}

export function createEmptyParametricSolidsDocument(): ParametricSolidsDocument {
  return normalizeParametricSolidsDocument({
    format: PARAMETRIC_SOLIDS_FORMAT,
    version: PARAMETRIC_SOLIDS_VERSION,
    id: makeId('model'),
    title: 'Modelo paramétrico',
    units: 'mm',
    coordinateSystem: 'right-handed-y-up',
    primitives: [],
    faceDesignAssets: [],
    booleanOperations: [],
    lighting: DEFAULT_SCENE_LIGHTING,
  });
}

export function createParametricBooleanOperation(leftPrimitiveId: string, rightPrimitiveId: string, kind: ParametricBooleanOperationKind, weldToleranceMm = 0.1): ParametricBooleanOperation {
  return {
    id: makeId('boolean'),
    kind,
    leftPrimitiveId,
    rightPrimitiveId,
    weldToleranceMm: numeric(weldToleranceMm, 0.1, 0, 10),
  };
}

export function createParametricSolidsSample(): ParametricSolidsDocument {
  const model = createEmptyParametricSolidsDocument();
  model.title = 'Figura compuesta';
  model.primitives = [
    primitive({ id: 'base', name: 'Base', type: 'box', operation: 'solid', visible: true, color: '#9b83d5', transform: { xMm: 0, yMm: 17, zMm: 0 }, geometry: { widthMm: 96, heightMm: 34, depthMm: 72 } }, 0),
    primitive({ id: 'respaldo', name: 'Respaldo', type: 'box', operation: 'solid', visible: true, color: '#55a9bd', transform: { xMm: -32, yMm: 62, zMm: 0 }, geometry: { widthMm: 30, heightMm: 56, depthMm: 72 } }, 1),
    primitive({ id: 'perforacion', name: 'Perforación', type: 'cylinder', operation: 'hole', visible: true, color: '#e36c73', transform: { xMm: 25, yMm: 17, zMm: 0 }, geometry: { topRadiusMm: 9, bottomRadiusMm: 9, heightMm: 46, sides: 32 } }, 2),
  ];
  return model;
}

const defaultGeometry: Record<PrimitiveKind, Record<string, unknown>> = {
  box: { widthMm: 40, heightMm: 28, depthMm: 36 }, cylinder: { topRadiusMm: 12, bottomRadiusMm: 12, heightMm: 32, sides: 32 },
  cone: { radiusMm: 14, heightMm: 32, sides: 32 }, sphere: { radiusMm: 14, widthSegments: 32, heightSegments: 20 }, prism: { radiusMm: 14, heightMm: 32, sides: 6 },
  pyramid: { radiusMm: 18, heightMm: 32, sides: 4 }, torus: { radiusMm: 18, tubeRadiusMm: 5, radialSegments: 12, tubularSegments: 48 },
  capsule: { radiusMm: 10, cylinderHeightMm: 24, radialSegments: 12, capSegments: 6 },
  tetrahedron: { radiusMm: 18, detail: 0 }, octahedron: { radiusMm: 18, detail: 0 }, dodecahedron: { radiusMm: 18, detail: 0 }, icosahedron: { radiusMm: 18, detail: 0 },
  rectangle2d: { widthMm: 60, heightMm: 40, depthMm: 0 }, circle2d: { radiusMm: 22, depthMm: 0 }, ellipse2d: { radiusXmm: 30, radiusYmm: 20, depthMm: 0 },
  polygon2d: { radiusMm: 24, sides: 6, depthMm: 0 }, star2d: { outerRadiusMm: 26, innerRadiusMm: 12, points: 5, depthMm: 0 },
  ring2d: { innerRadiusMm: 12, outerRadiusMm: 24, depthMm: 0 },
  customPolygon2d: { depthMm: 0, points: [{ xMm: -20, yMm: -18 }, { xMm: 20, yMm: -18 }, { xMm: 0, yMm: 20 }] },
};

export function createParametricPrimitive(type: PrimitiveKind, operation: PrimitiveOperation, index: number, colorIndex = index): ParametricPrimitive {
  return primitive({
    id: makeId('piece'), name: `${labels[type]} ${index + 1}`, type, operation, visible: true,
    color: colors[colorIndex % colors.length], transform: { xMm: 0, yMm: 0, zMm: 0, scaleX: 1, scaleY: 1, scaleZ: 1 }, geometry: defaultGeometry[type],
  }, index);
}

function localHalfExtents(item: ParametricPrimitive) {
  if (item.type === 'sphere') return { x: item.geometry.radiusMm, y: item.geometry.radiusMm, z: item.geometry.radiusMm };
  if (item.type === 'box') return { x: item.geometry.widthMm / 2, y: item.geometry.heightMm / 2, z: item.geometry.depthMm / 2 };
  if (item.type === 'cylinder') return { x: Math.max(item.geometry.topRadiusMm, item.geometry.bottomRadiusMm), y: item.geometry.heightMm / 2, z: Math.max(item.geometry.topRadiusMm, item.geometry.bottomRadiusMm) };
  if (item.type === 'cone' || item.type === 'prism' || item.type === 'pyramid') return { x: item.geometry.radiusMm, y: item.geometry.heightMm / 2, z: item.geometry.radiusMm };
  if (item.type === 'torus') return { x: item.geometry.radiusMm + item.geometry.tubeRadiusMm, y: item.geometry.radiusMm + item.geometry.tubeRadiusMm, z: item.geometry.tubeRadiusMm };
  if (item.type === 'capsule') return { x: item.geometry.radiusMm, y: item.geometry.cylinderHeightMm / 2 + item.geometry.radiusMm, z: item.geometry.radiusMm };
  if (item.type === 'tetrahedron' || item.type === 'octahedron' || item.type === 'dodecahedron' || item.type === 'icosahedron') return { x: item.geometry.radiusMm, y: item.geometry.radiusMm, z: item.geometry.radiusMm };
  if (item.type === 'rectangle2d') return { x: item.geometry.widthMm / 2, y: item.geometry.heightMm / 2, z: item.geometry.depthMm / 2 };
  if (item.type === 'circle2d') return { x: item.geometry.radiusMm, y: item.geometry.radiusMm, z: item.geometry.depthMm / 2 };
  if (item.type === 'ellipse2d') return { x: item.geometry.radiusXmm, y: item.geometry.radiusYmm, z: item.geometry.depthMm / 2 };
  if (item.type === 'polygon2d') return { x: item.geometry.radiusMm, y: item.geometry.radiusMm, z: item.geometry.depthMm / 2 };
  if (item.type === 'star2d') return { x: item.geometry.outerRadiusMm, y: item.geometry.outerRadiusMm, z: item.geometry.depthMm / 2 };
  if (item.type === 'ring2d') return { x: item.geometry.outerRadiusMm, y: item.geometry.outerRadiusMm, z: item.geometry.depthMm / 2 };
  if (item.type === 'customPolygon2d') {
    const xs = item.geometry.points.map((point) => point.xMm);
    const ys = item.geometry.points.map((point) => point.yMm);
    return { x: (Math.max(...xs) - Math.min(...xs)) / 2, y: (Math.max(...ys) - Math.min(...ys)) / 2, z: item.geometry.depthMm / 2 };
  }
  return { x: 0, y: 0, z: 0 };
}

export function primitiveHalfExtents(item: ParametricPrimitive) {
  const base = localHalfExtents(item);
  const local = { x: base.x * Math.abs(item.transform.scaleX), y: base.y * Math.abs(item.transform.scaleY), z: base.z * Math.abs(item.transform.scaleZ) };
  const rx = Math.PI / 180 * item.transform.rotationXDeg;
  const ry = Math.PI / 180 * item.transform.rotationYDeg;
  const rz = Math.PI / 180 * item.transform.rotationZDeg;
  const sx = Math.sin(rx), cx = Math.cos(rx);
  const sy = Math.sin(ry), cy = Math.cos(ry);
  const sz = Math.sin(rz), cz = Math.cos(rz);
  const rotationRows = [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
  return {
    x: Math.abs(rotationRows[0][0]) * local.x + Math.abs(rotationRows[0][1]) * local.y + Math.abs(rotationRows[0][2]) * local.z,
    y: Math.abs(rotationRows[1][0]) * local.x + Math.abs(rotationRows[1][1]) * local.y + Math.abs(rotationRows[1][2]) * local.z,
    z: Math.abs(rotationRows[2][0]) * local.x + Math.abs(rotationRows[2][1]) * local.y + Math.abs(rotationRows[2][2]) * local.z,
  };
}

export type PrimitiveDimensionAxis = 'x' | 'y' | 'z';

/** Resize an editable geometry axis while keeping its primitive parameters intact. */
export function resizePrimitiveDimension(item: ParametricPrimitive, axis: PrimitiveDimensionAxis, deltaMm: number, currentAxisExtentMm: number) {
  if (!Number.isFinite(deltaMm) || Math.abs(deltaMm) < 0.0001) return item;
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  const proportionalDelta = (parameter: number) => currentAxisExtentMm > 0 ? deltaMm * parameter / currentAxisExtentMm : deltaMm / 2;
  const dimensionField = axis === 'x' ? 'widthMm' : axis === 'y' ? 'heightMm' : 'depthMm';

  if (item.type === 'box' || item.type === 'rectangle2d') {
    item.geometry[dimensionField] = clamp(item.geometry[dimensionField] + deltaMm, item.type === 'rectangle2d' && axis === 'z' ? 0 : 0.1, 5000);
    return item;
  }
  if (item.type === 'circle2d') {
    if (axis === 'z') item.geometry.depthMm = clamp(item.geometry.depthMm + deltaMm, 0, 5000);
    else item.geometry.radiusMm = clamp(item.geometry.radiusMm + proportionalDelta(item.geometry.radiusMm), 0.1, 2500);
    return item;
  }
  if (item.type === 'ellipse2d') {
    if (axis === 'z') item.geometry.depthMm = clamp(item.geometry.depthMm + deltaMm, 0, 5000);
    else if (axis === 'x') item.geometry.radiusXmm = clamp(item.geometry.radiusXmm + proportionalDelta(item.geometry.radiusXmm), 0.1, 2500);
    else item.geometry.radiusYmm = clamp(item.geometry.radiusYmm + proportionalDelta(item.geometry.radiusYmm), 0.1, 2500);
    return item;
  }
  if (item.type === 'polygon2d') {
    if (axis === 'z') item.geometry.depthMm = clamp(item.geometry.depthMm + deltaMm, 0, 5000);
    else if (currentAxisExtentMm > 0) item.geometry.radiusMm = clamp(item.geometry.radiusMm + deltaMm * item.geometry.radiusMm / currentAxisExtentMm, 0.1, 2500);
    return item;
  }
  if (item.type === 'star2d') {
    if (axis === 'z') item.geometry.depthMm = clamp(item.geometry.depthMm + deltaMm, 0, 5000);
    else if (currentAxisExtentMm > 0) {
      const minScale = Math.max(0.2 / item.geometry.outerRadiusMm, 0.1 / item.geometry.innerRadiusMm);
      const factor = Math.max(minScale, (currentAxisExtentMm + deltaMm) / currentAxisExtentMm);
      const safeFactor = Math.min(2500 / item.geometry.outerRadiusMm, factor);
      item.geometry.outerRadiusMm = clamp(item.geometry.outerRadiusMm * safeFactor, 0.1, 2500);
      item.geometry.innerRadiusMm = clamp(item.geometry.innerRadiusMm * safeFactor, 0.1, item.geometry.outerRadiusMm - 0.1);
    }
    return item;
  }
  if (item.type === 'ring2d') {
    if (axis === 'z') item.geometry.depthMm = clamp(item.geometry.depthMm + deltaMm, 0, 5000);
    else item.geometry.outerRadiusMm = clamp(item.geometry.outerRadiusMm + proportionalDelta(item.geometry.outerRadiusMm), item.geometry.innerRadiusMm + 0.1, 2500);
    return item;
  }
  if (item.type === 'customPolygon2d') {
    if (axis === 'z') {
      item.geometry.depthMm = clamp(item.geometry.depthMm + deltaMm, 0, 5000);
      return item;
    }
    const values = item.geometry.points.map((point) => axis === 'x' ? point.xMm : point.yMm);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const center = (min + max) / 2;
    const extent = max - min;
    if (extent > 0) {
      const factor = Math.max(0.1 / extent, (extent + deltaMm) / extent);
      item.geometry.points = item.geometry.points.map((point) => axis === 'x'
        ? { ...point, xMm: center + (point.xMm - center) * factor }
        : { ...point, yMm: center + (point.yMm - center) * factor });
    }
    return item;
  }
  if (item.type === 'cylinder') {
    if (axis === 'y') item.geometry.heightMm = clamp(item.geometry.heightMm + deltaMm, 0.1, 5000);
    else {
      const radiusDelta = proportionalDelta(Math.max(item.geometry.topRadiusMm, item.geometry.bottomRadiusMm));
      item.geometry.topRadiusMm = clamp(item.geometry.topRadiusMm + radiusDelta, 0.1, 2500);
      item.geometry.bottomRadiusMm = clamp(item.geometry.bottomRadiusMm + radiusDelta, 0.1, 2500);
    }
    return item;
  }
  if (item.type === 'cone' || item.type === 'prism' || item.type === 'pyramid') {
    if (axis === 'y') item.geometry.heightMm = clamp(item.geometry.heightMm + deltaMm, 0.1, 5000);
    else item.geometry.radiusMm = clamp(item.geometry.radiusMm + proportionalDelta(item.geometry.radiusMm), 0.1, 2500);
    return item;
  }
  if (item.type === 'sphere') {
    item.geometry.radiusMm = clamp(item.geometry.radiusMm + proportionalDelta(item.geometry.radiusMm), 0.1, 2500);
    return item;
  }
  if (item.type === 'torus') {
    if (axis === 'z') item.geometry.tubeRadiusMm = clamp(item.geometry.tubeRadiusMm + proportionalDelta(item.geometry.tubeRadiusMm), 0.1, 1000);
    else item.geometry.radiusMm = clamp(item.geometry.radiusMm + proportionalDelta(item.geometry.radiusMm + item.geometry.tubeRadiusMm), 0.1, 2500);
    return item;
  }
  if (item.type === 'capsule') {
    if (axis === 'y') item.geometry.cylinderHeightMm = clamp(item.geometry.cylinderHeightMm + deltaMm, 0, 4000);
    else item.geometry.radiusMm = clamp(item.geometry.radiusMm + proportionalDelta(item.geometry.radiusMm), 0.1, 2000);
    return item;
  }
  if (currentAxisExtentMm > 0) {
    item.geometry.radiusMm = clamp(item.geometry.radiusMm + deltaMm * item.geometry.radiusMm / currentAxisExtentMm, 0.1, 2500);
  }
  return item;
}

export function primitiveLabel(type: PrimitiveKind) {
  return labels[type];
}

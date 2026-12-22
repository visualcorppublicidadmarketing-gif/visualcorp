export type ModelSourceKind = 'procedural' | 'gltf' | 'channel-letter-procedural';

export type MaterialPresetId =
  | 'cotton_jersey'
  | 'caban_fleece'
  | 'granite_tile_02'
  | 'marble_01'
  | 'metal_plate_02'
  | 'ceramic_glossy'
  | 'frosted_glass'
  | 'none';

export interface ProductModelSpec {
  id: string;
  sourceKind: ModelSourceKind;
  /** Public URL under `public/` when `sourceKind === 'gltf'` (or optional fallback preview). */
  modelUrl?: string;
  materialPreset: MaterialPresetId;
  clothMotionEnabled: boolean;
  defaultDimensionsCm?: { width: number; height: number; depth?: number };
  fallbackToProcedural: boolean;
}

const BUILT_IN_HOODIE_MODEL_URL = '/public-site/models/premium-eco-hoodie.gltf';

export const STUDIO_HDRI_URL = '/public-site/3d/hdri/blocky_photo_studio_1k.hdr';

export const PRODUCT_MODEL_REGISTRY: Record<string, ProductModelSpec> = {
  camiseta: {
    id: 'camiseta',
    sourceKind: 'procedural',
    materialPreset: 'cotton_jersey',
    clothMotionEnabled: true,
    fallbackToProcedural: true,
  },
  'camiseta-cuello-v': {
    id: 'camiseta-cuello-v',
    sourceKind: 'procedural',
    materialPreset: 'cotton_jersey',
    clothMotionEnabled: true,
    fallbackToProcedural: true,
  },
  sudadera: {
    id: 'sudadera',
    sourceKind: 'gltf',
    modelUrl: BUILT_IN_HOODIE_MODEL_URL,
    materialPreset: 'caban_fleece',
    clothMotionEnabled: true,
    fallbackToProcedural: true,
  },
  'buzo-sin-capucha': {
    id: 'buzo-sin-capucha',
    sourceKind: 'procedural',
    materialPreset: 'caban_fleece',
    clothMotionEnabled: true,
    fallbackToProcedural: true,
  },
  polo: {
    id: 'polo',
    sourceKind: 'procedural',
    materialPreset: 'cotton_jersey',
    clothMotionEnabled: true,
    fallbackToProcedural: true,
  },
  taza: {
    id: 'taza',
    sourceKind: 'procedural',
    materialPreset: 'ceramic_glossy',
    clothMotionEnabled: false,
    defaultDimensionsCm: { width: 8.2, height: 9.5, depth: 8.2 },
    fallbackToProcedural: true,
  },
  jarro: {
    id: 'jarro',
    sourceKind: 'procedural',
    materialPreset: 'frosted_glass',
    clothMotionEnabled: false,
    defaultDimensionsCm: { width: 8.0, height: 15.0, depth: 8.0 },
    fallbackToProcedural: true,
  },
  tomatodo: {
    id: 'tomatodo',
    sourceKind: 'procedural',
    materialPreset: 'metal_plate_02',
    clothMotionEnabled: false,
    fallbackToProcedural: true,
  },
  gorra: {
    id: 'gorra',
    sourceKind: 'procedural',
    materialPreset: 'cotton_jersey',
    clothMotionEnabled: false,
    fallbackToProcedural: true,
  },
  bolsa: {
    id: 'bolsa',
    sourceKind: 'procedural',
    materialPreset: 'cotton_jersey',
    clothMotionEnabled: true,
    fallbackToProcedural: true,
  },
  rotulo: {
    id: 'rotulo',
    sourceKind: 'procedural',
    materialPreset: 'metal_plate_02',
    clothMotionEnabled: false,
    fallbackToProcedural: true,
  },
  corporeo: {
    id: 'corporeo',
    sourceKind: 'channel-letter-procedural',
    modelUrl: '/public-site/3d/models/corporeo-luminoso-letra-v.glb',
    materialPreset: 'metal_plate_02',
    clothMotionEnabled: false,
    defaultDimensionsCm: { width: 50, height: 60, depth: 8 },
    fallbackToProcedural: true,
  },
  'corporeo-luminoso': {
    id: 'corporeo-luminoso',
    sourceKind: 'channel-letter-procedural',
    modelUrl: '/public-site/3d/models/corporeo-luminoso-letra-v.glb',
    materialPreset: 'metal_plate_02',
    clothMotionEnabled: false,
    defaultDimensionsCm: { width: 50, height: 60, depth: 8 },
    fallbackToProcedural: true,
  },
  rollup: {
    id: 'rollup',
    sourceKind: 'procedural',
    materialPreset: 'none',
    clothMotionEnabled: false,
    defaultDimensionsCm: { width: 80, height: 200 },
    fallbackToProcedural: true,
  },
  'banner-arana': {
    id: 'banner-arana',
    sourceKind: 'procedural',
    materialPreset: 'none',
    clothMotionEnabled: false,
    defaultDimensionsCm: { width: 60, height: 160 },
    fallbackToProcedural: true,
  },
  'banner-en-a': {
    id: 'banner-en-a',
    sourceKind: 'procedural',
    materialPreset: 'none',
    clothMotionEnabled: false,
    fallbackToProcedural: true,
  },
  lapida: {
    id: 'lapida',
    sourceKind: 'gltf',
    modelUrl: '/public-site/3d/models/lapida-clasica-parametrica.glb',
    materialPreset: 'granite_tile_02',
    clothMotionEnabled: false,
    defaultDimensionsCm: { width: 76, height: 130, depth: 42 },
    fallbackToProcedural: true,
  },
  'placa-conmemorativa': {
    id: 'placa-conmemorativa',
    sourceKind: 'gltf',
    modelUrl: '/public-site/3d/models/placa-conmemorativa-parametrica.glb',
    materialPreset: 'marble_01',
    clothMotionEnabled: false,
    defaultDimensionsCm: { width: 42, height: 32, depth: 2 },
    fallbackToProcedural: true,
  },
};

export function getProductModelSpec(productId: string): ProductModelSpec {
  return (
    PRODUCT_MODEL_REGISTRY[productId] ?? {
      id: productId,
      sourceKind: 'procedural',
      materialPreset: 'none',
      clothMotionEnabled: false,
      fallbackToProcedural: true,
    }
  );
}

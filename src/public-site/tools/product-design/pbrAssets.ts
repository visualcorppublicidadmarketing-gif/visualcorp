import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { STUDIO_HDRI_URL, type MaterialPresetId } from './modelRegistry';

export type PbrMapSet = {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  repeat: [number, number];
  normalScale: number;
};

type PresetFileConfig = {
  dir: string;
  prefix: string;
  repeat: [number, number];
  normalScale: number;
};

const PRESET_FILES: Partial<Record<MaterialPresetId, PresetFileConfig>> = {
  cotton_jersey: {
    dir: '/public-site/3d/textures/cotton_jersey',
    prefix: 'cotton_jersey',
    repeat: [3, 3],
    normalScale: 0.32,
  },
  caban_fleece: {
    dir: '/public-site/3d/textures/caban_fleece',
    prefix: 'caban',
    repeat: [3.2, 3.2],
    normalScale: 0.38,
  },
  granite_tile_02: {
    dir: '/public-site/3d/textures/granite_tile_02',
    prefix: 'granite_tile_02',
    repeat: [1.5, 1.5],
    normalScale: 0.45,
  },
  marble_01: {
    dir: '/public-site/3d/textures/marble_01',
    prefix: 'marble_01',
    repeat: [1.2, 1.2],
    normalScale: 0.25,
  },
  metal_plate_02: {
    dir: '/public-site/3d/textures/metal_plate_02',
    prefix: 'metal_plate_02',
    repeat: [2, 2],
    normalScale: 0.3,
  },
};

const textureLoader = new THREE.TextureLoader();
const pbrCache = new Map<MaterialPresetId, Promise<PbrMapSet | null>>();

function loadSingleTexture(url: string, colorSpace: THREE.ColorSpace, repeat: [number, number]): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    textureLoader.load(
      url,
      (tex) => {
        tex.colorSpace = colorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeat[0], repeat[1]);
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      (err) => reject(err),
    );
  });
}

export function loadPbrMaterialMaps(preset: MaterialPresetId): Promise<PbrMapSet | null> {
  const cfg = PRESET_FILES[preset];
  if (!cfg) return Promise.resolve(null);

  const cached = pbrCache.get(preset);
  if (cached) return cached;

  const promise = Promise.all([
    loadSingleTexture(`${cfg.dir}/${cfg.prefix}_diffuse_1k.webp`, THREE.SRGBColorSpace, cfg.repeat),
    loadSingleTexture(`${cfg.dir}/${cfg.prefix}_nor_gl_1k.webp`, THREE.NoColorSpace, cfg.repeat),
    loadSingleTexture(`${cfg.dir}/${cfg.prefix}_rough_1k.webp`, THREE.NoColorSpace, cfg.repeat),
  ])
    .then(([map, normalMap, roughnessMap]): PbrMapSet => ({
      map,
      normalMap,
      roughnessMap,
      repeat: cfg.repeat,
      normalScale: cfg.normalScale,
    }))
    .catch(() => {
      pbrCache.delete(preset);
      return null;
    });

  pbrCache.set(preset, promise);
  return promise;
}

export async function loadStudioEnvironment(renderer: THREE.WebGLRenderer): Promise<THREE.Texture> {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const buildFallback = () => {
    const roomEnv = new RoomEnvironment();
    const target = pmrem.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    pmrem.dispose();
    return target.texture;
  };

  try {
    const loader = new RGBELoader();
    const hdr = await Promise.race([
      loader.loadAsync(STUDIO_HDRI_URL),
      new Promise<never>((_, reject) => {
        window.setTimeout(() => reject(new Error('HDRI timeout')), 4500);
      }),
    ]);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const target = pmrem.fromEquirectangular(hdr);
    hdr.dispose();
    pmrem.dispose();
    return target.texture;
  } catch {
    return buildFallback();
  }
}

export function applyPbrMapsToMaterial(
  mat: THREE.MeshStandardMaterial,
  maps: PbrMapSet | null,
  options?: { keepColorMap?: boolean },
): void {
  if (!maps) return;
  if (!options?.keepColorMap && !mat.map) {
    mat.map = maps.map;
  }
  mat.normalMap = maps.normalMap;
  mat.normalScale.set(maps.normalScale, maps.normalScale);
  mat.roughnessMap = maps.roughnessMap;
  mat.needsUpdate = true;
}

import * as THREE from 'three';
import opentype from 'opentype.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

export type ChannelLetterLightMode = 'none' | 'front' | 'halo' | 'both';

export type ChannelLetterVectorSource =
  | { kind: 'text'; text: string; fontBuffer?: ArrayBuffer | null; fontName?: string }
  | { kind: 'svg'; svgText: string; fileName?: string };

export interface ChannelLetterConfig {
  source: ChannelLetterVectorSource;
  depthMm: number;
  lightMode: ChannelLetterLightMode;
  faceColor: string;
  sideColor: string;
  ledColor: string;
  ledIntensity: number;
}

export const DEFAULT_CHANNEL_LETTER_CONFIG: ChannelLetterConfig = {
  source: { kind: 'text', text: 'VISUAL' },
  depthMm: 80,
  lightMode: 'both',
  faceColor: '#e5007e',
  sideColor: '#1e2028',
  ledColor: '#fff2cc',
  ledIntensity: 1.4,
};

/**
 * Checks whether an uploaded vector filename is supported natively in the browser
 * or requires converting to SVG outlines first (EPS / binary AI).
 */
export function classifyChannelLetterUpload(fileName: string): {
  kind: 'font' | 'svg' | 'needs-svg-conversion' | 'unsupported';
  message: string;
} {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.ttf') || lower.endsWith('.otf') || lower.endsWith('.woff')) {
    return { kind: 'font', message: `Fuente cargada: ${fileName}` };
  }
  if (lower.endsWith('.svg')) {
    return { kind: 'svg', message: `Vector SVG cargado: ${fileName}` };
  }
  if (lower.endsWith('.eps') || lower.endsWith('.ai')) {
    return {
      kind: 'needs-svg-conversion',
      message: 'Los archivos .EPS/.AI no se extruyen directo en el navegador: expórtalo como SVG (texto convertido a curvas) desde Illustrator o Affinity para extruirlo en 3D.',
    };
  }
  return {
    kind: 'unsupported',
    message: 'Formato no soportado. Usa .TTF, .OTF, .WOFF para tipografías o .SVG para logotipos.',
  };
}

function opentypeCommandsToShapes(font: opentype.Font, text: string, fontSize = 100): THREE.Shape[] {
  const safeText = (text || 'VC').trim().slice(0, 24) || 'VC';
  const path = font.getPath(safeText, 0, 0, fontSize);
  const svgPathData = path.toPathData(2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><path d="${svgPathData}"/></svg>`;
  return svgTextToShapes(svg);
}

function svgTextToShapes(svgText: string): THREE.Shape[] {
  const loader = new SVGLoader();
  const data = loader.parse(svgText);
  const shapes: THREE.Shape[] = [];
  for (const p of data.paths) {
    const pathShapes = SVGLoader.createShapes(p);
    for (const s of pathShapes) shapes.push(s);
  }
  return shapes;
}

function normalizeAndCenterGroup(group: THREE.Group, targetMaxWidth = 2.0): void {
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return;
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxSpan = Math.max(size.x, size.y, 0.001);
  const scale = targetMaxWidth / maxSpan;
  group.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
  group.scale.setScalar(scale);
}

function buildExtrudedBlockFromShapes(
  shapes: THREE.Shape[],
  config: ChannelLetterConfig,
  bodyMaterials: THREE.MeshStandardMaterial[],
  accentMaterials: THREE.MeshStandardMaterial[],
): THREE.Group {
  const wrapper = new THREE.Group();
  const content = new THREE.Group();
  const depth = Math.max(0.02, Math.min(0.45, config.depthMm / 250));

  const bodyMat = new THREE.MeshStandardMaterial({
    color: config.sideColor,
    roughness: 0.36,
    metalness: 0.55,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    color: config.faceColor,
    roughness: 0.22,
    metalness: 0.1,
    emissive: config.lightMode === 'front' || config.lightMode === 'both'
      ? new THREE.Color(config.ledColor)
      : new THREE.Color('#000000'),
    emissiveIntensity: config.lightMode === 'front' || config.lightMode === 'both'
      ? config.ledIntensity * 0.55
      : 0,
  });
  bodyMaterials.push(bodyMat);
  accentMaterials.push(faceMat);

  const extrudeGeo = new THREE.ExtrudeGeometry(shapes, {
    depth,
    bevelEnabled: true,
    bevelThickness: Math.min(0.015, depth * 0.12),
    bevelSize: Math.min(0.012, depth * 0.1),
    bevelSegments: 2,
    curveSegments: 10,
  });
  // Flip Y because SVG coordinates grow downward.
  extrudeGeo.scale(1, -1, 1);
  extrudeGeo.translate(0, 0, -depth / 2);
  extrudeGeo.computeVertexNormals();

  const bodyMesh = new THREE.Mesh(extrudeGeo, [faceMat, bodyMat]);
  bodyMesh.name = 'Body_Main';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  content.add(bodyMesh);

  if (config.lightMode === 'front' || config.lightMode === 'both') {
    const faceGeo = new THREE.ShapeGeometry(shapes, 10);
    faceGeo.scale(1, -1, 1);
    faceGeo.translate(0, 0, depth / 2 + 0.016);
    const ledFaceMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.15,
      metalness: 0,
      emissive: new THREE.Color(config.ledColor),
      emissiveIntensity: config.ledIntensity,
    });
    const ledFace = new THREE.Mesh(faceGeo, ledFaceMat);
    ledFace.name = 'LED_Emit_Cara';
    content.add(ledFace);
  }

  if (config.lightMode === 'halo' || config.lightMode === 'both') {
    const haloGeo = new THREE.ShapeGeometry(shapes, 10);
    haloGeo.scale(1.03, -1.03, 1);
    haloGeo.translate(0, 0, -depth / 2 - 0.025);
    const ledHaloMat = new THREE.MeshStandardMaterial({
      color: config.ledColor,
      roughness: 0.4,
      metalness: 0,
      transparent: true,
      opacity: 0.85,
      emissive: new THREE.Color(config.ledColor),
      emissiveIntensity: config.ledIntensity * 1.15,
      side: THREE.DoubleSide,
    });
    const ledHalo = new THREE.Mesh(haloGeo, ledHaloMat);
    ledHalo.name = 'LED_Emit_Halo';
    content.add(ledHalo);
  }

  normalizeAndCenterGroup(content, 2.0);
  wrapper.add(content);
  return wrapper;
}

/**
 * Generates a 3D channel letter / illuminated sign group from either:
 * - An uploaded TTF/OTF/WOFF font + editable text
 * - An uploaded SVG logo/vector
 * Returns null if no parseable vector geometry was produced so the viewer can fall back to the built-in GLB sample.
 */
export function buildChannelLetterGroup(
  config: ChannelLetterConfig,
  bodyMaterials: THREE.MeshStandardMaterial[],
  accentMaterials: THREE.MeshStandardMaterial[],
): THREE.Group | null {
  try {
    let shapes: THREE.Shape[] = [];
    if (config.source.kind === 'svg' && config.source.svgText.trim()) {
      shapes = svgTextToShapes(config.source.svgText);
    } else if (config.source.kind === 'text' && config.source.fontBuffer) {
      const font = opentype.parse(config.source.fontBuffer);
      shapes = opentypeCommandsToShapes(font, config.source.text);
    }
    if (shapes.length === 0) return null;
    return buildExtrudedBlockFromShapes(shapes, config, bodyMaterials, accentMaterials);
  } catch {
    return null;
  }
}

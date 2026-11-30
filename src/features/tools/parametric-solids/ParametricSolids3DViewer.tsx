import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { DIFFERENCE, ADDITION, Brush, Evaluator, INTERSECTION, REVERSE_SUBTRACTION, SUBTRACTION } from 'three-bvh-csg';
import type { CSGOperation } from 'three-bvh-csg';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ParametricBooleanOperation, ParametricBooleanOperationKind, ParametricFaceDesign, ParametricFaceDesignAsset, ParametricPrimitive, ParametricProfilePrimitive, ParametricSolidsDocument, PrimitiveDimensionAxis, PrimitiveKind, PrimitiveOperation, PrimitiveSurfaceSettings, PrimitiveTransform, PrimitiveTransformMode, PrimitiveTransformSpace } from './parametricSolidModel';
import { BOOLEAN_OPERATION_KINDS, BOOLEAN_OPERATION_LABELS, createParametricBooleanOperation, isTwoDimensionalPrimitive, primitiveLabel } from './parametricSolidModel';
import { createSurfacePatchResolver, detectSurfacePatch, geometryForSurfacePatch } from './parametricFaceDesignGeometry';

type FacePlacement = {
  type: PrimitiveKind;
  operation: PrimitiveOperation;
  point: [number, number, number];
  normal: [number, number, number];
};

export type FaceDesignPlacement = {
  primitiveId: string;
  anchorLocal: [number, number, number];
  normalLocal: [number, number, number];
  tangentLocal: [number, number, number];
  areaMm2: number;
  widthMm: number;
  heightMm: number;
  curved: boolean;
  faceSignature?: string;
};

type CameraView = 'perspective' | 'front' | 'side' | 'top';

type PerspectiveCameraSnapshot = {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  up: THREE.Vector3;
  target: THREE.Vector3;
  near: number;
  far: number;
  zoom: number;
};

type ProjectedDimension = {
  axis: PrimitiveDimensionAxis;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  labelX: number;
  labelY: number;
  text: string;
  value: number;
  geometryExtentMm: number;
  pixelsPerGeometryMm: number;
  screenAxisX: number;
  screenAxisY: number;
  scaleAxis: number;
};

type DimensionResizeDrag = {
  pointerId: number;
  primitiveId: string;
  axis: PrimitiveDimensionAxis;
  mesh: THREE.Mesh;
  startX: number;
  startY: number;
  screenAxisX: number;
  screenAxisY: number;
  pixelsPerGeometryMm: number;
  geometryExtentMm: number;
  scaleAxis: number;
  geometryDeltaMm: number;
};

type PieceContextMenu = {
  primitiveId: string;
  x: number;
  y: number;
  targetPrimitiveId: string;
  kind: ParametricBooleanOperationKind;
  weldToleranceMm: number;
};

interface ParametricSolids3DViewerProps {
  document: ParametricSolidsDocument;
  selectedPrimitiveId: string;
  selectedPrimitiveIds?: string[];
  selectionTool?: 'pointer' | 'box' | 'lasso';
  onSelectMany?: (ids: string[], additive: boolean) => void;
  animationPanel?: HTMLElement | null;
  pendingPlacement: { type: PrimitiveKind; operation: PrimitiveOperation } | null;
  pendingFaceDesign: boolean;
  transformMode: PrimitiveTransformMode;
  transformSpace: PrimitiveTransformSpace;
  translationSnapMm: number | null;
  rotationSnapDeg: number | null;
  scaleSnap: number | null;
  snapEnabled: boolean;
  snapStep: number;
  objectSnapEnabled: boolean;
  objectSnapDistanceMm: number;
  onSelect: (primitiveId: string) => void;
  onInspectFace?: (placement: FaceDesignPlacement | null) => void;
  onPlace: (placement: FacePlacement) => void;
  onPlaceFaceDesign: (placement: FaceDesignPlacement) => void;
  onTransformCommit: (primitiveId: string, transform: PrimitiveTransform) => void;
  onDimensionResizeCommit: (primitiveId: string, axis: PrimitiveDimensionAxis, geometryDeltaMm: number, currentAxisExtentMm: number) => void;
  onTransformModeChange: (mode: PrimitiveTransformMode) => void;
  onTransformSpaceChange: (space: PrimitiveTransformSpace) => void;
  onSnapEnabledChange: (enabled: boolean) => void;
  onSnapStepChange: (step: number) => void;
  onObjectSnapEnabledChange: (enabled: boolean) => void;
  onObjectSnapDistanceChange: (distanceMm: number) => void;
  onBooleanOperation: (operation: ParametricBooleanOperation) => void;
  onDuplicatePrimitive: (primitiveId: string) => void;
  onDeletePrimitive: (primitiveId: string) => void;
  onTogglePrimitiveVisibility: (primitiveId: string) => void;
  onCancelPlacement: () => void;
  onCancelFaceDesign: () => void;
}

function profileShapeFor(primitive: ParametricProfilePrimitive) {
  const shape = new THREE.Shape();
  if (primitive.type === 'rectangle2d') {
    const width = primitive.geometry.widthMm / 2;
    const height = primitive.geometry.heightMm / 2;
    shape.moveTo(-width, -height);
    shape.lineTo(width, -height);
    shape.lineTo(width, height);
    shape.lineTo(-width, height);
    shape.closePath();
    return shape;
  }
  if (primitive.type === 'circle2d') {
    shape.absarc(0, 0, primitive.geometry.radiusMm, 0, Math.PI * 2, false);
    return shape;
  }
  if (primitive.type === 'ellipse2d') {
    shape.absellipse(0, 0, primitive.geometry.radiusXmm, primitive.geometry.radiusYmm, 0, Math.PI * 2, false, 0);
    return shape;
  }
  if (primitive.type === 'polygon2d') {
    const { radiusMm, sides } = primitive.geometry;
    for (let index = 0; index < sides; index += 1) {
      const angle = -Math.PI / 2 + index * Math.PI * 2 / sides;
      const x = Math.cos(angle) * radiusMm;
      const y = Math.sin(angle) * radiusMm;
      if (index === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    return shape;
  }
  if (primitive.type === 'star2d') {
    const { outerRadiusMm, innerRadiusMm, points } = primitive.geometry;
    for (let index = 0; index < points * 2; index += 1) {
      const radius = index % 2 === 0 ? outerRadiusMm : innerRadiusMm;
      const angle = -Math.PI / 2 + index * Math.PI / points;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;
      if (index === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    return shape;
  }
  if (primitive.type === 'ring2d') {
    shape.absarc(0, 0, primitive.geometry.outerRadiusMm, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, Math.min(primitive.geometry.innerRadiusMm, primitive.geometry.outerRadiusMm - 0.1), 0, Math.PI * 2, true);
    shape.holes.push(hole);
    return shape;
  }
  if (primitive.type === 'customPolygon2d') {
    const xs = primitive.geometry.points.map((point) => point.xMm);
    const ys = primitive.geometry.points.map((point) => point.yMm);
    const centerX = (Math.max(...xs) + Math.min(...xs)) / 2;
    const centerY = (Math.max(...ys) + Math.min(...ys)) / 2;
    primitive.geometry.points.forEach((point, index) => {
      const x = point.xMm - centerX;
      const y = point.yMm - centerY;
      if (index === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    });
    shape.closePath();
  }
  return shape;
}

function geometryFor(primitive: ParametricPrimitive) {
  if (isTwoDimensionalPrimitive(primitive)) {
    const shape = profileShapeFor(primitive);
    if (primitive.geometry.depthMm <= 0) return new THREE.ShapeGeometry(shape, 32);
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: primitive.geometry.depthMm, steps: 1, bevelEnabled: false, curveSegments: 32 });
    geometry.translate(0, 0, -primitive.geometry.depthMm / 2);
    return geometry;
  }
  if (primitive.type === 'box') {
    return new THREE.BoxGeometry(primitive.geometry.widthMm, primitive.geometry.heightMm, primitive.geometry.depthMm);
  }
  if (primitive.type === 'cylinder') {
    return new THREE.CylinderGeometry(primitive.geometry.topRadiusMm, primitive.geometry.bottomRadiusMm, primitive.geometry.heightMm, primitive.geometry.sides);
  }
  if (primitive.type === 'cone') {
    return new THREE.ConeGeometry(primitive.geometry.radiusMm, primitive.geometry.heightMm, primitive.geometry.sides);
  }
  if (primitive.type === 'sphere') {
    return new THREE.SphereGeometry(primitive.geometry.radiusMm, primitive.geometry.widthSegments, primitive.geometry.heightSegments);
  }
  if (primitive.type === 'torus') {
    return new THREE.TorusGeometry(primitive.geometry.radiusMm, primitive.geometry.tubeRadiusMm, primitive.geometry.radialSegments, primitive.geometry.tubularSegments);
  }
  if (primitive.type === 'capsule') {
    return new THREE.CapsuleGeometry(primitive.geometry.radiusMm, primitive.geometry.cylinderHeightMm, primitive.geometry.capSegments, primitive.geometry.radialSegments);
  }
  if (primitive.type === 'tetrahedron') return new THREE.TetrahedronGeometry(primitive.geometry.radiusMm, primitive.geometry.detail);
  if (primitive.type === 'octahedron') return new THREE.OctahedronGeometry(primitive.geometry.radiusMm, primitive.geometry.detail);
  if (primitive.type === 'dodecahedron') return new THREE.DodecahedronGeometry(primitive.geometry.radiusMm, primitive.geometry.detail);
  if (primitive.type === 'icosahedron') return new THREE.IcosahedronGeometry(primitive.geometry.radiusMm, primitive.geometry.detail);
  if (primitive.type === 'prism') {
    return new THREE.CylinderGeometry(primitive.geometry.radiusMm, primitive.geometry.radiusMm, primitive.geometry.heightMm, primitive.geometry.sides);
  }
  if (primitive.type === 'pyramid') return new THREE.CylinderGeometry(0, primitive.geometry.radiusMm, primitive.geometry.heightMm, primitive.geometry.sides);
  throw new Error('La forma paramétrica no tiene una geometría 3D compatible.');
}

export { geometryFor as geometryForPrimitive };

function disposeObject(object: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh) && !(child instanceof THREE.LineSegments)) return;
    child.geometry.dispose();
    const childMaterials = Array.isArray(child.material) ? child.material : [child.material];
    childMaterials.forEach((material) => {
      materials.add(material);
      Object.values(material).forEach((value) => {
        if (value instanceof THREE.Texture) textures.add(value);
      });
    });
  });
  materials.forEach((material) => material.dispose());
  textures.forEach((texture) => texture.dispose());
  object.clear();
}

function disposeMaterial(material: THREE.Material) {
  const textures = new Set<THREE.Texture>();
  for (const value of Object.values(material)) {
    if (value instanceof THREE.Texture) textures.add(value);
  }
  textures.forEach((texture) => texture.dispose());
  material.dispose();
}

function createPatternCanvas(pattern: Exclude<PrimitiveSurfaceSettings['pattern'], 'none' | 'image'>) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#e5e5e5';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = '#777777';
  context.fillStyle = '#777777';
  context.lineWidth = 12;
  if (pattern === 'checker') {
    const size = 64;
    for (let y = 0; y < 4; y += 1) for (let x = 0; x < 4; x += 1) {
      context.fillStyle = (x + y) % 2 ? '#fafafa' : '#777777';
      context.fillRect(x * size, y * size, size, size);
    }
  } else if (pattern === 'stripes') {
    for (let offset = -256; offset < 512; offset += 52) {
      context.beginPath(); context.moveTo(offset, 0); context.lineTo(offset + 256, 256); context.stroke();
    }
  } else if (pattern === 'dots') {
    for (let y = 24; y < 256; y += 48) for (let x = 24; x < 256; x += 48) {
      context.beginPath(); context.arc(x, y, 11, 0, Math.PI * 2); context.fill();
    }
  } else if (pattern === 'brick') {
    context.lineWidth = 7;
    for (let y = 0; y <= 256; y += 64) {
      context.beginPath(); context.moveTo(0, y); context.lineTo(256, y); context.stroke();
    }
    for (let row = 0; row < 4; row += 1) {
      const offset = row % 2 ? 64 : 0;
      for (let x = offset; x <= 256; x += 128) {
        context.beginPath(); context.moveTo(x, row * 64); context.lineTo(x, (row + 1) * 64); context.stroke();
      }
    }
  } else if (pattern === 'wood') {
    context.lineWidth = 5;
    for (let row = 0; row < 7; row += 1) {
      context.beginPath();
      for (let x = 0; x <= 256; x += 8) {
        const y = row * 42 + Math.sin(x / 18 + row) * 7 + Math.sin(x / 7 + row * 2) * 2;
        if (x === 0) context.moveTo(x, y); else context.lineTo(x, y);
      }
      context.stroke();
    }
    context.lineWidth = 3;
    context.beginPath(); context.ellipse(76, 46, 34, 12, 0.2, 0, Math.PI * 2); context.stroke();
    context.beginPath(); context.ellipse(76, 46, 21, 6, 0.2, 0, Math.PI * 2); context.stroke();
  } else if (pattern === 'noise') {
    const image = context.createImageData(128, 128);
    let seed = 8731;
    for (let index = 0; index < image.data.length; index += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const value = 150 + (seed % 90);
      image.data[index] = value; image.data[index + 1] = value; image.data[index + 2] = value; image.data[index + 3] = 255;
    }
    const noise = document.createElement('canvas');
    noise.width = 128; noise.height = 128;
    noise.getContext('2d')?.putImageData(image, 0, 0);
    context.drawImage(noise, 0, 0, 256, 256);
  }
  return canvas;
}

function createSurfaceMap(primitive: ParametricPrimitive, onLoad: () => void, onError: () => void) {
  const settings = primitive.surface;
  if (settings.pattern === 'none') return null;
  let texture: THREE.Texture;
  if (settings.pattern === 'image') {
    if (!settings.imageDataUrl) return null;
    texture = new THREE.TextureLoader().load(settings.imageDataUrl, onLoad, undefined, onError);
  } else {
    const canvas = createPatternCanvas(settings.pattern);
    if (!canvas) return null;
    texture = new THREE.CanvasTexture(canvas);
  }
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(settings.repeatX, settings.repeatY);
  texture.rotation = THREE.MathUtils.degToRad(settings.rotationDeg);
  texture.center.set(0.5, 0.5);
  if (settings.pattern !== 'image') texture.needsUpdate = true;
  return texture;
}

function createPrimitiveMaterial(primitive: ParametricPrimitive, onTextureLoad: () => void, onTextureError: () => void, environmentIntensity: number, options: { transparent?: boolean; opacity?: number; depthWrite?: boolean; wireframe?: boolean } = {}) {
  let map: THREE.Texture | null = null;
  let bumpMap: THREE.Texture | null = null;
  map = createSurfaceMap(primitive, () => {
    if (map && bumpMap) {
      bumpMap.image = map.image;
      bumpMap.needsUpdate = true;
    }
    onTextureLoad();
  }, onTextureError);
  bumpMap = map && primitive.surface.bumpScale > 0 ? map.clone() : null;
  if (bumpMap) {
    bumpMap.colorSpace = THREE.NoColorSpace;
    bumpMap.needsUpdate = true;
  }
  return new THREE.MeshStandardMaterial({
    color: primitive.color,
    map,
    bumpMap,
    bumpScale: primitive.surface.bumpScale,
    roughness: primitive.surface.roughness,
    metalness: primitive.surface.metalness,
    envMapIntensity: environmentIntensity,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    depthWrite: options.depthWrite ?? true,
    wireframe: options.wireframe ?? false,
    side: THREE.DoubleSide,
  });
}

export function worldSurfacePatchMetrics(
  mesh: THREE.Mesh,
  patch: ReturnType<typeof detectSurfacePatch>,
  tangentLocal?: [number, number, number],
  rotationDeg = 0,
) {
  if (!patch) return null;
  mesh.updateWorldMatrix(true, false);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const linearMatrix = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld);
  const normal = patch.normal.clone().applyMatrix3(normalMatrix).normalize();
  let tangent = new THREE.Vector3(...(tangentLocal ?? patch.tangent.toArray() as [number, number, number]))
    .applyMatrix3(linearMatrix).projectOnPlane(normal).normalize();
  if (tangent.lengthSq() < 1e-8) tangent = patch.tangent.clone().applyMatrix3(linearMatrix).projectOnPlane(normal).normalize();
  tangent.applyAxisAngle(normal, THREE.MathUtils.degToRad(rotationDeg));
  const bitangent = normal.clone().cross(tangent).normalize();
  const center = patch.center.clone().applyMatrix4(mesh.matrixWorld);
  let minU = Infinity; let maxU = -Infinity; let minV = Infinity; let maxV = -Infinity;
  let areaMm2 = 0;
  let maxDepthMm = 0;
  patch.triangles.forEach((triangle) => {
    const [a, b, c] = triangle.vertices.map((vertex) => vertex.clone().applyMatrix4(mesh.matrixWorld));
    areaMm2 += b.clone().sub(a).cross(c.clone().sub(a)).length() * 0.5;
    [a, b, c].forEach((vertex) => {
      const relative = vertex.clone().sub(center);
      const u = relative.dot(tangent);
      const v = relative.dot(bitangent);
      minU = Math.min(minU, u); maxU = Math.max(maxU, u);
      minV = Math.min(minV, v); maxV = Math.max(maxV, v);
      maxDepthMm = Math.max(maxDepthMm, Math.abs(relative.dot(normal)));
    });
  });
  return {
    center, normal, tangent, bitangent,
    widthMm: Math.max(0.01, maxU - minU),
    heightMm: Math.max(0.01, maxV - minV),
    areaMm2,
    maxDepthMm,
  };
}

function createFaceDesignDecal(
  mesh: THREE.Mesh,
  patchResolver: ReturnType<typeof createSurfacePatchResolver>,
  design: ParametricFaceDesign,
  asset: ParametricFaceDesignAsset,
  textures: Map<string, THREE.Texture>,
  onTextureLoad: () => void,
  onTextureError: () => void,
) {
  const patch = patchResolver.restore(design.anchorLocal, design.normalLocal, design.tangentLocal, design.faceSignature);
  if (!patch) return null;
  // Offsets use the unrotated tangent frame so U/V stay stable while the decal rotates.
  const baseMetrics = worldSurfacePatchMetrics(mesh, patch, design.tangentLocal);
  if (!baseMetrics) return null;
  const metrics = worldSurfacePatchMetrics(mesh, patch, design.tangentLocal, design.rotationDeg);
  if (!metrics) return null;

  let width = metrics.widthMm * design.fitRatio;
  let height = metrics.heightMm * design.fitRatio;
  if (width / height > asset.aspectRatio) width = height * asset.aspectRatio;
  else height = width / asset.aspectRatio;
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 0.05 || height < 0.05) return null;

  const patchGeometry = geometryForSurfacePatch(patch);
  const patchSource = new THREE.Mesh(patchGeometry, new THREE.MeshBasicMaterial());
  mesh.updateWorldMatrix(true, false);
  patchSource.matrix.copy(mesh.matrix);
  patchSource.matrixWorld.copy(mesh.matrixWorld);
  patchSource.matrixAutoUpdate = false;
  const orientationMatrix = new THREE.Matrix4().makeBasis(metrics.tangent, metrics.bitangent, metrics.normal);
  const orientation = new THREE.Euler().setFromRotationMatrix(orientationMatrix, 'XYZ');
  const transformLinear = new THREE.Matrix3().setFromMatrix4(mesh.matrixWorld);
  const maximumScale = Math.max(
    new THREE.Vector3(1, 0, 0).applyMatrix3(transformLinear).length(),
    new THREE.Vector3(0, 1, 0).applyMatrix3(transformLinear).length(),
    new THREE.Vector3(0, 0, 1).applyMatrix3(transformLinear).length(),
  );
  const depth = Math.max(0.25, metrics.maxDepthMm * 2 + 0.25, patch.maxDepthMm * maximumScale * 2 + 0.25);
  const size = new THREE.Vector3(width, height, depth);
  const projectorPoint = metrics.center.clone()
    .addScaledVector(baseMetrics.tangent, baseMetrics.widthMm * (design.offsetU ?? 0))
    .addScaledVector(baseMetrics.bitangent, baseMetrics.heightMm * (design.offsetV ?? 0))
    .addScaledVector(metrics.normal, 0.02);
  let geometry: THREE.BufferGeometry;
  try {
    geometry = new DecalGeometry(patchSource, projectorPoint, orientation, size);
  } catch {
    patchGeometry.dispose();
    patchSource.material.dispose();
    return null;
  }
  patchGeometry.dispose();
  patchSource.material.dispose();
  if (!geometry.getAttribute('position')?.count) {
    geometry.dispose();
    return null;
  }
  geometry.translate(metrics.normal.x * 0.02, metrics.normal.y * 0.02, metrics.normal.z * 0.02);

  let map = textures.get(asset.id);
  if (!map) {
    map = new THREE.TextureLoader().load(asset.dataUrl, onTextureLoad, undefined, onTextureError);
    map.colorSpace = THREE.SRGBColorSpace;
    map.name = asset.name;
    textures.set(asset.id, map);
  }
  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const decal = new THREE.Mesh(geometry, material);
  decal.renderOrder = 3;
  decal.userData.faceDesignId = design.id;
  return decal;
}

function setSelected(mesh: THREE.Mesh, selected: boolean) {
  const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  materials.forEach((material) => {
    if (!(material instanceof THREE.MeshStandardMaterial)) return;
    material.emissive.set(selected ? '#51245f' : '#000000');
    material.emissiveIntensity = selected ? 0.28 : 0;
  });
}

function makeBrush(primitive: ParametricPrimitive) {
  const geometry = geometryFor(primitive);
  geometry.clearGroups();
  const transform = new THREE.Object3D();
  transform.position.set(primitive.transform.xMm, primitive.transform.yMm, primitive.transform.zMm);
  transform.rotation.set(
    THREE.MathUtils.degToRad(primitive.transform.rotationXDeg),
    THREE.MathUtils.degToRad(primitive.transform.rotationYDeg),
    THREE.MathUtils.degToRad(primitive.transform.rotationZDeg),
  );
  transform.scale.set(primitive.transform.scaleX, primitive.transform.scaleY, primitive.transform.scaleZ);
  transform.updateMatrix();
  geometry.applyMatrix4(transform.matrix);
  const brush = new Brush(geometry, new THREE.MeshStandardMaterial({ color: '#9b83d5', roughness: 0.56 }));
  brush.updateMatrixWorld(true);
  brush.prepareGeometry();
  return brush;
}

function disposeBrush(brush: Brush) {
  brush.disposeCacheData();
  brush.geometry.dispose();
  const materials = Array.isArray(brush.material) ? brush.material : [brush.material];
  materials.forEach((material) => material.dispose());
}

function booleanOperationFor(kind: ParametricBooleanOperationKind): CSGOperation {
  if (kind === 'subtract') return SUBTRACTION;
  if (kind === 'reverseSubtract') return REVERSE_SUBTRACTION;
  if (kind === 'intersection') return INTERSECTION;
  if (kind === 'symmetricDifference') return DIFFERENCE;
  return ADDITION;
}

function canUseBooleanGeometry(primitive: ParametricPrimitive | undefined): primitive is ParametricPrimitive {
  return Boolean(primitive && primitive.visible && primitive.operation !== 'profile' && (!isTwoDimensionalPrimitive(primitive) || primitive.geometry.depthMm > 0));
}

function availableBooleanTargets(document: ParametricSolidsDocument, sourceId: string) {
  const currentOperation = document.booleanOperations.find((operation) => operation.leftPrimitiveId === sourceId || operation.rightPrimitiveId === sourceId);
  const pairedId = currentOperation
    ? currentOperation.leftPrimitiveId === sourceId ? currentOperation.rightPrimitiveId : currentOperation.leftPrimitiveId
    : '';
  const occupied = new Set(document.booleanOperations.flatMap((operation) => [operation.leftPrimitiveId, operation.rightPrimitiveId]));
  return document.primitives.filter((item) => item.id !== sourceId && canUseBooleanGeometry(item) && (!occupied.has(item.id) || item.id === pairedId));
}

function intervalGap(minA: number, maxA: number, minB: number, maxB: number) {
  return maxA < minB ? minB - maxA : maxB < minA ? minA - maxB : 0;
}

function closestFaceSnapDelta(moving: THREE.Box3, target: THREE.Box3, toleranceMm: number) {
  let best: { axis: 0 | 1 | 2; delta: number } | null = null;
  for (const axis of [0, 1, 2] as const) {
    const otherAxes = ([0, 1, 2] as const).filter((value) => value !== axis);
    if (otherAxes.some((otherAxis) => intervalGap(moving.min.getComponent(otherAxis), moving.max.getComponent(otherAxis), target.min.getComponent(otherAxis), target.max.getComponent(otherAxis)) > toleranceMm)) continue;
    const candidates = [target.min.getComponent(axis) - moving.max.getComponent(axis), target.max.getComponent(axis) - moving.min.getComponent(axis)];
    for (const delta of candidates) {
      if (Math.abs(delta) > toleranceMm || (best && Math.abs(delta) >= Math.abs(best.delta))) continue;
      best = { axis, delta };
    }
  }
  return best;
}

function dimensionName(primitive: ParametricPrimitive, axis: PrimitiveDimensionAxis) {
  if (primitive.type === 'sphere') return `Diámetro ${axis.toUpperCase()}`;
  if (primitive.type === 'torus') return axis === 'z' ? 'Espesor' : `Diámetro exterior ${axis.toUpperCase()}`;
  if (primitive.type === 'cylinder' || primitive.type === 'cone' || primitive.type === 'prism' || primitive.type === 'pyramid') {
    return axis === 'y' ? 'Alto' : `Diámetro ${axis.toUpperCase()}`;
  }
  if (primitive.type === 'capsule') return axis === 'y' ? 'Alto' : `Diámetro ${axis.toUpperCase()}`;
  return axis === 'x' ? 'Ancho' : axis === 'y' ? 'Alto' : 'Fondo';
}

function formatDimension(value: number) {
  return `${Number(value.toFixed(3)).toLocaleString('es-EC', { maximumFractionDigits: 3 })} mm`;
}

function buildBooleanPreview(primitives: ParametricPrimitive[], booleanOperations: ParametricBooleanOperation[]) {
  const visible = primitives.filter((item) => item.visible);
  const visibleById = new Map(visible.map((item) => [item.id, item]));
  const activeOperations = booleanOperations.filter((operation) => canUseBooleanGeometry(visibleById.get(operation.leftPrimitiveId)) && canUseBooleanGeometry(visibleById.get(operation.rightPrimitiveId)));
  const consumedIds = new Set(activeOperations.flatMap((operation) => [operation.leftPrimitiveId, operation.rightPrimitiveId]));
  const solids = visible.filter((item) => item.operation === 'solid' && !consumedIds.has(item.id));
  const holes = visible.filter((item) => item.operation === 'hole' && !consumedIds.has(item.id));
  const ownedBrushes = new Set<Brush>();
  const evaluator = new Evaluator();
  evaluator.useGroups = false;
  const results: Brush[] = [];
  try {
    for (const operation of activeOperations) {
      const left = makeBrush(visibleById.get(operation.leftPrimitiveId)!);
      const right = makeBrush(visibleById.get(operation.rightPrimitiveId)!);
      ownedBrushes.add(left);
      ownedBrushes.add(right);
      const result = evaluator.evaluate(left, right, booleanOperationFor(operation.kind));
      ownedBrushes.add(result);
      if (operation.kind === 'weld') {
        const positionOnlyGeometry = new THREE.BufferGeometry();
        positionOnlyGeometry.setAttribute('position', result.geometry.getAttribute('position').clone());
        const sourceIndex = result.geometry.getIndex();
        if (sourceIndex) positionOnlyGeometry.setIndex(sourceIndex.clone());
        const mergedGeometry = mergeVertices(positionOnlyGeometry, Math.max(operation.weldToleranceMm, 1e-6));
        positionOnlyGeometry.dispose();
        result.geometry.dispose();
        result.geometry = mergedGeometry;
        result.geometry.computeVertexNormals();
        result.markUpdated();
        result.prepareGeometry();
      }
      result.geometry.computeBoundingBox();
      if (!result.geometry.boundingBox?.isEmpty()) results.push(result);
    }

    for (const primitive of solids) {
      const brush = makeBrush(primitive);
      ownedBrushes.add(brush);
      results.push(brush);
    }
    if (!results.length) throw new Error('Las operaciones no dejan volumen visible. Revisa la intersección o las piezas activas.');

    let result = results[0];
    for (let index = 1; index < results.length; index += 1) {
      result = evaluator.evaluate(result, results[index], ADDITION);
      ownedBrushes.add(result);
    }

    for (const primitive of holes) {
      const cutter = makeBrush(primitive);
      ownedBrushes.add(cutter);
      result = evaluator.evaluate(result, cutter, SUBTRACTION);
      ownedBrushes.add(result);
    }

    result.geometry.computeBoundingBox();
    if (result.geometry.boundingBox?.isEmpty()) throw new Error('Las operaciones no dejan volumen visible. Revisa la intersección o las piezas activas.');
    return result.geometry.clone();
  } finally {
    ownedBrushes.forEach(disposeBrush);
  }
}

export function ParametricSolids3DViewer({ document, selectedPrimitiveId, selectedPrimitiveIds, selectionTool = 'pointer', onSelectMany, animationPanel, pendingPlacement, pendingFaceDesign, transformMode, transformSpace, translationSnapMm, rotationSnapDeg, scaleSnap, snapEnabled, snapStep, objectSnapEnabled, objectSnapDistanceMm, onSelect, onInspectFace, onPlace, onPlaceFaceDesign, onTransformCommit, onDimensionResizeCommit, onTransformModeChange, onTransformSpaceChange, onSnapEnabledChange, onSnapStepChange, onObjectSnapEnabledChange, onObjectSnapDistanceChange, onBooleanOperation, onDuplicatePrimitive, onDeletePrimitive, onTogglePrimitiveVisibility, onCancelPlacement, onCancelFaceDesign }: ParametricSolids3DViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewerWrapRef = useRef<HTMLDivElement>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const selectionPathRef = useRef<SVGPathElement>(null);
  const selectionToolRef = useRef(selectionTool);
  selectionToolRef.current = selectionTool;
  const selectedPrimitiveIdRef = useRef(selectedPrimitiveId);
  const modelRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.Camera | null>(null);
  const perspectiveCameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthographicCameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const perspectiveSnapshotRef = useRef<PerspectiveCameraSnapshot | null>(null);
  const homePerspectiveSnapshotRef = useRef<PerspectiveCameraSnapshot | null>(null);
  const cameraViewRef = useRef<CameraView>('perspective');
  const orthographicFitRef = useRef<{ width: number; height: number } | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const attachedMeshRef = useRef<THREE.Mesh | null>(null);
  const transformDirtyRef = useRef(false);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const ambientLightRef = useRef<THREE.HemisphereLight | null>(null);
  const keyLightRef = useRef<THREE.DirectionalLight | null>(null);
  const fillLightRef = useRef<THREE.DirectionalLight | null>(null);
  const shadowGroundRef = useRef<THREE.Mesh | null>(null);
  const selectableMeshesRef = useRef<THREE.Mesh[]>([]);
  const surfaceMeshesRef = useRef<THREE.Mesh[]>([]);
  const selectionOverlayRef = useRef<THREE.LineSegments | null>(null);
  const resizeDragRef = useRef<DimensionResizeDrag | null>(null);
  const compositeModeRef = useRef(false);
  const documentRef = useRef(document);
  const pendingRef = useRef(pendingPlacement);
  const pendingFaceDesignRef = useRef(pendingFaceDesign);
  const transformModeRef = useRef(transformMode);
  const objectSnapSettingsRef = useRef({ enabled: objectSnapEnabled, distanceMm: objectSnapDistanceMm });
  const callbacksRef = useRef({ onSelect, onSelectMany, onInspectFace, onPlace, onPlaceFaceDesign, onTransformCommit, onDimensionResizeCommit, onTransformModeChange, onTransformSpaceChange, onCancelPlacement, onCancelFaceDesign, onObjectSnapEnabledChange, onObjectSnapDistanceChange, onBooleanOperation, onDuplicatePrimitive, onDeletePrimitive, onTogglePrimitiveVisibility });
  const renderRef = useRef<() => void>(() => {});
  const stopPresentationRef = useRef<() => void>(() => {});
  const fitCameraRef = useRef<() => void>(() => {});
  const reducedMotionRef = useRef(false);
  const presentationPlayingRef = useRef(false);
  const explodedViewRef = useRef(false);
  const [error, setError] = useState('');
  const [cameraView, setCameraView] = useState<CameraView>('perspective');
  const [presentationPlaying, setPresentationPlaying] = useState(false);
  const [presentationSpeed, setPresentationSpeed] = useState(1);
  const [isExplodedView, setIsExplodedView] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [dimensions, setDimensions] = useState<ProjectedDimension[]>([]);
  const [overlayViewport, setOverlayViewport] = useState({ width: 1, height: 1 });
  const [pieceMenu, setPieceMenu] = useState<PieceContextMenu | null>(null);
  const dimensionMarkerId = useId().replace(/:/g, '');
  selectedPrimitiveIdRef.current = selectedPrimitiveId;
  pendingRef.current = pendingPlacement;
  pendingFaceDesignRef.current = pendingFaceDesign;
  transformModeRef.current = transformMode;
  objectSnapSettingsRef.current = { enabled: objectSnapEnabled, distanceMm: objectSnapDistanceMm };
  callbacksRef.current = { onSelect, onSelectMany, onInspectFace, onPlace, onPlaceFaceDesign, onTransformCommit, onDimensionResizeCommit, onTransformModeChange, onTransformSpaceChange, onCancelPlacement, onCancelFaceDesign, onObjectSnapEnabledChange, onObjectSnapDistanceChange, onBooleanOperation, onDuplicatePrimitive, onDeletePrimitive, onTogglePrimitiveVisibility };
  cameraViewRef.current = cameraView;
  explodedViewRef.current = isExplodedView;
  documentRef.current = document;
  const visiblePrimitives = document.primitives.filter((item) => item.visible);
  const hasCsgComposition = document.booleanOperations.length > 0
    || (visiblePrimitives.some((item) => item.operation === 'solid') && visiblePrimitives.some((item) => item.operation === 'hole'));
  const canExplodeView = !hasCsgComposition
    && visiblePrimitives.filter((item) => item.operation === 'solid' || item.operation === 'profile').length > 1;
  stopPresentationRef.current = () => {
    if (!presentationPlayingRef.current) return;
    presentationPlayingRef.current = false;
    const controls = controlsRef.current;
    if (controls) controls.autoRotate = false;
    rendererRef.current?.setAnimationLoop(null);
    setPresentationPlaying(false);
    renderRef.current();
  };
  const clearDimensions = () => setDimensions((current) => current.length ? [] : current);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotionPreference = () => {
      reducedMotionRef.current = query.matches;
      setPrefersReducedMotion(query.matches);
      if (query.matches) stopPresentationRef.current();
    };
    syncMotionPreference();
    query.addEventListener('change', syncMotionPreference);
    const pauseWhenHidden = () => {
      if (window.document.visibilityState === 'hidden') stopPresentationRef.current();
    };
    window.document.addEventListener('visibilitychange', pauseWhenHidden);
    return () => {
      query.removeEventListener('change', syncMotionPreference);
      window.document.removeEventListener('visibilitychange', pauseWhenHidden);
    };
  }, []);

  useEffect(() => {
    if (!pendingFaceDesign) return;
    transformControlsRef.current?.detach();
    attachedMeshRef.current = null;
  }, [pendingFaceDesign]);

  useEffect(() => {
    if (!pieceMenu) return undefined;
    const menu = contextMenuRef.current;
    menu?.querySelector<HTMLElement>('button, select, input')?.focus();
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu?.contains(event.target)) setPieceMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setPieceMenu(null);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pieceMenu?.primitiveId]);

  const openPieceMenu = (primitiveId: string, clientX: number, clientY: number) => {
    const wrap = viewerWrapRef.current;
    if (!wrap) return;
    const bounds = wrap.getBoundingClientRect();
    const currentOperation = documentRef.current.booleanOperations.find((operation) => operation.leftPrimitiveId === primitiveId || operation.rightPrimitiveId === primitiveId);
    const eligibleTargets = availableBooleanTargets(documentRef.current, primitiveId);
    setPieceMenu({
      primitiveId,
      x: Math.max(8, Math.min(clientX - bounds.left, bounds.width - 326)),
      y: Math.max(8, Math.min(clientY - bounds.top, bounds.height - 388)),
      targetPrimitiveId: eligibleTargets[0]?.id ?? '',
      kind: currentOperation?.kind ?? 'union',
      weldToleranceMm: currentOperation?.weldToleranceMm ?? 0.1,
    });
  };

  const applyContextOperation = () => {
    if (!pieceMenu || !pieceMenu.targetPrimitiveId || pieceMenu.primitiveId === pieceMenu.targetPrimitiveId) return;
    callbacksRef.current.onBooleanOperation(createParametricBooleanOperation(pieceMenu.primitiveId, pieceMenu.targetPrimitiveId, pieceMenu.kind, pieceMenu.weldToleranceMm));
    setPieceMenu(null);
  };

  const updateDimensionPreview = (event: ReactPointerEvent<SVGGElement>) => {
    if (explodedViewRef.current) return;
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || drag.pixelsPerGeometryMm < 0.15) return;
    event.preventDefault();
    const projectedDelta = (event.clientX - drag.startX) * drag.screenAxisX + (event.clientY - drag.startY) * drag.screenAxisY;
    const minDelta = Math.max(-drag.geometryExtentMm + 0.1, -drag.geometryExtentMm * 0.99);
    const maxDelta = 7000 - drag.geometryExtentMm;
    const geometryDeltaMm = THREE.MathUtils.clamp(projectedDelta / drag.pixelsPerGeometryMm * 2, minDelta, maxDelta);
    drag.geometryDeltaMm = geometryDeltaMm;
    const axisIndex = drag.axis === 'x' ? 0 : drag.axis === 'y' ? 1 : 2;
    drag.mesh.scale.setComponent(axisIndex, drag.scaleAxis * (drag.geometryExtentMm + geometryDeltaMm) / drag.geometryExtentMm);
    renderRef.current();
  };

  const finishDimensionResize = (event: ReactPointerEvent<SVGGElement>, commit: boolean) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    resizeDragRef.current = null;
    const axisIndex = drag.axis === 'x' ? 0 : drag.axis === 'y' ? 1 : 2;
    drag.mesh.scale.setComponent(axisIndex, drag.scaleAxis);
    if (controlsRef.current) controlsRef.current.enabled = true;
    renderRef.current();
    if (commit && Math.abs(drag.geometryDeltaMm) >= 0.05) {
      callbacksRef.current.onDimensionResizeCommit(drag.primitiveId, drag.axis, drag.geometryDeltaMm, drag.geometryExtentMm);
    }
  };

  const beginDimensionResize = (event: ReactPointerEvent<SVGGElement>, dimension: ProjectedDimension) => {
    if (event.button !== 0 || pendingRef.current || pendingFaceDesignRef.current || explodedViewRef.current || dimension.pixelsPerGeometryMm < 0.15) return;
    const mesh = selectableMeshesRef.current.find((item) => item.userData.parametricPrimitiveId === selectedPrimitiveIdRef.current);
    const primitiveId = mesh?.userData.parametricPrimitiveId;
    if (!mesh || typeof primitiveId !== 'string') return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as SVGGElement & { setPointerCapture(pointerId: number): void }).setPointerCapture(event.pointerId);
    if (controlsRef.current) controlsRef.current.enabled = false;
    resizeDragRef.current = {
      pointerId: event.pointerId,
      primitiveId,
      axis: dimension.axis,
      mesh,
      startX: event.clientX,
      startY: event.clientY,
      screenAxisX: dimension.screenAxisX,
      screenAxisY: dimension.screenAxisY,
      pixelsPerGeometryMm: dimension.pixelsPerGeometryMm,
      geometryExtentMm: dimension.geometryExtentMm,
      scaleAxis: Math.abs(mesh.scale.getComponent(dimension.axis === 'x' ? 0 : dimension.axis === 'y' ? 1 : 2)),
      geometryDeltaMm: 0,
    };
  };

  const handleDimensionKeyDown = (event: ReactKeyboardEvent<SVGGElement>, dimension: ProjectedDimension) => {
    if (explodedViewRef.current) return;
    if (!['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    const direction = event.key === 'ArrowUp' || event.key === 'ArrowRight' ? 1 : -1;
    const stepMm = event.shiftKey ? 10 : 1;
    const scale = dimension.scaleAxis || 1;
    callbacksRef.current.onDimensionResizeCommit(selectedPrimitiveIdRef.current, dimension.axis, direction * stepMm / scale, dimension.geometryExtentMm);
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
    } catch {
      setError('El navegador no pudo iniciar WebGL. El proyecto sigue editable desde las propiedades y la lista de piezas.');
      return undefined;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = documentRef.current.lighting.shadowsEnabled;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.domElement.className = 'parametric-solids__canvas';
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute('aria-label', 'Vista 3D. Haz clic en una pieza para seleccionarla; al elegir una forma, haz clic sobre una cara para colocarla.');
    host.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#141824');
    let environmentTarget: ReturnType<THREE.PMREMGenerator['fromScene']> | null = null;
    const environment = new RoomEnvironment();
    let pmremGenerator: THREE.PMREMGenerator | null = null;
    try {
      pmremGenerator = new THREE.PMREMGenerator(renderer);
      environmentTarget = pmremGenerator.fromScene(environment, 0.04);
      scene.environment = environmentTarget.texture;
    } catch {
      // PBR surfaces remain usable without image-based environment lighting on limited GPUs.
    } finally {
      environment.dispose();
      pmremGenerator?.dispose();
    }
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50000);
    camera.position.set(185, 145, 210);
    const orthographicCamera = new THREE.OrthographicCamera(-250, 250, 250, -250, 0.1, 50000);
    perspectiveCameraRef.current = camera;
    orthographicCameraRef.current = orthographicCamera;
    cameraRef.current = camera;
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.target.set(0, 42, 0);
    controls.minDistance = 8;
    controls.maxDistance = 30000;
    controls.update();
    perspectiveSnapshotRef.current = {
      position: camera.position.clone(),
      quaternion: camera.quaternion.clone(),
      up: camera.up.clone(),
      target: controls.target.clone(),
      near: camera.near,
      far: camera.far,
      zoom: camera.zoom,
    };
    homePerspectiveSnapshotRef.current = {
      position: camera.position.clone(),
      quaternion: camera.quaternion.clone(),
      up: camera.up.clone(),
      target: controls.target.clone(),
      near: camera.near,
      far: camera.far,
      zoom: camera.zoom,
    };
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.78);
    scene.add(transformControls.getHelper());

    const ambientLight = new THREE.HemisphereLight(0xe9edff, 0x252536, 2.1);
    scene.add(ambientLight);
    const keyLight = new THREE.DirectionalLight(0xffe6c5, 3.2);
    keyLight.position.set(150, 220, 135);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -240;
    keyLight.shadow.camera.right = 240;
    keyLight.shadow.camera.top = 240;
    keyLight.shadow.camera.bottom = -240;
    keyLight.shadow.camera.near = 0.1;
    keyLight.shadow.camera.far = 1800;
    keyLight.shadow.bias = -0.00035;
    keyLight.shadow.normalBias = 0.025;
    keyLight.shadow.intensity = 0.65;
    scene.add(keyLight);
    scene.add(keyLight.target);
    const fillLight = new THREE.DirectionalLight(0x9cb9ff, 1.2);
    fillLight.position.set(-160, 80, -80);
    scene.add(fillLight);
    const grid = new THREE.GridHelper(500, 50, '#6d7182', '#353a4a');
    grid.position.y = -0.2;
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMaterials.forEach((material) => { material.transparent = true; material.opacity = 0.34; });
    scene.add(grid);

    const shadowGround = new THREE.Mesh(new THREE.PlaneGeometry(100000, 100000), new THREE.ShadowMaterial({ color: '#111522', opacity: documentRef.current.lighting.shadowOpacity }));
    shadowGround.rotation.x = -Math.PI / 2;
    shadowGround.position.y = -0.22;
    shadowGround.receiveShadow = true;
    shadowGround.visible = documentRef.current.lighting.shadowsEnabled;
    scene.add(shadowGround);

    const model = new THREE.Group();
    scene.add(model);
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerStart: { x: number; y: number; pointerId: number } | null = null;
    const render = () => {
      const activeCamera = cameraRef.current ?? camera;
      activeCamera.updateMatrixWorld();
      model.updateMatrixWorld(true);
      renderer.render(scene, activeCamera);
      const rect = renderer.domElement.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      setOverlayViewport((current) => current.width === width && current.height === height ? current : { width, height });

      const selectedId = selectedPrimitiveIdRef.current;
      const mesh = selectableMeshesRef.current.find((item) => item.userData.parametricPrimitiveId === selectedId);
      const primitive = documentRef.current.primitives.find((item) => item.id === selectedId && item.visible);
      if (!mesh || !primitive || pendingRef.current) {
        clearDimensions();
        return;
      }

      mesh.updateWorldMatrix(true, false);
      if (mesh.geometry.boundingBox === null) mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox;
      if (!bounds || bounds.isEmpty()) {
        clearDimensions();
        return;
      }
      const min = bounds.min;
      const max = bounds.max;
      const extent = max.clone().sub(min);
      const cameraLocal = activeCamera.getWorldPosition(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld.clone().invert());
      const project = (point: THREE.Vector3) => {
        const ndc = point.project(activeCamera);
        return { x: (ndc.x + 1) * width / 2, y: (1 - ndc.y) * height / 2, depth: ndc.z };
      };
      const axisKeys = ['x', 'y', 'z'] as const;
      const nextDimensions: ProjectedDimension[] = [];
      axisKeys.forEach((axis, axisIndex) => {
        const geometryExtentMm = extent.getComponent(axisIndex);
        const scaleAxis = Math.abs(mesh.scale.getComponent(axisIndex));
        if (geometryExtentMm * scaleAxis < 0.001) return;
        const start = new THREE.Vector3((min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2);
        const end = start.clone();
        const cameraComponent = cameraLocal.getComponent(axisIndex);
        start.setComponent(axisIndex, min.getComponent(axisIndex));
        end.setComponent(axisIndex, max.getComponent(axisIndex));
        for (let otherAxis = 0; otherAxis < 3; otherAxis += 1) {
          if (otherAxis === axisIndex) continue;
          const middle = (min.getComponent(otherAxis) + max.getComponent(otherAxis)) / 2;
          const towardCamera = cameraLocal.getComponent(otherAxis) >= middle;
          const edge = towardCamera ? max.getComponent(otherAxis) : min.getComponent(otherAxis);
          start.setComponent(otherAxis, edge);
          end.setComponent(otherAxis, edge);
        }
        const startScreen = project(mesh.localToWorld(start.clone()));
        const endScreen = project(mesh.localToWorld(end.clone()));
        if (startScreen.depth < -1 || startScreen.depth > 1 || endScreen.depth < -1 || endScreen.depth > 1) return;
        const lineX = endScreen.x - startScreen.x;
        const lineY = endScreen.y - startScreen.y;
        const lineLength = Math.hypot(lineX, lineY);
        if (lineLength < 2) return;
        const sample = end.clone().setComponent(axisIndex, end.getComponent(axisIndex) + 1);
        const sampleScreen = project(mesh.localToWorld(sample));
        const sampleDx = sampleScreen.x - endScreen.x;
        const sampleDy = sampleScreen.y - endScreen.y;
        const pixelsPerGeometryMm = Math.hypot(sampleDx, sampleDy);
        const labelSide = axis === 'y' ? -1 : 1;
        const midX = (startScreen.x + endScreen.x) / 2;
        const midY = (startScreen.y + endScreen.y) / 2;
        const labelOffset = 13 * labelSide;
        const value = geometryExtentMm * scaleAxis;
        nextDimensions.push({
          axis,
          startX: startScreen.x,
          startY: startScreen.y,
          endX: endScreen.x,
          endY: endScreen.y,
          labelX: midX - lineY / lineLength * labelOffset,
          labelY: midY + lineX / lineLength * labelOffset,
          text: `${dimensionName(primitive, axis)} · ${formatDimension(value)}`,
          value,
          geometryExtentMm,
          pixelsPerGeometryMm,
          screenAxisX: pixelsPerGeometryMm > 0 ? sampleDx / pixelsPerGeometryMm : 0,
          screenAxisY: pixelsPerGeometryMm > 0 ? sampleDy / pixelsPerGeometryMm : 0,
          scaleAxis,
        });
      });
      setDimensions(nextDimensions);
    };
    const pointerNdc = (event: Pick<MouseEvent, 'clientX' | 'clientY'>) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, cameraRef.current ?? camera);
      return true;
    };
    const inspectFaceHit = (hit: THREE.Intersection<THREE.Object3D> | undefined): FaceDesignPlacement | null => {
      if (!hit || !(hit.object instanceof THREE.Mesh) || typeof hit.object.userData.parametricPrimitiveId !== 'string'
        || hit.object.userData.compositeSurface || typeof hit.faceIndex !== 'number') return null;
      const patch = detectSurfacePatch(hit.object.geometry, hit.faceIndex);
      const metrics = worldSurfacePatchMetrics(hit.object, patch);
      if (!patch || !metrics || !Number.isFinite(metrics.areaMm2) || metrics.areaMm2 <= 0) return null;
      return {
        primitiveId: hit.object.userData.parametricPrimitiveId,
        anchorLocal: patch.center.toArray() as [number, number, number],
        normalLocal: patch.normal.toArray() as [number, number, number],
        tangentLocal: patch.tangent.toArray() as [number, number, number],
        areaMm2: metrics.areaMm2,
        widthMm: metrics.widthMm,
        heightMm: metrics.heightMm,
        curved: patch.curved,
        ...(!patch.curved ? { faceSignature: patch.signature } : {}),
      };
    };
    const canvas = renderer.domElement;
    let region: { pointerId: number; mode: 'box' | 'lasso'; points: THREE.Vector2[]; additive: boolean } | null = null;
    const regionPoint = (event: PointerEvent) => {
      const bounds = canvas.getBoundingClientRect();
      return new THREE.Vector2(
        THREE.MathUtils.clamp(event.clientX - bounds.left, 0, bounds.width),
        THREE.MathUtils.clamp(event.clientY - bounds.top, 0, bounds.height),
      );
    };
    const handleRegionStart = (event: PointerEvent) => {
      const mode = selectionToolRef.current;
      if (mode === 'pointer' || pendingRef.current || pendingFaceDesignRef.current || event.altKey || event.button !== 0 || !event.isPrimary) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      stopPresentationRef.current();
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      region = { pointerId: event.pointerId, mode, points: [regionPoint(event)], additive: event.shiftKey };
    };
    const polygonForRegion = (active: NonNullable<typeof region>) => {
      if (active.mode === 'lasso') return active.points;
      const a = active.points[0];
      const b = active.points[active.points.length - 1];
      return [a, new THREE.Vector2(b.x, a.y), b, new THREE.Vector2(a.x, b.y)];
    };
    const handleRegionMove = (event: PointerEvent) => {
      if (!region || region.pointerId !== event.pointerId) return;
      event.stopImmediatePropagation();
      const point = regionPoint(event);
      if (region.mode === 'box') region.points[1] = point;
      else if (point.distanceTo(region.points[region.points.length - 1]) >= 2) region.points.push(point);
      const polygon = polygonForRegion(region);
      selectionPathRef.current?.setAttribute('d', 'M' + polygon.map(({ x, y }) => [x, y].join(',')).join('L') + 'Z');
    };
    const cancelRegion = () => {
      const active = region;
      region = null;
      if (active && canvas.hasPointerCapture(active.pointerId)) canvas.releasePointerCapture(active.pointerId);
      selectionPathRef.current?.removeAttribute('d');
    };
    const handleRegionEnd = (event: PointerEvent) => {
      if (!region || region.pointerId !== event.pointerId) return;
      event.stopImmediatePropagation();
      handleRegionMove(event);
      const active = region;
      const polygon = polygonForRegion(active);
      cancelRegion();
      const bounds = canvas.getBoundingClientRect();
      const view = cameraRef.current ?? camera;
      view.updateMatrixWorld();
      const contains = (point: THREE.Vector3) => {
        let inside = false;
        for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
          const a = polygon[i];
          const b = polygon[j];
          if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
        }
        return inside;
      };
      const ids = new Set<string>();
      if (polygon.length >= 3) selectableMeshesRef.current.forEach((mesh) => {
        const id = mesh.userData.parametricPrimitiveId;
        if (typeof id !== 'string' || !mesh.visible) return;
        mesh.geometry.computeBoundingBox();
        mesh.updateWorldMatrix(true, false);
        const center = mesh.geometry.boundingBox?.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld).project(view);
        if (!center || Math.abs(center.z) > 1) return;
        center.set((center.x + 1) * bounds.width / 2, (1 - center.y) * bounds.height / 2, center.z);
        if (contains(center)) ids.add(id);
      });
      callbacksRef.current.onInspectFace?.(null);
      callbacksRef.current.onSelectMany?.([...ids], active.additive);
    };
    const handleRegionCancel = (event: PointerEvent) => {
      if (region?.pointerId === event.pointerId) cancelRegion();
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (event.altKey || event.button !== 0 || !event.isPrimary) return;
      pointerStart = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
    };
    const handlePointerUp = (event: PointerEvent) => {
      const start = pointerStart;
      pointerStart = null;
      if (!start || start.pointerId !== event.pointerId || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6 || !pointerNdc(event)) return;
      const pending = pendingRef.current;
      if (pending) {
        const hit = raycaster.intersectObjects(surfaceMeshesRef.current, false)[0];
        if (!hit) return;
        const normal = hit.face?.normal?.clone();
        if (!normal) return;
        normal.applyMatrix3(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
        callbacksRef.current.onPlace({ type: pending.type, operation: pending.operation, point: [hit.point.x, hit.point.y, hit.point.z], normal: [normal.x, normal.y, normal.z] });
        return;
      }
      if (pendingFaceDesignRef.current) {
        const hit = raycaster.intersectObjects(surfaceMeshesRef.current, false)[0];
        if (!hit) return;
        const placementInfo = inspectFaceHit(hit);
        if (!placementInfo) {
          setError('Para colocar un diseño, selecciona una pieza paramétrica individual. La vista booleana debe separarse antes de editar sus caras.');
          return;
        }
        setError('');
        callbacksRef.current.onPlaceFaceDesign(placementInfo);
        return;
      }
      const hit = raycaster.intersectObjects(selectableMeshesRef.current, false)[0];
      const primitiveId = hit?.object.userData.parametricPrimitiveId;
      if (event.shiftKey && callbacksRef.current.onSelectMany && typeof primitiveId === 'string') {
        callbacksRef.current.onSelectMany([primitiveId], true);
        callbacksRef.current.onInspectFace?.(null);
        return;
      }
      callbacksRef.current.onSelect(typeof primitiveId === 'string' ? primitiveId : '');
      callbacksRef.current.onInspectFace?.(inspectFaceHit(hit));
    };
    const handleContextMenu = (event: MouseEvent) => {
      event.preventDefault();
      if (pendingRef.current || pendingFaceDesignRef.current || !pointerNdc(event)) return;
      const hit = raycaster.intersectObjects(selectableMeshesRef.current, false)[0];
      const primitiveId = hit?.object.userData.parametricPrimitiveId;
      if (typeof primitiveId !== 'string') return;
      callbacksRef.current.onSelect(primitiveId);
      openPieceMenu(primitiveId, event.clientX, event.clientY);
    };
    const handlePointerCancel = () => { pointerStart = null; };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && region) { cancelRegion(); return; }
      if (event.key === 'Escape' && pendingFaceDesignRef.current) callbacksRef.current.onCancelFaceDesign();
      else if (event.key === 'Escape' && pendingRef.current) callbacksRef.current.onCancelPlacement();
      const isContextMenuKey = event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey);
      if (isContextMenuKey && event.target === renderer.domElement && selectedPrimitiveIdRef.current) {
        event.preventDefault();
        const bounds = renderer.domElement.getBoundingClientRect();
        openPieceMenu(selectedPrimitiveIdRef.current, bounds.left + Math.min(40, bounds.width / 2), bounds.top + Math.min(40, bounds.height / 2));
        return;
      }
      if (pendingRef.current || pendingFaceDesignRef.current || explodedViewRef.current || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, button, [contenteditable="true"]')) return;
      const key = event.key.toLowerCase();
      if (key === 'g') callbacksRef.current.onTransformModeChange('translate');
      if (key === 'r') callbacksRef.current.onTransformModeChange('rotate');
      if (key === 's') callbacksRef.current.onTransformModeChange('scale');
    };
    const handleDraggingChanged = (event: { value: unknown }) => {
      const isDragging = event.value === true;
      controls.enabled = !isDragging;
      if (isDragging) transformDirtyRef.current = false;
      render();
    };
    const handleControlsStart = () => stopPresentationRef.current();
    const handleObjectChange = () => {
      const mesh = attachedMeshRef.current;
      const outline = selectionOverlayRef.current;
      const snapSettings = objectSnapSettingsRef.current;
      if (mesh && transformModeRef.current === 'translate' && snapSettings.enabled && snapSettings.distanceMm > 0) {
        mesh.updateWorldMatrix(true, false);
        const movingBounds = new THREE.Box3().setFromObject(mesh);
        let best: { delta: THREE.Vector3; distance: number } | null = null;
        for (const targetMesh of selectableMeshesRef.current) {
          if (targetMesh === mesh || !targetMesh.visible) continue;
          targetMesh.updateWorldMatrix(true, false);
          const candidate = closestFaceSnapDelta(movingBounds, new THREE.Box3().setFromObject(targetMesh), snapSettings.distanceMm);
          if (!candidate || (best && Math.abs(candidate.delta) >= best.distance)) continue;
          const delta = new THREE.Vector3().setComponent(candidate.axis, candidate.delta);
          best = { delta, distance: Math.abs(candidate.delta) };
        }
        if (best) {
          const worldPosition = mesh.getWorldPosition(new THREE.Vector3()).add(best.delta);
          mesh.parent?.worldToLocal(worldPosition);
          mesh.position.copy(worldPosition);
        }
      }
      if (mesh && outline) {
        outline.position.copy(mesh.position);
        outline.rotation.copy(mesh.rotation);
        outline.scale.copy(mesh.scale);
      }
      transformDirtyRef.current = true;
      render();
    };
    const handleTransformMouseUp = () => {
      const mesh = attachedMeshRef.current;
      if (!mesh || !transformDirtyRef.current) return;
      const primitiveId = mesh.userData.parametricPrimitiveId;
      if (typeof primitiveId !== 'string') return;
      callbacksRef.current.onTransformCommit(primitiveId, {
        xMm: mesh.position.x,
        yMm: mesh.position.y,
        zMm: mesh.position.z,
        rotationXDeg: THREE.MathUtils.radToDeg(mesh.rotation.x),
        rotationYDeg: THREE.MathUtils.radToDeg(mesh.rotation.y),
        rotationZDeg: THREE.MathUtils.radToDeg(mesh.rotation.z),
        scaleX: mesh.scale.x,
        scaleY: mesh.scale.y,
        scaleZ: mesh.scale.z,
      });
      transformDirtyRef.current = false;
    };
    canvas.addEventListener('pointerdown', handleRegionStart, true);
    canvas.addEventListener('pointermove', handleRegionMove, true);
    canvas.addEventListener('pointerup', handleRegionEnd, true);
    canvas.addEventListener('pointercancel', handleRegionCancel, true);
    canvas.addEventListener('lostpointercapture', handleRegionCancel, true);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointercancel', handlePointerCancel);
    renderer.domElement.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown);
    controls.addEventListener('start', handleControlsStart);
    controls.addEventListener('change', render);
    transformControls.addEventListener('change', render);
    transformControls.addEventListener('dragging-changed', handleDraggingChanged);
    transformControls.addEventListener('objectChange', handleObjectChange);
    transformControls.addEventListener('mouseUp', handleTransformMouseUp);
    renderRef.current = render;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const width = Math.max(1, Math.floor(entry.contentRect.width));
      const height = Math.max(1, Math.floor(entry.contentRect.height));
      const activeCamera = cameraRef.current ?? camera;
      const aspect = width / height;
      if (activeCamera instanceof THREE.PerspectiveCamera) {
        activeCamera.aspect = aspect;
        activeCamera.updateProjectionMatrix();
      } else if (activeCamera instanceof THREE.OrthographicCamera) {
        const frame = orthographicFitRef.current;
        const frameHeight = frame ? Math.max(frame.height, frame.width / aspect) : activeCamera.top - activeCamera.bottom;
        const frameWidth = frame ? frameHeight * aspect : activeCamera.right - activeCamera.left;
        activeCamera.left = -frameWidth / 2;
        activeCamera.right = frameWidth / 2;
        activeCamera.top = frameHeight / 2;
        activeCamera.bottom = -frameHeight / 2;
        activeCamera.updateProjectionMatrix();
      }
      renderer.setSize(width, height, false);
      render();
    });
    observer.observe(host);
    modelRef.current = model;
    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;
    transformControlsRef.current = transformControls;
    rendererRef.current = renderer;
    ambientLightRef.current = ambientLight;
    keyLightRef.current = keyLight;
    fillLightRef.current = fillLight;
    shadowGroundRef.current = shadowGround;
    render();

    return () => {
      observer.disconnect();
      presentationPlayingRef.current = false;
      controls.autoRotate = false;
      renderer.setAnimationLoop(null);
      controls.removeEventListener('start', handleControlsStart);
      controls.removeEventListener('change', render);
      controls.dispose();
      transformControls.removeEventListener('change', render);
      transformControls.removeEventListener('dragging-changed', handleDraggingChanged);
      transformControls.removeEventListener('objectChange', handleObjectChange);
      transformControls.removeEventListener('mouseUp', handleTransformMouseUp);
      transformControls.detach();
      scene.remove(transformControls.getHelper());
      transformControls.dispose();
      canvas.removeEventListener('pointerdown', handleRegionStart, true);
      canvas.removeEventListener('pointermove', handleRegionMove, true);
      canvas.removeEventListener('pointerup', handleRegionEnd, true);
      canvas.removeEventListener('pointercancel', handleRegionCancel, true);
      canvas.removeEventListener('lostpointercapture', handleRegionCancel, true);
      cancelRegion();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointercancel', handlePointerCancel);
      renderer.domElement.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      disposeObject(model);
      scene.environment = null;
      environmentTarget?.dispose();
      scene.remove(shadowGround);
      shadowGround.geometry.dispose();
      disposeMaterial(shadowGround.material);
      selectionOverlayRef.current = null;
      compositeModeRef.current = false;
      gridMaterials.forEach((material) => material.dispose());
      grid.geometry.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      selectableMeshesRef.current = [];
      surfaceMeshesRef.current = [];
      modelRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      rendererRef.current = null;
      sceneRef.current = null;
      perspectiveCameraRef.current = null;
      orthographicCameraRef.current = null;
      perspectiveSnapshotRef.current = null;
      homePerspectiveSnapshotRef.current = null;
      orthographicFitRef.current = null;
      cameraViewRef.current = 'perspective';
      explodedViewRef.current = false;
      ambientLightRef.current = null;
      keyLightRef.current = null;
      fillLightRef.current = null;
      shadowGroundRef.current = null;
      transformControlsRef.current = null;
      attachedMeshRef.current = null;
    };
  }, []);

  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;
    transformControlsRef.current?.detach();
    attachedMeshRef.current = null;
    disposeObject(model);
    compositeModeRef.current = false;
    const visible = document.primitives.filter((item) => item.visible);
    const solids = visible.filter((item) => item.operation === 'solid');
    const holes = visible.filter((item) => item.operation === 'hole');
    const selectable: THREE.Mesh[] = [];
    const surfaces: THREE.Mesh[] = [];
    const faceDesignTextures = new Map<string, THREE.Texture>();
    setError('');

    const addFaceDesigns = (primitive: ParametricPrimitive, mesh: THREE.Mesh) => {
      if (!primitive.faceDesigns.length) return;
      const patchResolver = createSurfacePatchResolver(mesh.geometry);
      for (const design of primitive.faceDesigns) {
        const asset = document.faceDesignAssets.find((candidate) => candidate.id === design.assetId);
        if (!asset) continue;
        const decal = createFaceDesignDecal(
          mesh,
          patchResolver,
          design,
          asset,
          faceDesignTextures,
          () => renderRef.current(),
          () => setError(`No se pudo cargar el diseño “${asset.name}”. Vuelve a seleccionar la imagen.`),
        );
        if (decal) {
          decal.userData.parametricPrimitiveId = primitive.id;
          model.add(decal);
        }
      }
    };

    const addSourceMeshes = (includeHoles: boolean, hidden: boolean) => {
      const sources = visible.filter((item) => item.operation === 'solid' || (includeHoles && item.operation === 'hole'));
      for (const primitive of sources) {
        const geometry = geometryFor(primitive);
        const material = createPrimitiveMaterial(
          primitive,
          () => renderRef.current(),
          () => setError(`No se pudo cargar la textura de “${primitive.name}”. Vuelve a elegir una imagen.`),
          document.lighting.environmentIntensity,
          { transparent: hidden || primitive.operation === 'hole', opacity: hidden ? 0 : primitive.operation === 'hole' ? 0.18 : 1, depthWrite: !hidden && primitive.operation !== 'hole', wireframe: !hidden && primitive.operation === 'hole' },
        );
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(primitive.transform.xMm, primitive.transform.yMm, primitive.transform.zMm);
        mesh.rotation.set(
          THREE.MathUtils.degToRad(primitive.transform.rotationXDeg),
          THREE.MathUtils.degToRad(primitive.transform.rotationYDeg),
          THREE.MathUtils.degToRad(primitive.transform.rotationZDeg),
        );
        mesh.scale.set(primitive.transform.scaleX, primitive.transform.scaleY, primitive.transform.scaleZ);
        mesh.castShadow = !hidden && primitive.operation === 'solid' && document.lighting.shadowsEnabled;
        mesh.receiveShadow = !hidden && primitive.operation === 'solid' && document.lighting.shadowsEnabled;
        mesh.userData.parametricPrimitiveId = primitive.id;
        model.add(mesh);
        if (!hidden && primitive.operation === 'solid') addFaceDesigns(primitive, mesh);
        selectable.push(mesh);
        if (!hidden && primitive.operation === 'solid') surfaces.push(mesh);
      }
    };
    const addProfiles = () => {
      for (const primitive of visible.filter((item) => item.operation === 'profile')) {
        const material = createPrimitiveMaterial(primitive, () => renderRef.current(), () => setError(`No se pudo cargar la textura de “${primitive.name}”. Vuelve a elegir una imagen.`), document.lighting.environmentIntensity);
        const mesh = new THREE.Mesh(geometryFor(primitive), material);
        mesh.position.set(primitive.transform.xMm, primitive.transform.yMm, primitive.transform.zMm);
        mesh.rotation.set(THREE.MathUtils.degToRad(primitive.transform.rotationXDeg), THREE.MathUtils.degToRad(primitive.transform.rotationYDeg), THREE.MathUtils.degToRad(primitive.transform.rotationZDeg));
        mesh.scale.set(primitive.transform.scaleX, primitive.transform.scaleY, primitive.transform.scaleZ);
        mesh.castShadow = document.lighting.shadowsEnabled;
        mesh.receiveShadow = document.lighting.shadowsEnabled;
        mesh.userData.parametricPrimitiveId = primitive.id;
        mesh.userData.includeInFit = true;
        model.add(mesh);
        addFaceDesigns(primitive, mesh);
        selectable.push(mesh);
        surfaces.push(mesh);
      }
    };

    if ((solids.length && holes.length) || document.booleanOperations.length) {
      compositeModeRef.current = true;
      try {
        const resultGeometry = buildBooleanPreview(visible, document.booleanOperations);
        const materialSource = document.booleanOperations
          .map((operation) => visible.find((item) => item.id === operation.leftPrimitiveId))
          .find((item): item is ParametricPrimitive => item !== undefined) ?? solids[0];
        const resultMaterial = materialSource
          ? createPrimitiveMaterial(materialSource, () => renderRef.current(), () => setError('No se pudo cargar la textura del resultado CSG.'), document.lighting.environmentIntensity)
          : new THREE.MeshStandardMaterial({ color: '#8f7db9', roughness: 0.54, metalness: 0.02, side: THREE.DoubleSide });
        const result = new THREE.Mesh(resultGeometry, resultMaterial);
        result.castShadow = document.lighting.shadowsEnabled;
        result.receiveShadow = document.lighting.shadowsEnabled;
        result.userData.compositeSurface = true;
        model.add(result);
        surfaces.push(result);
        addSourceMeshes(true, true);
      } catch {
        setError('No se pudo calcular la composición CSG. Se muestran las piezas paramétricas por separado; revisa que los sólidos sean cerrados y que las operaciones tengan volumen.');
        addSourceMeshes(true, false);
      }
    } else {
      addSourceMeshes(true, false);
    }
    addProfiles();

    selectableMeshesRef.current = selectable;
    surfaceMeshesRef.current = surfaces;
    const hasVisibleSolid = solids.length > 0;
    if (hasVisibleSolid && !holes.length && !visible.length) setError('');
    if (!hasVisibleSolid && holes.length) setError('El modelo contiene vaciados, pero aún no hay un sólido visible que puedan cortar.');
    if (!visible.length) setError('Añade una forma desde la barra superior para empezar a construir.');
    renderRef.current();
  }, [document.primitives, document.booleanOperations]);

  useEffect(() => {
    const lighting = document.lighting;
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const ambient = ambientLightRef.current;
    const key = keyLightRef.current;
    const fill = fillLightRef.current;
    const ground = shadowGroundRef.current;
    if (!renderer || !scene || !ambient || !key || !fill || !ground) return;

    ambient.color.set(lighting.ambientColor);
    ambient.intensity = lighting.ambientIntensity;
    key.color.set(lighting.keyColor);
    key.intensity = lighting.keyIntensity;
    fill.color.set(lighting.fillColor);
    fill.intensity = lighting.fillIntensity;

    const bounds = new THREE.Box3();
    surfaceMeshesRef.current.forEach((mesh) => {
      if (!mesh.visible) return;
      mesh.updateWorldMatrix(true, false);
      bounds.expandByObject(mesh);
    });
    const center = bounds.isEmpty() ? new THREE.Vector3() : bounds.getCenter(new THREE.Vector3());
    const radius = bounds.isEmpty() ? 180 : Math.max(50, bounds.getBoundingSphere(new THREE.Sphere()).radius * 1.6);
    const azimuth = THREE.MathUtils.degToRad(lighting.keyAzimuthDeg);
    const elevation = THREE.MathUtils.degToRad(lighting.keyElevationDeg);
    const horizontal = Math.cos(elevation) * radius * 2.4;
    key.target.position.copy(center);
    key.position.set(center.x + Math.cos(azimuth) * horizontal, center.y + Math.sin(elevation) * radius * 2.4, center.z + Math.sin(azimuth) * horizontal);
    key.shadow.camera.left = -radius;
    key.shadow.camera.right = radius;
    key.shadow.camera.top = radius;
    key.shadow.camera.bottom = -radius;
    key.shadow.camera.far = radius * 6;
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.needsUpdate = true;

    renderer.shadowMap.enabled = lighting.shadowsEnabled;
    ground.visible = lighting.shadowsEnabled;
    if (ground.material instanceof THREE.ShadowMaterial) ground.material.opacity = lighting.shadowOpacity;
    surfaceMeshesRef.current.forEach((mesh) => {
      mesh.castShadow = lighting.shadowsEnabled;
      mesh.receiveShadow = lighting.shadowsEnabled;
    });
    modelRef.current?.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((material) => {
        if (material instanceof THREE.MeshStandardMaterial) material.envMapIntensity = lighting.environmentIntensity;
      });
    });
    renderRef.current();
  }, [document.lighting, document.primitives, document.booleanOperations]);

  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;
    const transformControls = transformControlsRef.current;
    if (transformControls) {
      transformControls.setMode(transformMode);
      transformControls.setSpace(transformSpace);
      transformControls.setTranslationSnap(translationSnapMm);
      transformControls.setRotationSnap(rotationSnapDeg === null ? null : THREE.MathUtils.degToRad(rotationSnapDeg));
      transformControls.setScaleSnap(scaleSnap);
      const selectedMesh = selectableMeshesRef.current.find((mesh) => mesh.userData.parametricPrimitiveId === selectedPrimitiveId) ?? null;
      if (selectedMesh && selectionTool === 'pointer' && (selectedPrimitiveIds?.length ?? 0) < 2 && !pendingPlacement && !pendingFaceDesign && !isExplodedView) {
        attachedMeshRef.current = selectedMesh;
        transformControls.attach(selectedMesh);
      } else {
        attachedMeshRef.current = null;
        transformControls.detach();
      }
    }
    selectableMeshesRef.current.forEach((mesh) => {
      const primitiveId = mesh.userData.parametricPrimitiveId;
      if (typeof primitiveId === 'string' && mesh.visible) setSelected(mesh, primitiveId === selectedPrimitiveId || Boolean(selectedPrimitiveIds?.includes(primitiveId)));
    });
    const previous = selectionOverlayRef.current;
    if (previous) {
      model.remove(previous);
      previous.geometry.dispose();
      const materials = Array.isArray(previous.material) ? previous.material : [previous.material];
      materials.forEach((material) => material.dispose());
      selectionOverlayRef.current = null;
    }
    if (compositeModeRef.current) {
      const selected = documentRef.current.primitives.find((item) => item.id === selectedPrimitiveId && item.visible);
      if (selected) {
        const outline = new THREE.LineSegments(
          new THREE.EdgesGeometry(geometryFor(selected), 22),
          new THREE.LineBasicMaterial({ color: selected.color, transparent: true, opacity: 0.88, depthTest: false }),
        );
        const source = selectableMeshesRef.current.find((mesh) => mesh.userData.parametricPrimitiveId === selected.id);
        if (source) {
          outline.position.copy(source.position);
          outline.rotation.copy(source.rotation);
          outline.scale.copy(source.scale);
          outline.userData.parametricPrimitiveId = selected.id;
        }
        outline.renderOrder = 4;
        model.add(outline);
        selectionOverlayRef.current = outline;
      }
    }
    renderRef.current();
  }, [document.primitives, selectedPrimitiveId, selectedPrimitiveIds, selectionTool, pendingPlacement, pendingFaceDesign, isExplodedView, transformMode, transformSpace, translationSnapMm, rotationSnapDeg, scaleSnap]);

  useEffect(() => {
    const model = modelRef.current;
    if (!model) return;

    // First undo any previous preview offsets, so toggling or rebuilding never compounds them.
    let restoredExplosion = false;
    for (const child of model.children) {
      const stored = child.userData.explosionOffset;
      if (!Array.isArray(stored) || stored.length !== 3 || !stored.every(Number.isFinite)) continue;
      child.position.sub(new THREE.Vector3(stored[0], stored[1], stored[2]));
      delete child.userData.explosionOffset;
      restoredExplosion = true;
    }

    if (!isExplodedView || !canExplodeView) {
      if (isExplodedView && !canExplodeView) setIsExplodedView(false);
      renderRef.current();
      if (restoredExplosion) fitCameraRef.current();
      return;
    }

    const parts = selectableMeshesRef.current.filter((mesh) => mesh.visible && typeof mesh.userData.parametricPrimitiveId === 'string');
    if (parts.length < 2) {
      setIsExplodedView(false);
      return;
    }
    const modelBounds = new THREE.Box3();
    const partCenters = parts.map((mesh) => {
      mesh.updateWorldMatrix(true, false);
      const bounds = new THREE.Box3().setFromObject(mesh);
      modelBounds.union(bounds);
      return bounds.getCenter(new THREE.Vector3());
    });
    if (modelBounds.isEmpty()) return;

    const center = modelBounds.getCenter(new THREE.Vector3());
    const spread = Math.max(20, modelBounds.getBoundingSphere(new THREE.Sphere()).radius * 0.42);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    parts.forEach((part, index) => {
      const primitiveId = part.userData.parametricPrimitiveId as string;
      const direction = partCenters[index].clone().sub(center);
      if (direction.lengthSq() < 1e-6) {
        const y = 1 - 2 * ((index + 0.5) / parts.length);
        const radial = Math.sqrt(Math.max(0, 1 - y * y));
        const angle = goldenAngle * index;
        direction.set(Math.cos(angle) * radial, y, Math.sin(angle) * radial);
      } else {
        direction.normalize();
      }
      const offset = direction.multiplyScalar(spread);
      for (const child of model.children) {
        if (child.userData.parametricPrimitiveId !== primitiveId) continue;
        child.position.add(offset);
        child.userData.explosionOffset = offset.toArray();
      }
    });
    renderRef.current();
    fitCameraRef.current();
  }, [isExplodedView, canExplodeView, document.primitives]);

  const fitCamera = () => {
    const model = modelRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const renderer = rendererRef.current;
    if (!model || !camera || !controls || !renderer) return;
    const box = new THREE.Box3();
    for (const child of model.children) {
      if (!child.visible || !(child instanceof THREE.Mesh) || (child.userData.parametricPrimitiveId && !child.userData.includeInFit)) continue;
      box.expandByObject(child);
    }
    if (box.isEmpty()) {
      for (const child of model.children) if (child instanceof THREE.Mesh && child.visible) box.expandByObject(child);
    }
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const oldTarget = controls.target.clone();
    let direction = camera.position.clone().sub(oldTarget);
    if (direction.lengthSq() < 1e-8) direction.set(1, 0.75, 1);
    direction.normalize();
    controls.target.copy(sphere.center);
    if (camera instanceof THREE.PerspectiveCamera) {
      const distance = Math.max(28, sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.12);
      camera.position.copy(sphere.center).addScaledVector(direction, distance);
      camera.near = Math.max(0.1, distance / 10000);
      camera.far = Math.max(1000, distance * 30);
      camera.updateProjectionMatrix();
    } else if (camera instanceof THREE.OrthographicCamera) {
      const rect = renderer.domElement.getBoundingClientRect();
      const aspect = Math.max(1, rect.width) / Math.max(1, rect.height);
      const cameraRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).normalize();
      const cameraUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).normalize();
      const corners = [
        new THREE.Vector3(box.min.x, box.min.y, box.min.z), new THREE.Vector3(box.min.x, box.min.y, box.max.z),
        new THREE.Vector3(box.min.x, box.max.y, box.min.z), new THREE.Vector3(box.min.x, box.max.y, box.max.z),
        new THREE.Vector3(box.max.x, box.min.y, box.min.z), new THREE.Vector3(box.max.x, box.min.y, box.max.z),
        new THREE.Vector3(box.max.x, box.max.y, box.min.z), new THREE.Vector3(box.max.x, box.max.y, box.max.z),
      ];
      let halfWidth = 0;
      let halfHeight = 0;
      corners.forEach((corner) => {
        const relative = corner.sub(sphere.center);
        halfWidth = Math.max(halfWidth, Math.abs(relative.dot(cameraRight)));
        halfHeight = Math.max(halfHeight, Math.abs(relative.dot(cameraUp)));
      });
      const frameWidth = Math.max(1, halfWidth * 2 * 1.14, halfHeight * 2 * aspect * 1.14);
      const frameHeight = frameWidth / aspect;
      camera.left = -frameWidth / 2;
      camera.right = frameWidth / 2;
      camera.top = frameHeight / 2;
      camera.bottom = -frameHeight / 2;
      camera.zoom = 1;
      orthographicFitRef.current = { width: frameWidth, height: frameHeight };
      const distance = Math.max(50, sphere.radius * 3);
      camera.position.copy(sphere.center).addScaledVector(direction, distance);
      camera.lookAt(sphere.center);
      camera.near = 0.1;
      camera.far = Math.max(1000, distance + sphere.radius * 2);
      camera.updateProjectionMatrix();
    }
    controls.update();
    renderRef.current();
  };
  fitCameraRef.current = fitCamera;

  const selectCameraView = (view: CameraView) => {
    const perspectiveCamera = perspectiveCameraRef.current;
    const orthographicCamera = orthographicCameraRef.current;
    const controls = controlsRef.current;
    if (!perspectiveCamera || !orthographicCamera || !controls) return;
    stopPresentationRef.current();

    const activeCamera = cameraRef.current;
    if (activeCamera === perspectiveCamera) {
      perspectiveSnapshotRef.current = {
        position: perspectiveCamera.position.clone(),
        quaternion: perspectiveCamera.quaternion.clone(),
        up: perspectiveCamera.up.clone(),
        target: controls.target.clone(),
        near: perspectiveCamera.near,
        far: perspectiveCamera.far,
        zoom: perspectiveCamera.zoom,
      };
    }

    if (view === 'perspective') {
      const snapshot = perspectiveSnapshotRef.current;
      if (snapshot) {
        perspectiveCamera.position.copy(snapshot.position);
        perspectiveCamera.quaternion.copy(snapshot.quaternion);
        perspectiveCamera.up.copy(snapshot.up);
        perspectiveCamera.near = snapshot.near;
        perspectiveCamera.far = snapshot.far;
        perspectiveCamera.zoom = snapshot.zoom;
        perspectiveCamera.updateProjectionMatrix();
        controls.target.copy(snapshot.target);
      }
      cameraRef.current = perspectiveCamera;
      controls.object = perspectiveCamera;
      controls.enableRotate = true;
      if (transformControlsRef.current) transformControlsRef.current.camera = perspectiveCamera;
      controls.update();
      cameraViewRef.current = 'perspective';
      setCameraView('perspective');
      renderRef.current();
      return;
    }

    const rect = rendererRef.current?.domElement.getBoundingClientRect();
    const aspect = Math.max(1, rect?.width ?? 1) / Math.max(1, rect?.height ?? 1);
    const target = controls.target.clone();
    const cameraPose = view === 'front'
      ? { direction: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0) }
      : view === 'side'
        ? { direction: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0) }
        : { direction: new THREE.Vector3(0, 1, 0), up: new THREE.Vector3(0, 0, 1) };
    const distance = Math.max(100, perspectiveCamera.position.distanceTo(controls.target));
    orthographicCamera.up.copy(cameraPose.up);
    orthographicCamera.position.copy(target).addScaledVector(cameraPose.direction, distance);
    orthographicCamera.lookAt(target);
    orthographicCamera.zoom = 1;
    const frameHeight = Math.max(1, orthographicCamera.top - orthographicCamera.bottom);
    const frameWidth = frameHeight * aspect;
    orthographicCamera.left = -frameWidth / 2;
    orthographicCamera.right = frameWidth / 2;
    orthographicCamera.top = frameHeight / 2;
    orthographicCamera.bottom = -frameHeight / 2;
    orthographicCamera.updateProjectionMatrix();
    cameraRef.current = orthographicCamera;
    controls.object = orthographicCamera;
    controls.target.copy(target);
    controls.enableRotate = false;
    if (transformControlsRef.current) transformControlsRef.current.camera = orthographicCamera;
    controls.update();
    cameraViewRef.current = view;
    setCameraView(view);
    fitCamera();
  };

  const resetView = () => {
    const perspectiveCamera = perspectiveCameraRef.current;
    const home = homePerspectiveSnapshotRef.current;
    const controls = controlsRef.current;
    if (!perspectiveCamera || !home || !controls) return;
    stopPresentationRef.current();
    perspectiveCamera.position.copy(home.position);
    perspectiveCamera.quaternion.copy(home.quaternion);
    perspectiveCamera.up.copy(home.up);
    perspectiveCamera.near = home.near;
    perspectiveCamera.far = home.far;
    perspectiveCamera.zoom = home.zoom;
    perspectiveCamera.updateProjectionMatrix();
    controls.target.copy(home.target);
    cameraRef.current = perspectiveCamera;
    controls.object = perspectiveCamera;
    controls.enableRotate = true;
    controls.autoRotate = false;
    orthographicFitRef.current = null;
    if (transformControlsRef.current) transformControlsRef.current.camera = perspectiveCamera;
    controls.update();
    cameraViewRef.current = 'perspective';
    setCameraView('perspective');
    fitCamera();
    perspectiveSnapshotRef.current = {
      position: perspectiveCamera.position.clone(),
      quaternion: perspectiveCamera.quaternion.clone(),
      up: perspectiveCamera.up.clone(),
      target: controls.target.clone(),
      near: perspectiveCamera.near,
      far: perspectiveCamera.far,
      zoom: perspectiveCamera.zoom,
    };
  };

  const toggleExplodedView = () => {
    if (!canExplodeView && !isExplodedView) return;
    stopPresentationRef.current();
    setIsExplodedView((current) => !current);
  };

  const togglePresentation = () => {
    if (presentationPlayingRef.current) {
      stopPresentationRef.current();
      return;
    }
    if (cameraViewRef.current !== 'perspective') selectCameraView('perspective');
    const renderer = rendererRef.current;
    const controls = controlsRef.current;
    if (!renderer || !controls) return;
    controls.enableRotate = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = reducedMotionRef.current ? 0.45 : 1.1 * presentationSpeed;
    presentationPlayingRef.current = true;
    setPresentationPlaying(true);
    let previousTime = 0;
    renderer.setAnimationLoop((time) => {
      if (!presentationPlayingRef.current) return;
      const delta = previousTime ? Math.min(0.05, Math.max(0, (time - previousTime) / 1000)) : 0;
      previousTime = time;
      controls.update(delta);
    });
  };

  const animationControls = <>
    <button type="button" aria-pressed={presentationPlaying} aria-label={presentationPlaying ? 'Pausar presentación' : prefersReducedMotion ? 'Iniciar presentación con movimiento reducido' : 'Iniciar presentación'}
      title={prefersReducedMotion ? 'Movimiento lento por preferencia de accesibilidad' : 'Giro lento alrededor del modelo'}
      onClick={togglePresentation}>{presentationPlaying ? 'Pausar' : 'Presentar'}</button>
    {animationPanel && <label className="parametric-solids__presentation-speed">
      Velocidad de órbita
      <input type="range" min={0.5} max={2} step={0.25} value={presentationSpeed}
        disabled={prefersReducedMotion} aria-valuetext={`${presentationSpeed}×`} onChange={(event) => {
          const speed = event.currentTarget.valueAsNumber;
          setPresentationSpeed(speed);
          const controls = controlsRef.current;
          if (controls && presentationPlayingRef.current && !reducedMotionRef.current) controls.autoRotateSpeed = 1.1 * speed;
        }} />
      <output>{prefersReducedMotion ? 'Movimiento reducido' : `${presentationSpeed}×`}</output>
    </label>}
    <button type="button" aria-pressed={isExplodedView} disabled={!canExplodeView && !isExplodedView}
      title={canExplodeView ? 'Separación temporal de piezas visibles; no modifica el modelo' : 'Disponible con dos o más piezas visibles y sin operaciones booleanas'}
      onClick={toggleExplodedView}>{isExplodedView ? 'Restaurar piezas' : 'Vista explotada'}</button>
  </>;

  return (
    <div className="parametric-solids__viewer-shell">
      <div className="parametric-solids__transform-toolbar" role="toolbar" aria-label="Transformación, vistas y presentación">
        <button type="button" className="parametric-solids__context-trigger" disabled={!selectedPrimitiveId || Boolean(pendingPlacement) || pendingFaceDesign} onClick={() => {
          const bounds = viewerWrapRef.current?.getBoundingClientRect();
          if (bounds && selectedPrimitiveId) openPieceMenu(selectedPrimitiveId, bounds.right - 12, bounds.top + 46);
        }}>Más opciones</button>
        <button type="button" className="parametric-solids__fit" onClick={fitCamera}>Ajustar vista</button>
        {([
          ['translate', 'Mover', 'G'], ['rotate', 'Rotar', 'R'], ['scale', 'Escalar', 'S'],
        ] as const).map(([mode, label, shortcut]) => (
          <button type="button" key={mode} aria-pressed={transformMode === mode} title={`${label} (${shortcut})`} onClick={() => onTransformModeChange(mode)}>{label}</button>
        ))}
        <select aria-label="Coordenadas de transformación" value={transformSpace} onChange={(event) => onTransformSpaceChange(event.target.value as PrimitiveTransformSpace)}>
          <option value="world">Global</option><option value="local">Local</option>
        </select>
        <label className="parametric-solids__snap-toggle"><input type="checkbox" checked={snapEnabled} onChange={(event) => onSnapEnabledChange(event.target.checked)} /><span>Rejilla</span></label>
        <label className="parametric-solids__snap-step"><span>Paso</span><input aria-label={`Incremento de ${transformMode === 'translate' ? 'movimiento en milímetros' : transformMode === 'rotate' ? 'rotación en grados' : 'escala'}`} type="number" min={transformMode === 'scale' ? 0.01 : 0.1} max={transformMode === 'scale' ? 10 : 360} step={transformMode === 'scale' ? 0.01 : 0.1} value={snapStep} disabled={!snapEnabled}
            onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value)) onSnapStepChange(Math.max(transformMode === 'scale' ? 0.01 : 0.1, value)); }} /></label>
        <small>{transformMode === 'translate' ? 'mm' : transformMode === 'rotate' ? '°' : '×'}</small>
        <label className="parametric-solids__snap-toggle" title="Ajusta la pieza a las caras de otras piezas al moverla"><input type="checkbox" checked={objectSnapEnabled} onChange={(event) => onObjectSnapEnabledChange(event.target.checked)} /><span>A piezas</span></label>
        <label className="parametric-solids__snap-step"><span>Tol.</span><input aria-label="Tolerancia del ajuste entre piezas en milímetros" type="number" min={0.1} max={100} step={0.1} value={objectSnapDistanceMm} disabled={!objectSnapEnabled} onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value)) onObjectSnapDistanceChange(THREE.MathUtils.clamp(value, 0.1, 100)); }} /><small>mm</small></label>
        <span className="parametric-solids__mode-divider" role="separator" aria-orientation="vertical" />
        <div className="parametric-solids__view-modes" role="group" aria-label="Vistas de cámara y presentación">
          <button type="button" aria-pressed={cameraView === 'front'} title="Proyección ortográfica frontal" onClick={() => selectCameraView('front')}>Frontal</button>
          <button type="button" aria-pressed={cameraView === 'side'} title="Proyección ortográfica lateral" onClick={() => selectCameraView('side')}>Lateral</button>
          <button type="button" aria-pressed={cameraView === 'top'} title="Proyección ortográfica superior" onClick={() => selectCameraView('top')}>Superior</button>
          <button type="button" aria-pressed={cameraView === 'perspective'} title="Restaurar la cámara perspectiva" onClick={() => selectCameraView('perspective')}>Perspectiva</button>
          <button type="button" onClick={resetView} title="Volver a la orientación inicial y encuadrar el modelo">Reiniciar vista</button>
          {animationPanel ? createPortal(animationControls, animationPanel) : animationControls}
        </div>
      </div>
      <div ref={viewerWrapRef} className={`parametric-solids__viewer-wrap${pendingPlacement ? ' is-placement' : ''}${pendingFaceDesign ? ' is-face-design-placement' : ''}${isExplodedView ? ' is-exploded-view' : ''}`}>
        <div ref={hostRef} className="parametric-solids__viewer" style={{ cursor: selectionTool !== 'pointer' ? 'crosshair' : undefined }} />
        <svg aria-hidden="true" className="parametric-solids__selection-overlay" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 2 }}>
          <path ref={selectionPathRef} fill="rgba(162, 111, 255, 0.18)" stroke="#c19cff" strokeWidth="1.5" strokeDasharray="5 3" />
        </svg>
        <svg className="parametric-solids__dimension-overlay" viewBox={`0 0 ${overlayViewport.width} ${overlayViewport.height}`} preserveAspectRatio="none" role="group" aria-label="Medidas proyectadas de la pieza seleccionada">
          <defs>
            <marker id={`${dimensionMarkerId}-arrow`} markerWidth="7" markerHeight="7" refX="3.5" refY="3.5" orient="auto-start-reverse" markerUnits="strokeWidth" viewBox="0 0 7 7">
              <path d="M 0 0 L 7 3.5 L 0 7 z" />
            </marker>
          </defs>
          {(selectionTool === 'pointer' && (selectedPrimitiveIds?.length ?? 0) < 2 ? dimensions : []).map((dimension) => (
            <g key={dimension.axis} className={`parametric-solids__dimension parametric-solids__dimension--${dimension.axis}`}>
              <line x1={dimension.startX} y1={dimension.startY} x2={dimension.endX} y2={dimension.endY}
                markerStart={`url(#${dimensionMarkerId}-arrow)`} markerEnd={`url(#${dimensionMarkerId}-arrow)`} />
              <text x={dimension.labelX} y={dimension.labelY} textAnchor="middle" dominantBaseline="central">{dimension.text}</text>
              {!isExplodedView && dimension.pixelsPerGeometryMm >= 0.15 && (
                <g className="parametric-solids__dimension-handle" role="slider" tabIndex={0}
                  aria-label={`${dimension.text}. Arrastra para redimensionar la geometría.`}
                  aria-orientation={dimension.axis === 'y' ? 'vertical' : 'horizontal'}
                  aria-valuemin={0.001} aria-valuemax={700000} aria-valuenow={Number(dimension.value.toFixed(3))} aria-valuetext={dimension.text}
                  transform={`translate(${dimension.endX} ${dimension.endY})`}
                  onPointerDown={(event) => beginDimensionResize(event, dimension)}
                  onPointerMove={updateDimensionPreview}
                  onPointerUp={(event) => finishDimensionResize(event, true)}
                  onPointerCancel={(event) => finishDimensionResize(event, false)}
                  onLostPointerCapture={(event) => finishDimensionResize(event, false)}
                  onKeyDown={(event) => handleDimensionKeyDown(event, dimension)}>
                  <circle className="parametric-solids__dimension-handle-target" r="13" />
                  <rect className="parametric-solids__dimension-handle-knob" x="-5.5" y="-5.5" width="11" height="11" rx="2" />
                </g>
              )}
            </g>
          ))}
        </svg>
        {pieceMenu && (() => {
          const source = document.primitives.find((item) => item.id === pieceMenu.primitiveId);
          const targets = availableBooleanTargets(document, pieceMenu.primitiveId);
          const canOperate = canUseBooleanGeometry(source) && targets.length > 0;
          return <div ref={contextMenuRef} className="parametric-solids__context-panel" style={{ left: pieceMenu.x, top: pieceMenu.y }} aria-label={`Opciones de ${source?.name ?? 'pieza'}`} role="group">
            <div className="parametric-solids__context-heading"><strong>{source?.name ?? 'Pieza'}</strong><button type="button" aria-label="Cerrar opciones" onClick={() => setPieceMenu(null)}>×</button></div>
            <div className="parametric-solids__context-actions">
              <button type="button" onClick={() => { callbacksRef.current.onDuplicatePrimitive(pieceMenu.primitiveId); setPieceMenu(null); }}>Duplicar</button>
              <button type="button" onClick={() => { callbacksRef.current.onTogglePrimitiveVisibility(pieceMenu.primitiveId); setPieceMenu(null); }}>{source?.visible ? 'Ocultar' : 'Mostrar'}</button>
              <button type="button" className="is-danger" onClick={() => { callbacksRef.current.onDeletePrimitive(pieceMenu.primitiveId); setPieceMenu(null); }}>Eliminar</button>
            </div>
            <div className="parametric-solids__context-operation">
              <strong>Operar con otra pieza</strong>
              {!canOperate ? <p>Selecciona una segunda pieza 3D disponible. Los perfiles deben tener extrusión y cada pieza participa en una sola operación a la vez.</p> : <>
                <label><span>Pieza A</span><select value={pieceMenu.primitiveId} disabled aria-label="Pieza A"><option value={pieceMenu.primitiveId}>{source?.name}</option></select></label>
                <label><span>Pieza B</span><select aria-label="Pieza B" value={pieceMenu.targetPrimitiveId} onChange={(event) => setPieceMenu((current) => current ? { ...current, targetPrimitiveId: event.target.value } : current)}>
                  {targets.map((item) => <option key={item.id} value={item.id}>{item.name} · {primitiveLabel(item.type)}</option>)}
                </select></label>
                <label><span>Operación</span><select aria-label="Tipo de operación booleana" value={pieceMenu.kind} onChange={(event) => setPieceMenu((current) => current ? { ...current, kind: event.target.value as ParametricBooleanOperationKind } : current)}>
                  {BOOLEAN_OPERATION_KINDS.map((kind) => <option key={kind} value={kind}>{BOOLEAN_OPERATION_LABELS[kind]}</option>)}
                </select></label>
                {pieceMenu.kind === 'weld' && <label><span>Tolerancia de soldadura</span><span className="parametric-solids__context-tolerance"><input aria-label="Tolerancia de soldadura en milímetros" type="number" min={0} max={10} step={0.01} value={pieceMenu.weldToleranceMm} onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value)) setPieceMenu((current) => current ? { ...current, weldToleranceMm: THREE.MathUtils.clamp(value, 0, 10) } : current); }} /><small>mm</small></span></label>}
                <button type="button" className="is-primary" onClick={applyContextOperation}>{pieceMenu.kind === 'weld' ? 'Soldar piezas' : `Aplicar ${BOOLEAN_OPERATION_LABELS[pieceMenu.kind].toLowerCase()}`}</button>
              </>}
            </div>
          </div>;
        })()}
        {error && <div className="parametric-solids__viewer-alert" role="status">{error}</div>}
        <span className="parametric-solids__viewer-hint">{pendingFaceDesign ? 'Diseño listo · haz clic en una cara para medirla y ajustarlo · Esc cancela' : pendingPlacement ? `Haz clic en una cara para colocar ${pendingPlacement.operation === 'hole' ? 'el vaciado' : pendingPlacement.operation === 'profile' ? 'el perfil' : 'la pieza'} · Esc cancela` : isExplodedView ? 'Vista explotada temporal · selecciona “Restaurar piezas” para volver al modelo editable' : selectionTool !== 'pointer' ? 'Rodea los centros · Mayús añade · Alt + arrastre orbita · Esc cancela' : 'Cotas en mm · arrastra los cuadros para cambiar medidas · clic derecho: opciones · G mover · R girar · S escalar'}</span>
      </div>
    </div>
  );
}

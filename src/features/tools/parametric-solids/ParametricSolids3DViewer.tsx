import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { ADDITION, Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import type { ParametricPrimitive, ParametricProfilePrimitive, ParametricSolidsDocument, PrimitiveDimensionAxis, PrimitiveKind, PrimitiveOperation, PrimitiveTransform, PrimitiveTransformMode, PrimitiveTransformSpace } from './parametricSolidModel';
import { isTwoDimensionalPrimitive } from './parametricSolidModel';

type FacePlacement = {
  type: PrimitiveKind;
  operation: PrimitiveOperation;
  point: [number, number, number];
  normal: [number, number, number];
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

interface ParametricSolids3DViewerProps {
  document: ParametricSolidsDocument;
  selectedPrimitiveId: string;
  pendingPlacement: { type: PrimitiveKind; operation: PrimitiveOperation } | null;
  transformMode: PrimitiveTransformMode;
  transformSpace: PrimitiveTransformSpace;
  translationSnapMm: number | null;
  rotationSnapDeg: number | null;
  scaleSnap: number | null;
  snapEnabled: boolean;
  snapStep: number;
  onSelect: (primitiveId: string) => void;
  onPlace: (placement: FacePlacement) => void;
  onTransformCommit: (primitiveId: string, transform: PrimitiveTransform) => void;
  onDimensionResizeCommit: (primitiveId: string, axis: PrimitiveDimensionAxis, geometryDeltaMm: number, currentAxisExtentMm: number) => void;
  onTransformModeChange: (mode: PrimitiveTransformMode) => void;
  onTransformSpaceChange: (space: PrimitiveTransformSpace) => void;
  onSnapEnabledChange: (enabled: boolean) => void;
  onSnapStepChange: (step: number) => void;
  onCancelPlacement: () => void;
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

function disposeObject(object: THREE.Object3D) {
  object.traverse((child) => {
    if (!(child instanceof THREE.Mesh) && !(child instanceof THREE.LineSegments)) return;
    child.geometry.dispose();
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.forEach((material) => material.dispose());
  });
  object.clear();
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

function buildBooleanPreview(primitives: ParametricPrimitive[]) {
  const solids = primitives.filter((item) => item.operation === 'solid');
  const holes = primitives.filter((item) => item.operation === 'hole');
  if (!solids.length) throw new Error('Añade al menos un sólido para aplicar los vaciados.');

  const brushes = [...solids, ...holes].map(makeBrush);
  const sourceBrushes = new Set(brushes);
  const transientBrushes = new Set<Brush>();
  const evaluator = new Evaluator();
  evaluator.useGroups = false;
  let result = brushes[0];
  try {
    for (let index = 1; index < solids.length; index += 1) {
      const next = evaluator.evaluate(result, brushes[index], ADDITION);
      if (!sourceBrushes.has(result)) transientBrushes.add(result);
      result = next;
    }
    for (let index = 0; index < holes.length; index += 1) {
      const cutter = brushes[solids.length + index];
      const next = evaluator.evaluate(result, cutter, SUBTRACTION);
      if (!sourceBrushes.has(result)) transientBrushes.add(result);
      result = next;
    }
    if (!sourceBrushes.has(result)) transientBrushes.add(result);
    return result.geometry.clone();
  } finally {
    sourceBrushes.forEach(disposeBrush);
    transientBrushes.forEach(disposeBrush);
  }
}

export function ParametricSolids3DViewer({ document, selectedPrimitiveId, pendingPlacement, transformMode, transformSpace, translationSnapMm, rotationSnapDeg, scaleSnap, snapEnabled, snapStep, onSelect, onPlace, onTransformCommit, onDimensionResizeCommit, onTransformModeChange, onTransformSpaceChange, onSnapEnabledChange, onSnapStepChange, onCancelPlacement }: ParametricSolids3DViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const selectedPrimitiveIdRef = useRef(selectedPrimitiveId);
  const modelRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const transformControlsRef = useRef<TransformControls | null>(null);
  const attachedMeshRef = useRef<THREE.Mesh | null>(null);
  const transformDirtyRef = useRef(false);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const selectableMeshesRef = useRef<THREE.Mesh[]>([]);
  const surfaceMeshesRef = useRef<THREE.Mesh[]>([]);
  const selectionOverlayRef = useRef<THREE.LineSegments | null>(null);
  const resizeDragRef = useRef<DimensionResizeDrag | null>(null);
  const compositeModeRef = useRef(false);
  const documentRef = useRef(document);
  const pendingRef = useRef(pendingPlacement);
  const callbacksRef = useRef({ onSelect, onPlace, onTransformCommit, onDimensionResizeCommit, onTransformModeChange, onTransformSpaceChange, onCancelPlacement });
  const renderRef = useRef<() => void>(() => {});
  const [error, setError] = useState('');
  const [dimensions, setDimensions] = useState<ProjectedDimension[]>([]);
  const [overlayViewport, setOverlayViewport] = useState({ width: 1, height: 1 });
  const dimensionMarkerId = useId().replace(/:/g, '');
  selectedPrimitiveIdRef.current = selectedPrimitiveId;
  pendingRef.current = pendingPlacement;
  callbacksRef.current = { onSelect, onPlace, onTransformCommit, onDimensionResizeCommit, onTransformModeChange, onTransformSpaceChange, onCancelPlacement };
  documentRef.current = document;
  const clearDimensions = () => setDimensions((current) => current.length ? [] : current);

  const updateDimensionPreview = (event: ReactPointerEvent<SVGGElement>) => {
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
    if (event.button !== 0 || pendingRef.current || dimension.pixelsPerGeometryMm < 0.15) return;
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
    renderer.domElement.className = 'parametric-solids__canvas';
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute('aria-label', 'Vista 3D. Haz clic en una pieza para seleccionarla; al elegir una forma, haz clic sobre una cara para colocarla.');
    host.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#141824');
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50000);
    camera.position.set(185, 145, 210);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = false;
    controls.target.set(0, 42, 0);
    controls.minDistance = 8;
    controls.maxDistance = 30000;
    controls.update();
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.setSize(0.78);
    scene.add(transformControls.getHelper());

    scene.add(new THREE.HemisphereLight(0xe9edff, 0x252536, 2.1));
    const keyLight = new THREE.DirectionalLight(0xffe6c5, 3.2);
    keyLight.position.set(150, 220, 135);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x9cb9ff, 1.2);
    fillLight.position.set(-160, 80, -80);
    scene.add(fillLight);
    const grid = new THREE.GridHelper(500, 50, '#6d7182', '#353a4a');
    grid.position.y = -0.2;
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
    gridMaterials.forEach((material) => { material.transparent = true; material.opacity = 0.34; });
    scene.add(grid);

    const model = new THREE.Group();
    scene.add(model);
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerStart: { x: number; y: number; pointerId: number } | null = null;
    const render = () => {
      camera.updateMatrixWorld();
      model.updateMatrixWorld(true);
      renderer.render(scene, camera);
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
      const cameraLocal = camera.getWorldPosition(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld.clone().invert());
      const project = (point: THREE.Vector3) => {
        const ndc = point.project(camera);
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
    const pointerNdc = (event: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      return true;
    };
    const handlePointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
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
      const hit = raycaster.intersectObjects(selectableMeshesRef.current, false)[0];
      const primitiveId = hit?.object.userData.parametricPrimitiveId;
      callbacksRef.current.onSelect(typeof primitiveId === 'string' ? primitiveId : '');
    };
    const handlePointerCancel = () => { pointerStart = null; };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && pendingRef.current) callbacksRef.current.onCancelPlacement();
      if (pendingRef.current || event.altKey || event.ctrlKey || event.metaKey) return;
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
    const handleObjectChange = () => {
      const mesh = attachedMeshRef.current;
      const outline = selectionOverlayRef.current;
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
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('keydown', handleKeyDown);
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
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      render();
    });
    observer.observe(host);
    modelRef.current = model;
    cameraRef.current = camera;
    controlsRef.current = controls;
    transformControlsRef.current = transformControls;
    rendererRef.current = renderer;
    render();

    return () => {
      observer.disconnect();
      controls.removeEventListener('change', render);
      controls.dispose();
      transformControls.removeEventListener('change', render);
      transformControls.removeEventListener('dragging-changed', handleDraggingChanged);
      transformControls.removeEventListener('objectChange', handleObjectChange);
      transformControls.removeEventListener('mouseUp', handleTransformMouseUp);
      transformControls.detach();
      scene.remove(transformControls.getHelper());
      transformControls.dispose();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('keydown', handleKeyDown);
      disposeObject(model);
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
    setError('');

    const addSourceMeshes = (includeHoles: boolean, hidden: boolean) => {
      const sources = visible.filter((item) => item.operation === 'solid' || (includeHoles && item.operation === 'hole'));
      for (const primitive of sources) {
        const geometry = geometryFor(primitive);
        const material = new THREE.MeshStandardMaterial({
          color: primitive.color,
          roughness: 0.52,
          metalness: 0.02,
          transparent: hidden || primitive.operation === 'hole',
          opacity: hidden ? 0 : primitive.operation === 'hole' ? 0.18 : 1,
          depthWrite: !hidden && primitive.operation !== 'hole',
          wireframe: !hidden && primitive.operation === 'hole',
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(primitive.transform.xMm, primitive.transform.yMm, primitive.transform.zMm);
        mesh.rotation.set(
          THREE.MathUtils.degToRad(primitive.transform.rotationXDeg),
          THREE.MathUtils.degToRad(primitive.transform.rotationYDeg),
          THREE.MathUtils.degToRad(primitive.transform.rotationZDeg),
        );
        mesh.scale.set(primitive.transform.scaleX, primitive.transform.scaleY, primitive.transform.scaleZ);
        mesh.userData.parametricPrimitiveId = primitive.id;
        model.add(mesh);
        selectable.push(mesh);
        if (!hidden && primitive.operation === 'solid') surfaces.push(mesh);
      }
    };
    const addProfiles = () => {
      for (const primitive of visible.filter((item) => item.operation === 'profile')) {
        const mesh = new THREE.Mesh(geometryFor(primitive), new THREE.MeshStandardMaterial({ color: primitive.color, roughness: 0.52, metalness: 0.02, side: THREE.DoubleSide }));
        mesh.position.set(primitive.transform.xMm, primitive.transform.yMm, primitive.transform.zMm);
        mesh.rotation.set(THREE.MathUtils.degToRad(primitive.transform.rotationXDeg), THREE.MathUtils.degToRad(primitive.transform.rotationYDeg), THREE.MathUtils.degToRad(primitive.transform.rotationZDeg));
        mesh.scale.set(primitive.transform.scaleX, primitive.transform.scaleY, primitive.transform.scaleZ);
        mesh.userData.parametricPrimitiveId = primitive.id;
        mesh.userData.includeInFit = true;
        model.add(mesh);
        selectable.push(mesh);
        surfaces.push(mesh);
      }
    };

    if (solids.length && holes.length) {
      compositeModeRef.current = true;
      try {
        const resultGeometry = buildBooleanPreview([...solids, ...holes]);
        const resultMaterial = new THREE.MeshStandardMaterial({ color: '#8f7db9', roughness: 0.54, metalness: 0.02, side: THREE.DoubleSide });
        const result = new THREE.Mesh(resultGeometry, resultMaterial);
        result.userData.compositeSurface = true;
        model.add(result);
        surfaces.push(result);
        addSourceMeshes(true, true);
      } catch {
        setError('No se pudo calcular el vaciado. Se muestra la última composición disponible como piezas separadas; revisa que los sólidos y cortes se crucen de forma clara.');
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
  }, [document.primitives]);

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
      if (selectedMesh && !pendingPlacement) {
        attachedMeshRef.current = selectedMesh;
        transformControls.attach(selectedMesh);
      } else {
        attachedMeshRef.current = null;
        transformControls.detach();
      }
    }
    selectableMeshesRef.current.forEach((mesh) => {
      const primitiveId = mesh.userData.parametricPrimitiveId;
      if (typeof primitiveId === 'string' && mesh.visible) setSelected(mesh, primitiveId === selectedPrimitiveId);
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
        }
        outline.renderOrder = 4;
        model.add(outline);
        selectionOverlayRef.current = outline;
      }
    }
    renderRef.current();
  }, [document.primitives, selectedPrimitiveId, pendingPlacement, transformMode, transformSpace, translationSnapMm, rotationSnapDeg, scaleSnap]);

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
    const distance = Math.max(28, sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.12);
    controls.target.copy(sphere.center);
    const direction = camera.position.clone().sub(controls.target).normalize();
    camera.position.copy(sphere.center).addScaledVector(direction, distance);
    camera.near = Math.max(0.1, distance / 10000);
    camera.far = Math.max(1000, distance * 30);
    camera.updateProjectionMatrix();
    controls.update();
    renderRef.current();
  };

  return (
    <div className={`parametric-solids__viewer-wrap${pendingPlacement ? ' is-placement' : ''}`}>
      <div ref={hostRef} className="parametric-solids__viewer" />
      <svg className="parametric-solids__dimension-overlay" viewBox={`0 0 ${overlayViewport.width} ${overlayViewport.height}`} preserveAspectRatio="none" role="group" aria-label="Medidas proyectadas de la pieza seleccionada">
        <defs>
          <marker id={`${dimensionMarkerId}-arrow`} markerWidth="7" markerHeight="7" refX="3.5" refY="3.5" orient="auto-start-reverse" markerUnits="strokeWidth" viewBox="0 0 7 7">
            <path d="M 0 0 L 7 3.5 L 0 7 z" />
          </marker>
        </defs>
        {dimensions.map((dimension) => (
          <g key={dimension.axis} className={`parametric-solids__dimension parametric-solids__dimension--${dimension.axis}`}>
            <line x1={dimension.startX} y1={dimension.startY} x2={dimension.endX} y2={dimension.endY}
              markerStart={`url(#${dimensionMarkerId}-arrow)`} markerEnd={`url(#${dimensionMarkerId}-arrow)`} />
            <text x={dimension.labelX} y={dimension.labelY} textAnchor="middle" dominantBaseline="central">{dimension.text}</text>
            {dimension.pixelsPerGeometryMm >= 0.15 && (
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
      <button type="button" className="parametric-solids__fit" onClick={fitCamera}>Ajustar vista</button>
      <div className="parametric-solids__transform-toolbar" role="toolbar" aria-label="Herramientas de transformación">
        {([
          ['translate', 'Mover', 'G'], ['rotate', 'Rotar', 'R'], ['scale', 'Escalar', 'S'],
        ] as const).map(([mode, label, shortcut]) => (
          <button type="button" key={mode} aria-pressed={transformMode === mode} title={`${label} (${shortcut})`} onClick={() => onTransformModeChange(mode)}>{label}</button>
        ))}
        <select aria-label="Coordenadas de transformación" value={transformSpace} onChange={(event) => onTransformSpaceChange(event.target.value as PrimitiveTransformSpace)}>
          <option value="world">Global</option><option value="local">Local</option>
        </select>
        <label className="parametric-solids__snap-toggle"><input type="checkbox" checked={snapEnabled} onChange={(event) => onSnapEnabledChange(event.target.checked)} /><span>Ajuste</span></label>
        <label className="parametric-solids__snap-step"><span>Paso</span><input aria-label={`Incremento de ${transformMode === 'translate' ? 'movimiento en milímetros' : transformMode === 'rotate' ? 'rotación en grados' : 'escala'}`} type="number" min={transformMode === 'scale' ? 0.01 : 0.1} max={transformMode === 'scale' ? 10 : 360} step={transformMode === 'scale' ? 0.01 : 0.1} value={snapStep} disabled={!snapEnabled}
            onChange={(event) => { const value = Number(event.target.value); if (Number.isFinite(value)) onSnapStepChange(Math.max(transformMode === 'scale' ? 0.01 : 0.1, value)); }} /></label>
        <small>{transformMode === 'translate' ? 'mm' : transformMode === 'rotate' ? '°' : '×'}</small>
      </div>
      {error && <div className="parametric-solids__viewer-alert" role="status">{error}</div>}
      <span className="parametric-solids__viewer-hint">{pendingPlacement ? `Haz clic en una cara para colocar ${pendingPlacement.operation === 'hole' ? 'el vaciado' : pendingPlacement.operation === 'profile' ? 'el perfil' : 'la pieza'} · Esc cancela` : 'Cotas en mm · arrastra los cuadros para cambiar medidas · G mover · R girar · S escalar'}</span>
    </div>
  );
}

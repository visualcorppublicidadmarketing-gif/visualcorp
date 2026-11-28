import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowLeftRight, Box, Circle, Copy, Eye, EyeOff, FileUp, FolderOpen, ImageUp, Plus, Redo2, RotateCcw, Save, Sun, Trash2, Undo2, X } from 'lucide-react';
import * as THREE from 'three';
import { restoreParametricSolidsProject, serializeParametricSolidsProject } from './parametricSolidProjectFile';
import {
  BOOLEAN_OPERATION_KINDS,
  BOOLEAN_OPERATION_LABELS,
  createEmptyParametricSolidsDocument,
  createParametricPrimitive,
  createParametricSolidsSample,
  isTwoDimensionalPrimitive,
  normalizeParametricSolidsDocument,
  PARAMETRIC_SOLIDS_MAX_BOOLEAN_OPERATIONS,
  PARAMETRIC_SOLIDS_MAX_PRIMITIVES,
  PARAMETRIC_PROFILE_MAX_POINTS,
  PARAMETRIC_TEXTURE_MAX_DATA_URL_CHARS,
  PARAMETRIC_TEXTURES_MAX_TOTAL_CHARS,
  PRIMITIVE_KIND_GROUPS,
  primitiveLabel,
  primitiveHalfExtents,
  resizePrimitiveDimension,
  sceneLightingPreset,
} from './parametricSolidModel';
import type { LightingPreset, ParametricBooleanOperation, ParametricBooleanOperationKind, ParametricPrimitive, ParametricSolidsDocument, PrimitiveDimensionAxis, PrimitiveKind, PrimitiveOperation, PrimitiveSurfaceSettings, PrimitiveTransform, PrimitiveTransformMode, PrimitiveTransformSpace, ProfilePoint2D, SceneLightingSettings, SurfacePattern } from './parametricSolidModel';
import { ParametricSolids3DViewer } from './ParametricSolids3DViewer';
import './parametric-solids.css';

const draftKey = 'visualcorp.parametric-solids.draft.v4';
const previousDraftKey = 'visualcorp.parametric-solids.draft.v3';
const previousDraftKey2 = 'visualcorp.parametric-solids.draft.v2';
const legacyDraftKey = 'visualcorp.parametric-solids.draft.v1';
const MAX_TEXTURE_FILE_BYTES = 10 * 1024 * 1024;
const MAX_COMPRESSED_TEXTURE_CHARS = Math.min(300_000, PARAMETRIC_TEXTURE_MAX_DATA_URL_CHARS);
const geometryFields: Record<PrimitiveKind, Array<{ key: string; label: string; min: number; max: number; step: number }>> = {
  box: [
    { key: 'widthMm', label: 'Ancho', min: 0.1, max: 5000, step: 0.1 },
    { key: 'heightMm', label: 'Alto', min: 0.1, max: 5000, step: 0.1 },
    { key: 'depthMm', label: 'Fondo', min: 0.1, max: 5000, step: 0.1 },
  ],
  cylinder: [
    { key: 'bottomRadiusMm', label: 'Radio inferior', min: 0.1, max: 2500, step: 0.1 },
    { key: 'topRadiusMm', label: 'Radio superior', min: 0.1, max: 2500, step: 0.1 },
    { key: 'heightMm', label: 'Alto', min: 0.1, max: 5000, step: 0.1 },
    { key: 'sides', label: 'Lados', min: 8, max: 64, step: 1 },
  ],
  cone: [
    { key: 'radiusMm', label: 'Radio', min: 0.1, max: 2500, step: 0.1 },
    { key: 'heightMm', label: 'Alto', min: 0.1, max: 5000, step: 0.1 },
    { key: 'sides', label: 'Lados', min: 8, max: 64, step: 1 },
  ],
  sphere: [
    { key: 'radiusMm', label: 'Radio', min: 0.1, max: 2500, step: 0.1 },
    { key: 'widthSegments', label: 'Segmentos X', min: 8, max: 128, step: 1 },
    { key: 'heightSegments', label: 'Segmentos Y', min: 6, max: 64, step: 1 },
  ],
  prism: [
    { key: 'radiusMm', label: 'Radio circunscrito', min: 0.1, max: 2500, step: 0.1 },
    { key: 'heightMm', label: 'Alto', min: 0.1, max: 5000, step: 0.1 },
    { key: 'sides', label: 'Lados', min: 3, max: 12, step: 1 },
  ],
  pyramid: [
    { key: 'radiusMm', label: 'Radio circunscrito', min: 0.1, max: 2500, step: 0.1 },
    { key: 'heightMm', label: 'Alto', min: 0.1, max: 5000, step: 0.1 },
    { key: 'sides', label: 'Lados', min: 3, max: 12, step: 1 },
  ],
  torus: [
    { key: 'radiusMm', label: 'Radio mayor', min: 0.1, max: 2500, step: 0.1 },
    { key: 'tubeRadiusMm', label: 'Radio del tubo', min: 0.1, max: 1000, step: 0.1 },
    { key: 'radialSegments', label: 'Segmentos del tubo', min: 3, max: 64, step: 1 },
    { key: 'tubularSegments', label: 'Segmentos del aro', min: 8, max: 128, step: 1 },
  ],
  capsule: [
    { key: 'radiusMm', label: 'Radio', min: 0.1, max: 2000, step: 0.1 },
    { key: 'cylinderHeightMm', label: 'Alto recto', min: 0, max: 4000, step: 0.1 },
    { key: 'radialSegments', label: 'Segmentos radiales', min: 3, max: 64, step: 1 },
    { key: 'capSegments', label: 'Segmentos de tapa', min: 1, max: 32, step: 1 },
  ],
  tetrahedron: [{ key: 'radiusMm', label: 'Radio', min: 0.1, max: 2500, step: 0.1 }, { key: 'detail', label: 'Detalle', min: 0, max: 3, step: 1 }],
  octahedron: [{ key: 'radiusMm', label: 'Radio', min: 0.1, max: 2500, step: 0.1 }, { key: 'detail', label: 'Detalle', min: 0, max: 3, step: 1 }],
  dodecahedron: [{ key: 'radiusMm', label: 'Radio', min: 0.1, max: 2500, step: 0.1 }, { key: 'detail', label: 'Detalle', min: 0, max: 3, step: 1 }],
  icosahedron: [{ key: 'radiusMm', label: 'Radio', min: 0.1, max: 2500, step: 0.1 }, { key: 'detail', label: 'Detalle', min: 0, max: 3, step: 1 }],
  rectangle2d: [
    { key: 'widthMm', label: 'Ancho', min: 0.1, max: 5000, step: 0.1 },
    { key: 'heightMm', label: 'Alto', min: 0.1, max: 5000, step: 0.1 },
    { key: 'depthMm', label: 'Extrusión', min: 0, max: 5000, step: 0.1 },
  ],
  circle2d: [{ key: 'radiusMm', label: 'Radio', min: 0.1, max: 2500, step: 0.1 }, { key: 'depthMm', label: 'Extrusión', min: 0, max: 5000, step: 0.1 }],
  ellipse2d: [
    { key: 'radiusXmm', label: 'Radio X', min: 0.1, max: 2500, step: 0.1 },
    { key: 'radiusYmm', label: 'Radio Y', min: 0.1, max: 2500, step: 0.1 },
    { key: 'depthMm', label: 'Extrusión', min: 0, max: 5000, step: 0.1 },
  ],
  polygon2d: [
    { key: 'radiusMm', label: 'Radio', min: 0.1, max: 2500, step: 0.1 },
    { key: 'sides', label: 'Lados', min: 3, max: 64, step: 1 },
    { key: 'depthMm', label: 'Extrusión', min: 0, max: 5000, step: 0.1 },
  ],
  star2d: [
    { key: 'outerRadiusMm', label: 'Radio exterior', min: 0.1, max: 2500, step: 0.1 },
    { key: 'innerRadiusMm', label: 'Radio interior', min: 0.1, max: 2500, step: 0.1 },
    { key: 'points', label: 'Puntas', min: 3, max: 32, step: 1 },
    { key: 'depthMm', label: 'Extrusión', min: 0, max: 5000, step: 0.1 },
  ],
  ring2d: [
    { key: 'innerRadiusMm', label: 'Radio interior', min: 0.1, max: 2499, step: 0.1 },
    { key: 'outerRadiusMm', label: 'Radio exterior', min: 0.2, max: 2500, step: 0.1 },
    { key: 'depthMm', label: 'Extrusión', min: 0, max: 5000, step: 0.1 },
  ],
  customPolygon2d: [{ key: 'depthMm', label: 'Extrusión', min: 0, max: 5000, step: 0.1 }],
};
const transformFields: Array<{ key: keyof PrimitiveTransform; label: string; step: number; min: number; max: number }> = [
  { key: 'xMm', label: 'X', step: 0.1, min: -10000, max: 10000 },
  { key: 'yMm', label: 'Y', step: 0.1, min: -10000, max: 10000 },
  { key: 'zMm', label: 'Z', step: 0.1, min: -10000, max: 10000 },
  { key: 'rotationXDeg', label: 'Rotación X', step: 0.1, min: -3600, max: 3600 },
  { key: 'rotationYDeg', label: 'Rotación Y', step: 0.1, min: -3600, max: 3600 },
  { key: 'rotationZDeg', label: 'Rotación Z', step: 0.1, min: -3600, max: 3600 },
];
const scaleFields: Array<{ key: 'scaleX' | 'scaleY' | 'scaleZ'; label: string }> = [
  { key: 'scaleX', label: 'Escala X' }, { key: 'scaleY', label: 'Escala Y' }, { key: 'scaleZ', label: 'Escala Z' },
];

function readDraft(): ParametricSolidsDocument {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(draftKey) ?? window.localStorage.getItem(previousDraftKey) ?? window.localStorage.getItem(previousDraftKey2) ?? window.localStorage.getItem(legacyDraftKey);
      if (stored) return normalizeParametricSolidsDocument(JSON.parse(stored));
    } catch {
      // A damaged browser draft must not prevent the editor from opening.
    }
  }
  return createParametricSolidsSample();
}

function downloadFile(filename: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function compressTextureImage(file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Elige una imagen PNG, JPEG o WebP.');
  if (file.size > MAX_TEXTURE_FILE_BYTES) throw new Error('La imagen debe pesar 10 MB o menos.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo preparar la imagen en este navegador.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.7, 0.58, 0.46]) {
      const dataUrl = canvas.toDataURL('image/webp', quality);
      if (dataUrl.length <= MAX_COMPRESSED_TEXTURE_CHARS) return dataUrl;
    }
    throw new Error('La imagen sigue siendo demasiado grande al comprimirla. Prueba con otra imagen.');
  } finally {
    bitmap.close();
  }
}

function NumericDraft({ label, value, min, max, step, suffix, onCommit }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  const commit = () => {
    const parsed = Number(draft);
    if (!draft.trim() || !Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const bounded = Math.min(max, Math.max(min, parsed));
    onCommit(step >= 1 ? Math.round(bounded) : bounded);
    setDraft(String(step >= 1 ? Math.round(bounded) : bounded));
  };
  return (
    <label className="parametric-solids__field">
      <span>{label}</span>
      <span className="parametric-solids__input-wrap">
        <input type="number" inputMode="decimal" value={draft} min={min} max={max} step={step}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === 'Enter') { event.currentTarget.blur(); }
            if (event.key === 'Escape') { setDraft(String(value)); event.currentTarget.blur(); }
          }} />
        {suffix && <small>{suffix}</small>}
      </span>
    </label>
  );
}

function ProfilePointEditor({ points, onChange }: { points: ProfilePoint2D[]; onChange: (points: ProfilePoint2D[]) => void }) {
  return (
    <section className="parametric-solids__field-group">
      <h3>Vértices del contorno · {points.length}</h3>
      <div className="parametric-solids__profile-points">
        {points.map((point, index) => (
          <div className="parametric-solids__profile-point" key={`point-${index}`}>
            <strong>V{index + 1}</strong>
            <NumericDraft label="X" value={point.xMm} min={-2500} max={2500} step={0.1} suffix="mm"
              onCommit={(value) => onChange(points.map((entry, entryIndex) => entryIndex === index ? { ...entry, xMm: value } : entry))} />
            <NumericDraft label="Y" value={point.yMm} min={-2500} max={2500} step={0.1} suffix="mm"
              onCommit={(value) => onChange(points.map((entry, entryIndex) => entryIndex === index ? { ...entry, yMm: value } : entry))} />
            <button type="button" aria-label={`Eliminar vértice ${index + 1}`} disabled={points.length <= 3}
              onClick={() => onChange(points.filter((_, entryIndex) => entryIndex !== index))}><X size={13} /></button>
          </div>
        ))}
      </div>
      <button type="button" className="parametric-solids__add-point" disabled={points.length >= PARAMETRIC_PROFILE_MAX_POINTS}
        onClick={() => {
          const last = points.at(-1) ?? { xMm: 0, yMm: 0 };
          const first = points[0] ?? last;
          onChange([...points, { xMm: (last.xMm + first.xMm) / 2, yMm: (last.yMm + first.yMm) / 2 }]);
        }}><Plus size={13} /> Añadir vértice</button>
    </section>
  );
}

function copyPrimitive(primitive: ParametricPrimitive, count: number) {
  const clone = structuredClone(primitive);
  clone.id = `piece-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`}`;
  clone.name = `${primitive.name} copia`;
  clone.transform.xMm += Math.max(8, primitiveHalfExtents(primitive).x * 0.45);
  return normalizeParametricSolidsDocument({ ...createEmptyParametricSolidsDocument(), primitives: [clone] }).primitives[0] ?? createParametricPrimitive(primitive.type, primitive.operation, count);
}

function stretchCutterAlongNormal(item: ParametricPrimitive, depthMm: number) {
  const depth = Math.min(5000, Math.max(1, depthMm));
  if (isTwoDimensionalPrimitive(item)) {
    item.geometry.depthMm = depth;
    return;
  }
  if (item.type === 'box' || item.type === 'cylinder' || item.type === 'cone' || item.type === 'prism' || item.type === 'pyramid') {
    item.geometry.heightMm = depth;
    return;
  }
  if (item.type === 'capsule') item.geometry.cylinderHeightMm = Math.max(0, depth - item.geometry.radiusMm * 2);
}

export function ParametricSolidsStudio() {
  const [document, setDocument] = useState(readDraft);
  const [history, setHistory] = useState<ParametricSolidsDocument[]>(() => [document]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [selectedId, setSelectedId] = useState('');
  const selected = document.primitives.find((item) => item.id === selectedId) ?? null;
  const [placement, setPlacement] = useState<{ type: PrimitiveKind; operation: PrimitiveOperation } | null>(null);
  const [transformMode, setTransformMode] = useState<PrimitiveTransformMode>('translate');
  const [transformSpace, setTransformSpace] = useState<PrimitiveTransformSpace>('world');
  const [snapEnabled, setSnapEnabled] = useState(false);
  const [snapSteps, setSnapSteps] = useState({ translate: 1, rotate: 15, scale: 0.1 });
  const [objectSnapEnabled, setObjectSnapEnabled] = useState(true);
  const [objectSnapDistanceMm, setObjectSnapDistanceMm] = useState(2);
  const activeSnapStep = transformMode === 'translate' ? snapSteps.translate : transformMode === 'rotate' ? snapSteps.rotate : snapSteps.scale;
  const updateSnapStep = (value: number) => {
    setSnapSteps((current) => ({ ...current, [transformMode]: value }));
  };
  const [notice, setNotice] = useState('');
  const [fileError, setFileError] = useState('');
  const [titleDraft, setTitleDraft] = useState(document.title);
  const [nameDraft, setNameDraft] = useState(selected?.name ?? '');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textureInputRef = useRef<HTMLInputElement>(null);
  const [textureError, setTextureError] = useState('');
  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  useEffect(() => {
    try { window.localStorage.setItem(draftKey, JSON.stringify(document)); }
    catch { setNotice('El navegador no pudo guardar el borrador local. Descarga el proyecto para conservarlo.'); }
  }, [document]);

  useEffect(() => {
    if (!document.primitives.some((item) => item.id === selectedId)) setSelectedId(document.primitives.at(-1)?.id ?? '');
  }, [document.primitives, selectedId]);

  useEffect(() => { setNameDraft(selected?.name ?? ''); }, [selected?.id, selected?.name]);
  useEffect(() => { setTitleDraft(document.title); }, [document.title]);

  const pushDocument = (next: ParametricSolidsDocument) => {
    const normalized = normalizeParametricSolidsDocument(next);
    if (JSON.stringify(normalized) === JSON.stringify(document)) return;
    const updatedHistory = [...history.slice(0, historyIndex + 1), normalized].slice(-80);
    setHistory(updatedHistory);
    setHistoryIndex(updatedHistory.length - 1);
    setDocument(normalized);
    setNotice('');
    setFileError('');
  };

  const undo = () => {
    if (!canUndo) return;
    const nextIndex = historyIndex - 1;
    setHistoryIndex(nextIndex);
    setDocument(history[nextIndex]);
    setNotice('');
  };
  const redo = () => {
    if (!canRedo) return;
    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    setDocument(history[nextIndex]);
    setNotice('');
  };

  const patchPrimitive = (id: string, update: (item: ParametricPrimitive) => ParametricPrimitive) => {
    const next = {
      ...document,
      primitives: document.primitives.map((item) => item.id === id ? update(structuredClone(item)) : item),
    };
    pushDocument(next);
  };

  const updateSurface = (id: string, update: (surface: PrimitiveSurfaceSettings) => PrimitiveSurfaceSettings) => {
    patchPrimitive(id, (item) => ({ ...item, surface: update(structuredClone(item.surface)) }));
  };

  const updateLighting = (update: Partial<SceneLightingSettings>) => {
    pushDocument({ ...document, lighting: { ...document.lighting, ...update, preset: 'custom' } });
  };

  const selectLightingPreset = (preset: LightingPreset) => {
    pushDocument({ ...document, lighting: preset === 'custom' ? { ...document.lighting, preset } : sceneLightingPreset(preset) });
  };

  const handleTextureFile = async (file: File | undefined, primitiveId: string) => {
    if (!file) return;
    setTextureError('');
    try {
      const imageDataUrl = await compressTextureImage(file);
      const target = document.primitives.find((item) => item.id === primitiveId);
      if (!target) return;
      const totalWithoutThisImage = document.primitives.reduce((total, item) => total + item.surface.imageDataUrl.length, 0) - target.surface.imageDataUrl.length;
      if (totalWithoutThisImage + imageDataUrl.length > PARAMETRIC_TEXTURES_MAX_TOTAL_CHARS) {
        throw new Error('El proyecto admite hasta 1,5 MB de imágenes de textura integradas. Quita una imagen o elige otra más pequeña.');
      }
      patchPrimitive(primitiveId, (item) => ({ ...item, surface: { ...item.surface, pattern: 'image', imageDataUrl } }));
    } catch (error) {
      setTextureError(error instanceof Error ? error.message : 'No se pudo preparar la imagen.');
    } finally {
      if (textureInputRef.current) textureInputRef.current.value = '';
    }
  };

  const addAtOrigin = (type: PrimitiveKind, operation: PrimitiveOperation) => {
    if (document.primitives.length >= PARAMETRIC_SOLIDS_MAX_PRIMITIVES) {
      setNotice(`El modelo admite hasta ${PARAMETRIC_SOLIDS_MAX_PRIMITIVES} piezas.`);
      return;
    }
    const primitive = createParametricPrimitive(type, operation, document.primitives.length, document.primitives.length);
    if (operation === 'hole' && isTwoDimensionalPrimitive(primitive)) primitive.geometry.depthMm = 12;
    const solidPieces = document.primitives.filter((item) => item.visible && item.operation === 'solid');
    if (operation === 'hole' && solidPieces.length) {
      const limits = solidPieces.reduce((current, item) => {
        const half = primitiveHalfExtents(item);
        return {
          minX: Math.min(current.minX, item.transform.xMm - half.x), maxX: Math.max(current.maxX, item.transform.xMm + half.x),
          minY: Math.min(current.minY, item.transform.yMm - half.y), maxY: Math.max(current.maxY, item.transform.yMm + half.y),
          minZ: Math.min(current.minZ, item.transform.zMm - half.z), maxZ: Math.max(current.maxZ, item.transform.zMm + half.z),
        };
      }, { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity });
      primitive.transform.xMm = (limits.minX + limits.maxX) / 2;
      primitive.transform.yMm = (limits.minY + limits.maxY) / 2;
      primitive.transform.zMm = (limits.minZ + limits.maxZ) / 2;
      stretchCutterAlongNormal(primitive, limits.maxY - limits.minY + 8);
    } else if (operation === 'solid') {
      const size = Math.max(...solidPieces.map((item) => primitiveHalfExtents(item).x), 0);
      if (size > 0) primitive.transform.xMm = size + primitiveHalfExtents(primitive).x + 4;
    }
    pushDocument({ ...document, primitives: [...document.primitives, primitive] });
    setSelectedId(primitive.id);
    setPlacement(null);
    setNotice(`${primitiveLabel(type)} añadida al origen. Ajusta su posición en el inspector.`);
  };

  const placeOnFace = ({ type, operation, point, normal }: { type: PrimitiveKind; operation: PrimitiveOperation; point: [number, number, number]; normal: [number, number, number] }) => {
    if (document.primitives.length >= PARAMETRIC_SOLIDS_MAX_PRIMITIVES) return;
    const primitive = createParametricPrimitive(type, operation, document.primitives.length, document.primitives.length);
    const direction = new THREE.Vector3(...normal).normalize();
    const solidPieces = document.primitives.filter((item) => item.visible && item.operation === 'solid');
    if (operation === 'hole' && solidPieces.length) {
      const limits = solidPieces.reduce((current, item) => {
        const half = primitiveHalfExtents(item);
        const { xMm, yMm, zMm } = item.transform;
        return {
          minX: Math.min(current.minX, xMm - half.x), maxX: Math.max(current.maxX, xMm + half.x),
          minY: Math.min(current.minY, yMm - half.y), maxY: Math.max(current.maxY, yMm + half.y),
          minZ: Math.min(current.minZ, zMm - half.z), maxZ: Math.max(current.maxZ, zMm + half.z),
        };
      }, { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity });
      const projectedSpan = Math.abs(direction.x) * (limits.maxX - limits.minX)
        + Math.abs(direction.y) * (limits.maxY - limits.minY)
        + Math.abs(direction.z) * (limits.maxZ - limits.minZ);
      stretchCutterAlongNormal(primitive, projectedSpan + 8);
    }
    const normalAxis = isTwoDimensionalPrimitive(primitive) || primitive.type === 'torus'
      ? new THREE.Vector3(0, 0, 1)
      : new THREE.Vector3(0, 1, 0);
    const orientation = new THREE.Quaternion().setFromUnitVectors(normalAxis, direction);
    const euler = new THREE.Euler().setFromQuaternion(orientation, 'XYZ');
    primitive.transform.rotationXDeg = THREE.MathUtils.radToDeg(euler.x);
    primitive.transform.rotationYDeg = THREE.MathUtils.radToDeg(euler.y);
    primitive.transform.rotationZDeg = THREE.MathUtils.radToDeg(euler.z);
    const halfHeight = isTwoDimensionalPrimitive(primitive)
      ? primitive.geometry.depthMm / 2
      : primitive.type === 'sphere'
        ? primitive.geometry.radiusMm
        : primitive.type === 'torus'
          ? primitive.geometry.tubeRadiusMm
          : primitive.type === 'capsule'
            ? primitive.geometry.cylinderHeightMm / 2 + primitive.geometry.radiusMm
            : 'heightMm' in primitive.geometry ? primitive.geometry.heightMm / 2 : 0;
    const distance = operation === 'hole' ? Math.max(0.3, halfHeight - 0.25) : Math.max(0, halfHeight - 0.5);
    const sign = operation === 'hole' ? -1 : 1;
    primitive.transform.xMm = point[0] + direction.x * distance * sign;
    primitive.transform.yMm = point[1] + direction.y * distance * sign;
    primitive.transform.zMm = point[2] + direction.z * distance * sign;
    pushDocument({ ...document, primitives: [...document.primitives, primitive] });
    setSelectedId(primitive.id);
    setPlacement(null);
    setNotice(`${primitiveLabel(type)} colocada sobre la cara. Puedes ajustar cualquier medida y coordenada.`);
  };

  const handleOpenFile = async (file?: File) => {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      const next = restoreParametricSolidsProject(parsed);
      setHistory([next]);
      setHistoryIndex(0);
      setDocument(next);
      setSelectedId(next.primitives[0]?.id ?? '');
      setPlacement(null);
      setNotice(`Proyecto “${next.title}” abierto.`);
      setFileError('');
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'No se pudo abrir el archivo.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const saveFile = async () => {
    try {
      const contents = await serializeParametricSolidsProject(document);
      const filename = `${document.title.trim().toLowerCase().replace(/[^a-z0-9áéíóúñ]+/gi, '-').replace(/^-|-$/g, '') || 'modelo-parametrico'}.vcparam.json`;
      downloadFile(filename, contents);
      setNotice('Proyecto paramétrico descargado. También se conserva un borrador en este navegador.');
      setFileError('');
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'No se pudo guardar el proyecto.');
    }
  };

  const duplicatePrimitive = (id: string) => {
    const source = document.primitives.find((item) => item.id === id);
    if (!source || document.primitives.length >= PARAMETRIC_SOLIDS_MAX_PRIMITIVES) {
      setNotice(`El modelo admite hasta ${PARAMETRIC_SOLIDS_MAX_PRIMITIVES} piezas.`);
      return;
    }
    const duplicate = copyPrimitive(source, document.primitives.length + 1);
    const totalTextureChars = document.primitives.reduce((total, item) => total + item.surface.imageDataUrl.length, 0);
    if (totalTextureChars + duplicate.surface.imageDataUrl.length > PARAMETRIC_TEXTURES_MAX_TOTAL_CHARS) {
      setNotice('No se duplicó la imagen: el proyecto alcanzaría el límite de 1,5 MB en texturas integradas.');
      return;
    }
    pushDocument({ ...document, primitives: [...document.primitives, duplicate] });
    setSelectedId(duplicate.id);
  };

  const addBooleanOperation = (operation: ParametricBooleanOperation) => {
    const currentPair = document.booleanOperations.find((item) =>
      item.leftPrimitiveId === operation.leftPrimitiveId || item.leftPrimitiveId === operation.rightPrimitiveId
      || item.rightPrimitiveId === operation.leftPrimitiveId || item.rightPrimitiveId === operation.rightPrimitiveId);
    if (currentPair) {
      const samePair = (currentPair.leftPrimitiveId === operation.leftPrimitiveId && currentPair.rightPrimitiveId === operation.rightPrimitiveId)
        || (currentPair.leftPrimitiveId === operation.rightPrimitiveId && currentPair.rightPrimitiveId === operation.leftPrimitiveId);
      if (!samePair) {
        setNotice('Cada pieza participa en una sola operación CSG a la vez. Elimina o edita la operación existente primero.');
        return;
      }
      pushDocument({ ...document, booleanOperations: document.booleanOperations.map((item) => item.id === currentPair.id ? { ...operation, id: item.id } : item) });
      setSelectedId(operation.leftPrimitiveId);
      setNotice(`${BOOLEAN_OPERATION_LABELS[operation.kind]} actualizada para estas piezas.`);
      return;
    }
    if (document.booleanOperations.length >= PARAMETRIC_SOLIDS_MAX_BOOLEAN_OPERATIONS) {
      setNotice(`El modelo admite hasta ${PARAMETRIC_SOLIDS_MAX_BOOLEAN_OPERATIONS} operaciones paramétricas.`);
      return;
    }
    pushDocument({ ...document, booleanOperations: [...document.booleanOperations, operation] });
    setSelectedId(operation.leftPrimitiveId);
    setNotice(`${BOOLEAN_OPERATION_LABELS[operation.kind]} agregada. Las dos piezas originales continúan editables.`);
  };

  const updateBooleanOperation = (id: string, update: (operation: ParametricBooleanOperation) => ParametricBooleanOperation) => {
    pushDocument({ ...document, booleanOperations: document.booleanOperations.map((item) => item.id === id ? update(item) : item) });
  };

  const deleteBooleanOperation = (id: string) => {
    pushDocument({ ...document, booleanOperations: document.booleanOperations.filter((item) => item.id !== id) });
  };

  const togglePrimitiveVisibility = (id: string) => {
    patchPrimitive(id, (item) => ({ ...item, visible: !item.visible }));
  };

  const deletePrimitive = (id: string) => {
    if (!document.primitives.some((item) => item.id === id)) return;
    pushDocument({
      ...document,
      primitives: document.primitives.filter((item) => item.id !== id),
      booleanOperations: document.booleanOperations.filter((item) => item.leftPrimitiveId !== id && item.rightPrimitiveId !== id),
    });
    if (selectedId === id) setSelectedId('');
  };

  const commitTransform = (id: string, transform: PrimitiveTransform) => {
    patchPrimitive(id, (item) => ({ ...item, transform }));
  };

  const commitDimensionResize = (id: string, axis: PrimitiveDimensionAxis, geometryDeltaMm: number, currentAxisExtentMm: number) => {
    patchPrimitive(id, (item) => resizePrimitiveDimension(item, axis, geometryDeltaMm, currentAxisExtentMm));
  };

  const totalVisible = useMemo(() => document.primitives.filter((item) => item.visible).length, [document.primitives]);

  return (
    <section className="parametric-solids" aria-label="Editor paramétrico de sólidos">
      <header className="parametric-solids__topbar">
        <div className="parametric-solids__project-name">
          <label htmlFor="parametric-project-title">Nombre del modelo</label>
          <input id="parametric-project-title" value={titleDraft} maxLength={100}
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={() => pushDocument({ ...document, title: titleDraft.trim() || 'Modelo paramétrico' })} />
          <span>{document.primitives.length}/{PARAMETRIC_SOLIDS_MAX_PRIMITIVES} piezas · mm</span>
        </div>
        <div className="parametric-solids__actions">
          <button type="button" className="button button-outline" onClick={undo} disabled={!canUndo} title="Deshacer"><Undo2 size={15} /> <span>Deshacer</span></button>
          <button type="button" className="button button-outline" onClick={redo} disabled={!canRedo} title="Rehacer"><Redo2 size={15} /> <span>Rehacer</span></button>
          <button type="button" className="button button-outline" onClick={() => fileInputRef.current?.click()} aria-label="Abrir proyecto paramétrico" title="Abrir proyecto"><FolderOpen size={15} /> <span>Abrir</span></button>
          <input ref={fileInputRef} className="parametric-solids__file-input" type="file" accept=".json,.vcparam.json,application/json" onChange={(event) => void handleOpenFile(event.target.files?.[0])} />
          <button type="button" className="button button-dark" onClick={() => void saveFile()} aria-label="Guardar proyecto paramétrico" title="Guardar proyecto"><Save size={15} /> <span>Guardar proyecto</span></button>
        </div>
      </header>

      <div className="parametric-solids__modebar" aria-label="Crear pieza" role="toolbar">
        <div className="parametric-solids__mode-select">
          <button type="button" aria-pressed={!placement || placement.operation === 'solid'} className={!placement || placement.operation === 'solid' ? 'is-active' : ''} onClick={() => setPlacement({ type: placement?.type ?? 'box', operation: 'solid' })}><Box size={15} /> Sólido</button>
          <button type="button" aria-pressed={placement?.operation === 'hole'} className={placement?.operation === 'hole' ? 'is-active is-hole' : ''} onClick={() => setPlacement({ type: placement?.type ?? 'cylinder', operation: 'hole' })}><Circle size={15} /> Vaciado</button>
          <button type="button" aria-pressed={placement?.operation === 'profile'} className={placement?.operation === 'profile' ? 'is-active' : ''} onClick={() => setPlacement({ type: placement?.type ?? 'rectangle2d', operation: 'profile' })}>Perfil 2D</button>
        </div>
        <span className="parametric-solids__mode-divider" aria-hidden="true" />
        <div className="parametric-solids__shape-groups">
          {PRIMITIVE_KIND_GROUPS.map((group) => <div className="parametric-solids__shape-group" key={group.dimension} aria-label={group.label}>
            <strong>{group.dimension}</strong>
            <div className="parametric-solids__shape-buttons">{group.types.map((kind) => (
              <button type="button" key={kind} disabled={document.primitives.length >= PARAMETRIC_SOLIDS_MAX_PRIMITIVES}
                className={placement?.type === kind ? 'is-selected' : ''} aria-pressed={placement?.type === kind}
                onClick={() => setPlacement({ type: kind, operation: isTwoDimensionalPrimitive(kind) ? 'profile' : placement?.operation === 'profile' ? 'solid' : placement?.operation ?? 'solid' })}>
                <span>{primitiveLabel(kind)}</span>
              </button>
            ))}</div>
          </div>)}
        </div>
        <button type="button" className="parametric-solids__origin-add" onClick={() => addAtOrigin(placement?.type ?? 'box', placement?.operation ?? 'solid')} disabled={document.primitives.length >= PARAMETRIC_SOLIDS_MAX_PRIMITIVES}>
          <ArrowDownToLine size={14} /> Añadir selección
        </button>
        {placement && <button type="button" className="parametric-solids__cancel" onClick={() => setPlacement(null)}><X size={14} /> Cancelar</button>}
      </div>

      {(notice || fileError) && <div className={`parametric-solids__notice${fileError ? ' is-error' : ''}`} role={fileError ? 'alert' : 'status'}>{fileError || notice}</div>}

      <div className="parametric-solids__workspace">
        <aside className="parametric-solids__panel parametric-solids__tree" aria-label="Piezas del modelo">
          <div className="parametric-solids__panel-heading"><div><span>ESTRUCTURA</span><h2>Piezas</h2></div><b>{totalVisible} visibles</b></div>
          {document.primitives.length === 0 ? <p className="parametric-solids__empty">Selecciona una forma y colócala sobre el plano o añade una pieza en el origen.</p> : (
            <ul className="parametric-solids__piece-list">
              {document.primitives.map((item) => (
                <li key={item.id} className={item.id === selectedId ? 'is-selected' : ''}>
                  <button type="button" className="parametric-solids__piece-select" onClick={() => setSelectedId(item.id)}>
                    <i style={{ backgroundColor: item.color }} />
                    <span><strong>{item.name}</strong><small>{item.operation === 'hole' ? 'Vaciado' : item.operation === 'profile' ? 'Perfil / malla independiente' : 'Sólido'} · {primitiveLabel(item.type)}</small></span>
                  </button>
                  <button type="button" className="parametric-solids__piece-visibility" title={item.visible ? 'Ocultar pieza' : 'Mostrar pieza'} aria-label={item.visible ? `Ocultar ${item.name}` : `Mostrar ${item.name}`}
                    onClick={() => togglePrimitiveVisibility(item.id)}>{item.visible ? <Eye size={15} /> : <EyeOff size={15} />}</button>
                </li>
              ))}
            </ul>
          )}
          {document.booleanOperations.length > 0 && <section className="parametric-solids__operation-list" aria-label="Operaciones paramétricas">
            <div className="parametric-solids__operation-heading"><h3>Operaciones CSG</h3><span>{document.booleanOperations.length}/{PARAMETRIC_SOLIDS_MAX_BOOLEAN_OPERATIONS}</span></div>
            {document.booleanOperations.map((operation) => {
              const left = document.primitives.find((item) => item.id === operation.leftPrimitiveId);
              const right = document.primitives.find((item) => item.id === operation.rightPrimitiveId);
              return <div key={operation.id} className="parametric-solids__operation-card">
                <div className="parametric-solids__operation-pair"><strong title="Orden de operandos para las restas">{left?.name ?? 'Pieza'} → {right?.name ?? 'Pieza'}</strong><button type="button" aria-label={`Eliminar operación entre ${left?.name ?? 'pieza'} y ${right?.name ?? 'pieza'}`} onClick={() => deleteBooleanOperation(operation.id)}><Trash2 size={13} /></button></div>
                <label><span>Tipo</span><select aria-label={`Tipo de operación entre ${left?.name ?? 'pieza'} y ${right?.name ?? 'pieza'}`} value={operation.kind} onChange={(event) => updateBooleanOperation(operation.id, (current) => ({ ...current, kind: event.target.value as ParametricBooleanOperationKind }))}>
                  {BOOLEAN_OPERATION_KINDS.map((kind) => <option key={kind} value={kind}>{BOOLEAN_OPERATION_LABELS[kind]}</option>)}
                </select></label>
                {operation.kind === 'weld' && <NumericDraft label="Tolerancia de soldadura" value={operation.weldToleranceMm} min={0} max={10} step={0.01} suffix="mm" onCommit={(value) => updateBooleanOperation(operation.id, (current) => ({ ...current, weldToleranceMm: value }))} />}
              </div>;
            })}
            <small>Las operaciones se vuelven a calcular desde las piezas fuente en cada cambio.</small>
          </section>}
          <button type="button" className="parametric-solids__sample" onClick={() => {
            const sample = createParametricSolidsSample();
            pushDocument(sample);
            setSelectedId(sample.primitives[0]?.id ?? '');
            setPlacement(null);
          }}><RotateCcw size={14} /> Cargar figura de ejemplo</button>
        </aside>

        <main className="parametric-solids__canvas-panel" aria-label="Modelo 3D">
          <div className="parametric-solids__canvas-heading"><div><span>VISTA DE TRABAJO</span><strong>{document.title || 'Modelo sin título'}</strong></div><span>Órbita · selección · transformación · colocación</span></div>
          <ParametricSolids3DViewer document={document} selectedPrimitiveId={selectedId} pendingPlacement={placement}
            transformMode={transformMode} transformSpace={transformSpace}
            translationSnapMm={snapEnabled && transformMode === 'translate' ? snapSteps.translate : null}
            rotationSnapDeg={snapEnabled && transformMode === 'rotate' ? snapSteps.rotate : null}
            scaleSnap={snapEnabled && transformMode === 'scale' ? snapSteps.scale : null}
            snapEnabled={snapEnabled} snapStep={activeSnapStep}
            objectSnapEnabled={objectSnapEnabled} objectSnapDistanceMm={objectSnapDistanceMm}
            onSelect={setSelectedId} onPlace={placeOnFace} onTransformCommit={commitTransform}
            onDimensionResizeCommit={commitDimensionResize}
            onTransformModeChange={setTransformMode} onTransformSpaceChange={setTransformSpace}
            onSnapEnabledChange={setSnapEnabled} onSnapStepChange={updateSnapStep}
            onObjectSnapEnabledChange={setObjectSnapEnabled} onObjectSnapDistanceChange={setObjectSnapDistanceMm}
            onBooleanOperation={addBooleanOperation} onDuplicatePrimitive={duplicatePrimitive} onDeletePrimitive={deletePrimitive} onTogglePrimitiveVisibility={togglePrimitiveVisibility}
            onCancelPlacement={() => setPlacement(null)} />
          <p className="parametric-solids__precision-note">Las piezas fuente conservan sus parámetros. Uniones, restas, intersecciones y soldaduras se recalculan solo para esta vista previa.</p>
        </main>

        <aside className="parametric-solids__panel parametric-solids__inspector" aria-label="Propiedades de pieza">
          <div className="parametric-solids__panel-heading"><div><span>INSPECTOR</span><h2>{selected ? selected.name : 'Sin selección'}</h2></div></div>
          {!selected ? <p className="parametric-solids__empty">Selecciona una pieza en la lista o en la vista 3D para editar sus parámetros.</p> : (
            <div className="parametric-solids__inspector-content">
              <label className="parametric-solids__field"><span>Nombre</span><input type="text" value={nameDraft} maxLength={80} onChange={(event) => setNameDraft(event.target.value)} onBlur={() => patchPrimitive(selected.id, (item) => ({ ...item, name: nameDraft.trim() || primitiveLabel(item.type) }))} /></label>
              <label className="parametric-solids__field"><span>Operación</span><select value={selected.operation} onChange={(event) => {
                const operation = event.target.value as PrimitiveOperation;
                patchPrimitive(selected.id, (item) => {
                  if (isTwoDimensionalPrimitive(item) && operation !== 'profile') return { ...item, operation, geometry: { ...item.geometry, depthMm: Math.max(1, item.geometry.depthMm) } } as ParametricPrimitive;
                  return { ...item, operation };
                });
              }}><option value="solid">Sólido · añade volumen</option><option value="hole">Vaciado · resta volumen</option><option value="profile">Perfil / malla independiente</option></select></label>

              <section className="parametric-solids__field-group"><h3>{isTwoDimensionalPrimitive(selected) ? 'Perfil 2D' : 'Sólido 3D'} · {primitiveLabel(selected.type)}</h3><div className="parametric-solids__field-grid">
                {geometryFields[selected.type].map((field) => {
                  const geometry = selected.geometry as unknown as Record<string, number>;
                  return <NumericDraft key={field.key} label={field.label} value={geometry[field.key]} min={field.min} max={field.max} step={field.step} suffix={field.key.toLowerCase().endsWith('mm') ? 'mm' : undefined}
                    onCommit={(value) => patchPrimitive(selected.id, (item) => ({
                      ...item,
                      ...(isTwoDimensionalPrimitive(item) && field.key === 'depthMm' && value === 0 ? { operation: 'profile' as const } : {}),
                      geometry: { ...item.geometry, [field.key]: value },
                    } as ParametricPrimitive))} />;
                })}
              </div></section>

              {selected.type === 'customPolygon2d' && <ProfilePointEditor points={selected.geometry.points} onChange={(points) => patchPrimitive(selected.id, (item) => item.type === 'customPolygon2d' ? { ...item, geometry: { ...item.geometry, points } } : item)} />}

              <section className="parametric-solids__field-group"><h3>Posición y giro</h3><div className="parametric-solids__field-grid parametric-solids__field-grid--transform">
                {transformFields.map((field) => <NumericDraft key={field.key} label={field.label} value={selected.transform[field.key]} min={field.min} max={field.max} step={field.step} suffix={field.key.endsWith('Mm') ? 'mm' : '°'}
                  onCommit={(value) => patchPrimitive(selected.id, (item) => ({ ...item, transform: { ...item.transform, [field.key]: value } }))} />)}
              </div></section>

              <section className="parametric-solids__field-group"><h3>Escala por eje</h3><div className="parametric-solids__field-grid">
                {scaleFields.map((field) => <NumericDraft key={field.key} label={field.label} value={selected.transform[field.key]} min={0.01} max={100} step={0.01} suffix="×"
                  onCommit={(value) => patchPrimitive(selected.id, (item) => ({ ...item, transform: { ...item.transform, [field.key]: value } }))} />)}
              </div></section>

              <label className="parametric-solids__field parametric-solids__color-field"><span>Color base / tinte</span><input type="color" value={selected.color} onChange={(event) => patchPrimitive(selected.id, (item) => ({ ...item, color: event.target.value }))} /></label>

              <section className="parametric-solids__field-group parametric-solids__surface-editor" aria-label="Textura y material">
                <h3>Textura y material</h3>
                <label className="parametric-solids__field"><span>Superficie</span><select value={selected.surface.pattern} onChange={(event) => {
                  const pattern = event.target.value as SurfacePattern;
                  if (pattern === 'image' && !selected.surface.imageDataUrl) { textureInputRef.current?.click(); return; }
                  updateSurface(selected.id, (surface) => ({ ...surface, pattern }));
                }}>
                  <option value="none">Color plano</option><option value="checker">Cuadrícula</option><option value="stripes">Franjas</option><option value="dots">Puntos</option><option value="brick">Ladrillo</option><option value="wood">Madera</option><option value="noise">Concreto / grano</option><option value="image">Imagen local</option>
                </select></label>
                <div className="parametric-solids__texture-actions">
                  <input ref={textureInputRef} className="parametric-solids__file-input" type="file" accept="image/png,image/jpeg,image/webp" aria-label={`Elegir textura para ${selected.name}`} onChange={(event) => void handleTextureFile(event.target.files?.[0], selected.id)} />
                  <button type="button" className="parametric-solids__add-point" onClick={() => textureInputRef.current?.click()}><ImageUp size={13} /> {selected.surface.imageDataUrl ? 'Cambiar imagen' : 'Cargar imagen'}</button>
                  {selected.surface.imageDataUrl && <button type="button" className="parametric-solids__add-point" onClick={() => updateSurface(selected.id, (surface) => ({ ...surface, imageDataUrl: '', pattern: surface.pattern === 'image' ? 'none' : surface.pattern }))}>Quitar imagen</button>}
                </div>
                <small className="parametric-solids__helper">PNG, JPEG o WebP; se reduce a 512 px y se incorpora al proyecto. Límite del proyecto: 1,5 MB en imágenes.</small>
                {textureError && <small className="parametric-solids__inline-error" role="alert">{textureError}</small>}
                {selected.surface.pattern !== 'none' && <>
                  <div className="parametric-solids__field-grid">
                    <NumericDraft label="Repeticiones U" value={selected.surface.repeatX} min={0.1} max={20} step={0.1} onCommit={(value) => updateSurface(selected.id, (surface) => ({ ...surface, repeatX: value }))} />
                    <NumericDraft label="Repeticiones V" value={selected.surface.repeatY} min={0.1} max={20} step={0.1} onCommit={(value) => updateSurface(selected.id, (surface) => ({ ...surface, repeatY: value }))} />
                    <NumericDraft label="Giro de textura" value={selected.surface.rotationDeg} min={-180} max={180} step={1} suffix="°" onCommit={(value) => updateSurface(selected.id, (surface) => ({ ...surface, rotationDeg: value }))} />
                    <NumericDraft label="Rugosidad" value={selected.surface.roughness} min={0} max={1} step={0.01} onCommit={(value) => updateSurface(selected.id, (surface) => ({ ...surface, roughness: value }))} />
                    <NumericDraft label="Metallicidad" value={selected.surface.metalness} min={0} max={1} step={0.01} onCommit={(value) => updateSurface(selected.id, (surface) => ({ ...surface, metalness: value }))} />
                    <NumericDraft label="Relieve" value={selected.surface.bumpScale} min={0} max={2} step={0.01} onCommit={(value) => updateSurface(selected.id, (surface) => ({ ...surface, bumpScale: value }))} />
                  </div>
                </>}
              </section>
              <div className="parametric-solids__piece-actions">
                <button type="button" className="button button-outline" onClick={() => duplicatePrimitive(selected.id)} disabled={document.primitives.length >= PARAMETRIC_SOLIDS_MAX_PRIMITIVES}><Copy size={14} /> Duplicar</button>
                <button type="button" className="button button-outline danger" onClick={() => deletePrimitive(selected.id)}><Trash2 size={14} /> Eliminar</button>
              </div>
            </div>
          )}
          <details className="parametric-solids__lighting-settings">
            <summary><Sun size={14} /> Iluminación y sombras</summary>
            <div className="parametric-solids__lighting-content">
              <label className="parametric-solids__field"><span>Estudio de luz</span><select value={document.lighting.preset} onChange={(event) => selectLightingPreset(event.target.value as LightingPreset)}>
                <option value="studio">Estudio</option><option value="daylight">Luz día</option><option value="warm">Cálida</option><option value="dramatic">Dramática</option><option value="custom">Personalizada</option>
              </select></label>
              <div className="parametric-solids__field-grid">
                <NumericDraft label="Ambiente" value={document.lighting.ambientIntensity} min={0} max={5} step={0.1} onCommit={(value) => updateLighting({ ambientIntensity: value })} />
                <NumericDraft label="Luz principal" value={document.lighting.keyIntensity} min={0} max={8} step={0.1} onCommit={(value) => updateLighting({ keyIntensity: value })} />
                <NumericDraft label="Relleno" value={document.lighting.fillIntensity} min={0} max={5} step={0.1} onCommit={(value) => updateLighting({ fillIntensity: value })} />
                <NumericDraft label="Reflejos de entorno" value={document.lighting.environmentIntensity} min={0} max={2} step={0.05} onCommit={(value) => updateLighting({ environmentIntensity: value })} />
                <NumericDraft label="Azimut" value={document.lighting.keyAzimuthDeg} min={-180} max={180} step={1} suffix="°" onCommit={(value) => updateLighting({ keyAzimuthDeg: value })} />
                <NumericDraft label="Elevación" value={document.lighting.keyElevationDeg} min={5} max={85} step={1} suffix="°" onCommit={(value) => updateLighting({ keyElevationDeg: value })} />
              </div>
              <div className="parametric-solids__lighting-colors">
                <label className="parametric-solids__field parametric-solids__color-field"><span>Color ambiente</span><input type="color" value={document.lighting.ambientColor} onChange={(event) => updateLighting({ ambientColor: event.target.value })} /></label>
                <label className="parametric-solids__field parametric-solids__color-field"><span>Luz principal</span><input type="color" value={document.lighting.keyColor} onChange={(event) => updateLighting({ keyColor: event.target.value })} /></label>
                <label className="parametric-solids__field parametric-solids__color-field"><span>Luz de relleno</span><input type="color" value={document.lighting.fillColor} onChange={(event) => updateLighting({ fillColor: event.target.value })} /></label>
              </div>
              <NumericDraft label="Opacidad de sombra" value={document.lighting.shadowOpacity} min={0} max={1} step={0.01} onCommit={(value) => updateLighting({ shadowOpacity: value })} />
              <label className="parametric-solids__shadow-toggle"><input type="checkbox" checked={document.lighting.shadowsEnabled} onChange={(event) => updateLighting({ shadowsEnabled: event.target.checked })} /><span>Sombras proyectadas</span></label>
              <small className="parametric-solids__helper">Los cambios quedan guardados en el borrador y en el archivo del proyecto.</small>
            </div>
          </details>
        </aside>
      </div>
      <div className="parametric-solids__footnote"><ArrowLeftRight size={14} /><span>Los modelos permanecen editables en archivos <code>.vcparam.json</code>. La vista CSG es experimental; este editor no genera archivos CAD certificados ni planos de fabricación.</span><FileUp size={14} /></div>
    </section>
  );
}


import { useId, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { geometryForPrimitive, worldSurfacePatchMetrics } from './ParametricSolids3DViewer';
import { createSurfacePatchResolver, fitSurfacePatchImage } from './parametricFaceDesignGeometry';
import type { ParametricFaceDesign, ParametricFaceDesignAsset, ParametricPrimitive } from './parametricSolidModel';

type Offset = { offsetU: number; offsetV: number };
const mm = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 });
function snapOffset(value: number) {
  const step = Math.round(value * 4) / 4;
  return Math.max(-1, Math.min(1, Math.abs(value - step) < 0.025 ? step : value));
}

export function ParametricFaceWorkspace({ primitive, design, asset, onMove, onFit }: {
  primitive: ParametricPrimitive;
  design: ParametricFaceDesign;
  asset?: ParametricFaceDesignAsset;
  onMove?: (offset: Offset) => void;
  onFit?: (fit: Offset & { fitRatio: number; rotationDeg: number }) => void;
}) {
  const clipId = useId();
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; start: Offset; next?: Offset } | null>(null);
  const [draft, setDraft] = useState<Offset | null>(null);
  const [fitNotice, setFitNotice] = useState('');
  const aspectRatio = asset?.aspectRatio ?? 1;
  const preview = useMemo(() => {
    const geometry = geometryForPrimitive(primitive);
    try {
      const patch = createSurfacePatchResolver(geometry).restore(design.anchorLocal, design.normalLocal, design.tangentLocal, design.faceSignature);
      if (!patch) return null;
      const mesh = new THREE.Mesh(geometry, []);
      mesh.scale.set(primitive.transform.scaleX, primitive.transform.scaleY, primitive.transform.scaleZ);
      const base = worldSurfacePatchMetrics(mesh, patch, design.tangentLocal);
      const rotated = worldSurfacePatchMetrics(mesh, patch, design.tangentLocal, design.rotationDeg);
      if (!base || !rotated) return null;
      const toPath = (vertices: THREE.Vector3[]) => {
        const points = vertices.map((vertex) => {
          const point = vertex.clone().applyMatrix4(mesh.matrixWorld).sub(base.center);
          return [point.dot(base.tangent), -point.dot(base.bitangent)];
        });
        return 'M' + points.map((point) => point.join(',')).join('L') + 'Z';
      };
      const path = patch.triangles.map(({ vertices }) => toPath(vertices)).join('');
      const outline = patch.boundaryLoops.map(toPath).join('');
      const width = Math.min(rotated.widthMm, rotated.heightMm * aspectRatio) * design.fitRatio;
      const cylinder = primitive.type === 'cylinder' && Math.abs(patch.normal.y) < 0.1
        && primitive.geometry.topRadiusMm === primitive.geometry.bottomRadiusMm
        && Math.abs(primitive.transform.scaleX - primitive.transform.scaleZ) < 1e-6
        ? {
            perimeter: 2 * Math.PI * primitive.geometry.topRadiusMm * primitive.transform.scaleX,
            height: primitive.geometry.heightMm * primitive.transform.scaleY,
          }
        : null;
      return { base, rotated, curved: patch.curved, path, outline, width, height: width / aspectRatio, cylinder, patch, matrix: mesh.matrixWorld.clone() };
    } finally {
      geometry.dispose();
    }
  }, [primitive, design, aspectRatio]);

  if (!preview) return <p role="status">La cara original ya no se reconoce. Usa «Recolocar» para elegir otra.</p>;
  const { base, width, height, path, outline, curved } = preview;
  const offset = draft ?? { offsetU: design.offsetU ?? 0, offsetV: design.offsetV ?? 0 };
  const viewWidth = base.widthMm * 2.1;
  const viewHeight = base.heightMm * 2.1;
  const svgPoint = (x: number, y: number) => {
    const matrix = svg.current?.getScreenCTM();
    return matrix ? new DOMPoint(x, y).matrixTransform(matrix.inverse()) : null;
  };

  return <section className="parametric-solids__face-workspace" aria-label="Diseño 2D de la cara">
    <strong>{curved ? 'Proyección local de la curva' : 'Vista plana de la cara'}</strong>
    <span>{mm.format(base.widthMm)} × {mm.format(base.heightMm)} mm · Área {curved ? 'aprox. ' : ''}{mm.format(base.areaMm2)} mm²</span>
    <svg ref={svg} className="parametric-solids__face-preview" width="100%" height="190"
      viewBox={[-viewWidth / 2, -viewHeight / 2, viewWidth, viewHeight].join(' ')}
      aria-label="Contorno y posición del diseño" role="img"
      onPointerMove={(event) => {
        const start = drag.current;
        const point = svgPoint(event.clientX, event.clientY);
        if (!start || event.pointerId !== start.id || !point) return;
        start.next = {
          offsetU: snapOffset(start.start.offsetU + (point.x - start.x) / base.widthMm),
          offsetV: snapOffset(start.start.offsetV - (point.y - start.y) / base.heightMm),
        };
        setDraft(start.next);
      }}
      onPointerUp={(event) => {
        const interaction = drag.current;
        if (interaction?.id !== event.pointerId) return;
        drag.current = null;
        if (interaction.next) onMove?.(interaction.next);
        setDraft(null);
      }}
      onLostPointerCapture={() => { drag.current = null; setDraft(null); }}
      onPointerCancel={() => { drag.current = null; setDraft(null); }}>
      <defs><clipPath id={clipId}><path d={path} /></clipPath></defs>
      <path d={path} fill={primitive.color} />
      <path d={`M${-viewWidth / 2},0H${viewWidth / 2}M0,${-viewHeight / 2}V${viewHeight / 2}`}
        fill="none" stroke="currentColor" opacity="0.55" vectorEffect="non-scaling-stroke" strokeDasharray="3 4" pointerEvents="none" />
      {asset && <g clipPath={`url(#${clipId})`}>
        <image href={asset.dataUrl} x={-width / 2} y={-height / 2} width={width} height={height}
          transform={`translate(${offset.offsetU * base.widthMm}, ${-offset.offsetV * base.heightMm}) rotate(${-design.rotationDeg})`}
          onPointerDown={(event) => {
            const point = svgPoint(event.clientX, event.clientY);
            if (!point || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { id: event.pointerId, x: point.x, y: point.y, start: offset };
          }} />
      </g>}
      <path d={outline} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" pointerEvents="none" />
    </svg>
    {asset && onFit && !curved && <button type="button" className="parametric-solids__add-point" onClick={() => {
      const fitted = fitSurfacePatchImage(preview.patch, aspectRatio, {
        matrixWorld: preview.matrix, marginRatio: 0.9, rotationDeg: design.rotationDeg,
      });
      const maxWidth = Math.min(preview.rotated.widthMm, preview.rotated.heightMm * aspectRatio);
      if (!fitted || fitted.widthMm / maxWidth < 0.1) {
        setFitNotice('No hay espacio suficiente para encajar este diseño completo.');
        return;
      }
      const relative = fitted.center.clone().sub(base.center);
      onFit({
        offsetU: relative.dot(base.tangent) / base.widthMm,
        offsetV: relative.dot(base.bitangent) / base.heightMm,
        fitRatio: fitted.widthMm / maxWidth,
        rotationDeg: design.rotationDeg,
      });
      setFitNotice('');
    }}>Encajar diseño completo</button>}
    {fitNotice && <small role="status">{fitNotice}</small>}
    {preview.cylinder && <span>Desarrollo lateral completo del cilindro ideal · {mm.format(preview.cylinder.perimeter)} × {mm.format(preview.cylinder.height)} mm</span>}
  </section>;
}

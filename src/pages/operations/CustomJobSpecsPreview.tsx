import { useMemo, useState } from 'react';
import { FileSpreadsheet, Ruler, ShieldCheck } from 'lucide-react';
import {
  computeDimensionPreview,
  evaluateVersionedApproval,
  parseVariableDataTable,
} from './customProductionModel';
import './custom-job-specs-preview.css';

type Props = {
  widthCm?: number | null;
  heightCm?: number | null;
  approvedVersion?: number | null;
  currentVersion: number;
  approvedFileRef?: string | null;
  currentFileRef?: string | null;
};

export function CustomJobSpecsPreview({
  widthCm,
  heightCm,
  approvedVersion,
  currentVersion,
  approvedFileRef,
  currentFileRef,
}: Props) {
  const [showVarData, setShowVarData] = useState(false);
  const [varText, setVarText] = useState('');

  const hasDims = Boolean(widthCm && heightCm && widthCm > 0 && heightCm > 0);
  const preview = useMemo(
    () => (hasDims ? computeDimensionPreview({ widthCm: widthCm!, heightCm: heightCm!, bleedCm: 3 }) : null),
    [hasDims, widthCm, heightCm],
  );
  const approval = useMemo(
    () => evaluateVersionedApproval({ approvedVersion, currentVersion, approvedFileRef, currentFileRef }),
    [approvedVersion, currentVersion, approvedFileRef, currentFileRef],
  );
  const varSummary = useMemo(
    () => (varText.trim() ? parseVariableDataTable(varText) : null),
    [varText],
  );

  // Fit SVG rectangle cleanly inside 120x68 box
  const rectDims = useMemo(() => {
    if (!preview) return null;
    const maxW = 104;
    const maxH = 56;
    const scale = Math.min(maxW / preview.widthCm, maxH / preview.heightCm);
    const w = Math.max(18, Math.round(preview.widthCm * scale));
    const h = Math.max(14, Math.round(preview.heightCm * scale));
    return { w, h, x: Math.round((120 - w) / 2), y: Math.round((68 - h) / 2) };
  }, [preview]);

  return (
    <section className="cj-specs" aria-label="Vista previa técnica y datos variables">
      <div className="cj-specs-grid">
        {preview && rectDims && (
          <div className="cj-specs-card">
            <div className="cj-specs-head">
              <Ruler size={14} strokeWidth={1.6} aria-hidden="true" />
              <span>Proporción y medidas</span>
            </div>
            <div className="cj-specs-dim-row">
              <svg width="120" height="68" viewBox="0 0 120 68" role="img" aria-label={`Vista previa proporcional ${preview.widthCm} por ${preview.heightCm} cm`}>
                <rect x={rectDims.x - 3} y={rectDims.y - 3} width={rectDims.w + 6} height={rectDims.h + 6} fill="none" stroke="var(--line)" strokeDasharray="3 2" rx="2" />
                <rect x={rectDims.x} y={rectDims.y} width={rectDims.w} height={rectDims.h} fill="color-mix(in srgb, var(--orange) 12%, var(--paper))" stroke="var(--orange)" strokeWidth="1.5" rx="2" />
              </svg>
              <div className="cj-specs-dim-copy">
                <b>{preview.widthCm} × {preview.heightCm} cm</b>
                <small>{preview.areaM2} m² · {preview.orientation === 'horizontal' ? 'Horizontal' : preview.orientation === 'vertical' ? 'Vertical' : 'Cuadrado'}</small>
                <small>Con sangrado: {preview.totalWidthCm} × {preview.totalHeightCm} cm</small>
              </div>
            </div>
          </div>
        )}

        <div className="cj-specs-card">
          <div className="cj-specs-head">
            <ShieldCheck size={14} strokeWidth={1.6} aria-hidden="true" />
            <span>Aprobación por versión</span>
          </div>
          <p className={`cj-specs-approval ${approval.approved ? 'is-ok' : 'is-warn'}`}>
            <b>{approval.approved ? 'Versión autorizada' : 'Nueva aprobación requerida'}</b>
            <small>{approval.reason}</small>
          </p>
          <button
            type="button"
            className="cj-specs-toggle"
            aria-expanded={showVarData}
            onClick={() => setShowVarData((prev) => !prev)}
          >
            <FileSpreadsheet size={14} strokeWidth={1.6} aria-hidden="true" />
            Validar datos variables (Excel/CSV)
          </button>
        </div>
      </div>

      {showVarData && (
        <div className="cj-specs-vardata">
          <label htmlFor="cj-vardata-input">Pega filas desde Excel (ej. credenciales: Nombre, Cargo, QR, Foto)</label>
          <textarea
            id="cj-vardata-input"
            rows={3}
            value={varText}
            onChange={(e) => setVarText(e.target.value)}
            placeholder="Nombre&#9;Cargo&#9;QR&#9;Foto"
          />
          {varSummary && (
            <p className={`cj-specs-var-status ${varSummary.valid ? 'is-ok' : 'is-warn'}`}>
              {varSummary.rowCount} registros detectados · {varSummary.columns.length} columnas
              {varSummary.emptyCellRows > 0 ? ` · ${varSummary.emptyCellRows} filas con campos vacíos` : ' · Listo para producción'}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

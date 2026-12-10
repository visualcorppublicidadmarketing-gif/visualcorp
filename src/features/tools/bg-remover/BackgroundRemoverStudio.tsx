import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  Eraser,
  FileImage,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  createZipFromPngItems,
  processImageToPng,
  readFileAsDataUrl,
  toPngFilename,
  type BgRemovalProfile,
  type ModelProgressEvent,
} from './bgRemoverEngine';
import './background-remover-studio.css';

export type LabelArtworkHandoff = {
  name: string;
  dataUrl: string;
  widthPx: number;
  heightPx: number;
};

type BatchItem = {
  id: string;
  originalName: string;
  originalSizeBytes: number;
  originalMime: string;
  originalUrl: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  errorMessage?: string;
  resultUrl?: string;
  resultBlob?: Blob;
  resultWidth?: number;
  resultHeight?: number;
  usedDevice?: 'webgpu' | 'wasm' | 'canvas';
};

type PreviewBg = 'checker' | 'dark' | 'light' | 'magenta';

type Props = {
  variant?: 'public' | 'internal';
  onSendToLabelStudio?: (artwork: LabelArtworkHandoff) => void;
};

const MAX_BATCH_FILES = 30;
const ACCEPTED_TYPES = '.png,.jpg,.jpeg,.webp,.bmp,.avif,.gif,image/*';

const formatFileSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const makeId = () => globalThis.crypto?.randomUUID?.() || `bg-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export function BackgroundRemoverStudio({ variant = 'public', onSendToLabelStudio }: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<BatchItem[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [profile, setProfile] = useState<BgRemovalProfile>('quality');
  const [edgeRefinement, setEdgeRefinement] = useState<number>(38);
  const [autoTrim, setAutoTrim] = useState<boolean>(true);
  const [trimPaddingPx, setTrimPaddingPx] = useState<number>(12);
  const [trimPaddingInput, setTrimPaddingInput] = useState<string>('12');
  const [previewBg, setPreviewBg] = useState<PreviewBg>('checker');
  const [comparePosition, setComparePosition] = useState<number>(52);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isBatchRunning, setIsBatchRunning] = useState<boolean>(false);
  const [modelStatus, setModelStatus] = useState<string>('');
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [zipBusy, setZipBusy] = useState<boolean>(false);

  const selectedItem = useMemo(
    () => items.find((item) => item.id === selectedId) || items[0] || null,
    [items, selectedId],
  );

  const doneItems = useMemo(
    () => items.filter((item) => item.status === 'done' && item.resultBlob),
    [items],
  );

  const addFiles = useCallback(async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((file) =>
      file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|avif|gif)$/i.test(file.name),
    );
    if (!incoming.length) return;

    const availableSlots = Math.max(0, MAX_BATCH_FILES - items.length);
    const slice = incoming.slice(0, availableSlots);
    const created: BatchItem[] = [];

    for (const file of slice) {
      try {
        const originalUrl = await readFileAsDataUrl(file);
        created.push({
          id: makeId(),
          originalName: file.name,
          originalSizeBytes: file.size,
          originalMime: file.type || 'image/*',
          originalUrl,
          status: 'pending',
        });
      } catch {
        // Ignore unreadable file
      }
    }

    if (created.length) {
      setItems((prev) => [...prev, ...created]);
      setSelectedId((current) => current || created[0].id);
    }
  }, [items.length]);

  const handleProgress = useCallback((event: ModelProgressEvent) => {
    if (typeof event.progress === 'number') {
      setModelProgress(Math.round(event.progress));
    }
    if (event.status === 'initiate' || event.status === 'download' || event.status === 'progress') {
      setModelStatus('Descargando modelo IA en caché local del navegador (solo la primera vez)…');
    } else if (event.status === 'ready') {
      setModelStatus('Modelo IA listo en tu navegador.');
      setModelProgress(100);
    }
  }, []);

  const processSingleItem = useCallback(
    async (target: BatchItem) => {
      setItems((prev) =>
        prev.map((item) =>
          item.id === target.id ? { ...item, status: 'processing', errorMessage: undefined } : item,
        ),
      );
      try {
        const result = await processImageToPng(
          target.originalUrl,
          {
            profile,
            edgeRefinement,
            autoTrim,
            trimPaddingPx,
          },
          handleProgress,
        );
        setItems((prev) =>
          prev.map((item) =>
            item.id === target.id
              ? {
                  ...item,
                  status: 'done',
                  resultUrl: result.dataUrl,
                  resultBlob: result.blob,
                  resultWidth: result.width,
                  resultHeight: result.height,
                  usedDevice: result.usedDevice,
                }
              : item,
          ),
        );
        setModelStatus(
          profile === 'convert-only'
            ? 'Conversión a PNG completada.'
            : `Listo con aceleración ${result.usedDevice === 'webgpu' ? 'WebGPU' : 'WASM'} local.`,
        );
      } catch (err: any) {
        setItems((prev) =>
          prev.map((item) =>
            item.id === target.id
              ? {
                  ...item,
                  status: 'error',
                  errorMessage: err?.message || 'No se pudo procesar la imagen.',
                }
              : item,
          ),
        );
      }
    },
    [autoTrim, edgeRefinement, handleProgress, profile, trimPaddingPx],
  );

  const runBatch = useCallback(
    async (onlyPending: boolean) => {
      if (isBatchRunning) return;
      const targets = items.filter((item) => (onlyPending ? item.status !== 'done' : true));
      if (!targets.length) return;
      setIsBatchRunning(true);
      try {
        for (const item of targets) {
          setSelectedId(item.id);
          await processSingleItem(item);
        }
      } finally {
        setIsBatchRunning(false);
        setModelProgress(null);
      }
    },
    [isBatchRunning, items, processSingleItem],
  );

  const downloadOne = useCallback(
    (item: BatchItem) => {
      if (!item.resultUrl) return;
      const link = document.createElement('a');
      link.href = item.resultUrl;
      link.download = toPngFilename(item.originalName, profile === 'convert-only' ? '-png' : '-sin-fondo');
      link.click();
    },
    [profile],
  );

  const downloadZip = useCallback(async () => {
    if (!doneItems.length || zipBusy) return;
    setZipBusy(true);
    try {
      const zipBlob = await createZipFromPngItems(
        doneItems.map((item) => ({
          filename: toPngFilename(item.originalName, profile === 'convert-only' ? '-png' : '-sin-fondo'),
          blob: item.resultBlob!,
        })),
      );
      const url = URL.createObjectURL(zipBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `visualcorp-png-lote-${doneItems.length}.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } finally {
      setZipBusy(false);
    }
  }, [doneItems, profile, zipBusy]);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      if (selectedId === id) {
        setSelectedId(next[0]?.id || '');
      }
      return next;
    });
  }, [selectedId]);

  const clearAll = useCallback(() => {
    setItems([]);
    setSelectedId('');
    setModelStatus('');
    setModelProgress(null);
  }, []);

  useEffect(() => {
    if (!selectedItem && items[0]) {
      setSelectedId(items[0].id);
    }
  }, [items, selectedItem]);

  return (
    <section
      id="quitar-fondo"
      className={`vc-tool-card vc-bg-studio ${variant === 'internal' ? 'is-internal' : ''}`}
      aria-labelledby="vc-bg-studio-title"
    >
      <header className="vc-tool-card-head">
        <div>
          <span className="vc-tool-kicker">
            <Eraser size={14} aria-hidden="true" /> CONVERSOR PNG &amp; QUITAFONDOS IA POR LOTE
          </span>
          <h2 id="vc-bg-studio-title">Convierte a PNG y quita el fondo en tu navegador</h2>
          <p>
            Transforma archivos JPG, WebP, AVIF o BMP a PNG transparente con IA local (WebGPU / WASM),
            limpieza de halos, auto-recorte al contorno y descarga individual o en ZIP por lote.
          </p>
        </div>
        <div className="vc-bg-badges">
          <span className="vc-bg-pill"><Sparkles size={13} aria-hidden="true" /> 100% en navegador · Sin costo</span>
          <span className="vc-bg-pill"><Layers size={13} aria-hidden="true" /> Hasta {MAX_BATCH_FILES} archivos por lote</span>
        </div>
      </header>

      <div className="vc-bg-grid">
        <div className="vc-bg-controls">
          <div
            className={`vc-bg-dropzone${isDragging ? ' is-dragging' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setIsDragging(false);
              if (event.dataTransfer.files?.length) {
                void addFiles(event.dataTransfer.files);
              }
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED_TYPES}
              multiple
              hidden
              onChange={(event) => {
                if (event.target.files?.length) {
                  void addFiles(event.target.files);
                  event.target.value = '';
                }
              }}
            />
            <Upload size={26} aria-hidden="true" />
            <div>
              <strong>Arrastra una o varias imágenes aquí</strong>
              <span>JPG, JPEG, WebP, PNG, AVIF o BMP · individual o por lote</span>
            </div>
            <button
              type="button"
              className="vc-bg-btn-primary"
              onClick={() => fileInputRef.current?.click()}
            >
              Seleccionar archivos
            </button>
          </div>

          <div className="vc-bg-settings-box">
            <div className="vc-bg-section-title">
              <SlidersHorizontal size={15} aria-hidden="true" />
              <span>Modo y calidad de recorte</span>
            </div>

            <div className="vc-bg-mode-pills" role="group" aria-label="Modo de conversión">
              <button
                type="button"
                className={profile === 'quality' ? 'is-active' : ''}
                onClick={() => setProfile('quality')}
              >
                <b>IA Alta Precisión</b>
                <small>Logos, productos y etiquetas (RMBG-1.4)</small>
              </button>
              <button
                type="button"
                className={profile === 'fast' ? 'is-active' : ''}
                onClick={() => setProfile('fast')}
              >
                <b>IA Rápido</b>
                <small>Ligero y veloz para lotes grandes (MODNet)</small>
              </button>
              <button
                type="button"
                className={profile === 'convert-only' ? 'is-active' : ''}
                onClick={() => setProfile('convert-only')}
              >
                <b>Solo convertir a PNG</b>
                <small>JPG / WebP → PNG sin quitar fondo</small>
              </button>
            </div>

            {profile !== 'convert-only' && (
              <label className="vc-bg-range-field">
                <div>
                  <span>Limpieza de borde / halo blanco</span>
                  <b>{edgeRefinement}%</b>
                </div>
                <input
                  type="range"
                  min={0}
                  max={90}
                  step={2}
                  value={edgeRefinement}
                  onChange={(event) => setEdgeRefinement(Number(event.target.value))}
                />
              </label>
            )}

            <div className="vc-bg-trim-row">
              <label className="vc-bg-checkbox">
                <input
                  type="checkbox"
                  checked={autoTrim}
                  onChange={(event) => setAutoTrim(event.target.checked)}
                />
                <span>Auto-recortar espacio vacío transparente</span>
              </label>
              {autoTrim && (
                <label className="vc-bg-pad-input">
                  <span>Margen (px)</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={trimPaddingInput}
                    onChange={(event) => {
                      const raw = event.target.value;
                      setTrimPaddingInput(raw);
                      if (raw.trim() === '') return;
                      const parsed = Number(raw);
                      if (Number.isFinite(parsed)) {
                        setTrimPaddingPx(Math.max(0, Math.min(80, Math.round(parsed))));
                      }
                    }}
                    onBlur={() => {
                      const parsed = Number(trimPaddingInput);
                      const normalized =
                        trimPaddingInput.trim() !== '' && Number.isFinite(parsed)
                          ? Math.max(0, Math.min(80, Math.round(parsed)))
                          : 0;
                      setTrimPaddingPx(normalized);
                      setTrimPaddingInput(String(normalized));
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          <div className="vc-bg-actions-row">
            <button
              type="button"
              className="vc-bg-btn-primary"
              disabled={!items.length || isBatchRunning}
              onClick={() => void runBatch(items.some((item) => item.status === 'pending'))}
            >
              {isBatchRunning ? <Loader2 size={16} className="vc-spin" /> : <Play size={16} />}
              {isBatchRunning
                ? 'Procesando lote…'
                : items.some((item) => item.status === 'pending')
                  ? `Procesar pendientes (${items.filter((item) => item.status !== 'done').length})`
                  : 'Reprocesar lote con ajustes'}
            </button>

            <button
              type="button"
              className="vc-bg-btn-secondary"
              disabled={!doneItems.length || zipBusy}
              onClick={() => void downloadZip()}
            >
              {zipBusy ? <Loader2 size={15} className="vc-spin" /> : <Archive size={15} />}
              Descargar lote ZIP ({doneItems.length})
            </button>

            {items.length > 0 && (
              <button
                type="button"
                className="vc-bg-btn-ghost"
                disabled={isBatchRunning}
                onClick={clearAll}
              >
                <Trash2 size={15} /> Vaciar
              </button>
            )}
          </div>

          {(modelStatus || modelProgress !== null) && (
            <div className="vc-bg-status-bar" role="status">
              <span>{modelStatus}</span>
              {modelProgress !== null && modelProgress < 100 && (
                <div className="vc-bg-progress-track">
                  <div className="vc-bg-progress-fill" style={{ width: `${Math.min(100, Math.max(0, modelProgress))}%` }} />
                </div>
              )}
            </div>
          )}

          {items.length > 0 && (
            <div className="vc-bg-queue" aria-label="Cola de archivos">
              <div className="vc-bg-queue-head">
                <span>Cola ({items.length})</span>
                <small>{doneItems.length} listos en PNG</small>
              </div>
              <ul className="vc-bg-queue-list">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className={`vc-bg-queue-item${selectedItem?.id === item.id ? ' is-selected' : ''}`}
                  >
                    <button
                      type="button"
                      className="vc-bg-queue-select"
                      onClick={() => setSelectedId(item.id)}
                    >
                      <img src={item.resultUrl || item.originalUrl} alt="" />
                      <div>
                        <b>{item.originalName}</b>
                        <small>
                          {formatFileSize(item.originalSizeBytes)}
                          {item.resultWidth && item.resultHeight ? ` · ${item.resultWidth}×${item.resultHeight}px` : ''}
                        </small>
                      </div>
                      <span className={`vc-bg-state is-${item.status}`}>
                        {item.status === 'pending' && 'Pendiente'}
                        {item.status === 'processing' && 'Procesando…'}
                        {item.status === 'done' && (
                          <>
                            <CheckCircle2 size={12} /> Listo
                          </>
                        )}
                        {item.status === 'error' && 'Error'}
                      </span>
                    </button>
                    <div className="vc-bg-queue-item-actions">
                      {item.status === 'done' && (
                        <>
                          <button
                            type="button"
                            title="Descargar PNG"
                            aria-label={`Descargar ${item.originalName} en PNG`}
                            onClick={() => downloadOne(item)}
                          >
                            <Download size={14} />
                          </button>
                          {onSendToLabelStudio && item.resultUrl && (
                            <button
                              type="button"
                              title="Enviar a Etiquetas"
                              aria-label={`Enviar ${item.originalName} a Etiquetas`}
                              onClick={() =>
                                onSendToLabelStudio({
                                  name: toPngFilename(item.originalName),
                                  dataUrl: item.resultUrl!,
                                  widthPx: item.resultWidth || 500,
                                  heightPx: item.resultHeight || 500,
                                })
                              }
                            >
                              <Scissors size={14} />
                            </button>
                          )}
                        </>
                      )}
                      <button
                        type="button"
                        title="Reprocesar"
                        aria-label={`Reprocesar ${item.originalName}`}
                        disabled={isBatchRunning}
                        onClick={() => void processSingleItem(item)}
                      >
                        <RefreshCw size={14} />
                      </button>
                      <button
                        type="button"
                        title="Quitar de la cola"
                        aria-label={`Quitar ${item.originalName}`}
                        disabled={isBatchRunning}
                        onClick={() => removeItem(item.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="vc-bg-preview-pane">
          <div className="vc-bg-preview-toolbar">
            <span>Vista previa</span>
            <div className="vc-bg-swatch-group" role="group" aria-label="Fondo de contraste">
              {([
                { id: 'checker', label: 'Transparente' },
                { id: 'dark', label: 'Oscuro' },
                { id: 'light', label: 'Claro' },
                { id: 'magenta', label: 'Corte' },
              ] as const).map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  className={previewBg === bg.id ? 'is-active' : ''}
                  onClick={() => setPreviewBg(bg.id)}
                >
                  {bg.label}
                </button>
              ))}
            </div>
          </div>

          <div className={`vc-bg-stage is-bg-${previewBg}`}>
            {!selectedItem ? (
              <div className="vc-bg-empty-stage">
                <FileImage size={44} strokeWidth={1.3} aria-hidden="true" />
                <b>Sube una imagen o un lote completo</b>
                <p>
                  Podrás comparar el antes y el después en vivo, descargar cada PNG transparente o el ZIP completo,
                  y enviarlo directo a la herramienta de Etiquetas.
                </p>
              </div>
            ) : selectedItem.resultUrl ? (
              <div className="vc-bg-compare">
                <img
                  src={selectedItem.resultUrl}
                  alt={`Resultado PNG de ${selectedItem.originalName}`}
                  className="vc-bg-compare-img"
                />
                <div
                  className="vc-bg-compare-before"
                  style={{ clipPath: `inset(0 ${100 - comparePosition}% 0 0)` }}
                >
                  <img
                    src={selectedItem.originalUrl}
                    alt={`Original de ${selectedItem.originalName}`}
                    className="vc-bg-compare-img"
                  />
                </div>
                <div
                  className="vc-bg-compare-divider"
                  style={{ left: `${comparePosition}%` }}
                  aria-hidden="true"
                />
                <span className="vc-bg-tag is-before">Original</span>
                <span className="vc-bg-tag is-after">PNG limpio</span>
              </div>
            ) : (
              <div className="vc-bg-single-preview">
                <img src={selectedItem.originalUrl} alt={selectedItem.originalName} />
                {selectedItem.status === 'processing' && (
                  <div className="vc-bg-processing-overlay">
                    <Loader2 size={28} className="vc-spin" />
                    <span>Procesando imagen en tu navegador…</span>
                  </div>
                )}
                {selectedItem.status === 'error' && (
                  <div className="vc-bg-error-banner" role="alert">
                    {selectedItem.errorMessage}
                  </div>
                )}
              </div>
            )}
          </div>

          {selectedItem?.resultUrl && (
            <div className="vc-bg-preview-footer">
              <label className="vc-bg-compare-slider">
                <span>Comparar Antes / Después</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={comparePosition}
                  onChange={(event) => setComparePosition(Number(event.target.value))}
                />
              </label>

              <div className="vc-bg-result-actions">
                <button
                  type="button"
                  className="vc-bg-btn-secondary"
                  onClick={() => downloadOne(selectedItem)}
                >
                  <Download size={15} /> Descargar PNG
                </button>
                {onSendToLabelStudio && (
                  <button
                    type="button"
                    className="vc-bg-btn-primary"
                    onClick={() =>
                      onSendToLabelStudio({
                        name: toPngFilename(selectedItem.originalName),
                        dataUrl: selectedItem.resultUrl!,
                        widthPx: selectedItem.resultWidth || 500,
                        heightPx: selectedItem.resultHeight || 500,
                      })
                    }
                  >
                    <Scissors size={15} /> Usar en Etiquetas
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

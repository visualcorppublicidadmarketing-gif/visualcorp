import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Calculator,
  Check,
  Copy,
  Download,
  Eraser,
  FileImage,
  Grid2X2,
  Layers3,
  Loader2,
  Lock,
  Maximize2,
  RotateCcw,
  RotateCw,
  Ruler,
  Scissors,
  Sparkles,
  Tag,
  Unlock,
  Upload,
} from 'lucide-react';
import { processImageToPng, readFileAsDataUrl } from '../bg-remover/bgRemoverEngine';
import type { LabelArtworkHandoff } from '../bg-remover/BackgroundRemoverStudio';
import {
  analyzeAlphaMaskFromImage,
  buildFullSheetSignMasterSvg,
  buildSignMasterCutGeometry,
  buildSignMasterSvgDocument,
  CUT_FINISH_OPTIONS,
  type AlphaMaskAnalysis,
  type CutFinishStyle,
} from './contourEngine';
import {
  calculateLabelSheetOrderPrice,
  DESIGN_COMPLEXITY_NOTE,
  DESIGN_SUGGESTED_FEE,
  LABEL_CATALOG_REFS,
  LABEL_PRICING,
  type LabelMaterialId,
} from './labelPricing';
import {
  calculateReverseSheets,
  calculateSheetFit,
  calculateStandardYields,
  evaluatePrintDpi,
  INTERNAL_SHEET_PRESETS,
  PUBLIC_SHEET_PRESETS,
  type LabelShape,
} from './sheetCalculator';
import './label-studio.css';

export type LabelOrderPayload = {
  material: LabelMaterialId;
  materialLabel: string;
  sheetKind: 'full' | 'half' | 'combo' | 'custom';
  fullSheets: number;
  halfSheets: number;
  customSheetWidthCm?: number;
  customSheetHeightCm?: number;
  targetLabels?: number;
  labelsPerFullSheet: number;
  labelsPerHalfSheet: number;
  totalLabelsProduced: number;
  labelWidthCm: number;
  labelHeightCm: number;
  shape: LabelShape;
  gapMm: number;
  finish: CutFinishStyle;
  offsetMm: number;
  includeDesign: boolean;
  suggestedDesignFee: number;
  materialTotal: number;
  estimatedTotal: number;
  catalogProductId: string;
  catalogProductSku: string;
  halfCatalogProductId?: string;
  halfCatalogProductSku?: string;
  technicalSummary: string;
  artworkName?: string;
};

type Props = {
  mode: 'public' | 'internal';
  integrationMode?: 'standalone' | 'pos' | 'quote' | 'public-quote';
  incomingArtwork?: LabelArtworkHandoff | null;
  onApplyCalculation?: (payload: LabelOrderPayload) => void;
  quotePath?: string;
};

type CalcDirection = 'by-sheet' | 'by-quantity';
type PreviewTab = 'contour' | 'sheet';
type StageBackdrop = 'checker' | 'dark' | 'light' | 'vinyl';
type MeasureUnit = 'cm' | 'mm';

const SHAPE_OPTIONS: Array<{ id: LabelShape; label: string; hint: string }> = [
  { id: 'cuadrada', label: 'Cuadrada', hint: 'Lados iguales' },
  { id: 'rectangular', label: 'Rectangular', hint: 'Ancho × alto' },
  { id: 'cuadrada-redondeada', label: 'Cuad. redondeada', hint: 'Esquinas suaves' },
  { id: 'circular', label: 'Circular', hint: 'Troquel redondo' },
  { id: 'personalizada-png', label: 'Silueta PNG', hint: 'Trazo tipo SignMaster' },
];

const formatMoney = (value: number) => `$${value.toFixed(2)}`;

const formatNumericDisplay = (value: number, integer = false) => {
  if (!Number.isFinite(value)) return '';
  if (integer) return String(Math.round(value));
  return String(Number(value.toFixed(2)));
};

function EditableNumberInput({
  value,
  onCommit,
  min,
  max,
  fallback,
  integer = false,
  clearSignal = 0,
  placeholder,
  ariaLabel,
}: {
  value: number;
  onCommit: (next: number) => void;
  min: number;
  max: number;
  fallback: number;
  integer?: boolean;
  clearSignal?: number;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const [text, setText] = useState<string>(() => formatNumericDisplay(value, integer));
  const focusedRef = useRef<boolean>(false);
  const lastClearSignal = useRef<number>(clearSignal);

  useEffect(() => {
    if (clearSignal !== lastClearSignal.current) {
      lastClearSignal.current = clearSignal;
      setText('');
      return;
    }
    if (!focusedRef.current) {
      setText(formatNumericDisplay(value, integer));
    }
  }, [clearSignal, integer, value]);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    setText(raw);
    const normalized = raw.replace(',', '.').trim();
    if (!normalized || normalized === '.' || normalized === '-') return;
    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return;
    const clean = integer ? Math.floor(parsed) : parsed;
    if (clean >= min && clean <= max) {
      onCommit(clean);
    }
  };

  const handleBlur = () => {
    focusedRef.current = false;
    const normalized = text.replace(',', '.').trim();
    const parsed = Number(normalized);
    if (!normalized || !Number.isFinite(parsed)) {
      const safe = Math.max(min, Math.min(max, integer ? Math.round(fallback) : fallback));
      onCommit(safe);
      setText(formatNumericDisplay(safe, integer));
      return;
    }
    const clamped = Math.max(min, Math.min(max, integer ? Math.round(parsed) : parsed));
    onCommit(clamped);
    setText(formatNumericDisplay(clamped, integer));
  };

  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      value={text}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onChange={handleChange}
      onBlur={handleBlur}
    />
  );
}

function drawSheetToCanvas(
  canvas: HTMLCanvasElement,
  params: {
    fit: ReturnType<typeof calculateSheetFit>;
    shape: LabelShape;
    cornerRadiusMm: number;
    artworkImg: HTMLImageElement | null;
    finish: CutFinishStyle;
    offsetMm: number;
    maxPx?: number;
    headerText?: string;
  },
) {
  const { fit, shape, cornerRadiusMm, artworkImg, finish, offsetMm, maxPx = 560, headerText } = params;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const headerH = headerText ? 48 : 0;
  const aspect = fit.sheetWidthCm / Math.max(1, fit.sheetHeightCm);
  const drawW = aspect >= 1 ? maxPx : Math.max(220, Math.round(maxPx * aspect));
  const drawH = aspect >= 1 ? Math.max(180, Math.round(maxPx / aspect)) : maxPx;
  const dpr = headerText ? 2 : Math.min(2, window.devicePixelRatio || 1);

  canvas.width = drawW * dpr;
  canvas.height = (drawH + headerH) * dpr;
  if (!headerText) {
    canvas.style.width = '100%';
    canvas.style.maxWidth = `${drawW}px`;
    canvas.style.aspectRatio = `${drawW} / ${drawH}`;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  if (headerText) {
    ctx.fillStyle = '#11121b';
    ctx.fillRect(0, 0, drawW, headerH);
    ctx.fillStyle = '#f472b6';
    ctx.font = '700 12px sans-serif';
    ctx.fillText('VISUAL CORP · DISTRIBUCIÓN DE ETIQUETAS', 14, 19);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 12px sans-serif';
    ctx.fillText(headerText, 14, 37);
  }

  ctx.save();
  ctx.translate(0, headerH);

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, drawW, drawH);

  const pxPerCm = drawW / fit.sheetWidthCm;
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.06)';
  ctx.lineWidth = 1;
  const gridStepCm = fit.sheetWidthCm >= 90 ? 10 : 5;
  for (let x = gridStepCm; x < fit.sheetWidthCm; x += gridStepCm) {
    const gx = x * pxPerCm;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, drawH);
    ctx.stroke();
  }
  for (let y = gridStepCm; y < fit.sheetHeightCm; y += gridStepCm) {
    const gy = y * pxPerCm;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(drawW, gy);
    ctx.stroke();
  }

  if (fit.marginMm > 0) {
    const mPx = (fit.marginMm / 10) * pxPerCm;
    ctx.strokeStyle = 'rgba(14, 165, 233, 0.45)';
    ctx.setLineDash([4, 3]);
    ctx.strokeRect(mPx, mPx, drawW - mPx * 2, drawH - mPx * 2);
    ctx.setLineDash([]);
  }

  if (fit.totalLabels <= 0) {
    ctx.fillStyle = '#b91c1c';
    ctx.font = '600 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('La etiqueta supera el área útil de esta plancha', drawW / 2, drawH / 2);
    ctx.restore();
    return;
  }

  const gapCm = fit.gapMm / 10;
  const stepX = (fit.placedWidthCm + gapCm) * pxPerCm;
  const stepY = (fit.placedHeightCm + gapCm) * pxPerCm;
  const cellW = fit.placedWidthCm * pxPerCm;
  const cellH = fit.placedHeightCm * pxPerCm;

  const totalUsedW = fit.columns * cellW + Math.max(0, fit.columns - 1) * gapCm * pxPerCm;
  const totalUsedH = fit.rows * cellH + Math.max(0, fit.rows - 1) * gapCm * pxPerCm;
  const startX = (drawW - totalUsedW) / 2;
  const startY = (drawH - totalUsedH) / 2;

  const drawDetailed = fit.totalLabels <= 900;
  const cornerPx =
    shape === 'cuadrada-redondeada'
      ? Math.min(cellW / 2, cellH / 2, (cornerRadiusMm / 10) * pxPerCm)
      : finish === 'redondeado'
        ? Math.min(cellW / 2, cellH / 2, 0.4 * pxPerCm)
        : 0;

  ctx.lineWidth = Math.max(0.7, Math.min(1.5, cellW * 0.03));

  for (let r = 0; r < fit.rows; r++) {
    for (let c = 0; c < fit.columns; c++) {
      const x = startX + c * stepX;
      const y = startY + r * stepY;

      if (!drawDetailed) {
        ctx.fillStyle = 'rgba(229, 0, 126, 0.14)';
        ctx.strokeStyle = '#e5007e';
        ctx.fillRect(x, y, Math.max(1, cellW), Math.max(1, cellH));
        if (cellW > 4 && cellH > 4) {
          ctx.strokeRect(x, y, cellW, cellH);
        }
        continue;
      }

      ctx.save();
      ctx.beginPath();
      if (shape === 'circular') {
        ctx.ellipse(x + cellW / 2, y + cellH / 2, cellW / 2, cellH / 2, 0, 0, Math.PI * 2);
      } else if (cornerPx > 0.5 && typeof ctx.roundRect === 'function') {
        ctx.roundRect(x, y, cellW, cellH, cornerPx);
      } else {
        ctx.rect(x, y, cellW, cellH);
      }
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      if (artworkImg && cellW >= 8 && cellH >= 8) {
        ctx.save();
        ctx.clip();
        if (fit.rotated) {
          ctx.translate(x + cellW / 2, y + cellH / 2);
          ctx.rotate(Math.PI / 2);
          ctx.drawImage(artworkImg, -cellH / 2, -cellW / 2, cellH, cellW);
        } else {
          ctx.drawImage(artworkImg, x, y, cellW, cellH);
        }
        ctx.restore();
      } else {
        ctx.fillStyle = 'rgba(229, 0, 126, 0.1)';
        ctx.fill();
      }

      ctx.strokeStyle = offsetMm >= 0 ? '#e5007e' : '#0284c7';
      if (finish === 'punteado') ctx.setLineDash([2, 2]);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();
}

function SheetGridCanvasPreview({
  fit,
  shape,
  cornerRadiusMm,
  artworkImg,
  finish,
  offsetMm,
}: {
  fit: ReturnType<typeof calculateSheetFit>;
  shape: LabelShape;
  cornerRadiusMm: number;
  artworkImg: HTMLImageElement | null;
  finish: CutFinishStyle;
  offsetMm: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawSheetToCanvas(canvas, {
      fit,
      shape,
      cornerRadiusMm,
      artworkImg,
      finish,
      offsetMm,
    });
  }, [artworkImg, cornerRadiusMm, finish, fit, offsetMm, shape]);

  return <canvas ref={canvasRef} className="vc-label-sheet-canvas" aria-label="Vista previa de distribución en plancha" />;
}

export function LabelStudio({
  mode,
  integrationMode = 'standalone',
  incomingArtwork = null,
  onApplyCalculation,
  quotePath = '/cotizador',
}: Props) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stickerShadowId = useId().replace(/:/g, '');
  const sheetPresets = mode === 'internal' ? INTERNAL_SHEET_PRESETS : PUBLIC_SHEET_PRESETS;

  const [direction, setDirection] = useState<CalcDirection>('by-sheet');
  const [shape, setShape] = useState<LabelShape>('cuadrada-redondeada');
  const [measureUnit, setMeasureUnit] = useState<MeasureUnit>('cm');
  const [labelWidthCm, setLabelWidthCm] = useState<number>(5);
  const [labelHeightCm, setLabelHeightCm] = useState<number>(5);
  const [clearDimSignal, setClearDimSignal] = useState<number>(0);
  const [cornerRadiusMm, setCornerRadiusMm] = useState<number>(4);
  const [lockAspectRatio, setLockAspectRatio] = useState<boolean>(true);
  const [naturalAspectRatio, setNaturalAspectRatio] = useState<number>(1);
  const [gapMm, setGapMm] = useState<number>(1);
  const [allowRotation, setAllowRotation] = useState<boolean>(true);

  const [selectedPresetId, setSelectedPresetId] = useState<string>('full-90x90');
  const [customSheetWidthCm, setCustomSheetWidthCm] = useState<number>(100);
  const [customSheetHeightCm, setCustomSheetHeightCm] = useState<number>(100);
  const [sheetMarginMm, setSheetMarginMm] = useState<number>(0);

  const [targetLabels, setTargetLabels] = useState<number>(1000);
  const [material, setMaterial] = useState<LabelMaterialId>('vinil_normal');
  const [selectedSheetQty, setSelectedSheetQty] = useState<number>(1);
  const [includeDesign, setIncludeDesign] = useState<boolean>(false);

  const [cutFinish, setCutFinish] = useState<CutFinishStyle>('normal');
  const [cutOffsetMm, setCutOffsetMm] = useState<number>(1.5);
  const [simulateSticker, setSimulateSticker] = useState<boolean>(true);
  const [includeRegMarks, setIncludeRegMarks] = useState<boolean>(true);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('contour');
  const [backdrop, setBackdrop] = useState<StageBackdrop>('checker');
  const [previewZoom, setPreviewZoom] = useState<number>(1);

  const [artworkUrl, setArtworkUrl] = useState<string>('');
  const [artworkName, setArtworkName] = useState<string>('');
  const [artworkDimsPx, setArtworkDimsPx] = useState<{ w: number; h: number } | null>(null);
  const [artworkImg, setArtworkImg] = useState<HTMLImageElement | null>(null);
  const [alphaAnalysis, setAlphaAnalysis] = useState<AlphaMaskAnalysis | null>(null);
  const [bgRemoveBusy, setBgRemoveBusy] = useState<boolean>(false);
  const [bgRemoveError, setBgRemoveError] = useState<string>('');
  const [copiedSpec, setCopiedSpec] = useState<boolean>(false);

  const loadArtworkFromDataUrl = useCallback(
    async (dataUrl: string, name: string, switchShapeToPng = true) => {
      setBgRemoveError('');
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('No se pudo leer la imagen subida.'));
          el.src = dataUrl;
        });

        const natW = Math.max(1, img.naturalWidth || img.width);
        const natH = Math.max(1, img.naturalHeight || img.height);
        const ratio = natW / natH;

        setArtworkUrl(dataUrl);
        setArtworkName(name);
        setArtworkDimsPx({ w: natW, h: natH });
        setArtworkImg(img);
        setNaturalAspectRatio(ratio);

        const baseW = Math.max(1.5, Math.min(30, Number((natW / 118.11).toFixed(1)) || 5));
        const nextW = baseW >= 2 && baseW <= 25 ? baseW : 6;
        const nextH = Number((nextW / ratio).toFixed(2));
        setLabelWidthCm(nextW);
        setLabelHeightCm(Math.max(0.3, nextH));

        const analysis = analyzeAlphaMaskFromImage(img, nextW * 10, nextH * 10);
        setAlphaAnalysis(analysis);

        if (switchShapeToPng) {
          setShape('personalizada-png');
          setPreviewTab('contour');
        }
      } catch (err: any) {
        setBgRemoveError(err?.message || 'Error al cargar la imagen.');
      }
    },
    [],
  );

  useEffect(() => {
    if (incomingArtwork?.dataUrl) {
      void loadArtworkFromDataUrl(incomingArtwork.dataUrl, incomingArtwork.name, true);
    }
  }, [incomingArtwork, loadArtworkFromDataUrl]);

  const handleFileUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const dataUrl = await readFileAsDataUrl(file);
    await loadArtworkFromDataUrl(dataUrl, file.name, true);
  };

  const handleInlineBgRemove = async () => {
    if (!artworkUrl || bgRemoveBusy) return;
    setBgRemoveBusy(true);
    setBgRemoveError('');
    try {
      const result = await processImageToPng(artworkUrl, {
        profile: 'quality',
        edgeRefinement: 42,
        autoTrim: true,
        trimPaddingPx: 14,
      });
      await loadArtworkFromDataUrl(result.dataUrl, artworkName.replace(/\.[^.]+$/, '') + '.png', true);
    } catch (err: any) {
      setBgRemoveError(err?.message || 'No se pudo quitar el fondo en este navegador.');
    } finally {
      setBgRemoveBusy(false);
    }
  };

  const handleWidthCmChange = (nextCm: number) => {
    const safeW = Math.max(0.3, Math.min(90, nextCm));
    setLabelWidthCm(safeW);
    if (shape === 'cuadrada' || shape === 'cuadrada-redondeada') {
      setLabelHeightCm(safeW);
    } else if (lockAspectRatio && naturalAspectRatio > 0) {
      setLabelHeightCm(Math.max(0.3, Number((safeW / naturalAspectRatio).toFixed(2))));
    }
  };

  const handleHeightCmChange = (nextCm: number) => {
    const safeH = Math.max(0.3, Math.min(90, nextCm));
    setLabelHeightCm(safeH);
    if (shape === 'cuadrada' || shape === 'cuadrada-redondeada') {
      setLabelWidthCm(safeH);
    } else if (lockAspectRatio && naturalAspectRatio > 0) {
      setLabelWidthCm(Math.max(0.3, Number((safeH * naturalAspectRatio).toFixed(2))));
    }
  };

  const handleSwapDimensions = () => {
    const prevW = labelWidthCm;
    const prevH = labelHeightCm;
    setLabelWidthCm(prevH);
    setLabelHeightCm(prevW);
    if (naturalAspectRatio > 0) {
      setNaturalAspectRatio(1 / naturalAspectRatio);
    }
  };

  const handleSelectShape = (nextShape: LabelShape) => {
    setShape(nextShape);
    if (nextShape === 'cuadrada' || nextShape === 'cuadrada-redondeada') {
      setLabelHeightCm(labelWidthCm);
    } else if (nextShape === 'personalizada-png' && lockAspectRatio && artworkDimsPx) {
      setLabelHeightCm(Math.max(0.3, Number((labelWidthCm / naturalAspectRatio).toFixed(2))));
    }
  };

  const unitFactor = measureUnit === 'mm' ? 10 : 1;
  const dimMin = measureUnit === 'mm' ? 3 : 0.3;
  const dimMax = measureUnit === 'mm' ? 900 : 90;

  const activePreset = useMemo(
    () => sheetPresets.find((preset) => preset.id === selectedPresetId) || sheetPresets[0],
    [selectedPresetId, sheetPresets],
  );

  const activeSheetDims = useMemo(() => {
    if (mode === 'internal' && activePreset.id === 'internal-custom') {
      return {
        widthCm: Math.max(10, Number(customSheetWidthCm) || 100),
        heightCm: Math.max(10, Number(customSheetHeightCm) || 100),
      };
    }
    return {
      widthCm: activePreset.widthCm,
      heightCm: activePreset.heightCm,
    };
  }, [activePreset, customSheetHeightCm, customSheetWidthCm, mode]);

  const yields = useMemo(
    () =>
      calculateStandardYields({
        labelWidthCm,
        labelHeightCm,
        gapMm,
        marginMm: mode === 'internal' ? sheetMarginMm : 0,
        allowRotation,
        customSheet:
          mode === 'internal' && activePreset.kind === 'custom'
            ? activeSheetDims
            : undefined,
      }),
    [activePreset.kind, activeSheetDims, allowRotation, gapMm, labelHeightCm, labelWidthCm, mode, sheetMarginMm],
  );

  const activeFit = useMemo(() => {
    if (activePreset.kind === 'half') return yields.half;
    if (activePreset.kind === 'quarter') return yields.quarter;
    if (activePreset.kind === 'custom' && yields.custom) return yields.custom;
    return yields.full;
  }, [activePreset.kind, yields]);

  const reversePlan = useMemo(
    () =>
      calculateReverseSheets({
        targetLabels,
        labelWidthCm,
        labelHeightCm,
        gapMm,
        marginMm: mode === 'internal' ? sheetMarginMm : 0,
        allowRotation,
        customFullSheet:
          mode === 'internal' && activePreset.kind === 'custom'
            ? activeSheetDims
            : undefined,
      }),
    [activePreset.kind, activeSheetDims, allowRotation, gapMm, labelHeightCm, labelWidthCm, mode, sheetMarginMm, targetLabels],
  );

  const dpiEvaluation = useMemo(() => {
    if (!artworkDimsPx) return null;
    return evaluatePrintDpi(artworkDimsPx.w, artworkDimsPx.h, labelWidthCm, labelHeightCm);
  }, [artworkDimsPx, labelHeightCm, labelWidthCm]);

  useEffect(() => {
    if (!artworkImg) return;
    const analysis = analyzeAlphaMaskFromImage(artworkImg, labelWidthCm * 10, labelHeightCm * 10);
    setAlphaAnalysis(analysis);
  }, [artworkImg, labelHeightCm, labelWidthCm]);

  const cutGeometry = useMemo(
    () =>
      buildSignMasterCutGeometry({
        shape,
        labelWidthCm,
        labelHeightCm,
        cornerRadiusMm,
        offsetMm: cutOffsetMm,
        finish: cutFinish,
        alphaAnalysis,
      }),
    [alphaAnalysis, cornerRadiusMm, cutFinish, cutOffsetMm, labelHeightCm, labelWidthCm, shape],
  );

  const finalCutWidthCm = Math.max(0.2, Number((labelWidthCm + (cutOffsetMm * 2) / 10).toFixed(2)));
  const finalCutHeightCm = Math.max(0.2, Number((labelHeightCm + (cutOffsetMm * 2) / 10).toFixed(2)));

  const pricingSummary = useMemo(() => {
    if (direction === 'by-quantity') {
      const optimal = reversePlan.optimalByMaterial[material];
      const fullSheets = optimal?.fullSheets ?? reversePlan.exactFullSheetsNeeded;
      const halfSheets = optimal?.halfSheets ?? 0;
      const calc = calculateLabelSheetOrderPrice({
        material,
        fullSheets,
        halfSheets,
        includeDesign,
      });
      return {
        ...calc,
        sheetKind: (halfSheets > 0 && fullSheets > 0 ? 'combo' : halfSheets > 0 ? 'half' : 'full') as
          | 'full'
          | 'half'
          | 'combo',
        totalLabelsProduced:
          fullSheets * reversePlan.labelsPerFullSheet + halfSheets * reversePlan.labelsPerHalfSheet,
      };
    }

    if (activePreset.kind === 'half') {
      const calc = calculateLabelSheetOrderPrice({
        material,
        fullSheets: 0,
        halfSheets: selectedSheetQty,
        includeDesign,
      });
      return {
        ...calc,
        sheetKind: 'half' as const,
        totalLabelsProduced: selectedSheetQty * yields.half.totalLabels,
      };
    }

    const fullQty = selectedSheetQty;
    const calc = calculateLabelSheetOrderPrice({
      material,
      fullSheets: fullQty,
      halfSheets: 0,
      includeDesign,
    });
    return {
      ...calc,
      sheetKind: activePreset.kind === 'custom' ? ('custom' as const) : ('full' as const),
      totalLabelsProduced: fullQty * activeFit.totalLabels,
    };
  }, [
    activeFit.totalLabels,
    activePreset.kind,
    direction,
    includeDesign,
    material,
    reversePlan,
    selectedSheetQty,
    yields.half.totalLabels,
  ]);

  const finishMeta = CUT_FINISH_OPTIONS.find((item) => item.id === cutFinish) || CUT_FINISH_OPTIONS[0];
  const materialMeta = LABEL_PRICING[material];

  const technicalSummary = useMemo(() => {
    const lines = [
      `Etiquetas ${labelWidthCm}×${labelHeightCm} cm (corte final ${finalCutWidthCm}×${finalCutHeightCm} cm) · Forma: ${SHAPE_OPTIONS.find((s) => s.id === shape)?.label || shape}`,
      `Material: ${materialMeta.label} · Separación: ${gapMm} mm`,
      `SignMaster: Acabado ${finishMeta.label} (${finishMeta.signMasterName}) · Desfase/Expansión ${cutOffsetMm >= 0 ? `+${cutOffsetMm}` : cutOffsetMm} mm`,
      direction === 'by-quantity'
        ? `Pedido objetivo: ${targetLabels} etiquetas → ${pricingSummary.fullSheets} plancha(s) completa(s)${pricingSummary.halfSheets ? ` + ${pricingSummary.halfSheets} media plancha` : ''} (${pricingSummary.totalLabelsProduced} etiquetas totales)`
        : `Plancha ${activeFit.sheetWidthCm}×${activeFit.sheetHeightCm} cm: ${activeFit.totalLabels} etiquetas/plancha (${activeFit.columns}×${activeFit.rows}) × ${selectedSheetQty} = ${pricingSummary.totalLabelsProduced} etiquetas`,
    ];
    if (includeDesign) {
      lines.push(`Diseño opcional: +$${DESIGN_SUGGESTED_FEE} referencial (sujeto a complejidad del arte)`);
    }
    if (artworkName) {
      lines.push(`Archivo referencia: ${artworkName}`);
    }
    return lines.join(' | ');
  }, [
    activeFit.columns,
    activeFit.rows,
    activeFit.sheetHeightCm,
    activeFit.sheetWidthCm,
    activeFit.totalLabels,
    artworkName,
    cutOffsetMm,
    direction,
    finalCutHeightCm,
    finalCutWidthCm,
    finishMeta.label,
    finishMeta.signMasterName,
    gapMm,
    includeDesign,
    labelHeightCm,
    labelWidthCm,
    materialMeta.label,
    pricingSummary.fullSheets,
    pricingSummary.halfSheets,
    pricingSummary.totalLabelsProduced,
    selectedSheetQty,
    shape,
    targetLabels,
  ]);

  const handleDownloadSignMasterSvg = () => {
    const svg = buildSignMasterSvgDocument({
      geometry: cutGeometry,
      artworkDataUrl: artworkUrl || null,
      labelName: artworkName || `${labelWidthCm}x${labelHeightCm}cm`,
    });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `signmaster-corte-${labelWidthCm}x${labelHeightCm}cm-${cutFinish}.svg`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleDownloadFullSheetSvg = () => {
    const svg = buildFullSheetSignMasterSvg({
      fit: activeFit,
      geometry: cutGeometry,
      artworkDataUrl: artworkUrl || null,
      includeRegistrationMarks: includeRegMarks,
    });
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `signmaster-plancha-${activeFit.sheetWidthCm}x${activeFit.sheetHeightCm}cm-${activeFit.totalLabels}uds.svg`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleDownloadSheetPng = () => {
    const offscreen = document.createElement('canvas');
    drawSheetToCanvas(offscreen, {
      fit: activeFit,
      shape,
      cornerRadiusMm,
      artworkImg,
      finish: cutFinish,
      offsetMm: cutOffsetMm,
      maxPx: 920,
      headerText: `Plancha ${activeFit.sheetWidthCm}×${activeFit.sheetHeightCm} cm · ${activeFit.totalLabels} uds (${labelWidthCm}×${labelHeightCm} cm · sep. ${gapMm} mm) · ${materialMeta.shortLabel}`,
    });
    const link = document.createElement('a');
    link.href = offscreen.toDataURL('image/png');
    link.download = `visualcorp-plancha-${activeFit.sheetWidthCm}x${activeFit.sheetHeightCm}cm-${activeFit.totalLabels}uds.png`;
    link.click();
  };

  const handleCopySpec = async () => {
    try {
      await navigator.clipboard.writeText(technicalSummary);
      setCopiedSpec(true);
      setTimeout(() => setCopiedSpec(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const buildOrderPayload = (): LabelOrderPayload => {
    const fullRef = LABEL_CATALOG_REFS[material].full;
    const halfRef = LABEL_CATALOG_REFS[material].half;
    const primaryRef = pricingSummary.fullSheets > 0 ? fullRef : halfRef;
    return {
      material,
      materialLabel: materialMeta.label,
      sheetKind: activePreset.kind === 'custom' ? 'custom' : pricingSummary.sheetKind,
      fullSheets: pricingSummary.fullSheets,
      halfSheets: pricingSummary.halfSheets,
      customSheetWidthCm: activePreset.kind === 'custom' ? activeSheetDims.widthCm : undefined,
      customSheetHeightCm: activePreset.kind === 'custom' ? activeSheetDims.heightCm : undefined,
      targetLabels: direction === 'by-quantity' ? targetLabels : undefined,
      labelsPerFullSheet: yields.full.totalLabels,
      labelsPerHalfSheet: yields.half.totalLabels,
      totalLabelsProduced: pricingSummary.totalLabelsProduced,
      labelWidthCm,
      labelHeightCm,
      shape,
      gapMm,
      finish: cutFinish,
      offsetMm: cutOffsetMm,
      includeDesign,
      suggestedDesignFee: includeDesign ? DESIGN_SUGGESTED_FEE : 0,
      materialTotal: pricingSummary.materialTotal,
      estimatedTotal: pricingSummary.total,
      catalogProductId: primaryRef.id,
      catalogProductSku: primaryRef.sku,
      halfCatalogProductId: pricingSummary.halfSheets > 0 && pricingSummary.fullSheets > 0 ? halfRef.id : undefined,
      halfCatalogProductSku: pricingSummary.halfSheets > 0 && pricingSummary.fullSheets > 0 ? halfRef.sku : undefined,
      technicalSummary,
      artworkName: artworkName || undefined,
    };
  };

  const selectedRefForQuoteLink =
    pricingSummary.fullSheets > 0
      ? LABEL_CATALOG_REFS[material].full.sku
      : LABEL_CATALOG_REFS[material].half.sku;

  return (
    <section
      id="calculadora-etiquetas"
      className={`vc-tool-card vc-label-studio ${mode === 'internal' ? 'is-internal' : ''}`}
      aria-labelledby="vc-label-studio-title"
    >
      <header className="vc-tool-card-head">
        <div>
          <span className="vc-tool-kicker">
            <Tag size={14} aria-hidden="true" />
            {mode === 'internal'
              ? 'ESTUDIO INTERNO DE ETIQUETAS · SIGNMASTER & PLANCHAS'
              : 'CALCULADORA DE ETIQUETAS & TRAZO SIGNMASTER'}
          </span>
          <h2 id="vc-label-studio-title">Calcula tus planchas y previsualiza el corte real</h2>
          <p>
            Calcula cuántas etiquetas entran en plancha (90×90 cm), media o cuarto de plancha, o cuántas planchas
            necesitas para un lote exacto. Sube tu PNG para detectar la máscara, validar DPI y ajustar el corte tipo SignMaster.
          </p>
        </div>
        <div className="vc-label-direction-tabs" role="tablist" aria-label="Modo de cálculo">
          <button
            type="button"
            role="tab"
            aria-selected={direction === 'by-sheet'}
            className={direction === 'by-sheet' ? 'is-active' : ''}
            onClick={() => setDirection('by-sheet')}
          >
            <Grid2X2 size={15} /> Por plancha (90×90)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={direction === 'by-quantity'}
            className={direction === 'by-quantity' ? 'is-active' : ''}
            onClick={() => setDirection('by-quantity')}
          >
            <Calculator size={15} /> Por cantidad (ej. 1000 uds)
          </button>
        </div>
      </header>

      <div className="vc-label-grid">
        {/* LEFT COLUMN: Configuration & Pricing */}
        <div className="vc-label-controls">
          {/* 1. Shape & PNG Upload */}
          <div className="vc-label-card-box">
            <div className="vc-label-box-head">
              <b>1. Forma y archivo PNG de la etiqueta</b>
              <button
                type="button"
                className="vc-label-upload-btn"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={14} /> {artworkUrl ? 'Cambiar PNG' : 'Subir PNG / Imagen'}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp,image/*"
                hidden
                onChange={(event) => {
                  void handleFileUpload(event.target.files);
                  event.target.value = '';
                }}
              />
            </div>

            <div className="vc-label-shape-grid" role="group" aria-label="Forma de etiqueta">
              {SHAPE_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  className={shape === option.id ? 'is-active' : ''}
                  onClick={() => handleSelectShape(option.id)}
                >
                  <b>{option.label}</b>
                  <small>{option.hint}</small>
                </button>
              ))}
            </div>

            {artworkUrl && (
              <div className="vc-label-artwork-pill">
                <img src={artworkUrl} alt="Miniatura de etiqueta" />
                <div>
                  <b>{artworkName || 'PNG cargado'}</b>
                  <small>
                    {artworkDimsPx ? `${artworkDimsPx.w}×${artworkDimsPx.h} px` : ''}
                    {alphaAnalysis
                      ? alphaAnalysis.hasTransparency
                        ? ' · Máscara alfa lista para SignMaster'
                        : ' · Sin fondo transparente'
                      : ''}
                  </small>
                  {dpiEvaluation && (
                    <span className={`vc-label-dpi-badge is-${dpiEvaluation.quality}`}>
                      {dpiEvaluation.label}
                    </span>
                  )}
                </div>
                {alphaAnalysis && !alphaAnalysis.hasTransparency && (
                  <button
                    type="button"
                    className="vc-label-inline-ai-btn"
                    disabled={bgRemoveBusy}
                    onClick={() => void handleInlineBgRemove()}
                  >
                    {bgRemoveBusy ? <Loader2 size={13} className="vc-spin" /> : <Eraser size={13} />}
                    {bgRemoveBusy ? 'Quitando…' : 'Quitar fondo IA'}
                  </button>
                )}
              </div>
            )}
            {bgRemoveError && (
              <p className="vc-label-error-text" role="alert">{bgRemoveError}</p>
            )}
          </div>

          {/* 2. Dimensions, Unit cm/mm, Aspect Lock & Gap */}
          <div className="vc-label-card-box">
            <div className="vc-label-box-head">
              <b>2. Medidas de etiqueta y separación</b>
              <div className="vc-label-dim-tools">
                <div className="vc-label-unit-switch" role="group" aria-label="Unidad de medida">
                  {(['cm', 'mm'] as const).map((unit) => (
                    <button
                      key={unit}
                      type="button"
                      className={measureUnit === unit ? 'is-active' : ''}
                      onClick={() => setMeasureUnit(unit)}
                    >
                      {unit}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="vc-label-icon-pill"
                  onClick={handleSwapDimensions}
                  title="Intercambiar ancho y alto"
                  aria-label="Intercambiar ancho y alto"
                >
                  <ArrowLeftRight size={13} />
                </button>
                <button
                  type="button"
                  className="vc-label-icon-pill"
                  onClick={() => setClearDimSignal((n) => n + 1)}
                  title="Borrar campos de ancho y alto para escribir desde cero"
                >
                  <RotateCcw size={13} /> Limpiar
                </button>
                <button
                  type="button"
                  className={`vc-label-lock-btn${lockAspectRatio ? ' is-locked' : ''}`}
                  disabled={shape === 'cuadrada' || shape === 'cuadrada-redondeada'}
                  onClick={() => setLockAspectRatio((prev) => !prev)}
                  title="Mantener o liberar la proporción entre ancho y alto"
                >
                  {lockAspectRatio ? <Lock size={13} /> : <Unlock size={13} />}
                  {shape === 'cuadrada' || shape === 'cuadrada-redondeada'
                    ? 'Lados iguales'
                    : lockAspectRatio
                      ? 'Con proporción'
                      : 'Medida libre'}
                </button>
              </div>
            </div>

            <div className="vc-label-fields-3">
              <label>
                <span>Ancho ({measureUnit})</span>
                <EditableNumberInput
                  value={Number((labelWidthCm * unitFactor).toFixed(2))}
                  min={dimMin}
                  max={dimMax}
                  fallback={5 * unitFactor}
                  clearSignal={clearDimSignal}
                  placeholder={measureUnit === 'mm' ? 'Ej. 50' : 'Ej. 5'}
                  ariaLabel={`Ancho de etiqueta en ${measureUnit}`}
                  onCommit={(val) => handleWidthCmChange(val / unitFactor)}
                />
              </label>
              <label>
                <span>Alto ({measureUnit})</span>
                <EditableNumberInput
                  value={Number((labelHeightCm * unitFactor).toFixed(2))}
                  min={dimMin}
                  max={dimMax}
                  fallback={5 * unitFactor}
                  clearSignal={clearDimSignal}
                  placeholder={measureUnit === 'mm' ? 'Ej. 50' : 'Ej. 5'}
                  ariaLabel={`Alto de etiqueta en ${measureUnit}`}
                  onCommit={(val) => handleHeightCmChange(val / unitFactor)}
                />
              </label>
              <label>
                <span>Separación (mm)</span>
                <EditableNumberInput
                  value={gapMm}
                  min={0}
                  max={30}
                  fallback={1}
                  placeholder="1"
                  ariaLabel="Separación entre etiquetas en milímetros"
                  onCommit={(val) => setGapMm(val)}
                />
              </label>
            </div>

            {shape === 'cuadrada-redondeada' && (
              <label className="vc-label-range">
                <div>
                  <span>Radio de esquinas</span>
                  <b>{cornerRadiusMm} mm</b>
                </div>
                <input
                  type="range"
                  min={1}
                  max={20}
                  step={0.5}
                  value={cornerRadiusMm}
                  onChange={(event) => setCornerRadiusMm(Number(event.target.value))}
                />
              </label>
            )}

            <div className="vc-label-preset-chips" role="group" aria-label="Medidas rápidas de etiqueta">
              {[
                { w: 3, h: 3 },
                { w: 4, h: 4 },
                { w: 5, h: 5 },
                { w: 6, h: 4 },
                { w: 7, h: 7 },
                { w: 8, h: 5 },
                { w: 10, h: 5 },
                { w: 10, h: 10 },
              ].map((preset) => (
                <button
                  key={`${preset.w}x${preset.h}`}
                  type="button"
                  className={
                    Math.abs(labelWidthCm - preset.w) < 0.01 && Math.abs(labelHeightCm - preset.h) < 0.01
                      ? 'is-active'
                      : ''
                  }
                  onClick={() => {
                    setLabelWidthCm(preset.w);
                    setLabelHeightCm(preset.h);
                    if (preset.w !== preset.h && (shape === 'cuadrada' || shape === 'cuadrada-redondeada')) {
                      setShape('rectangular');
                    }
                  }}
                >
                  {measureUnit === 'mm'
                    ? `${preset.w * 10}×${preset.h * 10} mm`
                    : `${preset.w}×${preset.h} cm`}
                </button>
              ))}
              <label className="vc-label-rotate-toggle">
                <input
                  type="checkbox"
                  checked={allowRotation}
                  onChange={(event) => setAllowRotation(event.target.checked)}
                />
                <RotateCw size={13} /> Auto-rotar 90°
              </label>
            </div>
          </div>

          {/* 3. Sheet Selection OR Reverse Target */}
          <div className="vc-label-card-box">
            {direction === 'by-sheet' ? (
              <>
                <div className="vc-label-box-head">
                  <b>3. Tamaño de plancha y cantidad</b>
                  <span className="vc-label-subbadge">Estándar 90×90 cm</span>
                </div>

                <div className="vc-label-sheet-presets">
                  {sheetPresets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className={selectedPresetId === preset.id ? 'is-active' : ''}
                      onClick={() => setSelectedPresetId(preset.id)}
                    >
                      <b>{preset.shortLabel}</b>
                      <small>{preset.widthCm}×{preset.heightCm} cm</small>
                    </button>
                  ))}
                </div>

                {mode === 'internal' && activePreset.id === 'internal-custom' && (
                  <div className="vc-label-fields-3">
                    <label>
                      <span>Plancha ancho (cm)</span>
                      <EditableNumberInput
                        value={customSheetWidthCm}
                        min={10}
                        max={320}
                        fallback={100}
                        placeholder="100"
                        ariaLabel="Ancho de plancha personalizada en centímetros"
                        onCommit={(val) => setCustomSheetWidthCm(val)}
                      />
                    </label>
                    <label>
                      <span>Plancha alto (cm)</span>
                      <EditableNumberInput
                        value={customSheetHeightCm}
                        min={10}
                        max={500}
                        fallback={100}
                        placeholder="100"
                        ariaLabel="Alto de plancha personalizada en centímetros"
                        onCommit={(val) => setCustomSheetHeightCm(val)}
                      />
                    </label>
                    <label>
                      <span>Margen marcas (mm)</span>
                      <EditableNumberInput
                        value={sheetMarginMm}
                        min={0}
                        max={50}
                        fallback={0}
                        placeholder="0"
                        ariaLabel="Margen de marcas de registro en milímetros"
                        onCommit={(val) => setSheetMarginMm(val)}
                      />
                    </label>
                  </div>
                )}

                {mode === 'internal' && activePreset.id !== 'internal-custom' && (
                  <label className="vc-label-range">
                    <div>
                      <span>Margen para marcas de registro SignMaster</span>
                      <b>{sheetMarginMm} mm</b>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={30}
                      step={1}
                      value={sheetMarginMm}
                      onChange={(event) => setSheetMarginMm(Number(event.target.value))}
                    />
                  </label>
                )}

                <div className="vc-label-yield-strip">
                  <div>
                    <small>1 Plancha (90×90)</small>
                    <strong>{yields.full.totalLabels} uds</strong>
                    <span>{yields.full.columns}×{yields.full.rows}</span>
                  </div>
                  <div>
                    <small>Media (90×45)</small>
                    <strong>{yields.half.totalLabels} uds</strong>
                    <span>{yields.half.columns}×{yields.half.rows}</span>
                  </div>
                  <div>
                    <small>Cuarto (45×45)</small>
                    <strong>{yields.quarter.totalLabels} uds</strong>
                    <span>{yields.quarter.columns}×{yields.quarter.rows}</span>
                  </div>
                </div>

                {activePreset.kind !== 'quarter' && (
                  <label className="vc-label-qty-row">
                    <span>Cantidad de {activePreset.kind === 'half' ? 'medias planchas' : 'planchas'} a cotizar</span>
                    <div className="vc-label-qty-pills">
                      {[1, 2, 3, 5, 10].map((qty) => (
                        <button
                          key={qty}
                          type="button"
                          className={selectedSheetQty === qty ? 'is-active' : ''}
                          onClick={() => setSelectedSheetQty(qty)}
                        >
                          {qty}
                        </button>
                      ))}
                      <EditableNumberInput
                        value={selectedSheetQty}
                        min={1}
                        max={500}
                        fallback={1}
                        integer
                        placeholder="Cant."
                        ariaLabel="Cantidad personalizada de planchas"
                        onCommit={(val) => setSelectedSheetQty(val)}
                      />
                    </div>
                  </label>
                )}
              </>
            ) : (
              <>
                <div className="vc-label-box-head">
                  <b>3. ¿Cuántas etiquetas necesitas?</b>
                  <span className="vc-label-subbadge">Cálculo inverso a planchas</span>
                </div>

                <div className="vc-label-qty-pills">
                  {[100, 250, 500, 1000, 2500].map((qty) => (
                    <button
                      key={qty}
                      type="button"
                      className={targetLabels === qty ? 'is-active' : ''}
                      onClick={() => setTargetLabels(qty)}
                    >
                      {qty}
                    </button>
                  ))}
                  <EditableNumberInput
                    value={targetLabels}
                    min={1}
                    max={100000}
                    fallback={100}
                    integer
                    placeholder="Ej. 1000"
                    ariaLabel="Cantidad exacta de etiquetas"
                    onCommit={(val) => setTargetLabels(val)}
                  />
                </div>

                <div className="vc-label-reverse-results">
                  <div>
                    <small>Rendimiento por plancha ({activeSheetDims.widthCm}×{activeSheetDims.heightCm} cm)</small>
                    <strong>{reversePlan.labelsPerFullSheet} etiquetas / plancha</strong>
                  </div>
                  <div>
                    <small>Espacio equivalente exacto</small>
                    <strong>{reversePlan.exactDecimalSheets} planchas</strong>
                  </div>
                  <div>
                    <small>Recomendación óptima ({materialMeta.shortLabel})</small>
                    <strong>
                      {pricingSummary.fullSheets} plancha{pricingSummary.fullSheets === 1 ? '' : 's'} completa{pricingSummary.fullSheets === 1 ? '' : 's'}
                      {pricingSummary.halfSheets > 0 ? ` + ${pricingSummary.halfSheets} media plancha` : ''}
                    </strong>
                    <span>
                      Produce {pricingSummary.totalLabelsProduced} etiquetas (
                      {Math.max(0, pricingSummary.totalLabelsProduced - targetLabels)} extra)
                    </span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 4. Material, Confirmed Prices & Design Note */}
          <div className="vc-label-card-box vc-label-pricing-box">
            <div className="vc-label-box-head">
              <b>4. Material y tarifa Normal</b>
              <span className="vc-label-subbadge">{pricingSummary.tierLabel}</span>
            </div>

            <div className="vc-label-material-cards" role="radiogroup" aria-label="Material de etiquetas">
              {(['vinil_normal', 'vinil_laminado'] as const).map((matId) => {
                const mat = LABEL_PRICING[matId];
                const isSelected = material === matId;
                return (
                  <button
                    key={matId}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    className={isSelected ? 'is-active' : ''}
                    onClick={() => setMaterial(matId)}
                  >
                    <div className="vc-label-mat-head">
                      <b>{mat.label}</b>
                      <span>1 pl. ${mat.fullSheetPrice}</span>
                    </div>
                    <small>
                      ½ pl. ${mat.halfSheetPrice} · 3+ pl. ${mat.tier3PlusPrice} c/u · 10+ pl. ${mat.tier10PlusPrice} c/u
                    </small>
                  </button>
                );
              })}
            </div>

            <label className="vc-label-design-toggle">
              <input
                type="checkbox"
                checked={includeDesign}
                onChange={(event) => setIncludeDesign(event.target.checked)}
              />
              <div>
                <b>Incluir servicio de diseño (+${DESIGN_SUGGESTED_FEE} ref.)</b>
                <small>{DESIGN_COMPLEXITY_NOTE}</small>
              </div>
            </label>

            {activePreset.kind === 'quarter' && direction === 'by-sheet' ? (
              <div className="vc-label-quarter-note" role="status">
                <b>Cuarto de plancha (45×45 cm): {yields.quarter.totalLabels} etiquetas</b>
                <small>
                  Tarifa confirmada publicada desde media plancha (${materialMeta.halfSheetPrice}) y plancha completa (${materialMeta.fullSheetPrice}). Consulta con un asesor por cuarto de plancha.
                </small>
              </div>
            ) : (
              <div className="vc-label-total-bar">
                <div>
                  <small>
                    {pricingSummary.fullSheets > 0
                      ? `${pricingSummary.fullSheets} × $${pricingSummary.fullUnitPrice}`
                      : ''}
                    {pricingSummary.fullSheets > 0 && pricingSummary.halfSheets > 0 ? ' + ' : ''}
                    {pricingSummary.halfSheets > 0
                      ? `${pricingSummary.halfSheets} × $${pricingSummary.halfUnitPrice} (½ pl.)`
                      : ''}
                    {includeDesign ? ` + $${DESIGN_SUGGESTED_FEE} diseño ref.` : ''}
                  </small>
                  <strong>Total estimado: {formatMoney(pricingSummary.total)}</strong>
                  <span>{pricingSummary.totalLabelsProduced} etiquetas · aprox. {formatMoney(pricingSummary.total / Math.max(1, pricingSummary.totalLabelsProduced))} c/u</span>
                </div>

                {onApplyCalculation ? (
                  <button
                    type="button"
                    className="vc-label-cta-btn"
                    disabled={pricingSummary.totalLabelsProduced <= 0}
                    onClick={() => onApplyCalculation(buildOrderPayload())}
                  >
                    <Check size={16} />
                    {integrationMode === 'pos'
                      ? 'Agregar al carrito POS'
                      : integrationMode === 'quote'
                        ? 'Agregar a cotización'
                        : 'Aplicar al cotizador'}
                  </button>
                ) : (
                  <Link
                    className="vc-label-cta-btn"
                    to={`${quotePath}?producto=${encodeURIComponent(selectedRefForQuoteLink)}&sku=${encodeURIComponent(selectedRefForQuoteLink)}&notas=${encodeURIComponent(technicalSummary)}`}
                  >
                    <Sparkles size={15} /> Cotizar ahora <ArrowUpRight size={15} />
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: SignMaster Cut Preview & Full Sheet Nesting Preview */}
        <div className="vc-label-preview-col">
          <div className="vc-label-preview-header">
            <div className="vc-label-preview-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={previewTab === 'contour'}
                className={previewTab === 'contour' ? 'is-active' : ''}
                onClick={() => setPreviewTab('contour')}
              >
                <Scissors size={15} /> Vista previa de corte (SignMaster)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewTab === 'sheet'}
                className={previewTab === 'sheet' ? 'is-active' : ''}
                onClick={() => setPreviewTab('sheet')}
              >
                <Layers3 size={15} /> Distribución en plancha ({activeFit.totalLabels} uds)
              </button>
            </div>

            {previewTab === 'contour' && (
              <div className="vc-label-backdrop-pills" role="group" aria-label="Fondo de vista previa">
                {([
                  { id: 'checker', label: 'Transparente' },
                  { id: 'dark', label: 'Oscuro' },
                  { id: 'light', label: 'Blanco' },
                  { id: 'vinyl', label: 'Vinil' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={backdrop === opt.id ? 'is-active' : ''}
                    onClick={() => setBackdrop(opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {previewTab === 'contour' ? (
            <div className="vc-label-contour-panel">
              <div className={`vc-label-contour-stage is-backdrop-${backdrop}`}>
                <svg
                  className="vc-label-contour-svg"
                  style={{ transform: `scale(${previewZoom})` }}
                  viewBox={`0 0 ${cutGeometry.viewBoxWidthMm.toFixed(2)} ${cutGeometry.viewBoxHeightMm.toFixed(2)}`}
                  role="img"
                  aria-label="Vista previa ampliada de trazo de corte SignMaster"
                >
                  <defs>
                    <filter id={stickerShadowId} x="-15%" y="-15%" width="130%" height="130%">
                      <feDropShadow dx="0" dy="1.1" stdDeviation="1.4" floodColor="#000000" floodOpacity="0.34" />
                    </filter>
                  </defs>

                  {simulateSticker &&
                    cutGeometry.paths.map((d, index) => (
                      <path
                        key={`base-${index}`}
                        d={d}
                        fill="#ffffff"
                        stroke="rgba(15, 23, 42, 0.14)"
                        strokeWidth={0.3}
                        strokeLinejoin={cutGeometry.strokeLinejoin}
                        filter={`url(#${stickerShadowId})`}
                      />
                    ))}

                  <rect
                    x={cutGeometry.imageOffsetXMm}
                    y={cutGeometry.imageOffsetYMm}
                    width={cutGeometry.imageWidthMm}
                    height={cutGeometry.imageHeightMm}
                    fill="none"
                    stroke="rgba(148, 163, 184, 0.38)"
                    strokeWidth={0.22}
                    strokeDasharray="1.2 1.2"
                  />

                  {artworkUrl ? (
                    <image
                      href={artworkUrl}
                      x={cutGeometry.imageOffsetXMm}
                      y={cutGeometry.imageOffsetYMm}
                      width={cutGeometry.imageWidthMm}
                      height={cutGeometry.imageHeightMm}
                      preserveAspectRatio="none"
                    />
                  ) : (
                    <g opacity={0.9}>
                      <rect
                        x={cutGeometry.imageOffsetXMm}
                        y={cutGeometry.imageOffsetYMm}
                        width={cutGeometry.imageWidthMm}
                        height={cutGeometry.imageHeightMm}
                        rx={shape === 'cuadrada-redondeada' ? cornerRadiusMm : shape === 'circular' ? Math.max(cutGeometry.imageWidthMm, cutGeometry.imageHeightMm) / 2 : 0}
                        fill={simulateSticker ? 'rgba(229, 0, 126, 0.08)' : 'rgba(255,255,255,0.12)'}
                      />
                      <text
                        x={cutGeometry.viewBoxWidthMm / 2}
                        y={cutGeometry.viewBoxHeightMm / 2}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={simulateSticker || backdrop === 'light' || backdrop === 'vinyl' ? '#334155' : '#e2e8f0'}
                        fontSize={Math.max(2.6, Math.min(cutGeometry.imageWidthMm, cutGeometry.imageHeightMm) * 0.14)}
                        fontWeight="700"
                      >
                        {labelWidthCm}×{labelHeightCm} cm
                      </text>
                    </g>
                  )}

                  {cutGeometry.paths.map((d, index) => (
                    <path
                      key={`cut-${index}`}
                      d={d}
                      fill="none"
                      stroke="#ff009d"
                      strokeWidth={Math.max(0.45, Math.min(cutGeometry.viewBoxWidthMm, cutGeometry.viewBoxHeightMm) * 0.011)}
                      strokeLinejoin={cutGeometry.strokeLinejoin}
                      strokeLinecap="round"
                      strokeDasharray={cutGeometry.strokeDasharray}
                    />
                  ))}
                </svg>

                <span className="vc-label-cut-legend">
                  <i /> Trazo SignMaster ({cutOffsetMm >= 0 ? `+${cutOffsetMm}` : cutOffsetMm} mm) · Arte {labelWidthCm}×{labelHeightCm} → Corte {finalCutWidthCm}×{finalCutHeightCm} cm
                </span>
              </div>

              <div className="vc-label-signmaster-controls">
                <div className="vc-label-sim-row">
                  <label className="vc-label-sim-toggle">
                    <input
                      type="checkbox"
                      checked={simulateSticker}
                      onChange={(event) => setSimulateSticker(event.target.checked)}
                    />
                    <span>Simular sticker físico (base vinil blanco con sombra)</span>
                  </label>
                </div>

                <div>
                  <span className="vc-label-control-title">Tipo de acabado de corte (SignMaster)</span>
                  <div className="vc-label-finish-pills" role="group" aria-label="Tipo de acabado de corte">
                    {CUT_FINISH_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        className={cutFinish === opt.id ? 'is-active' : ''}
                        onClick={() => setCutFinish(opt.id)}
                        title={opt.description}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <small className="vc-label-finish-desc">{finishMeta.signMasterName} — {finishMeta.description}</small>
                </div>

                <div className="vc-label-offset-grid">
                  <label className="vc-label-range">
                    <div>
                      <span>Expansión / desfase del corte (por fuera + / por dentro −)</span>
                      <b>{cutOffsetMm > 0 ? `+${cutOffsetMm.toFixed(1)}` : cutOffsetMm.toFixed(1)} mm</b>
                    </div>
                    <input
                      type="range"
                      min={-5}
                      max={10}
                      step={0.5}
                      value={cutOffsetMm}
                      onChange={(event) => setCutOffsetMm(Number(event.target.value))}
                    />
                    <div className="vc-label-offset-presets">
                      {[-2, -1, 0, 1.5, 3, 5].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={Math.abs(cutOffsetMm - preset) < 0.01 ? 'is-active' : ''}
                          onClick={() => setCutOffsetMm(preset)}
                        >
                          {preset > 0 ? `+${preset}` : preset} mm
                        </button>
                      ))}
                    </div>
                  </label>

                  <label className="vc-label-range">
                    <div>
                      <span><Maximize2 size={12} /> Zoom vista previa</span>
                      <b>{Math.round(previewZoom * 100)}%</b>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={2.2}
                      step={0.05}
                      value={previewZoom}
                      onChange={(event) => setPreviewZoom(Number(event.target.value))}
                    />
                  </label>
                </div>

                <div className="vc-label-export-row">
                  <button
                    type="button"
                    className="vc-label-export-btn"
                    onClick={handleDownloadSignMasterSvg}
                  >
                    <Download size={15} /> Descargar SVG CutContour (1 etiqueta)
                  </button>
                  <button
                    type="button"
                    className="vc-label-copy-btn"
                    onClick={() => void handleCopySpec()}
                  >
                    {copiedSpec ? <Check size={15} /> : <Copy size={15} />}
                    {copiedSpec ? 'Ficha copiada' : 'Copiar especificaciones'}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="vc-label-sheet-panel">
              <div className="vc-label-sheet-switch-bar" role="group" aria-label="Cambiar vista de plancha">
                {sheetPresets.slice(0, mode === 'internal' ? 5 : 3).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={selectedPresetId === preset.id ? 'is-active' : ''}
                    onClick={() => setSelectedPresetId(preset.id)}
                  >
                    {preset.shortLabel}
                  </button>
                ))}
              </div>

              <div className="vc-label-sheet-metrics">
                <span><Ruler size={14} /> Plancha: <b>{activeFit.sheetWidthCm} × {activeFit.sheetHeightCm} cm</b></span>
                <span><Grid2X2 size={14} /> Distribución: <b>{activeFit.columns} cols × {activeFit.rows} filas = {activeFit.totalLabels} uds</b></span>
                <span>Aprovechamiento: <b>{activeFit.efficiencyPercent}%</b>{activeFit.rotated ? ' (rotada 90°)' : ''}</span>
              </div>

              <div className="vc-label-sheet-canvas-wrap">
                <SheetGridCanvasPreview
                  fit={activeFit}
                  shape={shape}
                  cornerRadiusMm={cornerRadiusMm}
                  artworkImg={artworkImg}
                  finish={cutFinish}
                  offsetMm={cutOffsetMm}
                />
              </div>

              <div className="vc-label-sheet-export-controls">
                <label className="vc-label-sim-toggle">
                  <input
                    type="checkbox"
                    checked={includeRegMarks}
                    onChange={(event) => setIncludeRegMarks(event.target.checked)}
                  />
                  <span>Incluir marcas de registro SignMaster en el SVG</span>
                </label>

                <div className="vc-label-export-row">
                  <button
                    type="button"
                    className="vc-label-export-btn"
                    disabled={activeFit.totalLabels <= 0}
                    onClick={handleDownloadFullSheetSvg}
                  >
                    <Download size={15} /> Descargar plancha SVG (SignMaster)
                  </button>
                  <button
                    type="button"
                    className="vc-label-copy-btn"
                    disabled={activeFit.totalLabels <= 0}
                    onClick={handleDownloadSheetPng}
                  >
                    <FileImage size={15} /> Descargar muestra PNG (cliente)
                  </button>
                </div>
              </div>

              <p className="vc-label-sheet-footnote">
                Separación aplicada: <b>{activeFit.gapMm} mm</b> entre etiquetas
                {activeFit.marginMm > 0 ? ` · Margen marcas de registro: ${activeFit.marginMm} mm` : ''}.
                {!artworkUrl && ' Sube tu PNG para previsualizar el arte repetido dentro de la plancha.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

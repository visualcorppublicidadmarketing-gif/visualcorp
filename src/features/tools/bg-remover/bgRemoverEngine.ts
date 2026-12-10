import { zipSync } from 'fflate';

export type BgRemovalProfile = 'quality' | 'fast' | 'convert-only';

export type BgRemovalOptions = {
  profile: BgRemovalProfile;
  edgeRefinement: number; // 0..100 (0 = suave original, 100 = recorte limpio sin halo)
  autoTrim: boolean;
  trimPaddingPx: number;
  maxDimension?: number;
};

export type ModelProgressEvent = {
  status: string;
  progress?: number;
  file?: string;
};

export type BgProcessResult = {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  hadAlpha: boolean;
  usedDevice: 'webgpu' | 'wasm' | 'canvas';
};

type CachedPipeline = {
  modelId: string;
  device: 'webgpu' | 'wasm';
  model: any;
  processor: any;
};

let cachedPipeline: CachedPipeline | null = null;
let loadingPromise: Promise<CachedPipeline> | null = null;

const MODEL_IDS: Record<Exclude<BgRemovalProfile, 'convert-only'>, string> = {
  quality: 'briaai/RMBG-1.4',
  fast: 'Xenova/modnet',
};

async function detectBestDevice(): Promise<'webgpu' | 'wasm'> {
  if (typeof navigator === 'undefined') return 'wasm';
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown | null> } }).gpu;
  if (!gpu?.requestAdapter) return 'wasm';
  try {
    const adapter = await gpu.requestAdapter();
    return adapter ? 'webgpu' : 'wasm';
  } catch {
    return 'wasm';
  }
}

async function getSegmentationPipeline(
  profile: Exclude<BgRemovalProfile, 'convert-only'>,
  onProgress?: (event: ModelProgressEvent) => void,
): Promise<CachedPipeline> {
  const targetModelId = MODEL_IDS[profile];
  if (cachedPipeline && cachedPipeline.modelId === targetModelId) {
    return cachedPipeline;
  }
  if (loadingPromise) {
    const current = await loadingPromise;
    if (current.modelId === targetModelId) return current;
  }

  loadingPromise = (async () => {
    const transformers = await import('@huggingface/transformers');
    const { AutoModel, AutoProcessor, env } = transformers;

    env.allowLocalModels = false;
    env.useBrowserCache = true;

    const preferredDevice = await detectBestDevice();
    let activeDevice: 'webgpu' | 'wasm' = preferredDevice;

    const loadWithDevice = async (device: 'webgpu' | 'wasm') => {
      const model = await AutoModel.from_pretrained(targetModelId, {
        device,
        progress_callback: (info: any) => {
          onProgress?.({
            status: String(info?.status || 'loading'),
            progress: typeof info?.progress === 'number' ? info.progress : undefined,
            file: typeof info?.file === 'string' ? info.file : undefined,
          });
        },
      });
      const processor = await AutoProcessor.from_pretrained(targetModelId, {
        progress_callback: (info: any) => {
          onProgress?.({
            status: String(info?.status || 'loading'),
            progress: typeof info?.progress === 'number' ? info.progress : undefined,
            file: typeof info?.file === 'string' ? info.file : undefined,
          });
        },
      });
      return { model, processor };
    };

    let loaded: { model: any; processor: any };
    try {
      loaded = await loadWithDevice(preferredDevice);
    } catch {
      activeDevice = 'wasm';
      loaded = await loadWithDevice('wasm');
    }

    cachedPipeline = {
      modelId: targetModelId,
      device: activeDevice,
      model: loaded.model,
      processor: loaded.processor,
    };
    return cachedPipeline;
  })();

  try {
    return await loadingPromise;
  } finally {
    loadingPromise = null;
  }
}

export async function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo decodificar la imagen seleccionada.'));
    img.src = src;
  });
}

export async function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`No se pudo leer ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('No se pudo generar el PNG resultante.'));
    }, 'image/png');
  });
}

function trimTransparentCanvas(
  sourceCanvas: HTMLCanvasElement,
  paddingPx: number,
): HTMLCanvasElement {
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return sourceCanvas;

  const { width, height } = sourceCanvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 8) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return sourceCanvas;
  }

  const pad = Math.max(0, Math.round(paddingPx));
  const cropW = maxX - minX + 1;
  const cropH = maxY - minY + 1;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = cropW + pad * 2;
  outCanvas.height = cropH + pad * 2;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return sourceCanvas;

  outCtx.drawImage(
    sourceCanvas,
    minX,
    minY,
    cropW,
    cropH,
    pad,
    pad,
    cropW,
    cropH,
  );
  return outCanvas;
}

function drawResizedSourceCanvas(img: HTMLImageElement, maxDimension?: number): HTMLCanvasElement {
  const naturalW = img.naturalWidth || img.width || 1;
  const naturalH = img.naturalHeight || img.height || 1;
  const limit = maxDimension && maxDimension > 0 ? maxDimension : 2400;
  const scale = Math.max(naturalW, naturalH) > limit
    ? limit / Math.max(naturalW, naturalH)
    : 1;
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx?.drawImage(img, 0, 0, targetW, targetH);
  return canvas;
}

function refineAlphaMaskAndDecontaminate(
  canvas: HTMLCanvasElement,
  maskData: Uint8ClampedArray | Uint8Array,
  maskWidth: number,
  maskHeight: number,
  edgeRefinement: number,
) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  const { width, height } = canvas;
  const imageData = ctx.getImageData(0, 0, width, height);
  const pixels = imageData.data;

  // Resample mask smoothly onto target canvas dimensions
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = maskWidth;
  maskCanvas.height = maskHeight;
  const maskCtx = maskCanvas.getContext('2d');
  if (!maskCtx) return;

  const maskImgData = maskCtx.createImageData(maskWidth, maskHeight);
  for (let i = 0; i < maskWidth * maskHeight; i++) {
    const val = maskData[i] ?? 0;
    const idx = i * 4;
    maskImgData.data[idx] = val;
    maskImgData.data[idx + 1] = val;
    maskImgData.data[idx + 2] = val;
    maskImgData.data[idx + 3] = 255;
  }
  maskCtx.putImageData(maskImgData, 0, 0);

  const scaledMaskCanvas = document.createElement('canvas');
  scaledMaskCanvas.width = width;
  scaledMaskCanvas.height = height;
  const scaledCtx = scaledMaskCanvas.getContext('2d', { willReadFrequently: true });
  if (!scaledCtx) return;
  scaledCtx.imageSmoothingEnabled = true;
  scaledCtx.imageSmoothingQuality = 'high';
  scaledCtx.drawImage(maskCanvas, 0, 0, width, height);
  const scaledMask = scaledCtx.getImageData(0, 0, width, height).data;

  // edgeRefinement (0..100) tightens low-confidence fringe to avoid white halos
  const normRef = Math.max(0, Math.min(100, edgeRefinement)) / 100;
  const lowCut = Math.round(12 + normRef * 68); // 12..80
  const highCut = Math.round(252 - normRef * 34); // 252..218
  const range = Math.max(1, highCut - lowCut);

  for (let i = 0; i < width * height; i++) {
    const idx = i * 4;
    const origAlpha = pixels[idx + 3];
    const maskVal = scaledMask[idx];

    let alpha = maskVal;
    if (alpha <= lowCut) {
      alpha = 0;
    } else if (alpha >= highCut) {
      alpha = 255;
    } else {
      alpha = Math.round(((alpha - lowCut) / range) * 255);
    }

    // Preserve pre-existing transparency if original image already had an alpha cutout
    const finalAlpha = Math.round((alpha * origAlpha) / 255);
    pixels[idx + 3] = finalAlpha;

    // Slight matte suppression on semi-transparent fringe pixels so white background bleeds less
    if (finalAlpha > 0 && finalAlpha < 210 && normRef > 0.1) {
      const blend = (210 - finalAlpha) / 210;
      const pull = blend * 0.25 * normRef;
      pixels[idx] = Math.max(0, Math.round(pixels[idx] * (1 - pull)));
      pixels[idx + 1] = Math.max(0, Math.round(pixels[idx + 1] * (1 - pull)));
      pixels[idx + 2] = Math.max(0, Math.round(pixels[idx + 2] * (1 - pull)));
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

export function detectCanvasHasTransparency(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  const { width, height } = canvas;
  const data = ctx.getImageData(0, 0, width, height).data;
  const step = Math.max(1, Math.floor((width * height) / 16000));
  for (let i = 0; i < width * height; i += step) {
    if (data[i * 4 + 3] < 245) return true;
  }
  return false;
}

export async function processImageToPng(
  sourceUrl: string,
  options: BgRemovalOptions,
  onProgress?: (event: ModelProgressEvent) => void,
): Promise<BgProcessResult> {
  const img = await loadHtmlImage(sourceUrl);
  let canvas = drawResizedSourceCanvas(img, options.maxDimension);
  let usedDevice: 'webgpu' | 'wasm' | 'canvas' = 'canvas';

  if (options.profile !== 'convert-only') {
    const transformers = await import('@huggingface/transformers');
    const { RawImage } = transformers;
    const pipeline = await getSegmentationPipeline(options.profile, onProgress);
    usedDevice = pipeline.device;

    const dataUrlForModel = canvas.toDataURL('image/png');
    const rawImage = await RawImage.fromURL(dataUrlForModel);
    const { pixel_values } = await pipeline.processor(rawImage);
    const { output } = await pipeline.model({ input: pixel_values });

    const maskTensor = output[0].mul(255).to('uint8').squeeze();
    const maskHeight = Number(maskTensor.dims[0]);
    const maskWidth = Number(maskTensor.dims[1]);
    const maskData = maskTensor.data as Uint8Array;

    refineAlphaMaskAndDecontaminate(
      canvas,
      maskData,
      maskWidth,
      maskHeight,
      options.edgeRefinement,
    );
  }

  if (options.autoTrim) {
    canvas = trimTransparentCanvas(canvas, options.trimPaddingPx);
  }

  const hadAlpha = detectCanvasHasTransparency(canvas);
  const blob = await canvasToBlob(canvas);
  const dataUrl = canvas.toDataURL('image/png');

  return {
    blob,
    dataUrl,
    width: canvas.width,
    height: canvas.height,
    hadAlpha,
    usedDevice,
  };
}

export function toPngFilename(originalName: string, suffix = ''): string {
  const base = originalName.replace(/\.[^.]+$/, '').trim() || 'imagen';
  const safeBase = base.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-|-$/g, '') || 'imagen';
  return `${safeBase}${suffix}.png`;
}

export async function createZipFromPngItems(
  items: Array<{ filename: string; blob: Blob }>,
): Promise<Blob> {
  const files: Record<string, Uint8Array> = {};
  const seen = new Map<string, number>();

  for (const item of items) {
    let name = item.filename;
    const count = seen.get(name) || 0;
    if (count > 0) {
      name = name.replace(/\.png$/i, `-${count + 1}.png`);
    }
    seen.set(item.filename, count + 1);
    const buffer = await item.blob.arrayBuffer();
    files[name] = new Uint8Array(buffer);
  }

  const zipped = zipSync(files, { level: 6 });
  return new Blob([zipped.buffer as ArrayBuffer], { type: 'application/zip' });
}

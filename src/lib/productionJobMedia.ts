import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from './supabaseClient';
import { PRODUCTION_CHANGED_EVENT, emitProductionChanged } from './productionHub';
import {
  JOB_MEDIA_BUCKET,
  JOB_MEDIA_MAX_BYTES,
  type ProductionJobMediaItem,
  areaLabelForCode,
  resolveSessionAuthorName,
  validateJobMediaFile,
} from './productionJobMediaModel';

export * from './productionJobMediaModel';

const POS_ASSET_BUCKET = 'commercial-document-assets';

type MediaRow = {
  id: string;
  organization_id: string;
  job_id: string;
  step_id: string | null;
  area_code: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  caption: string;
  uploaded_by: string;
  uploaded_by_name: string;
  created_at: string;
};

type PosSaleAssetRow = {
  id: string;
  document_id: string;
  asset_type: string;
  title: string | null;
  description: string | null;
  storage_path: string | null;
  external_url: string | null;
  mime_type: string | null;
  file_size: number | null;
  created_at: string | null;
};

export type JobMediaRef = string | { id: string; sale_id?: string | null };

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export async function optimizeJobMediaImage(file: File): Promise<File> {
  const validationError = validateJobMediaFile(file);
  if (validationError) throw new Error(validationError);

  if (file.type === 'image/gif' || typeof createImageBitmap !== 'function') {
    return file;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const maxDim = 1920;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((value) => resolve(value), 'image/webp', 0.84);
    });
    if (!blob || blob.size === 0 || blob.size > JOB_MEDIA_MAX_BYTES) return file;
    if (blob.size >= file.size && scale === 1) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || `imagen-${Date.now()}`;
    return new File([blob], `${baseName}.webp`, {
      type: 'image/webp',
      lastModified: Date.now(),
    });
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}

async function signBucketPaths(
  bucket: string,
  paths: string[],
  cache: Map<string, { url: string; expiresAt: number }>,
): Promise<Record<string, string>> {
  if (!supabase || !paths.length) return {};
  const now = Date.now();
  const out: Record<string, string> = {};
  const missing: string[] = [];

  for (const path of paths) {
    const cacheKey = `${bucket}:${path}`;
    const hit = cache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      out[path] = hit.url;
    } else {
      missing.push(path);
    }
  }

  if (missing.length > 0) {
    const uniqueMissing = Array.from(new Set(missing));
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrls(uniqueMissing, 3600);

    if (!error && Array.isArray(data)) {
      for (const entry of data) {
        if (entry?.path && entry?.signedUrl) {
          cache.set(`${bucket}:${entry.path}`, {
            url: entry.signedUrl,
            expiresAt: now + 50 * 60 * 1000,
          });
          out[entry.path] = entry.signedUrl;
        }
      }
    }
  }

  return out;
}

function mapRowToMediaItem(
  row: MediaRow,
  signedUrl: string,
  currentUserId: string | null | undefined,
  canCoordinate: boolean,
): ProductionJobMediaItem {
  return {
    id: row.id,
    source: 'job_media',
    url: signedUrl,
    storagePath: row.storage_path,
    fileName: row.file_name || 'Imagen',
    mimeType: row.mime_type || 'image/webp',
    fileSize: row.file_size,
    caption: row.caption || '',
    areaCode: row.area_code || 'COORD',
    areaLabel: areaLabelForCode(row.area_code),
    uploadedBy: row.uploaded_by,
    uploadedByName: row.uploaded_by_name || 'Equipo',
    createdAt: row.created_at,
    canDelete: Boolean(canCoordinate || (currentUserId && row.uploaded_by === currentUserId)),
  };
}

function mapPosAssetToMediaItem(
  row: PosSaleAssetRow,
  url: string,
): ProductionJobMediaItem {
  return {
    id: `pos-${row.id}`,
    source: 'pos_sale_asset',
    url,
    storagePath: row.storage_path,
    fileName: row.title || 'Imagen del POS',
    mimeType: row.mime_type || 'image/webp',
    fileSize: row.file_size ?? undefined,
    caption: row.description || 'Adjunto registrado en el POS',
    areaCode: 'POS',
    areaLabel: areaLabelForCode('POS'),
    uploadedBy: null,
    uploadedByName: 'Venta POS',
    createdAt: row.created_at,
    canDelete: false,
  };
}

const sharedSignedCache = new Map<string, { url: string; expiresAt: number }>();

export async function fetchProductionJobMedia(args: {
  organizationId: string;
  jobId: string;
  saleId?: string | null;
  currentUserId?: string | null;
  canCoordinate?: boolean;
}): Promise<ProductionJobMediaItem[]> {
  if (!supabase || !args.organizationId || !args.jobId) return [];

  const [jobMediaRes, posAssetsRes] = await Promise.all([
    supabase
      .from('production_job_media')
      .select(
        'id,organization_id,job_id,step_id,area_code,storage_path,file_name,mime_type,file_size,caption,uploaded_by,uploaded_by_name,created_at',
      )
      .eq('organization_id', args.organizationId)
      .eq('job_id', args.jobId)
      .order('created_at', { ascending: false }),
    args.saleId
      ? supabase
          .from('commercial_document_assets')
          .select('id,document_id,asset_type,title,description,storage_path,external_url,mime_type,file_size,created_at')
          .eq('organization_id', args.organizationId)
          .eq('document_kind', 'sale')
          .eq('document_id', args.saleId)
          .eq('asset_type', 'image')
          .order('sort_order', { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);

  const items: ProductionJobMediaItem[] = [];

  if (!jobMediaRes.error && Array.isArray(jobMediaRes.data) && jobMediaRes.data.length > 0) {
    const rows = jobMediaRes.data as MediaRow[];
    const signedMap = await signBucketPaths(
      JOB_MEDIA_BUCKET,
      rows.map((row) => row.storage_path),
      sharedSignedCache,
    );
    for (const row of rows) {
      const url = signedMap[row.storage_path] || '';
      if (url) {
        items.push(mapRowToMediaItem(row, url, args.currentUserId, Boolean(args.canCoordinate)));
      }
    }
  }

  if (!posAssetsRes.error && Array.isArray(posAssetsRes.data) && posAssetsRes.data.length > 0) {
    const posRows = posAssetsRes.data as PosSaleAssetRow[];
    const storagePaths = posRows
      .map((row) => row.storage_path || '')
      .filter(Boolean);
    const posSignedMap = storagePaths.length
      ? await signBucketPaths(POS_ASSET_BUCKET, storagePaths, sharedSignedCache)
      : {};
    for (const row of posRows) {
      const url = row.storage_path
        ? posSignedMap[row.storage_path] || ''
        : row.external_url || '';
      if (url) {
        items.push(mapPosAssetToMediaItem(row, url));
      }
    }
  }

  return items;
}

export async function uploadProductionJobImages(args: {
  organizationId: string;
  jobId: string;
  stepId?: string | null;
  areaCode?: string | null;
  files: File[];
  caption?: string;
  user: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, unknown> | null;
  };
  canCoordinate?: boolean;
}): Promise<ProductionJobMediaItem[]> {
  if (!supabase) throw new Error('No hay conexión activa con el servidor.');
  if (!args.organizationId || !args.jobId) throw new Error('Falta identificar la orden de trabajo.');
  if (!args.files.length) return [];

  const authorName = resolveSessionAuthorName(args.user);
  const safeAreaCode = String(args.areaCode || 'COORD').trim().toUpperCase().slice(0, 16) || 'COORD';
  const safeCaption = String(args.caption || '').trim().slice(0, 500);
  const uploaded: ProductionJobMediaItem[] = [];

  for (const rawFile of args.files) {
    const file = await optimizeJobMediaImage(rawFile);
    const ext = MIME_TO_EXT[file.type] || 'webp';
    const fileUuid = crypto.randomUUID();
    const storagePath = `${args.organizationId}/${args.jobId}/${fileUuid}.${ext}`;

    const { error: storageError } = await supabase.storage
      .from(JOB_MEDIA_BUCKET)
      .upload(storagePath, file, {
        contentType: file.type,
        cacheControl: '3600',
        upsert: false,
      });

    if (storageError) {
      throw new Error(storageError.message || 'No se pudo subir la imagen al almacenamiento.');
    }

    const { data: inserted, error: insertError } = await supabase
      .from('production_job_media')
      .insert({
        organization_id: args.organizationId,
        job_id: args.jobId,
        step_id: args.stepId || null,
        area_code: safeAreaCode,
        storage_path: storagePath,
        file_name: file.name.slice(0, 240),
        mime_type: file.type.slice(0, 80),
        file_size: file.size,
        caption: safeCaption,
        uploaded_by: args.user.id,
        uploaded_by_name: authorName,
      })
      .select(
        'id,organization_id,job_id,step_id,area_code,storage_path,file_name,mime_type,file_size,caption,uploaded_by,uploaded_by_name,created_at',
      )
      .single();

    if (insertError || !inserted) {
      void supabase.storage.from(JOB_MEDIA_BUCKET).remove([storagePath]);
      throw new Error(insertError?.message || 'No se pudo registrar la imagen en la orden.');
    }

    const { data: signed } = await supabase.storage
      .from(JOB_MEDIA_BUCKET)
      .createSignedUrl(storagePath, 3600);

    const url = signed?.signedUrl || '';
    if (url) {
      sharedSignedCache.set(`${JOB_MEDIA_BUCKET}:${storagePath}`, {
        url,
        expiresAt: Date.now() + 50 * 60 * 1000,
      });
    }
    uploaded.push(
      mapRowToMediaItem(
        inserted as MediaRow,
        url,
        args.user.id,
        Boolean(args.canCoordinate),
      ),
    );
  }

  emitProductionChanged();
  return uploaded;
}

export async function deleteProductionJobMedia(item: ProductionJobMediaItem): Promise<void> {
  if (!supabase) throw new Error('No hay conexión activa con el servidor.');
  if (item.source !== 'job_media') {
    throw new Error('Esta imagen proviene del POS o de otro registro y no se elimina desde la galería.');
  }

  const { error: dbError } = await supabase
    .from('production_job_media')
    .delete()
    .eq('id', item.id);

  if (dbError) {
    throw new Error(dbError.message || 'No se pudo eliminar la imagen de la orden.');
  }

  if (item.storagePath) {
    sharedSignedCache.delete(`${JOB_MEDIA_BUCKET}:${item.storagePath}`);
    await supabase.storage.from(JOB_MEDIA_BUCKET).remove([item.storagePath]);
  }

  emitProductionChanged();
}

/**
 * Shared batch loader for queue views across Coordinación and every area.
 * Loads both shared production_job_media AND linked POS commercial_document_assets.
 */
export function useProductionJobMediaBatch(
  organizationId: string | null | undefined,
  jobsOrIds: JobMediaRef[],
  currentUserId?: string | null,
  canCoordinate = false,
): Record<string, ProductionJobMediaItem[]> {
  const [rows, setRows] = useState<MediaRow[]>([]);
  const [posRows, setPosRows] = useState<PosSaleAssetRow[]>([]);
  const [urlMap, setUrlMap] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  const cacheRef = useRef<Map<string, { url: string; expiresAt: number }>>(sharedSignedCache);

  const normalized = useMemo(() => {
    const jobIds = new Set<string>();
    const saleToJobIds = new Map<string, string[]>();
    for (const ref of jobsOrIds) {
      if (typeof ref === 'string') {
        if (ref) jobIds.add(ref);
      } else if (ref && ref.id) {
        jobIds.add(ref.id);
        if (ref.sale_id) {
          const list = saleToJobIds.get(ref.sale_id) || [];
          if (!list.includes(ref.id)) list.push(ref.id);
          saleToJobIds.set(ref.sale_id, list);
        }
      }
    }
    return {
      jobIds: Array.from(jobIds).sort().slice(0, 200),
      saleIds: Array.from(saleToJobIds.keys()).sort().slice(0, 200),
      saleToJobIds,
      key: `${Array.from(jobIds).sort().join(',')}|${Array.from(saleToJobIds.keys()).sort().join(',')}`,
    };
  }, [jobsOrIds]);

  useEffect(() => {
    const onChanged = () => setVersion((current) => current + 1);
    window.addEventListener(PRODUCTION_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(PRODUCTION_CHANGED_EVENT, onChanged);
  }, []);

  useEffect(() => {
    let active = true;
    if (!supabase || !organizationId || normalized.jobIds.length === 0) {
      setRows([]);
      setPosRows([]);
      return undefined;
    }

    void Promise.all([
      supabase
        .from('production_job_media')
        .select(
          'id,organization_id,job_id,step_id,area_code,storage_path,file_name,mime_type,file_size,caption,uploaded_by,uploaded_by_name,created_at',
        )
        .eq('organization_id', organizationId)
        .in('job_id', normalized.jobIds)
        .order('created_at', { ascending: false }),
      normalized.saleIds.length > 0
        ? supabase
            .from('commercial_document_assets')
            .select('id,document_id,asset_type,title,description,storage_path,external_url,mime_type,file_size,created_at')
            .eq('organization_id', organizationId)
            .eq('document_kind', 'sale')
            .in('document_id', normalized.saleIds)
            .eq('asset_type', 'image')
            .order('sort_order', { ascending: true })
        : Promise.resolve({ data: [], error: null }),
    ]).then(async ([jobRes, posRes]) => {
      if (!active) return;
      const typedJobRows = (!jobRes.error && Array.isArray(jobRes.data) ? jobRes.data : []) as MediaRow[];
      const typedPosRows = (!posRes.error && Array.isArray(posRes.data) ? posRes.data : []) as PosSaleAssetRow[];
      setRows(typedJobRows);
      setPosRows(typedPosRows);

      const urlUpdates: Record<string, string> = {};
      if (typedJobRows.length > 0) {
        const signed = await signBucketPaths(
          JOB_MEDIA_BUCKET,
          typedJobRows.map((row) => row.storage_path),
          cacheRef.current,
        );
        for (const [path, url] of Object.entries(signed)) {
          urlUpdates[`${JOB_MEDIA_BUCKET}:${path}`] = url;
        }
      }
      const posPaths = typedPosRows.map((row) => row.storage_path || '').filter(Boolean);
      if (posPaths.length > 0) {
        const posSigned = await signBucketPaths(POS_ASSET_BUCKET, posPaths, cacheRef.current);
        for (const [path, url] of Object.entries(posSigned)) {
          urlUpdates[`${POS_ASSET_BUCKET}:${path}`] = url;
        }
      }
      if (active && Object.keys(urlUpdates).length > 0) {
        setUrlMap((prev) => ({ ...prev, ...urlUpdates }));
      }
    });

    return () => {
      active = false;
    };
  }, [organizationId, normalized.key, normalized.jobIds, normalized.saleIds, version]);

  return useMemo(() => {
    const grouped: Record<string, ProductionJobMediaItem[]> = {};

    for (const row of rows) {
      const key = `${JOB_MEDIA_BUCKET}:${row.storage_path}`;
      const url = urlMap[key] || cacheRef.current.get(key)?.url || '';
      if (!url) continue;
      const list = grouped[row.job_id] || (grouped[row.job_id] = []);
      list.push(mapRowToMediaItem(row, url, currentUserId, canCoordinate));
    }

    for (const row of posRows) {
      const key = row.storage_path ? `${POS_ASSET_BUCKET}:${row.storage_path}` : '';
      const url = key
        ? urlMap[key] || cacheRef.current.get(key)?.url || ''
        : row.external_url || '';
      if (!url) continue;
      const linkedJobs = normalized.saleToJobIds.get(row.document_id) || [];
      for (const jobId of linkedJobs) {
        const list = grouped[jobId] || (grouped[jobId] = []);
        list.push(mapPosAssetToMediaItem(row, url));
      }
    }

    return grouped;
  }, [rows, posRows, urlMap, currentUserId, canCoordinate, normalized.saleToJobIds]);
}

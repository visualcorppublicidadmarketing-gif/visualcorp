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

async function signPaths(
  paths: string[],
  cache: Map<string, { url: string; expiresAt: number }>,
): Promise<Record<string, string>> {
  if (!supabase || !paths.length) return {};
  const now = Date.now();
  const out: Record<string, string> = {};
  const missing: string[] = [];

  for (const path of paths) {
    const hit = cache.get(path);
    if (hit && hit.expiresAt > now) {
      out[path] = hit.url;
    } else {
      missing.push(path);
    }
  }

  if (missing.length > 0) {
    const uniqueMissing = Array.from(new Set(missing));
    const { data, error } = await supabase.storage
      .from(JOB_MEDIA_BUCKET)
      .createSignedUrls(uniqueMissing, 3600);

    if (!error && Array.isArray(data)) {
      for (const entry of data) {
        if (entry?.path && entry?.signedUrl) {
          cache.set(entry.path, {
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

const singleCache = new Map<string, { url: string; expiresAt: number }>();

export async function fetchProductionJobMedia(args: {
  organizationId: string;
  jobId: string;
  currentUserId?: string | null;
  canCoordinate?: boolean;
}): Promise<ProductionJobMediaItem[]> {
  if (!supabase || !args.organizationId || !args.jobId) return [];
  const { data, error } = await supabase
    .from('production_job_media')
    .select(
      'id,organization_id,job_id,step_id,area_code,storage_path,file_name,mime_type,file_size,caption,uploaded_by,uploaded_by_name,created_at',
    )
    .eq('organization_id', args.organizationId)
    .eq('job_id', args.jobId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  const rows = (data || []) as MediaRow[];
  if (!rows.length) return [];
  const signedMap = await signPaths(
    rows.map((row) => row.storage_path),
    singleCache,
  );
  return rows
    .map((row) => mapRowToMediaItem(row, signedMap[row.storage_path] || '', args.currentUserId, Boolean(args.canCoordinate)))
    .filter((item) => Boolean(item.url));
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
      // Best-effort cleanup of orphaned object
      void supabase.storage.from(JOB_MEDIA_BUCKET).remove([storagePath]);
      throw new Error(insertError?.message || 'No se pudo registrar la imagen en la orden.');
    }

    const { data: signed } = await supabase.storage
      .from(JOB_MEDIA_BUCKET)
      .createSignedUrl(storagePath, 3600);

    const url = signed?.signedUrl || '';
    if (url) {
      singleCache.set(storagePath, { url, expiresAt: Date.now() + 50 * 60 * 1000 });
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
    throw new Error('Esta imagen proviene de otro registro y no se elimina desde la galería.');
  }

  const { error: dbError } = await supabase
    .from('production_job_media')
    .delete()
    .eq('id', item.id);

  if (dbError) {
    throw new Error(dbError.message || 'No se pudo eliminar la imagen de la orden.');
  }

  if (item.storagePath) {
    singleCache.delete(item.storagePath);
    await supabase.storage.from(JOB_MEDIA_BUCKET).remove([item.storagePath]);
  }

  emitProductionChanged();
}

/**
 * Shared batch loader for queue views across Coordinación and every area.
 * Automatically refreshes whenever any image or work order event emits PRODUCTION_CHANGED_EVENT.
 */
export function useProductionJobMediaBatch(
  organizationId: string | null | undefined,
  jobIds: string[],
  currentUserId?: string | null,
  canCoordinate = false,
): Record<string, ProductionJobMediaItem[]> {
  const [rows, setRows] = useState<MediaRow[]>([]);
  const [urlMap, setUrlMap] = useState<Record<string, string>>({});
  const [version, setVersion] = useState(0);
  const cacheRef = useRef<Map<string, { url: string; expiresAt: number }>>(singleCache);

  const uniqueKey = useMemo(
    () => Array.from(new Set(jobIds.filter(Boolean))).sort().join(','),
    [jobIds],
  );

  useEffect(() => {
    const onChanged = () => setVersion((current) => current + 1);
    window.addEventListener(PRODUCTION_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(PRODUCTION_CHANGED_EVENT, onChanged);
  }, []);

  useEffect(() => {
    let active = true;
    const ids = uniqueKey ? uniqueKey.split(',') : [];
    if (!supabase || !organizationId || ids.length === 0) {
      setRows([]);
      return undefined;
    }

    const cappedIds = ids.slice(0, 200);
    void supabase
      .from('production_job_media')
      .select(
        'id,organization_id,job_id,step_id,area_code,storage_path,file_name,mime_type,file_size,caption,uploaded_by,uploaded_by_name,created_at',
      )
      .eq('organization_id', organizationId)
      .in('job_id', cappedIds)
      .order('created_at', { ascending: false })
      .then(async ({ data, error }) => {
        if (!active || error || !Array.isArray(data)) return;
        const typed = data as MediaRow[];
        setRows(typed);
        if (typed.length > 0) {
          const signed = await signPaths(
            typed.map((row) => row.storage_path),
            cacheRef.current,
          );
          if (active && Object.keys(signed).length > 0) {
            setUrlMap((prev) => ({ ...prev, ...signed }));
          }
        }
      });

    return () => {
      active = false;
    };
  }, [organizationId, uniqueKey, version]);

  return useMemo(() => {
    const grouped: Record<string, ProductionJobMediaItem[]> = {};
    for (const row of rows) {
      const url = urlMap[row.storage_path] || cacheRef.current.get(row.storage_path)?.url || '';
      if (!url) continue;
      const list = grouped[row.job_id] || (grouped[row.job_id] = []);
      list.push(mapRowToMediaItem(row, url, currentUserId, canCoordinate));
    }
    return grouped;
  }, [rows, urlMap, currentUserId, canCoordinate]);
}

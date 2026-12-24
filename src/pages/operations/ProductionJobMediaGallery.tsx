import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardPaste, ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../auth/AuthProvider';
import { useConfirm } from '../../components/ui/OperationalKit';
import {
  type ProductionJobMediaItem,
  deleteProductionJobMedia,
  extractClipboardImages,
  fetchProductionJobMedia,
  mergeJobMediaItems,
  uploadProductionJobImages,
} from '../../lib/productionJobMedia';
import { PRODUCTION_CHANGED_EVENT } from '../../lib/productionHub';
import { ProductionMediaLightbox } from './ProductionMediaLightbox';
import './production-media.css';

export interface ProductionJobMediaGalleryProps {
  organizationId: string;
  jobId: string;
  saleId?: string | null;
  stepId?: string | null;
  areaCode?: string | null;
  jobTitle?: string;
  ripThumbUrl?: string | null;
  artworkProofUrl?: string | null;
  canCoordinate?: boolean;
  /** Enable automatic Ctrl+V listener while the parent detail sheet is open */
  listenGlobalPaste?: boolean;
  onChanged?: () => void;
}

export function ProductionJobMediaGallery({
  organizationId,
  jobId,
  saleId,
  stepId,
  areaCode = 'COORD',
  jobTitle = 'Orden de trabajo',
  ripThumbUrl,
  artworkProofUrl,
  canCoordinate = false,
  listenGlobalPaste = true,
  onChanged,
}: ProductionJobMediaGalleryProps) {
  const { user } = useAuth();
  const confirm = useConfirm();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedItems, setUploadedItems] = useState<ProductionJobMediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const loadMedia = useCallback(async () => {
    if (!organizationId || !jobId) {
      setUploadedItems([]);
      setLoading(false);
      return;
    }
    try {
      const items = await fetchProductionJobMedia({
        organizationId,
        jobId,
        saleId,
        currentUserId: user?.id,
        canCoordinate,
      });
      setUploadedItems(items);
    } catch {
      // Keep gallery usable without blocking the rest of the job detail sheet
    } finally {
      setLoading(false);
    }
  }, [organizationId, jobId, saleId, user?.id, canCoordinate]);

  useEffect(() => {
    setLoading(true);
    void loadMedia();
  }, [loadMedia]);

  useEffect(() => {
    const onProductionChanged = () => void loadMedia();
    window.addEventListener(PRODUCTION_CHANGED_EVENT, onProductionChanged);
    return () => window.removeEventListener(PRODUCTION_CHANGED_EVENT, onProductionChanged);
  }, [loadMedia]);

  const allItems = useMemo(
    () =>
      mergeJobMediaItems({
        uploaded: uploadedItems,
        ripThumbUrl,
        artworkProofUrl,
        jobTitle,
      }),
    [uploadedItems, ripThumbUrl, artworkProofUrl, jobTitle],
  );

  const handleUpload = useCallback(
    async (files: File[]) => {
      if (!files.length || !user) return;
      setUploading(true);
      const toastId = toast.loading(
        files.length === 1 ? 'Subiendo imagen…' : `Subiendo ${files.length} imágenes…`,
      );
      try {
        const added = await uploadProductionJobImages({
          organizationId,
          jobId,
          stepId,
          areaCode,
          files,
          user,
          canCoordinate,
        });
        setUploadedItems((prev) => [...added, ...prev]);
        toast.success(
          added.length === 1
            ? 'Imagen agregada · visible en todas las áreas'
            : `${added.length} imágenes agregadas · visibles en todas las áreas`,
          { id: toastId },
        );
        onChanged?.();
      } catch (cause) {
        toast.error(
          cause instanceof Error ? cause.message : 'No pudimos subir la imagen.',
          { id: toastId },
        );
      } finally {
        setUploading(false);
      }
    },
    [organizationId, jobId, stepId, areaCode, user, canCoordinate, onChanged],
  );

  const handleDelete = useCallback(
    async (item: ProductionJobMediaItem) => {
      const ok = await confirm({
        title: 'Eliminar imagen',
        description: `¿Quitar "${item.fileName}" de esta orden para todas las áreas?`,
        confirmLabel: 'Eliminar',
        cancelLabel: 'Cancelar',
        destructive: true,
      });
      if (!ok) return;
      try {
        await deleteProductionJobMedia(item);
        setUploadedItems((prev) => prev.filter((entry) => entry.id !== item.id));
        toast.success('Imagen eliminada.');
        onChanged?.();
      } catch (cause) {
        toast.error(cause instanceof Error ? cause.message : 'No se pudo eliminar la imagen.');
      }
    },
    [confirm, onChanged],
  );

  useEffect(() => {
    if (!listenGlobalPaste || lightboxIndex !== null) return undefined;
    const onPaste = (event: ClipboardEvent) => {
      const images = extractClipboardImages(event.clipboardData);
      if (!images.length) return;
      event.preventDefault();
      void handleUpload(images);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [listenGlobalPaste, lightboxIndex, handleUpload]);

  return (
    <section
      className={`pm-gallery${dragOver ? ' is-dragover' : ''}`}
      aria-label="Imágenes de la orden"
      onDragOver={(event) => {
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragOver(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragOver(false);
        const files = Array.from(event.dataTransfer.files || []).filter((file) =>
          file.type.startsWith('image/'),
        );
        if (files.length) void handleUpload(files);
      }}
    >
      <div className="pm-gallery-head">
        <div className="pm-gallery-head-copy">
          <h4>
            Imágenes de la orden
            {allItems.length > 0 && <span className="pm-gallery-count">{allItems.length}</span>}
          </h4>
          <p>
            Visibles para todas las áreas. Pega desde WhatsApp o captura con{' '}
            <kbd className="pm-gallery-kbd">Ctrl</kbd> + <kbd className="pm-gallery-kbd">V</kbd> o
            arrastra archivos aquí.
          </p>
        </div>

        <div className="pm-gallery-head-actions">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple
            hidden
            onChange={(event) => {
              const files = Array.from(event.target.files || []);
              event.target.value = '';
              if (files.length) void handleUpload(files);
            }}
          />
          <button
            type="button"
            className="button button-outline"
            disabled={uploading || !user}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? <Loader2 size={14} className="pj-spin" /> : <ImagePlus size={14} />}
            {uploading ? 'Subiendo…' : 'Agregar imágenes'}
          </button>
        </div>
      </div>

      {loading && allItems.length === 0 ? (
        <div className="pm-gallery-empty" role="status">
          <span className="pm-gallery-empty-copy">
            <Loader2 size={15} className="pj-spin" /> Cargando imágenes compartidas…
          </span>
        </div>
      ) : allItems.length === 0 ? (
        <div
          role="button"
          tabIndex={0}
          className="pm-gallery-empty"
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              fileInputRef.current?.click();
            }
          }}
        >
          <span className="pm-gallery-empty-copy">
            <ClipboardPaste size={16} />
            Sin imágenes aún. Pulsa aquí para elegir o pega una captura con Ctrl + V.
          </span>
        </div>
      ) : (
        <div className="pm-gallery-grid">
          {allItems.map((item, idx) => (
            <div className="pm-gallery-tile" key={item.id}>
              <button
                type="button"
                className="pm-gallery-tile-btn"
                onClick={() => setLightboxIndex(idx)}
                aria-label={`Abrir imagen ${idx + 1} (${item.areaLabel})`}
              >
                <img src={item.url} alt={item.caption || item.fileName} loading="lazy" />
                <span className="pm-gallery-tile-area">{item.areaLabel}</span>
              </button>
              <div className="pm-gallery-tile-meta">
                <span className="pm-gallery-tile-author" title={item.uploadedByName}>
                  {item.uploadedByName}
                </span>
                {item.canDelete && (
                  <button
                    type="button"
                    className="pm-gallery-tile-del"
                    aria-label={`Eliminar ${item.fileName}`}
                    onClick={() => void handleDelete(item)}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ProductionMediaLightbox
        open={lightboxIndex !== null}
        items={allItems}
        initialIndex={lightboxIndex ?? 0}
        title={jobTitle}
        uploading={uploading}
        onClose={() => setLightboxIndex(null)}
        onUploadFiles={user ? handleUpload : undefined}
        onDeleteItem={handleDelete}
      />
    </section>
  );
}

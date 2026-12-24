import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  ImagePlus,
  Loader2,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  type ProductionJobMediaItem,
  extractClipboardImages,
  formatMediaByteSize,
} from '../../lib/productionJobMediaModel';
import { stamp } from '../../lib/productionHub';
import './production-media.css';

export interface ProductionMediaLightboxProps {
  open: boolean;
  items: ProductionJobMediaItem[];
  initialIndex?: number;
  title?: string;
  onClose: () => void;
  onUploadFiles?: (files: File[]) => Promise<void> | void;
  onDeleteItem?: (item: ProductionJobMediaItem) => Promise<void> | void;
  uploading?: boolean;
}

export function ProductionMediaLightbox({
  open,
  items,
  initialIndex = 0,
  title = 'Imágenes de la orden',
  onClose,
  onUploadFiles,
  onDeleteItem,
  uploading = false,
}: ProductionMediaLightboxProps) {
  const [index, setIndex] = useState(initialIndex);
  const [zoomed, setZoomed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setIndex(Math.max(0, Math.min(initialIndex, Math.max(0, items.length - 1))));
    setZoomed(false);
    closeBtnRef.current?.focus();
  }, [open, initialIndex, items.length]);

  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowRight' && items.length > 1) {
        event.preventDefault();
        setZoomed(false);
        setIndex((current) => (current + 1) % items.length);
      } else if (event.key === 'ArrowLeft' && items.length > 1) {
        event.preventDefault();
        setZoomed(false);
        setIndex((current) => (current - 1 + items.length) % items.length);
      } else if (event.key === '+' || event.key === '=') {
        setZoomed(true);
      } else if (event.key === '-') {
        setZoomed(false);
      }
    };

    const onPaste = (event: ClipboardEvent) => {
      if (!onUploadFiles) return;
      const images = extractClipboardImages(event.clipboardData);
      if (!images.length) return;
      event.preventDefault();
      toast.info(`Agregando ${images.length === 1 ? 'imagen pegada' : `${images.length} imágenes pegadas`}…`);
      void onUploadFiles(images);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('paste', onPaste);
    };
  }, [open, items.length, onClose, onUploadFiles]);

  if (!open || items.length === 0) return null;

  const current = items[Math.min(index, items.length - 1)] || items[0];
  if (!current) return null;

  const metaBits = [
    current.uploadedByName,
    current.createdAt ? stamp(current.createdAt) : null,
    formatMediaByteSize(current.fileSize),
    items.length > 1 ? `${index + 1} / ${items.length}` : null,
  ].filter(Boolean);

  const handleDelete = async () => {
    if (!onDeleteItem || deleting || !current.canDelete) return;
    setDeleting(true);
    try {
      await onDeleteItem(current);
      if (items.length <= 1) {
        onClose();
      } else {
        setIndex((prev) => Math.max(0, Math.min(prev, items.length - 2)));
      }
    } finally {
      setDeleting(false);
    }
  };

  return createPortal(
    <div
      className="pm-lightbox-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Visor de imágenes: ${title}`}
    >
      <button
        type="button"
        className="pm-lightbox-dismiss-layer"
        aria-label="Cerrar visor"
        onClick={onClose}
      />
      <header className="pm-lightbox-header">
        <div className="pm-lightbox-meta">
          <div className="pm-lightbox-title">{title}</div>
          <div className="pm-lightbox-sub">
            <span className="pm-lightbox-area-tag">{current.areaLabel}</span>
            {metaBits.map((bit) => (
              <span key={bit}>{bit}</span>
            ))}
          </div>
        </div>

        <div className="pm-lightbox-actions">
          {onUploadFiles && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                hidden
                onChange={(event) => {
                  const files = Array.from(event.target.files || []);
                  event.target.value = '';
                  if (files.length) void onUploadFiles(files);
                }}
              />
              <button
                type="button"
                className="pm-lightbox-btn"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                title="Agregar más imágenes o pegar con Ctrl + V"
              >
                {uploading ? <Loader2 size={14} className="pj-spin" /> : <ImagePlus size={14} />}
                Agregar
              </button>
            </>
          )}

          <button
            type="button"
            className="pm-lightbox-btn is-icon"
            onClick={() => setZoomed((currentZoom) => !currentZoom)}
            aria-label={zoomed ? 'Alejar imagen' : 'Acercar imagen'}
            title={zoomed ? 'Alejar (-)' : 'Acercar (+)'}
          >
            {zoomed ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
          </button>

          <a
            className="pm-lightbox-btn is-icon"
            href={current.url}
            download={current.fileName || 'imagen-orden'}
            aria-label="Descargar imagen"
            title="Descargar"
          >
            <Download size={16} />
          </a>

          <a
            className="pm-lightbox-btn is-icon"
            href={current.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Abrir imagen en otra pestaña"
            title="Abrir en otra pestaña"
          >
            <ExternalLink size={16} />
          </a>

          {onDeleteItem && current.canDelete && (
            <button
              type="button"
              className="pm-lightbox-btn is-icon is-danger"
              disabled={deleting}
              onClick={() => void handleDelete()}
              aria-label="Eliminar imagen"
              title="Eliminar imagen"
            >
              {deleting ? <Loader2 size={15} className="pj-spin" /> : <Trash2 size={15} />}
            </button>
          )}

          <button
            ref={closeBtnRef}
            type="button"
            className="pm-lightbox-btn is-icon"
            onClick={onClose}
            aria-label="Cerrar visor"
            title="Cerrar (Esc)"
          >
            <X size={18} />
          </button>
        </div>
      </header>

      <div className="pm-lightbox-stage">
        {items.length > 1 && (
          <button
            type="button"
            className="pm-lightbox-nav is-prev"
            aria-label="Imagen anterior"
            onClick={() => {
              setZoomed(false);
              setIndex((currentIdx) => (currentIdx - 1 + items.length) % items.length);
            }}
          >
            <ChevronLeft size={22} />
          </button>
        )}

        <button
          type="button"
          className="pm-lightbox-img-btn"
          aria-label={zoomed ? 'Alejar imagen' : 'Acercar imagen'}
          onClick={() => setZoomed((currentZoom) => !currentZoom)}
        >
          <img
            src={current.url}
            alt={current.caption || current.fileName || title}
            className={`pm-lightbox-image${zoomed ? ' is-zoomed' : ''}`}
          />
        </button>

        {items.length > 1 && (
          <button
            type="button"
            className="pm-lightbox-nav is-next"
            aria-label="Siguiente imagen"
            onClick={() => {
              setZoomed(false);
              setIndex((currentIdx) => (currentIdx + 1) % items.length);
            }}
          >
            <ChevronRight size={22} />
          </button>
        )}
      </div>

      {current.caption && <p className="pm-lightbox-caption">{current.caption}</p>}

      {items.length > 1 && (
        <div className="pm-lightbox-thumbs" role="tablist" aria-label="Miniaturas">
          {items.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={idx === index}
              aria-label={`Ver imagen ${idx + 1}: ${item.areaLabel}`}
              className={`pm-lightbox-thumb${idx === index ? ' is-active' : ''}`}
              onClick={() => {
                setZoomed(false);
                setIndex(idx);
              }}
            >
              <img src={item.url} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}

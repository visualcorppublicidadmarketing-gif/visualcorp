import { useEffect, useRef, type ReactNode } from 'react';
import { FileText, Printer, X } from 'lucide-react';
import { DocumentImageActions } from './DocumentImageActions';
import { isGigaprintBranch } from '../lib/documentBrand';
import './executive-quote-pdf.css';
import './document-image-modal.css';

export function DocumentImageModal({ title, code, children, onClose, brandName = "Visual Corp", exportWidth = 860 }: {
  title: string;
  code: string;
  brandName?: string;
  exportWidth?: number;
  children: ReactNode;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog ref={dialogRef} className="eq-pdf-overlay document-image-modal" aria-label={title}
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={event => { if (event.key === 'Escape' || event.key === 'Tab') event.stopPropagation(); }}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className={`eq-pdf-modal${isGigaprintBranch(undefined, brandName) ? ' is-brand-gigaprint' : ''}`}>
        <header className="eq-pdf-toolbar">
          <div className="eq-pdf-toolbar-info"><FileText size={15} /> {title}</div>
          <div className="eq-pdf-toolbar-actions">
            <button type="button" className="eq-btn eq-btn-secondary" onClick={() => window.print()}><Printer size={15}/> Imprimir</button>
            <DocumentImageActions sheetRef={sheetRef} filename={title + '-' + code} width={exportWidth} />
            <button type="button" className="eq-btn-icon-close" aria-label="Cerrar documento" onClick={onClose}><X size={17}/></button>
          </div>
        </header>
        <div className="eq-pdf-sheet-wrapper">
          <article ref={sheetRef} className={`eq-pdf-sheet document-image-sheet${isGigaprintBranch(undefined, brandName) ? ' is-brand-gigaprint' : ''}`}>
            <div className="eq-pdf-brand-strip" aria-hidden="true"/>
            <header className="document-image-header">
              {isGigaprintBranch(undefined, brandName)
                ? <img className="eq-pdf-wordmark" src="/brand/gigaprint-wordmark.png" alt="Gigaprint · Tus ideas en grande"/>
                : brandName === "Visual Corp"
                  ? <img className="eq-pdf-wordmark" src="/brand/visualcorp-wordmark.png" alt="Visual Corp"/>
                  : <strong className="document-brand-name">{brandName}</strong>}
              <div><h1>{title}</h1><strong>{code}</strong></div>
            </header>
            {children}
          </article>
        </div>
      </div>
    </dialog>
  );
}

import { useState, type RefObject } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import './document-image-modal.css';

export function DocumentImageActions({ sheetRef, filename, width = 860, disabled = false, thermalWidth, toolbar = false }: {
  sheetRef: RefObject<HTMLElement | null>;
  filename: string;
  width?: number;
  disabled?: boolean;
  thermalWidth?: 58 | 80;
  toolbar?: boolean;
}) {
  const [busy, setBusy] = useState<'pdf' | 'png' | 'jpg' | 'copy' | null>(null);
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);

  async function act(action: 'pdf' | 'png' | 'jpg' | 'copy') {
    const sheet = sheetRef.current;
    if (!sheet || busy || disabled) return;
    setBusy(action);
    setCopied(false);
    setMessage(action === 'copy' ? 'Copiando imagen…' : 'Preparando ' + action.toUpperCase() + '…');
    try {
      if (action === 'copy') {
        if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('Portapapeles no disponible');
        const png = import('./downloadOrderImage').then(({ renderOrderImage }) => renderOrderImage(sheet, 'png', width));
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
        setCopied(true);
        setMessage('Imagen copiada. Ya puedes pegarla en otra aplicación.');
      } else if (action === 'pdf') {
        const { downloadDocumentPdf } = await import('./downloadOrderImage');
        await downloadDocumentPdf(sheet, filename, width, thermalWidth);
        setMessage('');
      } else {
        const { downloadDocumentImage } = await import('./downloadOrderImage');
        await downloadDocumentImage(sheet, action, filename, width);
        setMessage('');
      }
    } catch {
      setMessage('No se pudo completar la acción. Vuelve a intentarlo o descarga el PNG.');
    } finally {
      setBusy(null);
    }
  }

  const buttonClass = toolbar ? 'eq-btn eq-btn-secondary' : 'button button-outline';
  return (
    <div className={toolbar ? 'document-image-actions is-toolbar' : 'document-image-actions'} data-html2canvas-ignore>
      {(['pdf', 'png', 'jpg'] as const).map(format => (
        <button key={format} type="button" className={buttonClass} disabled={disabled || !!busy} aria-busy={busy === format}
          aria-label={'Descargar ' + format.toUpperCase()} onClick={() => void act(format)}>
          <Download size={15} aria-hidden="true" /> {format.toUpperCase()}
        </button>
      ))}
      <button type="button" className={buttonClass} disabled={disabled || !!busy} aria-busy={busy === 'copy'} onClick={() => void act('copy')}>
        {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />} Copiar imagen
      </button>
      <span className="document-image-status" role="status">{message}</span>
    </div>
  );
}

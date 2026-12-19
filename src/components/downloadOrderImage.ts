import html2canvas from 'html2canvas';

export async function renderOrderImage(sheet: HTMLElement, format: 'png' | 'jpg', width = 860) {
  await document.fonts.ready;
  await Promise.all(Array.from(sheet.querySelectorAll('img'), image => image.decode()));

  // Render the full sheet at desktop width even when the preview is scrolled on mobile.
  const options = {
    logging: false,
    backgroundColor: '#ffffff',
    windowWidth: 1100,
    scrollX: 0,
    scrollY: 0,
    scale: 2,
    ignoreElements: (el: Element) => document.body.contains(el) && !el.contains(sheet) && !sheet.contains(el) && !el.matches('style, link'),
    async onclone(doc: Document, copy: HTMLElement) {
      doc.body.appendChild(copy);
      Object.assign(copy.style, {
        position: 'absolute', left: '0', top: '0', width: width + 'px',
        borderRadius: '0', boxShadow: 'none', overflowWrap: 'anywhere', maxWidth: 'none', height: 'auto', maxHeight: 'none', overflow: 'visible', margin: '0',
      });
      // A remote map iframe cannot be read by the browser. Preserve its destination in the document.
      copy.querySelectorAll<HTMLIFrameElement>('iframe[data-image-map-url]').forEach(frame => {
        const address = doc.createElement('p');
        address.textContent = 'Mapa de instalación: ' + (frame.dataset.imageMapUrl || '');
        address.style.overflowWrap = 'anywhere';
        frame.replaceWith(address);
      });
      const logo = sheet.querySelector<HTMLImageElement>('.eq-pdf-wordmark');
      const clonedLogo = copy.querySelector<HTMLImageElement>('.eq-pdf-wordmark');
      if (logo && clonedLogo) {
        const crop = doc.createElement('canvas');
        crop.width = 680;
        crop.height = 176;
        const ratio = Math.max(crop.width / logo.naturalWidth, crop.height / logo.naturalHeight);
        const width = logo.naturalWidth * ratio;
        const height = logo.naturalHeight * ratio;
        crop.getContext('2d')?.drawImage(logo, (crop.width - width) / 2, (crop.height - height) / 2, width, height);
        clonedLogo.src = crop.toDataURL('image/png');
        await clonedLogo.decode();
      }
      copy.querySelectorAll<HTMLElement>('.eq-pdf-col-idx').forEach(cell => { cell.style.whiteSpace = 'nowrap'; });
      const table = copy.querySelector<HTMLElement>('.eq-pdf-table-wrap');
      if (table) {
        table.scrollLeft = 0;
        const extra = table.scrollWidth - table.clientWidth;
        if (extra > 0) Object.assign(copy.style, { maxWidth: 'none', width: (width + extra + 2) + 'px' });
      }
      // html2canvas reads scale after layout. Bound canvas memory on mobile.
      const { offsetWidth: w, offsetHeight: h } = copy;
      options.scale = Math.min(2, Math.sqrt(15_000_000 / (w * h)), 16384 / Math.max(w, h));
    },
  };
  const canvas = await html2canvas(sheet, options);
  try {
    const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, 0.96));
    if (!blob?.size || blob.type !== mime) throw new Error('Imagen no disponible');
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function downloadOrderImage(sheet: HTMLElement, format: 'png' | 'jpg', code: string, variant: 'quote' | 'pos' = 'pos') {
  const id = code.trim().replace(/[^\w-]+/g, '-').slice(0, 64) || new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  return downloadDocumentImage(sheet, format, (variant === 'quote' ? 'Proforma-' : 'Orden-POS-') + id);
}

export async function downloadDocumentImage(sheet: HTMLElement, format: 'png' | 'jpg', filename: string, width = 860) {
  const blob = await renderOrderImage(sheet, format, width);
  const link = document.createElement('a');
  link.download = filename.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 100) + '.' + format;
  const url = URL.createObjectURL(blob);
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

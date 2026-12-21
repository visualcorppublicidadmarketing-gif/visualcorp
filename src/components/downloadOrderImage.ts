import html2canvas from 'html2canvas';

async function renderDocumentCanvas(sheet: HTMLElement, width: number) {
  let renderedHeight = 0;
  let pageBreaks: number[] = [];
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
      const bounds = copy.getBoundingClientRect();
      renderedHeight = bounds.height;
      // Capture physical row/block boundaries from the same layout used for image export.
      const blocks = [...Array.from(copy.children), ...Array.from(copy.querySelectorAll('tr, dl > div, .eq-pdf-terms-block > *'))];
      pageBreaks = blocks.flatMap(block => {
        const rect = block.getBoundingClientRect();
        return rect.height > 0 ? [rect.top - bounds.top, rect.bottom - bounds.top] : [];
      }).filter(value => value > 0 && value < renderedHeight);
      options.scale = Math.min(2, Math.sqrt(15_000_000 / (w * h)), 16384 / Math.max(w, h));
    },
  };
  const canvas = await html2canvas(sheet, options);
  const pixelBreaks = renderedHeight > 0 ? pageBreaks.map(value => Math.round(value * canvas.height / renderedHeight)) : [];
  return { canvas, pixelBreaks: [...new Set(pixelBreaks)].sort((a, b) => a - b) };
}

export async function renderOrderImage(sheet: HTMLElement, format: 'png' | 'jpg', width = 860) {
  const { canvas } = await renderDocumentCanvas(sheet, width);
  try {
    const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, mime, 0.96));
    if (!blob?.size || blob.type !== mime) throw new Error('Imagen no disponible');
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

function downloadBlob(blob: Blob, filename: string, extension: string) {
  const link = document.createElement('a');
  link.download = (filename.trim().replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 100) || 'Documento') + '.' + extension;
  const url = URL.createObjectURL(blob);
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export async function downloadDocumentImage(sheet: HTMLElement, format: 'png' | 'jpg', filename: string, width = 860) {
  downloadBlob(await renderOrderImage(sheet, format, width), filename, format);
}

export async function downloadDocumentPdf(sheet: HTMLElement, filename: string, width = 860, thermalWidth?: 58 | 80) {
  const { jsPDF } = await import('jspdf');
  const { canvas, pixelBreaks } = await renderDocumentCanvas(sheet, width);
  try {
    if (!canvas.width || !canvas.height) throw new Error('Documento vacío');
    const landscape = !thermalWidth && width > 980;
    const pageWidth = thermalWidth || (landscape ? 297 : 210);
    const pageHeight = landscape ? 210 : 297;
    const margin = thermalWidth ? 2 : 8;
    const contentWidth = pageWidth - margin * 2;
    const mmPerPixel = contentWidth / canvas.width;
    const maxPixels = Math.max(1, Math.floor((pageHeight - margin * 2) / mmPerPixel));

    // Split at the last complete row or block that fits; a single oversized block can span pages.
    const ranges: Array<{ start: number; end: number }> = [];
    for (let start = 0; start < canvas.height;) {
      const limit = Math.min(canvas.height, start + maxPixels);
      let end = limit;
      if (limit < canvas.height) {
        const safe = pixelBreaks.filter(value => value > start + Math.max(1, Math.floor(maxPixels * .15)) && value <= limit).at(-1);
        if (safe != null) end = safe;
      }
      ranges.push({ start, end });
      start = end;
    }

    const formatFor = (range: { start: number; end: number }): [number, number] =>
      [pageWidth, thermalWidth ? Math.max(pageWidth, (range.end - range.start) * mmPerPixel + margin * 2) : pageHeight];
    const orientation = landscape ? 'landscape' : 'portrait';
    const pdf = new jsPDF({ orientation, unit: 'mm', format: formatFor(ranges[0]), compress: true });
    pdf.setProperties({ title: filename });
    const pageCanvas = document.createElement('canvas');
    try {
      for (const [index, range] of ranges.entries()) {
        if (index) pdf.addPage(formatFor(range), orientation);
        pageCanvas.width = canvas.width;
        pageCanvas.height = range.end - range.start;
        const ctx = pageCanvas.getContext('2d');
        if (!ctx) throw new Error('No se pudo crear la página PDF');
        ctx.drawImage(canvas, 0, range.start, canvas.width, pageCanvas.height, 0, 0, canvas.width, pageCanvas.height);
        pdf.addImage(pageCanvas, 'PNG', margin, margin, contentWidth, pageCanvas.height * mmPerPixel, undefined, 'FAST');
      }
      downloadBlob(pdf.output('blob'), filename, 'pdf');
    } finally {
      pageCanvas.width = pageCanvas.height = 0;
    }
  } finally {
    canvas.width = canvas.height = 0;
  }
}

import type { LocalImage } from './Studio';

async function rasterize(image: LocalImage, limit: number) {
  const img = new Image();
  img.src = image.src;
  await img.decode();
  const scale = Math.min(
    1,
    limit / Math.max(img.naturalWidth, img.naturalHeight),
  );
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('No se pudo procesar la imagen.');
  context.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

export async function extractPalette(image: LocalImage): Promise<string[]> {
  const { canvas, context } = await rasterize(image, 100);
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const bins = new Map<
    number,
    { count: number; r: number; g: number; b: number }
  >();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 160) continue;
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const key = (r >> 5) * 64 + (g >> 5) * 8 + (b >> 5);
    const entry = bins.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    entry.count++;
    entry.r += r;
    entry.g += g;
    entry.b += b;
    bins.set(key, entry);
  }
  return [...bins.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 5)
    .map(
      ({ count, r, g, b }) =>
        '#' +
        [r, g, b]
          .map((v) =>
            Math.round(v / count)
              .toString(16)
              .padStart(2, '0'),
          )
          .join('')
          .toUpperCase(),
    );
}

/** Remove only pixels connected to the border and similar to the corner color. */
export async function removeFlatBackground(
  image: LocalImage,
  tolerance = 38,
): Promise<LocalImage> {
  const { canvas, context } = await rasterize(image, 2048);
  const { width, height } = canvas;
  const pixels = context.getImageData(0, 0, width, height);
  const { data } = pixels;
  const [r, g, b] = [data[0], data[1], data[2]];
  if (data[3] < 16) throw new Error('La esquina ya es transparente.');
  const queue = new Int32Array(width * height);
  const seen = new Uint8Array(width * height);
  let head = 0,
    tail = 0,
    removed = 0;
  const enqueue = (index: number) => {
    if (seen[index]) return;
    seen[index] = 1;
    const i = index * 4;
    if (
      Math.hypot(data[i] - r, data[i + 1] - g, data[i + 2] - b) <= tolerance
    ) {
      queue[tail++] = index;
    }
  };
  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }
  while (head < tail) {
    const index = queue[head++];
    data[index * 4 + 3] = 0;
    removed++;
    const x = index % width;
    if (x > 0) enqueue(index - 1);
    if (x < width - 1) enqueue(index + 1);
    if (index >= width) enqueue(index - width);
    if (index < (height - 1) * width) enqueue(index + width);
  }
  if (removed > width * height * 0.96)
    throw new Error('El fondo y el logo no se distinguen suficientemente.');
  context.putImageData(pixels, 0, 0);
  return {
    src: canvas.toDataURL('image/png'),
    name: image.name,
    width,
    height,
  };
}

export async function printBrandSheet(
  grid: HTMLElement,
  logo: LocalImage,
  palette: string[],
) {
  const page = window.open('', '_blank', 'width=900,height=800');
  if (!page)
    throw new Error('Permite abrir una ventana para imprimir la presentación.');
  const doc = page.document;
  doc.title = 'Presentación de marca';
  const style = doc.createElement('style');
  style.textContent = `
    *{box-sizing:border-box} body{font-family:Arial,sans-serif;margin:24px;color:#17202f}
    header{display:flex;align-items:center;gap:16px;border-bottom:1px solid #ddd;padding-bottom:16px;margin-bottom:16px}
    header img{width:90px;height:70px;object-fit:contain} h1{font-size:24px;margin:0}
    p{font-size:12px;color:#45505e} .palette{display:flex;gap:8px;flex-wrap:wrap}
    .swatch{padding:8px;border:1px solid #ccc;border-radius:4px;font-size:11px}
    .pcs-mockup-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
    .pcs-mockup-grid>div{border:1px solid #ddd;border-radius:8px;overflow:hidden;text-align:center;break-inside:avoid}
    .pcs-mockup-grid strong{display:block;padding:8px;font-size:12px}
    .pcs-mockup{position:relative;overflow:hidden;isolation:isolate;background:#f4f4f4}
    .pcs-base{display:block;width:100%;height:100%;object-fit:fill}
    .pcs-artwork,.pcs-placement{position:absolute;inset:0;pointer-events:none;overflow:hidden}
    .pcs-placement img{position:absolute;height:auto;max-width:none}
    .pcs-mockup[data-tone="dark"] .pcs-base{filter:brightness(.42) contrast(1.12)}
    .pcs-mockup[data-tone="dark"] .pcs-placement img{filter:brightness(0) invert(1)}
    button{padding:10px 16px;border:0;background:#23304a;color:white;border-radius:6px;margin-bottom:16px;cursor:pointer}
    @media print{button{display:none} body{margin:0;print-color-adjust:exact;-webkit-print-color-adjust:exact} @page{size:A4;margin:12mm}}
    @media(max-width:500px){.pcs-mockup-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
  `;
  doc.head.append(style);
  const header = doc.createElement('header');
  const brand = doc.createElement('img');
  brand.src = logo.src;
  brand.alt = 'Logo';
  const title = doc.createElement('div');
  const h1 = doc.createElement('h1');
  h1.textContent = 'Tu marca en todo';
  const caption = doc.createElement('p');
  caption.textContent = 'Propuesta visual referencial · ' + logo.name;
  const colors = doc.createElement('div');
  colors.className = 'palette';
  palette.forEach((color) => {
    const chip = doc.createElement('span');
    chip.className = 'swatch';
    chip.style.borderLeft = '12px solid ' + color;
    chip.textContent = color;
    colors.append(chip);
  });
  title.append(h1, caption, colors);
  header.append(brand, title);
  const print = doc.createElement('button');
  print.type = 'button';
  print.textContent = 'Imprimir / guardar PDF';
  print.onclick = () => page.print();
  const sheet = doc.importNode(grid, true);
  sheet.querySelectorAll('button').forEach((button) => button.remove());
  const sourceImages = [...grid.querySelectorAll('img')];
  sheet.querySelectorAll('img').forEach((img, index) => {
    img.loading = 'eager';
    img.src = sourceImages[index].src;
  });
  doc.body.append(print, header, sheet);
  const note = doc.createElement('p');
  note.textContent =
    'Simulaciones en vista frontal. Confirma materiales, colores y especificaciones con el equipo comercial.';
  doc.body.append(note);
}

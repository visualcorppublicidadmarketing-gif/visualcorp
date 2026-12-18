import { useState } from 'react';
import { ChevronDown, Download, FileText, Ruler } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { Good } from './domain';
import { goods } from './domain';
import './templates.css';

type Format = {
  slug: string;
  name: string;
  w: number;
  h: number;
  sku?: string;
  circle?: boolean;
  note?: string;
};
const formats: Format[] = [
  { slug: 'tarjetas', name: 'Tarjeta de presentación', w: 90, h: 50 },
  { slug: 'volantes-a5', name: 'Volante A5', w: 148, h: 210 },
  { slug: 'volantes-a6', name: 'Volante A6', w: 105, h: 148 },
  {
    slug: 'dipticos',
    name: 'Díptico abierto',
    w: 297,
    h: 210,
    note: 'Confirma el sentido del pliegue.',
  },
  {
    slug: 'tripticos',
    name: 'Tríptico abierto',
    w: 290,
    h: 210,
    note: 'Confirma el ancho de los paneles según el plegado.',
  },
  {
    slug: 'roll-up',
    sku: 'PI001',
    name: 'Roll up 80',
    w: 800,
    h: 2000,
    note: 'Confirma el área adicional para la base.',
  },
  {
    slug: 'roll-up',
    sku: 'PI005',
    name: 'Roll up 120',
    w: 1200,
    h: 2000,
    note: 'Confirma el área adicional para la base.',
  },
  {
    slug: 'roll-up',
    sku: 'PI006',
    name: 'Roll up 200',
    w: 2000,
    h: 2000,
    note: 'Confirma el área adicional para la base.',
  },
  {
    slug: 'banner-x',
    name: 'Banner X',
    w: 600,
    h: 1600,
    note: 'Confirma el área de ojales.',
  },
  {
    slug: 'camisetas',
    name: 'Estampado A3',
    w: 297,
    h: 420,
    note: 'Formato de estampado de la camiseta DTF, confirma ubicación.',
  },
  {
    slug: 'pines',
    name: 'Pin redondo (referencia visible)',
    w: 58,
    h: 58,
    circle: true,
    note: 'La plantilla de troquel y su margen deben confirmarse.',
  },
];
const units = ['SVG', 'PNG', 'PDF'] as const;
type ExportFormat = (typeof units)[number];
const decimal = (n: number) =>
  n.toLocaleString('es-EC', { maximumFractionDigits: 2 });
function download(blob: Blob, name: string) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function templateSvg(w: number, h: number, b: number, circle: boolean) {
  const width = w + 2 * b,
    height = h + 2 * b;
  const stroke = Math.min(w, h) / 300;
  const trim = circle
    ? `<circle cx="${width / 2}" cy="${height / 2}" r="${w / 2 - stroke / 2}"/>`
    : `<rect x="${b + stroke / 2}" y="${b + stroke / 2}" width="${w - stroke}" height="${h - stroke}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}"><title>Referencia de arte ${w} x ${h} mm</title><desc>Contorno de medida nominal. Sangrado solicitado: ${b} mm. Confirmar con produccion.</desc><rect width="100%" height="100%" fill="#fff"/><g fill="none" stroke="#a20966" stroke-width="${stroke}">${trim}</g></svg>`;
}
async function exportTemplate(
  format: ExportFormat,
  w: number,
  h: number,
  b: number,
  circle: boolean,
  name: string,
) {
  const svg = templateSvg(w, h, b, circle);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  if (format === 'SVG') {
    download(blob, `${name}.svg`);
    return;
  }
  if (format === 'PDF') {
    const { jsPDF } = await import('jspdf');
    const width = w + 2 * b,
      height = h + 2 * b;
    const doc = new jsPDF({
      unit: 'mm',
      format: [width, height],
      orientation: width > height ? 'landscape' : 'portrait',
      precision: 6,
    });
    const stroke = Math.min(w, h) / 300;
    doc.setDrawColor('#a20966');
    doc.setLineWidth(stroke);
    if (circle) doc.circle(width / 2, height / 2, w / 2 - stroke / 2);
    else doc.rect(b + stroke / 2, b + stroke / 2, w - stroke, h - stroke);
    doc.setProperties({
      title: `Referencia ${w} x ${h} mm`,
      subject: 'Confirmar con produccion antes de imprimir',
    });
    doc.save(`${name}.pdf`);
    return;
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    const width = w + 2 * b,
      height = h + 2 * b;
    const factor = Math.min(
      96 / 25.4,
      8192 / Math.max(width, height),
      Math.sqrt(24_000_000 / (width * height)),
    );
    canvas.width = Math.max(1, Math.round(width * factor));
    canvas.height = Math.max(1, Math.round(height * factor));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('No se pudo preparar la imagen.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    if (!png) throw new Error('No se pudo crear el PNG.');
    download(png, `${name}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function TemplateEditor({
  options,
  initial,
}: {
  options: Format[];
  initial?: Format;
}) {
  const [selection, select] = useState(initial ? options.indexOf(initial) : -1);
  const [customW, setW] = useState('');
  const [customH, setH] = useState('');
  const [bleed, setBleed] = useState('0');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const option = options[selection];
  const w = option ? option.w : Number(customW),
    h = option ? option.h : Number(customH),
    b = Number(bleed);
  const valid =
    Number.isFinite(w + h + b) &&
    w >= 1 &&
    h >= 1 &&
    w <= 3000 &&
    h <= 3000 &&
    b >= 0 &&
    b <= 100;
  const circle = Boolean(option?.circle);
  const previewWidth = valid
    ? Math.min(300, (208 * (w + 2 * b)) / (h + 2 * b))
    : 0;
  const previewHeight = valid ? (previewWidth * (h + 2 * b)) / (w + 2 * b) : 0;
  async function save(format: ExportFormat) {
    if (!valid || busy) return;
    setBusy(true);
    setMessage('');
    try {
      await exportTemplate(
        format,
        w,
        h,
        b,
        circle,
        `visualcorp-${option?.slug || 'medida'}-${w}x${h}mm`,
      );
      setMessage('Archivo preparado para descarga.');
    } catch {
      setMessage('No se pudo preparar el archivo. Intenta otro formato.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="pc-template-editor">
      <div
        className="pc-template-preview"
        aria-label={
          valid
            ? `Formato ${decimal(w)} por ${decimal(h)} milímetros`
            : 'Selecciona o escribe una medida'
        }
      >
        {valid ? (
          <svg
            viewBox={`0 0 ${w + 2 * b} ${h + 2 * b}`}
            width={previewWidth}
            height={previewHeight}
            className="pc-template-sheet"
            aria-hidden="true"
          >
            <rect width={w + 2 * b} height={h + 2 * b} fill="white" />
            {circle ? (
              <circle
                cx={b + w / 2}
                cy={b + h / 2}
                r={w / 2}
                fill="none"
                stroke="#a20966"
                vectorEffect="non-scaling-stroke"
              />
            ) : (
              <rect
                x={b}
                y={b}
                width={w}
                height={h}
                fill="none"
                stroke="#a20966"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        ) : (
          <Ruler size={38} />
        )}
        <small>
          {valid ? `${decimal(w)} × ${decimal(h)} mm` : 'Medida nominal'}
        </small>
      </div>
      <div className="pc-template-controls">
        {valid && (
          <strong className="pc-paper-size">
            Archivo con sangrado · {decimal(w + 2 * b)} × {decimal(h + 2 * b)}{' '}
            mm
          </strong>
        )}
        <label>
          Formato
          <select
            value={selection}
            onChange={(e) => select(Number(e.target.value))}
          >
            <option value={-1}>Medida personalizada</option>
            {options.map((item, index) => (
              <option key={item.name} value={index}>
                {item.name} · {item.w} × {item.h} mm
              </option>
            ))}
          </select>
        </label>
        {!option && (
          <div className="pc-template-dimensions">
            <label>
              Ancho (mm)
              <input
                type="number"
                min="1"
                max="3000"
                step="any"
                value={customW}
                onChange={(e) => setW(e.target.value)}
              />
            </label>
            <label>
              Alto (mm)
              <input
                type="number"
                min="1"
                max="3000"
                step="any"
                value={customH}
                onChange={(e) => setH(e.target.value)}
              />
            </label>
          </div>
        )}
        <label>
          Sangrado por lado (mm)
          <input
            type="number"
            min="0"
            max="100"
            step="any"
            value={bleed}
            onChange={(e) => setBleed(e.target.value)}
          />
        </label>
        <small>
          {option?.note ||
            'Confirma en producción los márgenes, corte y acabados.'}{' '}
          El sangrado lo defines según la indicación del equipo. La línea
          magenta marca el formato nominal.
        </small>
        <div className="pc-template-actions">
          {units.map((format) => (
            <button
              key={format}
              type="button"
              onClick={() => void save(format)}
              disabled={!valid || busy}
            >
              <Download size={16} /> {format}
            </button>
          ))}
        </div>
        <small>
          SVG y PDF vectoriales a escala real. PNG es una referencia visual de
          hasta 96 ppp, con reducción en formatos grandes. Retira las guías
          antes de imprimir.
        </small>
        <small role="status">{message}</small>
      </div>
    </div>
  );
}
export function ProductTemplate({ good, sku }: { good: Good; sku?: string }) {
  const options = formats.filter((format) => format.slug === good.slug);
  const initial = options.find((format) => format.sku === sku) || options[0];
  return (
    <details className="pc-template-details">
      <summary>
        <FileText size={18} /> Descargar plantilla de referencia{' '}
        <ChevronDown size={18} />
      </summary>
      <TemplateEditor
        key={sku || good.slug}
        options={options}
        initial={initial}
      />
    </details>
  );
}
export function TemplatesLibrary() {
  return (
    <section className="pc-template-library" id="plantillas">
      <div className="pc-template-heading">
        <div>
          <span className="pc-tag">Preparación de archivos</span>
          <h2>Biblioteca de plantillas</h2>
          <p>
            Empieza con un tamaño documentado o introduce las medidas
            confirmadas de tu proyecto.
          </p>
        </div>
      </div>
      <TemplateEditor options={formats} initial={formats[0]} />
      <div className="pc-template-links">
        {[...new Set(formats.map((f) => f.slug))].map((slug) => (
          <Link key={slug} to={`/productos/${slug}`}>
            {goods.find((g) => g.slug === slug)?.name}
          </Link>
        ))}
      </div>
    </section>
  );
}

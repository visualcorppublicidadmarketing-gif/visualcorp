import { useEffect, useRef, useState } from 'react';

const fonts = {
  sans: 'Arial, sans-serif',
  serif: 'Georgia, serif',
  mono: 'Consolas, monospace',
} as const;

export function ParametricTextPanel({ onPlace }: { onPlace: (file: File) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState('');
  const [color, setColor] = useState('#ffffff');
  const [font, setFont] = useState<keyof typeof fonts>('sans');
  const [bold, setBold] = useState(true);
  const [alignment, setAlignment] = useState<'left' | 'center' | 'right'>('center');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const content = text.trim();
  const red = Number.parseInt(color.slice(1, 3), 16);
  const green = Number.parseInt(color.slice(3, 5), 16);
  const blue = Number.parseInt(color.slice(5, 7), 16);
  const previewBackground = 0.299 * red + 0.587 * green + 0.114 * blue > 140 ? '#20212a' : '#f0eef4';

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context || !content) return;

    const fontSize = 64;
    const specification = `${bold ? 700 : 400} ${fontSize}px ${fonts[font]}`;
    context.font = specification;
    const lines = content.split(/\r?\n/).map((line) => {
      const metrics = context.measureText(line);
      const left = Math.max(0, metrics.actualBoundingBoxLeft);
      return {
        line,
        left,
        width: left + Math.max(metrics.width, metrics.actualBoundingBoxRight),
        ascent: metrics.actualBoundingBoxAscent,
        descent: metrics.actualBoundingBoxDescent,
      };
    });

    const padding = 12;
    const ascent = Math.max(fontSize, ...lines.map((line) => line.ascent));
    const descent = Math.max(fontSize / 4, ...lines.map((line) => line.descent));
    const lineHeight = ascent + descent;
    const widest = Math.max(...lines.map((line) => line.width));
    const baseWidth = widest + padding * 2;
    const baseHeight = lines.length * lineHeight + padding * 2;
    const width = Math.max(baseWidth, baseHeight / 18);
    const height = Math.max(baseHeight, baseWidth / 18);
    const scale = Math.min(2, 512 / Math.max(width, height));
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    context.scale(scale, scale);
    context.font = specification;
    context.fillStyle = color;
    context.textAlign = 'left';
    context.textBaseline = 'alphabetic';

    lines.forEach((line, index) => {
      const available = widest - line.width;
      const offset = alignment === 'center' ? available / 2 : alignment === 'right' ? available : 0;
      const x = (width - widest) / 2 + offset + line.left;
      const y = (height - baseHeight) / 2 + padding + ascent + index * lineHeight;
      context.fillText(line.line, x, y);
    });
  }, [content, color, font, bold, alignment]);

  function place() {
    const canvas = canvasRef.current;
    if (!canvas || saving || !content) return;
    setSaving(true);
    setError('');
    canvas.toBlob((blob) => {
      setSaving(false);
      if (!blob) {
        setError('No se pudo preparar el texto. Intenta de nuevo.');
        return;
      }
      const name = content.replace(/[\s<>:"/\\|?*]+/g, ' ').trim().slice(0, 42);
      onPlace(new File([blob], `Texto - ${name || 'Cara'}.png`, { type: 'image/png' }));
    }, 'image/png');
  }

  return <section className="parametric-solids__field-group" aria-label="Texto sobre una cara">
    <label className="parametric-solids__field">
      <span>Contenido</span>
      <textarea rows={3} maxLength={120} value={text} disabled={saving}
        style={{
          width: '100%', minWidth: 0, resize: 'vertical', boxSizing: 'border-box',
          padding: 8, border: '1px solid var(--vc-line, #d6cfdf)', borderRadius: 8,
          background: 'var(--vc-surface-soft, #f7f5f9)', color: 'inherit', font: 'inherit',
        }}
        onChange={(event) => setText(event.target.value)} placeholder="Escribe el texto" />
    </label>
    <div className="parametric-solids__field-grid">
      <label className="parametric-solids__field">
        <span>Tipografía</span>
        <select value={font} disabled={saving} onChange={(event) => setFont(event.target.value as keyof typeof fonts)}>
          <option value="sans">Palo seco</option><option value="serif">Con serifa</option><option value="mono">Monoespaciada</option>
        </select>
      </label>
      <label className="parametric-solids__field">
        <span>Alineación</span>
        <select value={alignment} disabled={saving} onChange={(event) => setAlignment(event.target.value as typeof alignment)}>
          <option value="left">Izquierda</option><option value="center">Centro</option><option value="right">Derecha</option>
        </select>
      </label>
      <label className="parametric-solids__field parametric-solids__color-field">
        <span>Color</span>
        <input type="color" value={color} disabled={saving} onChange={(event) => setColor(event.target.value)} />
      </label>
      <label className="parametric-solids__field">
        <span>Peso</span>
        <select value={bold ? 'bold' : 'regular'} disabled={saving} onChange={(event) => setBold(event.target.value === 'bold')}>
          <option value="regular">Normal</option><option value="bold">Negrita</option>
        </select>
      </label>
    </div>
    <canvas ref={canvasRef} hidden={!content} role="img" aria-label={`Vista previa del texto: ${content}`}
      style={{ maxWidth: '100%', maxHeight: 130, display: content ? 'block' : 'none', objectFit: 'contain', background: previewBackground, borderRadius: 8 }} />
    <button type="button" className="parametric-solids__add-point" disabled={!content || saving} onClick={place}>
      {saving ? 'Preparando texto…' : 'Colocar sobre una cara'}
    </button>
    <small className="parametric-solids__helper">Elige la cara en el visor. Ajusta el tamaño desde el panel de diseño.</small>
    {error && <p role="alert">{error}</p>}
  </section>;
}

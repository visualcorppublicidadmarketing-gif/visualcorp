import { plaqueLayout, plaqueOutline, PLAQUE_VIEW_HEIGHT, PLAQUE_VIEW_WIDTH, type PlaqueShape } from './qrPlaqueLayout';

export type PlaqueVectorItem = { svg: string; label: string };
export type PlaqueVectorOptions = { widthMm: number; heightMm: number; baseWidthMm: number; baseDepthMm: number; shape: PlaqueShape; finish: string; title: string; surfaceColor?: string; textStyle?: 'printed' | 'engraved'; slotLengthMm?: number; slotWidthMm?: number; items: PlaqueVectorItem[] };
const NS = 'http://www.w3.org/2000/svg';
const allowedTags = new Set(['svg', 'defs', 'linearGradient', 'stop', 'rect', 'circle', 'image']);
const allowedAttributes = new Set(['viewBox', 'shape-rendering', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'fill', 'gradientUnits', 'offset', 'stop-color', 'preserveAspectRatio', 'id', 'href']);
const numeric = /^(?:-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)(?:%)?$/i;
const color = /^(?:#[0-9a-f]{3,8}|none|white|black)$/i;

function safeQrSvg(uri: string, index: number, doc: XMLDocument): SVGSVGElement {
  const prefix = 'data:image/svg+xml;charset=utf-8,';
  if (!uri.startsWith(prefix) || uri.length > 700000) throw new Error('Uno de los QR no tiene un formato compatible.');
  let source: string;
  try { source = decodeURIComponent(uri.slice(prefix.length)); } catch { throw new Error('Uno de los QR está dañado.'); }
  const parsed = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = parsed.documentElement;
  if (root.localName !== 'svg' || parsed.querySelector('parsererror')) throw new Error('Uno de los QR no es un SVG válido.');
  const viewBox = root.getAttribute('viewBox');
  if (!viewBox || !/^0\s+0\s+\d+(?:\.\d+)?\s+\d+(?:\.\d+)?$/.test(viewBox)) throw new Error('No se pudo leer el tamaño de un QR.');
  const ids = new Map<string, string>();
  for (const element of Array.from(root.querySelectorAll('[id]'))) {
    const id = element.getAttribute('id') || '';
    if (!/^[\w-]+$/.test(id) || ids.has(id)) throw new Error('El QR contiene identificadores no compatibles.');
    ids.set(id, `qr${index}-${id}`);
  }
  function copy(element: Element): Element {
    if (element.namespaceURI !== NS || !allowedTags.has(element.localName)) throw new Error('El QR contiene elementos no compatibles.');
    const target = doc.createElementNS(NS, element.localName);
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name === 'xmlns' || (element === root && ['width','height'].includes(attribute.name))) continue;
      if (!allowedAttributes.has(attribute.name)) throw new Error('El QR contiene atributos no compatibles.');
      let value = attribute.value;
      if (attribute.name === 'id') value = ids.get(value) || '';
      else if (attribute.name === 'fill') {
        const ref = /^url\(#([\w-]+)\)$/.exec(value);
        if (ref) { const id = ids.get(ref[1]); if (!id) throw new Error('El degradado del QR no es válido.'); value = `url(#${id})`; }
        else if (!color.test(value)) throw new Error('El color del QR no es compatible.');
      } else if (attribute.name === 'stop-color') { if (!color.test(value)) throw new Error('El color del QR no es compatible.'); }
      else if (attribute.name === 'href') { if (!/^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/=]+$/i.test(value)) throw new Error('El logo del QR debe estar incrustado.'); }
      else if (['viewBox', 'shape-rendering', 'gradientUnits', 'preserveAspectRatio'].includes(attribute.name)) {
        if (attribute.name === 'shape-rendering' && value !== 'crispEdges') throw new Error('QR no compatible.');
        if (attribute.name === 'gradientUnits' && value !== 'userSpaceOnUse') throw new Error('QR no compatible.');
        if (attribute.name === 'preserveAspectRatio' && value !== 'xMidYMid meet') throw new Error('QR no compatible.');
      } else if (!numeric.test(value)) throw new Error('El QR contiene medidas no compatibles.');
      target.setAttribute(attribute.name, value);
    }
    for (const child of Array.from(element.children)) target.appendChild(copy(child));
    return target;
  }
  return copy(root) as SVGSVGElement;
}

export function buildPlaqueProductionSvg(options: PlaqueVectorOptions): string {
  const { widthMm: w, heightMm: h, baseWidthMm: bw, baseDepthMm: bd, shape, finish, title, items } = options;
  if (![w, h, bw, bd].every(n => Number.isFinite(n) && n >= 10 && n <= 5000) || !items.length || items.length > 4) throw new Error('Completa medidas válidas y añade al menos un QR.');
  const { slotLengthMm, slotWidthMm } = options;
  if ((slotLengthMm !== undefined || slotWidthMm !== undefined) && (!slotLengthMm || !slotWidthMm || !Number.isFinite(slotLengthMm) || !Number.isFinite(slotWidthMm) || slotLengthMm >= bw || slotWidthMm >= bd || slotLengthMm > w || slotLengthMm < 1 || slotWidthMm < 0.1)) throw new Error('Revisa la ranura: debe caber en la base y no superar el ancho del frente.');
  const sheetW = Math.max(w, bw), gap = 10, sheetH = h + gap + bd;
  const doc = document.implementation.createDocument(NS, 'svg', null);
  const root = doc.documentElement;
  root.setAttribute('xmlns', NS); root.setAttribute('width', `${sheetW}mm`); root.setAttribute('height', `${sheetH}mm`); root.setAttribute('viewBox', `0 0 ${sheetW} ${sheetH}`);
  const description = doc.createElementNS(NS, 'desc'); description.textContent = `Frente ${w} x ${h} mm; base ${bw} x ${bd} mm. Contornos nominales sin compensación de corte; ranura opcional según medidas introducidas. Revisar espesor, tolerancias y muestra física antes de fabricar.`; root.appendChild(description);
  const face = doc.createElementNS(NS, 'svg'); face.setAttribute('id', 'frente'); face.setAttribute('x', '0'); face.setAttribute('y', '0'); face.setAttribute('width', String(w)); face.setAttribute('height', String(h)); face.setAttribute('viewBox', `0 0 ${PLAQUE_VIEW_WIDTH} ${PLAQUE_VIEW_HEIGHT}`); face.setAttribute('preserveAspectRatio', 'none'); root.appendChild(face);
  if (options.surfaceColor && /^#[0-9a-f]{6}$/i.test(options.surfaceColor)) { const background = doc.createElementNS(NS, 'path'); background.setAttribute('id', 'fondo-impreso'); background.setAttribute('d', plaqueOutline(shape)); background.setAttribute('fill', options.surfaceColor); face.appendChild(background); }
  const art = doc.createElementNS(NS, 'g'); art.setAttribute('id', 'arte-editable'); face.appendChild(art);
  const textColor = options.textStyle === 'engraved' ? '#788991' : finish === 'dark' || finish === 'cintra-black' ? '#ffffff' : '#17202b';
  const measure = document.createElement('canvas').getContext('2d');
  const addText = (value: string, x: number, y: number, size: number, id: string, maxWidth: number) => { const text = doc.createElementNS(NS, 'text'); text.setAttribute('id', id); text.setAttribute('x', String(x)); text.setAttribute('y', String(y)); text.setAttribute('text-anchor', 'middle'); text.setAttribute('dominant-baseline', 'middle'); text.setAttribute('font-family', 'sans-serif'); text.setAttribute('font-size', String(size)); text.setAttribute('font-weight', 'bold'); text.setAttribute('fill', textColor); if (measure) { measure.font = `bold ${size}px sans-serif`; if (measure.measureText(value).width > maxWidth) { text.setAttribute('textLength', String(maxWidth)); text.setAttribute('lengthAdjust', 'spacingAndGlyphs'); } } text.textContent = value; art.appendChild(text); };
  addText(title || 'ESCANEA AQUÍ', 512, shape === 'oval' ? 260 : shape === 'arched' || shape === 'asymmetric' ? 210 : 120, 64, 'titulo', shape === 'oval' ? 600 : 760);
  const layouts = plaqueLayout(shape, items.length, w, h);
  items.forEach((item, i) => { const position = layouts[i]; const nested = safeQrSvg(item.svg, i + 1, doc); nested.setAttribute('id', `qr-${i + 1}`); nested.setAttribute('x', String(position.x)); nested.setAttribute('y', String(position.y)); nested.setAttribute('width', String(position.width)); nested.setAttribute('height', String(position.height)); nested.setAttribute('preserveAspectRatio', 'none'); art.appendChild(nested); addText(item.label, position.labelX, position.labelY, 38, `etiqueta-${i + 1}`, items.length === 1 ? 700 : 390); });
  const cut = doc.createElementNS(NS, 'path'); cut.setAttribute('id', 'contorno-frente'); cut.setAttribute('d', plaqueOutline(shape)); cut.setAttribute('fill', 'none'); cut.setAttribute('stroke', '#ed008c'); cut.setAttribute('stroke-width', '1'); cut.setAttribute('vector-effect', 'non-scaling-stroke'); face.appendChild(cut);
  const base = doc.createElementNS(NS, 'rect'); base.setAttribute('id', 'contorno-base-sin-encastre'); base.setAttribute('x', '0'); base.setAttribute('y', String(h + gap)); base.setAttribute('width', String(bw)); base.setAttribute('height', String(bd)); base.setAttribute('fill', 'none'); base.setAttribute('stroke', '#ed008c'); base.setAttribute('stroke-width', '0.1'); root.appendChild(base);
  if (slotLengthMm !== undefined && slotWidthMm !== undefined) {
    const slot = doc.createElementNS(NS, 'rect'); slot.setAttribute('id', 'ranura-base'); slot.setAttribute('x', String((bw - slotLengthMm) / 2)); slot.setAttribute('y', String(h + gap + (bd - slotWidthMm) / 2)); slot.setAttribute('width', String(slotLengthMm)); slot.setAttribute('height', String(slotWidthMm)); slot.setAttribute('fill', 'none'); slot.setAttribute('stroke', '#ed008c'); slot.setAttribute('stroke-width', '0.1'); root.appendChild(slot);
  }
  return new XMLSerializer().serializeToString(doc);
}

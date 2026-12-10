export type PlaqueShape = 'rounded' | 'arched' | 'hexagonal' | 'straight' | 'cut' | 'oval' | 'asymmetric' | 'shield' | 'peak';
export const PLAQUE_VIEW_WIDTH = 1024;
export const PLAQUE_VIEW_HEIGHT = 1380;

/** Positions are shared by the 3D mockup and the dimensioned SVG. QR stays square in physical units. */
export function plaqueLayout(shape: PlaqueShape, count: number, widthMm: number, heightMm: number) {
  const columns = count === 1 ? 1 : 2;
  const nominal = shape === 'oval' ? (count === 1 ? 450 : 270) : count === 1 ? 570 : 350;
  const qrMm = Math.min(nominal / PLAQUE_VIEW_WIDTH * widthMm, nominal / PLAQUE_VIEW_HEIGHT * heightMm);
  const qrWidth = qrMm / widthMm * PLAQUE_VIEW_WIDTH;
  const qrHeight = qrMm / heightMm * PLAQUE_VIEW_HEIGHT;
  return Array.from({ length: count }, (_, i) => {
    const col = i % columns, row = Math.floor(i / columns);
    const centerX = columns === 1 ? 512 : (shape === 'oval' ? 335 + col * 354 : 305 + col * 414);
    const centerY = count === 1 ? 710 : (shape === 'oval' ? 500 + row * 390 : 435 + row * 475);
    return { x: centerX - qrWidth / 2, y: centerY - qrHeight / 2, width: qrWidth, height: qrHeight, labelX: centerX, labelY: centerY + qrHeight / 2 + 40, qrMm };
  });
}

export function plaqueOutline(shape: PlaqueShape) {
  switch (shape) {
    case 'shield': return 'M 0 0 H 1024 V 990 L 512 1380 L 0 990 Z';
    case 'peak': return 'M 0 310 L 512 0 L 1024 310 V 1380 H 0 Z';
    case 'oval': return 'M 512 0 A 512 690 0 1 1 512 1380 A 512 690 0 1 1 512 0 Z';
    case 'straight': return 'M 0 0 H 1024 V 1380 H 0 Z';
    case 'cut': return 'M 110 0 H 914 L 1024 110 V 1270 L 914 1380 H 110 L 0 1270 V 110 Z';
    case 'hexagonal': return 'M 133.4 0 H 890.6 L 1024 303.6 V 1076.4 L 890.6 1380 H 133.4 L 0 1076.4 V 303.6 Z';
    case 'arched': return 'M 81 1380 H 943 Q 1024 1380 1024 1299 V 511.5 Q 1024 0 512 0 Q 0 0 0 511.5 V 1299 Q 0 1380 81 1380 Z';
    case 'asymmetric': return 'M 81 1380 H 943 Q 1024 1380 1024 1299 V 57.1 Q 1024 0 871.6 14.3 L 76.2 180.8 Q 0 199.9 0 285.5 V 1299 Q 0 1380 81 1380 Z';
    default: return 'M 81 0 H 943 Q 1024 0 1024 81 V 1299 Q 1024 1380 943 1380 H 81 Q 0 1380 0 1299 V 81 Q 0 0 81 0 Z';
  }
}

import { calculateQuotePrice, getQuoteBasis } from '../../lib/quotePricing.ts';
export { allowed } from './access.ts';
export type Product = ReturnType<
  typeof import('../../app/workspace').mapRemoteCatalogProduct
>;
export type Good = {
  slug: string;
  name: string;
  category: string;
  group: string;
  skus: string[];
  text: string;
  guide: string;
  photos: number[];
  real?: string;
  media?: string[];
  videos?: string[];
  featured?: boolean;
  collection?: string;
  specs?: string[];
  createdAt?: string;
};
export const goods: Good[] = [
  {
    slug: 'tarjetas',
    name: 'Tarjetas de presentación',
    category: 'Imprenta',
    group: 'Tarjetas',
    skus: ['PF004', 'PF008', 'SV170'],
    text: 'Elige brillo para resaltar el color, mate para reducir reflejos o UV selectivo para destacar el logotipo con contraste de brillo.',
    guide:
      '9 × 5 cm · Couché de 350 g. Brillante y mate a dos caras. UV selectivo a una cara. Confirma la medida final y señala las zonas de barniz en el arte.',
    photos: [0, 12, 11, 10],
    real: 'tarjeta-presentacion',
  },
  {
    slug: 'volantes-a5',
    name: 'Volantes A5',
    category: 'Imprenta',
    group: 'Volantes',
    skus: ['PF011', 'SV171'],
    text: 'Espacio para una promoción con foto, beneficios y datos de contacto. Usa el reverso para el mapa o el menú.',
    guide:
      'A5 · 14,8 × 21 cm. Couché de 115 g. Entrega una página por cada cara.',
    photos: [1, 13],
  },
  {
    slug: 'volantes-a6',
    name: 'Volantes A6',
    category: 'Imprenta',
    group: 'Volantes',
    skus: ['SV173', 'SV174'],
    text: 'Formato de bolsillo para cupones e invitaciones. Deja una llamada a la acción clara y prueba el QR al tamaño de impresión.',
    guide: 'A6 · 10,5 × 14,8 cm. Couché de 115 g. Elige una o dos caras.',
    photos: [2, 14],
  },
  {
    slug: 'lonas',
    name: 'Lonas premium',
    category: 'Gran formato',
    group: 'Lonas',
    skus: ['SV002', 'SV012'],
    text: 'El acabado mate reduce los reflejos bajo focos. El brillante aporta intensidad a fotografías y fondos de color.',
    guide:
      'Mide el espacio de extremo a extremo. Indica ancho y alto finales en cm. Confirma ojales y montaje por separado.',
    photos: [15, 3],
  },
  {
    slug: 'vinil',
    name: 'Vinil adhesivo',
    category: 'Gran formato',
    group: 'Adhesivos',
    skus: ['SV016', 'SV018', 'SV020', 'SV022'],
    text: 'Para vitrinas y superficies lisas. Compara el reflejo del acabado brillante con el mate o conserva zonas transparentes sobre vidrio.',
    guide:
      'Mide cada paño por separado en cm. Confirma la superficie y el sentido de lectura antes de instalar.',
    photos: [4, 16],
  },
  {
    slug: 'roll-up',
    name: 'Roll up',
    category: 'Gran formato',
    group: 'Exhibidores',
    skus: ['PI001', 'PI005', 'PI006'],
    text: 'Exhibidor retráctil para ferias y recepciones. Coloca la marca arriba y la información de contacto a la altura de lectura.',
    guide:
      'Formato estándar de 80 × 200 cm. Comprueba el ancho disponible y la plantilla de la base antes de preparar el arte.',
    photos: [17, 22, 23],
  },
  {
    slug: 'camisetas',
    name: 'Camisetas DTF',
    category: 'Textiles',
    group: 'Camisetas',
    skus: ['PF009'],
    text: 'Personaliza algodón con ilustraciones a color. Un archivo con fondo transparente permite dejar visible la tela entre trazos.',
    guide:
      'Estampado A3 · 29,7 × 42 cm. Tallas S a XL. Define el color y la ubicación del estampado.',
    photos: [6, 18],
  },
  {
    slug: 'gorras-malla',
    name: 'Gorras de malla',
    category: 'Textiles',
    group: 'Gorras',
    skus: ['PF002', 'PF006'],
    text: 'Frente personalizable y parte posterior de malla. La sublimación integra el color en la fibra compatible. El DTF transfiere el diseño a la superficie.',
    guide:
      'Indica color del frente y ancho del diseño en cm. Revisa la curvatura del panel.',
    photos: [19, 7],
    real: 'gorra-sublimada',
  },
  {
    slug: 'gorras-gabardina',
    name: 'Gorras de gabardina',
    category: 'Textiles',
    group: 'Gorras',
    skus: ['SV207', 'SV206'],
    text: 'El bordado aporta volumen al logotipo. Para ilustraciones con degradados, compara el resultado con la transferencia DTF.',
    guide:
      'Personalización frontal. Envía el logotipo y confirma ancho, alto y legibilidad de los detalles pequeños.',
    photos: [8, 20],
  },
  {
    slug: 'jarros',
    name: 'Jarros personalizados',
    category: 'Souvenirs',
    group: 'Jarros',
    skus: ['PF003'],
    text: 'Un recuerdo para regalar con fotos, nombres o ilustraciones. Comprueba cómo queda el diseño a cada lado del asa.',
    guide:
      'Jarro blanco sublimado de 11 oz. Confirma la plantilla de impresión y la orientación del asa.',
    photos: [9, 21],
    real: 'taza-personalizada',
  },

  {
    slug: 'dipticos',
    name: 'Dípticos A4',
    category: 'Imprenta',
    group: 'Folletos',
    skus: ['PF016'],
    text: 'Un pliegue central separa la portada de una doble página interior. Úsala para explicar un servicio con una imagen amplia.',
    guide:
      'A4 abierto · 29,7 × 21 cm en horizontal. Papel couché de 115 g impreso a dos caras.',
    photos: [26, 27],
  },
  {
    slug: 'tripticos',
    name: 'Trípticos',
    category: 'Imprenta',
    group: 'Folletos',
    skus: ['PF017'],
    text: 'Dos pliegues dividen el folleto en seis paneles. Cada sección puede responder una pregunta del cliente.',
    guide:
      '29 × 21 cm abierto. Papel couché de 115 g. Confirma el plegado antes de fijar el ancho de cada panel.',
    photos: [28, 29],
    real: 'triptico',
  },
  {
    slug: 'polos',
    name: 'Polos bordados',
    category: 'Textiles',
    group: 'Camisetas',
    skus: ['PF013'],
    text: 'El cuello y el bordado dan presencia al uniforme. Un símbolo compacto se distingue mejor que un texto largo sobre el pecho.',
    guide:
      'Tallas S a XL, con cuello y bolsillo. Define la ubicación del bordado y el reparto por talla.',
    photos: [34, 35],
    real: 'polo',
  },
  {
    slug: 'pines',
    name: 'Pines redondos',
    category: 'Souvenirs',
    group: 'Pines',
    skus: ['PF012'],
    text: 'Una insignia para identificar equipos, lanzar una colección o regalar en eventos. Elige una silueta fácil de reconocer.',
    guide:
      '58 mm de diámetro. Mantén la información importante alejada del borde curvo.',
    photos: [30, 31],
  },
  {
    slug: 'tomatodos',
    name: 'Tomatodos de aluminio',
    category: 'Souvenirs',
    group: 'Botellas',
    skus: ['PF010'],
    text: 'El fondo blanco permite usar ilustraciones a color. Prueba el logotipo centrado o un patrón que rodee la botella.',
    guide:
      'Capacidad de 500 ml. Confirma la plantilla de sublimación y el área útil del cuerpo cilíndrico.',
    photos: [32, 33],
  },
  {
    slug: 'banner-x',
    name: 'Banner X · Araña',
    category: 'Gran formato',
    group: 'Exhibidores',
    skus: ['PI002'],
    text: 'La lona se tensa desde las cuatro esquinas sobre un soporte en X. El roll up, en cambio, se enrolla dentro de su base.',
    guide:
      '60 × 160 cm · Lona premium. Deja libres las esquinas para los puntos de sujeción y comprueba el espacio detrás del soporte.',
    photos: [24, 25],
  },
];
// Both editions were released on the same date, in the order recorded in Git.
export const releases = new Map(
  goods.map((g, i) => [g.slug, { day: '2026-12-18', order: i }]),
);
export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/(\d)[.,](?=\d)/g, '$1,')
    .replace(/(\d)\s*[×x]\s*(?=\d)/g, '$1x')
    .replace(/(\d)\s*(cm|mm|ml|oz)\b/g, '$1 $2')
    .trim();
export function amount(
  g: Good,
  p: Product | undefined,
  n: number,
  w = 0,
  h = 0,
) {
  if (!p || !g.skus.includes(p.sku) || !Number.isSafeInteger(n) || n < 1)
    return null;
  const area = p.mode === 'area';
  if (area && !(w > 0 && h > 0 && Number.isFinite(w * h))) return null;
  const basis = getQuoteBasis(p, { quantity: n, area: (w * h) / 10000 });
  const tiers = p.tiers || [];
  if (tiers.length && basis < Math.min(...tiers.map((t) => t.min_qty)))
    return null;
  // Legacy press rows store a lot price without declaring a unit basis.
  if (
    ['SV170', 'SV171', 'SV173', 'SV174'].includes(p.sku) &&
    !p.customOptions?.quantity_pricing
  ) {
    const exact = tiers.find((t) => t.min_qty === n);
    return exact?.unit_price > 0 ? exact.unit_price : null;
  }
  if (p.priceBasis === 'total' && !tiers.some((t) => t.min_qty === basis))
    return null;
  return calculateQuotePrice(p, 'pvp', basis);
}
export function ranking(orders: string[][]) {
  const counts = goods.map((g) => ({
    g,
    n: orders.filter((order) => order.some((s) => g.skus.includes(s))).length,
  }));
  return counts
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.g);
}

/** Create a ficha for each currently published SKU not represented editorially. */
export function extendCatalogGoods(
  items: Good[],
  catalog: ReadonlyMap<string, Product>,
): Good[] {
  const represented = new Set(items.flatMap((item) => item.skus));
  const slugs = new Set(items.map((item) => item.slug));
  const result = [...items];
  for (const product of catalog.values()) {
    if (!product.published || !product.sku || represented.has(product.sku))
      continue;
    const skuSlug = product.sku.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    let slug = `ref-${skuSlug}`;
    for (let suffix = 2; slugs.has(slug); suffix++)
      slug = `ref-${skuSlug}-${suffix}`;
    slugs.add(slug);
    represented.add(product.sku);
    const details = product.customOptions?.standard_details || {};
    const images = (product.images || []) as string[];
    const media = [...new Set([product.image, ...images])].filter(
      (image): image is string =>
        typeof image === 'string' && /^(https:\/\/|\/[^/])/.test(image),
    );
    result.push({
      slug,
      name: product.name,
      category: product.family || 'General',
      group: product.productType || product.family || 'General',
      skus: [product.sku],
      text: product.description || 'Referencia del catálogo comercial.',
      guide:
        'Confirma formato, acabado y requisitos de producción con el equipo antes de preparar el arte final.',
      photos: [],
      media,
      specs: [
        typeof details.dimensions === 'string'
          ? details.dimensions
          : product.mode === 'area'
            ? 'A medida'
            : 'Consultar formato',
        typeof details.materials === 'string'
          ? details.materials
          : 'Consultar material',
        typeof details.personalization === 'string'
          ? details.personalization
          : product.unit,
      ],
    });
  }
  return result;
}

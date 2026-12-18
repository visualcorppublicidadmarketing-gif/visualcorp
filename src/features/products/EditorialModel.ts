import { goods, type Good } from './domain';

export type EditorialGood = Good & {
  media?: string[];
  videos?: string[];
  featured?: boolean;
  collection?: string;
  specs?: string[];
  createdAt?: string;
};

export type EditorialPayload = { version: 1; items: EditorialGood[] };
export type PrivatePayload = { version: 1; notes: Record<string, string> };
export const emptyEditorial: EditorialPayload = { version: 1, items: [] };
export const emptyPrivate: PrivatePayload = { version: 1, notes: {} };

export function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export function webMedia(value: string) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function imageMedia(value: string) {
  return (
    webMedia(value) ||
    /^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(value)
  );
}

export function editorialPayload(value: unknown): EditorialPayload {
  const payload = value as EditorialPayload;
  if (!payload || payload.version !== 1 || !Array.isArray(payload.items))
    throw new Error(
      'El archivo debe contener fichas editoriales en formato versión 1.',
    );
  const items = payload.items.map((item) => {
    if (
      !item ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      typeof item.slug !== 'string' ||
      slugify(item.slug) !== item.slug ||
      !item.slug ||
      !Array.isArray(item.skus) ||
      !item.skus.length ||
      !item.skus.every((s) => typeof s === 'string' && s.trim()) ||
      typeof item.category !== 'string' ||
      !item.category.trim() ||
      typeof item.group !== 'string' ||
      !item.group.trim() ||
      typeof item.text !== 'string' ||
      typeof item.guide !== 'string'
    )
      throw new Error(
        'Hay una ficha inválida o sin SKU, nombre, categoría o grupo.',
      );
    if (
      item.media &&
      (!Array.isArray(item.media) ||
        !item.media.every((v) => typeof v === 'string' && imageMedia(v)))
    )
      throw new Error(
        'Las fotografías deben ser enlaces HTTPS o imágenes admitidas.',
      );
    if (
      item.videos &&
      (!Array.isArray(item.videos) ||
        !item.videos.every((v) => typeof v === 'string' && webMedia(v)))
    )
      throw new Error('Los vídeos deben tener un enlace HTTPS.');
    const base = goods.find((g) => g.slug === item.slug);
    // Preserve only explicit editorial fields and the original built-in media of each base card.
    return {
      slug: item.slug,
      name: item.name.trim(),
      category: item.category.trim(),
      group: item.group.trim(),
      skus: [...new Set(item.skus.map((s) => s.trim()))],
      text: item.text.trim(),
      guide: item.guide.trim(),
      photos: base?.photos || [],
      real: base?.real,
      media: item.media || [],
      videos: item.videos || [],
      featured: item.featured === true,
      collection:
        typeof item.collection === 'string' ? item.collection.trim() : '',
      specs: Array.isArray(item.specs)
        ? item.specs
            .filter((s) => typeof s === 'string' && s.trim())
            .map((s) => s.trim())
        : [],
      createdAt:
        typeof item.createdAt === 'string' &&
        !Number.isNaN(Date.parse(item.createdAt))
          ? item.createdAt
          : undefined,
    };
  });
  if (new Set(items.map((item) => item.slug)).size !== items.length)
    throw new Error(
      'El archivo contiene identificadores de fichas duplicados.',
    );
  return { version: 1, items };
}

export function privatePayload(value: unknown): PrivatePayload {
  const payload = value as PrivatePayload;
  if (
    !payload ||
    payload.version !== 1 ||
    !payload.notes ||
    typeof payload.notes !== 'object'
  )
    throw new Error('Formato de notas internas no reconocido.');
  const notes = Object.fromEntries(
    Object.entries(payload.notes).filter(
      ([slug, note]) =>
        slug && slugify(slug) === slug && typeof note === 'string',
    ),
  );
  return { version: 1, notes };
}

export function mergeEditorial(changes: EditorialGood[]): EditorialGood[] {
  const replacements = new Map(changes.map((item) => [item.slug, item]));
  const base = new Set(goods.map((item) => item.slug));
  return [
    ...goods.map((item) => replacements.get(item.slug) || item),
    ...changes.filter((item) => !base.has(item.slug)),
  ];
}

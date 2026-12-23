import thumbnails from './posThumbnailMap.json';

// Only use generated previews for known local assets. External and custom
// images retain their original URLs.
export function getPOSThumbnail(src: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalized = base !== '/' && src.startsWith(base) ? '/' + src.slice(base.length) : src;
  const preview = (thumbnails as Record<string, string>)[normalized];
  return preview ? (base.endsWith('/') ? base.slice(0, -1) : base) + preview : src;
}

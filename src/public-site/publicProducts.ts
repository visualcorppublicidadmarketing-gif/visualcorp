import { catalogImagesForProduct } from '../data/catalogProductImages';
import { supabase, supabaseConfigured } from '../lib/supabaseClient';
import { consolidateStorefrontQuantityTiers, PUBLIC_CATALOG_SELECT_COLUMNS, normalizeStorefrontSearch, type StorefrontCatalogItem } from './storefrontCatalog';

export type CatalogProduct = StorefrontCatalogItem & {
  description: string;
  category_id: string | null;
  category: string | null;
  image: string | null;
  featured: boolean;
  sort_order: number;
  type?: string | null;
};

export const matchesSearch = (content: string, query: string) => {
  const haystack = normalizeStorefrontSearch(content);
  return normalizeStorefrontSearch(query.trim()).split(/\s+/).filter(Boolean).every((term) => haystack.includes(term));
};

export async function loadPublicProducts() {
  if (!supabase || !supabaseConfigured) throw new Error('Catálogo sin conexión');
  const { data: rows, error: productError } = await supabase.from('public_catalog_products')
    .select(PUBLIC_CATALOG_SELECT_COLUMNS)
    .eq('is_published', true).order('sort_order', { ascending: true });
  if (productError) throw productError;
  return consolidateStorefrontQuantityTiers((rows || []) as CatalogProduct[]).map((product) => {
    const images = catalogImagesForProduct({ id: product.id, name: product.name, family: product.category || '', image: product.image, images: product.images || [] });
    return { ...product, sku: product.sku?.trim() || undefined, images: images.length ? images : product.images || [], image: images[0] || product.image };
  });
}

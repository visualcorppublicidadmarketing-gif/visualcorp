import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, ClipboardPaste, Copy, EyeOff, FileText, Globe, ImagePlus, PackagePlus, Pencil, Plus, Save, Trash2, Upload, Workflow, X } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../auth/AuthProvider';
import { useWorkspace } from '../../app/workspace';
import { Dialog, useConfirm } from '../../components/ui/OperationalKit';
import { supabase } from '../../lib/supabaseClient';
import { findCatalogIdentityCollisions } from '../../public-site/storefrontCatalog';
import { CatalogProductBarcodePreview, CatalogProductCode, CatalogProductDetailDialog } from './CatalogProductDetailDialog';
import './standard-custom-products.css';

const BUCKET = 'catalog-product-images';
const AREAS = [{ code: 'ASE', name: 'Asesoría' }, { code: 'DIS', name: 'Diseño' }, { code: 'IMP', name: 'Impresión' }, { code: 'LAS', name: 'Corte láser' }, { code: 'TAL', name: 'Taller / instalación' }, { code: 'SUB', name: 'Sublimación' }, { code: 'NEO', name: 'Neones' }, { code: 'TRO', name: 'Troquelado' }];
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
type DraftImage = { id: string; src: string; file?: File };
type PriceTierDraft = { qty: string; price: string };
type ProductDraft = {
  id: string; updatedAt?: string; sku: string; name: string; category: string; description: string; calcType: 'unit' | 'm2';
  priceModel: 'fixed' | 'quantity'; price: string; priceTiers: PriceTierDraft[];
  materials: string; colors: string; dimensions: string; personalization: string;
  published: boolean; route: string; images: DraftImage[]; existingOptions: Record<string, any>; existingFeatures: string[];
};

const slugify = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const splitList = (value: string) => value.split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean);
const formatPrice = (value: number) => new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value || 0);
const normalizeSearchText = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');
type CommercialHealthFilter = 'all' | 'attention' | 'healthy';

function draftSignature(draft: ProductDraft) {
  return JSON.stringify({
    ...draft,
    images: draft.images.map(({ id, src, file }) => ({
      id,
      src,
      file: file ? { name: file.name, size: file.size, type: file.type, lastModified: file.lastModified } : null,
    })),
  });
}

async function compressedImage(file: File): Promise<File> {
  if (!IMAGE_TYPES.has(file.type)) throw new Error('Usa imágenes PNG, JPG o WebP.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d'); if (!context) throw new Error('No pude preparar la imagen.');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height); bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error('No pude comprimir la imagen.')), 'image/webp', 0.82));
  if (blob.size > 5 * 1024 * 1024) throw new Error('La imagen supera el límite de 5 MB después de comprimirla.');
  return new File([blob], (slugify(file.name.replace(/\.[^.]+$/, '')) || 'producto') + '.webp', { type: 'image/webp' });
}

function filesFromClipboard(event: React.ClipboardEvent): File[] {
  const files = Array.from(event.clipboardData.files || []).filter((file) => IMAGE_TYPES.has(file.type));
  if (files.length) return files;
  return Array.from(event.clipboardData.items || []).filter((item) => IMAGE_TYPES.has(item.type)).map((item, index) => {
    const blob = item.getAsFile();
    return blob ? new File([blob], 'producto-portapapeles-' + Date.now() + '-' + index + '.png', { type: blob.type }) : null;
  }).filter((file): file is File => Boolean(file));
}

async function readClipboardImages(): Promise<File[]> {
  if (!navigator.clipboard?.read) return [];
  try {
    const items = await navigator.clipboard.read();
    const files: File[] = [];
    for (const [index, item] of items.entries()) {
      for (const type of item.types.filter((candidate) => IMAGE_TYPES.has(candidate))) {
        const blob = await item.getType(type);
        files.push(new File([blob], 'producto-portapapeles-' + Date.now() + '-' + index + '.' + (type.split('/')[1] || 'png'), { type }));
      }
    }
    return files;
  } catch { /* El navegador puede requerir Ctrl+V en el área de imágenes. */ }
  return [];
}

function emptyDraft(): ProductDraft {
  return { id: '', sku: '', name: '', category: 'Personalizados estándar', description: '', calcType: 'unit', priceModel: 'fixed', price: '', priceTiers: [{ qty: '1', price: '' }], materials: '', colors: '', dimensions: '', personalization: '', published: false, route: '', images: [], existingOptions: {}, existingFeatures: [] };
}

function readPricing(product: any): Pick<ProductDraft, 'price' | 'priceModel' | 'priceTiers'> {
  const scales = Array.isArray(product.price_scales) ? product.price_scales : [];
  const priceTiers = scales.filter((scale: any) => scale && scale.option == null && scale.qty != null && (scale.pvp != null || scale.price != null))
    .map((scale: any) => ({ qty: String(scale.qty), price: String(scale.pvp ?? scale.price) }));
  const price = Number(product.price) > 0 ? String(product.price) : '';
  return {
    price,
    priceModel: product.custom_options?.standard_details?.price_model === 'quantity' || priceTiers.length ? 'quantity' : 'fixed',
    priceTiers: priceTiers.length ? priceTiers : [{ qty: '1', price }],
  };
}

export function StandardCustomProducts({
  editable,
  editablePrices,
  commercialHealthById = {},
  healthFilter = 'all',
  createTrigger = 0,
  onCreateTriggered,
  editProductId = null,
  onEditTriggered,
}: {
  editable: boolean;
  editablePrices: boolean;
  commercialHealthById?: Record<string, string[]>;
  healthFilter?: CommercialHealthFilter;
  createTrigger?: number;
  onCreateTriggered?: () => void;
  editProductId?: string | null;
  onEditTriggered?: () => void;
}) {
  const { organizationId, hasPermission } = useAuth();
  const { refreshRemote } = useWorkspace();
  const confirm = useConfirm();
  const pendingImageUrls = useRef(new Set<string>());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLFormElement>(null);
  const lastCreateTriggerRef = useRef(0);
  const editorBaselineRef = useRef('');
  const draftDirtyRef = useRef(false);
  const busyRef = useRef(false);
  const [products, setProducts] = useState<any[]>([]); const [templates, setTemplates] = useState<any[]>([]); const [routes, setRoutes] = useState<Record<string, string>>({});
  const [catalogIdentityRows, setCatalogIdentityRows] = useState<any[]>([]); const [catalogIdentityError, setCatalogIdentityError] = useState('');
  const [detailProduct, setDetailProduct] = useState<any | null>(null);
  const [draft, setDraft] = useState<ProductDraft | null>(null); const [busy, setBusy] = useState(false); const [loadingProducts, setLoadingProducts] = useState(true); const [productsLoadError, setProductsLoadError] = useState(''); const [draggingImages, setDraggingImages] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [query, setQuery] = useState(''); const [imageMessage, setImageMessage] = useState('');
  const [templateName, setTemplateName] = useState(''); const [steps, setSteps] = useState<Array<{ area: string; title: string }>>([{ area: 'DIS', title: 'Preparar el arte' }, { area: 'IMP', title: 'Imprimir la imagen' }, { area: 'LAS', title: 'Grabar nombres y cortar el diseño' }, { area: 'TAL', title: 'Revisar y entregar' }]);
  const canEdit = editable && hasPermission('catalog_admin', 'edit', null);
  const canEditPrices = editablePrices && hasPermission('catalog_admin', 'edit_prices', null);
  const canPublish = hasPermission('website', 'publish_content', null);
  const editorOpen = draft !== null;
  draftDirtyRef.current = Boolean(draft && editorBaselineRef.current && draftSignature(draft) !== editorBaselineRef.current);
  busyRef.current = busy;
  const canManageRoutes = hasPermission('sales', 'edit') && hasPermission('workshop', 'edit');
  useEffect(() => () => { pendingImageUrls.current.forEach((url) => URL.revokeObjectURL(url)); pendingImageUrls.current.clear(); }, []);
  const refresh = useCallback(async () => {
    if (!supabase || !organizationId) { setLoadingProducts(false); return; }
    setLoadingProducts(true);
    setProductsLoadError('');
    try {
      const [p, t, r, identities] = await Promise.all([
        supabase.from('catalog_products').select('id,sku,name,slug,description,category_id,subcategory,calc_type,price,price_inst,price_corp,price_scales,is_published,image_url,images,custom_options,features,product_kind,updated_at').eq('organization_id', organizationId).eq('product_kind', 'standard_custom').order('name'),
        supabase.from('production_workflow_templates').select('code,name,required_fields,steps').eq('organization_id', organizationId).eq('active', true).order('name'),
        supabase.from('catalog_product_workflow_routes').select('catalog_product_id,workflow_code').eq('organization_id', organizationId).eq('active', true),
        supabase.from('catalog_products').select('id,sku,name,slug,description,category_id,subcategory,product_kind,product_type,calc_type,price,price_inst,price_corp,price_scales,custom_options,features,is_published,image_url,images,updated_at').eq('organization_id', organizationId).order('id').limit(5000),
      ]);
      if (p.error) { setProductsLoadError(p.error.message); return; }
      if (t.error) { setProductsLoadError(t.error.message); return; }
      if (r.error) { setProductsLoadError(r.error.message); return; }
      if (identities.error) setCatalogIdentityError('No se pudo comprobar si el SKU o el nombre ya están registrados. Vuelve a cargar antes de guardar.');
      else { setCatalogIdentityRows(identities.data || []); setCatalogIdentityError(''); }
      setProducts(p.data || []); setTemplates(t.data || []); setRoutes(Object.fromEntries((r.data || []).map((row) => [row.catalog_product_id, row.workflow_code])));
    } catch (loadError: any) {
      setProductsLoadError(loadError.message || 'No se pudieron cargar los modelos estándar.');
    } finally {
      setLoadingProducts(false);
    }
  }, [organizationId]);
  useEffect(() => { void refresh(); }, [refresh]);
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const allCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      const cat = p.subcategory || p.category_id;
      if (cat && String(cat).trim()) set.add(String(cat).trim());
    }
    return ['Todas', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))];
  }, [products]);

  const visible = useMemo(() => products.filter((p) => {
    const cat = p.subcategory || p.category_id || '';
    if (selectedCategory !== 'Todas' && cat !== selectedCategory) return false;
    if (healthFilter !== 'all') {
      if (!p.is_published) return false;
      const hasHealthIssues = (commercialHealthById[p.id] || []).length > 0;
      if (healthFilter === 'attention' ? !hasHealthIssues : hasHealthIssues) return false;
    }
    const productText = [p.name, p.sku, p.id, p.description, cat].join(' ');
    return normalizeSearchText(productText).includes(normalizeSearchText(query.trim()));
  }), [products, query, selectedCategory, healthFilter, commercialHealthById]);

  const identityCollisions = useMemo(() => draft?.name.trim()
    ? findCatalogIdentityCollisions({ id: draft.id || null, sku: draft.sku, name: draft.name, slug: slugify(draft.name) }, catalogIdentityRows)
    : [], [draft?.id, draft?.name, draft?.sku, catalogIdentityRows]);
  const identityCollision = identityCollisions[0] || null;

  const publishedCount = useMemo(() => products.filter((product) => product.is_published).length, [products]);
  const draftCount = products.length - publishedCount;

  const openEdit = useCallback((product?: any) => {
    if (!canEdit && (!product || !canEditPrices)) return;
    setError(''); setNotice(''); setImageMessage('');
    if (!product) { const nextDraft = emptyDraft(); editorBaselineRef.current = draftSignature(nextDraft); setDraft(nextDraft); return; }
    const options = product.custom_options && typeof product.custom_options === 'object' && !Array.isArray(product.custom_options) ? product.custom_options : {};
    const details = options.standard_details && typeof options.standard_details === 'object' ? options.standard_details : {};
    const nextDraft: ProductDraft = {
      id: product.id, updatedAt: product.updated_at, sku: product.sku || product.id, name: product.name || '', category: product.subcategory || product.category_id || 'Personalizados estándar', description: product.description || '',
      calcType: product.calc_type === 'm2' ? 'm2' : 'unit', ...readPricing(product),
      materials: details.materials || '', colors: details.colors || '', dimensions: details.dimensions || '', personalization: details.personalization || '',
      published: product.is_published, route: routes[product.id] || '', images: (Array.isArray(product.images) && product.images.length ? product.images : [product.image_url]).filter(Boolean).map((src: string, i: number) => ({ id: product.id + '-' + i, src })), existingOptions: options, existingFeatures: Array.isArray(product.features) ? product.features.filter((feature: unknown): feature is string => typeof feature === 'string') : [],
    };
    editorBaselineRef.current = draftSignature(nextDraft);
    setDraft(nextDraft);
  }, [canEdit, canEditPrices, routes]);

  useEffect(() => {
    if (!canEdit) return;
    if (!createTrigger) {
      lastCreateTriggerRef.current = 0;
      return;
    }
    if (createTrigger === lastCreateTriggerRef.current) return;
    lastCreateTriggerRef.current = createTrigger;
    openEdit();
    onCreateTriggered?.();
  }, [canEdit, createTrigger, openEdit, onCreateTriggered]);

  useEffect(() => {
    if (!editProductId || loadingProducts) return;
    const target = products.find((product) => product.id === editProductId);
    if (target) {
      openEdit(target);
      onEditTriggered?.();
    }
  }, [editProductId, loadingProducts, products, openEdit, onEditTriggered]);

  const duplicateProduct = (product: any) => {
    if (!canEdit) return;
    setError(''); setNotice(''); setImageMessage('');
    const options = product.custom_options && typeof product.custom_options === 'object' && !Array.isArray(product.custom_options) ? product.custom_options : {};
    const details = options.standard_details && typeof options.standard_details === 'object' ? options.standard_details : {};
    const nextDraft: ProductDraft = {
      ...emptyDraft(), sku: '', name: `${product.name || 'Producto'} (copia)`, category: product.subcategory || product.category_id || 'Personalizados estándar',
      description: product.description || '', calcType: product.calc_type === 'm2' ? 'm2' : 'unit',
      ...(canEditPrices ? readPricing(product) : {}),
      materials: details.materials || '', colors: details.colors || '', dimensions: details.dimensions || '', personalization: details.personalization || '',
      route: routes[product.id] || '', existingOptions: canEditPrices ? options : {}, existingFeatures: Array.isArray(product.features) ? product.features.filter((feature: unknown): feature is string => typeof feature === 'string') : [],
    };
    editorBaselineRef.current = draftSignature(emptyDraft());
    setDraft(nextDraft);
    setNotice('Copia en borrador. Añade sus imágenes antes de guardarla.');
  };

  const addFiles = (files: FileList | File[]) => {
    if (busy || !draft || !canEdit) return;
    const allFiles = Array.from(files);
    const incoming = allFiles.filter((file) => IMAGE_TYPES.has(file.type));
    if (!incoming.length) { setImageMessage('No se añadieron archivos. Elige imágenes PNG, JPG o WebP.'); return; }
    const added = incoming.slice(0, Math.max(0, 10 - draft.images.length)).map((file) => ({ id: crypto.randomUUID(), src: URL.createObjectURL(file), file }));
    added.forEach((image) => pendingImageUrls.current.add(image.src));
    const unsupported = allFiles.length - incoming.length;
    setImageMessage([added.length + (added.length === 1 ? ' imagen añadida.' : ' imágenes añadidas.'), incoming.length > added.length ? 'La galería admite hasta 10 imágenes.' : '', unsupported ? `${unsupported} archivo(s) omitido(s): usa PNG, JPG o WebP.` : ''].filter(Boolean).join(' '));
    setDraft((current) => {
      if (!current) return current;
      return { ...current, images: [...current.images, ...added] };
    });
    setError('');
  };
  const paste = (event: React.ClipboardEvent) => {
    if (busy || !canEdit) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
    const files = filesFromClipboard(event);
    if (files.length) { event.preventDefault(); event.stopPropagation(); addFiles(files); }
  };
  const pasteFromSystemClipboard = async () => {
    if (busy || !canEdit) return;
    setImageMessage('');
    const files = await readClipboardImages();
    if (files.length) { addFiles(files); return; }
    setImageMessage(navigator.clipboard?.read ? 'No se encontró una imagen. Copia una imagen y vuelve a intentarlo.' : 'Haz clic en el área de imágenes y pega con Ctrl + V.');
  };
  const uploadImages = async (images: DraftImage[], onUploaded: (path: string) => void) => {
    const output: string[] = [];
    for (const image of images) {
      if (!image.file) { output.push(image.src); continue; }
      const file = await compressedImage(image.file); const path = organizationId + '/' + crypto.randomUUID() + '.webp';
      const { error: uploadError } = await supabase!.storage.from(BUCKET).upload(path, file, { contentType: 'image/webp', cacheControl: '31536000', upsert: false });
      if (uploadError) throw new Error('No se subió una foto: ' + uploadError.message);
      onUploaded(path); output.push(supabase!.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
    }
    return output;
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || !organizationId || !draft || busy || (!canEdit && (!draft.id || !canEditPrices))) return;
    const original = products.find((product) => product.id === draft.id);
    if (draft.id && (!original || original.updated_at !== draft.updatedAt)) {
      setError('El producto cambió. Cierra esta ficha y vuelve a abrirla para revisar los cambios.');
      return;
    }
    const existingPricing = original && readPricing(original);
    const pricesChanged = canEditPrices && (!existingPricing ||
      existingPricing.price !== draft.price || existingPricing.priceModel !== draft.priceModel ||
      JSON.stringify(existingPricing.priceTiers) !== JSON.stringify(draft.priceTiers));
    const calcTypeChanged = canEditPrices && original?.calc_type !== draft.calcType;
    const isPublished = canEdit ? ((canPublish || original?.is_published) && draft.published) : Boolean(original?.is_published);
    const publishing = isPublished && !original?.is_published;
    if (!canEdit && !pricesChanged && !calcTypeChanged) { closeDraft(true); return; }
    if (canEdit && !draft.name.trim()) { setError('Escribe el nombre del producto.'); return; }
    if (catalogIdentityError) { setError(catalogIdentityError); return; }
    if (identityCollision) { setError('No se guardó el producto porque su SKU o identidad ya existe en este catálogo.'); return; }
    const tierRows = draft.priceModel === 'quantity' ? draft.priceTiers : [];
    if (pricesChanged && !isPublished && tierRows.some((tier) => Boolean(tier.qty.trim()) !== Boolean(tier.price.trim()))) { setError('Completa ambas celdas de cada escala de precio o elimina la fila vacía.'); return; }
    const tiers = tierRows.filter((tier) => tier.qty.trim() && tier.price.trim()).map((tier) => ({ qty: Number(tier.qty), pvp: Number(tier.price) }));
    if ((pricesChanged || calcTypeChanged || publishing) && draft.priceModel === 'quantity') {
      const validRows = tiers.every((tier) => Number.isFinite(tier.qty) && tier.qty > 0 && (draft.calcType === 'm2' || Number.isInteger(tier.qty)) && Number.isFinite(tier.pvp) && tier.pvp > 0);
      const sorted = [...tiers].sort((a, b) => a.qty - b.qty);
      const distinct = new Set(sorted.map((tier) => tier.qty)).size === sorted.length;
      const startsAtOne = sorted[0]?.qty === 1;
      if (!validRows || !distinct || (isPublished && (!tiers.length || !startsAtOne))) { setError('Cada escala necesita una cantidad mínima y un precio mayor que cero; para publicar, inicia en 1 y usa cantidades distintas.'); return; }
    }
    const basePrice = draft.priceModel === 'quantity' ? Number(tiers.find((tier) => tier.qty === 1)?.pvp || draft.price) : Number(draft.price);
    if (isPublished && (pricesChanged || publishing) && !((pricesChanged ? basePrice : Number(original?.price)) > 0)) { setError('Configura una tarifa mayor que cero antes de publicar en la web y el cotizador.'); return; }
    if (isPublished && canEdit && draft.images.length < 1) { setError('Agrega al menos 1 imagen de referencia antes de publicar (recomendado: 4). Puedes guardar el borrador y completar la galería después.'); return; }
    setBusy(true); setError(''); setNotice('');
    let uploadedPaths: string[] = [];
    let productPersisted = false;
    try {
      const { data: latestIdentities, error: identityReadError } = await supabase.from('catalog_products')
        .select('id,sku,name,slug,description,category_id,subcategory,product_kind,product_type,calc_type,price,price_inst,price_corp,price_scales,custom_options,features,is_published,image_url,images,updated_at').eq('organization_id', organizationId).order('id').limit(5000);
      if (identityReadError) { setCatalogIdentityError('No se pudo verificar el catálogo completo. Vuelve a cargar antes de guardar.'); throw new Error('No se guardó el producto porque no se pudo comprobar su SKU y nombre.'); }
      setCatalogIdentityError('');
      setCatalogIdentityRows(latestIdentities || []);
      const latestCollision = findCatalogIdentityCollisions(
        { id: draft.id || null, sku: draft.sku, name: draft.name, slug: slugify(draft.name) },
        latestIdentities || [],
      )[0];
      if (latestCollision) {
        setError(`No se guardó: “${latestCollision.record.name || 'El artículo existente'}” ya usa el mismo SKU o nombre normalizado.`);
        return;
      }
      const images = canEdit ? await uploadImages(draft.images, (path) => uploadedPaths.push(path)) : draft.images.map((image) => image.src);
      const nameCode = slugify(draft.name).replace(/-/g, '').slice(0, 14).toUpperCase() || 'PRODUCTO';
      const id = draft.id || `VC-STD-${nameCode}-${crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
      const slug = (slugify(draft.name) || 'producto') + '-' + id.slice(-8).toLowerCase();
      const details = { materials: draft.materials.trim(), colors: draft.colors.trim(), dimensions: draft.dimensions.trim(), personalization: draft.personalization.trim() };
      const originalOptions = original?.custom_options || draft.existingOptions;
      const customOptions = {
        ...originalOptions,
        ...(canEdit ? { standard_custom: true, configuration: draft.description.trim() } : {}),
        standard_details: {
          ...originalOptions.standard_details,
          ...(canEdit ? details : {}),
          ...(pricesChanged ? { price_model: draft.priceModel } : {}),
        },
      };
      const detailFeatures = [
        ...splitList(details.materials).map((value) => 'Material: ' + value),
        ...splitList(details.colors).map((value) => 'Color: ' + value),
        ...(details.dimensions ? ['Medidas: ' + details.dimensions] : []),
        ...(details.personalization ? ['Personalización: ' + details.personalization] : []),
      ];
      const preservedFeatures = draft.existingFeatures.filter((feature) => !/^(material|color|medidas|personalizaci[oó]n):/i.test(feature));
      const features = [...new Set([...preservedFeatures, ...detailFeatures])];
      const originalScales: any[] = Array.isArray(original?.price_scales) ? original.price_scales : [];
      const scaledPrices = new Map(tiers.map((tier) => [tier.qty, tier.pvp]));
      const priceScales = originalScales.flatMap((scale) => {
        if (!scale || scale.option != null || scale.qty == null) return [scale];
        const qty = Number(scale.qty);
        const price = scaledPrices.get(qty);
        scaledPrices.delete(qty);
        if (price !== undefined) return [{ ...scale, pvp: price, ...(Object.hasOwn(scale, 'price') ? { price } : {}) }];
        if (scale.pvp == null && scale.price == null) return [scale];
        const { pvp: _pvp, price: _price, ...otherRates } = scale;
        return otherRates.price_inst != null || otherRates.price_corp != null || otherRates.option_prices?.length ? [otherRates] : [];
      });
      priceScales.push(...Array.from(scaledPrices, ([qty, pvp]) => ({ qty, pvp })));
      const metadata = { name: draft.name.trim(), slug, description: draft.description.trim(), category_id: 'Personalizados estándar', subcategory: draft.category.trim() || 'Personalizados estándar', features, is_published: isPublished, image_url: images[0] || null, images };
      const pricing = { price: basePrice || 0, price_scales: priceScales };
      const row = { ...(canEdit || pricesChanged ? { custom_options: customOptions } : {}), updated_at: new Date().toISOString() };
      const table = supabase.from('catalog_products');
      const result = draft.id
        ? await table.update({ ...row, ...(canEdit ? metadata : {}), ...(pricesChanged ? pricing : {}), ...(calcTypeChanged ? { calc_type: draft.calcType } : {}) })
          .eq('id', id).eq('organization_id', organizationId).eq('product_kind', 'standard_custom').eq('updated_at', draft.updatedAt).select('id,sku,updated_at').maybeSingle()
        : await table.insert({ ...row, ...metadata, ...(pricesChanged ? pricing : { price: 0, price_scales: [] }), id, organization_id: organizationId, calc_type: canEditPrices ? draft.calcType : 'unit', product_type: 'unit', product_kind: 'standard_custom' }).select('id,sku,updated_at').maybeSingle();
      if (result.error) throw new Error(result.error.message);
      if (!result.data) {
        await refresh();
        throw new Error('No se guardó el producto. Comprueba tus permisos y si alguien actualizó la ficha.');
      }
      productPersisted = true;
      const persistedDraft: ProductDraft = {
        ...draft,
        id,
        updatedAt: result.data.updated_at,
        sku: String(result.data.sku || draft.sku || ''),
        images: images.map((src, index) => ({ id: draft.images[index]?.id || `${id}-${index}`, src })),
      };
      // Persist identity and uploaded URLs in the editor so retrying a failed route save updates this row.
      editorBaselineRef.current = draftSignature({ ...persistedDraft, route: routes[id] || '' });
      setDraft(persistedDraft);
      uploadedPaths = [];
      if (canEdit && canManageRoutes && draft.route && draft.route !== routes[id]) { const { error: routeError } = await supabase.from('catalog_product_workflow_routes').upsert({ organization_id: organizationId, catalog_product_id: id, workflow_code: draft.route, active: true, updated_at: new Date().toISOString() }, { onConflict: 'organization_id,catalog_product_id' }); if (routeError) throw new Error('Producto guardado, pero no se guardó su ruta: ' + routeError.message); }
      else if (canEdit && canManageRoutes && !draft.route && draft.id && routes[id]) {
        const { error: routeError } = await supabase.from('catalog_product_workflow_routes').update({ active: false, updated_at: new Date().toISOString() }).eq('organization_id', organizationId).eq('catalog_product_id', id);
        if (routeError) throw new Error('Producto guardado, pero no se desactivó su ruta: ' + routeError.message);
      }
      const previous = products.find((product) => product.id === id)?.images || [];
      const removedPaths = previous.map((url: string) => url.split('/storage/v1/object/public/' + BUCKET + '/')[1]).filter((path: string | undefined): path is string => Boolean(path)).map(decodeURIComponent).filter((path: string) => !images.some((url) => url.endsWith(path)));
      if (canEdit && removedPaths.length) await supabase.storage.from(BUCKET).remove(removedPaths);
      uploadedPaths = [];
      const savedMsg = canEdit ? (isPublished ? 'Producto actualizado y visible en la web y el cotizador.' : 'Borrador guardado. Aún no aparece en canales públicos.') : 'Tarifas del producto guardadas.';
      setNotice(savedMsg);
      toast.success(canEdit ? (isPublished ? 'Producto guardado y publicado' : 'Borrador guardado') : 'Tarifas guardadas');
      void closeDraft(true); await refresh(); await refreshRemote();
    } catch (saveError: any) {
      if (uploadedPaths.length) await supabase.storage.from(BUCKET).remove(uploadedPaths);
      if (productPersisted) {
        try { await refresh(); await refreshRemote(); } catch { /* El formulario conserva el ID para volver a intentar sin duplicar el producto. */ }
      }
      setError(saveError.message || 'No se pudo guardar el producto.');
    }
    finally { setBusy(false); }
  };

  const retireProduct = async (product: any) => {
    if (!canEdit || !supabase || !organizationId) return;
    const confirmed = await confirm({
      title: 'Retirar de publicación',
      description: `“${product.name}” dejará de aparecer en canales públicos. El registro se conservará para proteger ventas y operaciones anteriores.`,
      confirmLabel: 'Retirar',
      cancelLabel: 'Cancelar',
      tone: 'warning',
    });
    if (!confirmed) return;
    const { data, error: retireError } = await supabase.from('catalog_products').update({ is_published: false, updated_at: new Date().toISOString() }).eq('organization_id', organizationId).eq('id', product.id).select('id,updated_at').maybeSingle();
    if (retireError || !data) {
      const msg = `No se pudo retirar el producto. ${retireError?.message || 'Verifica tus permisos.'}`;
      setError(msg);
      toast.error(msg);
      return;
    }
    setProducts((current) => current.map((row) => row.id === product.id ? { ...row, is_published: false, updated_at: data.updated_at } : row));
    setNotice('Producto retirado de publicación. El historial se conserva.');
    toast.success('Producto retirado de publicación');
    await refreshRemote();
  };

  const saveTemplate = async (event: React.FormEvent) => {
    event.preventDefault(); if (!supabase || !organizationId) return;
    const name = templateName.trim(); const code = ('custom_' + slugify(name).replace(/-/g, '_')).slice(0, 48);
    if (name.length < 3 || steps.length < 1 || steps.length > 16 || steps.some((step) => !step.title.trim())) { setError('Completa el nombre y al menos una etapa (máximo 16).'); return; }
    setBusy(true); setError('');
    const workflowSteps = steps.map((step, index) => ({ key: 'step_' + (index + 1), area: step.area, title: step.title.trim(), depends_on: index ? ['step_' + index] : [] }));
    const { error: templateError } = await supabase.from('production_workflow_templates').upsert({ organization_id: organizationId, code, name, required_fields: [], steps: workflowSteps, active: true, updated_at: new Date().toISOString() }, { onConflict: 'organization_id,code' });
    setBusy(false); if (templateError) { setError(templateError.message); return; }
    setTemplateName(''); setNotice('Ruta guardada. Puedes asignarla a productos estándar o a cualquier producto en Administración de rutas.'); await refresh();
  };

  const updateTier = (index: number, field: keyof PriceTierDraft, value: string) => setDraft((current) => current ? { ...current, priceTiers: current.priceTiers.map((tier, row) => row === index ? { ...tier, [field]: value } : tier) } : current);
  const removeImage = (imageId: string) => {
    const removed = draft?.images.find((image) => image.id === imageId);
    if (removed?.file) { URL.revokeObjectURL(removed.src); pendingImageUrls.current.delete(removed.src); }
    setDraft((current) => current ? { ...current, images: current.images.filter((image) => image.id !== imageId) } : current);
  };
  const closeDraft = async (force = false) => {
    if (!force && draftDirtyRef.current) {
      const confirmed = await confirm({
        title: 'Descartar cambios',
        description: 'Tienes cambios sin guardar en este producto. Si cierras ahora, se perderán.',
        confirmLabel: 'Descartar',
        cancelLabel: 'Seguir editando',
        tone: 'warning',
      });
      if (!confirmed) return;
    }
    pendingImageUrls.current.forEach((url) => URL.revokeObjectURL(url));
    pendingImageUrls.current.clear();
    editorBaselineRef.current = '';
    draftDirtyRef.current = false;
    setDraggingImages(false);
    setDraft(null);
  };
  const jumpToSection = (sectionId: string, headingId: string) => {
    const section = editorRef.current?.querySelector<HTMLElement>(`#${sectionId}`);
    if (!section) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    editorRef.current?.querySelector<HTMLElement>(`#${headingId}`)?.focus({ preventScroll: true });
  };

  return <section className="standard-products panel" aria-labelledby="standard-products-title">
    <header className="standard-products-heading">
      <div>
        <h2 id="standard-products-title">Modelos estándar para venta</h2>
        <p>Plantillas reutilizables al cotizar y vender con precio fijo o escalas por cantidad.</p>
        <div className="standard-products-metrics" aria-label="Resumen de productos estándar">
          <span><b>{loadingProducts || productsLoadError ? '—' : products.length}</b>modelos</span>
          <span><b>{loadingProducts || productsLoadError ? '—' : publishedCount}</b>publicados</span>
          <span><b>{loadingProducts || productsLoadError ? '—' : draftCount}</b>borradores</span>
        </div>
      </div>
      {canEdit && <button className="button button-dark" type="button" onClick={() => openEdit()}><PackagePlus size={16} strokeWidth={1.6} aria-hidden="true"/> Nuevo producto</button>}
    </header>
    {notice && <p className="standard-products-notice" role="status">{notice}</p>}
    {error && !draft && <p className="standard-products-error" role="alert">{error}</p>}
    <div className="standard-products-filter-bar">
      <div className="standard-products-search">
        <input aria-label="Buscar productos estándar" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar producto estándar por nombre, SKU o categoría…"/>
        {query && <button type="button" aria-label="Limpiar búsqueda de productos estándar" onClick={() => setQuery('')}><X size={15}/></button>}
        <span>{loadingProducts ? 'Cargando…' : productsLoadError ? 'Sin datos' : `${visible.length} de ${products.length}`}</span>
      </div>
      <div className="standard-products-categories" role="group" aria-label="Filtrar por categoría">
        {allCategories.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`standard-cat-chip${selectedCategory === cat ? ' is-active' : ''}`}
            aria-pressed={selectedCategory === cat}
            onClick={() => setSelectedCategory(cat)}
          >
            {cat}
          </button>
        ))}
      </div>
    </div>
    <div className="standard-products-list" aria-busy={loadingProducts}>{loadingProducts ? <p className="standard-products-empty" role="status">Cargando modelos estándar…</p> : productsLoadError ? <div className="standard-products-load-error" role="alert"><b>No se pudo cargar el catálogo estándar</b><span>{productsLoadError}</span><button className="button button-outline" type="button" onClick={() => void refresh()}>Reintentar</button></div> : visible.map((product) => {
      const details = product.custom_options?.standard_details || {};
      const commercialIssues = product.is_published ? commercialHealthById[product.id] || [] : [];
      const commercialIssueSummary = commercialIssues.map((issue) => issue === 'missing-price' ? 'Sin precio base o escala válida' : issue === 'missing-inventory-link' ? 'Sin vínculo en sucursal' : 'Sin precio para las opciones requeridas').join('; ');
      const scales = (Array.isArray(product.price_scales) ? product.price_scales : []).filter((scale: any) => scale && scale.qty != null && (scale.pvp != null || scale.price != null));
      const fromPrice = scales.find((scale: any) => Number(scale.qty) === 1)?.pvp ?? scales.find((scale: any) => Number(scale.qty) === 1)?.price ?? product.price;
      const productUnit = product.calc_type === 'm2' ? ' / m²' : ' / u.';
      const priceSummary = details.price_model === 'quantity' || scales.length ? 'Escalas · desde ' + formatPrice(Number(fromPrice)) + productUnit : 'Precio fijo · ' + formatPrice(Number(product.price)) + productUnit;
      const specSummary = [details.materials && 'Material: ' + details.materials, details.colors && 'Color: ' + details.colors, details.dimensions && 'Medidas: ' + details.dimensions].filter(Boolean).join(' · ');
      const workflowRoute = routes[product.id] ? templates.find((template) => template.code === routes[product.id])?.name || routes[product.id] : '';
      return (
        <article key={product.id} className="standard-product-card">
          <div className="standard-product-thumb">
            {(product.image_url || product.images?.[0]) ? (
              <img src={product.image_url || product.images[0]} alt={`Referencia de ${product.name}`}/>
            ) : (
              <ImagePlus size={19}/>
            )}
          </div>
          <div className="standard-product-row-copy">
            <div className="standard-product-title-row">
              <b>{product.name}</b>
              <span className={`standard-status-badge ${product.is_published ? 'is-published' : 'is-draft'}`}>
                {product.is_published ? <><Globe size={11}/> Publicado</> : <><FileText size={11}/> Borrador</>}
              </span>
            </div>
            <div className="standard-product-tags-row">
              <span className="standard-tag category">{product.subcategory || product.category_id}</span>
              {workflowRoute && <span className="standard-tag route"><Workflow size={11}/> {workflowRoute}</span>}
              <span className="standard-tag calc">{product.calc_type === 'm2' ? 'm²' : 'unidad'}</span>
              {commercialIssues.length > 0 && <span className="standard-tag commercial-health" title={commercialIssueSummary}><AlertTriangle size={11}/> Requiere revisión comercial</span>}
            </div>
            <small className="standard-product-price-summary">{priceSummary}{specSummary ? ' · ' + specSummary : ''}</small>
            <CatalogProductCode value={product.sku || product.id} showBarcode barcodeValue={product.sku || ''}/>
          </div>
          <div className="standard-product-actions">
            <button className="button button-outline" type="button" onClick={() => setDetailProduct({ ...product, family: product.subcategory || product.category_id, workflowRoute })}><FileText size={14}/> Ficha</button>
            {(canEdit || canEditPrices) && <button className="button button-outline" type="button" onClick={() => openEdit(product)}><Pencil size={14}/> {canEdit ? 'Editar' : 'Editar tarifas'}</button>}
            {canEdit && <button className="button button-outline" type="button" aria-label={'Duplicar ' + product.name} title="Crear una copia en borrador" onClick={() => duplicateProduct(product)}><Copy size={14}/></button>}
            {canEdit && product.is_published && <button className="button button-outline" type="button" aria-label={'Retirar ' + product.name} title="Retirar de publicación" onClick={() => void retireProduct(product)}><EyeOff size={14}/></button>}
          </div>
        </article>
      );
    })}{!loadingProducts && !visible.length && <div className="standard-products-empty-state"><PackagePlus size={21}/><b>{products.length ? 'No encontramos coincidencias' : 'Aún no hay modelos estándar'}</b><span>{products.length ? 'Prueba otra búsqueda o cambia la categoría seleccionada.' : 'Crea un borrador con los datos confirmados del modelo; podrás completar la galería antes de publicarlo.'}</span>{products.length > 0 && <button className="button button-outline" type="button" onClick={() => { setQuery(''); setSelectedCategory('Todas'); }}>Limpiar filtros</button>}</div>}</div>
    {canManageRoutes && <details className="standard-workflow-builder"><summary><Plus size={15}/> Crear ruta de producción por áreas</summary><p>Estas etapas se copian al trabajo que se genere desde cada venta; las tareas ya creadas conservan su secuencia.</p><form onSubmit={saveTemplate}><label>Nombre de la ruta<input required minLength={3} maxLength={100} value={templateName} onChange={(event) => setTemplateName(event.target.value)} placeholder="Recuerdo de acrílico personalizado"/></label><div className="standard-workflow-steps">{steps.map((step, index) => <div key={index}><select aria-label={'Área de etapa ' + (index + 1)} value={step.area} onChange={(event) => setSteps((old) => old.map((row, rowIndex) => rowIndex === index ? { ...row, area: event.target.value } : row))}>{AREAS.map((area) => <option key={area.code} value={area.code}>{area.name}</option>)}</select><input aria-label={'Nombre de etapa ' + (index + 1)} value={step.title} maxLength={140} onChange={(event) => setSteps((old) => old.map((row, rowIndex) => rowIndex === index ? { ...row, title: event.target.value } : row))}/><button type="button" aria-label={'Eliminar etapa ' + (index + 1)} disabled={steps.length === 1} onClick={() => setSteps((old) => old.filter((_, rowIndex) => rowIndex !== index))}><Trash2 size={14}/></button></div>)}</div><div className="standard-workflow-actions"><button className="button button-outline" type="button" disabled={steps.length >= 16} onClick={() => setSteps((old) => [...old, { area: 'TAL', title: '' }])}><Plus size={14}/> Añadir etapa</button><button className="button button-dark" type="submit" disabled={busy}><Save size={14}/> Guardar ruta</button></div></form></details>}

    <CatalogProductDetailDialog product={detailProduct} onClose={() => setDetailProduct(null)} onEdit={detailProduct?.product_kind === 'standard_custom' && (canEdit || canEditPrices) ? () => { const product = detailProduct; setDetailProduct(null); if (product) openEdit(product); } : undefined} onDuplicate={detailProduct?.product_kind === 'standard_custom' && canEdit ? () => { const product = detailProduct; setDetailProduct(null); if (product) duplicateProduct(product); } : undefined}/>
    <Dialog
      open={Boolean(draft && (canEdit || (draft.id && canEditPrices)))}
      onOpenChange={(open) => { if (!open && !busy) void closeDraft(); }}
      size="xl"
      busy={busy}
      closeOnEscape={!busy}
      closeOnOverlayClick={!busy}
      className="standard-product-dialog"
      title={draft?.id ? (canEdit ? 'Editar producto estándar' : 'Editar tarifas del producto') : 'Nuevo producto estándar'}
      description="Define el modelo base y los datos que podrán cambiar en cada pedido."
      footer={draft ? (
        <div className="standard-dialog-footer">
          <span className="standard-editor-footer-note" aria-live="polite">
            <Upload size={14} strokeWidth={1.6} aria-hidden="true"/>
            <span>{draft.images.length}/10 imágenes. Se comprimen y guardan en la biblioteca del catálogo.</span>
          </span>
          <button
            className="button button-dark"
            type="submit"
            form="standard-product-editor-form"
            disabled={busy || loadingProducts || Boolean(identityCollision) || Boolean(catalogIdentityError)}
          >
            <Save size={15} strokeWidth={1.6} aria-hidden="true"/>
            {busy ? 'Guardando…' : !canEdit ? 'Guardar tarifas' : draft.published ? 'Guardar y publicar' : 'Guardar borrador'}
          </button>
        </div>
      ) : undefined}
    >
      {draft && (canEdit || (draft.id && canEditPrices)) && (
        <form ref={editorRef} id="standard-product-editor-form" className="standard-product-editor-body" onSubmit={save} onPaste={paste}>
          {canEdit && (
            <nav className="standard-editor-nav" aria-label="Secciones de la ficha">
              <button type="button" onClick={() => jumpToSection('standard-identity-fields', 'standard-identity-title')}>Identidad</button>
              <button type="button" onClick={() => jumpToSection('standard-spec-fields', 'standard-specs-title')}>Detalles</button>
              <button type="button" onClick={() => jumpToSection('standard-sales-fields', 'standard-sales-title')}>Venta y precio</button>
              <button type="button" onClick={() => jumpToSection('standard-publication-fields', 'standard-publication-title')}>Producción</button>
              <button type="button" onClick={() => jumpToSection('standard-gallery', 'standard-gallery-title')}>Galería</button>
            </nav>
          )}
          {canEdit && (
            <>
              <section className="standard-editor-section" id="standard-identity-fields" aria-labelledby="standard-identity-title"><header><div><h4 id="standard-identity-title" tabIndex={-1}>Identidad del producto</h4><p>Nombre, clasificación y código que usarán el catálogo, POS y cotizador.</p></div></header><div className="standard-product-fields">
                <label>SKU / código de identificación<input readOnly value={draft.sku} placeholder="Se asignará al guardar"/><small>El código queda fijo y sirve como ID en el catálogo, el sitio web, el cotizador y las operaciones.</small>{draft.sku ? <CatalogProductBarcodePreview sku={draft.sku}/> : <small>Al guardar, el catálogo asignará el SKU y generará su código de barras automáticamente.</small>}</label>
                <label>Nombre del modelo <span className="standard-required-label">Requerido</span><input required maxLength={140} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Lámpara personalizada de acrílico"/></label>
                {loadingProducts && <p className="standard-products-notice" role="status">Comprobando SKU y nombre en el catálogo…</p>}
                {catalogIdentityError && <p className="standard-products-error" role="alert">{catalogIdentityError}</p>}
                {identityCollision && <div className="standard-products-error standard-identity-collision" role="alert"><span className="standard-identity-collision-text">Ya existe “{identityCollision.record.name}” con el mismo SKU o nombre normalizado. Cambia el nombre antes de guardar.</span><button type="button" className="button button-outline" onClick={() => { setDraft(null); setDetailProduct(identityCollision.record); }}>Abrir ficha existente</button></div>}
                <label>Categoría<input maxLength={90} value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value })}/></label>
              </div></section>
              <section className="standard-editor-section" id="standard-spec-fields" aria-labelledby="standard-specs-title"><header><div><h4 id="standard-specs-title" tabIndex={-1}>Descripción y especificaciones</h4><p>Detalla únicamente opciones y características confirmadas del producto.</p></div></header><div className="standard-product-fields">
                <label className="wide">Descripción<textarea rows={3} maxLength={1500} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Lámpara de acrílico cortada a láser con base iluminada…"/></label>
                <label>Materiales<textarea rows={2} maxLength={800} value={draft.materials} onChange={(event) => setDraft({ ...draft, materials: event.target.value })} placeholder="Acrílico de 3 mm; base de madera"/><small>Separa varios materiales por coma o línea.</small></label>
                <label>Colores disponibles<textarea rows={2} maxLength={500} value={draft.colors} onChange={(event) => setDraft({ ...draft, colors: event.target.value })} placeholder="Transparente, blanco, negro"/><small>Especifica opciones confirmadas para este modelo.</small></label>
                <label>Medidas<input maxLength={300} value={draft.dimensions} onChange={(event) => setDraft({ ...draft, dimensions: event.target.value })} placeholder="20 × 15 cm · base de 12 cm"/></label>
                <label>Personalización por pedido<input maxLength={300} value={draft.personalization} onChange={(event) => setDraft({ ...draft, personalization: event.target.value })} placeholder="Nombres de la pareja para grabar"/><small>Describe qué datos deben cambiar al preparar cada venta.</small></label>
              </div></section>
            </>
          )}
          <section className="standard-editor-section" id="standard-sales-fields" aria-labelledby="standard-sales-title"><header><div><h4 id="standard-sales-title" tabIndex={-1}>Venta y precio</h4><p>Estos valores alimentan los cálculos existentes de cotizador y POS.</p></div></header><div className="standard-product-fields">
            <label>Tipo de cálculo<select disabled={!canEditPrices} value={draft.calcType} onChange={(event) => setDraft({ ...draft, calcType: event.target.value as ProductDraft['calcType'] })}><option value="unit">Por unidad / cantidad</option><option value="m2">Por m²</option></select></label>
            <label>Modelo de precio<select disabled={!canEditPrices} value={draft.priceModel} onChange={(event) => setDraft((current) => { if (!current) return current; const priceModel = event.target.value as ProductDraft['priceModel']; const firstPrice = current.priceTiers[0]?.price || current.price; return { ...current, priceModel, price: priceModel === 'fixed' ? (current.price || firstPrice) : current.price, priceTiers: priceModel === 'quantity' && !current.priceTiers[0]?.price ? [{ ...current.priceTiers[0], price: current.price }, ...current.priceTiers.slice(1)] : current.priceTiers }; })}><option value="fixed">Precio fijo</option><option value="quantity">Precio variable por cantidad</option></select><small>Usa el mismo cálculo que ya leen el cotizador y el POS.</small></label>
            {draft.priceModel === 'fixed' ? <label>Precio fijo {draft.calcType === 'm2' ? 'por m²' : 'por unidad'} · USD<input type="number" min="0" step="0.01" required={draft.published && canEditPrices} disabled={!canEditPrices} value={draft.price} onChange={(event) => setDraft({ ...draft, price: event.target.value })} placeholder="Configura antes de publicar"/><small>Necesitas una tarifa mayor que cero para publicar.</small></label> : <div className="standard-price-tiers wide"><div className="standard-price-tiers-heading"><div><b>Precios por cantidad</b><small>Define el precio que se aplica desde cada cantidad indicada.</small></div><button type="button" className="button button-outline" disabled={!canEditPrices} onClick={() => setDraft((current) => current ? { ...current, priceTiers: [...current.priceTiers, { qty: '', price: '' }] } : current)}><Plus size={14}/> Añadir escala</button></div><div className="standard-price-tier-list">{draft.priceTiers.map((tier, index) => <div className="standard-price-tier-row" key={index}><label>{draft.calcType === 'm2' ? 'Desde m²' : 'Desde unidades'}<input type="number" min={draft.calcType === 'm2' ? '0.01' : '1'} step={draft.calcType === 'm2' ? '0.01' : '1'} required={draft.published && canEditPrices} disabled={!canEditPrices} value={tier.qty} onChange={(event) => updateTier(index, 'qty', event.target.value)}/></label><label>{draft.calcType === 'm2' ? 'Precio por m² · USD' : 'Precio por unidad · USD'}<input type="number" min="0" step="0.01" required={draft.published && canEditPrices} disabled={!canEditPrices} value={tier.price} onChange={(event) => updateTier(index, 'price', event.target.value)}/></label><button type="button" aria-label={'Eliminar escala ' + (index + 1)} disabled={draft.priceTiers.length <= 1 || !canEditPrices} onClick={() => setDraft((current) => current ? { ...current, priceTiers: current.priceTiers.filter((_, rowIndex) => rowIndex !== index) } : current)}><Trash2 size={14}/></button></div>)}</div><p>La primera escala debe empezar en 1. Para cambiar de precio, agrega otra cantidad mínima; el cotizador tomará la escala correspondiente.</p></div>}
          </div></section>
          {canEdit && (
            <>
              <section className="standard-editor-section" id="standard-publication-fields" aria-labelledby="standard-publication-title"><header><div><h4 id="standard-publication-title" tabIndex={-1}>Producción y publicación</h4><p>Define la ruta sugerida y el estado visible del modelo.</p></div></header><div className="standard-product-fields">
                <label>Ruta predeterminada<select disabled={!canManageRoutes} value={draft.route} onChange={(event) => setDraft({ ...draft, route: event.target.value })}><option value="">Asesoría define la ruta</option>{templates.map((template) => <option key={template.code} value={template.code}>{template.name}</option>)}</select><small>Para asignar rutas necesitas permisos de Ventas y Taller.</small></label>
                <label className="standard-publish"><input type="checkbox" disabled={!canPublish && !products.some((product) => product.id === draft.id && product.is_published)} checked={draft.published} onChange={(event) => setDraft({ ...draft, published: event.target.checked })}/><span><b>Publicar en sitio web y cotizador</b><small>Al publicarlo, el precio y la descripción estarán disponibles en canales públicos.</small></span></label>
              </div></section>
              <section id="standard-gallery" className={`standard-image-drop${draggingImages ? ' is-dragging' : ''}`} aria-labelledby="standard-gallery-title" onPaste={paste} onDragOver={(event) => { event.preventDefault(); if (!busy) setDraggingImages(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDraggingImages(false); }} onDrop={(event) => { event.preventDefault(); setDraggingImages(false); if (!busy) addFiles(event.dataTransfer.files); }}><ImagePlus size={20} strokeWidth={1.6} aria-hidden="true"/><h4 id="standard-gallery-title" tabIndex={-1}>Portada y galería</h4><span><ClipboardPaste size={14} strokeWidth={1.6} aria-hidden="true"/> Pega con Ctrl + V, arrastra o selecciona archivos</span><small className="standard-image-guidance">{draft.images.length}/10 imágenes. Agrega al menos 1 imagen antes de publicar (recomendado: 4).</small><div className="standard-image-actions"><button type="button" className="button button-outline" disabled={busy} onClick={() => void pasteFromSystemClipboard()}><ClipboardPaste size={15} strokeWidth={1.6} aria-hidden="true"/> Pegar imagen</button><button type="button" className="button button-outline" disabled={busy} onClick={() => fileInputRef.current?.click()}><Upload size={15} strokeWidth={1.6} aria-hidden="true"/> Subir imagen</button></div><input ref={fileInputRef} id="standard-product-file-input" type="file" accept="image/png,image/jpeg,image/webp" multiple hidden disabled={busy} onChange={(event) => { if (event.target.files) addFiles(event.target.files); event.currentTarget.value = ''; }}/></section>
              {imageMessage && <p className="standard-products-notice" role="status">{imageMessage}</p>}
              <div className="standard-image-grid">{draft.images.map((image, index) => <figure key={image.id} className={index === 0 ? 'is-cover' : ''}><img src={image.src} alt={'Imagen ' + (index + 1)}/><figcaption><span>{index === 0 ? 'Portada' : `Imagen ${index + 1}`}</span><div><button type="button" disabled={busy || index === 0} aria-label={'Mover imagen ' + (index + 1) + ' antes'} title="Mover antes" onClick={() => setDraft((current) => { if (!current || index === 0) return current; const images = [...current.images]; [images[index - 1], images[index]] = [images[index], images[index - 1]]; return { ...current, images }; })}><ArrowUp size={13}/></button><button type="button" disabled={busy || index === draft.images.length - 1} aria-label={'Mover imagen ' + (index + 1) + ' después'} title="Mover después" onClick={() => setDraft((current) => { if (!current || index >= current.images.length - 1) return current; const images = [...current.images]; [images[index], images[index + 1]] = [images[index + 1], images[index]]; return { ...current, images }; })}><ArrowDown size={13}/></button><button type="button" disabled={busy} className={index === 0 ? 'cover' : ''} onClick={() => setDraft((current) => current ? { ...current, images: [image, ...current.images.filter((row) => row.id !== image.id)] } : current)}>{index === 0 ? 'Portada' : 'Elegir portada'}</button><button type="button" disabled={busy} aria-label={'Quitar imagen ' + (index + 1)} onClick={() => removeImage(image.id)}><Trash2 size={13}/></button></div></figcaption></figure>)}</div>
            </>
          )}
          {error && <p className="standard-products-error" role="alert">{error}</p>}
        </form>
      )}
    </Dialog>
  </section>;
}


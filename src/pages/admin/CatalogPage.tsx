import { InventoryPager, useInventoryPages } from '../../components/inventory/InventoryPager';
import { RateSelector, SpecialRates } from '../../components/RateSelector';
import { matchesRate, previewRate, type RateFilter } from '../../lib/rateFilter';
import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  BriefcaseBusiness,
  Check,
  ChevronLeft,
  CircleHelp,
  FileText,
  Grid2X2,
  Layers3,
  List,
  PackageSearch,
  Plus,
  ScanLine,
  Search,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { AppFrame, PageHeading } from '../../app/layout';
import { formatMoney, mapRemoteCatalogProduct, useWorkspace } from '../../app/workspace';
import { useAuth } from '../../auth/AuthProvider';
import { NumberTicker } from '../../components/ui/MagicComponents';
import { CATALOG_SUB_TABS, ModuleSubTabs } from '../../components/ui/ModuleSubTabs';
import { supabase } from '../../lib/supabaseClient';
import { getCatalogCommercialHealthIssues, type CatalogCommercialHealthIssue } from '../../public-site/storefrontCatalog';
import { StandardCustomProducts } from './StandardCustomProducts';
import { CatalogProductCode, CatalogProductDetailDialog } from './CatalogProductDetailDialog';
import './catalog-page.css';

type PriceTierDraft = { min_qty: string; normal: string; installation: string; corporate: string };
type PricingDraft = { normal: string; installation: string; corporate: string; tiers: PriceTierDraft[] };
type CatalogView = 'table' | 'cards' | 'list';
type CommercialHealthFilter = 'all' | 'attention' | 'healthy';
type InventoryLinkStatus = 'loading' | 'ready' | 'error' | 'unavailable';

function commercialIssueLabel(issue: CatalogCommercialHealthIssue, branchName = '') {
  if (issue === 'missing-price') return 'Sin precio base ni escala válida';
  if (issue === 'missing-options') return 'Sin precios de opciones requeridos';
  return branchName ? `Sin vínculo de inventario en ${branchName}` : 'Sin vínculo de inventario en sucursal';
}

const catalogViewOptions: Array<{ id: CatalogView; label: string; Icon: typeof Table2 }> = [
  { id: 'table', label: 'Tabla', Icon: Table2 },
  { id: 'cards', label: 'Tarjetas', Icon: Grid2X2 },
  { id: 'list', label: 'Lista', Icon: List },
];

function makePricingDraft(item: any): PricingDraft {
  return {
    normal: item.price == null ? '' : String(item.price),
    installation: item.installPrice == null ? '' : String(item.installPrice),
    corporate: item.corporatePrice == null ? '' : String(item.corporatePrice),
    tiers: (item.tiers || []).map((tier: any) => ({
      min_qty: String(tier.min_qty ?? tier.qty ?? ''),
      normal: tier.unit_price == null ? '' : String(tier.unit_price),
      installation: tier.install_unit_price == null ? '' : String(tier.install_unit_price),
      corporate: tier.corporate_unit_price == null ? '' : String(tier.corporate_unit_price),
    })),
  };
}

function amount(value: string, required = false) {
  if (!value.trim()) return required ? NaN : null;
  const result = Number(value);
  return Number.isFinite(result) && result > 0 ? result : NaN;
}

const normalizeCatalogSearchText = (value: unknown) => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es');

type PricingCache = Map<string, { signature: string; draft: PricingDraft }>;

export function CatalogPricingEditor({ item, editable, onSave, cache }: { cache?: PricingCache; item: any; editable: boolean; onSave: (draft: PricingDraft) => Promise<boolean> }) {
  const initial = useMemo(() => makePricingDraft(item), [item]);
  const signature = JSON.stringify(initial);
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState(() => {
    const pending = cache?.get(item.id);
    return pending?.signature === signature ? pending.draft : initial;
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (signature === JSON.stringify(draft)) cache?.delete(item.id);
    else cache?.set(item.id, { signature, draft });
  }, [cache, item.id, signature, draft]);

  const unit = item.mode === 'area' || item.calc_type === 'm2' ? 'm²' : (item.unit || 'unidad');
  const normalizedTiers = draft.tiers.map((tier) => ({
    qty: amount(tier.min_qty, true),
    pvp: amount(tier.normal),
    price_inst: amount(tier.installation),
    price_corp: amount(tier.corporate),
  }));
  const quantities = normalizedTiers.map((tier) => tier.qty);
  const invalidTier = normalizedTiers.some((tier) => !Number.isFinite(tier.qty) || tier.qty! <= 0 || [tier.pvp, tier.price_inst, tier.price_corp].some((price) => Number.isNaN(price)))
    || new Set(quantities).size !== quantities.length;
  const validBase = Number.isFinite(amount(draft.normal, true)) && !Number.isNaN(amount(draft.installation)) && !Number.isNaN(amount(draft.corporate));
  const dirty = signature !== JSON.stringify(draft);

  const setRate = (field: 'normal' | 'installation' | 'corporate', value: string) => { setDraft((current) => ({ ...current, [field]: value })); setSaved(false); setError(''); };
  const setTier = (index: number, field: keyof PriceTierDraft, value: string) => setDraft((current) => ({ ...current, tiers: current.tiers.map((tier, row) => row === index ? { ...tier, [field]: value } : tier) }));
  const addTier = () => {
    const last = Math.max(0, ...draft.tiers.map((tier) => Number(tier.min_qty) || 0));
    setDraft((current) => ({ ...current, tiers: [...current.tiers, { min_qty: String(last + 1), normal: '', installation: '', corporate: '' }] }));
    setSaved(false); setError('');
  };
  const save = async () => {
    if (!editable || saving) return;
    if (!validBase || invalidTier) { setError(invalidTier ? 'Revisa los umbrales y tarifas: deben ser mayores que cero, únicos; deja vacías las modalidades que heredan el precio base.' : 'El precio normal debe ser mayor que cero; las otras modalidades pueden quedar vacías o ser mayores que cero.'); return; }
    setSaving(true); setError('');
    try { const ok = await onSave(draft); if (ok) { cache?.delete(item.id); setSaved(true); } }
    catch (saveError: any) { setError(saveError?.message || 'No se pudo guardar la lista de precios.'); }
    finally { setSaving(false); }
  };

  const input = (label: string, value: string, onChange: (value: string) => void) => <label className="catalog-rate-field" data-kind={label.split(" ")[0]}><span>{label}</span><span className="catalog-rate-input"><span>$</span><input aria-label={`${label} · ${item.name}`} type="number" min="0.0001" step="0.0001" value={value} onChange={(event) => onChange(event.target.value)} placeholder="Sin tarifa" disabled={!editable} /></span></label>;

  return <div className="catalog-pricing-editor">
    <div className="catalog-product-prices">
      {input(`Normal / ${unit}`, draft.normal, (value) => setRate('normal', value))}
      {input(`Con instalación / ${unit}`, draft.installation, (value) => setRate('installation', value))}
      {input(`Corporativo / ${unit}`, draft.corporate, (value) => setRate('corporate', value))}
    </div>
    {editable && <div className="catalog-pricing-actions">
      <details className="catalog-tier-editor" onToggle={event => setExpanded(event.currentTarget.open)}><summary><SlidersHorizontal size={14}/>{draft.tiers.length ? `Editar escalas (${draft.tiers.length})` : `Añadir escalas por ${unit}`}</summary>
        {expanded && <>
        <div className="catalog-tier-help">Define desde qué cantidad o medida aplica cada tarifa. En productos por área, el umbral se mide en m² totales. Deja una tarifa de escala vacía para heredar el precio base de esa modalidad.</div>
        <div className="catalog-tier-table-wrap"><table className="catalog-tier-table"><thead><tr><th>Desde ({unit})</th><th>Normal</th><th>Con instalación</th><th>Corporativo</th><th><span className="sr-only">Quitar escala</span></th></tr></thead><tbody>
          {draft.tiers.map((tier, index) => <tr key={`${item.id}-tier-${index}`}>
            <td><input aria-label={`Cantidad mínima de escala ${index + 1} para ${item.name}`} type="number" min="0.0001" step="any" value={tier.min_qty} onChange={(event) => setTier(index, 'min_qty', event.target.value)} /></td>
            <td><input aria-label={`Precio normal desde ${tier.min_qty} ${unit} para ${item.name}`} type="number" min="0.0001" step="0.0001" value={tier.normal} onChange={(event) => setTier(index, 'normal', event.target.value)} placeholder="Base" /></td>
            <td><input aria-label={`Precio con instalación desde ${tier.min_qty} ${unit} para ${item.name}`} type="number" min="0.0001" step="0.0001" value={tier.installation} onChange={(event) => setTier(index, 'installation', event.target.value)} placeholder="Base" /></td>
            <td><input aria-label={`Precio corporativo desde ${tier.min_qty} ${unit} para ${item.name}`} type="number" min="0.0001" step="0.0001" value={tier.corporate} onChange={(event) => setTier(index, 'corporate', event.target.value)} placeholder="Base" /></td>
            <td><button className="catalog-tier-remove" type="button" aria-label={`Eliminar escala ${index + 1} para ${item.name}`} onClick={() => setDraft((current) => ({ ...current, tiers: current.tiers.filter((_, row) => row !== index) }))}><Trash2 size={14}/></button></td>
          </tr>)}
          {!draft.tiers.length && <tr><td colSpan={5} className="catalog-tier-empty">Todavía no hay escalas. Agrega una para configurar descuentos o modalidades por volumen/medida.</td></tr>}
        </tbody></table></div>
        <button className="catalog-tier-add" type="button" onClick={addTier}><Plus size={14}/> Añadir escala</button>
        </>}
      </details>
      <button className="rate-save" type="button" disabled={!dirty || !validBase || invalidTier || saving} onClick={save} title="Guardar las tres tarifas y sus escalas">{saving ? 'Guardando…' : saved ? <><Check size={14}/> Guardado</> : <><Check size={14}/> Guardar tarifas</>}</button>
    </div>}
    {!editable && <p className="catalog-rate-inheritance">Las escalas aplican al umbral correspondiente; una celda vacía hereda la tarifa base de su modalidad.</p>}
    {error && <p className="catalog-rate-feedback error" role="alert">{error}</p>}
    {saved && <p className="catalog-rate-feedback success" role="status">Tarifas y escalas guardadas. El catálogo y el cotizador ya usan estos valores.</p>}
  </div>;
}

export function CatalogPage() {
  const { data, update, setData } = useWorkspace();
  const { organizationId, hasPermission, user } = useAuth();
  const [search, setSearch] = useState('');
  const [selectedFamily, setSelectedFamily] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState('name');
  const [groupByFamily, setGroupByFamily] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [inventoryLinks, setInventoryLinks] = useState<any[]>([]);
  const [inventoryLinkStatus, setInventoryLinkStatus] = useState<InventoryLinkStatus>('loading');
  const [inventoryLinkError, setInventoryLinkError] = useState('');
  const [inventoryHealthBranchId, setInventoryHealthBranchId] = useState('all');
  const [rateFilter, setRateFilter] = useState<RateFilter>("all");
  const [healthFilter, setHealthFilter] = useState<CommercialHealthFilter>('all');
  const [skuStatus, setSkuStatus] = useState<'hidden' | 'loading' | 'ready' | 'saving' | 'error'>('loading');
  const [legacySkuCount, setLegacySkuCount] = useState(0);
  const [skuStatusMessage, setSkuStatusMessage] = useState('');
  const [standardProductsRevision, setStandardProductsRevision] = useState(0);
  const [internalCatalog, setInternalCatalog] = useState<{ organizationId: string; items: ReturnType<typeof mapRemoteCatalogProduct>[]; error?: string } | null>(null);
  const [view, setView] = useState<CatalogView>(() => {
    try { const saved = window.localStorage.getItem('visualcorp.catalog.view.v1'); return catalogViewOptions.some((option) => option.id === saved) ? saved as CatalogView : 'table'; }
    catch { return 'table'; }
  });
  const canEditPrices = hasPermission('catalog_admin', 'edit_prices', null);
  const drafts = useMemo<PricingCache>(() => new Map(), [organizationId, user?.id, canEditPrices]);
  const canEditProducts = hasPermission('catalog_admin', 'edit', null);
  const canDeleteProducts = hasPermission('catalog_admin', 'delete_records', null);
  const canViewCatalog = hasPermission('catalog_admin', 'view');
  const currentCatalog = internalCatalog?.organizationId === organizationId ? internalCatalog : null;
  const catalog = currentCatalog?.items ?? data.catalog;
  // These two groups already have their own lists and editors below or on the services route.
  const productCatalog = useMemo(() => {
    const superseded = new Set(catalog.filter((item) => item.published !== false).flatMap((item) => (item.customOptions?.quantity_pricing?.legacy_ids || []).filter((id: string) => id !== item.id)));
    return catalog.filter((item) => item.productKind !== 'service' && item.productKind !== 'standard_custom' && !(item.published === false && superseded.has(item.id)));
  }, [catalog]);
  const commercialCatalog = useMemo(() => catalog.filter((item) => item.published !== false), [catalog]);
  const healthBranches = useMemo(() => (data.branches || []).filter((branch: any) => hasPermission('catalog_admin', 'view', branch.id)), [data.branches, hasPermission]);
  const selectedHealthBranch = healthBranches.find((branch: any) => branch.id === inventoryHealthBranchId);
  const commercialHealthById = useMemo(() => Object.fromEntries(commercialCatalog.map((item) => [
    item.id,
    getCatalogCommercialHealthIssues(item, inventoryLinkStatus === 'ready' ? inventoryLinks : null, selectedHealthBranch?.id || null),
  ])) as Record<string, CatalogCommercialHealthIssue[]>, [commercialCatalog, inventoryLinkStatus, inventoryLinks, selectedHealthBranch?.id]);
  const healthSummary = useMemo(() => {
    const items = commercialCatalog;
    const issueItems = items.filter((item) => (commercialHealthById[item.id] || []).length > 0);
    return {
      total: items.length,
      needsAttention: issueItems.length,
      missingPrice: issueItems.filter((item) => commercialHealthById[item.id]?.includes('missing-price')).length,
      missingOptions: issueItems.filter((item) => commercialHealthById[item.id]?.includes('missing-options')).length,
      missingInventory: issueItems.filter((item) => commercialHealthById[item.id]?.includes('missing-inventory-link')).length,
      uncheckedInventory: inventoryLinkStatus === 'ready' ? 0 : items.filter((item) => String(item.productType || item.product_type || '').toLowerCase() === 'physical').length,
      services: issueItems.filter((item) => item.productKind === 'service'),
      standardProducts: issueItems.filter((item) => item.productKind === 'standard_custom'),
    };
  }, [commercialCatalog, commercialHealthById, inventoryLinkStatus]);
  const serviceCount = catalog.filter((item) => item.productKind === 'service' && item.published).length;

  useEffect(() => {
    if (!supabase || !organizationId || !canViewCatalog) return;
    const controller = new AbortController();
    void supabase.from('catalog_products')
      .select('id,sku,name,slug,description,product_type,category_id,subcategory,calc_type,price,price_inst,price_corp,price_scales,custom_options,is_published,image_url,images,features,product_kind,updated_at')
      .eq('organization_id', organizationId).order('id').abortSignal(controller.signal)
      .then(({ data: rows, error }) => {
        if (controller.signal.aborted) return;
        if (error) {
          setInternalCatalog({ organizationId, items: [], error: 'No se pudieron cargar las fichas del catálogo.' });
          return;
        }
        setInternalCatalog({
          organizationId,
          items: (rows || []).map((row) => ({
            ...mapRemoteCatalogProduct({ ...row, category: row.subcategory || row.category_id, image: row.image_url }),
            published: row.is_published,
            confirmed: row.is_published && Number(row.price) > 0,
            updatedAt: row.updated_at,
          })),
        });
      });
    return () => controller.abort();
  }, [organizationId, canViewCatalog, data.catalog]);

  useEffect(() => {
    if (!supabase || !organizationId || !canViewCatalog) {
      setInventoryLinkStatus('unavailable');
      return;
    }
    let active = true;
    setInventoryLinkStatus('loading');
    setInventoryLinkError('');
    void supabase.from('catalog_inventory_links')
      .select('catalog_product_id,branch_id,active')
      .eq('organization_id', organizationId)
      .eq('active', true)
      .then(({ data: rows, error }) => {
        if (!active) return;
        if (error) {
          setInventoryLinks([]);
          setInventoryLinkError(error.message);
          setInventoryLinkStatus('error');
          return;
        }
        setInventoryLinks(rows || []);
        setInventoryLinkStatus('ready');
      });
    return () => { active = false; };
  }, [organizationId, canViewCatalog]);

  useEffect(() => {
    let active = true;
    if (!supabase || !organizationId || !canEditProducts) {
      setSkuStatus('hidden');
      return () => { active = false; };
    }
    setSkuStatus('loading');
    void supabase.from('catalog_products').select('id,sku').eq('organization_id', organizationId).then(({ data: rows, error }) => {
      if (!active) return;
      if (error) {
        setSkuStatusMessage('No se pudo comprobar el estado de los códigos del catálogo.');
        setSkuStatus('error');
        return;
      }
      setLegacySkuCount((rows || []).filter((row) => !/^[A-Z]{2}\d{3,}$/.test(String(row.sku || ''))).length);
      setSkuStatus('ready');
    });
    return () => { active = false; };
  }, [organizationId, canEditProducts]);

  const families = useMemo(() => [...new Set<string>(productCatalog.map((item) => item.family?.trim() || 'General'))].sort((a, b) => a.localeCompare(b, 'es')), [productCatalog]);

  // Information cards for category-first view
  const categoryCards = useMemo(() => {
    return families.map((fam) => {
      const items = productCatalog.filter((item) => (item.family?.trim() || 'General') === fam);
      const sampleItem = items.find((i) => i.image) || items[0];
      const prices = items.map((i) => Number(i.price)).filter((p) => Number.isFinite(p) && p > 0);
      const minPrice = prices.length ? Math.min(...prices) : 0;
      const hasArea = items.some((i) => i.mode === 'area' || i.calc_type === 'm2');
      return {
        family: fam,
        items,
        count: items.length,
        image: sampleItem?.image || '',
        minPrice,
        unit: hasArea ? 'm²' : (items[0]?.unit || 'u.'),
      };
    });
  }, [productCatalog, families]);

  // Determine if we are in category drilldown, active search, or showing all
  const isSearchActive = search.trim().length > 0;
  const isViewingCategory = selectedFamily !== null;
  const showCategoryGrid = rateFilter === 'all' && !isSearchActive && !isViewingCategory && healthFilter === 'all';

  const searchIndex = useMemo(() => new Map<string, string>(productCatalog.map(item => [item.id, normalizeCatalogSearchText(`${item.name} ${item.family} ${item.description || ''} ${Array.isArray(item.customOptions?.search_tags) ? item.customOptions.search_tags.join(' ') : ''} ${item.unit || ''} ${item.sku || item.id || ''}`)])), [productCatalog]);
  const searchMatches = useMemo(() => {
    const query = normalizeCatalogSearchText(search.trim());
    const words = query.split(/\s+/);
    const matches = productCatalog.filter((item) => {

      const healthIssues = commercialHealthById[item.id] || [];
      const physicalHealthUnknown = String(item.productType || item.product_type || '').toLowerCase() === 'physical' && inventoryLinkStatus !== 'ready';
      if (healthFilter !== 'all' && item.published === false) return false;
      if (healthFilter === 'attention' && healthIssues.length === 0) return false;
      if (healthFilter === 'healthy' && (healthIssues.length > 0 || physicalHealthUnknown)) return false;
      if (!query) return true;
      const text = searchIndex.get(item.id) || '';
      return words.every(word => text.includes(word));
    });

    return matches;
  }, [searchIndex, productCatalog, search, healthFilter, commercialHealthById, inventoryLinkStatus]);

  const candidates = useMemo(() => searchMatches.filter(item =>
    !selectedFamily || selectedFamily === 'Todas' || (item.family?.trim() || 'General') === selectedFamily
  ), [searchMatches, selectedFamily]);
  const familyCounts = useMemo(() => {
    const counts = new Map<string, number>();
    let total = 0;
    for (const item of searchMatches) {
      if (!matchesRate(item, rateFilter)) continue;
      const key = item.family?.trim() || 'General';
      counts.set(key, (counts.get(key) || 0) + 1);
      total++;
    }
    return { counts, total };
  }, [searchMatches, rateFilter]);

  const filtered = useMemo(() => {
    return candidates.filter(item => matchesRate(item, rateFilter)).sort((a, b) => {
      if (sortBy === 'family') return (a.family || 'General').localeCompare(b.family || 'General', 'es') || a.name.localeCompare(b.name, 'es');
      if (sortBy === 'price-low' || sortBy === 'price-high') {
        const delta = previewRate(a, rateFilter).amount - previewRate(b, rateFilter).amount;
        return sortBy === 'price-low' ? delta || a.name.localeCompare(b.name, 'es') : -delta || a.name.localeCompare(b.name, 'es');
      }
      return a.name.localeCompare(b.name, 'es');
    });
  }, [candidates, sortBy, rateFilter]);

  const grouped = useMemo<Array<[string, any[]]>>(() => {
    if (!groupByFamily) return [['Resultados del catálogo', filtered]];
    const groups = new Map<string, any[]>();
    for (const item of filtered) { const family = item.family?.trim() || 'General'; groups.set(family, [...(groups.get(family) || []), item]); }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'es'));
  }, [filtered, groupByFamily]);

  const ordered = useMemo(() => grouped.flatMap(([, items]) => items), [grouped]);
  const pagination = useInventoryPages(ordered, JSON.stringify([
    search, selectedFamily, sortBy, healthFilter, rateFilter, groupByFamily, selectedHealthBranch?.id,
  ]), 'catalog');
  let offset = 0;
  const pageGroups = grouped.map(([family, items]) => {
    const start = pagination.start - offset;
    offset += items.length;
    return { family, total: items.length, items: items.slice(Math.max(0, start), Math.max(0, start + pagination.size)) };
  }).filter(group => group.items.length);

  const setCatalogView = (next: CatalogView) => { setView(next); try { window.localStorage.setItem('visualcorp.catalog.view.v1', next); } catch { /* Storage can be unavailable in private browsing. */ } };

  const assignShortProductCodes = async () => {
    if (!supabase || !organizationId || !canEditProducts || skuStatus === 'saving') return;
    setSkuStatus('saving');
    setSkuStatusMessage('');
    try {
      const { data: changedCount, error: assignError } = await supabase.rpc('assign_catalog_product_skus');
      if (assignError) throw assignError;
      const { data: rows, error: readError } = await supabase.from('catalog_products').select('id,sku').eq('organization_id', organizationId);
      if (readError) throw readError;
      const skuById = new Map((rows || []).map((row) => [row.id, row.sku]));
      setData((current) => ({ ...current, catalog: current.catalog.map((item) => ({ ...item, sku: skuById.get(item.id) || item.sku })) }));
      setLegacySkuCount((rows || []).filter((row) => !/^[A-Z]{2}\d{3,}$/.test(String(row.sku || ''))).length);
      setStandardProductsRevision((revision) => revision + 1);
      setSkuStatusMessage(`${Number(changedCount) || 0} códigos asignados. El ID interno de cada producto se conservó.`);
      setSkuStatus('ready');
    } catch (error: any) {
      setSkuStatusMessage(error?.message || 'No se pudieron asignar los códigos.');
      setSkuStatus('error');
    }
  };

  const savePricing = async (item: any, draft: PricingDraft) => {
    if (!canEditPrices) throw new Error('Tu perfil no puede editar precios del catálogo.');
    if (!supabase || !organizationId) throw new Error('No hay conexión con el catálogo compartido.');
    const price = amount(draft.normal, true);
    const installPrice = amount(draft.installation);
    const corporatePrice = amount(draft.corporate);
    if (!Number.isFinite(price) || Number.isNaN(installPrice) || Number.isNaN(corporatePrice)) return false;

    const originalScales: any[] = Array.isArray(item.priceScales) ? item.priceScales : [];
    const tierRows = draft.tiers.map((tier) => {
      const qty = amount(tier.min_qty, true)!;
      const old = originalScales.find((scale) => scale.option == null && Number(scale.qty) === qty) || {};
      const pvp = amount(tier.normal);
      const price_inst = amount(tier.installation);
      const price_corp = amount(tier.corporate);
      const next = { ...old, qty, pvp, price_inst, price_corp };
      if (Object.prototype.hasOwnProperty.call(old, 'price') && old.option == null) next.price = pvp;
      return next;
    }).sort((a, b) => a.qty - b.qty);
    const preservedScales = originalScales.filter((scale) => scale.qty == null || scale.option != null);
    const priceScales = [...tierRows, ...preservedScales];
    let request = supabase.from('catalog_products').update({ price, price_inst: installPrice, price_corp: corporatePrice, price_scales: priceScales, updated_at: new Date().toISOString() }).eq('id', item.id).eq('organization_id', organizationId);
    if (item.updatedAt) request = request.eq('updated_at', item.updatedAt);
    const { data: savedRow, error } = await request.select('id').maybeSingle();
    if (error) throw new Error(`No se guardó la tarifa: ${error.message}`);
    if (!savedRow) throw new Error('No se guardó la tarifa. Revisa tus permisos o vuelve a cargar el catálogo si la ficha cambió.');

    update('catalog', item.id, {
      price, installPrice, corporatePrice, priceScales,
      tiers: tierRows.map((tier) => ({ min_qty: tier.qty, unit_price: tier.pvp, install_unit_price: tier.price_inst, corporate_unit_price: tier.price_corp })),
      confirmed: item.published !== false,
    });
    return true;
  };

  const deleteProduct = async (item: { id: string; name: string }) => {
    if (!canDeleteProducts || !supabase || !organizationId) return;
    if (!window.confirm(`¿Eliminar “${item.name}” del catálogo? Si tiene ventas o vínculos, la base conservará su historial.`)) return;
    const { data: deleted, error } = await supabase.from('catalog_products')
      .delete().eq('id', item.id).eq('organization_id', organizationId).select('id').maybeSingle();
    if (error || !deleted) {
      window.alert(`No se pudo eliminar el artículo: ${error?.message || 'comprueba tus permisos.'}`);
      return;
    }
    setData((current) => ({ ...current, catalog: current.catalog.filter((row) => row.id !== item.id) }));
    setStandardProductsRevision((revision) => revision + 1);
  };

  return <AppFrame area="operations">
    <div className="catalog-page">
      <PageHeading
        eyebrow="CATÁLOGO DE OPERACIONES"
        title="Catálogo de productos y artículos"
        description="Consulta artículos por familia y administra las fichas y tarifas según los permisos de tu perfil."
      />
      <ModuleSubTabs tabs={CATALOG_SUB_TABS} ariaLabel="Secciones de catálogo" />
      {currentCatalog?.error && <p role="alert">{currentCatalog.error}</p>}

      <section className="catalog-overview" aria-label="Resumen del catálogo">
        <article className="panel"><span><Layers3 size={17}/></span><div><small>FAMILIAS DISPONIBLES</small><b><NumberTicker value={families.length}/></b><small>Categorías organizadas</small></div></article>
        <article className="panel"><span><Grid2X2 size={17}/></span><div><small>{showCategoryGrid ? 'PRODUCTOS CATALOGADOS' : isSearchActive || !selectedFamily ? 'RESULTADOS EN VISTA' : `PRODUCTOS EN ${selectedFamily?.toUpperCase()}`}</small><b><NumberTicker value={showCategoryGrid ? productCatalog.length : filtered.length}/></b><small>{showCategoryGrid ? `En ${families.length} familias` : `${filtered.length} de ${productCatalog.length} productos`}</small></div></article>
        <article className="panel catalog-service-overview"><span><BriefcaseBusiness size={17}/></span><div><small>SERVICIOS PUBLICADOS</small><b><NumberTicker value={serviceCount}/></b><small>Paquetes conectados con POS</small></div></article>
      </section>

      {canEditProducts && skuStatus !== 'hidden' && <section className={`catalog-sku-panel panel${legacySkuCount ? ' has-pending' : ''}`} aria-label="Códigos de identificación del catálogo">
        <span className="catalog-sku-panel-icon"><ScanLine size={18}/></span>
        <div className="catalog-sku-panel-copy">
          <b>{skuStatus === 'loading' ? 'Comprobando códigos del catálogo…' : skuStatus === 'saving' ? 'Asignando códigos cortos…' : legacySkuCount ? `${legacySkuCount} productos necesitan un código corto` : 'Códigos de producto listos para buscar y escanear'}</b>
          <span>PI = importados · PS = estándar · PF = físicos · SV = servicios. El código de barras Code 128 se genera automáticamente desde el SKU vigente y se actualiza si cambia.</span>
          {skuStatusMessage && <small className={skuStatus === 'error' ? 'is-error' : 'is-success'} role={skuStatus === 'error' ? 'alert' : 'status'}>{skuStatusMessage}</small>}
        </div>
        {legacySkuCount > 0 && <button className="button button-outline catalog-sku-assign" type="button" disabled={skuStatus === 'saving' || skuStatus === 'loading'} onClick={() => void assignShortProductCodes()}><ScanLine size={15}/> Asignar códigos a {legacySkuCount}</button>}
      </section>}

      <section className="panel" aria-labelledby="catalog-health-title" style={{ display: 'grid', gap: 12, minWidth: 0, maxWidth: '100%', padding: '14px 16px', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, minWidth: 0 }}>
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <h2 id="catalog-health-title" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0, fontSize: 15 }}><BadgeCheck size={17}/> Salud comercial</h2>
            <p style={{ margin: '4px 0 0', color: 'var(--vc-muted,#777986)', fontSize: 11, lineHeight: 1.5 }}>{healthSummary.needsAttention} de {healthSummary.total} artículos publicados requieren revisión antes de venderse.{healthSummary.uncheckedInventory ? ` ${healthSummary.uncheckedInventory} vínculo(s) físicos todavía no se pueden comprobar.` : ''}</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10, minWidth: 0 }}>
            <label className="catalog-sort">Mostrar productos
              <select aria-label="Filtrar productos por salud comercial" value={healthFilter} onChange={(event) => setHealthFilter(event.target.value as CommercialHealthFilter)}>
                <option value="all">Todos</option><option value="attention">Requieren atención</option><option value="healthy">En regla</option>
              </select>
            </label>
            {healthBranches.length > 0 && <label className="catalog-sort">Sucursal de inventario
              <select aria-label="Comprobar vínculos para sucursal" value={selectedHealthBranch?.id || 'all'} onChange={(event) => setInventoryHealthBranchId(event.target.value)}>
                <option value="all">Cualquier sucursal</option>{healthBranches.map((branch: any) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
              </select>
            </label>}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,165px),1fr))', gap: 8, minWidth: 0 }}>
          <span className="catalog-category-badge" style={{ padding: '7px 9px' }}>Sin tarifa base o escala: {healthSummary.missingPrice}</span>
          <span className="catalog-category-badge" style={{ padding: '7px 9px' }}>Sin precios de opciones: {healthSummary.missingOptions}</span>
          <span className="catalog-category-badge" style={{ padding: '7px 9px' }}>Sin vínculo en sucursal: {healthSummary.missingInventory}</span>
        </div>
        {healthSummary.services.length > 0 && <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, minWidth: 0 }}>
          <p className="catalog-rate-feedback error" role="status" style={{ minWidth: 0, flex: '1 1 280px' }}>
            <AlertTriangle size={13}/> Servicios publicados que requieren revisión: {healthSummary.services.slice(0, 4).map((item) => item.name).join(', ')}{healthSummary.services.length > 4 ? ` y ${healthSummary.services.length - 4} más` : ''}.
          </p>
          <Link className="catalog-product-details-button" to="/operaciones/servicios">Revisar servicios</Link>
        </div>}
        {healthSummary.standardProducts.length > 0 && <p style={{ margin: 0, color: 'var(--vc-muted,#777986)', fontSize: 10 }}>Hay {healthSummary.standardProducts.length} plantilla(s) publicada(s) con tarifa incompleta; sus fichas están marcadas en Productos Estándar / Personalizados.</p>}
        {inventoryLinkStatus === 'loading' && <p role="status" style={{ margin: 0, color: 'var(--vc-muted,#777986)', fontSize: 10 }}>Comprobando vínculos de inventario por sucursal…</p>}
        {(inventoryLinkStatus === 'error' || inventoryLinkStatus === 'unavailable') && <p role="status" style={{ display: 'flex', gap: 6, margin: 0, color: 'var(--vc-muted,#777986)', fontSize: 10, overflowWrap: 'anywhere' }}><AlertTriangle size={13}/> No se pudo comprobar el vínculo de inventario; el recuento de faltantes puede estar incompleto.{inventoryLinkError ? ` ${inventoryLinkError}` : ''}</p>}
        {healthSummary.uncheckedInventory > 0 && inventoryLinkStatus === 'loading' && <small>{healthSummary.uncheckedInventory} producto(s) físico(s) quedarán por validar cuando termine la consulta.</small>}
      </section>

      <StandardCustomProducts key={standardProductsRevision} editable={canEditProducts} editablePrices={canEditPrices} commercialHealthById={commercialHealthById} healthFilter={healthFilter} />

      {/* Main Exploration Section */}
      <section className="catalog-browser panel" aria-label="Exploración por categorías y búsqueda">
        <div className="catalog-toolbar">
          <label className="search-box">
            <Search size={17}/>
            <input
              aria-label="Buscar en el catálogo"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={selectedFamily ? `Buscar en ${selectedFamily} o escribe para filtrar…` : "Busca por nombre, SKU o etiquetas, como «carnet clip»…"}
            />
            {search && <button type="button" onClick={() => setSearch('')} aria-label="Limpiar búsqueda"><X size={16}/></button>}
          </label>
          <div className="catalog-toolbar-actions">
            {!showCategoryGrid && (
              <button
                type="button"
                className="catalog-back-to-categories"
                onClick={() => { setSelectedFamily(null); setSearch(''); setRateFilter('all'); setHealthFilter('all'); }}
              >
                <Layers3 size={14}/> Todas las categorías
              </button>
            )}
            <span><SlidersHorizontal size={14}/>{showCategoryGrid ? `${families.length} categorías` : `${filtered.length} productos`}</span>
          </div>
        </div>

        <RateSelector items={candidates} value={rateFilter} onChange={setRateFilter}/>

        {/* Category Pills Quick Strip (shown when inside a category or searching) */}
        {!showCategoryGrid && (
          <div className="catalog-family-chips-scroll" role="group" aria-label="Cambiar de categoría">
            <button
              type="button"
              className={selectedFamily === null ? 'active' : ''}
              onClick={() => setSelectedFamily(null)}
            >
              Ver todas <i>{familyCounts.total}</i>
            </button>
            {families.filter(fam => familyCounts.counts.has(fam) || fam === selectedFamily).map((fam) => (
              <button
                type="button"
                key={fam}
                className={selectedFamily === fam ? 'active' : ''}
                onClick={() => setSelectedFamily(fam)}
              >
                {fam}
                <i>{familyCounts.counts.get(fam) || 0}</i>
              </button>
            ))}
          </div>
        )}

        {/* View Tools & Sorting (visible when viewing products) */}
        {!showCategoryGrid && (
          <div className="catalog-view-tools">
            <label className="catalog-sort">
              Ordenar por
              <select aria-label="Ordenar productos" value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                <option value="name">Nombre A–Z</option>
                <option value="family">Familia y nombre</option>
                <option value="price-low">Precio: menor primero</option>
                <option value="price-high">Precio: mayor primero</option>
              </select>
            </label>
            <div className="catalog-view-switch" role="group" aria-label="Modo de visualización">
              {catalogViewOptions.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-label={`Vista ${label.toLocaleLowerCase('es')}`}
                  aria-pressed={view === id}
                  className={view === id ? 'active' : ''}
                  onClick={() => setCatalogView(id)}
                >
                  <Icon size={14}/>
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <button
              className={`catalog-group-toggle${groupByFamily ? ' active' : ''}`}
              type="button"
              aria-pressed={groupByFamily}
              onClick={() => setGroupByFamily((current) => !current)}
            >
              <Layers3 size={14}/>
              {groupByFamily ? 'Agrupado por familia' : 'Sin agrupar'}
            </button>
          </div>
        )}
      </section>

      {/* 1. CATEGORY GRID VIEW (Default / Category-First Landing) */}
      {showCategoryGrid && (
        <section className="catalog-categories-section" aria-label="Selecciona una categoría">
          <div className="catalog-categories-heading">
            <div className="catalog-categories-heading-copy">
              <span className="eyebrow">NAVEGACIÓN POR CATEGORÍA</span>
              <h3>Explora los productos por familia</h3>
              <p>Elige una familia o usa el filtro de tarifas para comparar productos de todo el catálogo.</p>
            </div>
            <button
              type="button"
              className="button button-outline catalog-view-all-btn"
              onClick={() => setSelectedFamily('Todas')}
            >
              <Grid2X2 size={14}/> Ver catálogo completo ({productCatalog.length})
            </button>
          </div>

          <div className="catalog-categories-grid">
            {categoryCards.map((cat) => (
              <button
                key={cat.family}
                type="button"
                className="catalog-category-card"
                onClick={() => setSelectedFamily(cat.family)}
              >
                <div className="catalog-category-thumb">
                  {cat.image ? (
                    <img src={cat.image} alt={cat.family} loading="lazy" />
                  ) : (
                    <Layers3 size={24}/>
                  )}
                </div>
                <div className="catalog-category-info">
                  <div className="catalog-category-name-row">
                    <b>{cat.family}</b>
                    <ArrowRight size={14} className="catalog-category-arrow"/>
                  </div>
                  <div className="catalog-category-meta">
                    <span className="catalog-category-badge">{cat.count} {cat.count === 1 ? 'producto' : 'productos'}</span>
                    {cat.minPrice > 0 && (
                      <span className="catalog-category-price">Desde {formatMoney(cat.minPrice)}</span>
                    )}
                  </div>
                  <SpecialRates items={cat.items}/>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* 2. CATEGORY DRILLDOWN / SEARCH RESULTS VIEW */}
      {!showCategoryGrid && (
        <>
          {selectedFamily && selectedFamily !== 'Todas' && (
            <div className="catalog-active-family-header">
              <button
                type="button"
                className="catalog-back-button"
                onClick={() => { setSelectedFamily(null); setSearch(''); }}
              >
                <ChevronLeft size={16}/> Volver a categorías
              </button>
              <div className="catalog-active-family-title">
                <span className="catalog-family-icon"><Layers3 size={18}/></span>
                <div>
                  <h2>{selectedFamily}</h2>
                  <small>{filtered.length} {filtered.length === 1 ? 'producto disponible en esta categoría' : 'productos disponibles en esta categoría'}</small>
                </div>
              </div>
            </div>
          )}

          <InventoryPager data={pagination} scope="catálogo" noun="productos"/>
          {pageGroups.length ? pageGroups.map(({family, items, total}) => (
            <section className={`panel catalog-family catalog-view-${view}`} key={family}>
              {(groupByFamily || selectedFamily === null || selectedFamily === 'Todas') && (
                <header>
                  <div>
                    <span className="catalog-family-icon"><Layers3 size={17}/></span>
                    <span>
                      <h2>{family}</h2>
                      <small>{total} {total === 1 ? 'producto' : 'productos'}</small>
                    </span>
                  </div>
                </header>
              )}
              <div className="catalog-products" data-rate={rateFilter}>
                {items.map((item) => (
                  <article className="catalog-product-card" key={item.id}>
                    <div className="catalog-product-identity">
                      <img src={item.image} alt={`Referencia de ${item.name}`} loading="lazy"/>
                      <div className="catalog-product-title-block">
                        <b>{item.name}</b>
                        <small>
                          {item.mode === 'area' ? 'Tarifa por m²' : `Tarifa por ${item.unit || 'unidad'}`}
                          {item.published === false ? ' · Borrador' : ''}
                          {item.description ? ` · ${item.description}` : ''}
                        </small>
                        {(commercialHealthById[item.id] || []).length > 0 && <small className="catalog-rate-feedback error" title={(commercialHealthById[item.id] || []).map((issue) => commercialIssueLabel(issue, selectedHealthBranch?.name)).join('. ')}><AlertTriangle size={12}/> Requiere revisión: {(commercialHealthById[item.id] || []).map((issue) => commercialIssueLabel(issue, selectedHealthBranch?.name)).join('; ')}</small>}
                        <span className="catalog-product-row-actions">
                          <CatalogProductCode value={item.sku || item.id} showBarcode barcodeValue={item.sku || ''}/>
                          <button
                            className="catalog-product-details-button"
                            type="button"
                            onClick={() => setSelectedProduct(item)}
                          >
                            <FileText size={13}/> Ver ficha
                          </button>
                          {canDeleteProducts && <button className="catalog-product-details-button" type="button" onClick={() => void deleteProduct(item)} aria-label={`Eliminar ${item.name}`} title="Eliminar artículo"><Trash2 size={13}/></button>}
                        </span>
                      </div>
                    </div>
                    <CatalogPricingEditor key={JSON.stringify(makePricingDraft(item))} cache={drafts} item={item} editable={canEditPrices} onSave={(draft) => savePricing(item, draft)}/>
                  </article>
                ))}
              </div>
            </section>
          )) : (
            <section className="panel catalog-no-results">
              <Search size={23}/>
              <b>No hay productos que coincidan</b>
              <span>{rateFilter !== "all" ? "No hay coincidencias para esta tarifa con los filtros actuales." : search ? `No encontramos coincidencias para "${search}". Prueba otro término o regresa a las categorías.` : 'Esta categoría no tiene productos disponibles actualmente.'}</span>
              <button
                className="button button-outline"
                type="button"
                onClick={() => { setSearch(''); setSelectedFamily(null); setRateFilter('all'); setHealthFilter('all'); }}
              >
                Volver a todas las categorías
              </button>
            </section>
          )}
          <InventoryPager data={pagination} scope="catálogo" noun="productos" bottom/>
        </>
      )}

      {canEditPrices && <div className="notice-box">
        <span><CircleHelp size={17}/></span>
        <div>
          <b>Cómo editar tarifas y modalidades</b>
          <p>Escribe el precio base normal, con instalación o corporativo y pulsa “Guardar tarifas”. En “Editar escalas” añade umbrales de cantidad o m²; deja en blanco una modalidad de la escala para que herede el precio base. Ningún cambio afecta al cotizador hasta que guardes.</p>
        </div>
      </div>}

      <CatalogProductDetailDialog product={selectedProduct} onClose={() => setSelectedProduct(null)}/>
    </div>
  </AppFrame>;
}

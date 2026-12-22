import { InventoryPager, useInventoryPages } from '../../components/inventory/InventoryPager';
import { RateSelector, SpecialRates } from '../../components/RateSelector';
import { matchesRate, previewRate, type RateFilter } from '../../lib/rateFilter';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Grid2X2,
  Image as ImageIcon,
  Layers3,
  List,
  Percent,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ScanLine,
  Search,
  SlidersHorizontal,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppFrame, PageHeading } from '../../app/layout';
import { formatMoney, mapRemoteCatalogProduct, useWorkspace } from '../../app/workspace';
import { useAuth } from '../../auth/AuthProvider';
import { CATALOG_SUB_TABS, ModuleSubTabs } from '../../components/ui/ModuleSubTabs';
import { Dialog, useConfirm } from '../../components/ui/OperationalKit';
import { supabase } from '../../lib/supabaseClient';
import { getCatalogCommercialHealthIssues, type CatalogCommercialHealthIssue } from '../../public-site/storefrontCatalog';
import { StandardCustomProducts } from './StandardCustomProducts';
import {
  CatalogProductCode,
  CatalogProductDetailDialog,
  printProductBarcodeLabel,
} from './CatalogProductDetailDialog';
import './catalog-page.css';

type PriceTierDraft = { min_qty: string; normal: string; installation: string; corporate: string };
type PricingDraft = { normal: string; installation: string; corporate: string; tiers: PriceTierDraft[] };
type CatalogView = 'table' | 'cards' | 'list';
type CatalogTab = 'tarifario' | 'modelos';
type PublishFilter = 'all' | 'published' | 'draft';
type CommercialHealthFilter = 'all' | 'attention' | 'healthy';
type InventoryLinkStatus = 'loading' | 'ready' | 'error' | 'unavailable';
type PricingCache = Map<string, { signature: string; draft: PricingDraft }>;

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

const SORT_OPTIONS = ['name', 'family', 'price-low', 'price-high'] as const;

const slugify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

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

function validatePricingDraft(draft: PricingDraft) {
  const normalizedTiers = draft.tiers.map((tier) => ({
    qty: amount(tier.min_qty, true),
    pvp: amount(tier.normal),
    price_inst: amount(tier.installation),
    price_corp: amount(tier.corporate),
  }));
  const quantities = normalizedTiers.map((tier) => tier.qty);
  const invalidTier =
    normalizedTiers.some(
      (tier) =>
        !Number.isFinite(tier.qty) ||
        tier.qty! <= 0 ||
        [tier.pvp, tier.price_inst, tier.price_corp].some((price) => Number.isNaN(price)),
    ) || new Set(quantities).size !== quantities.length;
  const validBase =
    Number.isFinite(amount(draft.normal, true)) &&
    !Number.isNaN(amount(draft.installation)) &&
    !Number.isNaN(amount(draft.corporate));
  return { normalizedTiers, invalidTier, validBase };
}

function adjustPriceValue(raw: string, mode: 'percent' | 'fixed', delta: number, roundToTwo: boolean) {
  if (!raw.trim()) return raw;
  const current = Number(raw);
  if (!Number.isFinite(current) || current <= 0) return raw;
  const computed = mode === 'percent' ? current * (1 + delta / 100) : current + delta;
  const factor = roundToTwo ? 100 : 10000;
  const minValue = roundToTwo ? 0.01 : 0.0001;
  const rounded = Math.round(Math.max(minValue, computed) * factor) / factor;
  return String(Math.max(minValue, rounded));
}

const normalizeCatalogSearchText = (value: unknown) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es');

function normalizeDialogProduct(item: any) {
  if (!item) return null;
  return {
    ...item,
    product_kind: item.product_kind ?? item.productKind,
    custom_options: item.custom_options ?? item.customOptions,
    price_inst: item.price_inst ?? item.installPrice,
    price_corp: item.price_corp ?? item.corporatePrice,
    price_scales: item.price_scales ?? item.priceScales,
    is_published: item.is_published ?? item.published,
    image_url: item.image_url ?? item.image,
  };
}

function buildPriceScalesFromDraft(item: any, draft: PricingDraft) {
  const originalScales: any[] = Array.isArray(item.priceScales) ? item.priceScales : [];
  const tierRows = draft.tiers
    .map((tier) => {
      const qty = amount(tier.min_qty, true)!;
      const old = originalScales.find((scale) => scale.option == null && Number(scale.qty) === qty) || {};
      const pvp = amount(tier.normal);
      const price_inst = amount(tier.installation);
      const price_corp = amount(tier.corporate);
      const next = { ...old, qty, pvp, price_inst, price_corp };
      if (Object.prototype.hasOwnProperty.call(old, 'price') && old.option == null) next.price = pvp;
      return next;
    })
    .sort((a, b) => a.qty - b.qty);
  const preservedScales = originalScales.filter((scale) => scale.qty == null || scale.option != null);
  return { tierRows, priceScales: [...tierRows, ...preservedScales] };
}

export function CatalogPricingEditor({
  item,
  editable,
  onSave,
  cache,
  externalDraft,
  onDraftChange,
}: {
  cache?: PricingCache;
  item: any;
  editable: boolean;
  onSave: (draft: PricingDraft) => Promise<boolean>;
  externalDraft?: PricingDraft;
  onDraftChange?: (itemId: string, nextDraft: PricingDraft | null) => void;
}) {
  const initial = useMemo(() => makePricingDraft(item), [item]);
  const signature = JSON.stringify(initial);
  const [expanded, setExpanded] = useState(false);
  const [localDraft, setLocalDraft] = useState<PricingDraft>(() => {
    if (onDraftChange) return initial;
    const pending = cache?.get(item.id);
    return pending?.signature === signature ? pending.draft : initial;
  });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const controlled = Boolean(onDraftChange);
  const draft = controlled ? (externalDraft ?? initial) : localDraft;
  const dirty = signature !== JSON.stringify(draft);

  useEffect(() => {
    if (controlled) return;
    if (signature === JSON.stringify(localDraft)) cache?.delete(item.id);
    else cache?.set(item.id, { signature, draft: localDraft });
  }, [cache, item.id, signature, localDraft, controlled]);

  const applyDraft = (updater: PricingDraft | ((current: PricingDraft) => PricingDraft)) => {
    const next = typeof updater === 'function' ? updater(draft) : updater;
    const nextDirty = signature !== JSON.stringify(next);
    if (onDraftChange) {
      onDraftChange(item.id, nextDirty ? next : null);
    } else {
      setLocalDraft(next);
    }
    setSaved(false);
    setError('');
  };

  const resetDraft = () => {
    if (onDraftChange) onDraftChange(item.id, null);
    else setLocalDraft(initial);
    cache?.delete(item.id);
    setError('');
    setSaved(false);
  };

  const unit = item.mode === 'area' || item.calc_type === 'm2' ? 'm²' : (item.unit || 'unidad');
  const { invalidTier, validBase } = validatePricingDraft(draft);

  const setRate = (field: 'normal' | 'installation' | 'corporate', value: string) =>
    applyDraft((current) => ({ ...current, [field]: value }));

  const setTier = (index: number, field: keyof PriceTierDraft, value: string) =>
    applyDraft((current) => ({
      ...current,
      tiers: current.tiers.map((tier, row) => (row === index ? { ...tier, [field]: value } : tier)),
    }));

  const addTier = () => {
    const last = Math.max(0, ...draft.tiers.map((tier) => Number(tier.min_qty) || 0));
    applyDraft((current) => ({
      ...current,
      tiers: [...current.tiers, { min_qty: String(last + 1), normal: '', installation: '', corporate: '' }],
    }));
  };

  const save = async () => {
    if (!editable || saving) return;
    if (!validBase || invalidTier) {
      setError(
        invalidTier
          ? 'Revisa los umbrales y tarifas: deben ser mayores que cero y únicos. Deja vacías las modalidades que heredan el precio base.'
          : 'El precio normal debe ser mayor que cero. Las otras modalidades pueden quedar vacías o ser mayores que cero.',
      );
      return;
    }
    setSaving(true);
    setError('');
    try {
      const ok = await onSave(draft);
      if (ok) {
        cache?.delete(item.id);
        onDraftChange?.(item.id, null);
        setSaved(true);
        toast.success('Tarifas guardadas');
      }
    } catch (saveError: any) {
      setError(saveError?.message || 'No se pudo guardar la lista de precios.');
    } finally {
      setSaving(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!editable) return;
    if (event.key === 'Enter' && dirty && validBase && !invalidTier && !saving) {
      event.preventDefault();
      void save();
    } else if (event.key === 'Escape' && dirty && !saving) {
      event.preventDefault();
      resetDraft();
    }
  };

  const input = (label: string, kind: string, value: string, onChange: (value: string) => void) => (
    <label className="catalog-rate-field" data-kind={kind}>
      <span>{label}</span>
      <span className="catalog-rate-input">
        <span aria-hidden="true">$</span>
        <input
          aria-label={`${label} de ${item.name}`}
          type="number"
          min="0.0001"
          step="0.0001"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Sin tarifa"
          disabled={!editable}
        />
      </span>
    </label>
  );

  return (
    <div className={`catalog-pricing-editor${dirty ? ' is-dirty' : ''}`}>
      <div className="catalog-product-prices">
        {input(`Normal (${unit})`, 'Normal', draft.normal, (value) => setRate('normal', value))}
        {input(`Con instalación (${unit})`, 'Con', draft.installation, (value) => setRate('installation', value))}
        {input(`Corporativo (${unit})`, 'Corporativo', draft.corporate, (value) => setRate('corporate', value))}
      </div>

      {editable && (
        <div className="catalog-pricing-actions">
          <details className="catalog-tier-editor" onToggle={(event) => setExpanded(event.currentTarget.open)}>
            <summary>
              <SlidersHorizontal size={15} strokeWidth={1.6} aria-hidden="true" />
              {draft.tiers.length ? `Editar escalas (${draft.tiers.length})` : `Añadir escalas por ${unit}`}
            </summary>
            {expanded && (
              <>
                <div className="catalog-tier-help">
                  Define desde qué cantidad o medida aplica cada tarifa. En productos por área, el umbral se mide en m² totales. Deja una celda vacía para heredar la tarifa base.
                </div>
                <div className="catalog-tier-table-wrap">
                  <table className="catalog-tier-table">
                    <thead>
                      <tr>
                        <th>Desde ({unit})</th>
                        <th>Normal</th>
                        <th>Con instalación</th>
                        <th>Corporativo</th>
                        <th>
                          <span className="sr-only">Quitar escala</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {draft.tiers.map((tier, index) => (
                        <tr key={`${item.id}-tier-${index}`}>
                          <td>
                            <input
                              aria-label={`Cantidad mínima de escala ${index + 1} para ${item.name}`}
                              type="number"
                              min="0.0001"
                              step="any"
                              value={tier.min_qty}
                              onChange={(event) => setTier(index, 'min_qty', event.target.value)}
                              onKeyDown={handleKeyDown}
                            />
                          </td>
                          <td>
                            <input
                              aria-label={`Precio normal desde ${tier.min_qty} ${unit} para ${item.name}`}
                              type="number"
                              min="0.0001"
                              step="0.0001"
                              value={tier.normal}
                              onChange={(event) => setTier(index, 'normal', event.target.value)}
                              onKeyDown={handleKeyDown}
                              placeholder="Base"
                            />
                          </td>
                          <td>
                            <input
                              aria-label={`Precio con instalación desde ${tier.min_qty} ${unit} para ${item.name}`}
                              type="number"
                              min="0.0001"
                              step="0.0001"
                              value={tier.installation}
                              onChange={(event) => setTier(index, 'installation', event.target.value)}
                              onKeyDown={handleKeyDown}
                              placeholder="Base"
                            />
                          </td>
                          <td>
                            <input
                              aria-label={`Precio corporativo desde ${tier.min_qty} ${unit} para ${item.name}`}
                              type="number"
                              min="0.0001"
                              step="0.0001"
                              value={tier.corporate}
                              onChange={(event) => setTier(index, 'corporate', event.target.value)}
                              onKeyDown={handleKeyDown}
                              placeholder="Base"
                            />
                          </td>
                          <td>
                            <button
                              className="catalog-tier-remove"
                              type="button"
                              aria-label={`Eliminar escala ${index + 1} para ${item.name}`}
                              onClick={() =>
                                applyDraft((current) => ({
                                  ...current,
                                  tiers: current.tiers.filter((_, row) => row !== index),
                                }))
                              }
                            >
                              <Trash2 size={15} strokeWidth={1.6} aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))}
                      {!draft.tiers.length && (
                        <tr>
                          <td colSpan={5} className="catalog-tier-empty">
                            Todavía no hay escalas. Agrega una para configurar tarifas por volumen o medida.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <button className="catalog-tier-add" type="button" onClick={addTier}>
                  <Plus size={15} strokeWidth={1.6} aria-hidden="true" /> Añadir escala
                </button>
              </>
            )}
          </details>

          <div className="catalog-save-controls">
            {dirty && (
              <button
                className="rate-discard"
                type="button"
                disabled={saving}
                onClick={resetDraft}
                title="Descartar cambios sin guardar (Escape)"
              >
                <RotateCcw size={14} strokeWidth={1.6} aria-hidden="true" /> Descartar
              </button>
            )}
            <button
              className={`rate-save${dirty ? ' is-ready' : ''}`}
              type="button"
              disabled={!dirty || !validBase || invalidTier || saving}
              onClick={() => void save()}
              title="Guardar las tres tarifas y sus escalas (Enter)"
            >
              <Check size={15} strokeWidth={1.7} aria-hidden="true" />
              {saving ? 'Guardando…' : saved && !dirty ? 'Guardado' : 'Guardar tarifas'}
            </button>
          </div>
        </div>
      )}

      {!editable && (
        <p className="catalog-rate-inheritance">
          Las escalas aplican al umbral correspondiente; una celda vacía hereda la tarifa base de su modalidad.
        </p>
      )}
      {error && (
        <p className="catalog-rate-feedback error" role="alert">
          {error}
        </p>
      )}
      {saved && !dirty && !error && (
        <p className="catalog-rate-feedback success" role="status">
          Tarifas actualizadas en el catálogo y el cotizador.
        </p>
      )}
    </div>
  );
}

export function CatalogPage() {
  const { data, update, setData, refreshRemote } = useWorkspace();
  const { organizationId, hasPermission } = useAuth();
  const confirm = useConfirm();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab: CatalogTab = searchParams.get('tab') === 'modelos' ? 'modelos' : 'tarifario';
  const selectedFamily = searchParams.get('familia');
  const search = searchParams.get('q') || '';
  const rawSort = searchParams.get('orden') || 'name';
  const sortBy = (SORT_OPTIONS as readonly string[]).includes(rawSort) ? rawSort : 'name';
  const rawPublishFilter = searchParams.get('estado') || 'all';
  const publishFilter: PublishFilter =
    rawPublishFilter === 'published' || rawPublishFilter === 'draft' ? rawPublishFilter : 'all';

  const [groupByFamily, setGroupByFamily] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [inventoryLinks, setInventoryLinks] = useState<any[]>([]);
  const [inventoryLinkStatus, setInventoryLinkStatus] = useState<InventoryLinkStatus>('loading');
  const [inventoryLinkError, setInventoryLinkError] = useState('');
  const [inventoryHealthBranchId, setInventoryHealthBranchId] = useState('all');
  const [rateFilter, setRateFilter] = useState<RateFilter>('all');
  const [healthFilter, setHealthFilter] = useState<CommercialHealthFilter>('all');
  const [skuStatus, setSkuStatus] = useState<'hidden' | 'loading' | 'ready' | 'saving' | 'error'>('loading');
  const [legacySkuCount, setLegacySkuCount] = useState(0);
  const [skuStatusMessage, setSkuStatusMessage] = useState('');
  const [standardProductsRevision, setStandardProductsRevision] = useState(0);
  const [createStandardOpen, setCreateStandardOpen] = useState(false);
  const [editStandardProductId, setEditStandardProductId] = useState<string | null>(null);
  const [internalCatalog, setInternalCatalog] = useState<{
    organizationId: string;
    items: ReturnType<typeof mapRemoteCatalogProduct>[];
    error?: string;
  } | null>(null);
  const [pendingPriceDrafts, setPendingPriceDrafts] = useState<Record<string, PricingDraft>>({});
  const [batchSaving, setBatchSaving] = useState(false);
  const [expandedTierRowId, setExpandedTierRowId] = useState<string | null>(null);
  const [togglingPublishId, setTogglingPublishId] = useState<string | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);

  // Bulk adjustment dialog state
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [bulkMode, setBulkMode] = useState<'percent' | 'fixed'>('percent');
  const [bulkValue, setBulkValue] = useState('');
  const [bulkFields, setBulkFields] = useState({ normal: true, installation: false, corporate: false });
  const [bulkRoundTwo, setBulkRoundTwo] = useState(true);

  const [view, setView] = useState<CatalogView>(() => {
    try {
      const saved = window.localStorage.getItem('visualcorp.catalog.view.v1');
      return catalogViewOptions.some((option) => option.id === saved) ? (saved as CatalogView) : 'table';
    } catch {
      return 'table';
    }
  });

  const canEditPrices = hasPermission('catalog_admin', 'edit_prices', null);
  const canEditProducts = hasPermission('catalog_admin', 'edit', null);
  const canDeleteProducts = hasPermission('catalog_admin', 'delete_records', null);
  const canViewCatalog = hasPermission('catalog_admin', 'view');
  const canPublishWebsite = hasPermission('website', 'publish_content', null);
  const currentCatalog = internalCatalog?.organizationId === organizationId ? internalCatalog : null;
  const catalog = currentCatalog?.items?.length ? currentCatalog.items : data.catalog;

  const updateParams = useCallback(
    (patch: Record<string, string | null>, options?: { replace?: boolean }) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(patch)) {
            if (value == null || value === '') next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        options,
      );
    },
    [setSearchParams],
  );

  const setActiveTab = (tab: CatalogTab) => updateParams({ tab: tab === 'tarifario' ? null : tab });
  const setSelectedFamily = (family: string | null) => updateParams({ familia: family });
  const setSearch = (value: string) => updateParams({ q: value || null }, { replace: true });
  const setSortBy = (value: string) => updateParams({ orden: value === 'name' ? null : value }, { replace: true });
  const setPublishFilter = (value: PublishFilter) => updateParams({ estado: value === 'all' ? null : value });

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const order: CatalogTab[] = ['tarifario', 'modelos'];
    const currentIndex = order.indexOf(activeTab);
    let nextTab: CatalogTab | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') nextTab = order[(currentIndex + 1) % order.length];
    else if (event.key === 'Home') nextTab = order[0];
    else if (event.key === 'End') nextTab = order[order.length - 1];
    if (!nextTab) return;
    event.preventDefault();
    setActiveTab(nextTab);
    window.requestAnimationFrame(() => document.getElementById(`catalog-tab-${nextTab}`)?.focus());
  };

  const handleCreateStandard = () => {
    if (activeTab !== 'modelos') updateParams({ tab: 'modelos' });
    setCreateStandardOpen(true);
  };

  const handleOpenStandardEdit = (productId: string) => {
    setSelectedProduct(null);
    if (activeTab !== 'modelos') updateParams({ tab: 'modelos' });
    setEditStandardProductId(productId);
  };

  const productCatalog = useMemo(() => {
    const superseded = new Set(
      catalog
        .filter((item) => item.published !== false)
        .flatMap((item) => (item.customOptions?.quantity_pricing?.legacy_ids || []).filter((id: string) => id !== item.id)),
    );
    return catalog.filter(
      (item) => item.productKind !== 'service' && item.productKind !== 'standard_custom' && !(item.published === false && superseded.has(item.id)),
    );
  }, [catalog]);

  const standardModelCount = useMemo(
    () => catalog.filter((item) => item.productKind === 'standard_custom').length,
    [catalog],
  );
  const serviceCount = useMemo(
    () => catalog.filter((item) => item.productKind === 'service' && item.published !== false).length,
    [catalog],
  );
  const publishCounts = useMemo(
    () => ({
      all: productCatalog.length,
      published: productCatalog.filter((item) => item.published !== false).length,
      draft: productCatalog.filter((item) => item.published === false).length,
    }),
    [productCatalog],
  );

  const commercialCatalog = useMemo(() => catalog.filter((item) => item.published !== false), [catalog]);
  const healthBranches = useMemo(
    () => (data.branches || []).filter((branch: any) => hasPermission('catalog_admin', 'view', branch.id)),
    [data.branches, hasPermission],
  );
  const selectedHealthBranch = healthBranches.find((branch: any) => branch.id === inventoryHealthBranchId);
  const commercialHealthById = useMemo(
    () =>
      Object.fromEntries(
        commercialCatalog.map((item) => [
          item.id,
          getCatalogCommercialHealthIssues(
            item,
            inventoryLinkStatus === 'ready' ? inventoryLinks : null,
            selectedHealthBranch?.id || null,
          ),
        ]),
      ) as Record<string, CatalogCommercialHealthIssue[]>,
    [commercialCatalog, inventoryLinkStatus, inventoryLinks, selectedHealthBranch?.id],
  );
  const healthSummary = useMemo(() => {
    const items = commercialCatalog;
    const issueItems = items.filter((item) => (commercialHealthById[item.id] || []).length > 0);
    return {
      total: items.length,
      needsAttention: issueItems.length,
      missingPrice: issueItems.filter((item) => commercialHealthById[item.id]?.includes('missing-price')).length,
      missingOptions: issueItems.filter((item) => commercialHealthById[item.id]?.includes('missing-options')).length,
      missingInventory: issueItems.filter((item) => commercialHealthById[item.id]?.includes('missing-inventory-link')).length,
      uncheckedInventory:
        inventoryLinkStatus === 'ready'
          ? 0
          : items.filter((item) => String(item.productType || item.product_type || '').toLowerCase() === 'physical').length,
      services: issueItems.filter((item) => item.productKind === 'service'),
      standardProducts: issueItems.filter((item) => item.productKind === 'standard_custom'),
    };
  }, [commercialCatalog, commercialHealthById, inventoryLinkStatus]);

  const loadInternalCatalog = useCallback(
    async (signal?: AbortSignal) => {
      if (!supabase || !organizationId || !canViewCatalog) return;
      let query = supabase
        .from('catalog_products')
        .select(
          'id,sku,name,slug,description,product_type,category_id,subcategory,calc_type,price,price_inst,price_corp,price_scales,custom_options,is_published,image_url,images,features,product_kind,updated_at',
        )
        .eq('organization_id', organizationId)
        .order('id');
      if (signal) query = query.abortSignal(signal);
      const { data: rows, error } = await query;
      if (signal?.aborted) return;
      if (error) {
        setInternalCatalog({ organizationId, items: [], error: 'No se pudieron cargar las fichas del catálogo.' });
        return;
      }
      setInternalCatalog({
        organizationId,
        items: (rows || []).map((row) => ({
          ...mapRemoteCatalogProduct({ ...row, category: row.subcategory || row.category_id, image: row.image_url }),
          rawCalcType: row.calc_type,
          published: row.is_published,
          confirmed: row.is_published && Number(row.price) > 0,
          updatedAt: row.updated_at,
        })),
      });
    },
    [organizationId, canViewCatalog],
  );

  useEffect(() => {
    if (!supabase || !organizationId || !canViewCatalog) return;
    const controller = new AbortController();
    void loadInternalCatalog(controller.signal);
    return () => controller.abort();
  }, [organizationId, canViewCatalog, loadInternalCatalog]);

  useEffect(() => {
    if (!supabase || !organizationId || !canViewCatalog) {
      setInventoryLinkStatus('unavailable');
      return;
    }
    let active = true;
    setInventoryLinkStatus('loading');
    setInventoryLinkError('');
    void supabase
      .from('catalog_inventory_links')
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
    return () => {
      active = false;
    };
  }, [organizationId, canViewCatalog]);

  useEffect(() => {
    let active = true;
    if (!supabase || !organizationId || !canEditProducts) {
      setSkuStatus('hidden');
      return () => {
        active = false;
      };
    }
    setSkuStatus('loading');
    void supabase
      .from('catalog_products')
      .select('id,sku')
      .eq('organization_id', organizationId)
      .then(({ data: rows, error }) => {
        if (!active) return;
        if (error) {
          setSkuStatusMessage('No se pudo comprobar el estado de los códigos del catálogo.');
          setSkuStatus('error');
          return;
        }
        setLegacySkuCount((rows || []).filter((row) => !/^[A-Z]{2}\d{3,}$/.test(String(row.sku || ''))).length);
        setSkuStatus('ready');
      });
    return () => {
      active = false;
    };
  }, [organizationId, canEditProducts]);

  const families = useMemo(
    () =>
      [...new Set<string>(productCatalog.map((item) => item.family?.trim() || 'General'))].sort((a, b) =>
        a.localeCompare(b, 'es'),
      ),
    [productCatalog],
  );

  const categoryCards = useMemo(() => {
    return families.map((fam) => {
      const items = productCatalog.filter((item) => (item.family?.trim() || 'General') === fam);
      const sampleItem = items.find((i) => i.image) || items[0];
      const prices = items.map((i) => Number(i.price)).filter((p) => Number.isFinite(p) && p > 0);
      const minPrice = prices.length ? Math.min(...prices) : 0;
      const draftsInFamily = items.filter((i) => i.published === false).length;
      return {
        family: fam,
        items,
        count: items.length,
        drafts: draftsInFamily,
        image: sampleItem?.image || '',
        minPrice,
      };
    });
  }, [productCatalog, families]);

  const isSearchActive = search.trim().length > 0;
  const isViewingCategory = selectedFamily !== null;
  const showCategoryGrid =
    rateFilter === 'all' && !isSearchActive && !isViewingCategory && healthFilter === 'all' && publishFilter === 'all';

  const searchIndex = useMemo(
    () =>
      new Map<string, string>(
        productCatalog.map((item) => [
          item.id,
          normalizeCatalogSearchText(
            `${item.name} ${item.family} ${item.description || ''} ${
              Array.isArray(item.customOptions?.search_tags) ? item.customOptions.search_tags.join(' ') : ''
            } ${item.unit || ''} ${item.sku || item.id || ''}`,
          ),
        ]),
      ),
    [productCatalog],
  );

  const searchMatches = useMemo(() => {
    const query = normalizeCatalogSearchText(search.trim());
    const words = query.split(/\s+/).filter(Boolean);
    return productCatalog.filter((item) => {
      if (publishFilter === 'published' && item.published === false) return false;
      if (publishFilter === 'draft' && item.published !== false) return false;
      const healthIssues = commercialHealthById[item.id] || [];
      const physicalHealthUnknown =
        String(item.productType || item.product_type || '').toLowerCase() === 'physical' &&
        inventoryLinkStatus !== 'ready';
      if (healthFilter !== 'all' && item.published === false) return false;
      if (healthFilter === 'attention' && healthIssues.length === 0) return false;
      if (healthFilter === 'healthy' && (healthIssues.length > 0 || physicalHealthUnknown)) return false;
      if (!query) return true;
      const text = searchIndex.get(item.id) || '';
      return words.every((word) => text.includes(word));
    });
  }, [searchIndex, productCatalog, search, publishFilter, healthFilter, commercialHealthById, inventoryLinkStatus]);

  const candidates = useMemo(
    () =>
      searchMatches.filter(
        (item) => !selectedFamily || selectedFamily === 'Todas' || (item.family?.trim() || 'General') === selectedFamily,
      ),
    [searchMatches, selectedFamily],
  );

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
    return candidates
      .filter((item) => matchesRate(item, rateFilter))
      .sort((a, b) => {
        if (sortBy === 'family') {
          return (a.family || 'General').localeCompare(b.family || 'General', 'es') || a.name.localeCompare(b.name, 'es');
        }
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
    for (const item of filtered) {
      const family = item.family?.trim() || 'General';
      groups.set(family, [...(groups.get(family) || []), item]);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'es'));
  }, [filtered, groupByFamily]);

  const ordered = useMemo(() => grouped.flatMap(([, items]) => items), [grouped]);
  const pagination = useInventoryPages(
    ordered,
    JSON.stringify([search, selectedFamily, sortBy, publishFilter, healthFilter, rateFilter, groupByFamily, selectedHealthBranch?.id]),
    'catalog',
  );
  let offset = 0;
  const pageGroups = grouped
    .map(([family, items]) => {
      const start = pagination.start - offset;
      offset += items.length;
      return { family, total: items.length, items: items.slice(Math.max(0, start), Math.max(0, start + pagination.size)) };
    })
    .filter((group) => group.items.length);

  const pendingEntries = useMemo(() => Object.entries(pendingPriceDrafts), [pendingPriceDrafts]);
  const pendingCount = pendingEntries.length;

  const setPendingDraft = useCallback((itemId: string, nextDraft: PricingDraft | null) => {
    setPendingPriceDrafts((current) => {
      if (nextDraft === null) {
        if (!(itemId in current)) return current;
        const next = { ...current };
        delete next[itemId];
        return next;
      }
      return { ...current, [itemId]: nextDraft };
    });
  }, []);

  const catalogById = useMemo(() => new Map<string, any>(productCatalog.map((item) => [item.id, item])), [productCatalog]);

  const updateRowDraftField = (item: any, field: 'normal' | 'installation' | 'corporate', value: string) => {
    const base = makePricingDraft(item);
    const current = pendingPriceDrafts[item.id] ?? base;
    const next: PricingDraft = { ...current, [field]: value };
    setPendingDraft(item.id, JSON.stringify(next) === JSON.stringify(base) ? null : next);
  };

  const updateRowTier = (item: any, index: number, field: keyof PriceTierDraft, value: string) => {
    const base = makePricingDraft(item);
    const current = pendingPriceDrafts[item.id] ?? base;
    const next: PricingDraft = {
      ...current,
      tiers: current.tiers.map((tier, row) => (row === index ? { ...tier, [field]: value } : tier)),
    };
    setPendingDraft(item.id, JSON.stringify(next) === JSON.stringify(base) ? null : next);
  };

  const addRowTier = (item: any) => {
    const base = makePricingDraft(item);
    const current = pendingPriceDrafts[item.id] ?? base;
    const last = Math.max(0, ...current.tiers.map((tier) => Number(tier.min_qty) || 0));
    setPendingDraft(item.id, {
      ...current,
      tiers: [...current.tiers, { min_qty: String(last + 1), normal: '', installation: '', corporate: '' }],
    });
  };

  const removeRowTier = (item: any, index: number) => {
    const base = makePricingDraft(item);
    const current = pendingPriceDrafts[item.id] ?? base;
    const next: PricingDraft = { ...current, tiers: current.tiers.filter((_, row) => row !== index) };
    setPendingDraft(item.id, JSON.stringify(next) === JSON.stringify(base) ? null : next);
  };

  const setCatalogView = (next: CatalogView) => {
    setView(next);
    try {
      window.localStorage.setItem('visualcorp.catalog.view.v1', next);
    } catch {
      /* Storage can be unavailable in private browsing. */
    }
  };

  const assignShortProductCodes = async () => {
    if (!supabase || !organizationId || !canEditProducts || skuStatus === 'saving') return;
    setSkuStatus('saving');
    setSkuStatusMessage('');
    try {
      const { data: changedCount, error: assignError } = await supabase.rpc('assign_catalog_product_skus');
      if (assignError) throw assignError;
      const { data: rows, error: readError } = await supabase
        .from('catalog_products')
        .select('id,sku')
        .eq('organization_id', organizationId);
      if (readError) throw readError;
      const skuById = new Map((rows || []).map((row) => [row.id, row.sku]));
      setData((current) => ({
        ...current,
        catalog: current.catalog.map((item) => ({ ...item, sku: skuById.get(item.id) || item.sku })),
      }));
      setInternalCatalog((current) =>
        current
          ? { ...current, items: current.items.map((item) => ({ ...item, sku: skuById.get(item.id) || item.sku })) }
          : current,
      );
      setLegacySkuCount((rows || []).filter((row) => !/^[A-Z]{2}\d{3,}$/.test(String(row.sku || ''))).length);
      setStandardProductsRevision((revision) => revision + 1);
      const count = Number(changedCount) || 0;
      setSkuStatusMessage(`${count} códigos asignados. El identificador interno de cada producto se conservó.`);
      setSkuStatus('ready');
      toast.success(`${count} códigos cortos asignados`);
    } catch (error: any) {
      setSkuStatusMessage(error?.message || 'No se pudieron asignar los códigos.');
      setSkuStatus('error');
    }
  };

  const savePricing = useCallback(
    async (item: any, draft: PricingDraft, skipGlobalRefresh = false) => {
      if (!canEditPrices) throw new Error('Tu perfil no puede editar precios del catálogo.');
      if (!supabase || !organizationId) throw new Error('No hay conexión con el catálogo compartido.');
      const { validBase, invalidTier } = validatePricingDraft(draft);
      if (!validBase || invalidTier) {
        throw new Error(
          invalidTier
            ? `Revisa las escalas de ${item.name}: umbrales únicos mayores que cero y tarifas válidas.`
            : `El precio normal de ${item.name} debe ser mayor que cero.`,
        );
      }
      const price = amount(draft.normal, true);
      const installPrice = amount(draft.installation);
      const corporatePrice = amount(draft.corporate);
      if (!Number.isFinite(price) || Number.isNaN(installPrice) || Number.isNaN(corporatePrice)) return false;

      const { tierRows, priceScales } = buildPriceScalesFromDraft(item, draft);
      const nextUpdatedAt = new Date().toISOString();
      let request = supabase
        .from('catalog_products')
        .update({ price, price_inst: installPrice, price_corp: corporatePrice, price_scales: priceScales, updated_at: nextUpdatedAt })
        .eq('id', item.id)
        .eq('organization_id', organizationId);
      if (item.updatedAt) request = request.eq('updated_at', item.updatedAt);
      const { data: savedRow, error } = await request.select('id,updated_at').maybeSingle();
      if (error) throw new Error(`No se guardó la tarifa de ${item.name}: ${error.message}`);
      if (!savedRow) throw new Error(`No se guardó la tarifa de ${item.name}. Revisa tus permisos o recarga si la ficha cambió.`);

      const patchedFields = {
        price,
        installPrice,
        corporatePrice,
        priceScales,
        tiers: tierRows.map((tier) => ({
          min_qty: tier.qty,
          unit_price: tier.pvp,
          install_unit_price: tier.price_inst,
          corporate_unit_price: tier.price_corp,
        })),
        confirmed: item.published !== false,
        updatedAt: savedRow.updated_at || nextUpdatedAt,
      };
      update('catalog', item.id, patchedFields);
      setInternalCatalog((current) =>
        current
          ? {
              ...current,
              items: current.items.map((row) => (row.id === item.id ? { ...row, ...patchedFields } : row)),
            }
          : current,
      );
      setPendingDraft(item.id, null);
      if (!skipGlobalRefresh && item.productKind === 'standard_custom') {
        setStandardProductsRevision((revision) => revision + 1);
      }
      return true;
    },
    [canEditPrices, organizationId, setPendingDraft, update],
  );

  const saveAllPendingPrices = async () => {
    if (!canEditPrices || !pendingEntries.length || batchSaving) return;
    const invalidNames: string[] = [];
    for (const [id, draft] of pendingEntries) {
      const item = catalogById.get(id);
      if (!item) continue;
      const { validBase, invalidTier } = validatePricingDraft(draft);
      if (!validBase || invalidTier) invalidNames.push(item.name);
    }
    if (invalidNames.length > 0) {
      toast.error(`Revisa tarifas inválidas en: ${invalidNames.slice(0, 3).join(', ')}${invalidNames.length > 3 ? ` y ${invalidNames.length - 3} más` : ''}`);
      return;
    }

    setBatchSaving(true);
    let savedCount = 0;
    const failed: string[] = [];
    const queue = pendingEntries.filter(([id]) => catalogById.has(id));
    const concurrency = 4;
    for (let i = 0; i < queue.length; i += concurrency) {
      const chunk = queue.slice(i, i + concurrency);
      const results = await Promise.allSettled(
        chunk.map(([id, draft]) => savePricing(catalogById.get(id), draft, true)),
      );
      results.forEach((result, index) => {
        if (result.status === 'fulfilled' && result.value) savedCount += 1;
        else {
          const item = catalogById.get(chunk[index][0]);
          failed.push(item?.name || chunk[index][0]);
        }
      });
    }
    setBatchSaving(false);
    if (savedCount > 0) {
      void refreshRemote();
      toast.success(
        savedCount === 1
          ? '1 producto actualizado en el catálogo'
          : `${savedCount} productos actualizados en el catálogo`,
      );
    }
    if (failed.length > 0) {
      toast.error(`No se pudieron guardar: ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ` y ${failed.length - 3} más` : ''}`);
    }
  };

  const togglePublish = async (item: any) => {
    if (!canEditProducts || !supabase || !organizationId || togglingPublishId === item.id) return;
    const nextPublished = item.published === false;
    if (nextPublished && !canPublishWebsite) {
      toast.error('Tu perfil necesita permiso de publicación web para publicar productos.');
      return;
    }
    if (nextPublished && !(Number(item.price) > 0) && !(item.tiers?.length > 0) && !(item.optionPrices?.length > 0)) {
      toast.error('Configura una tarifa válida antes de publicar este producto.');
      return;
    }
    setTogglingPublishId(item.id);
    const nextUpdatedAt = new Date().toISOString();
    try {
      const { data: updatedRow, error } = await supabase
        .from('catalog_products')
        .update({ is_published: nextPublished, updated_at: nextUpdatedAt })
        .eq('id', item.id)
        .eq('organization_id', organizationId)
        .select('id,updated_at')
        .maybeSingle();
      if (error || !updatedRow) throw new Error(error?.message || 'Verifica tus permisos.');
      setInternalCatalog((current) =>
        current
          ? {
              ...current,
              items: current.items.map((row) =>
                row.id === item.id
                  ? { ...row, published: nextPublished, confirmed: nextPublished && Number(row.price) > 0, updatedAt: updatedRow.updated_at }
                  : row,
              ),
            }
          : current,
      );
      if (!nextPublished) {
        setData((current) => ({ ...current, catalog: current.catalog.filter((row) => row.id !== item.id) }));
      }
      void refreshRemote();
      toast.success(nextPublished ? `“${item.name}” publicado` : `“${item.name}” pasado a borrador`);
    } catch (err: any) {
      toast.error(`No se pudo cambiar el estado: ${err?.message || 'error desconocido'}`);
    } finally {
      setTogglingPublishId(null);
    }
  };

  const duplicateCatalogProduct = async (item: any) => {
    if (!canEditProducts || !supabase || !organizationId || duplicatingId === item.id) return;
    if (item.productKind === 'standard_custom') {
      handleOpenStandardEdit(item.id);
      return;
    }
    setDuplicatingId(item.id);
    try {
      const shortCode = slugify(item.name).replace(/-/g, '').slice(0, 12).toUpperCase() || 'PROD';
      const newId = `VC-CP-${shortCode}-${crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
      const newName = `${item.name} (copia)`.slice(0, 140);
      const newSlug = `${slugify(newName) || 'producto'}-${newId.slice(-6).toLowerCase()}`;
      const payload = {
        id: newId,
        organization_id: organizationId,
        name: newName,
        slug: newSlug,
        description: item.description || '',
        product_type: item.productType || 'unit',
        category_id: item.family || 'General',
        subcategory: item.family || 'General',
        calc_type: item.rawCalcType || (item.mode === 'area' ? 'm2' : 'unit'),
        price: Number(item.price) || 0,
        price_inst: item.installPrice ?? null,
        price_corp: item.corporatePrice ?? null,
        price_scales: Array.isArray(item.priceScales) ? item.priceScales : [],
        custom_options: item.customOptions || {},
        features: Array.isArray(item.features) ? item.features : [],
        is_published: false,
        image_url: item.image || null,
        images: Array.isArray(item.images) ? item.images : [],
        product_kind: 'catalog',
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('catalog_products').insert(payload);
      if (error) throw error;
      await loadInternalCatalog();
      setPublishFilter('draft');
      toast.success(`Copia creada en borrador: “${newName}”`);
    } catch (err: any) {
      toast.error(`No se pudo duplicar el producto: ${err?.message || 'error desconocido'}`);
    } finally {
      setDuplicatingId(null);
    }
  };

  const handlePrintBarcode = (item: any) => {
    const result = printProductBarcodeLabel({ sku: String(item.sku || item.id || ''), productName: String(item.name || 'Producto') });
    if (result.ok === false) toast.error(result.error);
  };

  const deleteProduct = async (item: { id: string; name: string }) => {
    if (!canDeleteProducts || !supabase || !organizationId) return;
    const confirmed = await confirm({
      title: 'Eliminar artículo del catálogo',
      description: `Se eliminará “${item.name}”. Si tiene ventas o vínculos históricos, la base de datos conservará su registro.`,
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      tone: 'danger',
      destructive: true,
    });
    if (!confirmed) return;
    const { data: deleted, error } = await supabase
      .from('catalog_products')
      .delete()
      .eq('id', item.id)
      .eq('organization_id', organizationId)
      .select('id')
      .maybeSingle();
    if (error || !deleted) {
      toast.error(`No se pudo eliminar el artículo: ${error?.message || 'comprueba tus permisos.'}`);
      return;
    }
    setPendingDraft(item.id, null);
    setData((current) => ({ ...current, catalog: current.catalog.filter((row) => row.id !== item.id) }));
    setInternalCatalog((current) =>
      current ? { ...current, items: current.items.filter((row) => row.id !== item.id) } : current,
    );
    setStandardProductsRevision((revision) => revision + 1);
    toast.success(`“${item.name}” eliminado del catálogo`);
  };

  // Bulk price adjustment preview
  const bulkDeltaNumber = Number(bulkValue);
  const bulkReady = Number.isFinite(bulkDeltaNumber) && bulkDeltaNumber !== 0 && (bulkFields.normal || bulkFields.installation || bulkFields.corporate);
  const bulkPreviewRows = useMemo(() => {
    if (!bulkReady) return [];
    return filtered.map((item) => {
      const current = pendingPriceDrafts[item.id] ?? makePricingDraft(item);
      const next: PricingDraft = {
        ...current,
        normal: bulkFields.normal ? adjustPriceValue(current.normal, bulkMode, bulkDeltaNumber, bulkRoundTwo) : current.normal,
        installation: bulkFields.installation ? adjustPriceValue(current.installation, bulkMode, bulkDeltaNumber, bulkRoundTwo) : current.installation,
        corporate: bulkFields.corporate ? adjustPriceValue(current.corporate, bulkMode, bulkDeltaNumber, bulkRoundTwo) : current.corporate,
      };
      const changed =
        next.normal !== current.normal || next.installation !== current.installation || next.corporate !== current.corporate;
      return { item, current, next, changed };
    }).filter((entry) => entry.changed);
  }, [bulkReady, filtered, pendingPriceDrafts, bulkFields, bulkMode, bulkDeltaNumber, bulkRoundTwo]);

  const applyBulkAdjustmentToDrafts = () => {
    if (!bulkPreviewRows.length) return;
    setPendingPriceDrafts((current) => {
      const nextMap = { ...current };
      for (const row of bulkPreviewRows) {
        const base = makePricingDraft(row.item);
        if (JSON.stringify(row.next) === JSON.stringify(base)) delete nextMap[row.item.id];
        else nextMap[row.item.id] = row.next;
      }
      return nextMap;
    });
    setBulkDialogOpen(false);
    setBulkValue('');
    toast.success(`${bulkPreviewRows.length} producto(s) cargados al borrador. Revisa y pulsa “Guardar cambios”.`);
  };

  const resetAllFilters = () => {
    updateParams({ familia: null, q: null, estado: null });
    setRateFilter('all');
    setHealthFilter('all');
  };

  const showGroupToggle = selectedFamily === 'Todas' || isSearchActive || publishFilter !== 'all' || rateFilter !== 'all' || healthFilter !== 'all';
  const showSingleFamilyHeader = Boolean(selectedFamily && selectedFamily !== 'Todas');
  const allChipActive = selectedFamily === 'Todas' || (!showCategoryGrid && selectedFamily === null);
  const showSkuPanel =
    canEditProducts && skuStatus !== 'hidden' && (legacySkuCount > 0 || skuStatus === 'error' || Boolean(skuStatusMessage));

  const renderRowActions = (item: any, compact = false) => (
    <div className={`catalog-product-row-actions${compact ? ' is-compact' : ''}`}>
      <button
        className="catalog-product-details-button"
        type="button"
        onClick={() => setSelectedProduct(normalizeDialogProduct(item))}
        title="Ver ficha y editar detalles"
      >
        <FileText size={14} strokeWidth={1.6} aria-hidden="true" />
        {!compact && <span>Ficha</span>}
      </button>
      <button
        className="catalog-product-details-button"
        type="button"
        onClick={() => handlePrintBarcode(item)}
        aria-label={`Imprimir etiqueta Code 128 de ${item.name}`}
        title="Imprimir etiqueta Code 128"
      >
        <Printer size={14} strokeWidth={1.6} aria-hidden="true" />
      </button>
      {canEditProducts && (
        <button
          className="catalog-product-details-button"
          type="button"
          disabled={togglingPublishId === item.id}
          onClick={() => void togglePublish(item)}
          aria-label={item.published === false ? `Publicar ${item.name}` : `Pasar ${item.name} a borrador`}
          title={item.published === false ? 'Publicar en cotizador y tienda' : 'Pasar a borrador'}
        >
          {item.published === false ? <Eye size={14} strokeWidth={1.6} aria-hidden="true" /> : <EyeOff size={14} strokeWidth={1.6} aria-hidden="true" />}
        </button>
      )}
      {canEditProducts && (
        <button
          className="catalog-product-details-button"
          type="button"
          disabled={duplicatingId === item.id}
          onClick={() => void duplicateCatalogProduct(item)}
          aria-label={`Duplicar ${item.name}`}
          title="Duplicar en borrador"
        >
          <Copy size={14} strokeWidth={1.6} aria-hidden="true" />
        </button>
      )}
      <Link
        className="catalog-product-details-button"
        to="/operaciones/cotizador"
        aria-label={`Abrir cotizador para ${item.name}`}
        title="Abrir en cotizador"
      >
        <Calculator size={14} strokeWidth={1.6} aria-hidden="true" />
      </Link>
      {item.published !== false && item.slug && (
        <Link
          className="catalog-product-details-button"
          to={`/tienda?producto=${encodeURIComponent(item.slug)}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Ver ${item.name} en tienda pública`}
          title="Ver en tienda pública"
        >
          <ExternalLink size={14} strokeWidth={1.6} aria-hidden="true" />
        </Link>
      )}
      {canDeleteProducts && (
        <button
          className="catalog-product-details-button is-danger"
          type="button"
          onClick={() => void deleteProduct(item)}
          aria-label={`Eliminar ${item.name}`}
          title="Eliminar artículo"
        >
          <Trash2 size={14} strokeWidth={1.6} aria-hidden="true" />
        </button>
      )}
    </div>
  );

  return (
    <AppFrame area="operations">
      <div className="catalog-page">
        <PageHeading
          eyebrow="Operaciones · Catálogo"
          title="Catálogo de productos"
          description="Administra tarifas en lote, borradores y modelos estándar conectados al cotizador y POS."
          action={
            <div className="catalog-heading-actions">
              {canEditProducts && (
                <button className="button button-dark" type="button" onClick={handleCreateStandard}>
                  <Plus size={16} strokeWidth={1.8} aria-hidden="true" />
                  Nuevo modelo
                </button>
              )}
            </div>
          }
        />

        <ModuleSubTabs tabs={CATALOG_SUB_TABS} ariaLabel="Secciones de catálogo" />
        {currentCatalog?.error && <p className="catalog-inline-error" role="alert">{currentCatalog.error}</p>}

        <div className="catalog-workspace-bar">
          <div className="catalog-tabs" role="tablist" aria-label="Módulos del catálogo" onKeyDown={handleTabKeyDown}>
            <button
              type="button"
              role="tab"
              id="catalog-tab-tarifario"
              tabIndex={activeTab === 'tarifario' ? 0 : -1}
              aria-selected={activeTab === 'tarifario'}
              aria-controls="catalog-panel-tarifario"
              className={activeTab === 'tarifario' ? 'is-active' : ''}
              onClick={() => setActiveTab('tarifario')}
            >
              <span>Tarifario general</span>
              <span className="catalog-tab-count">{productCatalog.length}</span>
            </button>
            <button
              type="button"
              role="tab"
              id="catalog-tab-modelos"
              tabIndex={activeTab === 'modelos' ? 0 : -1}
              aria-selected={activeTab === 'modelos'}
              aria-controls="catalog-panel-modelos"
              className={activeTab === 'modelos' ? 'is-active' : ''}
              onClick={() => setActiveTab('modelos')}
            >
              <span>Modelos estándar</span>
              <span className="catalog-tab-count">{standardModelCount}</span>
            </button>
          </div>

          <dl className="catalog-inline-stats" aria-label="Resumen del catálogo">
            <div>
              <dt>Familias</dt>
              <dd>{families.length}</dd>
            </div>
            <div>
              <dt>Publicados</dt>
              <dd>{publishCounts.published}</dd>
            </div>
            <div>
              <dt>Borradores</dt>
              <dd>{publishCounts.draft}</dd>
            </div>
            <div>
              <dt>Servicios</dt>
              <dd>
                <Link to="/operaciones/servicios">{serviceCount}</Link>
              </dd>
            </div>
          </dl>
        </div>

        {showSkuPanel && (
          <section
            className={`catalog-sku-panel panel${legacySkuCount ? ' has-pending' : ''}${skuStatus === 'error' ? ' is-error' : ''}`}
            aria-label="Códigos de identificación del catálogo"
          >
            <ScanLine size={18} strokeWidth={1.6} className="catalog-sku-panel-icon" aria-hidden="true" />
            <div className="catalog-sku-panel-copy">
              <b>
                {skuStatus === 'saving'
                  ? 'Asignando códigos cortos…'
                  : skuStatus === 'error'
                    ? 'Error al revisar los códigos del catálogo'
                    : legacySkuCount
                      ? `${legacySkuCount} productos requieren código corto`
                      : 'Códigos del catálogo actualizados'}
              </b>
              <span>
                Prefijos vigentes: PI (importados), PS (estándar), PF (físicos) y SV (servicios). El código Code 128 se genera desde el SKU.
              </span>
              {skuStatusMessage && (
                <small className={skuStatus === 'error' ? 'is-error' : 'is-success'} role={skuStatus === 'error' ? 'alert' : 'status'}>
                  {skuStatusMessage}
                </small>
              )}
            </div>
            {legacySkuCount > 0 && (
              <button
                className="button button-outline catalog-sku-assign"
                type="button"
                disabled={skuStatus === 'saving' || skuStatus === 'loading'}
                onClick={() => void assignShortProductCodes()}
              >
                <ScanLine size={15} strokeWidth={1.6} aria-hidden="true" />
                Asignar códigos a {legacySkuCount}
              </button>
            )}
          </section>
        )}

        {activeTab === 'tarifario' ? (
          <div role="tabpanel" id="catalog-panel-tarifario" aria-labelledby="catalog-tab-tarifario" className="catalog-tabpanel">
            <details className="catalog-health-disclosure panel">
              <summary className="catalog-health-summary">
                <span>
                  <b>Salud comercial</b>
                  <span className="catalog-health-meta">
                    {healthSummary.needsAttention} de {healthSummary.total} publicados requieren revisión
                  </span>
                </span>
                <span className="catalog-health-chips">
                  <span>Sin tarifa: {healthSummary.missingPrice}</span>
                  <span>Sin opciones: {healthSummary.missingOptions}</span>
                  <span>Sin vínculo: {healthSummary.missingInventory}</span>
                </span>
              </summary>
              <div className="catalog-health-body">
                <div className="catalog-health-controls">
                  <label className="catalog-sort">
                    Salud comercial
                    <select
                      aria-label="Filtrar productos por salud comercial"
                      value={healthFilter}
                      onChange={(event) => setHealthFilter(event.target.value as CommercialHealthFilter)}
                    >
                      <option value="all">Todos</option>
                      <option value="attention">Requieren atención</option>
                      <option value="healthy">En regla</option>
                    </select>
                  </label>
                  {healthBranches.length > 0 && (
                    <label className="catalog-sort">
                      Sucursal
                      <select
                        aria-label="Comprobar vínculos para sucursal"
                        value={selectedHealthBranch?.id || 'all'}
                        onChange={(event) => setInventoryHealthBranchId(event.target.value)}
                      >
                        <option value="all">Cualquier sucursal</option>
                        {healthBranches.map((branch: any) => (
                          <option key={branch.id} value={branch.id}>
                            {branch.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                {healthSummary.services.length > 0 && (
                  <p className="catalog-rate-feedback error" role="status">
                    <AlertTriangle size={14} aria-hidden="true" /> Servicios publicados por revisar:{' '}
                    {healthSummary.services.slice(0, 4).map((item) => item.name).join(', ')}
                    {healthSummary.services.length > 4 ? ` y ${healthSummary.services.length - 4} más` : ''}.{' '}
                    <Link to="/operaciones/servicios">Revisar servicios</Link>
                  </p>
                )}
                {healthSummary.standardProducts.length > 0 && (
                  <p className="catalog-rate-inheritance">
                    Hay {healthSummary.standardProducts.length} modelo(s) estándar publicados con tarifa incompleta.{' '}
                    <button type="button" className="catalog-inline-link" onClick={() => setActiveTab('modelos')}>
                      Ver modelos estándar
                    </button>
                  </p>
                )}
                {(inventoryLinkStatus === 'error' || inventoryLinkStatus === 'unavailable') && (
                  <p className="catalog-rate-inheritance" role="status">
                    No se pudo comprobar el vínculo de inventario.{inventoryLinkError ? ` ${inventoryLinkError}` : ''}
                  </p>
                )}
              </div>
            </details>

            <section className="catalog-browser panel" aria-label="Búsqueda y filtros del tarifario">
              <div className="catalog-toolbar">
                <label className="search-box">
                  <Search size={16} strokeWidth={1.6} aria-hidden="true" />
                  <input
                    aria-label="Buscar en el catálogo"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={
                      selectedFamily && selectedFamily !== 'Todas'
                        ? `Buscar en ${selectedFamily}`
                        : 'Buscar por nombre, SKU o etiqueta'
                    }
                  />
                  {search && (
                    <button type="button" onClick={() => setSearch('')} aria-label="Limpiar búsqueda">
                      <X size={16} strokeWidth={1.6} aria-hidden="true" />
                    </button>
                  )}
                </label>
                <div className="catalog-toolbar-actions">
                  <div className="catalog-status-segment" role="group" aria-label="Filtrar por estado de publicación">
                    <button
                      type="button"
                      className={publishFilter === 'all' ? 'active' : ''}
                      aria-pressed={publishFilter === 'all'}
                      onClick={() => setPublishFilter('all')}
                    >
                      Todos <i>{publishCounts.all}</i>
                    </button>
                    <button
                      type="button"
                      className={publishFilter === 'published' ? 'active' : ''}
                      aria-pressed={publishFilter === 'published'}
                      onClick={() => setPublishFilter('published')}
                    >
                      Publicados <i>{publishCounts.published}</i>
                    </button>
                    <button
                      type="button"
                      className={publishFilter === 'draft' ? 'active' : ''}
                      aria-pressed={publishFilter === 'draft'}
                      onClick={() => setPublishFilter('draft')}
                    >
                      Borradores <i>{publishCounts.draft}</i>
                    </button>
                  </div>
                  {canEditPrices && !showCategoryGrid && filtered.length > 0 && (
                    <button
                      type="button"
                      className="button button-outline catalog-bulk-btn"
                      onClick={() => setBulkDialogOpen(true)}
                    >
                      <Percent size={15} strokeWidth={1.6} aria-hidden="true" />
                      Ajustar precios
                    </button>
                  )}
                  {!showCategoryGrid && !showSingleFamilyHeader && (
                    <button type="button" className="catalog-back-to-categories" onClick={resetAllFilters}>
                      <Layers3 size={15} strokeWidth={1.6} aria-hidden="true" />
                      Categorías
                    </button>
                  )}
                </div>
              </div>

              <RateSelector items={candidates} value={rateFilter} onChange={setRateFilter} />

              {!showCategoryGrid && (
                <div className="catalog-family-chips-scroll" role="group" aria-label="Filtrar por familia">
                  <button
                    type="button"
                    className={allChipActive ? 'active' : ''}
                    aria-pressed={allChipActive}
                    onClick={() => setSelectedFamily('Todas')}
                  >
                    Todos los productos
                    <i>{familyCounts.total}</i>
                  </button>
                  {families
                    .filter((fam) => familyCounts.counts.has(fam) || fam === selectedFamily)
                    .map((fam) => (
                      <button
                        type="button"
                        key={fam}
                        className={selectedFamily === fam ? 'active' : ''}
                        aria-pressed={selectedFamily === fam}
                        onClick={() => setSelectedFamily(fam)}
                      >
                        {fam}
                        <i>{familyCounts.counts.get(fam) || 0}</i>
                      </button>
                    ))}
                </div>
              )}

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
                  <div className="catalog-view-tools-right">
                    <span className="catalog-result-count">{filtered.length} productos</span>
                    {showGroupToggle && (
                      <button
                        className={`catalog-group-toggle${groupByFamily ? ' active' : ''}`}
                        type="button"
                        aria-pressed={groupByFamily}
                        onClick={() => setGroupByFamily((current) => !current)}
                      >
                        <Layers3 size={15} strokeWidth={1.6} aria-hidden="true" />
                        {groupByFamily ? 'Agrupado' : 'Sin agrupar'}
                      </button>
                    )}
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
                          <Icon size={15} strokeWidth={1.6} aria-hidden="true" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {showCategoryGrid && (
              <section className="catalog-categories-section" aria-label="Familias de productos">
                <div className="catalog-categories-heading">
                  <div className="catalog-categories-heading-copy">
                    <h2>Familias de productos</h2>
                    <p>Elige una categoría para consultar y ajustar sus tarifas.</p>
                  </div>
                  <button
                    type="button"
                    className="button button-outline catalog-view-all-btn"
                    onClick={() => setSelectedFamily('Todas')}
                  >
                    Ver todos ({productCatalog.length})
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
                          <img src={cat.image} alt="" loading="lazy" />
                        ) : (
                          <ImageIcon size={20} strokeWidth={1.5} aria-hidden="true" />
                        )}
                      </div>
                      <div className="catalog-category-info">
                        <div className="catalog-category-name-row">
                          <b>{cat.family}</b>
                          <ArrowRight size={15} strokeWidth={1.6} className="catalog-category-arrow" aria-hidden="true" />
                        </div>
                        <div className="catalog-category-meta">
                          <span>
                            {cat.count} {cat.count === 1 ? 'producto' : 'productos'}
                          </span>
                          {cat.drafts > 0 && <span className="catalog-category-draft">{cat.drafts} borr.</span>}
                          {cat.minPrice > 0 && (
                            <span className="catalog-category-price">Desde {formatMoney(cat.minPrice)}</span>
                          )}
                        </div>
                        <SpecialRates items={cat.items} />
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {!showCategoryGrid && (
              <>
                {showSingleFamilyHeader && (
                  <div className="catalog-active-family-header">
                    <button type="button" className="catalog-back-button" onClick={resetAllFilters}>
                      <ChevronLeft size={16} strokeWidth={1.6} aria-hidden="true" />
                      Categorías
                    </button>
                    <div className="catalog-active-family-title">
                      <h2>{selectedFamily}</h2>
                      <small>
                        {filtered.length} {filtered.length === 1 ? 'producto' : 'productos'}
                      </small>
                    </div>
                  </div>
                )}

                <InventoryPager data={pagination} scope="catálogo" noun="productos" />

                {pageGroups.length ? (
                  pageGroups.map(({ family, items, total }) => {
                    const showSectionHeader = !(pageGroups.length === 1 && showSingleFamilyHeader);
                    return (
                      <section className={`panel catalog-family catalog-view-${view}`} key={family}>
                        {showSectionHeader && (
                          <header>
                            <div>
                              <h2>{family}</h2>
                              <small>
                                {total} {total === 1 ? 'producto' : 'productos'}
                              </small>
                            </div>
                          </header>
                        )}

                        {view === 'table' ? (
                          <div className="table-wrap catalog-real-table-wrap">
                            <table className="catalog-real-table">
                              <thead>
                                <tr>
                                  <th>Producto y SKU</th>
                                  <th>Estado</th>
                                  <th>Normal</th>
                                  <th>Instalación</th>
                                  <th>Corporativo</th>
                                  <th>Escalas</th>
                                  <th>Acciones</th>
                                </tr>
                              </thead>
                              <tbody>
                                {items.map((item) => {
                                  const unit = item.mode === 'area' || item.calc_type === 'm2' ? 'm²' : (item.unit || 'u.');
                                  const baseDraft = makePricingDraft(item);
                                  const rowDraft = pendingPriceDrafts[item.id] ?? baseDraft;
                                  const rowDirty = JSON.stringify(rowDraft) !== JSON.stringify(baseDraft);
                                  const isExpanded = expandedTierRowId === item.id;
                                  const healthIssues = commercialHealthById[item.id] || [];
                                  return (
                                    <React.Fragment key={item.id}>
                                      <tr className={rowDirty ? 'is-dirty' : ''}>
                                        <td className="col-product">
                                          <div className="catalog-table-product">
                                            {item.image ? (
                                              <img src={item.image} alt="" loading="lazy" />
                                            ) : (
                                              <span className="catalog-product-placeholder is-sm" aria-hidden="true">
                                                <ImageIcon size={15} strokeWidth={1.5} />
                                              </span>
                                            )}
                                            <div className="catalog-table-product-copy">
                                              <b>{item.name}</b>
                                              <div className="catalog-table-meta">
                                                <code>{item.sku || item.id}</code>
                                                <span>/ {unit}</span>
                                                {healthIssues.length > 0 && (
                                                  <span
                                                    className="catalog-health-flag"
                                                    title={healthIssues.map((issue) => commercialIssueLabel(issue, selectedHealthBranch?.name)).join('. ')}
                                                  >
                                                    <AlertTriangle size={12} aria-hidden="true" /> Revisar
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                          </div>
                                        </td>
                                        <td className="col-status">
                                          <span className={`catalog-publish-badge${item.published === false ? ' is-draft' : ' is-published'}`}>
                                            {item.published === false ? 'Borrador' : 'Publicado'}
                                          </span>
                                        </td>
                                        <td className="col-price">
                                          <input
                                            aria-label={`Normal (${unit}) de ${item.name}`}
                                            type="number"
                                            min="0.0001"
                                            step="0.0001"
                                            disabled={!canEditPrices}
                                            value={rowDraft.normal}
                                            placeholder="—"
                                            onChange={(e) => updateRowDraftField(item, 'normal', e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter' && rowDirty && !batchSaving) {
                                                e.preventDefault();
                                                void savePricing(item, rowDraft).then((ok) => { if (ok) toast.success('Tarifa guardada'); }).catch((err) => toast.error(err.message));
                                              } else if (e.key === 'Escape' && rowDirty) {
                                                setPendingDraft(item.id, null);
                                              }
                                            }}
                                          />
                                        </td>
                                        <td className="col-price">
                                          <input
                                            aria-label={`Con instalación (${unit}) de ${item.name}`}
                                            type="number"
                                            min="0.0001"
                                            step="0.0001"
                                            disabled={!canEditPrices}
                                            value={rowDraft.installation}
                                            placeholder="—"
                                            onChange={(e) => updateRowDraftField(item, 'installation', e.target.value)}
                                          />
                                        </td>
                                        <td className="col-price">
                                          <input
                                            aria-label={`Corporativo (${unit}) de ${item.name}`}
                                            type="number"
                                            min="0.0001"
                                            step="0.0001"
                                            disabled={!canEditPrices}
                                            value={rowDraft.corporate}
                                            placeholder="—"
                                            onChange={(e) => updateRowDraftField(item, 'corporate', e.target.value)}
                                          />
                                        </td>
                                        <td className="col-tiers">
                                          <button
                                            type="button"
                                            className="catalog-tier-toggle-btn"
                                            aria-expanded={isExpanded}
                                            onClick={() => setExpandedTierRowId(isExpanded ? null : item.id)}
                                          >
                                            <span>{rowDraft.tiers.length}</span>
                                            {isExpanded ? <ChevronUp size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}
                                          </button>
                                        </td>
                                        <td className="col-actions">{renderRowActions(item, true)}</td>
                                      </tr>
                                      {isExpanded && (
                                        <tr className="catalog-tier-expansion-row">
                                          <td colSpan={7}>
                                            <div className="catalog-tier-expansion-body">
                                              <div className="catalog-tier-table-wrap">
                                                <table className="catalog-tier-table">
                                                  <thead>
                                                    <tr>
                                                      <th>Desde ({unit})</th>
                                                      <th>Normal</th>
                                                      <th>Con instalación</th>
                                                      <th>Corporativo</th>
                                                      <th><span className="sr-only">Quitar</span></th>
                                                    </tr>
                                                  </thead>
                                                  <tbody>
                                                    {rowDraft.tiers.map((tier, index) => (
                                                      <tr key={`${item.id}-tr-${index}`}>
                                                        <td>
                                                          <input
                                                            type="number"
                                                            min="0.0001"
                                                            step="any"
                                                            disabled={!canEditPrices}
                                                            aria-label={`Desde escala ${index + 1} de ${item.name}`}
                                                            value={tier.min_qty}
                                                            onChange={(e) => updateRowTier(item, index, 'min_qty', e.target.value)}
                                                          />
                                                        </td>
                                                        <td>
                                                          <input
                                                            type="number"
                                                            min="0.0001"
                                                            step="0.0001"
                                                            disabled={!canEditPrices}
                                                            placeholder="Base"
                                                            aria-label={`Normal escala ${index + 1} de ${item.name}`}
                                                            value={tier.normal}
                                                            onChange={(e) => updateRowTier(item, index, 'normal', e.target.value)}
                                                          />
                                                        </td>
                                                        <td>
                                                          <input
                                                            type="number"
                                                            min="0.0001"
                                                            step="0.0001"
                                                            disabled={!canEditPrices}
                                                            placeholder="Base"
                                                            aria-label={`Instalación escala ${index + 1} de ${item.name}`}
                                                            value={tier.installation}
                                                            onChange={(e) => updateRowTier(item, index, 'installation', e.target.value)}
                                                          />
                                                        </td>
                                                        <td>
                                                          <input
                                                            type="number"
                                                            min="0.0001"
                                                            step="0.0001"
                                                            disabled={!canEditPrices}
                                                            placeholder="Base"
                                                            aria-label={`Corporativo escala ${index + 1} de ${item.name}`}
                                                            value={tier.corporate}
                                                            onChange={(e) => updateRowTier(item, index, 'corporate', e.target.value)}
                                                          />
                                                        </td>
                                                        <td>
                                                          {canEditPrices && (
                                                            <button
                                                              type="button"
                                                              className="catalog-tier-remove"
                                                              aria-label={`Eliminar escala ${index + 1}`}
                                                              onClick={() => removeRowTier(item, index)}
                                                            >
                                                              <Trash2 size={14} aria-hidden="true" />
                                                            </button>
                                                          )}
                                                        </td>
                                                      </tr>
                                                    ))}
                                                    {!rowDraft.tiers.length && (
                                                      <tr>
                                                        <td colSpan={5} className="catalog-tier-empty">
                                                          Sin escalas configuradas.
                                                        </td>
                                                      </tr>
                                                    )}
                                                  </tbody>
                                                </table>
                                              </div>
                                              {canEditPrices && (
                                                <button type="button" className="catalog-tier-add" onClick={() => addRowTier(item)}>
                                                  <Plus size={14} aria-hidden="true" /> Añadir escala
                                                </button>
                                              )}
                                            </div>
                                          </td>
                                        </tr>
                                      )}
                                    </React.Fragment>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div className="catalog-products" data-rate={rateFilter}>
                            {items.map((item) => (
                              <article className="catalog-product-card" key={item.id}>
                                <div className="catalog-product-identity">
                                  {item.image ? (
                                    <img src={item.image} alt={`Referencia de ${item.name}`} loading="lazy" />
                                  ) : (
                                    <span className="catalog-product-placeholder" aria-hidden="true">
                                      <ImageIcon size={18} strokeWidth={1.5} />
                                    </span>
                                  )}
                                  <div className="catalog-product-title-block">
                                    <div className="catalog-product-title-line">
                                      <b>{item.name}</b>
                                      <span className={`catalog-publish-badge${item.published === false ? ' is-draft' : ' is-published'}`}>
                                        {item.published === false ? 'Borrador' : 'Publicado'}
                                      </span>
                                    </div>
                                    <small>
                                      {item.mode === 'area' ? 'Por m²' : `Por ${item.unit || 'unidad'}`}
                                      {item.description ? ` — ${item.description}` : ''}
                                    </small>
                                    {(commercialHealthById[item.id] || []).length > 0 && (
                                      <small className="catalog-rate-feedback error">
                                        <AlertTriangle size={12} aria-hidden="true" />{' '}
                                        {(commercialHealthById[item.id] || [])
                                          .map((issue) => commercialIssueLabel(issue, selectedHealthBranch?.name))
                                          .join('; ')}
                                      </small>
                                    )}
                                    <div className="catalog-product-code-line">
                                      <CatalogProductCode value={item.sku || item.id} showBarcode barcodeValue={item.sku || ''} />
                                    </div>
                                    {renderRowActions(item, false)}
                                  </div>
                                </div>
                                <CatalogPricingEditor
                                  item={item}
                                  editable={canEditPrices}
                                  externalDraft={pendingPriceDrafts[item.id]}
                                  onDraftChange={setPendingDraft}
                                  onSave={(draft) => savePricing(item, draft)}
                                />
                              </article>
                            ))}
                          </div>
                        )}
                      </section>
                    );
                  })
                ) : (
                  <section className="panel catalog-no-results">
                    <Search size={22} strokeWidth={1.6} aria-hidden="true" />
                    <b>Sin resultados</b>
                    <span>
                      {rateFilter !== 'all'
                        ? 'No hay coincidencias para esta tarifa con los filtros actuales.'
                        : search
                          ? `No encontramos coincidencias para "${search}". Prueba otro término o regresa a las categorías.`
                          : 'No hay productos con los filtros actuales.'}
                    </span>
                    <button className="button button-outline" type="button" onClick={resetAllFilters}>
                      Volver a categorías
                    </button>
                  </section>
                )}

                <InventoryPager data={pagination} scope="catálogo" noun="productos" bottom />
              </>
            )}
          </div>
        ) : (
          <div role="tabpanel" id="catalog-panel-modelos" aria-labelledby="catalog-tab-modelos" className="catalog-tabpanel">
            <StandardCustomProducts
              key={standardProductsRevision}
              editable={canEditProducts}
              editablePrices={canEditPrices}
              commercialHealthById={commercialHealthById}
              healthFilter={healthFilter}
              createTrigger={createStandardOpen ? 1 : 0}
              onCreateTriggered={() => setCreateStandardOpen(false)}
              editProductId={editStandardProductId}
              onEditTriggered={() => setEditStandardProductId(null)}
            />
          </div>
        )}

        {pendingCount > 0 && canEditPrices && (
          <div className="catalog-batch-bar" role="region" aria-label="Cambios de precios pendientes">
            <div className="catalog-batch-bar-info">
              <b>
                {pendingCount} {pendingCount === 1 ? 'producto modificado' : 'productos modificados'}
              </b>
              <span>Los cambios aún no afectan al cotizador ni al POS.</span>
            </div>
            <div className="catalog-batch-bar-actions">
              <button
                type="button"
                className="button button-outline"
                disabled={batchSaving}
                onClick={() => setPendingPriceDrafts({})}
              >
                <RotateCcw size={14} strokeWidth={1.6} aria-hidden="true" />
                Descartar todo
              </button>
              <button
                type="button"
                className="button button-dark"
                disabled={batchSaving}
                onClick={() => void saveAllPendingPrices()}
              >
                <Save size={14} strokeWidth={1.6} aria-hidden="true" />
                {batchSaving ? 'Guardando…' : `Guardar ${pendingCount} ${pendingCount === 1 ? 'cambio' : 'cambios'}`}
              </button>
            </div>
          </div>
        )}

        <Dialog
          open={bulkDialogOpen}
          onOpenChange={setBulkDialogOpen}
          size="md"
          title="Ajuste rápido de precios"
          description={`Se aplicará en borrador a los ${filtered.length} productos visibles en el filtro actual. Podrás revisarlos antes de guardar.`}
          footer={
            <div className="catalog-detail-footer-actions">
              <button type="button" className="button button-outline" onClick={() => setBulkDialogOpen(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className="button button-dark"
                disabled={!bulkPreviewRows.length}
                onClick={applyBulkAdjustmentToDrafts}
              >
                Aplicar a {bulkPreviewRows.length} en borrador
              </button>
            </div>
          }
        >
          <div className="catalog-bulk-form">
            <div className="catalog-bulk-row">
              <label>
                Tipo de ajuste
                <select value={bulkMode} onChange={(e) => setBulkMode(e.target.value as 'percent' | 'fixed')}>
                  <option value="percent">Porcentaje (%)</option>
                  <option value="fixed">Monto fijo (USD)</option>
                </select>
              </label>
              <label>
                Variación ({bulkMode === 'percent' ? '%' : '$'})
                <input
                  type="number"
                  step="any"
                  value={bulkValue}
                  onChange={(e) => setBulkValue(e.target.value)}
                  placeholder={bulkMode === 'percent' ? 'Ej. 10 o -5' : 'Ej. 1.50 o -0.50'}
                />
              </label>
            </div>
            <fieldset className="catalog-bulk-fields">
              <legend>Modalidades a ajustar</legend>
              <label>
                <input
                  type="checkbox"
                  checked={bulkFields.normal}
                  onChange={(e) => setBulkFields((c) => ({ ...c, normal: e.target.checked }))}
                />
                Normal
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={bulkFields.installation}
                  onChange={(e) => setBulkFields((c) => ({ ...c, installation: e.target.checked }))}
                />
                Con instalación
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={bulkFields.corporate}
                  onChange={(e) => setBulkFields((c) => ({ ...c, corporate: e.target.checked }))}
                />
                Corporativo
              </label>
            </fieldset>
            <label className="catalog-bulk-round">
              <input type="checkbox" checked={bulkRoundTwo} onChange={(e) => setBulkRoundTwo(e.target.checked)} />
              Redondear a 2 decimales
            </label>
            {bulkReady && (
              <div className="catalog-bulk-preview">
                <b>Vista previa ({bulkPreviewRows.length} afectados)</b>
                {bulkPreviewRows.slice(0, 5).map(({ item, current, next }) => (
                  <div key={item.id} className="catalog-bulk-preview-row">
                    <span>{item.name}</span>
                    <code>
                      {bulkFields.normal && current.normal ? `${current.normal} → ${next.normal}` : ''}
                      {bulkFields.installation && current.installation ? ` · Inst: ${current.installation} → ${next.installation}` : ''}
                      {bulkFields.corporate && current.corporate ? ` · Corp: ${current.corporate} → ${next.corporate}` : ''}
                    </code>
                  </div>
                ))}
                {bulkPreviewRows.length > 5 && <small>Y {bulkPreviewRows.length - 5} producto(s) más…</small>}
              </div>
            )}
          </div>
        </Dialog>

        <CatalogProductDetailDialog
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
          onEdit={
            selectedProduct?.product_kind === 'standard_custom' && (canEditProducts || canEditPrices)
              ? () => handleOpenStandardEdit(selectedProduct.id)
              : undefined
          }
        />
      </div>
    </AppFrame>
  );
}

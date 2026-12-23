import { InventoryPager, useInventoryPages } from './inventory/InventoryPager';
import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, Eye, ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Building2, ChartNoAxesCombined, CheckCircle2, ChevronLeft, ChevronRight, ClipboardCheck, Clock, Copy, DollarSign, Image as ImageIcon, LayoutGrid, List, Lock, MapPin, Package, Search, SlidersHorizontal, Store, Trash2, TrendingUp, X } from 'lucide-react';
import referenceLibrary from '../data/inventory-reference-index.json';
import { inventoryImageRecordForSku, inventoryRollMaterialImageRecord, inventorySuggestedReferenceForItem } from '../data/inventoryProductImages';
import { InventoryArticleEditor } from './InventoryArticleEditor';
import { ContextMenu, type ContextMenuAction } from './ui/ContextMenu';
import { BorderBeam, NumberTicker } from './ui/MagicComponents';
import { Dialog, useConfirm } from './ui/OperationalKit';
import { inventorySpecificationSuggestions, inventoryTagSuggestions, inventoryTypeSuggestions, inventoryUnitIsDiscrete } from '../lib/inventoryProductMetadata.mjs';
import { summarizeInventoryUsage } from '../lib/inventoryMetrics.mjs';
import { getInventoryBalance, getInventoryPriority, getInventoryStatus, inventoryStatusTone } from '../lib/inventoryModel';
import './InventoryInsights.css';

const referenceProducts = referenceLibrary.products as Array<{ id: string; name: string; tags: string[]; images: Array<{ path: string; label: string; series: string }> }>;
const emptyRows: any[] = [];
const viewModes: Array<{ key: 'table' | 'cards' | 'analytics'; Icon: React.ComponentType<{ size?: number }> }> = [
  { key: 'table', Icon: List }, { key: 'cards', Icon: LayoutGrid }, { key: 'analytics', Icon: ChartNoAxesCombined },
];

const modeNames: Record<string, string> = { table: 'Tabla', cards: 'Tarjetas', analytics: 'Métricas' };
const minimumConfigured = (item) => item.minimumConfigured ?? Number(item.minimum || 0) > 0;
const inventoryState = (item) => (item.archived ? 'Archivado' : getInventoryStatus(item));
const inventoryStatusClass = (item) => inventoryStatusTone(item);
const normalized = (value) => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const visibleReferenceLabel = (label) => normalized(label) === 'referencia generada' ? '' : label;
const inventoryHealthPercent = (item) => {
  if (item.sourceStatus || !minimumConfigured(item)) return null;
  const minimum = Number(item.minimum || 0);
  if (!Number.isFinite(minimum) || minimum <= 0) return null;
  const quantity = Number(item.quantity);
  if (Number.isFinite(quantity) && quantity <= 0) return 5;
  const available = Number(item.availableQuantity ?? Math.max(0, Number(item.quantity || 0) - Number(item.reservedQuantity || 0)));
  if (!Number.isFinite(available)) return null;
  return Math.min(100, Math.max(12, Math.round((available / (minimum * 2)) * 100)));
};
const inventoryHealthText = (item, percent) => {
  if (item.sourceStatus) return 'Conteo pendiente; salud del stock sin calcular.';
  if (!minimumConfigured(item) || !Number.isFinite(Number(item.minimum || 0)) || Number(item.minimum || 0) <= 0) return 'Define un mínimo de reposición para evaluar la salud del stock.';
  if (percent === null) return 'No hay datos suficientes para calcular la salud del stock.';
  return `${percent}% de la escala de stock, hasta dos veces el mínimo; mínimo configurado: ${item.minimum} ${item.unit}.`;
};
const suggestedReference = inventorySuggestedReferenceForItem;
const productImage = (item) => {
  const materialImage = inventoryRollMaterialImageRecord(item);
  const assigned = inventoryImageRecordForSku(item.sku);
  const assignedPath = assigned?.path || '';
  const directPath = item.referenceImageUrl || '';
  const suggested = !materialImage && !directPath && !assignedPath ? suggestedReference(item) : null;
  const primaryPath = materialImage?.path || directPath || assignedPath || suggested?.path || '';
  const label = materialImage?.label || (directPath && directPath !== assignedPath ? 'Referencia asignada' : assigned?.label || suggested?.label || '');
  const gallery = Array.isArray(item.productImages) ? item.productImages.map((image) => ({ path: image.url, label: image.label || 'Imagen del producto' })).filter((image) => image.path) : [];
  const addImage = (path, imageLabel) => {
    if (path && !gallery.some((image) => image.path === path)) gallery.unshift({ path, label: imageLabel });
  };
  if (materialImage) {
    addImage(directPath, directPath === assignedPath ? assigned?.label || 'Referencia anterior' : 'Referencia asignada');
    addImage(assignedPath, assigned?.label || 'Referencia de catálogo');
    addImage(materialImage.path, materialImage.label);
  } else {
    addImage(assignedPath, assigned?.label || 'Referencia de catálogo');
    addImage(directPath, directPath !== assignedPath ? 'Referencia asignada' : assigned?.label || 'Referencia generada');
    addImage(suggested?.path || '', suggested?.label || '');
  }
  return { path: primaryPath, label, gallery };
};

export function InventoryInsights({ id, hidden, brandScope, lookup, onLookupHandled, items, optionSourceItems = items, inventoryGroups = [], canSeeCosts, canViewCost, canEditCosts = false, canEdit, canArchive, canReserve, canMove, canRequestTransfer, onTransfer, onEdit, onReserve, onMovement, onCost, onArchive, onArchiveMany, onDuplicate, formatDate, formatMoney, metadataEdit, setMetadataEdit, reservationEdit, setReservationEdit, onSaveMetadata, onSaveReservation, metadataSaveBusy = false, reservationSaveBusy = false, branchOptions = [], onAssignBranch, onAssignBranchMany, onInspect, assignmentRequest = null }) {
  const confirm = useConfirm();
  const [term, setTerm] = useState('');
  const [area, setArea] = useState('Todas');
  const [branch, setBranch] = useState('Todas');
  const [type, setType] = useState('Todos');
  const [status, setStatus] = useState('Todos');
  const [tag, setTag] = useState('Todos');
  const [mode, setMode] = useState('cards');
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryTerm, setLibraryTerm] = useState('');
  const [imagePreview, setImagePreview] = useState<{path:string;name:string;label:string;images?:Array<{path:string;label:string}>;index?:number}|null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(()=>new Set());
  const [bulkBranch, setBulkBranch] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkFeedback, setBulkFeedback] = useState('');
  useEffect(() => {
    if (!assignmentRequest) return;
    const unassignedIds = assignmentRequest.remoteItemIds || [];
    setTerm('');
    setArea('Todas');
    setBranch(unassignedIds.length > 0 ? 'Sucursal por asignar' : 'Todas');
    setType('Todos');
    setStatus('Todos');
    setTag('Todos');
    setSelectedIds(new Set(unassignedIds));
    setBulkFeedback(unassignedIds.length ? `Seleccionados ${unassignedIds.length} artículos sin sucursal. Elige la sucursal para continuar.` : 'No quedan artículos sin sucursal en esta colección.');
  }, [assignmentRequest]);
  useEffect(() => {
    if (!lookup) return;
    setTerm(lookup.term);
    setArea('Todas');
    setBranch('Todas');
    setType('Todos');
    setStatus('Todos');
    setTag('Todos');
    setMode(current => current === 'table' ? current : 'cards');
    setSelectedIds(new Set());
    setBulkFeedback('');
    onLookupHandled(null);
  }, [lookup, onLookupHandled]);

  const areas = useMemo(() => [...new Set<string>(items.map((item) => item.area).filter(Boolean))].sort(), [items]);
  const branches = useMemo(() => [...new Set<string>(items.map((item) => item.branch).filter(Boolean))].sort(), [items]);
  const types = useMemo(() => [...new Set<string>(items.map((item) => item.itemType).filter(Boolean))].sort(), [items]);
  const tags = useMemo(() => [...new Set<string>(items.flatMap((item) => item.tags || []))].sort(), [items]);
  useEffect(() => {
    if (branch !== 'Todas' && !branches.includes(branch)) setBranch('Todas');
  }, [branch, branches]);
  useEffect(() => {
    if (area !== 'Todas' && !areas.includes(area)) setArea('Todas');
  }, [area, areas]);
  const typeSuggestions = metadataEdit ? inventoryTypeSuggestions(optionSourceItems) : [];
  const tagSuggestions = metadataEdit ? inventoryTagSuggestions(optionSourceItems) : [];
  const specificationOptions = !metadataEdit ? {} : {
    finish: inventorySpecificationSuggestions(optionSourceItems, 'finish'),
    color: inventorySpecificationSuggestions(optionSourceItems, 'color'),
    purchase_unit: inventorySpecificationSuggestions(optionSourceItems, 'purchase_unit'),
    material: inventorySpecificationSuggestions(optionSourceItems, 'material'),
  };
  const terms = useMemo(() => normalized(term).split(/\s+/).filter(Boolean), [term]);
  const indexByItem = useMemo(() => new Map(items.map(item => [item, normalized([
    item.name, item.description, item.sku, item.variantSku, item.variant, item.category,
    item.itemType, item.branch, item.area, item.location, ...(item.tags || [])
  ].filter(Boolean).join(' '))] as const)), [items]);
  const filtered = useMemo(() => items.filter((item) => {
    const currentStatus = inventoryState(item);
    const query = indexByItem.get(item) as string;
    return !item.archived && (area === 'Todas' || item.area === area) && (branch === 'Todas' || item.branch === branch)
      && (type === 'Todos' || item.itemType === type) && (status === 'Todos' || currentStatus === status)
      && (tag === 'Todos' || (item.tags || []).includes(tag)) && terms.every(word => query.includes(word));
  }), [items, area, branch, type, status, tag, terms, indexByItem]);
  const pagination = useInventoryPages(filtered, JSON.stringify([brandScope,term,area,branch,type,status,tag]), 'catalog');
  const pageItems = pagination.rows as typeof filtered;
  const firstRow = useMemo(() => {
    const indices = new Map<string, number>();
    filtered.forEach((item, index) => {
      if (!indices.has(item.remoteItemId)) indices.set(item.remoteItemId, index);
    });
    return indices;
  }, [filtered]);
  const uniquePage = [...new Map<string, any>(pageItems.filter(item => item.remoteItemId).map(item => [item.remoteItemId,item])).values()];
  const uniqueFiltered = [...new Map<string, any>(filtered.filter((item)=>item.remoteItemId).map((item)=>[item.remoteItemId,item])).values()];
  const uniqueActive = [...new Map<string, any>(items.filter((item)=>!item.archived&&item.remoteItemId).map((item)=>[item.remoteItemId,item])).values()];
  const selectedItems = uniqueActive.filter((item)=>selectedIds.has(item.remoteItemId));
  const toggleSelected=(id:string)=>setSelectedIds((current)=>{const next=new Set(current);next.has(id)?next.delete(id):next.add(id);return next;});
  const selectVisible=(rows: typeof uniqueFiltered)=>setSelectedIds((current)=>{const next=new Set(current);const visibleIds=rows.map((item)=>item.remoteItemId);if(visibleIds.length&&visibleIds.every((id)=>next.has(id)))visibleIds.forEach((id)=>next.delete(id));else visibleIds.forEach((id)=>next.add(id));return next;});
  const confirmArchiveMany=async()=>{if(!selectedItems.length)return;const accepted=await confirm({eyebrow:'SELECCIÓN MASIVA DE INVENTARIO',title:`¿Eliminar ${selectedItems.length} artículo(s) del catálogo activo?`,description:'Los artículos dejarán de aparecer en las vistas operativas.',tone:'danger',destructive:true,confirmLabel:`Eliminar ${selectedItems.length} artículo(s)`,cancelLabel:'Conservar artículos',summaryItems:[{label:'Artículos seleccionados',value:String(selectedItems.length)},{label:'Primer artículo',value:selectedItems[0]?.name||'—'}],consequences:['Se conservan todos los movimientos, conteos y datos históricos.','No se borran ni ajustan existencias históricas.']});if(!accepted)return;await onArchiveMany(selectedItems);setSelectedIds(new Set());};
  const assignSelectedBranch=async()=>{if(!selectedItems.length||!bulkBranch||bulkBusy||!onAssignBranchMany)return;setBulkBusy(true);setBulkFeedback('');try{const completed=await onAssignBranchMany(selectedItems,bulkBranch);if(completed){setSelectedIds(new Set());setBulkBranch('');setBulkFeedback('Asignación completada. Los conteos físicos siguen pendientes.');}}catch(error){setBulkFeedback(error instanceof Error?error.message:'No se pudo completar la asignación.');}finally{setBulkBusy(false);}};
  const copySelected=async()=>{if(!selectedItems.length)return;const content=selectedItems.map((item)=>`${item.sku||item.remoteItemId}\t${item.name}${item.variant?`\t${item.variant}`:''}`).join('\n');try{await navigator.clipboard.writeText(content);setBulkFeedback(`${selectedItems.length} artículos copiados.`);}catch{setBulkFeedback('El navegador no permitió copiar la selección.');}};
  const canSelect = canArchive || Boolean(onAssignBranchMany);
  const canEditItemCost = item => canEditCosts && canViewCost(item);
  const inventoryActions = (item, index: number): ContextMenuAction[] => [
    ...(onInspect ? [{ label: 'Ver detalle de existencias', icon: <Eye size={14}/>, onSelect: () => onInspect(item) }] : []),
    ...(canEdit ? [{ label: 'Editar ficha del artículo', icon: <SlidersHorizontal size={14}/>, onSelect: () => onEdit(item) }] : []),
    ...(canEdit && firstRow.get(item.remoteItemId) === index ? [{ label: 'Duplicar artículo', icon: <Copy size={14}/>, onSelect: () => onDuplicate(item) }] : []),
    ...((canMove(item) || canReserve(item) || canRequestTransfer || canEditItemCost(item)) ? [{ kind: 'separator' as const, label: '', onSelect: () => {} }] : []),
    ...(canMove(item) ? [
      { label: 'Registrar entrada', icon: <ArrowDownToLine size={14}/>, onSelect: () => onMovement(item, 'entrada') },
      { label: 'Registrar salida', icon: <ArrowUpFromLine size={14}/>, onSelect: () => onMovement(item, 'consumo') },
      { label: 'Conteo / ajuste', icon: <ChartNoAxesCombined size={14}/>, onSelect: () => onMovement(item, 'ajuste') },
    ] : []),
    ...(canReserve(item) && !item.sourceStatus ? [{ label: 'Administrar reserva', icon: <ArrowLeftRight size={14}/>, onSelect: () => onReserve(item) }] : []),
    ...(canEditItemCost(item) ? [{ label: 'Editar costo unitario', icon: <DollarSign size={14}/>, onSelect: () => onCost(item) }] : []),
    ...(canRequestTransfer ? [{ label: 'Solicitar traslado', icon: <ArrowLeftRight size={14}/>, onSelect: () => onTransfer(item) }] : []),
    ...(canArchive ? [{ kind: 'separator' as const, label: '', onSelect: () => {} }, { label: 'Eliminar del catálogo activo', icon: <Trash2 size={14}/>, onSelect: () => onArchive(item), destructive: true }] : []),
  ];
  const analyticsRows = mode === 'analytics' && !hidden ? filtered : emptyRows;
  const usage = useMemo(() => summarizeInventoryUsage(analyticsRows), [analyticsRows]);
  const physical = analyticsRows.filter((item) => getInventoryBalance(item).physical !== null);
  const health = useMemo(() => {
    const summary = { total: 0, inStock: 0, replenish: 0, minimumPending: 0, outOfStock: 0, uncounted: 0 };
    for (const item of analyticsRows) {
      if (item.archived) continue;
      summary.total += 1;
      const priority = getInventoryPriority(item);
      if (priority === 'healthy') summary.inStock += 1;
      else if (priority === 'below' || priority === 'minimum') summary.replenish += 1;
      else if (priority === 'minimum_unconfigured') summary.minimumPending += 1;
      else if (priority === 'unavailable') summary.outOfStock += 1;
      else summary.uncounted += 1;
    }
    return summary;
  }, [analyticsRows]);
  const replenishmentCount = health.replenish;
  const valued = physical.filter((item) => item.unitCost !== null);
  const stockValue = valued.reduce((sum, item) => sum + item.quantity * item.unitCost, 0);
  const days = (date) => date ? Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 86400000)) : null;
  const libraryProducts = !metadataEdit ? [] : referenceProducts.filter((product) => normalized(`${product.name} ${product.tags.join(' ')}`).includes(normalized(libraryTerm)));
  const statusOptions = ['Todos', 'En stock', 'Reponer', 'Mínimo pendiente', 'Sin disponible', 'Por verificar', 'Sin conteo'];
  const statusTotals = useMemo(() => {
    const totals: Record<string, number> = { Todos: 0 };
    for (const item of items) {
      if (item.archived) continue;
      totals.Todos++;
      const key = inventoryState(item);
      totals[key] = (totals[key] || 0) + 1;
    }
    return totals;
  }, [items]);
  const statusCount = (value: string) => statusTotals[value] || 0;

  const totalFilteredCount = health.total;
  const inStockPct = totalFilteredCount ? Math.round((health.inStock / totalFilteredCount) * 100) : 0;
  const replenishPct = totalFilteredCount ? Math.round((health.replenish / totalFilteredCount) * 100) : 0;
  const minimumPendingPct = totalFilteredCount ? Math.round((health.minimumPending / totalFilteredCount) * 100) : 0;
  const outOfStockPct = totalFilteredCount ? Math.round((health.outOfStock / totalFilteredCount) * 100) : 0;
  const uncountedPct = totalFilteredCount ? Math.round((health.uncounted / totalFilteredCount) * 100) : 0;

  const branchMetrics = useMemo(() => {
    const map = new Map();
    analyticsRows.forEach((item) => {
      if (item.archived) return;
      const b = item.branch || 'Sin sucursal';
      const cur = map.get(b) || { total: 0, inStock: 0, replenish: 0, minimumPending: 0, outOfStock: 0, uncounted: 0, value: 0 };
      cur.total += 1;
      const priority = getInventoryPriority(item);
      if (priority === 'healthy') cur.inStock += 1;
      else if (priority === 'below' || priority === 'minimum') cur.replenish += 1;
      else if (priority === 'minimum_unconfigured') cur.minimumPending += 1;
      else if (priority === 'unavailable') cur.outOfStock += 1;
      else cur.uncounted += 1;
      if (getInventoryBalance(item).physical !== null && item.unitCost !== null) {
        cur.value += (Number(item.quantity) || 0) * Number(item.unitCost);
      }
      map.set(b, cur);
    });
    return [...map.entries()].map(([name, data]) => ({ name, ...data })).sort((a, b) => b.total - a.total);
  }, [analyticsRows]);

  const areaMetrics = useMemo(() => {
    const map = new Map();
    analyticsRows.forEach((item) => {
      if (item.archived) return;
      const a = item.area || 'Sin área';
      const cur = map.get(a) || { total: 0, alerts: 0, value: 0 };
      cur.total += 1;
      const priority = getInventoryPriority(item);
      if (priority === 'unavailable' || priority === 'below' || priority === 'minimum') {
        cur.alerts += 1;
      }
      if (getInventoryBalance(item).physical !== null && item.unitCost !== null) {
        cur.value += (Number(item.quantity) || 0) * Number(item.unitCost);
      }
      map.set(a, cur);
    });
    return [...map.entries()].map(([name, data]) => ({ name, ...data })).sort((a, b) => b.total - a.total);
  }, [analyticsRows]);

  const topConsumedItems = useMemo(() => {
    return analyticsRows
      .filter((item) => Number(item.consumedLast30Days) > 0)
      .sort((a, b) => (Number(b.consumedLast30Days) || 0) - (Number(a.consumedLast30Days) || 0))
      .slice(0, 6);
  }, [analyticsRows]);

  const reservedItemsList = useMemo(() => {
    return analyticsRows
      .filter((item) => Number(item.reservedQuantity) > 0)
      .sort((a, b) => (Number(b.reservedQuantity) || 0) - (Number(a.reservedQuantity) || 0))
      .slice(0, 6);
  }, [analyticsRows]);

  const activeCatalogCount = items.filter((item) => !item.archived).length;
  const hasActiveFilters = Boolean(term || area !== 'Todas' || branch !== 'Todas' || type !== 'Todos' || status !== 'Todos' || tag !== 'Todos');
  const clearAllFilters = () => {
    setTerm('');
    setArea('Todas');
    setBranch('Todas');
    setType('Todos');
    setStatus('Todos');
    setTag('Todos');
  };

  return <><section id={id} hidden={hidden} className="panel inventory-insights">
    <header className="inventory-insights-header"><div><span className="eyebrow">ARTÍCULOS FÍSICOS</span><h3>Catálogo de inventario</h3><p>Las fotos son referencias. Consulta el saldo y el estado del conteo para confirmar existencias.</p></div>
      <nav className="inventory-insights-modes" aria-label="Modo de vista">{viewModes.map(({ key, Icon }) => <button type="button" key={key} className={mode === key ? 'active' : ''} onClick={() => setMode(key)} title={`Vista ${modeNames[key]}`} aria-pressed={mode === key}><Icon size={16}/><span>{modeNames[key]}</span></button>)}</nav>
    </header>
    <nav className="inventory-quick-status" aria-label="Filtrar artículos por estado">{statusOptions.map((value) => <button type="button" key={value} className={`${status === value ? 'active' : ''} ${value === 'Reponer' || value === 'Sin disponible' ? 'attention' : ''}`} onClick={() => setStatus(value)} aria-pressed={status === value}><span>{value}</span><b>{statusCount(value)}</b></button>)}</nav>
    <div className="inventory-insights-filters"><label className="inventory-insights-search"><Search size={15} aria-hidden="true"/><input aria-label="Buscar artículos por nombre, ID o etiqueta" value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Nombre, SKU, ubicación o etiqueta"/></label>
      {[
        { label: 'Sucursal', allValue: 'Todas', allLabel: 'Sucursal: Todas', value: branch, setValue: setBranch, choices: branches },
        { label: 'Área', allValue: 'Todas', allLabel: 'Área: Todas', value: area, setValue: setArea, choices: areas },
        { label: 'Tipo', allValue: 'Todos', allLabel: 'Tipo: Todos', value: type, setValue: setType, choices: types },
        { label: 'Etiqueta', allValue: 'Todos', allLabel: 'Etiqueta: Todas', value: tag, setValue: setTag, choices: tags },
      ].map(({ label, allValue, allLabel, value, setValue, choices }) => <select key={label} aria-label={label} value={value} onChange={(event) => setValue(event.target.value)}><option value={allValue}>{allLabel}</option>{choices.map((choice) => <option key={choice} value={choice}>{choice}</option>)}</select>)}
      <span className="inventory-results-counter" role="status"><b>{filtered.length}</b> de {activeCatalogCount} registros coinciden</span>{hasActiveFilters && <button type="button" className="inventory-clear-filters" onClick={clearAllFilters}>Limpiar filtros</button>}
    </div>
    {hasActiveFilters && (
      <div className="inventory-active-filters" role="region" aria-label="Filtros aplicados">
        <span>Filtros activos:</span>
        {term && <button type="button" className="inventory-filter-chip" onClick={() => setTerm('')}>Búsqueda: “{term}” <X size={12} aria-hidden="true"/></button>}
        {status !== 'Todos' && <button type="button" className="inventory-filter-chip" onClick={() => setStatus('Todos')}>Estado: {status} <X size={12} aria-hidden="true"/></button>}
        {branch !== 'Todas' && <button type="button" className="inventory-filter-chip" onClick={() => setBranch('Todas')}>Sucursal: {branch} <X size={12} aria-hidden="true"/></button>}
        {area !== 'Todas' && <button type="button" className="inventory-filter-chip" onClick={() => setArea('Todas')}>Área: {area} <X size={12} aria-hidden="true"/></button>}
        {type !== 'Todos' && <button type="button" className="inventory-filter-chip" onClick={() => setType('Todos')}>Tipo: {type} <X size={12} aria-hidden="true"/></button>}
        {tag !== 'Todos' && <button type="button" className="inventory-filter-chip" onClick={() => setTag('Todos')}>Etiqueta: {tag} <X size={12} aria-hidden="true"/></button>}
        <button type="button" className="inventory-filter-chip is-reset" onClick={clearAllFilters}>Limpiar todos</button>
      </div>
    )}
    {canSelect&&<div className="inventory-bulk-bar"><label className="inventory-bulk-select"><input type="checkbox" checked={uniqueFiltered.length>0&&uniqueFiltered.every((item)=>selectedIds.has(item.remoteItemId))} onChange={()=>selectVisible(uniqueFiltered)}/> Todos los filtrados ({uniqueFiltered.length})</label>
      {mode !== 'analytics' && pagination.pages > 1 && <label className="inventory-bulk-select"><input type="checkbox" checked={uniquePage.length>0 && uniquePage.every(item=>selectedIds.has(item.remoteItemId))} onChange={()=>selectVisible(uniquePage)}/>Esta página ({uniquePage.length})</label>}
      {selectedItems.length>0&&<div className="inventory-bulk-tools" aria-label="Herramientas de selección masiva"><span className="inventory-bulk-count">{selectedItems.length} seleccionados</span>
        {onAssignBranchMany&&<div className="inventory-bulk-branch"><MapPin size={14}/><select aria-label="Sucursal para asignación masiva" value={bulkBranch} onChange={(event)=>setBulkBranch(event.target.value)}><option value="">Asignar sucursal…</option>{branchOptions.map((name)=><option key={name} value={name}>{name}</option>)}</select><button type="button" className="button button-outline" onClick={assignSelectedBranch} disabled={!bulkBranch||bulkBusy}><MapPin size={13}/>{bulkBusy?'Asignando…':'Asignar sucursal'}</button></div>}
        <button type="button" className="button button-outline" onClick={copySelected}><Copy size={13}/>Copiar lista</button>{canArchive&&<button type="button" className="inventory-delete-small" onClick={()=>void confirmArchiveMany()}><Trash2 size={13}/>Eliminar seleccionados</button>}<button type="button" className="inventory-bulk-clear" onClick={()=>{setSelectedIds(new Set());setBulkFeedback('');}} aria-label="Limpiar selección"><X size={14}/>Limpiar</button>
        {onAssignBranchMany&&<small>Asignar sucursal solo configura variantes sin sucursal ni saldo físico. Los conteos e historial se conservan.</small>}{bulkFeedback&&<span className="inventory-bulk-feedback" role="status">{bulkFeedback}</span>}
      </div>}
    </div>}
    {!hidden && mode !== 'analytics' && <InventoryPager data={pagination}/>}
    {hidden ? null : mode === 'analytics' ? (
      <div className="inventory-analytics-dashboard">
        <div className="inventory-analytics-kpis">
          <article className="inventory-analytics-kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-label">Valor en stock contado</span>
              <span className="kpi-icon-badge purple"><DollarSign size={14}/></span>
            </div>
            <b className="kpi-value">{canSeeCosts ? formatMoney(stockValue) : 'Restringido'}</b>
            <small className="kpi-subtext">
              {canSeeCosts ? `${valued.length} de ${physical.length} artículos contados con costo` : 'Requiere permisos de costos'}
            </small>
          </article>

          <article className="inventory-analytics-kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-label">Artículos en stock activo</span>
              <span className="kpi-icon-badge green"><CheckCircle2 size={14}/></span>
            </div>
            <b className="kpi-value"><NumberTicker value={health.inStock}/> <span className="kpi-pct green">({inStockPct}%)</span></b>
            <small className="kpi-subtext">Existencias seguras por encima del mínimo</small>
          </article>

          <article className={`inventory-analytics-kpi-card ${replenishmentCount > 0 ? 'kpi-card-warning' : ''}`}>
            {replenishmentCount > 0 && <BorderBeam />}
            <div className="kpi-card-header">
              <span className="kpi-label">Saldos bajo mínimo</span>
              <span className="kpi-icon-badge amber"><AlertTriangle size={14}/></span>
            </div>
            <b className="kpi-value warning-text"><NumberTicker value={replenishmentCount}/> <span className="kpi-pct amber">({replenishPct}%)</span></b>
            <small className="kpi-subtext">Artículos que requieren reposición prioritaria</small>
          </article>

          <article className={`inventory-analytics-kpi-card ${health.outOfStock > 0 ? 'kpi-card-danger' : ''}`}>
            <div className="kpi-card-header">
              <span className="kpi-label">Sin disponible</span>
              <span className="kpi-icon-badge red"><Package size={14}/></span>
            </div>
            <b className="kpi-value danger-text"><NumberTicker value={health.outOfStock}/> <span className="kpi-pct red">({outOfStockPct}%)</span></b>
            <small className="kpi-subtext">Sin saldo disponible (agotado o reservado)</small>
          </article>

          <article className="inventory-analytics-kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-label">Mínimo pendiente</span>
              <span className="kpi-icon-badge blue"><SlidersHorizontal size={14}/></span>
            </div>
            <b className="kpi-value"><NumberTicker value={health.minimumPending}/> <span className="kpi-pct purple">({minimumPendingPct}%)</span></b>
            <small className="kpi-subtext">Contados sin mínimo configurado</small>
          </article>

          <article className="inventory-analytics-kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-label">Pendientes de conteo</span>
              <span className="kpi-icon-badge blue"><Clock size={14}/></span>
            </div>
            <b className="kpi-value"><NumberTicker value={health.uncounted}/> <span className="kpi-pct purple">({uncountedPct}%)</span></b>
            <small className="kpi-subtext">En catálogo, pendiente de inventario físico</small>
          </article>

          <article className="inventory-analytics-kpi-card">
            <div className="kpi-card-header">
              <span className="kpi-label">Movimientos últimos 30 días</span>
              <span className="kpi-icon-badge purple"><TrendingUp size={14}/></span>
            </div>
            <b className="kpi-value"><NumberTicker value={usage.recordsLast30Days}/> <span className="kpi-sub-unit">artículos</span></b>
            <small className="kpi-subtext">Con salidas o consumo directo en taller</small>
          </article>
        </div>

        <div className="inventory-analytics-strip-card">
          <div className="analytics-strip-header">
            <div>
              <h4>Salud y distribución general del inventario</h4>
              <p>Composición de los {totalFilteredCount} artículos filtrados según su estado operativo actual</p>
            </div>
            <div className="analytics-strip-meta">
              <span>{health.inStock + health.replenish + health.minimumPending + health.outOfStock} con saldo evaluado ({Math.round(((health.inStock + health.replenish + health.minimumPending + health.outOfStock) / (totalFilteredCount || 1)) * 100)}%)</span>
            </div>
          </div>
          <div className="inventory-health-progress-bar" role="progressbar" aria-label="Distribución de salud del inventario">
            {inStockPct > 0 && <div className="bar-segment bar-ok" style={{ width: `${inStockPct}%` }} title={`En stock: ${health.inStock} (${inStockPct}%)`} />}
            {replenishPct > 0 && <div className="bar-segment bar-warning" style={{ width: `${replenishPct}%` }} title={`Reponer: ${health.replenish} (${replenishPct}%)`} />}
            {minimumPendingPct > 0 && <div className="bar-segment" style={{ width: `${minimumPendingPct}%`, background: '#64748b' }} title={`Mínimo pendiente: ${health.minimumPending} (${minimumPendingPct}%)`} />}
            {outOfStockPct > 0 && <div className="bar-segment bar-danger" style={{ width: `${outOfStockPct}%` }} title={`Sin disponible: ${health.outOfStock} (${outOfStockPct}%)`} />}
            {uncountedPct > 0 && <div className="bar-segment bar-uncounted" style={{ width: `${uncountedPct}%` }} title={`Sin conteo / por verificar: ${health.uncounted} (${uncountedPct}%)`} />}
          </div>
          <div className="inventory-health-legend">
            <button type="button" className="legend-item" onClick={() => setStatus('En stock')}>
              <span className="legend-dot dot-ok" />
              <span className="legend-title">En stock</span>
              <b>{health.inStock}</b>
              <small>({inStockPct}%)</small>
            </button>
            <button type="button" className="legend-item" onClick={() => setStatus('Reponer')}>
              <span className="legend-dot dot-warning" />
              <span className="legend-title">Reponer</span>
              <b>{health.replenish}</b>
              <small>({replenishPct}%)</small>
            </button>
            <button type="button" className="legend-item" onClick={() => setStatus('Mínimo pendiente')}>
              <span className="legend-dot" style={{ background: '#64748b' }} />
              <span className="legend-title">Mínimo pendiente</span>
              <b>{health.minimumPending}</b>
              <small>({minimumPendingPct}%)</small>
            </button>
            <button type="button" className="legend-item" onClick={() => setStatus('Sin disponible')}>
              <span className="legend-dot dot-danger" />
              <span className="legend-title">Sin disponible</span>
              <b>{health.outOfStock}</b>
              <small>({outOfStockPct}%)</small>
            </button>
            <button type="button" className="legend-item" onClick={() => setStatus('Sin conteo')}>
              <span className="legend-dot dot-uncounted" />
              <span className="legend-title">Sin conteo</span>
              <b>{health.uncounted}</b>
              <small>({uncountedPct}%)</small>
            </button>
          </div>
        </div>

        <div className="inventory-analytics-split-grid">
          <div className="inventory-analytics-section-card">
            <div className="section-card-title">
              <Building2 size={16} />
              <div>
                <h4>Distribución por Sucursal y Área Operativa</h4>
                <small>Carga de materiales y alertas por centro de trabajo</small>
              </div>
            </div>

            <div className="analytics-branches-row">
              {branchMetrics.map((b) => (
                <div key={b.name} className="analytics-branch-box">
                  <div className="branch-box-head">
                    <Store size={14} />
                    <b>{b.name}</b>
                    <span className="branch-total-badge">{b.total} artículos</span>
                  </div>
                  <div className="branch-box-stats">
                    <span>En stock: <strong>{b.inStock}</strong></span>
                    <span>Bajo mínimo: <strong className={b.replenish > 0 ? 'text-amber' : ''}>{b.replenish}</strong></span>
                    <span>Sin disponible: <strong className={b.outOfStock > 0 ? 'text-red' : ''}>{b.outOfStock}</strong></span>
                    {b.minimumPending > 0 && <span>Mín. pendiente: <strong>{b.minimumPending}</strong></span>}
                    <span>Sin conteo: <strong>{b.uncounted}</strong></span>
                  </div>
                  {canSeeCosts && b.value > 0 && (
                    <div className="branch-box-value">
                      <small>Valoración parcial:</small>
                      <strong>{formatMoney(b.value)}</strong>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <h5 className="sub-section-title">Desglose por Áreas de Producción</h5>
            <div className="analytics-areas-list">
              {areaMetrics.slice(0, 6).map((a) => {
                const pct = Math.round((a.total / (totalFilteredCount || 1)) * 100);
                return (
                  <div key={a.name} className="analytics-area-row">
                    <div className="area-info">
                      <span className="area-name">{a.name}</span>
                      <span className="area-count">{a.total} artículos ({pct}%)</span>
                    </div>
                    <div className="area-bar-bg">
                      <div className="area-bar-fill" style={{ width: `${Math.min(100, pct * 2)}%` }} />
                    </div>
                    <div className="area-badges">
                      {a.alerts > 0 ? (
                        <span className="area-alert-badge">{a.alerts} en alerta</span>
                      ) : (
                        <span className="area-ok-badge">Sin alertas</span>
                      )}
                      {canSeeCosts && a.value > 0 && <span className="area-val">{formatMoney(a.value)}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="inventory-analytics-section-card">
            <div className="section-card-title">
              <Activity size={16} />
              <div>
                <h4>Mayor Consumo Reciente (30 Días)</h4>
                <small>Materiales con mayor rotación y salidas registradas</small>
              </div>
            </div>

            <div className="analytics-top-list">
              {topConsumedItems.length > 0 ? (
                topConsumedItems.map((item, idx) => {
                  const maxConsumed = Number(topConsumedItems[0]?.consumedLast30Days) || 1;
                  const barWidth = Math.max(8, Math.round(((Number(item.consumedLast30Days) || 0) / maxConsumed) * 100));
                  return (
                    <div key={item.id} className="top-consumed-item">
                      <div className="top-rank-badge">#{idx + 1}</div>
                      <div className="top-item-details">
                        <div className="top-item-header">
                          <b>{item.name}</b>
                          <span className="top-consumed-val">
                            {Number(item.consumedLast30Days).toLocaleString('es-EC', { maximumFractionDigits: 2 })} {item.unit}
                          </span>
                        </div>
                        <div className="top-item-sub">
                          <span>{item.branch} · {item.area}</span>
                          <span className={`inventory-status ${inventoryStatusClass(item)}`}>{inventoryState(item)}</span>
                        </div>
                        <div className="top-item-bar-bg">
                          <div className="top-item-bar-fill" style={{ width: `${barWidth}%` }} />
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="analytics-empty-state">
                  <Clock size={20} />
                  <p>No se registran salidas en los últimos 30 días para los artículos filtrados.</p>
                </div>
              )}
            </div>

            <h5 className="sub-section-title">Consumo Histórico Acumulado por Unidad</h5>
            <div className="analytics-units-grid">
              {usage.totalsByUnit.slice(0, 6).map(({ unit, quantity }) => (
                <div key={unit} className="analytics-unit-card">
                  <span className="unit-label">{unit}</span>
                  <b className="unit-amount">{quantity.toLocaleString('es-EC', { maximumFractionDigits: 2 })}</b>
                  <small>despachado históricamente</small>
                </div>
              ))}
              {usage.totalsByUnit.length === 0 && (
                <small className="analytics-no-data">Sin historial de consumo registrado.</small>
              )}
            </div>

            {reservedItemsList.length > 0 && (
              <div className="analytics-reservations-summary">
                <div className="reservations-header">
                  <Lock size={14} />
                  <span>Artículos con unidades reservadas para trabajos activos</span>
                </div>
                <div className="reservations-tags">
                  {reservedItemsList.map((res) => (
                    <span key={res.id} className="res-tag">
                      {res.name}: <b>{res.reservedQuantity} {res.unit}</b>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    ) : mode === 'cards' ? <div className="inventory-insights-cards">{pageItems.map((item, pageIndex) => { const index = pagination.start + pageIndex; const image = productImage(item); const selected = selectedIds.has(item.remoteItemId); const healthPercent = inventoryHealthPercent(item); return <ContextMenu key={item.id} className="inventory-card-context" label={`Acciones para ${item.name}`} actions={inventoryActions(item, index)}>
          <article className={`inventory-product-card is-card-${inventoryStatusClass(item)}${selected ? ' is-selected' : ''}`}>
            <button type="button" className={`inventory-product-image ${visibleReferenceLabel(image.label) ? 'suggested' : ''}`} onClick={() => image.path && setImagePreview({path:image.path,name:item.name,label:image.label||'Imagen de referencia',images:image.gallery,index:0})} disabled={!image.path} aria-label={image.path ? image.gallery.length > 1 ? `Abrir galería de ${image.gallery.length} imágenes de ${item.name}` : `Ver imagen de ${item.name}` : undefined}>
              {image.path ? <><img src={image.path} alt={`Imagen de ${item.name}`} loading="lazy" decoding="async"/>{visibleReferenceLabel(image.label) && <span className="inventory-reference-badge">{visibleReferenceLabel(image.label)}</span>}{image.gallery.length > 1 && <span className="inventory-image-count" aria-hidden="true">{image.gallery.length} fotos</span>}</> : <ImageIcon size={22}/>}
            </button>
            <div className="inventory-product-main">
              <div>
                <b>{item.name}</b>
                <small className="inventory-product-submeta">
                  <code className="inventory-card-sku">{item.variantSku || item.sku || item.id}</code>
                  <span>{item.branch || 'Sin sucursal'}{item.location ? ` · ${item.location}` : ''}</span>
                  <span>{item.area || 'Sin área'}</span>
                </small>
                {item.variant && <small className="inventory-product-variant">Variante: {item.variant}</small>}
                {item.customFields?.condition_status && <small className={`inventory-condition-chip is-${String(item.customFields.condition_status).toLowerCase().replaceAll(' ','-')}`}>Condición · {String(item.customFields.condition_status)}{item.customFields.condition_note ? ` · ${String(item.customFields.condition_note)}` : ''}</small>}
              </div>
            </div>
            <div className="inventory-product-tags">
              {item.itemType && <em className="is-type-tag">{item.itemType}</em>}{(item.tags || []).slice(0, 5).map((value) => <em key={value}>{value}</em>)}
            </div>
            <div className="inventory-product-state">
              <span className={`inventory-status ${inventoryStatusClass(item)}`}>{inventoryState(item)}</span>
              {!item.sourceStatus && (minimumConfigured(item) ? Number(item.minimum) > 0 && <small className="inventory-card-min-hint" title="Mínimo de reposición">Mín. {item.minimum}</small> : <small className="inventory-card-min-hint is-pending" title="Define un mínimo de reposición">Mínimo pendiente</small>)}
              {canSelect&&<label className="inventory-card-select"><input type="checkbox" aria-label={`Seleccionar ${item.name}`} checked={selected} onChange={()=>toggleSelected(item.remoteItemId)}/></label>}
            </div>
            {healthPercent !== null && <div className="inventory-card-health-meter" role="progressbar" aria-label={`Salud de stock de ${item.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={healthPercent ?? undefined} aria-valuetext={inventoryHealthText(item, healthPercent)} title={inventoryHealthText(item, healthPercent)}>
              <i className={`is-${inventoryStatusClass(item)}`} style={{ width: `${healthPercent}%` }} />
            </div>}
            <div className="inventory-product-facts">
              <span className="is-fact-primary">Físico<strong>{item.sourceStatus ? 'Sin contar' : `${item.quantity} ${item.unit}`}</strong></span>
              <span className="is-fact-primary">Reservado<strong>{item.sourceStatus ? '—' : `${item.reservedQuantity ?? 0} ${item.unit}`}</strong></span>
              <span className={`is-fact-primary is-available-${inventoryStatusClass(item)}`}>Disponible<strong>{item.sourceStatus || item.availableQuantity === null ? 'Por verificar' : `${item.availableQuantity} ${item.unit}`}</strong></span>
            </div>
            <details className="inventory-card-more">
              <summary>Última entrada y detalles</summary>
              <div className="inventory-product-facts">
              {item.customFields?.source_reported_quantity !== undefined && <span className="is-fact-reference">Ref. hoja importada<strong>{item.customFields.source_reported_quantity} {item.unit} · sin confirmar</strong></span>}
              <span>Última entrada<strong>{days(item.lastRestockAt) === null ? 'Sin registro' : `${days(item.lastRestockAt)} días`}</strong></span>
              <span>Uso 30 días<strong>{item.consumedLast30Days === null ? '—' : `${item.consumedLast30Days} ${item.unit}`}</strong></span>
              {canViewCost(item) && <span className="is-fact-cost">Costo unitario<strong>{item.unitCost === null ? 'Pendiente' : formatMoney(item.unitCost)}</strong></span>}
            </div>
            </details>
            <div className="inventory-product-actions">
              {onInspect && <button type="button" className="button button-outline" onClick={() => onInspect(item)} aria-label={`Ver existencias y movimientos de ${item.name}`}><Eye size={14}/> Ver detalle</button>}
              {canEdit && <button type="button" className="inventory-action-primary" onClick={() => onEdit(item)} title={`Abrir ficha de ${item.name}`}><SlidersHorizontal size={14}/> Abrir ficha</button>}
              {canEditItemCost(item) && <button type="button" className="is-btn-cost" onClick={() => onCost(item)}><DollarSign size={14}/> Costo</button>}
              {canMove(item) && <><button type="button" className="is-btn-in" onClick={() => onMovement(item,'entrada')}><ArrowDownToLine size={14}/> Entrada</button><button type="button" className="is-btn-out" onClick={() => onMovement(item,'consumo')}><ArrowUpFromLine size={14}/> Salida</button><button type="button" className="is-btn-count" onClick={() => onMovement(item,'ajuste')}><ChartNoAxesCombined size={14}/> Conteo</button></>}
            </div>
          </article>
        </ContextMenu>; })}{!filtered.length && <div className="inventory-empty"><p>No hay artículos con estos filtros. Puedes limpiar los filtros para ver todo el catálogo.</p>{hasActiveFilters && <button type="button" className="button button-outline" onClick={clearAllFilters}>Limpiar filtros</button>}</div>}</div> : <div className="inventory-insights-table-wrap table-wrap"><table className="inventory-insights-table"><thead><tr><th>Artículo / ID</th><th>Tipo · tags</th><th>Área · sucursal</th><th>Abastecimiento</th><th>Stock</th><th>Uso 30 días</th><th>Reserva</th>{canSeeCosts && <th>Costo</th>}<th>Estado</th><th>Acciones</th></tr></thead><tbody>{pageItems.map((item, pageIndex) => { const index = pagination.start + pageIndex; const currentStatus = inventoryState(item); const image = productImage(item); return <tr key={item.id} className="inventory-insights-row"><td data-label="Artículo / ID"><ContextMenu className="inventory-row-context" label={`Acciones para ${item.name}`} actions={inventoryActions(item, index)}><div className="inventory-insights-identity">{image.path ? <><img src={image.path} alt={`Imagen de ${item.name}`} loading="lazy" decoding="async"/>{visibleReferenceLabel(image.label) && <span className="inventory-table-mockup-label">{visibleReferenceLabel(image.label)}</span>}</> : <ImageIcon size={16}/>}<div><b>{item.name}</b><small>{item.sku || item.id}{item.variant ? ` · ${item.variant}` : ''}</small></div></div></ContextMenu></td><td data-label="Tipo y etiquetas">{item.itemType || '—'}<small>{(item.tags || []).join(' · ') || 'Sin tags'}</small></td><td data-label="Área · sucursal">{item.area}<small>{item.branch}</small></td><td data-label="Abastecimiento">{item.lastRestockAt ? formatDate(item.lastRestockAt) : 'Sin registro'}<small>{days(item.lastRestockAt) === null ? '—' : `${days(item.lastRestockAt)} días`}</small></td><td data-label="Stock">{item.sourceStatus ? 'Pendiente de conteo' : <><b>{item.quantity} {item.unit}</b><small>{item.reservedQuantity} reservados · {item.availableQuantity ?? '—'} disponibles · mín. {item.minimum} · {item.location || 'MAIN'}</small></>}</td><td data-label="Uso 30 días">{item.consumedLast30Days === null ? '—' : `${item.consumedLast30Days} ${item.unit}`}<small>{item.lifetimeConsumed === null ? 'Sin historial' : `${item.lifetimeConsumed} histórico`}</small></td><td data-label="Reserva">{item.reservedPercent === null ? '—' : `${item.reservedPercent}%`}<small>{item.reservedQuantity} {item.unit}</small></td>{canSeeCosts && <td data-label="Costo">{canViewCost(item) ? (item.unitCost == null ? 'Sin registrar' : formatMoney(item.unitCost)) : 'Restringido'}</td>}<td data-label="Estado"><span className={`inventory-status ${inventoryStatusClass(item)}`}>{currentStatus}</span></td><td data-label="Acciones"><div className="inventory-insights-actions">{onInspect&&<button type="button" aria-label={`Ver existencias y movimientos de ${item.name}`} onClick={()=>onInspect(item)} title="Ver detalle"><Eye size={15}/></button>}{canSelect&&<label className="inventory-table-select"><input type="checkbox" aria-label={`Seleccionar ${item.name}`} checked={selectedIds.has(item.remoteItemId)} onChange={()=>toggleSelected(item.remoteItemId)}/></label>}{canEdit && <button type="button" aria-label={"Editar tipo, etiquetas e imagen de " + item.name} onClick={() => onEdit(item)} title="Editar tipo, tags e imagen"><SlidersHorizontal size={15}/></button>}{canReserve(item) && !item.sourceStatus && <button type="button" aria-label={"Administrar reserva de " + item.name} onClick={() => onReserve(item)} title="Administrar reserva"><Lock size={15}/></button>}{canEditItemCost(item) && <button type="button" aria-label={"Editar costo de " + item.name} onClick={() => onCost(item)} title="Editar costo"><DollarSign size={15}/></button>}{canMove(item) && <><button type="button" aria-label={"Registrar entrada de " + item.name} onClick={() => onMovement(item,'entrada')} title="Registrar entrada"><ArrowDownToLine size={15}/></button><button type="button" aria-label={"Registrar consumo de " + item.name} onClick={() => onMovement(item,'consumo')} title="Registrar consumo"><ArrowUpFromLine size={15}/></button><button type="button" aria-label={"Registrar conteo físico de " + item.name} onClick={() => onMovement(item,'ajuste')} title="Conteo físico"><ClipboardCheck size={15}/></button></>}{canRequestTransfer && <button type="button" aria-label={"Solicitar traslado de " + item.name} onClick={() => onTransfer(item)} title="Solicitar traslado"><ArrowLeftRight size={15}/></button>}{canEdit && firstRow.get(item.remoteItemId) === index && <button type="button" aria-label={"Duplicar " + item.name + " sin existencias ni movimientos"} onClick={() => onDuplicate(item)} title="Duplicar artículo sin existencias ni movimientos"><Copy size={15}/></button>}{canArchive && <button type="button" aria-label={"Eliminar " + item.name + " del catálogo activo, conserva historial"} onClick={() => onArchive(item)} title="Eliminar del catálogo activo; conserva historial" className="inventory-delete-small"><Trash2 size={13}/>Eliminar</button>}</div></td></tr>; })}{!filtered.length && <tr><td colSpan={canSeeCosts ? 10 : 9}><div className="inventory-empty"><p>No hay artículos con estos filtros. Puedes limpiar los filtros para ver todo el catálogo.</p>{hasActiveFilters && <button type="button" className="button button-outline" onClick={clearAllFilters}>Limpiar filtros</button>}</div></td></tr>}</tbody></table></div>}
    {!hidden && mode !== 'analytics' && <InventoryPager data={pagination} bottom/>}
  </section>
    {imagePreview && <Dialog open onOpenChange={(open)=>{if(!open)setImagePreview(null);}} eyebrow="IMAGEN DE REFERENCIA" title={imagePreview.name} description={`${visibleReferenceLabel(imagePreview.images?.[imagePreview.index||0]?.label||imagePreview.label)||'Imagen de referencia'} · No confirma marca, variante ni existencias`} size="xl" className="inventory-image-dialog" footer={Boolean(imagePreview.images&&imagePreview.images.length>1)&&<nav className="inventory-image-lightbox-thumbnails" aria-label="Seleccionar imagen">{imagePreview.images!.map((image,index)=><button type="button" key={`${image.path}-${index}`} className={index===imagePreview.index?"is-active":""} aria-label={`Imagen ${index+1}`} aria-pressed={index===imagePreview.index} onClick={()=>setImagePreview(current => current ? ({ ...current, index }) : current)}><img src={image.path} alt=""/></button>)}</nav>}><div className="inventory-image-lightbox-view"><button type="button" aria-label="Imagen anterior" disabled={(imagePreview.index||0)===0} onClick={()=>setImagePreview(current=>current?{...current,index:Math.max(0,(current.index||0)-1)}:current)}><ChevronLeft size={20}/></button><img src={imagePreview.images?.[imagePreview.index||0]?.path||imagePreview.path} alt={`Imagen ${(imagePreview.index||0)+1} de ${imagePreview.name}`}/><button type="button" aria-label="Imagen siguiente" disabled={(imagePreview.index||0)>=(imagePreview.images?.length||1)-1} onClick={()=>setImagePreview(current=>current?{...current,index:Math.min((current.images?.length||1)-1,(current.index||0)+1)}:current)}><ChevronRight size={20}/></button></div></Dialog>}
    {metadataEdit && canEdit && <InventoryArticleEditor value={metadataEdit} onChange={setMetadataEdit} saving={metadataSaveBusy} onClose={() => { if (!metadataSaveBusy) { setMetadataEdit(null); setLibraryOpen(false); } }} onSave={onSaveMetadata} onDelete={canArchive ? onArchive : undefined} onAssignBranch={onAssignBranch} onTransfer={onTransfer} onMovement={canMove(metadataEdit.sourceItem) ? onMovement : undefined} onCost={onCost} canSeeCosts={canViewCost(metadataEdit.sourceItem)} canEditCosts={canEditItemCost(metadataEdit.sourceItem)} formatMoney={formatMoney} branches={branchOptions} libraryProducts={libraryProducts} libraryCount={referenceLibrary.count} itemTypeOptions={typeSuggestions} tagOptions={tagSuggestions} specificationOptions={specificationOptions} inventoryGroups={inventoryGroups}/>}
    {reservationEdit && <Dialog open onOpenChange={(open)=>{if(!open&&!reservationSaveBusy)setReservationEdit(null);}} eyebrow="CONTROL DE DISPONIBILIDAD" title="Reserva de existencias" description="El POS contará como disponibles solo las unidades no reservadas." size="sm" footer={<><button type="button" className="button button-outline" onClick={()=>setReservationEdit(null)} disabled={reservationSaveBusy}>Cancelar</button><button className="button button-dark" type="submit" form="inventory-reservation-form" disabled={reservationSaveBusy}>{reservationSaveBusy?'Guardando…':'Guardar reserva'}</button></>}><form id="inventory-reservation-form" onSubmit={onSaveReservation} className="inventory-reservation-form"><label>Unidades reservadas<input data-autofocus type="number" min="0" step={inventoryUnitIsDiscrete(items.find((item) => item.id === reservationEdit.itemId)?.unit) ? '1' : '0.001'} max={items.find((item) => item.id === reservationEdit.itemId)?.quantity || 0} required value={reservationEdit.quantity} onChange={(event) => setReservationEdit({ ...reservationEdit, quantity: event.target.value })}/></label><label>Motivo / referencia<input value={reservationEdit.note} onChange={(event) => setReservationEdit({ ...reservationEdit, note: event.target.value })} placeholder="Orden, cliente o solicitud"/></label></form></Dialog>}
  </>;
}

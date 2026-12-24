import { InventoryPager, useInventoryPages } from './inventory/InventoryPager';
import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Boxes, CalendarDays, ChevronLeft, ChevronRight, CircleAlert, ClipboardList, ClipboardCheck, Disc, Droplets, Eye, FileSpreadsheet, Flame, FolderHeart, Image as ImageIcon, Layers, MapPin, PackageCheck, Plus, Ruler, Search, ShoppingCart, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { useWorkspace, formatDate, formatMoney } from '../app/workspace';
import { useAuth } from '../auth/AuthProvider';
import inventoryReferenceLibrary from '../data/inventory-reference-index.json';
import { supabase } from '../lib/supabaseClient';
import './InventoryWorkspace.css';
import './InventoryWorkspaceRefinement.css';
import './InventoryImportTriage.css';
import { InventoryInsights } from './InventoryInsights';
import { InventoryMovementModal, type InventoryItemSummary, type MovementForm } from './InventoryMovementModal';
import { Dialog, useConfirm } from './ui/OperationalKit';
import { InventoryLocations } from './InventoryLocations';
import { InventorySpecificationFields, type InventorySpecificationDraft } from './InventorySpecificationFields';
import { InventoryLonaCutPanel } from './InventoryLonaCutPanel';
import { InventoryMaterialCatalogSetup } from './InventoryMaterialCatalogSetup';
import { InventoryOptionPicker } from './InventoryOptionPicker';
import { InventoryProductImageGallery } from './InventoryProductImageGallery';
const InventoryOperationsCalendar = lazy(() => import('./InventoryOperationsCalendar').then((module) => ({ default: module.InventoryOperationsCalendar })));
import { InventoryRollBook } from './InventoryRollBook';
const InventoryLiveInkMonitor = lazy(() => import('./InventoryLiveInkMonitor').then((module) => ({ default: module.InventoryLiveInkMonitor })));
import { InventoryCmykBatchModal } from './InventoryCmykBatchModal';
const InventoryQuickMobilePad = lazy(() => import('./InventoryQuickMobilePad').then((module) => ({ default: module.InventoryQuickMobilePad })));
import { InventoryWorkshopHome } from './InventoryWorkshopHome';
import { InventoryMovementReceipt, type InventoryMovementReceiptData } from './InventoryMovementReceipt';
import { INVENTORY_REFERENCE_BUCKET, INVENTORY_REFERENCE_PREFIX, inventoryReferenceObjectPath, prepareInventoryReferenceImage, type InventoryGalleryImage } from './inventoryImageUtils';
import { isInventoryItemSkuConflict, isRecoverableInventoryItem, isValidInventoryReference, nextInventorySku, normalizeInventorySku } from '../lib/inventorySku.mjs';
import { normalizeInventoryImagePath } from '../lib/inventoryImageReference.mjs';
import { classifyCatalogInventoryProduct, inventoryBaseUnitSuggestions, inventorySpecificationSuggestions, inventoryTagSuggestions, inventoryTypeSuggestions, inventoryUnitIsDiscrete, inventoryUnitMatchesCatalogSalesUnit, inventoryVariantSpecificationValues, normalizeInventoryCategoryName, normalizeInventoryProductMetadata } from '../lib/inventoryProductMetadata.mjs';
import { inventoryCountDifference, inventoryNeedsReplenishment } from '../lib/inventoryMetrics.mjs';
import { InventoryGroupsPanel, type InventoryGroup } from './InventoryGroupsPanel';
import { InventoryReplenishment } from './InventoryReplenishment';
import { InventoryItemDetail } from './InventoryItemDetail';
import { findDuplicateCatalogInventoryLinkGroups, findInventoryDuplicateGroups, findInventoryIdentityConflicts, formatInventoryQuantity, getInventoryBalance, getInventoryPriority, getInventoryStatus, normalizeInventorySearch, type InventoryEntry } from '../lib/inventoryModel';

const areas = ['Impresión', 'Sublimación', 'Troquelado', 'Láser', 'Taller', 'Neones', 'Bodega general'];
const DEFAULT_CMYK_PRINTERS = ['Plotter Gran Formato 3.20m', 'Plotter Impresión y Corte', 'Plotter Roland 1.60m', 'Plotter Sublimación / Calandra'];
const blankItem = { name:'', category:'', itemType:'', tags:'', referenceImageUrl:'', variant:'', area:'Taller', branch:'Visual Corp', location:'MAIN', unit:'unidad', quantity:'', minimum:'0', minimumConfigured:false, sku:'', notes:'', inventoryGroupId:'', condition:'Sin revisar' };
const inventoryIdentityConflictMessage = (conflicts:any, identity:any) => {
  const messages:string[]=[];
  const skuMatch=conflicts.skuMatches?.[0];
  const nameMatch=conflicts.nameVariantMatches?.[0];
  if(skuMatch)messages.push(`el SKU “${String(identity.sku||identity.variantSku||'').trim()}” ya está asignado a “${skuMatch.name}”${skuMatch.branch?` en ${skuMatch.branch}`:''}`);
  if(nameMatch)messages.push(`“${String(identity.name||'').trim()} · ${String(identity.variant||'').trim()||'sin variante'}” ya existe en ${nameMatch.branch||'esa sucursal'}`);
  return `No se puede guardar: ${messages.join(' y ')}. Abre el registro existente para revisarlo.`;
};
function InventoryIdentityConflictNotice({conflicts,identity,onOpenExisting}:{conflicts:any;identity:any;onOpenExisting?:(item:InventoryEntry)=>void}){
  const existing=conflicts.skuMatches?.[0]||conflicts.nameVariantMatches?.[0];
  if(!existing)return null;
  return <div className="inventory-catalog-integrity is-error" role="alert" aria-live="polite" style={{display:'flex',alignItems:'center',flexWrap:'wrap'}}><CircleAlert size={16}/><span style={{minWidth:0,flex:'1 1 220px',overflowWrap:'anywhere'}}>{inventoryIdentityConflictMessage(conflicts,identity)}</span>{onOpenExisting&&<button type="button" className="button button-outline" style={{maxWidth:'100%',whiteSpace:'normal'}} onClick={()=>onOpenExisting(existing)}>Abrir existente</button>}</div>;
}
const catalogVariantSetupLabelPreview = (draft:any) => {
  const explicit=String(draft?.label||'').trim();
  if(explicit)return explicit;
  const details={talla:draft?.size,color:draft?.color,acabado:draft?.finish,material:draft?.material,capacidad:draft?.capacity,modelo:draft?.model};
  const values=Object.fromEntries(Object.entries(details).filter(([,value])=>Boolean(String(value||'').trim())));
  try{
    const parsed=JSON.parse(String(draft?.otherAttributes||'{}'));
    if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed)){
      for(const [key,value] of Object.entries(parsed))if(typeof value==='string'||typeof value==='number'||typeof value==='boolean')values[key]=value;
    }
  }catch{/* La validación del formulario mostrará el JSON inválido al guardar. */}
  return Object.entries(values).map(([key,value])=>`${key}: ${typeof value==='object'?JSON.stringify(value):String(value)}`).join(' · ');
};
const catalogVariantSetupSkuPreview = (draft:any,target:any,items:InventoryEntry[]) => {
  const manual=String(draft?.sku||'').trim();
  if(manual||!target)return manual;
  const base=String(target.itemSku||'VC-INV').trim();
  const used=new Set((items||[]).flatMap(item=>[item.sku,item.variantSku]).map(normalizeInventorySearch).filter(Boolean));
  for(let sequence=1;sequence<=9999;sequence++){
    const candidate=`${base}-${String(sequence).padStart(2,'0')}`;
    if(!used.has(normalizeInventorySearch(candidate)))return candidate;
  }
  return '';
};
const inventoryReferenceOptions = inventoryReferenceLibrary.products.flatMap((product) => product.images.map((image) => ({ path: image.path, label: `${product.name} · ${image.label}` })));
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const summarizeInventoryVariantAttributes=(attributes:any={})=>{
  const ignored=new Set(['initial_branch_id','source_status','source_status_origin','stock_count_required','condition_status','physical_count_confirmed_at','physical_count_confirmed_by','inventory_create_attempt_token']);
  return Object.entries(attributes&&typeof attributes==='object'&&!Array.isArray(attributes)?attributes:{}).filter(([key,value])=>!ignored.has(key)&&!key.toLocaleLowerCase('es').startsWith('opening_balance_')&&value!==null&&value!==undefined&&value!=='').map(([key,value])=>`${key}: ${typeof value==='object'?JSON.stringify(value):String(value)}`).join(' · ');
};
const withoutOpeningBalanceMarkers=(attributes:any={})=>Object.fromEntries(Object.entries(attributes&&typeof attributes==='object'&&!Array.isArray(attributes)?attributes:{}).filter(([key])=>!key.toLocaleLowerCase('es').startsWith('opening_balance_')));
const inventoryVariantAvailabilityLabel=(stock:any)=>{
  const available=getInventoryBalance(stock).available;
  return available===null?'Disponibilidad por verificar':`${formatInventoryQuantity(available,stock.unit)} disponibles`;
};
const areaCodes = { 'Impresión':'IMP', 'Sublimación':'SUB', 'Troquelado':'TRO', 'Láser':'LAS', 'Taller':'TAL', 'Neones':'NEO', 'Bodega general':'BOD' };
const countMovementLabels = { receipt:'Entrada', consumption:'Consumo', return:'Devolución', waste:'Merma', sale:'Venta', adjustment:'Ajuste', transfer_out:'Salida por traslado', transfer_in:'Recepción de traslado' };
const normalizeImportLookup=(value:unknown)=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es').replace(/[^a-z0-9]+/g,'');
const inventoryImportSourceValue=(value:any):string=>{
  if(value===null||value===undefined||value==='')return '';
  if(typeof value==='object'){
    if(Array.isArray(value))return value.map(inventoryImportSourceValue).filter(Boolean).join(', ');
    const nested=value.value??value.text??value.result;
    return nested!==undefined?inventoryImportSourceValue(nested):JSON.stringify(value);
  }
  return String(value).trim();
};
const inventoryImportSourceIdentity=(candidate:any={},raw:any={},sheet='')=>{
  const name=inventoryImportSourceValue(candidate.name||raw['Nombre del elemento']);
  if(name)return {name,origin:'Nombre reconocido en origen',kind:'recognized'};
  if(normalizeImportLookup(sheet)==='herramientas'){
    const firstColumn=inventoryImportSourceValue(raw.col_1);
    const secondColumn=normalizeImportLookup(inventoryImportSourceValue(raw.col_2));
    if(normalizeImportLookup(firstColumn)==='recursos'&&secondColumn==='cantidad')return {name:'Encabezado de hoja',origin:'Fila de encabezados · no es un recurso',kind:'header'};
    if(firstColumn)return {name:firstColumn,origin:'Nombre leído de la columna 1 · confirmar antes de vincular',kind:'source'};
  }
  return {name:'Sin nombre reconocido',origin:'Revisar la hoja fuente',kind:'missing'};
};
const inventoryImportMatchFields=(row:any={})=>{
  const candidate=row.candidate||{};const raw=row.raw_row||row.raw||{};const sheet=row.source_sheet||row.sourceSheet||'';
  const identity=inventoryImportSourceIdentity(candidate,raw,sheet);
  return {
    name:identity.kind==='header'?'':identity.kind==='source'?identity.name:candidate.name||raw['Nombre del elemento']||row.source_reference||row.sourceReference||'',
    code:candidate.legacyCode||raw.Id||''
  };
};
const inventoryImportSourceFacts=(raw:any={},sheet='')=>[
  ...(normalizeImportLookup(sheet)==='herramientas'&&!(normalizeImportLookup(inventoryImportSourceValue(raw.col_1))==='recursos'&&normalizeImportLookup(inventoryImportSourceValue(raw.col_2))==='cantidad')?[
    {label:'Cantidad declarada',value:inventoryImportSourceValue(raw.col_2)},
    {label:'Observaciones fuente',value:inventoryImportSourceValue(raw.col_3)}
  ]:[]),
  {label:'Stock actual',value:inventoryImportSourceValue(raw['Stock Actual']??raw.Stock)},
  {label:'Cantidad',value:inventoryImportSourceValue(raw.CANTIDAD??raw.Cantidad)},
  {label:'Stock inicial',value:inventoryImportSourceValue(raw['Stock Inicial'])},
  {label:'Entradas',value:inventoryImportSourceValue(raw.Entradas)},
  {label:'Salidas',value:inventoryImportSourceValue(raw.Salidas)},
  {label:'Reserva',value:inventoryImportSourceValue(raw['Porcentaje en Reserva'])},
  {label:'Estado fuente',value:inventoryImportSourceValue(raw.Estado)},
  {label:'Observaciones fuente',value:inventoryImportSourceValue(raw.Observaciones)}
].filter(fact=>fact.value);
const VALID_INVENTORY_SECTIONS = [
  'catalog',
  'stock',
  'replenishment',
  'live-rolls',
  'live-inks',
  'movements',
  'counts',
  'calendar',
  'locations',
  'groups',
  'integrations',
  'imports',
] as const;
type InventorySectionId = typeof VALID_INVENTORY_SECTIONS[number];
const isValidInventorySection = (value: string | null): value is InventorySectionId =>
  Boolean(value && (VALID_INVENTORY_SECTIONS as readonly string[]).includes(value));
const isValidInventoryBrand = (value: string | null): value is 'general' | 'visual' | 'giga' =>
  value === 'general' || value === 'visual' || value === 'giga';
type InventoryPrimaryGroupId = 'articles' | 'stock' | 'workshop' | 'operations' | 'settings';
const INVENTORY_GROUP_FOR_SECTION: Record<string, InventoryPrimaryGroupId> = {
  catalog: 'articles',
  stock: 'stock',
  replenishment: 'stock',
  'live-rolls': 'workshop',
  'live-inks': 'workshop',
  movements: 'operations',
  counts: 'operations',
  calendar: 'operations',
  locations: 'settings',
  groups: 'settings',
  integrations: 'settings',
  imports: 'settings',
};

export function InventoryWorkspace() {
  const { data, setData, flash, refreshRemote } = useWorkspace();
  const [searchParams, setSearchParams] = useSearchParams();
  const { organizationId, user, hasPermission } = useAuth(); const confirm = useConfirm();
  const countActorLabel = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || 'Usuario autenticado';
  const [importRows, setImportRows] = useState<any[]>([]);
  const [importBatches, setImportBatches] = useState<Record<string, any>>({});
  const [pendingImportCount, setPendingImportCount] = useState(null);
  const [matchingImportCount, setMatchingImportCount] = useState(null);
  const [importSheets, setImportSheets] = useState<string[]>([]);
  const [importSheetCounts, setImportSheetCounts] = useState<Record<string,number>>({});
  const [importTriageRows,setImportTriageRows]=useState<any[]>([]);
  const [importTriageLoading,setImportTriageLoading]=useState(false);
  const [importPage, setImportPage] = useState(0);
  const [importSheet, setImportSheet] = useState('Todas');
  const [importBatchFilter, setImportBatchFilter] = useState('Todas');
  const [importSearch, setImportSearch] = useState('');
  const [importSearchQuery, setImportSearchQuery] = useState('');
  const [importReloadKey, setImportReloadKey] = useState(0);
  const [importDataRevision, setImportDataRevision] = useState(-1);
  const [reviewContinuation, setReviewContinuation] = useState<{reloadKey:number;targetIndex:number}|null>(null);
  const [reviewEditor, setReviewEditor] = useState<any>(null);
  const [reviewVariantSearch, setReviewVariantSearch] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);
  const [catalogLinks, setCatalogLinks] = useState([]);
  const [catalogStockCreateProduct,setCatalogStockCreateProduct]=useState<any>(null);
  const [catalogVariantSetupTarget,setCatalogVariantSetupTarget]=useState<any>(null);
  const [catalogVariantSetupDraft,setCatalogVariantSetupDraft]=useState({label:'',sku:'',size:'',color:'',finish:'',material:'',capacity:'',model:'',otherAttributes:'{}'});
  const [catalogVariantSetupBusy,setCatalogVariantSetupBusy]=useState(false);
  const [materialRecipes, setMaterialRecipes] = useState<any[]>([]);
  const [recipeSchemaStatus,setRecipeSchemaStatus]=useState<'checking'|'ready'|'pending'|'error'>('checking');
  const [linkDraft, setLinkDraft] = useState({ catalogProductId:'', variantId:'', branch:'Visual Corp', location:'MAIN' });
  const [catalogLinkBranch,setCatalogLinkBranch]=useState('Visual Corp');
  const [catalogLinkSearch,setCatalogLinkSearch]=useState('');
  const [catalogLinkKindFilter,setCatalogLinkKindFilter]=useState('all');
  const [inventoryIntegrityFilter,setInventoryIntegrityFilter]=useState<'summary'|'duplicates'|'unlinked'>('summary');
  const [recipeDraft, setRecipeDraft] = useState({ catalogProductId:'', variantId:'', branch:'Visual Corp', location:'MAIN', mode:'per_billed_unit', stage:'sale', rate:'1', waste:'0' });
  const [rollWidthDraft,setRollWidthDraft]=useState({itemId:'',widths:[] as number[]});
  const [inventorySetupBusy,setInventorySetupBusy]=useState(false);
  const [navidadImportBusy,setNavidadImportBusy]=useState(false);
  const [navidadImportMessage,setNavidadImportMessage]=useState('');
  const [showCmykBatchModal, setShowCmykBatchModal] = useState(false);
  const [activeSection,setActiveSection]=useState<string>(()=>{
    const param=searchParams.get('seccion');
    return isValidInventorySection(param)?param:'catalog';
  });
  const importsOpen = activeSection === 'imports';
  const [detailItemId,setDetailItemId]=useState<string|null>(null);
  const [collectionFilter,setCollectionFilter]=useState('main');
  const [groupSaving,setGroupSaving]=useState<string|null>(null);
  const [quickMode, setQuickMode] = useState<'entrada' | 'consumo' | null>(null);
  const [movementReceipt, setMovementReceipt] = useState<(InventoryMovementReceiptData & {type: 'entrada' | 'consumo'}) | null>(null);
  const [historyMovementReceipt, setHistoryMovementReceipt] = useState<InventoryMovementReceiptData | null>(null);
  const [workshopDestination, setWorkshopDestination] = useState<'catalog' | 'movements' | 'counts' | 'live-inks' | 'live-rolls' | null>(null);
  const [expressRetryLocked, setExpressRetryLocked] = useState(false);
  const [expressError, setExpressError] = useState('');
  const expressStorageKey = user?.id ? `visualcorp.inventory-express:${organizationId ?? ''}:${user.id}` : '';
  const pendingExpress = useRef<{
    storageKey: string;
    item: InventoryItemSummary;
    draft: MovementForm;
    request: {
      p_request_id: string;
      p_variant_id: string;
      p_branch_id: string;
      p_movement_type: 'receipt' | 'consumption';
      p_quantity: number;
      p_reason: string;
      p_location_code: string;
    };
  } | null>(null);
  const [inventoryBrandScope,setInventoryBrandScope]=useState<'general'|'visual'|'giga'>(()=>{
    const param=searchParams.get('marca');
    return isValidInventoryBrand(param)?param:'general';
  });
  const urlSyncRef = useRef<{ section: string; brand: 'general' | 'visual' | 'giga' }>({
    section: activeSection,
    brand: inventoryBrandScope,
  });
  const urlSectionParam = searchParams.get('seccion');
  const urlBrandParam = searchParams.get('marca');
  useEffect(() => {
    const resolvedSection = isValidInventorySection(urlSectionParam) ? urlSectionParam : 'catalog';
    const resolvedBrand: 'general' | 'visual' | 'giga' = isValidInventoryBrand(urlBrandParam) ? urlBrandParam : 'general';
    if (resolvedSection === urlSyncRef.current.section && resolvedBrand === urlSyncRef.current.brand) return;
    urlSyncRef.current = { section: resolvedSection, brand: resolvedBrand };
    setActiveSection(resolvedSection);
    setInventoryBrandScope(resolvedBrand);
  }, [urlSectionParam, urlBrandParam]);
  useEffect(() => {
    if (activeSection === urlSyncRef.current.section && inventoryBrandScope === urlSyncRef.current.brand) return;
    urlSyncRef.current = { section: activeSection, brand: inventoryBrandScope };
    const nextSection = activeSection === 'catalog' ? null : activeSection;
    const nextBrand = inventoryBrandScope === 'general' ? null : inventoryBrandScope;
    const currentSection = searchParams.get('seccion') ?? null;
    const currentBrand = searchParams.get('marca') ?? null;
    if (currentSection === nextSection && currentBrand === nextBrand) return;
    const next = new URLSearchParams(searchParams);
    if (nextSection) next.set('seccion', nextSection); else next.delete('seccion');
    if (nextBrand) next.set('marca', nextBrand); else next.delete('marca');
    setSearchParams(next, { replace: true });
  }, [activeSection, inventoryBrandScope, searchParams, setSearchParams]);
  const [lookup, setLookup] = useState<{term: string} | null>(null);
  const [inventoryAssignmentRequest,setInventoryAssignmentRequest]=useState<{groupId:string;sequence:number;remoteItemIds:string[]}|null>(null);
  const [catalogIntegrityRows,setCatalogIntegrityRows]=useState<any[]>([]);
  const [catalogIntegrityStatus,setCatalogIntegrityStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [catalogIntegrityRevision,setCatalogIntegrityRevision]=useState(0);
  const [variantRepairTarget,setVariantRepairTarget]=useState<any>(null);
  const [variantRepairDraft,setVariantRepairDraft]=useState({label:'',sku:'',branchId:''});
  const [variantRepairBusy,setVariantRepairBusy]=useState(false);
  const [term,setTerm]=useState(''); const [area,setArea]=useState('Todas'); const [branch,setBranch]=useState('Todas'); const [category,setCategory]=useState('Todas');
  const [showForm,setShowForm]=useState(false); const [savingItem,setSavingItem]=useState(false); const savingItemLock=useRef(false); const pendingItemCreation=useRef<{identity:string;token:string}|null>(null); const [metadataSaveBusy,setMetadataSaveBusy]=useState(false); const metadataSaveLock=useRef(false); const [movement,setMovement]=useState(null); const [transferBusy,setTransferBusy]=useState(false); const movementSaveLock=useRef(false); const [reservationBusy,setReservationBusy]=useState(false); const reservationSaveLock=useRef(false); const [costBusy,setCostBusy]=useState(false); const costSaveLock=useRef(false); const [catalogLinkBusy,setCatalogLinkBusy]=useState(false); const catalogLinkLock=useRef(false); const [materialRecipeBusy,setMaterialRecipeBusy]=useState(false); const materialRecipeLock=useRef(false); const [duplicateBusy,setDuplicateBusy]=useState(false); const duplicateLock=useRef(false); const [liveCmykPrinters,setLiveCmykPrinters]=useState<string[]>([]); const sectionNavRef=useRef<HTMLDivElement>(null); const [navScrollState,setNavScrollState]=useState({canLeft:false,canRight:false}); const [draft,setDraft]=useState(blankItem); const [newProductImages,setNewProductImages]=useState<InventoryGalleryImage[]>([]); const [costEdit,setCostEdit]=useState(null); const [countSession,setCountSession]=useState(null); const [countBusy,setCountBusy]=useState(false); const [countMovementContext,setCountMovementContext]=useState({status:'idle',openedAt:'',total:0,events:[],error:''}); const [countMovementRefresh,setCountMovementRefresh]=useState(0); const [movementPageBusy,setMovementPageBusy]=useState(false); const [movementHistoryExhausted,setMovementHistoryExhausted]=useState(false); const [movementVisibleCount,setMovementVisibleCount]=useState(30);
  useEffect(() => {
    pendingExpress.current = null;
    setExpressRetryLocked(false);
    setExpressError('');
    setMovement(null);
    setMovementReceipt(null);
    setHistoryMovementReceipt(null);
    setQuickMode(null);
    if (!expressStorageKey) return;
    try {
      const stored = sessionStorage.getItem(expressStorageKey);
      if (!stored) return;
      const pending: typeof pendingExpress.current = JSON.parse(stored);
      if (pending?.storageKey !== expressStorageKey || !pending.request?.p_request_id
        || !pending.item?.id || pending.draft?.itemId !== pending.item.id || !pending.draft.express) return;
      pendingExpress.current = pending;
      setMovement(pending.draft);
      setExpressRetryLocked(true);
    } catch {
      // If storage is blocked, the form will report it before sending a new request.
    }
  }, [expressStorageKey]);
  const [movementSearch,setMovementSearch]=useState(''); const [movementTypeFilter,setMovementTypeFilter]=useState('Todos'); const [movementBranchFilter,setMovementBranchFilter]=useState('Todas'); const [movementLocationFilter,setMovementLocationFilter]=useState('Todas');
  useEffect(() => {
    setMovementLocationFilter('Todas');
  }, [movementBranchFilter]);
  useEffect(() => {
    setMovementVisibleCount(30);
  }, [movementSearch, movementTypeFilter, movementBranchFilter, movementLocationFilter, inventoryBrandScope]);
  const dataPrinterNames = useMemo(() => {
    const raw = (data as any)?.printers || (data as any)?.machines || (data as any)?.inventoryActiveInks || [];
    if (!Array.isArray(raw)) return [];
    return [...new Set<string>(
      raw
        .map((entry: any) => typeof entry === 'string' ? entry : String(entry?.machine_name || entry?.name || ''))
        .map((name: string) => name.trim())
        .filter(Boolean),
    )].sort((a, b) => a.localeCompare(b, 'es'));
  }, [data]);
  useEffect(() => {
    if (!showCmykBatchModal || !supabase || !organizationId) return;
    let active = true;
    supabase
      .from('inventory_active_inks')
      .select('machine_name')
      .eq('organization_id', organizationId)
      .is('archived_at', null)
      .then(({ data: rows, error }) => {
        if (!active || error || !rows) return;
        const names = [...new Set<string>(rows.map((r: any) => String(r.machine_name || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
        if (names.length) setLiveCmykPrinters(names);
      });
    return () => { active = false; };
  }, [showCmykBatchModal, organizationId]);
  const [specificationDraft,setSpecificationDraft]=useState<InventorySpecificationDraft>({});
  const [typeFilter,setTypeFilter]=useState('Todos'); const [statusFilter,setStatusFilter]=useState('Todos'); const [tagFilter,setTagFilter]=useState('Todos'); const [viewMode,setViewMode]=useState('table'); const [metadataEdit,setMetadataEdit]=useState<any>(null); const [reservationEdit,setReservationEdit]=useState<any>(null);
  const canViewInventory = (branchId?: string | null) => hasPermission('inventory', 'view', branchId);
  const canEditInventory = (branchId?: string | null) => hasPermission('inventory', 'edit', branchId);
  const canViewCost = (branchId: string | null) =>
    hasPermission('inventory_costs', 'view', branchId) && hasPermission('inventory_costs', 'view_costs', branchId);
  // Unit costs are shared across branches for each variant.
  const canEditCosts = hasPermission('inventory_costs', 'edit', null) && hasPermission('inventory_costs', 'edit_costs', null);
  const canManageSharedInventory = canEditInventory(null);
  const canArchiveInventory = hasPermission('inventory', 'delete_records', null);
  const canReviewImportBatch = (batchId: string) =>
    Boolean(importBatches[batchId] && canEditInventory(importBatches[batchId].branch_id ?? null));
  const visibleBranches = useMemo(() => (data.branches || []).filter(row => hasPermission('inventory', 'view', row.id)), [data.branches, hasPermission]);
  const editableBranches = visibleBranches.filter(row => row.active !== false && canEditInventory(row.id));
  const editableBranchNames = editableBranches.map(row => row.name);
  const canManageInventory = editableBranches.length > 0;
  const editableBranchId = (name: string) => editableBranches.find(row => row.name === name)?.id;
  const canEditLink = (branchId: string) =>
    Boolean(branchId && canEditInventory(branchId) && hasPermission('catalog_admin', 'edit', branchId));
  const linkBranchNames = editableBranches.filter(row => canEditLink(row.id)).map(row => row.name);
  const canManageLinks = linkBranchNames.length > 0;
  const canSetupGrommets = canManageSharedInventory && canEditLink(editableBranches.find(row => row.code === 'VIS')?.id);
  const items = useMemo(() => (data.inventory || []).flatMap(item => {
    const branchId = item.branchId ?? null;
    if (!hasPermission('inventory', 'view', branchId)) return [];
    if (hasPermission('inventory_costs', 'view', branchId) && hasPermission('inventory_costs', 'view_costs', branchId)) return [item];
    return [{ ...item, unitCost: null, supplierName: '' }];
  }), [data.inventory, hasPermission]);
  const draftBranch = editableBranches.find(row=>row.name===draft.branch);
  const draftSkuPrefix=`VC-INV-${areaCodes[draft.area]||'GEN'}-${canManageSharedInventory?'':`${draftBranch?.code||draftBranch?.id||''}-`}`;
  const draftSkuPreview=draft.sku.trim()||nextInventorySku(draftSkuPrefix,items.map((item:any)=>item.sku),items.map((item:any)=>item.variantSku));
  const draftIdentityConflicts = useMemo(()=>findInventoryIdentityConflicts(items,{
    name:draft.name,variant:draft.variant,sku:draftSkuPreview,variantSku:draftSkuPreview?`${draftSkuPreview}-01`:'',branchId:draftBranch?.id||null,branch:draft.branch,
  }),[items,draft.name,draft.variant,draftSkuPreview,draft.branch,draftBranch?.id]);
  const variantRepairIdentityConflicts = useMemo(()=>variantRepairTarget?findInventoryIdentityConflicts(items,{
    name:variantRepairTarget.name,variant:variantRepairDraft.label,sku:variantRepairDraft.sku,branchId:variantRepairDraft.branchId||null,
  }):{skuMatches:[],nameVariantMatches:[]},[items,variantRepairTarget,variantRepairDraft.label,variantRepairDraft.sku,variantRepairDraft.branchId]);
  const catalogVariantSetupPreview = catalogVariantSetupLabelPreview(catalogVariantSetupDraft);
  const catalogVariantSetupSku = catalogVariantSetupSkuPreview(catalogVariantSetupDraft,catalogVariantSetupTarget,items);
  const catalogVariantSetupIdentityConflicts = useMemo(()=>catalogVariantSetupTarget?findInventoryIdentityConflicts(items,{
    name:catalogVariantSetupTarget.itemName,variant:catalogVariantSetupPreview,sku:catalogVariantSetupSku,branchId:catalogVariantSetupTarget.branchId,
  }):{skuMatches:[],nameVariantMatches:[]},[items,catalogVariantSetupTarget,catalogVariantSetupPreview,catalogVariantSetupSku]);
  const inventoryDuplicateGroups=useMemo(()=>findInventoryDuplicateGroups(items),[items]);
  const duplicateCatalogLinkGroups=useMemo(()=>findDuplicateCatalogInventoryLinkGroups(catalogLinks),[catalogLinks]);
  const catalogLinkDraftDuplicate=Boolean(linkDraft.catalogProductId&&linkDraft.variantId&&catalogLinks.some((link:any)=>link.active
    &&link.catalog_product_id===linkDraft.catalogProductId
    &&link.inventory_variant_id===linkDraft.variantId
    &&link.branch_id===(data.branches||[]).find((row:any)=>row.name===linkDraft.branch)?.id));
  const events = useMemo(() => (data.inventoryMovements || []).filter(event => {
    const branchId = event.branchId ?? (data.branches || []).find(row => row.name === event.branch)?.id ?? null;
    return hasPermission('inventory', 'view', branchId);
  }), [data.inventoryMovements, data.branches, hasPermission]);
  const canSeeCosts = visibleBranches.some(row => canViewCost(row.id)) ||
    (canViewInventory(null) && canViewCost(null));
  const openCostEditor = (item: any) => {
    if (!canEditCosts || !item.variantId || !canViewCost(item.branchId ?? null)) return;
    setCostEdit({
      variantId: item.variantId, branchId: item.branchId ?? null, name: item.name,
      unitCost: item.unitCost ?? '', supplierName: item.supplierName || '',
    });
  };
  const inventoryGroups:InventoryGroup[]=data.inventoryGroups||[];
  const rollInventoryGroupId=inventoryGroups.find(group=>normalizeInventoryCategoryName(group.name)==='rollos de impresión')?.id||null;
  const rigidInventoryGroup=inventoryGroups.find(group=>normalizeInventoryCategoryName(group.name)==='sustratos rígidos');
  const branches:string[]=[...new Set<string>(visibleBranches.map((branch:any)=>String(branch.name||'')).filter(Boolean))];
  const catalogLinkBranchId=String((data.branches||[]).find((candidate:any)=>candidate.name===catalogLinkBranch)?.id||'');
  const catalogInventoryRows=useMemo(()=>{
    return (data.catalog||[]).map((product:any)=>{
      const kind=classifyCatalogInventoryProduct(product);
      const links=catalogLinkBranchId?catalogLinks.filter((link:any)=>link.active&&link.catalog_product_id===product.id&&link.branch_id===catalogLinkBranchId):[];
      const inactiveLinks=!links.length&&catalogLinkBranchId?catalogLinks.filter((link:any)=>!link.active&&link.catalog_product_id===product.id&&link.branch_id===catalogLinkBranchId):[];
      const link=links[0]||null;
      const stocks=links.map((candidate:any)=>({link:candidate,stock:items.find((item:any)=>item.variantId===candidate.inventory_variant_id&&item.branchId===candidate.branch_id&&item.location===(candidate.location_code||'MAIN')&&!item.archived)}));
      const stock=stocks[0]?.stock||null;
      const normalizedProductSku=normalizeInventorySearch(product.sku||product.id);
      const matchingInventoryItems=items.filter((item:any)=>!item.archived&&item.branchId===catalogLinkBranchId&&inventoryUnitMatchesCatalogSalesUnit(item.unit)&&(
        normalizeInventorySearch(item.name)===normalizeInventorySearch(product.name)
        ||Boolean(normalizedProductSku&&(normalizeInventorySearch(item.sku)===normalizedProductSku||normalizeInventorySearch(item.variantSku)===normalizedProductSku))
      ));
      const exactInventoryMatch=matchingInventoryItems.length>0;
      const balance=stock?getInventoryBalance(stock):null;
      let status='Sin vínculo';
      let statusTone='unlinked';
      let stockDetail='No controlará existencias en esta sucursal hasta vincular una variante física.';
      if(kind==='service'){
        status='Servicio / bajo pedido';statusTone='neutral';stockDetail='El catálogo lo clasifica como servicio. No se descuenta como producto terminado; configura materiales de producción si aplica.';
      }else if(kind==='area'){
        status='Venta por medidas';statusTone='neutral';stockDetail='No es inventario por unidad. Revisa el consumo de materiales por m² en Recetas.';
      }else if(kind==='unknown'){
        status='Tipo por revisar';statusTone='pending';stockDetail='El tipo comercial no confirma que sea un artículo físico. Verifica el catálogo antes de habilitar existencias.';
      }
      if(inactiveLinks.length){status='Vínculo desactivado';statusTone='pending';stockDetail='Se conserva el historial. Puedes volver a seleccionar variantes para esta sucursal.';}
      if(links.length){
        if(kind!=='quantity'){status='Vínculo heredado por revisar';statusTone='pending';stockDetail='El tipo comercial actual no permite descuento directo de producto terminado. Revisa el vínculo y conserva materiales por receta cuando aplique.';}
        else if(stocks.some(({stock:variantStock}:any)=>!variantStock)){status='Variante sin ficha activa';statusTone='pending';stockDetail='Hay una variante vinculada cuya ficha ya no está activa en esta ubicación.';}
        else if(stocks.some(({stock:variantStock}:any)=>!inventoryUnitMatchesCatalogSalesUnit(variantStock.unit))){status='Unidad incompatible';statusTone='low';stockDetail='Una o más variantes no usan unidad individual (unidad/pieza). Revisa las asignaciones antes de vender.';}
        else {
          const pending=stocks.filter(({stock:variantStock}:any)=>variantStock.sourceStatus||getInventoryBalance(variantStock).physical===null).length;
          const provisional=stocks.filter(({stock:variantStock}:any)=>variantStock?.openingBalanceIntentional);
          const provisionalQuantity=provisional.reduce((sum:number,{stock:variantStock}:any)=>sum+Number(variantStock.quantity||0),0);
          const measured=stocks.filter(({stock:variantStock}:any)=>!variantStock.sourceStatus&&getInventoryBalance(variantStock).physical!==null).map(({stock:variantStock}:any)=>({stock:variantStock,balance:getInventoryBalance(variantStock)}));
          const availableTotal=measured.reduce((sum:number,row:any)=>sum+Number(row.balance.available||0),0);
          const physicalTotal=measured.reduce((sum:number,row:any)=>sum+Number(row.balance.physical||0),0);
          const unit=measured[0]?.stock.unit||stock?.unit||'unidad';
          if(pending){status=`${links.length} variante${links.length===1?'':'s'} · conteo pendiente`;statusTone='pending';stockDetail=provisional.length?`${provisionalQuantity} ${unit} como saldo(s) inicial(es) provisional(es) y ${pending} de ${links.length} variante(s) pendiente(s) de conteo físico. El saldo provisional no está disponible para vender.`:`${pending} de ${links.length} variante(s) sin conteo físico. Los saldos no se infieren del catálogo.`;}
          else if(measured.some((row:any)=>row.balance.available===null)){status='Disponibilidad por verificar';statusTone='pending';stockDetail=`${formatInventoryQuantity(physicalTotal,unit)} físicos en ${links.length} variantes · faltan datos de disponibilidad o reservas.`;}
          else{
            const belowMinimum=measured.some((row:any)=>row.balance.minimumConfigured&&row.balance.available<=row.balance.minimum);
            status=availableTotal<=0?'Agotado':belowMinimum?'Reponer':'Disponible';
            statusTone=availableTotal<=0||belowMinimum?'low':'available';
            stockDetail=`${formatInventoryQuantity(availableTotal,unit)} disponibles sumando ${links.length} variantes · ${formatInventoryQuantity(physicalTotal,unit)} físicos · ${catalogLinkBranch} · MAIN`;
          }
        }
      }
      return {product,kind,links,inactiveLinks,link,stock,stocks,balance,status,statusTone,stockDetail,exactInventoryMatch,matchingInventoryItems};
    });
  },[data.catalog,catalogLinks,items,catalogLinkBranchId,catalogLinkBranch]);
  const filteredCatalogInventoryRows=useMemo(()=>{
    const query=normalizeInventorySearch(catalogLinkSearch);
    return catalogInventoryRows.filter((row:any)=>{
      const matchesKind=catalogLinkKindFilter==='all'||row.kind===catalogLinkKindFilter;
      const text=normalizeInventorySearch([row.product.name,row.product.sku,row.product.family,row.product.category,row.product.id].join(' '));
      return matchesKind&&(!query||text.includes(query));
    }).sort((a:any,b:any)=>a.product.name.localeCompare(b.product.name,'es'));
  },[catalogInventoryRows,catalogLinkSearch,catalogLinkKindFilter]);
  const quantityCatalogInventoryRows=catalogInventoryRows.filter((row:any)=>row.kind==='quantity');
  const unlinkedCatalogQuantityRows=useMemo(()=>quantityCatalogInventoryRows.filter((row:any)=>!row.links.length&&!row.inactiveLinks.length),[quantityCatalogInventoryRows]);
  useEffect(()=>{
    if(!supabase||!organizationId){setCatalogIntegrityRows([]);setCatalogIntegrityStatus('ready');return;}
    let active=true;
    setCatalogIntegrityStatus('loading');
    const loadCatalogIntegrity=async()=>{
      const catalogRows:any[]=[];
      for(let from=0;;from+=500){
        const {data:page,error}=await supabase.from('inventory_items').select('id,sku,name,base_unit,category_id,area_id,inventory_group_id,active').eq('organization_id',organizationId).eq('active',true).order('id').range(from,from+499);
        if(error)throw error;
        catalogRows.push(...(page||[]));
        if((page||[]).length<500)break;
      }
      const activeVariantItemIds=new Set<string>();
      for(let from=0;;from+=1000){
        const {data:page,error}=await supabase.from('inventory_variants').select('id,item_id').eq('organization_id',organizationId).eq('active',true).order('id').range(from,from+999);
        if(error)throw error;
        for(const row of page||[])activeVariantItemIds.add(String(row.item_id));
        if((page||[]).length<1000)break;
      }
      if(active)setCatalogIntegrityRows(catalogRows.filter(row=>!activeVariantItemIds.has(String(row.id))));
    };
    void loadCatalogIntegrity().then(()=>{if(active)setCatalogIntegrityStatus('ready');}).catch(error=>{if(active){setCatalogIntegrityRows([]);setCatalogIntegrityStatus('error');flash(`No se pudo comprobar la integridad del catálogo: ${error.message||'error de consulta'}`);}});
    return()=>{active=false;};
  },[organizationId,catalogIntegrityRevision,flash]);
  const getDefaultBranchName = (scope: 'general' | 'visual' | 'giga', activeBranch: string, branchList: string[]) => {
    if (scope === 'giga' || activeBranch?.toLowerCase().includes('giga')) {
      return branchList.find(b => b.toLowerCase().includes('giga')) || branchList[0] || '';
    }
    if (branchList.includes(activeBranch)) {
      return activeBranch;
    }
    return branchList.find(b => b.toLowerCase().includes('visual')) || branchList[0] || '';
  };
  React.useEffect(()=>{
    if(!branches.length)return;
    const defaultBranch = getDefaultBranchName(inventoryBrandScope, branch, branches);
    const defaultEditableBranch = getDefaultBranchName(inventoryBrandScope, branch, editableBranchNames);
    setDraft(current => ({ ...current, branch: defaultEditableBranch }));
    const defaultLinkBranch = getDefaultBranchName(inventoryBrandScope, branch, linkBranchNames);
    setLinkDraft(current => ({ ...current, branch: defaultLinkBranch }));
    setCatalogLinkBranch(defaultBranch);
    setRecipeDraft(current => ({ ...current, branch: defaultLinkBranch }));
  },[branches.join('|'), editableBranchNames.join('|'), linkBranchNames.join('|'), inventoryBrandScope, branch]);
  React.useEffect(()=>{setMovementHistoryExhausted(false);},[events[0]?.id]);
  const updateNavScroll=useCallback(()=>{
    const el=sectionNavRef.current;
    if(!el)return;
    setNavScrollState({
      canLeft:el.scrollLeft>4,
      canRight:el.scrollLeft+el.clientWidth<el.scrollWidth-4,
    });
  },[]);
  useEffect(()=>{
    updateNavScroll();
    window.addEventListener('resize',updateNavScroll);
    return()=>window.removeEventListener('resize',updateNavScroll);
  },[updateNavScroll,activeSection,inventoryGroups.length,pendingImportCount,rigidInventoryGroup?.id]);
  const scrollSectionNav=(direction:-1|1)=>{
    const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    sectionNavRef.current?.scrollBy({left:direction*240,behavior:reduce?'auto':'smooth'});
  };
  const handleSectionTabKeyDown=(event:React.KeyboardEvent<HTMLDivElement>)=>{
    const tabs=Array.from(sectionNavRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])')||[]);
    if(!tabs.length)return;
    const currentIdx=tabs.indexOf(document.activeElement as HTMLButtonElement);
    if(currentIdx===-1)return;
    let nextIdx=-1;
    if(event.key==='ArrowRight'||event.key==='ArrowDown'){event.preventDefault();nextIdx=(currentIdx+1)%tabs.length;}
    else if(event.key==='ArrowLeft'||event.key==='ArrowUp'){event.preventDefault();nextIdx=(currentIdx-1+tabs.length)%tabs.length;}
    else if(event.key==='Home'){event.preventDefault();nextIdx=0;}
    else if(event.key==='End'){event.preventDefault();nextIdx=tabs.length-1;}
    if(nextIdx!==-1){
      const nextBtn=tabs[nextIdx];
      nextBtn.focus();
      nextBtn.click();
      nextBtn.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  };
  const locationsForBranch=(branchName)=>{const branchId=(data.branches||[]).find(row=>row.name===branchName)?.id;return (data.inventoryLocations||[]).filter(location=>location.active&&location.branchId===branchId);};
  const openTransferRequest=(item,targetBranch)=>{
    if (!item.branchId || !canEditInventory(item.branchId) || !editableBranchId(targetBranch) || item.branch === targetBranch) return;
    const fromLocations=locationsForBranch(item.branch);
    const toLocations=locationsForBranch(targetBranch);
    const fromLocation=fromLocations.find(location=>location.code===item.location)?.code||fromLocations.find(location=>location.code==='MAIN')?.code||fromLocations[0]?.code||'';
    const toLocation=toLocations.find(location=>location.code==='MAIN')?.code||toLocations[0]?.code||'';
    setMovement({itemId:item.id,type:'transferencia',quantity:'',toBranch:targetBranch||'',fromLocation,toLocation,actor:'',reason:'',reference:''});
  };
  const transferItem=movement?.type==='transferencia'?items.find(item=>item.id===movement.itemId):null;
  const transferAvailable=Number(transferItem?.availableQuantity??(Number(transferItem?.quantity||0)-Number(transferItem?.reservedQuantity||0)));
  const transferFromLocations=transferItem?locationsForBranch(transferItem.branch):[];
  const transferToLocations=movement?.toBranch?locationsForBranch(movement.toBranch):[];
  const autoActorLabel = String(user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || 'Usuario autenticado').trim();
  const transferReady=Boolean(transferItem?.branchId&&canEditInventory(transferItem.branchId)&&editableBranchId(movement?.toBranch)&&transferAvailable>0&&movement?.toBranch&&movement.fromLocation&&movement.toLocation&&Number(movement.quantity)>0&&Number(movement.quantity)<=transferAvailable&&movement.reason?.trim());
  React.useEffect(() => {
    const timer=window.setTimeout(()=>setImportSearchQuery(importSearch.trim()),250);
    return()=>window.clearTimeout(timer);
  },[importSearch]);
  React.useEffect(() => {
    if (!supabase || !organizationId) return;
    let active = true;
    if (!importsOpen) {
      supabase.from('inventory_import_rows').select('id',{count:'exact',head:true})
        .eq('organization_id',organizationId).eq('mapping_status','pending_review')
        .then(({count, error}) => { if (active && !error) setPendingImportCount(count ?? 0); });
      return () => { active = false; };
    }
    let importQuery=supabase.from('inventory_import_rows').select('id,batch_id,source_sheet,source_row,source_reference,candidate,raw_row,review_note', { count: 'exact' }).eq('organization_id', organizationId).eq('mapping_status', 'pending_review');
    if(importBatchFilter!=='Todas')importQuery=importQuery.eq('batch_id',importBatchFilter);
    if(importSheet!=='Todas')importQuery=importQuery.eq('source_sheet',importSheet);
    const searchText=importSearchQuery.replace(/[.,%():"\\]/g,' ').trim();
    if(searchText)importQuery=importQuery.or(`candidate::text.ilike.%${searchText}%,raw_row::text.ilike.%${searchText}%,source_sheet.ilike.%${searchText}%,source_reference.ilike.%${searchText}%`);
    Promise.all([
      importQuery.order('source_sheet').order('source_row').order('id').range(importPage * 50, importPage * 50 + 49),
      supabase.from('inventory_import_batches').select('id,source_file,branch_id,row_count,import_status,source_uri').eq('organization_id', organizationId),
      supabase.from('inventory_import_rows').select('id',{count:'exact',head:true}).eq('organization_id',organizationId).eq('mapping_status','pending_review'),
    ]).then(([rowsResult,batchesResult,pendingCountResult]) => {
      if (!active) return;
      if (rowsResult.error || batchesResult.error || pendingCountResult.error) { setReviewContinuation(null); flash(`No se pudo leer la cola de importación: ${(rowsResult.error || batchesResult.error || pendingCountResult.error).message}`); return; }
      setImportRows(rowsResult.data || []);
      setMatchingImportCount(rowsResult.count || 0);
      setPendingImportCount(pendingCountResult.count || 0);
      setImportBatches(Object.fromEntries((batchesResult.data || []).map((batch) => [batch.id, batch])));
      setImportDataRevision(importReloadKey);
    });
    return () => { active = false; };
  }, [importsOpen, organizationId, importPage, importBatchFilter, importSheet, importSearchQuery, importReloadKey]);
  React.useEffect(()=>{
    if(!importsOpen||!supabase||!organizationId){setImportTriageLoading(false);setImportTriageRows(rows => rows.length ? [] : rows);return;}
    let active=true;
    setImportTriageLoading(true);
    const load=async()=>{
      const collected:any[]=[];let offset=0;
      while(active){
        let query=supabase.from('inventory_import_rows').select('id,batch_id,source_sheet,source_reference,candidate,raw_row').eq('organization_id',organizationId).eq('mapping_status','pending_review');
        if(importBatchFilter!=='Todas')query=query.eq('batch_id',importBatchFilter);
        const {data,error}=await query.order('id').range(offset,offset+999);
        if(error)throw error;
        const page=data||[];collected.push(...page);
        if(page.length<1000)break;
        offset+=1000;
      }
      if(!active)return;
      const counts=new Map<string,number>();
      for(const row of collected)if(row.source_sheet)counts.set(row.source_sheet,(counts.get(row.source_sheet)||0)+1);
      setImportTriageRows(collected);
      setImportSheetCounts(Object.fromEntries(counts));
      setImportSheets([...counts.keys()].sort((a,b)=>(counts.get(b)||0)-(counts.get(a)||0)||a.localeCompare(b,'es')));
      setImportTriageLoading(false);
    };
    void load().catch(error=>{if(active){setImportTriageLoading(false);flash(`No se pudo calcular el cotejo sugerido: ${error.message||'error de consulta'}`);}});
    return()=>{active=false;};
  },[importsOpen,organizationId,importBatchFilter,importReloadKey,flash]);
  React.useEffect(() => {
    if(!reviewContinuation||importDataRevision!==reviewContinuation.reloadKey)return;
    const row=importRows[reviewContinuation.targetIndex];
    if(row){
      const candidate=row.candidate||{};const raw=row.raw_row||{};
      setReviewVariantSearch('');
      setReviewEditor({id:row.id,batchId:row.batch_id,sourceSheet:row.source_sheet,sourceRow:row.source_row,sourceReference:row.source_reference,sourceFile:importBatches[row.batch_id]?.source_file||'Inventario importado',candidate,raw,decision:'mapped',variantId:'',note:row.review_note||''});
    }
    setReviewContinuation(null);
  },[reviewContinuation,importDataRevision,importRows,importBatches]);
  React.useEffect(() => {
    if (!supabase || !organizationId) return;
    let active = true;
    setRecipeSchemaStatus('checking');
    Promise.all([
      supabase.from('catalog_inventory_links').select('id,catalog_product_id,inventory_variant_id,branch_id,location_code,active').eq('organization_id',organizationId).order('created_at'),
      supabase.from('catalog_material_recipes').select('id,catalog_product_id,inventory_variant_id,branch_id,location_code,calculation_mode,fulfillment_stage,quantity_per_basis,waste_percent,active').eq('organization_id',organizationId).order('created_at'),
    ]).then(([linksResult,recipesResult]) => {
        if (!active) return;
        if(linksResult.error)flash(`No se pudieron cargar los vínculos POS-inventario: ${linksResult.error.message}`);
        else setCatalogLinks(linksResult.data || []);
        if(recipesResult.error){
          const missingSchema=recipesResult.error.code==='PGRST205'||recipesResult.error.code==='42P01'||/could not find the table|relation .* does not exist/i.test(recipesResult.error.message||'');
          setRecipeSchemaStatus(missingSchema?'pending':'error');
          setMaterialRecipes([]);
          if(!missingSchema)flash(`No se pudieron cargar las recetas de materiales: ${recipesResult.error.message}`);
          return;
        }
        setMaterialRecipes(recipesResult.data || []);
        setRecipeSchemaStatus('ready');
      });
    return () => { active = false; };
  }, [organizationId]);
  const brandOf=(item:any):'general'|'visual'|'giga'=>{
    const scope=String(item.customFields?.brand_scope||'visual').trim().toLowerCase();
    if(scope==='giga')return 'giga';
    if(scope==='general')return 'general';
    return 'visual';
  };
  const openMetadataEditor=(item:any)=>{
    const productImages=Array.isArray(item.productImages)&&item.productImages.length
      ?item.productImages.map((image:any,index:number)=>({key:`stored-${item.remoteItemId}-${index}`,src:image.url,path:image.path,label:image.label}))
      :item.referenceImageUrl?[{key:`legacy-${item.remoteItemId}`,src:item.referenceImageUrl,path:item.referenceImageStoragePath||item.referenceImageUrl,label:'Imagen de referencia'}]:[];
    setMetadataEdit({remoteItemId:item.remoteItemId,variantId:item.variantId,name:String(item.name||''),category:String(item.category||''),variant:String(item.variant||''),minimum:String(item.minimum??0),minimumConfigured:Boolean(item.minimumConfigured??Number(item.minimum??0)>0),itemType:item.itemType||'',tags:(item.tags||[]).join(', '),referenceImageUrl:item.referenceImageUrl||'',productImages,customFields:item.customFields||{},brandScope:brandOf(item),inventoryGroupId:item.inventoryGroupId||'',variantAttributes:inventoryVariantSpecificationValues(item.variantAttributes,item.customFields),description:item.description||'',sourceItem:item,duplicateCandidates:items,onOpenExisting:openMetadataEditor});
  };
  const scopedItems=useMemo(()=>items.filter(item=>{
    if(inventoryBrandScope==='general')return true;
    const scope=brandOf(item);
    return scope==='general'||scope===inventoryBrandScope;
  }),[items,inventoryBrandScope]);
  const setScopeForInventoryGroup=(groupId:string|null)=>{
    const groupItems=groupId?items.filter(item=>item.inventoryGroupId===groupId&&!item.archived):[];
    const scopes=new Set<'general'|'visual'|'giga'>(groupItems.map(item=>brandOf(item)));
    setInventoryBrandScope(scopes.size===1?[...scopes][0]:'general');
  };
  const openInventoryGroup=(groupId:string|null)=>{
    setScopeForInventoryGroup(groupId);
    setCollectionFilter(groupId||'main');setActiveSection('stock');setBranch('Todas');setCategory('Todas');
  };
  const navidadGroup=inventoryGroups.find(group=>normalizeInventoryCategoryName(group.name)==='navidad');
  const navidadImportedCount=new Set(items.filter(item=>item.inventoryGroupId===navidadGroup?.id&&item.customFields?.source_name==='INVENTARIO NAVIDAD').map(item=>item.remoteItemId||item.id)).size;
  const mainScopedItems=useMemo(()=>collectionFilter==='all'?scopedItems:collectionFilter==='main'?scopedItems.filter(item=>!item.inventoryGroupId||inventoryGroups.find(group=>group.id===item.inventoryGroupId)?.showInMain):scopedItems.filter(item=>item.inventoryGroupId===collectionFilter),[scopedItems,collectionFilter,inventoryGroups]);
  const visibleCatalogIntegrityRows=useMemo(()=>catalogIntegrityRows.filter(row=>collectionFilter==='all'||(collectionFilter==='main'?(!row.inventory_group_id||inventoryGroups.find(group=>group.id===row.inventory_group_id)?.showInMain):row.inventory_group_id===collectionFilter)),[catalogIntegrityRows,collectionFilter,inventoryGroups]);
  const detailItem=items.find(item=>item.id===detailItemId)||null;
  const replenishmentAttentionCount=mainScopedItems.filter(item=>!item.archived&&getInventoryPriority(item)!=='healthy').length;
  const scopedEvents=useMemo(()=>{const variants=new Set(scopedItems.map(item=>item.variantId).filter(Boolean));return events.filter(event=>variants.has(event.itemId));},[scopedItems,events]);
  const movementBranches=useMemo(()=>Array.from(new Set<string>(scopedEvents.map((event:any)=>String(event.branch||'')).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'es')),[scopedEvents]);
  const movementLocations=useMemo(()=>Array.from(new Set<string>(scopedEvents.filter((event:any)=>movementBranchFilter==='Todas'||event.branch===movementBranchFilter).map((event:any)=>String(event.location||'MAIN')).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'es')),[scopedEvents,movementBranchFilter]);
  const movementTypes=useMemo(()=>Array.from(new Set<string>(scopedEvents.map((event:any)=>String(event.type||'')).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'es')),[scopedEvents]);
  const filteredMovementEvents=useMemo(()=>{const query=movementSearch.trim().toLocaleLowerCase('es');return scopedEvents.filter(event=>{const item=items.find(candidate=>candidate.variantId===event.itemId);return (movementBranchFilter==='Todas'||event.branch===movementBranchFilter)&&(movementLocationFilter==='Todas'||(event.location||'MAIN')===movementLocationFilter)&&(movementTypeFilter==='Todos'||event.type===movementTypeFilter)&&(!query||`${event.itemName} ${item?.sku||''} ${item?.variantSku||''} ${event.type} ${event.actor} ${event.reason||''} ${event.reference||''} ${event.branch||''} ${event.location||''}`.toLocaleLowerCase('es').includes(query));});},[scopedEvents,items,movementSearch,movementBranchFilter,movementLocationFilter,movementTypeFilter]);
  const stockOpen = activeSection === "stock";
  const visible=useMemo(()=>!stockOpen ? [] : mainScopedItems.filter(i=>{const status=getInventoryStatus(i);const state=status==='Sin conteo'?'Sin conteo':status==='Sin disponible'?'Agotado':status==='Mínimo pendiente'?'Mínimo pendiente':status==='Reponer'?'Reponer':'En stock';return (area==='Todas'||i.area===area)&&(branch==='Todas'||i.branch===branch)&&(category==='Todas'||i.category===category)&&(typeFilter==='Todos'||i.itemType===typeFilter)&&(statusFilter==='Todos'||state===statusFilter)&&(tagFilter==='Todos'||(i.tags||[]).includes(tagFilter))&&`${i.name} ${i.category} ${i.itemType} ${(i.tags||[]).join(' ')} ${i.variant} ${i.sku}`.toLowerCase().includes(term.toLowerCase());}),[stockOpen,mainScopedItems,area,branch,category,term,typeFilter,statusFilter,tagFilter]);
  const groupedInventory=useMemo(()=>{
    const groups=new Map<string,any[]>();
    for(const item of visible.filter(row=>!row.archived)){
      const key=String(item.name||'Artículo').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLocaleLowerCase('es');
      groups.set(key,[...(groups.get(key)||[]),item]);
    }
    return [...groups.entries()].map(([key,rows])=>({key,name:rows[0]?.name||'Artículo',rows})).sort((a,b)=>a.name.localeCompare(b.name,'es'));
  },[visible]);
  const stockPages = useInventoryPages(groupedInventory, JSON.stringify([inventoryBrandScope,collectionFilter,area,branch,category,term,typeFilter,statusFilter,tagFilter]), 'stock');
  const low=mainScopedItems.filter(inventoryNeedsReplenishment);
  const pendingPhysicalItems=mainScopedItems.filter(item=>!item.archived&&item.sourceStatus&&item.customFields?.inventory_model!=='roll');
  const pendingPhysicalCount=pendingPhysicalItems.length;
  const provisionalItems=pendingPhysicalItems.filter(item=>item.openingBalanceIntentional);
  const provisionalQuantity=provisionalItems.reduce((sum,item)=>sum+Number(item.quantity||0),0);
  const countQueue=activeSection!=='counts'?[]:scopedItems.filter(item=>!item.archived&&item.customFields?.inventory_model!=='roll'&&item.branchId&&canEditInventory(item.branchId)&&item.variantId&&(area==='Todas'||item.area===area)&&(branch==='Todas'||item.branch===branch)).sort((a,b)=>`${a.area} ${a.name} ${a.variant}`.localeCompare(`${b.area} ${b.name} ${b.variant}`,'es'));
  const countItem=countSession?.itemSnapshots?.[countSession.index]||(countSession?items.find(item=>item.id===countSession.ids[countSession.index]):null);
  const countCompleted=countSession?.statuses?.filter(status=>status==='counted'||status==='skipped').length||0;
  const countProgress=countSession?.ids?.length?Math.round((countCompleted/countSession.ids.length)*100):0;

  useEffect(() => {
    if (!workshopDestination || workshopDestination !== activeSection) return;
    const frame = requestAnimationFrame(() => {
      const target = workshopDestination === 'catalog'
        ? document.querySelector<HTMLInputElement>('#inventory-catalog .inventory-insights-search input')
        : document.getElementById(`inventory-${workshopDestination}`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'center' });
      setWorkshopDestination(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [activeSection, workshopDestination]);

  const openWorkshopSection = (section: 'catalog' | 'movements' | 'counts' | 'live-inks' | 'live-rolls') => {
    setActiveSection(section);
    setWorkshopDestination(section);
  };

  const countDelta=countSession?(countItem?.openingBalanceIntentional?null:inventoryCountDifference(countSession.expected[countSession.index],countSession.quantity)):null;
  const countSessionId=countSession?.sessionId||''; const countCurrentLineId=countSession?.lineIds?.[countSession.index]||''; const countVariantId=countItem?.variantId||''; const countBranchId=countItem?.branchId||''; const countLocation=countItem?.location||'MAIN';
  useEffect(()=>{
    if(!countSessionId||!countCurrentLineId||!countVariantId||!countBranchId||!organizationId||!supabase){setCountMovementContext({status:'idle',openedAt:'',total:0,events:[],error:''});return;}
    let active=true;
    setCountMovementContext({status:'loading',openedAt:'',total:0,events:[],error:''});
    const loadContext=async()=>{
      try{
        const {data:session,error:sessionError}=await supabase.from('inventory_count_sessions').select('opened_at').eq('organization_id',organizationId).eq('id',countSessionId).maybeSingle();
        if(sessionError)throw sessionError;
        if(!session?.opened_at)throw new Error('No se pudo leer la hora de apertura de la sesión.');
        const {data:rows,count,error}=await supabase.from('inventory_movements').select('id,movement_type,quantity_delta,reason,reference_type,reference_id,created_at,created_by',{count:'exact'}).eq('organization_id',organizationId).eq('variant_id',countVariantId).eq('branch_id',countBranchId).eq('location_code',countLocation).gte('created_at',session.opened_at).order('created_at',{ascending:false}).limit(8);
        if(error)throw error;
        if(active)setCountMovementContext({status:rows?.length?'ready':'empty',openedAt:session.opened_at,total:count??rows?.length??0,events:rows||[],error:''});
      }catch(error:any){if(active)setCountMovementContext({status:'error',openedAt:'',total:0,events:[],error:error?.message||'Error desconocido'});}
    };
    void loadContext();
    return()=>{active=false;};
  },[countSessionId,countCurrentLineId,countVariantId,countBranchId,countLocation,organizationId,countMovementRefresh]);
  const itemTypes=[...new Set<string>(scopedItems.map(i=>String(i.itemType||'')).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')); const allTags=[...new Set<string>(scopedItems.flatMap(i=>(i.tags||[]).map(tag=>String(tag))).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')); const categories=[...new Set<string>(scopedItems.map(i=>String(i.category||'')).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es'));
  const itemTypeSuggestions=inventoryTypeSuggestions(items); const tagSuggestions=inventoryTagSuggestions(items); const baseUnitOptions=inventoryBaseUnitSuggestions(items);
  const specificationOptions={finish:inventorySpecificationSuggestions(items,'finish'),color:inventorySpecificationSuggestions(items,'color'),purchase_unit:inventorySpecificationSuggestions(items,'purchase_unit'),material:inventorySpecificationSuggestions(items,'material')};
  const importRowsOnPage=importRows;
  const importPages=Math.max(1,Math.ceil(Number(matchingImportCount||0)/50));
  const reviewVariantOptions=useMemo(()=>[...new Map<string, any>(items.filter(item=>!item.archived&&item.variantId).map(item=>[item.variantId,item])).values()],[items]);
  const importTriageMetricsBySheet=useMemo(()=>{
    const metrics:Record<string,{pending:number;codeExact:number;nameUnique:number;ambiguous:number;noExact:number;noScopeCatalog:number;headers:number}>={};
    const variants=reviewVariantOptions;
    for(const row of importTriageRows){
      const sheet=String(row.source_sheet||'Sin hoja');
      const result=metrics[sheet]||(metrics[sheet]={pending:0,codeExact:0,nameUnique:0,ambiguous:0,noExact:0,noScopeCatalog:0,headers:0});
      result.pending++;
      if(inventoryImportSourceIdentity(row.candidate||{},row.raw_row||{},sheet).kind==='header'){result.headers++;continue;}
      const batch=importBatches[row.batch_id];
      const branchName=(data.branches||[]).find((value:any)=>value.id===batch?.branch_id)?.name||'';
      const scope=/giga/i.test(`${branchName} ${batch?.source_file||''}`)?'giga':/visual/i.test(`${branchName} ${batch?.source_file||''}`)?'visual':'';
      const scoped=scope?variants.filter(item=>{const b=brandOf(item);return b===scope||b==='general';}):variants;
      if(scope&&!scoped.length){result.noScopeCatalog++;continue;}
      const {name,code}=inventoryImportMatchFields(row);
      const codeKey=normalizeImportLookup(code);
      const nameKey=normalizeImportLookup(name);
      const codeMatches=codeKey?scoped.filter(item=>[item.sku,item.variantSku].some(value=>normalizeImportLookup(value)===codeKey)):[];
      if(codeMatches.length===1){result.codeExact++;continue;}
      if(codeMatches.length>1){result.ambiguous++;continue;}
      const nameMatches=nameKey?scoped.filter(item=>normalizeImportLookup(item.name)===nameKey):[];
      if(nameMatches.length===1)result.nameUnique++;
      else if(nameMatches.length>1)result.ambiguous++;
      else result.noExact++;
    }
    return metrics;
  },[importTriageRows,importBatches,reviewVariantOptions,data.branches,items]);
  const selectedImportTriage=useMemo(()=>{
    if(importSheet!=='Todas')return importTriageMetricsBySheet[importSheet]||{pending:0,codeExact:0,nameUnique:0,ambiguous:0,noExact:0,noScopeCatalog:0,headers:0};
    return Object.values(importTriageMetricsBySheet).reduce((sum,value)=>({pending:sum.pending+value.pending,codeExact:sum.codeExact+value.codeExact,nameUnique:sum.nameUnique+value.nameUnique,ambiguous:sum.ambiguous+value.ambiguous,noExact:sum.noExact+value.noExact,noScopeCatalog:sum.noScopeCatalog+value.noScopeCatalog,headers:sum.headers+value.headers}),{pending:0,codeExact:0,nameUnique:0,ambiguous:0,noExact:0,noScopeCatalog:0,headers:0});
  },[importSheet,importTriageMetricsBySheet]);
  const reviewImportBatch=reviewEditor?importBatches[reviewEditor.batchId]:null;
  const reviewImportBranchName=(data.branches||[]).find((row:any)=>row.id===reviewImportBatch?.branch_id)?.name||'';
  const reviewSourceScope=/giga/i.test(`${reviewImportBranchName} ${reviewImportBatch?.source_file||''}`)?'giga':/visual/i.test(`${reviewImportBranchName} ${reviewImportBatch?.source_file||''}`)?'visual':'';
  const reviewScopedVariants=[...new Map<string, any>(items.filter(item=>
    !item.archived && item.variantId &&
    (!reviewSourceScope || brandOf(item) === reviewSourceScope || brandOf(item) === 'general') &&
    (!reviewImportBatch?.branch_id || item.branchId === reviewImportBatch.branch_id)
  ).map(item=>[item.variantId,item])).values()];
  const reviewVariantSearchKey=normalizeImportLookup(reviewVariantSearch);
  const reviewVisibleVariants=reviewScopedVariants.filter(item=>!reviewVariantSearchKey||normalizeImportLookup(`${item.name} ${item.variant} ${item.sku} ${item.variantSku} ${item.area}`).includes(reviewVariantSearchKey));
  const reviewMatchFields=inventoryImportMatchFields(reviewEditor||{});
  const reviewSourceName=normalizeImportLookup(reviewMatchFields.name);
  const reviewSourceCode=normalizeImportLookup(reviewMatchFields.code);
  const reviewSuggestedVariants=reviewScopedVariants.filter(item=>(reviewSourceCode&&[item.sku,item.variantSku].some(value=>normalizeImportLookup(value)===reviewSourceCode))||(reviewSourceName&&normalizeImportLookup(item.name)===reviewSourceName)).slice(0,4);
  const daysSince=(value)=>value?Math.max(0,Math.floor((Date.now()-new Date(value).getTime())/86400000)):null;
  const assignInventoryBranch=async(item,branchName)=>{if(!editableBranchId(branchName)||!canManageSharedInventory||!supabase||!organizationId||!item.variantId)return;try{const {data:stockRows,error:stockError}=await supabase.from('inventory_stock').select('variant_id').eq('organization_id',organizationId).eq('variant_id',item.variantId).limit(1);if(stockError)throw stockError;if(stockRows&&stockRows.length>0){flash('Esta variante ya tiene existencias registradas en sucursal y no puede reasignarse; usa un traspaso entre sucursales.');return;}const {data:branchRow,error:branchError}=await supabase.from('branches').select('id').eq('organization_id',organizationId).eq('name',branchName).single();if(branchError)throw branchError;const nextAttributes={...(item.variantAttributes||{}),initial_branch_id:branchRow.id};const {data:updatedVariant,error}=await supabase.from('inventory_variants').update({attributes:nextAttributes}).eq('id',item.variantId).eq('organization_id',organizationId).select('id').single();if(error)throw error;if(!updatedVariant)throw new Error('La variante no existe o tu perfil no tiene acceso para actualizarla.');setMetadataEdit(current=>current?.variantId===item.variantId?{...current,variantAttributes:nextAttributes,sourceItem:{...current.sourceItem,branch:branchName,branchId:branchRow.id,variantAttributes:nextAttributes}}:current);await refreshRemote();flash(`${item.name} · ${item.variant||'variante'} asignado a ${branchName}. Ya puedes iniciar el conteo físico.`);}catch(error){flash(`No se pudo asignar la sucursal: ${error.message}`);}};
  const assignInventoryBranchMany=async(selectedItems,branchName)=>{
    if(!editableBranchId(branchName)||!canManageSharedInventory||!supabase||!organizationId)return false;
    const itemIds=[...new Set(selectedItems.map((item)=>item.remoteItemId).filter(Boolean))];
    if(!itemIds.length)return false;
    const {data:branchRow,error:branchError}=await supabase.from('branches').select('id').eq('organization_id',organizationId).eq('name',branchName).single();
    if(branchError)throw new Error(`No se pudo validar la sucursal: ${branchError.message}`);
    const {data:variants,error:variantError}=await supabase.from('inventory_variants').select('id,item_id,attributes').eq('organization_id',organizationId).eq('active',true).in('item_id',itemIds);
    if(variantError)throw new Error(`No se pudieron leer las variantes seleccionadas: ${variantError.message}`);
    const {data:itemRows,error:itemError}=await supabase.from('inventory_items').select('id,custom_fields').eq('organization_id',organizationId).in('id',itemIds);
    if(itemError)throw new Error(`No se pudo comprobar la sucursal predeterminada de los artículos: ${itemError.message}`);
    const itemById=new Map((itemRows||[]).map((item)=>[item.id,item]));
    const variantIds=(variants||[]).map((variant)=>variant.id);
    const {data:stockRows,error:stockError}=variantIds.length?await supabase.from('inventory_stock').select('variant_id').eq('organization_id',organizationId).in('variant_id',variantIds):{data:[],error:null};
    if(stockError)throw new Error(`No se pudo comprobar el saldo físico antes de asignar: ${stockError.message}`);
    const stockVariantIds=new Set((stockRows||[]).map((row)=>row.variant_id));
    const eligible=(variants||[]).filter((variant)=>!variant.attributes?.initial_branch_id&&!itemById.get(variant.item_id)?.custom_fields?.initial_branch_id&&!stockVariantIds.has(variant.id));
    const alreadyAssigned=(variants||[]).length-eligible.length;
    if(!eligible.length){flash(`No hay variantes pendientes para asignar: las ${alreadyAssigned} variantes seleccionadas ya tienen sucursal o saldo físico.`);return true;}
    const succeeded=[];const failed=[];
    for(let offset=0;offset<eligible.length;offset+=8){
      const batch=eligible.slice(offset,offset+8);
      await Promise.all(batch.map(async(variant)=>{
        const attributes=variant.attributes&&typeof variant.attributes==='object'&&!Array.isArray(variant.attributes)?variant.attributes:{};
        const {data,error}=await supabase.from('inventory_variants').update({attributes:{...attributes,initial_branch_id:branchRow.id}}).eq('id',variant.id).eq('organization_id',organizationId).select('id').single();
        if(error||!data){failed.push(variant.id);return;}
        succeeded.push(variant.id);
      }));
    }
    if(succeeded.length)await refreshRemote();
    if(failed.length){flash(`Asignadas ${succeeded.length} variantes a ${branchName}; ${failed.length} no se pudieron guardar y siguen seleccionadas para reintentar. Las variantes con saldo físico se dejaron sin cambios.`);return false;}
    flash(`Asignadas ${succeeded.length} variantes a ${branchName}. ${alreadyAssigned} ya tenían sucursal o saldo físico y se conservaron sin cambios; no se modificaron conteos ni historial.`);
    return true;
  };
  const renderInventoryRow=(i)=>{
    const canEditRow = Boolean(i.branchId && canEditInventory(i.branchId));
    const transferBranch = editableBranchNames.find(name => name !== i.branch);
    const showRowCost = canViewCost(i.branchId ?? null);
    const widthCm=Number(i.variantAttributes?.width_cm);
    const isRoll=i.customFields?.inventory_model==='roll';
    const balance=getInventoryBalance(i);
    const details=[i.category,i.variant,widthCm&&!String(i.variant||'').includes(String(widthCm))?`Ancho ${widthCm} cm`:'',i.variantSku?`Variante ${i.variantSku}`:'',i.sku?`Ficha ${i.sku}`:`Ficha ${i.id}`].filter(Boolean).join(' · ');
    return <tr className="inventory-stock-row" key={i.id}>
      <td data-label="Artículo"><div className="inventory-insights-identity">{i.referenceImageUrl?<img src={i.referenceImageUrl} alt={`Referencia de ${i.name}`} loading="lazy"/>:<ImageIcon size={16}/>}<span><b>{i.name}</b><small>{details||'Sin variante registrada'}</small></span></div></td>
      <td data-label="Sucursal · área">{i.branch}<small>{i.area}</small></td><td data-label="Ubicación">{i.location||'Sin ubicación'}</td>
      <td data-label="Existencia">{i.openingBalanceIntentional?<span className="inventory-stock-cell is-uncounted"><strong>Saldo provisional: {formatInventoryQuantity(Number(i.quantity||0),i.unit)}</strong><small>No es conteo físico; el POS no lo considera existencia disponible hasta conciliar.</small></span>:i.sourceStatus?<span className="inventory-stock-cell is-uncounted"><strong>Sin conteo físico</strong>{i.customFields?.source_reported_quantity!==undefined&&<small>Hoja fuente: {i.customFields.source_reported_quantity} {i.unit} (sin confirmar)</small>}</span>:<div className="inventory-stock-triad"><strong className="inventory-triad-available" title="Disponible = Físico − Reservado">Disp: {formatInventoryQuantity(balance.available,i.unit)}</strong><small className="inventory-triad-sub">Físico: {formatInventoryQuantity(balance.physical,i.unit)} · Res: {formatInventoryQuantity(balance.reserved,i.unit)}</small></div>}</td>
      <td data-label="Mínimo">{(i.minimumConfigured ?? Number(i.minimum ?? 0) > 0) ? `${i.minimum} ${i.unit}` : <span className="inventory-minimum-unconfigured">Sin definir</span>}</td>
      {canSeeCosts && <td data-label="Costo unitario">{showRowCost ? (i.unitCost == null ? 'Sin registrar' : formatMoney(i.unitCost)) : 'Restringido'}
        {showRowCost && canEditCosts && <button type="button" className="text-link" aria-label={`Editar costo de ${i.name}`} onClick={() => openCostEditor(i)}>Editar</button>}
      </td>}
      <td data-label="Estado"><span className={`inventory-status ${i.sourceStatus?'pending':getInventoryPriority(i)==='minimum_unconfigured'?'pending':Number(balance.available??i.quantity)<=Number(i.minimum)?'low':'ok'}`}>{i.openingBalanceIntentional?'Saldo provisional · conteo real pendiente':i.sourceStatus?(i.branchId?'Sin conteo físico':'Sucursal por asignar · sin conteo físico'):getInventoryPriority(i)==='minimum_unconfigured'?'Mínimo pendiente':Number(balance.available??i.quantity)<=Number(i.minimum)?'Bajo mínimo':'Disponible'}</span></td>
      <td data-label="Acciones"><div className="inventory-actions">
        {!i.branchId&&canManageSharedInventory&&<select aria-label={`Asignar sucursal a ${i.name}`} defaultValue="" onChange={event=>assignInventoryBranch(i,event.target.value)}><option value="">Asignar sucursal…</option>{editableBranchNames.map(name=><option key={name}>{name}</option>)}</select>}
        <button type="button" aria-label={`Ver detalle y bitácora de ${i.name}`} title="Ver detalle y bitácora" onClick={()=>setDetailItemId(i.id)}><Eye size={15}/></button>
        {isRoll?<button type="button" className="button button-outline" onClick={()=>setActiveSection('live-rolls')}>Libro de rollos</button>:<>
          {canEditRow&&<><button type="button" aria-label={`Registrar entrada para ${i.name}`} title={i.branchId?'Registrar entrada':'Asigna una sucursal antes de registrar stock'} disabled={!canEditRow} onClick={()=>openItemMovement(i,'entrada')}><ArrowDownToLine size={15}/></button>
          <button type="button" aria-label={`Registrar salida de ${i.name}`} title={i.branchId?'Registrar salida':'Asigna una sucursal antes de registrar movimientos'} disabled={!canEditRow} onClick={()=>openItemMovement(i,'consumo')}><ArrowUpFromLine size={15}/></button>
          <button type="button" aria-label={`Registrar conteo físico de ${i.name}`} title={i.branchId?'Confirmar conteo físico':'Asigna una sucursal antes de contar'} disabled={!canEditRow} onClick={()=>setMovement({itemId:i.id,type:'ajuste',quantity:'',actor:'',reason:'',reference:''})}><ClipboardCheck size={15}/></button>
          <button type="button" className="inventory-transfer-action" aria-label={`Mover ${i.name} a otra sucursal`} title="Mover a otra sucursal editable" disabled={!transferBranch} onClick={()=>openTransferRequest(i,transferBranch)}><ArrowLeftRight size={15}/><span>Mover</span></button></>}
          {canArchiveInventory&&<button type="button" className="inventory-delete-small" title="Eliminar del catálogo activo; conservar historial" onClick={()=>removeItem(i)}><Trash2 size={13}/>Eliminar</button>}
        </>}
      </div></td>
    </tr>;
  };
  const renderInventoryGroup=(group)=>{const itemCount=new Set(group.rows.map(row=>row.remoteItemId)).size;const variantCount=new Set(group.rows.map(row=>row.variantId)).size;const branchCount=new Set(group.rows.map(row=>row.branchId).filter(Boolean)).size;const hasUnassigned=group.rows.some(row=>!row.branchId);return <tr className="inventory-group-row" key={`group:${group.key}`}><td colSpan={canSeeCosts?8:7}><details className="inventory-product-group"><summary><span><b>{group.name}</b><small>{itemCount>1?`${itemCount} fichas · `:''}{variantCount} variantes · {branchCount} sucursales{hasUnassigned?' · sucursal por asignar':''}</small></span><em>{group.rows.length} registros</em></summary><div className="inventory-product-group-content"><div className="table-wrap inventory-table-wrap"><table><thead><tr><th>Artículo / variante</th><th>Sucursal · área</th><th>Ubicación</th><th>Existencia</th><th>Mínimo</th>{canSeeCosts&&<th>Costo unitario</th>}<th>Estado</th><th>Acciones</th></tr></thead><tbody>{group.rows.map(renderInventoryRow)}</tbody></table></div></div></details></td></tr>;};
  const openVariantRepair=(item:any)=>{
    setVariantRepairTarget(item);
    setVariantRepairDraft({label:'',sku:item.sku?`${item.sku}-01`:'',branchId:''});
  };
  const saveVariantRepair=async(event:React.FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(variantRepairBusy||!variantRepairTarget)return;
    if(!canManageSharedInventory||!editableBranches.some(row=>row.id===variantRepairDraft.branchId)||!supabase||!organizationId){flash('Tu perfil no puede completar fichas del inventario.');return;}
    const label=variantRepairDraft.label.trim();
    const sku=variantRepairDraft.sku.trim();
    if(!label||!sku||!variantRepairDraft.branchId){flash('Completa nombre de variante, código y sucursal.');return;}
    const identityConflicts=findInventoryIdentityConflicts(items,{name:variantRepairTarget.name,variant:label,sku,branchId:variantRepairDraft.branchId});
    if(identityConflicts.skuMatches.length||identityConflicts.nameVariantMatches.length){flash(inventoryIdentityConflictMessage(identityConflicts,{name:variantRepairTarget.name,variant:label,sku}));return;}
    setVariantRepairBusy(true);
    try{
      const [{data:branchRow,error:branchError},{data:itemRow,error:itemError},{data:existingItemSku,error:itemSkuError},{data:existingSku,error:skuError},{data:existingVariant,error:variantError}]=await Promise.all([
        supabase.from('branches').select('id').eq('organization_id',organizationId).eq('id',variantRepairDraft.branchId).eq('active',true).maybeSingle(),
        supabase.from('inventory_items').select('id').eq('organization_id',organizationId).eq('id',variantRepairTarget.id).eq('active',true).maybeSingle(),
        supabase.from('inventory_items').select('id').eq('organization_id',organizationId).eq('sku',sku).maybeSingle(),
        supabase.from('inventory_variants').select('id').eq('organization_id',organizationId).eq('sku',sku).maybeSingle(),
        supabase.from('inventory_variants').select('id').eq('organization_id',organizationId).eq('item_id',variantRepairTarget.id).eq('active',true).limit(1),
      ]);
      if(branchError)throw branchError;if(itemError)throw itemError;if(itemSkuError)throw itemSkuError;if(skuError)throw skuError;if(variantError)throw variantError;
      if(!branchRow)throw new Error('La sucursal seleccionada ya no está activa. Actualiza la página y vuelve a elegir.');
      if(!itemRow)throw new Error('La ficha ya no está activa. Actualiza el inventario antes de continuar.');
      if(existingItemSku||existingSku)throw new Error(`El código ${sku} ya está en uso. Elige otro código.`);
      if(existingVariant?.length)throw new Error('Esta ficha ya tiene una variante activa. Actualiza el inventario para revisar el cambio.');
      const {data:created,error:createError}=await supabase.from('inventory_variants').insert({organization_id:organizationId,item_id:variantRepairTarget.id,sku,label,attributes:{initial_branch_id:branchRow.id,source_status:'count_pending',stock_count_required:true,condition_status:'Sin revisar'},active:true}).select('id').single();
      if(createError)throw createError;
      if(!created)throw new Error('No se confirmó la creación de la variante.');
      setVariantRepairTarget(null);
      setCatalogIntegrityRevision(value=>value+1);
      await refreshRemote();
      flash(`Variante creada para ${variantRepairTarget.name}. El saldo sigue pendiente hasta contar y confirmar físicamente.`);
    }catch(error:any){flash(`No se pudo completar la ficha: ${error?.message||'error desconocido'}`);}
    finally{setVariantRepairBusy(false);}
  };
  const createInventoryGroup=async(draft:{name:string;description:string;iconKey:string;colorKey:string;showInMain:boolean})=>{
    if(!canManageSharedInventory||!supabase||!organizationId||!user)return false;
    setGroupSaving('create');
    const {error}=await supabase.from('inventory_groups').insert({organization_id:organizationId,created_by:user.id,name:draft.name,description:draft.description,icon_key:draft.iconKey,color_key:draft.colorKey,show_in_main:draft.showInMain,display_order:inventoryGroups.length});
    if(error){flash(error.code==='23505'?'Ya existe una colección activa con ese nombre. Elige otro nombre.':`No se pudo crear la colección: ${error.message}`);setGroupSaving(null);return false;}
    await refreshRemote();setGroupSaving(null);flash(`Colección “${draft.name}” creada. Asígnale artículos desde su ficha.`);return true;
  };
  const importNavidadInventory=async()=>{
    if(!canManageSharedInventory||!supabase||!organizationId||!user||navidadImportBusy)return;
    const group=inventoryGroups.find(row=>normalizeInventoryCategoryName(row.name)==='navidad');
    if(!group){setNavidadImportMessage('No se encontró la colección Navidad. Crea esa colección y vuelve a intentar.');return;}
    const rows=[
      ['Luz transparente bolitas',1,'Buen estado',''],['Luz transparente',1,'Mal estado','No enciende'],['Luces verdes',2,'Buen estado',''],['Guirnalda verde pequeña',1,'Buen estado',''],['Guirnalda roja pequeña',1,'Buen estado',''],['Adorno peluche Papá Noel',3,'Buen estado',''],['Adorno peluche Papá Noel dorado',1,'Buen estado',''],['Adorno peluche muñeco de nieve dorado',1,'Buen estado',''],['Adorno peluche reno dorado',1,'Regular',''],['Adorno reno Feliz Navidad',1,'Buen estado',''],['Adorno muñeco de nieve celeste',1,'Buen estado',''],['Adorno peluche árbol rojo',2,'Buen estado',''],['Esferas varias',24,'Buen estado',''],['Adornos Papá Noel y muñeco de nieve',2,'Buen estado',''],['Adornos osito y reno blanco',2,'Buen estado',''],['Adornos de peluche tipo estrella Papá Noel',2,'Buen estado',''],['Adornos de peluche tipo árbol de Navidad',2,'Buen estado',''],['Adorno reno piernas largas',1,'Buen estado',''],['Adorno Papá Noel dorado',1,'Buen estado',''],['Adorno Papá Noel guante',1,'Buen estado',''],['Adorno muñeco de nieve botitas',1,'Buen estado',''],['Inflable',1,'Mal estado','Tiene huecos'],['Gorros Navidad',4,'Regular','Hay que lavarlos'],['Cajitas pequeñas para dulces',34,'Buen estado',''],
    ] as const;
    setNavidadImportBusy(true);setNavidadImportMessage('');
    try{
      const [{data:category,error:categoryError},{data:areaRow,error:areaError}]=await Promise.all([
        supabase.from('inventory_categories').upsert({organization_id:organizationId,code:'CAT-DECORACION-NAVIDENA',name:'Decoración navideña',active:true},{onConflict:'organization_id,code'}).select('id').single(),
        supabase.from('areas').select('id').eq('organization_id',organizationId).eq('code','BOD').maybeSingle(),
      ]);
      if(categoryError)throw categoryError;if(areaError)throw areaError;
      let created=0;
      for(const [index,[name,reportedQuantity,condition,note]] of rows.entries()){
        const sku=`VC-NAV-2026-${String(index+1).padStart(3,'0')}`;
        const sourceMeta={brand_scope:'visual',condition_status:condition,condition_note:note,source_reported_quantity:reportedQuantity,source_status:'count_pending',stock_count_required:true,source_name:'INVENTARIO NAVIDAD',source_import_date:'2026-11-09'};
        let {data:item,error:itemError}=await supabase.from('inventory_items').select('id,custom_fields').eq('organization_id',organizationId).eq('sku',sku).maybeSingle();
        if(itemError)throw itemError;
        if(!item){
          const result=await supabase.from('inventory_items').insert({organization_id:organizationId,area_id:areaRow?.id||null,category_id:category.id,inventory_group_id:group.id,sku,name,description:`Cantidad reportada en la hoja fuente: ${reportedQuantity} unidades. Condición: ${condition}.${note?` Observación: ${note}.`:''} Sucursal por asignar; conteo físico pendiente.`,item_type:'Decoración navideña',tags:['navidad','temporada','conteo pendiente'],base_unit:'unidad',minimum_quantity:0,active:true,custom_fields:sourceMeta,created_by:user.id}).select('id,custom_fields').single();
          if(result.error)throw result.error;item=result.data;created++;
        }else{
          const {error:updateError}=await supabase.from('inventory_items').update({category_id:category.id,area_id:areaRow?.id||null,inventory_group_id:group.id,custom_fields:{...(item.custom_fields||{}),...sourceMeta}}).eq('id',item.id).eq('organization_id',organizationId);
          if(updateError)throw updateError;
        }
        const variantSku=`${sku}-01`;
        const {data:variant,error:variantError}=await supabase.from('inventory_variants').select('id').eq('organization_id',organizationId).eq('sku',variantSku).maybeSingle();
        if(variantError)throw variantError;
        if(!variant){const {error:createVariantError}=await supabase.from('inventory_variants').insert({organization_id:organizationId,item_id:item.id,sku:variantSku,label:'Conteo físico pendiente',attributes:{source_status:'count_pending',stock_count_required:true,condition_status:condition,source_reported_quantity:reportedQuantity},active:true});if(createVariantError)throw createVariantError;}
      }
      await refreshRemote();setInventoryBrandScope('visual');setCollectionFilter(group.id);setActiveSection('stock');setBranch('Todas');setCategory('Todas');setNavidadImportMessage(`Inventario Navidad listo: ${rows.length} artículos (${rows.reduce((sum,row)=>sum+row[1],0)} unidades reportadas). ${created} fichas nuevas; todas quedan pendientes de sucursal y conteo físico.`);
    }catch(importError){setNavidadImportMessage(importError instanceof Error?`La importación se detuvo; puedes reintentar sin duplicar fichas. ${importError.message}`:'No se pudo importar el inventario Navidad. Puedes reintentar sin duplicar fichas.');}
    finally{setNavidadImportBusy(false);}
  };
  const updateInventoryGroup=async(id:string,patch:Partial<InventoryGroup>)=>{
    if(!canManageSharedInventory||!supabase||!organizationId)return false;
    const group=inventoryGroups.find(row=>row.id===id);if(!group)return false;
    setGroupSaving(id);
    const values:any={};if(patch.name!==undefined)values.name=patch.name.trim();if(patch.description!==undefined)values.description=patch.description.trim();if(patch.iconKey!==undefined)values.icon_key=patch.iconKey;if(patch.colorKey!==undefined)values.color_key=patch.colorKey;if(patch.showInMain!==undefined)values.show_in_main=patch.showInMain;
    const {error}=await supabase.from('inventory_groups').update({...values,updated_at:new Date().toISOString()}).eq('id',id).eq('organization_id',organizationId);
    if(error){flash(error.code==='23505'?'Ese nombre ya pertenece a otra colección.':`No se pudo actualizar la colección: ${error.message}`);setGroupSaving(null);return false;}
    await refreshRemote();setGroupSaving(null);flash(`Colección “${group.name}” actualizada.`);return true;
  };
  const archiveInventoryGroup=async(group:InventoryGroup)=>{
    if(!canArchiveInventory||!supabase||!organizationId)return;
    const {count:articleCount,error:assignedError}=await supabase.from('inventory_items').select('id',{count:'exact',head:true}).eq('organization_id',organizationId).eq('inventory_group_id',group.id);
    if(assignedError){flash(`No se pudo comprobar si la colección está vacía: ${assignedError.message}`);return;}
    if(articleCount){flash(`Primero cambia de colección ${articleCount} ${articleCount===1?'artículo':'artículos'} desde sus fichas. Así se conserva su clasificación e historial.`);return;}
    const accepted=await confirm({eyebrow:'COLECCIÓN VACÍA',title:`¿Archivar “${group.name}”?`,description:'La colección dejará de aparecer en el inventario. No se modificará ninguna existencia ni registro histórico.',tone:'danger',destructive:true,confirmLabel:'Archivar colección',cancelLabel:'Conservar colección',summaryItems:[{label:'Artículos',value:'0'},{label:'Alcance',value:'Solo esta organización'}],consequences:['Solo se pueden archivar colecciones vacías.','No se eliminan datos ni movimientos.']});
    if(!accepted)return;
    setGroupSaving(group.id);const {error}=await supabase.from('inventory_groups').update({archived_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',group.id).eq('organization_id',organizationId);
    if(error){flash(`No se pudo archivar la colección: ${error.message}`);setGroupSaving(null);return;}
    if(collectionFilter===group.id)setCollectionFilter('main');await refreshRemote();setGroupSaving(null);flash(`Colección “${group.name}” archivada.`);
  };
  const saveMetadata=async(e)=>{
    e.preventDefault();
    if(!metadataEdit||!supabase||!user||!canManageSharedInventory||metadataSaveLock.current)return;
    const {remoteItemId,variantId,tags,sourceItem,duplicateCandidates,onOpenExisting,...fields}=metadataEdit;
    if(!variantId){flash('No se identificó la variante de esta ficha. Recarga el catálogo y vuelve a abrirla.');return;}
    const identityConflicts=findInventoryIdentityConflicts(items,{
      name:fields.name,variant:fields.variant,sku:sourceItem?.sku,variantSku:sourceItem?.variantSku,
      branchId:sourceItem?.branchId,branch:sourceItem?.branch,excludeRemoteItemId:remoteItemId,excludeVariantId:variantId,
    });
    if(identityConflicts.skuMatches.length||identityConflicts.nameVariantMatches.length){flash(inventoryIdentityConflictMessage(identityConflicts,{name:fields.name,variant:fields.variant,sku:sourceItem?.sku,variantSku:sourceItem?.variantSku}));return;}
    let productMetadata;
    try{productMetadata=normalizeInventoryProductMetadata({name:fields.name,category:fields.category,variant:fields.variant,minimum:fields.minimum});}
    catch(validationError:any){flash(validationError?.message||'Revisa el nombre, la categoría y el mínimo para reponer.');return;}
    if(fields.referenceImageUrl&&!isValidInventoryReference(fields.referenceImageUrl)){flash('La imagen debe ser una URL pública o una ruta válida de la biblioteca.');return;}
    const normalizedTags=[...new Set(String(tags||'').split(',').map(tag=>tag.trim().slice(0,48)).filter(Boolean))].slice(0,40);
    const suppliedCustomFields=fields.customFields&&typeof fields.customFields==='object'&&!Array.isArray(fields.customFields)?fields.customFields:{};
    const customFields={...suppliedCustomFields,brand_scope:metadataEdit.brandScope||brandOf(metadataEdit)};
    const variantAttributes=fields.variantAttributes&&typeof fields.variantAttributes==='object'&&!Array.isArray(fields.variantAttributes)?fields.variantAttributes:{};
    const gallery: InventoryGalleryImage[] = Array.isArray(fields.productImages) ? fields.productImages : [];
    let referenceImageUrl=String(fields.referenceImageUrl||'').trim();
    const selectedPrivateImagePath=inventoryReferenceObjectPath(referenceImageUrl);
    if(selectedPrivateImagePath)referenceImageUrl=INVENTORY_REFERENCE_PREFIX+selectedPrivateImagePath;
    metadataSaveLock.current=true;setMetadataSaveBusy(true);
    const uploadedPaths:string[]=[];
    try{
      if(!organizationId)throw new Error('No se encontró la organización para guardar las imágenes.');
      let categoryId:string|null=null;
      if(productMetadata.category){
        const {data:categories,error:categoriesError}=await supabase.from('inventory_categories').select('id,name,code').eq('organization_id',organizationId);
        if(categoriesError)throw new Error('No se pudieron consultar las categorías: '+categoriesError.message);
        const categoryNameKey=normalizeInventoryCategoryName(productMetadata.category);
        const existingCategory=(categories||[]).find((category:any)=>normalizeInventoryCategoryName(category.name)===categoryNameKey);
        if(existingCategory)categoryId=existingCategory.id;
        else{
          const codeMatch=(categories||[]).find((category:any)=>category.code===productMetadata.categoryCode);
          if(codeMatch)throw new Error('Ya existe la categoría “'+codeMatch.name+'” con un código equivalente. Selecciona ese nombre o escribe otro.');
          const {data:createdCategory,error:categoryError}=await supabase.from('inventory_categories').insert({organization_id:organizationId,code:productMetadata.categoryCode,name:productMetadata.category}).select('id').single();
          if(categoryError?.code==='23505'){
            const {data:racedCategory,error:racedCategoryError}=await supabase.from('inventory_categories').select('id,name').eq('organization_id',organizationId).eq('code',productMetadata.categoryCode).maybeSingle();
            if(racedCategoryError||!racedCategory||normalizeInventoryCategoryName(racedCategory.name)!==categoryNameKey)throw new Error('No se pudo registrar la categoría: '+categoryError.message);
            categoryId=racedCategory.id;
          }else if(categoryError)throw new Error('No se pudo registrar la categoría: '+categoryError.message);
          else categoryId=createdCategory.id;
        }
      }
      const savedImages:InventoryGalleryImage[]=[];
      for(const entry of gallery){
        if(entry.file instanceof File){
          const image=await prepareInventoryReferenceImage(entry.file);
          const path=`${organizationId}/${remoteItemId}/${uid()}.webp`;
          const {error:uploadError}=await supabase.storage.from(INVENTORY_REFERENCE_BUCKET).upload(path,image,{contentType:'image/webp',cacheControl:'31536000',upsert:false});
          if(uploadError)throw new Error(`No se pudo subir ${entry.file.name}: ${uploadError.message}`);
          uploadedPaths.push(path);
          const {data:signedImage,error:signedImageError}=await supabase.storage.from(INVENTORY_REFERENCE_BUCKET).createSignedUrl(path,86400);
          if(signedImageError||!signedImage?.signedUrl)throw new Error(`La imagen se subió, pero no se pudo preparar su vista previa: ${signedImageError?.message||'no se recibió un enlace temporal'}.`);
          savedImages.push({...entry,file:undefined,path,src:signedImage.signedUrl});
        }else{
          const path=entry.path||inventoryReferenceObjectPath(entry.src)||entry.src;
          savedImages.push({...entry,path});
        }
      }
      const imagePaths=savedImages.map((image)=>normalizeInventoryImagePath(image.path||image.src,organizationId,remoteItemId)).filter(Boolean);
      referenceImageUrl=imagePaths[0]||'';
      if(referenceImageUrl&&!isValidInventoryReference(referenceImageUrl))throw new Error('La imagen de portada no tiene una ruta válida.');
      customFields.product_image_paths=imagePaths;
      const {data:updatedItem,error}=await supabase.from('inventory_items').update({name:productMetadata.name,category_id:categoryId,inventory_group_id:fields.inventoryGroupId||null,minimum_quantity:fields.minimumConfigured?productMetadata.minimum:0,minimum_quantity_configured:Boolean(fields.minimumConfigured),item_type:String(fields.itemType||'').trim(),tags:normalizedTags,description:String(fields.description||'').trim(),reference_image_url:referenceImageUrl||null,custom_fields:customFields,updated_at:new Date().toISOString()}).eq('id',remoteItemId).eq('organization_id',organizationId).select('id').maybeSingle();
      if(error)throw new Error('No se pudo actualizar la ficha: '+error.message);
      if(!updatedItem)throw new Error('La ficha no se actualizó. Puede que tu sesión haya caducado o que tu perfil no tenga permiso; recarga y vuelve a intentar.');
      if(variantId){
        const {data:updatedVariant,error:variantError}=await supabase.from('inventory_variants').update({label:productMetadata.variant,attributes:variantAttributes}).eq('id',variantId).eq('organization_id',organizationId).select('id').maybeSingle();
        if(variantError||!updatedVariant){await refreshRemote();const detail=variantError?': '+variantError.message:'. Recarga la página y revisa tus permisos.';flash('Los datos generales del producto se guardaron, pero no se pudo actualizar su variante'+detail);return;}
      }
      const retained=new Set(imagePaths.map((path)=>inventoryReferenceObjectPath(path)).filter(Boolean));
      const oldPaths=[...(Array.isArray(sourceItem?.productImages)?sourceItem.productImages.map((image:any)=>image.storagePath||inventoryReferenceObjectPath(image.path)):[]),...(Array.isArray(sourceItem?.customFields?.product_image_paths)?sourceItem.customFields.product_image_paths.map((path:any)=>inventoryReferenceObjectPath(String(path))):[]),sourceItem?.referenceImageStoragePath||inventoryReferenceObjectPath(sourceItem?.referenceImageUrl)].filter((path):path is string=>Boolean(path));
      const removedPaths=[...new Set(oldPaths)].filter((path)=>path.startsWith(`${organizationId}/${remoteItemId}/`)&&!retained.has(path));
      if(removedPaths.length){const {error:removeError}=await supabase.storage.from(INVENTORY_REFERENCE_BUCKET).remove(removedPaths);if(removeError)flash(`Ficha guardada, pero no se pudieron limpiar todas las imágenes eliminadas: ${removeError.message}`);}
      await refreshRemote();setMetadataEdit(null);flash('Nombre, categoría, variante, mínimo, ficha, imágenes y especificaciones actualizados. Se conservaron SKU, unidad base, existencias e historial.');
    }catch(saveError:any){if(uploadedPaths.length)await supabase.storage.from(INVENTORY_REFERENCE_BUCKET).remove(uploadedPaths);flash(saveError?.message||'No se pudieron guardar las imágenes del producto.');}
    finally{metadataSaveLock.current=false;setMetadataSaveBusy(false);}
  };
  const saveReservation=async(e)=>{
    e.preventDefault();
    if(!reservationEdit||!supabase||reservationSaveLock.current)return;
    const item=items.find(row=>row.id===reservationEdit.itemId);
    const amount=Number(reservationEdit.quantity);
    if(!item||!item.branchId||!canEditInventory(item.branchId)||!Number.isFinite(amount)||amount<0){flash('Asigna una sucursal antes de reservar existencias.');return;}
    if(inventoryUnitIsDiscrete(item.unit)&&!Number.isSafeInteger(amount)){flash('Las reservas de artículos contables deben ser números enteros.');return;}
    reservationSaveLock.current=true;setReservationBusy(true);
    try{
      const {error}=await supabase.rpc('set_inventory_reservation',{p_variant_id:item.variantId,p_branch_id:item.branchId,p_reserved_quantity:amount,p_location_code:item.location||'MAIN',p_note:reservationEdit.note||''});
      if(error){flash(`No se pudo guardar la reserva: ${error.message}`);return;}
      await refreshRemote();setReservationEdit(null);flash('Reserva registrada y el POS ya descontará esas unidades de la disponibilidad.');
    }catch(error:any){flash(`No se pudo guardar la reserva: ${error?.message||'error desconocido'}`);}
    finally{reservationSaveLock.current=false;setReservationBusy(false);}
  };

  const applyQuickTemplate = (template: 'tintas' | 'rollos' | 'planchas' | 'insumos' | 'textil') => {
    if (template === 'tintas') {
      setDraft(prev => ({
        ...prev,
        area: 'Impresión',
        category: 'Tintas',
        unit: 'botella',
        minimum: '2',
        minimumConfigured: true,
        itemType: 'Insumo líquido',
        notes: 'Tinta para plotter de impresión',
      }));
    } else if (template === 'rollos') {
      setDraft(prev => ({
        ...prev,
        area: 'Impresión',
        category: 'Materiales rígidos y flexibles',
        unit: 'm²',
        minimum: '50',
        minimumConfigured: true,
        itemType: 'Rollo continuo',
        notes: 'Bobina / rollo para gigantografía',
      }));
    } else if (template === 'planchas') {
      setDraft(prev => ({
        ...prev,
        area: 'Láser',
        category: 'Planchas y sustratos',
        unit: 'plancha',
        minimum: '5',
        minimumConfigured: true,
        itemType: 'Plancha rígida',
        notes: 'Plancha rígida 1.22 x 2.44 m',
      }));
    } else if (template === 'insumos') {
      setDraft(prev => ({
        ...prev,
        area: 'Taller',
        category: 'Ferretería y taller',
        unit: 'unidad',
        minimum: '10',
        minimumConfigured: true,
        itemType: 'Insumo taller',
        notes: 'Insumo operativo de taller y armado',
      }));
    } else if (template === 'textil') {
      setDraft(prev => ({
        ...prev,
        area: 'Sublimación',
        category: 'Promocionales y textil',
        unit: 'unidad',
        minimum: '12',
        minimumConfigured: true,
        itemType: 'Promocional',
        notes: 'Para personalización / textil',
      }));
    }
  };
  const saveItem=async(e)=>{
    e.preventDefault();

    if(savingItemLock.current)return;
    const selectedBranch = editableBranches.find(row => row.name === draft.branch);
    if(!selectedBranch){flash('Selecciona una sucursal que puedas editar para crear el artículo.');return;}
    if(!draft.name.trim()){flash('Escribe el nombre del artículo antes de guardarlo.');return;}
    if(draft.quantity!==''&&inventoryUnitIsDiscrete(draft.unit)&&!Number.isSafeInteger(Number(draft.quantity))){flash('Las existencias de unidades contables deben registrarse como números enteros.');return;}
    if(draft.minimumConfigured&&inventoryUnitIsDiscrete(draft.unit)&&!Number.isSafeInteger(Number(draft.minimum))){flash('El mínimo de reposición para unidades contables debe ser un número entero.');return;}
    if(catalogStockCreateProduct&&(!inventoryUnitMatchesCatalogSalesUnit(draft.unit)||classifyCatalogInventoryProduct(catalogStockCreateProduct)!=='quantity')){flash('Para conectar este producto, confirma que sea físico y usa una unidad individual (unidad/pieza).');return;}
    if(catalogStockCreateProduct&&draft.location.trim()!=='MAIN'){flash('Los vínculos directos nuevos usan MAIN: la edición y devolución de ventas POS todavía revierten existencias a esa ubicación.');return;}
    if(!supabase||!organizationId||!user){flash('La sesión no está lista para guardar. Recarga la página e inténtalo de nuevo.');return;}
    if(draft.referenceImageUrl&&!isValidInventoryReference(draft.referenceImageUrl)){flash('La imagen debe ser una URL pública o una ruta válida de la biblioteca.');return;}
    // A branch editor cannot read the global sequence under row-level security.
    const scopedSkuSegment = canManageSharedInventory ? '' : `${selectedBranch.code || selectedBranch.id}-`;
    const prefix=`VC-INV-${areaCodes[draft.area]||'GEN'}-${scopedSkuSegment}`;
    const requestedSku=draft.sku.trim();
    const candidateSku=requestedSku||nextInventorySku(prefix,items.map((item:any)=>item.sku),items.map((item:any)=>item.variantSku));
    const creationConflicts=findInventoryIdentityConflicts(items,{name:draft.name,variant:draft.variant,sku:candidateSku,variantSku:candidateSku?`${candidateSku}-01`:'',branchId:selectedBranch.id,branch:selectedBranch.name});
    if(creationConflicts.skuMatches.length||creationConflicts.nameVariantMatches.length){flash(inventoryIdentityConflictMessage(creationConflicts,{name:draft.name,variant:draft.variant,sku:candidateSku,variantSku:candidateSku?`${candidateSku}-01`:''}));return;}
    const creationIdentity=JSON.stringify([draft.name.trim(),requestedSku,draft.area,draft.branch,draft.location.trim(),draft.unit.trim(),draft.variant.trim(),inventoryBrandScope,catalogStockCreateProduct?.id||'']);
    const currentAttempt=pendingItemCreation.current;
    const itemCreationAttempt=currentAttempt?.identity===creationIdentity?currentAttempt:{identity:creationIdentity,token:uid()};
    pendingItemCreation.current=itemCreationAttempt;
    const creationAttemptToken=itemCreationAttempt.token;
    const specificationEntries=Object.entries(specificationDraft).map(([key,value])=>[key,typeof value==='string'?value.trim():value]).filter(([,value])=>value!==''&&value!==undefined);
    const brandScope = inventoryBrandScope === 'general' ? (/giga/i.test(draft.branch) ? 'giga' : 'visual') : inventoryBrandScope;
    const technicalSpecs={...Object.fromEntries(specificationEntries),brand_scope:brandScope,condition_status:draft.condition||'Sin revisar',inventory_create_attempt_token:creationAttemptToken};
    const variantAttributes={...Object.fromEntries(specificationEntries),condition_status:draft.condition||'Sin revisar',source_status:'count_pending',stock_count_required:true,inventory_create_attempt_token:creationAttemptToken};
    const intentionalCatalogOpeningBalance=Boolean(catalogStockCreateProduct&&draft.quantity!=='');
    let catalogLinkFailure='';
    let catalogCountMetadataWarning='';
    savingItemLock.current=true;
    setSavingItem(true);
    try{
      const [{data:areaRows,error:areaError},{data:branch,error:branchError}]=await Promise.all([
        supabase.from('areas').select('id,name').eq('organization_id',organizationId).eq('name',draft.area).limit(1),
        supabase.from('branches').select('id,name').eq('organization_id',organizationId).eq('name',draft.branch).single(),
      ]);
      if(areaError)throw areaError;
      if(branchError)throw branchError;
      if(!branch||!canEditInventory(branch.id))throw new Error(`No tienes acceso de edición a la sucursal “${draft.branch}”.`);
      if(catalogStockCreateProduct){
        if(!canEditLink(branch.id))throw new Error('Tu perfil no puede vincular el catálogo en esta sucursal.');
        const currentProduct=(data.catalog||[]).find((product:any)=>product.id===catalogStockCreateProduct.id);
        if(!currentProduct||classifyCatalogInventoryProduct(currentProduct)!=='quantity')throw new Error('El producto dejó de estar clasificado como físico por unidad. Revisa el catálogo antes de crear la ficha.');
      }
      variantAttributes.initial_branch_id=branch.id;
      let categoryId=null;
      if(draft.category.trim()){
        const code=`CAT-${draft.category.trim().toUpperCase().replace(/[^A-Z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)}`;
        const {data:category,error:categoryError}=await supabase.from('inventory_categories').upsert({organization_id:organizationId,code,name:draft.category.trim()},{onConflict:'organization_id,code'}).select('id').single();
        if(categoryError)throw categoryError;
        categoryId=category.id;
      }
      const targetAreaId=areaRows?.[0]?.id||null;
      const scopedItemSkus=async()=>{
        const rows:string[]=[];
        for(let from=0;;from+=500){
          const {data:page,error}=await supabase.from('inventory_items').select('sku').eq('organization_id',organizationId).like('sku',`${prefix}%`).order('sku').range(from,from+499);
          if(error)throw error;
          rows.push(...(page||[]).map((row:any)=>String(row.sku||'')));
          if((page||[]).length<500)return rows;
        }
      };
      const scopedVariantSkus=async()=>{
        const rows:string[]=[];
        for(let from=0;;from+=500){
          const {data:page,error}=await supabase.from('inventory_variants').select('sku').eq('organization_id',organizationId).like('sku',`${prefix}%`).order('sku').range(from,from+499);
          if(error)throw error;
          rows.push(...(page||[]).map((row:any)=>String(row.sku||'')));
          if((page||[]).length<500)return rows;
        }
      };
      const catalogSetupMetadata=catalogStockCreateProduct?{catalog_stock_setup:{product_id:catalogStockCreateProduct.id,product_sku:String(catalogStockCreateProduct.sku||catalogStockCreateProduct.id),branch_id:branch.id,variant_label:draft.variant.trim()}}:{};
      const persistedTechnicalSpecs={...technicalSpecs,...catalogSetupMetadata,initial_branch_id:branch.id};
      const recoverIncompleteItem=async()=>{
        const query=supabase.from('inventory_items').select('id,sku,area_id,custom_fields,description,created_by,created_at').eq('organization_id',organizationId).eq('name',draft.name.trim());
        const scopeQuery = requestedSku ? query.eq('sku', requestedSku) : query.like('sku', `${prefix}%`);
        const {data:matches,error}=targetAreaId?await scopeQuery.eq('area_id',targetAreaId):await scopeQuery.is('area_id',null);
        if(error)throw error;
        const identityScope=(matches||[]).filter((row:any)=>row.created_by===user.id&&row.area_id===targetAreaId&&row.custom_fields?.brand_scope===brandScope&&(!row.custom_fields?.initial_branch_id||row.custom_fields.initial_branch_id===branch.id)&&(!requestedSku||row.sku===requestedSku));
        const exactAttemptRows=identityScope.filter((row:any)=>row.custom_fields?.inventory_create_attempt_token===creationAttemptToken);
        const sameScope=exactAttemptRows.length?exactAttemptRows:identityScope.filter((row:any)=>isRecoverableInventoryItem(row,{userId:user.id,areaId:targetAreaId,brandScope,requestedSku}));
        if(!sameScope.length)return null;
        const ids=sameScope.map((row:any)=>row.id);
        const {data:existingVariants,error:variantsError}=await supabase.from('inventory_variants').select('id,item_id,sku,label,attributes,active').eq('organization_id',organizationId).in('item_id',ids);
        if(variantsError)throw variantsError;
        const variantsByItem=new Map<string,any[]>();
        for(const variant of existingVariants||[]){variantsByItem.set(variant.item_id,[...(variantsByItem.get(variant.item_id)||[]),variant]);}
        const matchesCatalogOrigin=(row:any)=>{
          if(!catalogStockCreateProduct)return row.custom_fields?.inventory_create_attempt_token===creationAttemptToken;
          const rowToken=row.custom_fields?.inventory_create_attempt_token;
          if(rowToken&&rowToken!==creationAttemptToken)return false;
          const stored=row.custom_fields?.catalog_stock_setup;
          if(stored&&typeof stored==='object'&&!Array.isArray(stored))return stored.product_id===catalogStockCreateProduct.id&&stored.product_sku===String(catalogStockCreateProduct.sku||catalogStockCreateProduct.id)&&stored.branch_id===branch.id&&stored.variant_label===draft.variant.trim();
          // Recover only pre-marker saves whose original catalog note still identifies this exact product.
          return !rowToken&&String(row.description||'').startsWith(`Catálogo ${String(catalogStockCreateProduct.sku||catalogStockCreateProduct.id)}. `);
        };
        const canRecoverLegacyEmptyItem=(row:any)=>!catalogStockCreateProduct&&!row.custom_fields?.inventory_create_attempt_token&&(variantsByItem.get(row.id)||[]).length===0;
        if(sameScope.length>1)throw new Error('Hay varias fichas recientes con el mismo nombre, área y alcance. No se reutilizó ninguna; revisa el catálogo antes de continuar.');
        const originCandidates=sameScope.filter((row:any)=>matchesCatalogOrigin(row)||canRecoverLegacyEmptyItem(row));
        if(sameScope.length&&!originCandidates.length)throw new Error(catalogStockCreateProduct?'Hay una ficha reciente con ese nombre, pero no se pudo comprobar que provenga de este producto del catálogo y este intento. Revísala y vincúlala desde Integraciones para evitar duplicados.':'Hay una ficha reciente con ese nombre, pero no se pudo comprobar que pertenezca a este intento de guardado. Revísala antes de crear otra.');
        if(originCandidates.length>1)throw new Error('Hay más de una ficha incompleta reciente con ese origen. Revisa los registros antes de volver a crearla.');
        const recoverable=sameScope.filter((row:any)=>{
          if(!matchesCatalogOrigin(row)&&!canRecoverLegacyEmptyItem(row))return false;
          const variants=variantsByItem.get(row.id)||[];
          if(!variants.length)return true;
          if(variants.length!==1)return false;
          const variant=variants[0],attrs=variant.attributes&&typeof variant.attributes==='object'&&!Array.isArray(variant.attributes)?variant.attributes:{};
          const legacyCatalogVariant=!attrs.inventory_create_attempt_token&&Boolean(catalogStockCreateProduct)&&!row.custom_fields?.inventory_create_attempt_token;
          return variant.active===true&&variant.sku===`${row.sku}-01`&&variant.label===draft.variant.trim()&&attrs.initial_branch_id===branch.id&&['count_pending','count_confirmed','opening_balance_intentional'].includes(attrs.source_status)&&(attrs.inventory_create_attempt_token===creationAttemptToken||legacyCatalogVariant);
        });
        if(originCandidates.length===1&&!recoverable.includes(originCandidates[0]))throw new Error('La ficha de origen existe, pero sus variantes no coinciden de forma segura con este intento (token, SKU, etiqueta o sucursal). Revisa la ficha antes de continuar.');
        if(recoverable.length>1)throw new Error('Hay más de una ficha incompleta reciente con ese nombre. Abre el catálogo para revisar los registros antes de volver a crearla.');
        const row=recoverable[0];
        return row?{item:row,variant:(variantsByItem.get(row.id)||[])[0]||null}:null;
      };
      let sku=requestedSku;
      let item:any=null;
      let recoveredItem:any=null;
      let recoveredVariant:any=null;
      const rejectedSkus: string[] = [];
      for(let attempt=0;attempt<5&&!item;attempt++){
        const recovery=await recoverIncompleteItem();
        recoveredItem=recovery?.item||null;
        recoveredVariant=recovery?.variant||null;
        if(recoveredItem){
          sku=recoveredItem.sku;
          const {data:updated,error:updateError}=await supabase.from('inventory_items').update({area_id:targetAreaId,category_id:categoryId,inventory_group_id:draft.inventoryGroupId||null,description:draft.notes.trim(),item_type:draft.itemType.trim(),tags:[...new Set(draft.tags.split(',').map(tag=>tag.trim().slice(0,48)).filter(Boolean))].slice(0,40),custom_fields:{...(recoveredItem.custom_fields||{}),...persistedTechnicalSpecs},base_unit:draft.unit.trim()||'unidad',minimum_quantity:draft.minimumConfigured?Number(draft.minimum)||0:0,minimum_quantity_configured:Boolean(draft.minimumConfigured),updated_at:new Date().toISOString()}).eq('id',recoveredItem.id).eq('organization_id',organizationId).select('id').single();
          if(updateError)throw updateError;
          item=updated;
          break;
        }
        if(!sku){
          const [itemSkus,variantSkus]=await Promise.all([scopedItemSkus(),scopedVariantSkus()]);
          sku=nextInventorySku(prefix,[...itemSkus,...rejectedSkus],variantSkus);
        }else{
          const [{data:existingItem,error:itemCheckError},{data:existingVariantSku,error:variantSkuCheckError},{data:existingVariant,error:variantCheckError},{data:existingItemSuffix,error:itemSuffixCheckError}]=await Promise.all([
            supabase.from('inventory_items').select('id').eq('organization_id',organizationId).eq('sku',sku).maybeSingle(),
            supabase.from('inventory_variants').select('id').eq('organization_id',organizationId).eq('sku',sku).maybeSingle(),
            supabase.from('inventory_variants').select('id').eq('organization_id',organizationId).eq('sku',`${sku}-01`).maybeSingle(),
            supabase.from('inventory_items').select('id').eq('organization_id',organizationId).eq('sku',`${sku}-01`).maybeSingle(),
          ]);
          if(itemCheckError)throw itemCheckError;
          if(variantSkuCheckError)throw variantSkuCheckError;
          if(variantCheckError)throw variantCheckError;
          if(itemSuffixCheckError)throw itemSuffixCheckError;
          if(existingItem||existingVariantSku||existingVariant||existingItemSuffix)throw new Error(`El código “${sku}” o su variante “${sku}-01” ya está en uso. Cambia el código o déjalo vacío para asignar uno disponible automáticamente.`);
        }
        const {data:created,error:createError}=await supabase.from('inventory_items').insert({organization_id:organizationId,area_id:targetAreaId,category_id:categoryId,inventory_group_id:draft.inventoryGroupId||null,sku,name:draft.name.trim(),description:draft.notes.trim(),item_type:draft.itemType.trim(),tags:[...new Set(draft.tags.split(',').map(tag=>tag.trim().slice(0,48)).filter(Boolean))].slice(0,40),reference_image_url:null,custom_fields:persistedTechnicalSpecs,base_unit:draft.unit.trim()||'unidad',minimum_quantity:draft.minimumConfigured?Number(draft.minimum)||0:0,minimum_quantity_configured:Boolean(draft.minimumConfigured),created_by:user.id}).select('id').single();
        if(!createError){item=created;break;}
        if(requestedSku||!isInventoryItemSkuConflict(createError))throw createError;
        rejectedSkus.push(sku);
        sku='';
      }
      if(!item||!sku)throw new Error('No se pudo asignar un código libre después de varios intentos. Intenta guardar nuevamente.');
      const productImagePaths:string[]=[];const imageFailures:string[]=[];
      for(const entry of newProductImages){
        if(entry.file instanceof File){
          try{
            const image=await prepareInventoryReferenceImage(entry.file);const path=`${organizationId}/${item.id}/${uid()}.webp`;
            const {error:uploadError}=await supabase.storage.from(INVENTORY_REFERENCE_BUCKET).upload(path,image,{contentType:'image/webp',cacheControl:'31536000',upsert:false});
            if(uploadError)throw uploadError;
            productImagePaths.push(INVENTORY_REFERENCE_PREFIX+path);
          }catch(uploadFailure:any){imageFailures.push(`${entry.file.name}: ${uploadFailure?.message||'no se pudo cargar'}`);}
        }else productImagePaths.push(entry.path||entry.src);
      }
      const previousImagePaths=Array.isArray(recoveredItem?.custom_fields?.product_image_paths)?recoveredItem.custom_fields.product_image_paths.filter((path:any)=>typeof path==='string'):[];
      const coverPath=productImagePaths[0]||draft.referenceImageUrl.trim()||recoveredItem?.reference_image_url||previousImagePaths[0]||'';
      const finalImagePaths=productImagePaths.length?productImagePaths:draft.referenceImageUrl.trim()?[draft.referenceImageUrl.trim()]:previousImagePaths;
      if(finalImagePaths.length||coverPath){
        const {error:imageSaveError}=await supabase.from('inventory_items').update({reference_image_url:coverPath||null,custom_fields:{...(recoveredItem?.custom_fields||{}),...persistedTechnicalSpecs,product_image_paths:finalImagePaths.length?finalImagePaths:[coverPath]}}).eq('id',item.id).eq('organization_id',organizationId);
        if(imageSaveError)throw imageSaveError;
      }
      let variant=recoveredVariant;
      if(!variant){
        const {data:createdVariant,error:variantError}=await supabase.from('inventory_variants').insert({organization_id:organizationId,item_id:item.id,sku:`${sku}-01`,label:draft.variant.trim(),attributes:variantAttributes}).select('id').single();
        if(variantError)throw variantError;
        variant=createdVariant;
      }
      if(!variant)throw new Error('No se confirmó la creación o recuperación de la variante.');
      if(recoveredVariant&&recoveredVariant.attributes?.inventory_create_attempt_token!==creationAttemptToken){
        const recoveredAttributes={...(recoveredVariant.attributes&&typeof recoveredVariant.attributes==='object'?recoveredVariant.attributes:{}),inventory_create_attempt_token:creationAttemptToken};
        const {error:attemptTokenError}=await supabase.from('inventory_variants').update({attributes:recoveredAttributes}).eq('id',variant.id).eq('organization_id',organizationId);
        if(attemptTokenError)throw attemptTokenError;
        recoveredVariant={...recoveredVariant,attributes:recoveredAttributes};
      }
      if(draft.quantity!==''){
        const countNote=intentionalCatalogOpeningBalance
          ?`Saldo inicial intencional de ${Number(draft.quantity)} por instrucción del usuario; no representa conteo físico.`
          :'Alta de artículo; conteo físico confirmado por el usuario';
        let priorCountApplied=false;
        if(recoveredVariant&&recoveredItem?.created_at){
          const [{data:stockRow,error:stockReadError},{data:auditRows,error:auditReadError}]=await Promise.all([
            supabase.from('inventory_stock').select('quantity').eq('organization_id',organizationId).eq('variant_id',variant.id).eq('branch_id',branch.id).eq('location_code',draft.location.trim()||'MAIN').maybeSingle(),
            supabase.from('inventory_count_audits').select('counted_quantity,note,created_at,responsible_user_id').eq('organization_id',organizationId).eq('variant_id',variant.id).eq('branch_id',branch.id).eq('location_code',draft.location.trim()||'MAIN').gte('created_at',recoveredItem.created_at).order('created_at',{ascending:false}).limit(1),
          ]);
          const lastAudit=(auditRows||[])[0];
          priorCountApplied=!stockReadError&&!auditReadError&&Number(stockRow?.quantity)===Number(draft.quantity)&&Number(lastAudit?.counted_quantity)===Number(draft.quantity)&&lastAudit?.note===countNote&&lastAudit?.responsible_user_id===user.id;
        }
        if(!priorCountApplied){
          const {error:countError}=await supabase.rpc('set_inventory_count',{p_variant_id:variant.id,p_branch_id:branch.id,p_counted_quantity:Number(draft.quantity),p_location_code:draft.location.trim()||'MAIN',p_note:countNote});
          if(countError)throw countError;
        }
        const confirmedAt=new Date().toISOString();
        const confirmedAttributes=intentionalCatalogOpeningBalance
          ?{...variantAttributes,source_status:'opening_balance_intentional',source_status_origin:variantAttributes.source_status,stock_count_required:false,opening_balance_intentional:true,opening_balance_recorded_at:confirmedAt,opening_balance_recorded_by:user.id}
          :{...variantAttributes,source_status:'count_confirmed',source_status_origin:variantAttributes.source_status,stock_count_required:false,physical_count_confirmed_at:confirmedAt,physical_count_confirmed_by:user.id};
        const {error:countMetadataError}=await supabase.from('inventory_variants').update({attributes:confirmedAttributes}).eq('id',variant.id).eq('organization_id',organizationId);
        if(countMetadataError)catalogCountMetadataWarning=countMetadataError.message;
      }
      if(catalogStockCreateProduct){
        const {data:existingLink,error:existingLinkError}=await supabase.from('catalog_inventory_links').select('id,active').eq('organization_id',organizationId).eq('catalog_product_id',catalogStockCreateProduct.id).eq('inventory_variant_id',variant.id).eq('branch_id',branch.id).maybeSingle();
        if(existingLinkError)throw existingLinkError;
        const linkPayload={organization_id:organizationId,catalog_product_id:catalogStockCreateProduct.id,inventory_variant_id:variant.id,branch_id:branch.id,location_code:draft.location.trim()||'MAIN',active:true,created_by:user.id};
        const {error:linkError}=existingLink
          ? await supabase.from('catalog_inventory_links').update({...linkPayload,updated_at:new Date().toISOString()}).eq('id',existingLink.id).eq('organization_id',organizationId)
          : await supabase.from('catalog_inventory_links').insert(linkPayload);
        if(linkError)catalogLinkFailure=linkError.message;
        else{
          const {data:linkRows,error:linkReadError}=await supabase.from('catalog_inventory_links').select('id,catalog_product_id,inventory_variant_id,branch_id,location_code,active').eq('organization_id',organizationId).order('created_at');
          if(linkReadError)catalogLinkFailure=`El vínculo se guardó, pero no se pudo refrescar la lista: ${linkReadError.message}`;
          else setCatalogLinks(linkRows||[]);
        }
      }
      await refreshRemote();
      const defaultBranch = getDefaultBranchName(inventoryBrandScope, branch?.name || draft.branch, editableBranchNames);
      setDraft({ ...blankItem, branch: defaultBranch });
      newProductImages.forEach((image)=>{if(image.file)URL.revokeObjectURL(image.src);});
      setNewProductImages([]);
      setSpecificationDraft({});
      setShowForm(false);
      if(catalogStockCreateProduct){
        setCatalogLinkBranch(draft.branch);
        setLinkDraft(current=>({...current,catalogProductId:catalogLinkFailure?catalogStockCreateProduct.id:'',branch:draft.branch,location:draft.location.trim()||'MAIN',variantId:''}));
        setActiveSection('integrations');
      }
      setCatalogStockCreateProduct(null);
      pendingItemCreation.current=null;
      const catalogLinkMessage=catalogStockCreateProduct?(catalogLinkFailure?` La ficha quedó creada, pero no se pudo confirmar el vínculo: ${catalogLinkFailure}`:` Producto vinculado al catálogo en ${draft.branch} · ${draft.location||'MAIN'}.${draft.quantity===''?' El stock queda pendiente hasta completar un conteo físico.':''}`):'';
      const savedQuantityMessage=draft.quantity===''?'Artículo guardado sin saldo físico confirmado.':intentionalCatalogOpeningBalance?'Artículo guardado con saldo inicial intencional; no representa conteo físico.':'Artículo guardado con conteo físico auditado.';
      flash(`${recoveredItem?'Se recuperó la ficha incompleta. ':''}${savedQuantityMessage}${catalogLinkMessage}${catalogCountMetadataWarning?` El saldo sí se guardó, pero no se actualizaron sus metadatos: ${catalogCountMetadataWarning}`:''}${imageFailures.length?` Algunas imágenes no se guardaron; abre la ficha para reintentarlo: ${imageFailures.join(' · ')}`:''}`);
    }catch(error){
      const details=error&&typeof error==='object'?error as {message?:unknown;hint?:unknown;code?:unknown}:undefined;
      const message=typeof details?.message==='string'?details.message:'Error inesperado al guardar.';
      const hint=typeof details?.hint==='string'?details.hint:'';
      const code=typeof details?.code==='string'?` (${details.code})`:'';
      flash(`No se pudo guardar el artículo: ${message}${hint?` · ${hint}`:''}${code}`);
    }finally{savingItemLock.current=false;setSavingItem(false);}
  };
  const closeNewItemForm=()=>{
    if(savingItem)return;
    newProductImages.forEach((image)=>{if(image.file)URL.revokeObjectURL(image.src);});
    const defaultBranch = getDefaultBranchName(inventoryBrandScope, branch, editableBranchNames); setNewProductImages([]);setDraft({ ...blankItem, branch: defaultBranch });setSpecificationDraft({});setCatalogStockCreateProduct(null);pendingItemCreation.current=null;setShowForm(false);
  };
  const openImportReview=(row:any)=>{const candidate=row.candidate||{};const raw=row.raw_row||{};setReviewVariantSearch('');setReviewEditor({id:row.id,batchId:row.batch_id,sourceSheet:row.source_sheet,sourceRow:row.source_row,sourceReference:row.source_reference,sourceFile:importBatches[row.batch_id]?.source_file||'Inventario importado',candidate,raw,decision:'mapped',variantId:'',note:row.review_note||''});};
  const reviewImportRow=async(event)=>{event.preventDefault();if(!reviewEditor||!supabase||!canReviewImportBatch(reviewEditor.batchId))return;const continueAfterSave=event.nativeEvent?.submitter?.value==='save-next';const currentIndex=importRows.findIndex(row=>row.id===reviewEditor.id);const targetIndex=Math.max(0,currentIndex);const mapped=reviewEditor.decision==='mapped';if(mapped&&!reviewScopedVariants.some(item=>item.variantId===reviewEditor.variantId)){flash('Selecciona la variante correcta antes de vincular.');return;}if(!mapped&&!reviewEditor.note.trim()){flash('Indica por qué se excluye esta fila.');return;}setReviewBusy(true);try{const {error}=await supabase.rpc('review_inventory_import_row',{p_row_id:reviewEditor.id,p_decision:reviewEditor.decision,p_variant_id:mapped?reviewEditor.variantId:null,p_note:reviewEditor.note.trim()});if(error)throw error;const nextMatchCount=Math.max(0,Number(matchingImportCount||0)-1);const nextPage=Math.min(importPage,Math.max(0,Math.ceil(nextMatchCount/50)-1));const nextReloadKey=importReloadKey+1;setImportRows(rows=>rows.filter(row=>row.id!==reviewEditor.id));setPendingImportCount(count=>Math.max(0,Number(count||0)-1));setMatchingImportCount(nextMatchCount);setImportPage(nextPage);setReviewEditor(null);setReviewContinuation(continueAfterSave?{reloadKey:nextReloadKey,targetIndex}:null);setImportReloadKey(nextReloadKey);flash(continueAfterSave?'Revisión guardada. Abriendo la siguiente fila pendiente…':mapped?'Fila vinculada al artículo. El inventario sigue pendiente de conteo físico.':'Fila excluida con motivo e historial auditado.');}catch(error){flash(`No se pudo guardar la revisión: ${error.message}`);}finally{setReviewBusy(false);}};
  const openItemMovement = (item, type) => {
    if (!item.branchId || !canEditInventory(item.branchId) || pendingExpress.current) return;
    if (!item.branchId) {
      flash('Asigna una sucursal antes de registrar movimientos.');
      return;
    }
    if (type === 'transferencia') {
      openTransferRequest(item, editableBranchNames.find(value => value !== item.branch));
      return;
    }
    setExpressError('');
    setMovement({
      itemId: item.id,
      type,
      express: item.customFields?.inventory_model !== 'roll' && (type === 'entrada' || type === 'consumo'),
      quantity: '',
      actor: '',
      reason: '',
      reference: '',
    });
  };

  const saveExpressMovement = async () => {
    const pending = pendingExpress.current;
    if (!pending || pending.storageKey !== expressStorageKey || !canEditInventory(pending.request.p_branch_id) || !supabase || movementSaveLock.current) return;
    const clearPending = () => {
      // A retained copy can only replay the same completed request.
      try { sessionStorage.removeItem(pending.storageKey); } catch {}
      if (pendingExpress.current === pending) pendingExpress.current = null;
    };
    movementSaveLock.current = true;
    setExpressError('');
    setTransferBusy(true);
    try {
      const { data: saved, error, status } = await supabase.rpc('record_inventory_express_movement', pending.request);
      if (pendingExpress.current !== pending) return;
      if (error) {
        const uncertain = status === 0 || [408, 502, 503, 504].includes(status)
          || (status >= 500 && !/^[A-Z0-9]{5}$/.test(error.code || ''))
          || /^08/.test(error.code || '') || error.code === '40001';
        if (uncertain || (expressRetryLocked && [401, 403].includes(status))) {
          setExpressRetryLocked(true);
          if ([401, 403].includes(status)) {
            setExpressError('Tu sesión o permiso requiere revisión. Recupera el acceso y reintenta desde esta pestaña.');
          }
          return;
        }
        clearPending();
        setExpressRetryLocked(false);
        setExpressError(`No se pudo registrar el movimiento: ${error.message}`);
        return;
      }

      clearPending();
      setExpressRetryLocked(false);
      setMovement(null);
      const unit = pending.item.unit;
      const balance = formatInventoryQuantity(Number(saved.quantity_after), unit);
      setDetailItemId(null);
      setMovementReceipt({
        type: pending.request.p_movement_type === 'receipt' ? 'entrada' : 'consumo',
        itemName: [pending.item.name, pending.item.variant].filter(Boolean).join(' · '),
        location: [pending.item.branch, pending.request.p_location_code].filter(Boolean).join(' · '),
        quantityLabel: formatInventoryQuantity(pending.request.p_quantity, unit),
        balanceLabel: balance,
        movementId: saved.movement_id || undefined,
        sku: pending.item.sku,
        actor: user?.email || undefined,
      });
      try {
        if (saved.movement_id) {
          const {data: storedMovement} = await supabase.from('inventory_movements').select('created_at').eq('organization_id', organizationId).eq('id',saved.movement_id).maybeSingle();
          if (storedMovement?.created_at) setMovementReceipt(current => current?.movementId === saved.movement_id ? {...current,recordedAt:storedMovement.created_at} : current);
        }
        await refreshRemote();
      } catch {
        flash('Movimiento registrado. Actualiza la lista para ver el saldo.');
      }
    } catch {
      if (pendingExpress.current === pending) setExpressRetryLocked(true);
    } finally {
      movementSaveLock.current = false;
      setTransferBusy(false);
    }
  };

  const applyMovement=async(e)=>{
    e.preventDefault();
    if (movementSaveLock.current || transferBusy || !movement) return;
    if (pendingExpress.current) {
      await saveExpressMovement();
      return;
    }
    if (!canManageInventory) return;
    const qty=Number(movement.quantity);if(!Number.isFinite(qty)||qty<0||(movement.type!=='ajuste'&&qty===0)){flash('Ingresa una cantidad válida antes de continuar.');return;}
    const item=items.find(x=>x.id===movement.itemId);if(!item?.branchId||!canEditInventory(item.branchId)||!supabase)return;
    if(inventoryUnitIsDiscrete(item.unit)&&!Number.isSafeInteger(qty)){flash('Los movimientos de artículos contables deben usar números enteros.');return;}
    const availableQuantity=Number(item.availableQuantity??(Number(item.quantity||0)-Number(item.reservedQuantity||0)));
    const shortage=['consumo','merma','venta','transferencia'].includes(movement.type)?Math.max(0,qty-availableQuantity):0;
    if(shortage){flash(movement.type==='venta'?'Registra la venta desde el POS para que el faltante quede como compra urgente.':'Stock insuficiente; registra primero una compra recibida o corrige el conteo físico.');return;}
    if (movement.express && (movement.type === 'entrada' || movement.type === 'consumo')) {
      if (!item.branchId || !item.variantId) return;
      const reason = movement.reason.trim() || (movement.type === 'entrada' ? 'Entrada de stock' : 'Consumo interno');
      const reference = movement.reference.trim();
      if (!expressStorageKey) return;
      const pending = {
        storageKey: expressStorageKey,
        item: {
          id: item.id, name: item.name, variant: item.variant, sku: item.variantSku || item.sku,
          branch: item.branch, branchId: item.branchId, location: item.location, unit: item.unit,
        },
        draft: { ...movement, actor: '', reason: '', reference: '' },
        request: {
          p_request_id: crypto.randomUUID(),
          p_variant_id: item.variantId,
          p_branch_id: item.branchId,
          p_movement_type: movement.type === 'entrada' ? 'receipt' as const : 'consumption' as const,
          p_quantity: qty,
          p_reason: reference ? `${reason} · Ref. ${reference}` : reason,
          p_location_code: item.location || 'MAIN',
        },
      };
      try {
        sessionStorage.setItem(expressStorageKey, JSON.stringify(pending));
      } catch {
        setExpressError('Habilita el almacenamiento de esta pestaña para que podamos recuperar el envío si se interrumpe la conexión.');
        return;
      }
      pendingExpress.current = pending;
      await saveExpressMovement();
      return;
    }
    const note=movement.type==='ajuste'?`${movement.reason.trim()}${movement.reference?`; ref: ${movement.reference}`:''}`:`${movement.reason.trim()}; responsable: ${movement.actor?.trim() || autoActorLabel}${movement.reference?`; ref: ${movement.reference}`:''}`;
    movementSaveLock.current=true;setTransferBusy(true);
    try{
      let result;
      if(movement.type==='ajuste') result=await supabase.rpc('set_inventory_count',{p_variant_id:item.variantId,p_branch_id:item.branchId,p_counted_quantity:qty,p_location_code:item.location||'MAIN',p_note:note});
      else if(movement.type==='transferencia'){
        const fromLocations=locationsForBranch(item.branch);
        const toLocations=locationsForBranch(movement.toBranch);
        if(!fromLocations.some(location=>location.code===movement.fromLocation)||!toLocations.some(location=>location.code===movement.toLocation))throw new Error('Selecciona ubicaciones activas para ambas sucursales.');
        const {data:target,error:targetError}=await supabase.from('branches').select('id').eq('organization_id',organizationId).eq('name',movement.toBranch).single();if(targetError)throw targetError;
        if(!target?.id||target.id===item.branchId||!canEditInventory(target.id))throw new Error('Selecciona otra sucursal que puedas editar.');
        result=await supabase.rpc('create_stock_transfer_request',{p_from_branch:item.branchId,p_to_branch:target.id,p_variant:item.variantId,p_quantity:qty,p_note:note,p_from_location:movement.fromLocation,p_to_location:movement.toLocation});
      }else{
        const kind={entrada:'receipt',consumo:'consumption',merma:'waste',venta:'consumption'}[movement.type]||'consumption';
        result=await supabase.rpc('record_inventory_movement',{p_variant_id:item.variantId,p_branch_id:item.branchId,p_movement_type:kind,p_quantity:qty,p_reason:note,p_location_code:item.location||'MAIN',p_reference_type:movement.reference?'document':null});
      }
      if(result?.error)throw result.error;
      let countMetadataWarning='';
      if(movement.type==='ajuste'&&item.openingBalanceIntentional){
        const currentAttributes=item.variantAttributes&&typeof item.variantAttributes==='object'?item.variantAttributes:{};
        const confirmedAt=new Date().toISOString();
        const confirmedAttributes={...withoutOpeningBalanceMarkers(currentAttributes),source_status:'count_confirmed',source_status_origin:currentAttributes.source_status_origin||currentAttributes.source_status||'count_pending',stock_count_required:false,physical_count_confirmed_at:confirmedAt,physical_count_confirmed_by:user.id};
        const {error:metadataError}=await supabase.from('inventory_variants').update({attributes:confirmedAttributes}).eq('id',item.variantId).eq('organization_id',organizationId);
        if(metadataError)countMetadataWarning=` El saldo se actualizó, pero no se pudieron quitar las marcas provisionales: ${metadataError.message}`;
      }
      await refreshRemote();flash(movement.type==='transferencia'?`Solicitud ${result.data?.transfer_code||'de traspaso'} enviada a ${movement.toBranch}. El saldo cambiará al despachar y recibir en Flujos → Transferencias.`:movement.type==='ajuste'?`Conteo físico guardado en la bitácora.${countMetadataWarning}`:'Movimiento guardado en el inventario compartido.');setMovement(null);
    }catch(error){flash(`No se pudo guardar el movimiento: ${error.message}`);}finally{movementSaveLock.current=false;setTransferBusy(false);}
  };
  const closeGuidedCount=async(sessionId,statusNote='Conteo guiado cerrado')=>{
    if(!supabase)return;
    const {data:result,error}=await supabase.rpc('complete_inventory_count_session',{p_session_id:sessionId});
    if(error)throw error;
    await refreshRemote();setCountSession(null);
    flash(`${statusNote}. ${Number(result?.pending||0)} artículo(s) siguen pendientes; ${Number(result?.skipped||0)} fueron omitidos.`);
  };
  const startGuidedCount=async()=>{
    if(!canManageInventory){flash('Tu perfil no puede confirmar conteos físicos.');return;}
    if(branch==='Todas'){flash('Selecciona una sucursal para abrir una sesión de conteo.');return;}
      if(!countQueue.length){flash('No hay variantes asignadas a sucursal para contar con los filtros actuales.');return;}
    setCountBusy(true);
    try{
      const selected=countQueue.filter(item=>item.branch===branch&&item.branchId);
      if(!selected.length)throw new Error('No hay artículos asignados a esa sucursal dentro de los filtros actuales.');
      const {data:result,error}=await supabase.rpc('begin_inventory_count_session',{p_branch_id:selected[0]?.branchId,p_lines:selected.map(item=>({variant_id:item.variantId,location_code:item.location||'MAIN'})),p_idempotency_key:uid(),p_note:`Conteo guiado · área: ${area}`});
      if(error)throw error;
      const lines=result?.lines||[];
      const sessionItems=lines.map(line=>items.find(item=>item.variantId===line.variant_id&&item.branchId===line.branch_id&&item.location===(line.location_code||'MAIN')));
      if(!lines.length||sessionItems.some(item=>!item))throw new Error('No se pudieron relacionar todos los artículos de la sesión con el inventario cargado.');
      if(result.reused&&result.scope_matches===false){
        const preview=sessionItems.slice(0,3).map(item=>`${item.name}${item.variant?` · ${item.variant}`:''}`).join(', ');
        const accepted=await confirm({eyebrow:'CONTEO ABIERTO EN ESTA SUCURSAL',title:'La sesión abierta tiene otro alcance',description:'Ya tienes un conteo en curso, pero la selección actual es distinta. Puedes reanudar la sesión existente o volver y terminar/cerrar ese conteo antes de iniciar otro.',tone:'warning',confirmLabel:'Reanudar sesión existente',cancelLabel:'Volver a la selección',summaryItems:[{label:'Selección actual',value:`${selected.length} artículo(s) · ${area}`},{label:'Sesión abierta',value:`${lines.length} artículo(s)${preview?` · ${preview}${lines.length>3?'…':''}`:''}`}],consequences:['Se conservarán las líneas y el avance ya registrados.','No se agregarán los artículos de la selección actual a esta sesión.']});
        if(!accepted){flash('La sesión abierta se conservó. Reanúdala desde su alcance original o ciérrala antes de iniciar otro conteo.');return;}
      }
      const pendingIndex=lines.findIndex(line=>line.status==='pending');
      if(pendingIndex<0){await closeGuidedCount(result.session_id,'Sesión reanudada y cerrada');return;}
      setCountSession({sessionId:result.session_id,ids:sessionItems.map(item=>item.id),itemSnapshots:sessionItems,lineIds:lines.map(line=>line.id),statuses:lines.map(line=>line.status),expected:lines.map(line=>line.expected_quantity===null?null:Number(line.expected_quantity)),index:pendingIndex,skipped:lines.filter(line=>line.status==='skipped').length,quantity:'',reason:''});
      flash(result.reused?'Se reanudó tu sesión de conteo abierta.':'Sesión de conteo iniciada. Cada conteo se aplica de inmediato y queda en auditoría.');
    }catch(error){flash(`No se pudo iniciar el conteo: ${error.message}`);}finally{setCountBusy(false);}
  };
  const cancelGuidedCount=async()=>{
    if(!countSession||!countItem?.branchId||!canEditInventory(countItem.branchId)||!supabase)return;
    setCountBusy(true);
    try{const {error}=await supabase.rpc('cancel_inventory_count_session',{p_session_id:countSession.sessionId,p_note:'Recorrido cerrado por el responsable'});if(error)throw error;setCountSession(null);await refreshRemote();flash('Recorrido cerrado. Los conteos ya guardados permanecen en la bitácora.');}
    catch(error){flash(`No se pudo cerrar el recorrido: ${error.message}`);}finally{setCountBusy(false);}
  };
  const advanceGuidedCount=async()=>{
    if(!countSession||!countItem?.branchId||!canEditInventory(countItem.branchId)||!supabase)return;
    setCountBusy(true);
    try{
      const {error}=await supabase.rpc('skip_inventory_count_session_line',{p_session_id:countSession.sessionId,p_line_id:countSession.lineIds[countSession.index],p_note:countSession.reason||'Omitido durante el recorrido'});
      if(error)throw error;
      const statuses=[...countSession.statuses];statuses[countSession.index]='skipped';
      const nextIndex=statuses.findIndex((status,index)=>index>countSession.index&&status==='pending');
      if(nextIndex<0)await closeGuidedCount(countSession.sessionId,'Recorrido terminado');
      else setCountSession({...countSession,statuses,index:nextIndex,skipped:countSession.skipped+1,quantity:'',reason:''});
    }catch(error){flash(`No se pudo omitir el artículo: ${error.message}`);}finally{setCountBusy(false);}
  };
  const saveGuidedCount=async(event)=>{
    event.preventDefault();if(!countSession||!countItem?.branchId||!canEditInventory(countItem.branchId)||!supabase)return;
    const quantity=Number(countSession.quantity);if(!Number.isFinite(quantity)||quantity<0){flash('Ingresa una cantidad válida.');return;}
    if(inventoryUnitIsDiscrete(countItem.unit)&&!Number.isSafeInteger(quantity)){flash('El conteo de artículos por unidad debe ser un número entero.');return;}
    const reason=countSession.reason.trim();const requiresReason=countDelta!==null&&countDelta!==0;
    if(requiresReason&&reason.length<8){flash('Explica la diferencia con al menos 8 caracteres.');return;}
    if(countMovementContext.status==='loading'){flash('Espera a que termine la consulta de movimientos antes de guardar el conteo.');return;}
    const hasLaterMovements=countMovementContext.total>0;
    const changesStock=countDelta===null||countDelta!==0||hasLaterMovements||countMovementContext.status==='error';
    setCountBusy(true);
    try{
      if(changesStock){
        const movementSummary=countMovementContext.status==='loading'?'Consulta en curso':countMovementContext.status==='error'?'No se pudo consultar':`${countMovementContext.total} movimiento(s)`;
        const accepted=await confirm({
          eyebrow:'APLICACIÓN DE CONTEO FÍSICO',
          title:countItem.openingBalanceIntentional?'¿Confirmar el primer conteo físico real?':countDelta===null?'¿Establecer el primer saldo físico?':hasLaterMovements&&countDelta===0?'¿Actualizar el saldo después de los movimientos?':countMovementContext.status==='error'&&countDelta===0?'¿Aplicar el conteo sin verificar la bitácora?':'¿Aplicar esta diferencia al inventario?',
          description:countItem.openingBalanceIntentional?`El saldo inicial de ${countSession.expected[countSession.index]??countItem.quantity} ${countItem.unit} era provisional, no un conteo físico. Al confirmar, la cantidad observada quedará como saldo físico actual.`:countDelta===null?'Esta ubicación no tenía un saldo registrado. Al confirmar, la cantidad observada quedará como existencia física actual.':hasLaterMovements&&countDelta===0?'La cantidad coincide con el saldo al abrir, pero existen movimientos posteriores. El saldo se actualizará al valor físico observado y quedará auditado.':countMovementContext.status==='error'&&countDelta===0?'No se pudo consultar si hubo movimientos desde la apertura. El saldo actual podría ser distinto; confirma solo si verificaste la cantidad física actual.':'Al confirmar, el saldo de esta ubicación se actualizará a la cantidad observada y la diferencia quedará en la bitácora.',
          tone:'warning',
          confirmLabel:'Aplicar conteo',
          cancelLabel:'Revisar conteo',
          summaryItems:[
            {label:'Artículo',value:`${countItem.name}${countItem.variant?` · ${countItem.variant}`:''}`},
            {label:'Sucursal y ubicación',value:`${countItem.branch} · ${countItem.location||'MAIN'}`},
            {label:countItem.openingBalanceIntentional?'Saldo provisional al abrir (no físico)':'Saldo al abrir',value:countSession.expected[countSession.index]===null?'Sin saldo registrado':`${countSession.expected[countSession.index]} ${countItem.unit}`},
            {label:'Cantidad observada',value:`${quantity} ${countItem.unit}`},
            {label:'Movimientos desde apertura',value:movementSummary}
          ],
          consequences:['Verifica que la cantidad corresponda al conteo físico actual.','Considera los movimientos posteriores a la apertura antes de aplicar el saldo observado.']
        });
        if(!accepted)return;
      }
      const note=countItem.openingBalanceIntentional?`Primer conteo físico; saldo inicial provisional ${countSession.expected[countSession.index]??countItem.quantity} ${countItem.unit} no era conteo.${reason?` Nota: ${reason}`:''}`:reason||'Conteo físico inicial';
      const {error}=await supabase.rpc('record_inventory_count_session_line',{p_session_id:countSession.sessionId,p_line_id:countSession.lineIds[countSession.index],p_counted_quantity:quantity,p_note:note});
      if(error)throw error;
      const currentAttributes=countItem.variantAttributes&&typeof countItem.variantAttributes==='object'?countItem.variantAttributes:{};
      const confirmedAt=new Date().toISOString();
      const confirmedAttributes={...withoutOpeningBalanceMarkers(currentAttributes),source_status:'count_confirmed',source_status_origin:currentAttributes.source_status||'count_pending',stock_count_required:false,physical_count_confirmed_at:confirmedAt,physical_count_confirmed_by:user.id};
      const {error:countMetadataError}=await supabase.from('inventory_variants').update({attributes:confirmedAttributes}).eq('id',countItem.variantId).eq('organization_id',organizationId);
      const statuses=[...countSession.statuses];statuses[countSession.index]='counted';
      const nextIndex=statuses.findIndex((status,index)=>index>countSession.index&&status==='pending');
      const metadataWarning=countMetadataError?` La cantidad quedó auditada, pero no se actualizaron las marcas del artículo: ${countMetadataError.message}`:'';
      if(nextIndex<0){await refreshRemote();setCountSession(null);flash(`Conteo de ${countItem.name} guardado con auditoría. Sesión completada.${metadataWarning}`);}
      else{setCountSession({...countSession,statuses,index:nextIndex,quantity:'',reason:''});flash(`Conteo de ${countItem.name} guardado con auditoría.${metadataWarning}`);}
    }catch(error){flash(`No se pudo guardar el conteo: ${error.message}`);}finally{setCountBusy(false);}
  };
  const duplicateItem = async (item: any) => {
    if (!canManageSharedInventory || !supabase || !item.remoteItemId || duplicateLock.current || duplicateBusy) return;
    duplicateLock.current = true;
    setDuplicateBusy(true);
    try {
      const originBranchName = item.branch || (item.branchId ? (data.branches || []).find((b: any) => b.id === item.branchId)?.name : null) || getDefaultBranchName(inventoryBrandScope, branch, branches);
      const branchRow = (data.branches || []).find((b: any) => b.name === originBranchName) || (data.branches || []).find((b: any) => b.id === item.branchId) || (data.branches || [])[0];
      const targetBranchId = item.branchId || branchRow?.id;
      const targetBranchName = branchRow?.name || originBranchName;
      const copiedIdentityConflicts=(items.filter((candidate:any)=>candidate.remoteItemId===item.remoteItemId&&candidate.branchId===targetBranchId)
        .map((candidate:any)=>findInventoryIdentityConflicts(items,{name:`${candidate.name} (copia)`,variant:candidate.variant,branchId:targetBranchId,branch:targetBranchName})))
        .find((conflicts:any)=>conflicts.nameVariantMatches.length>0);
      if(copiedIdentityConflicts){const existing=copiedIdentityConflicts.nameVariantMatches[0];flash(`Ya existe “${existing.name}${existing.variant?` · ${existing.variant}`:''}” en ${targetBranchName}. Se abrió la ficha existente; no se creó otra copia.`);openMetadataEditor(existing);return;}
      const targetBrandScope = item.brandScope || (targetBranchName.toLowerCase().includes('giga') ? 'giga' : 'visual');

      const accepted = await confirm({
        eyebrow: 'CATÁLOGO DE INVENTARIO',
        title: `¿Crear una copia de ${item.name}?`,
        description: `La copia se creará en la sucursal “${targetBranchName}” con un nuevo código y requerirá un conteo físico antes de habilitar su stock.`,
        tone: 'info',
        confirmLabel: 'Crear copia',
        cancelLabel: 'Cancelar',
        summaryItems: [
          { label: 'Artículo origen', value: item.name },
          { label: 'Sucursal asignada', value: targetBranchName },
          { label: 'Código actual', value: item.sku || '—' }
        ],
        consequences: [
          `La copia quedará asignada a la sucursal ${targetBranchName}.`,
          'La nueva ficha quedará sin existencias ni movimientos heredados.',
          'El conteo físico quedará marcado como pendiente.'
        ]
      });
      if (!accepted) return;

      const { data: dupData, error } = await supabase.rpc('duplicate_visualcorp_inventory_item', { p_item_id: item.remoteItemId });
      if (error) {
        flash(`No se pudo duplicar el artículo: ${error.message}`);
        return;
      }

      if (dupData?.item_id) {
        if (item.inventoryGroupId) {
          await supabase.from('inventory_items').update({ inventory_group_id: item.inventoryGroupId }).eq('id', dupData.item_id).eq('organization_id', organizationId);
        }
        if (targetBranchId) {
          await supabase.from('inventory_items').update({
            custom_fields: {
              ...(item.customFields || {}),
              initial_branch_id: targetBranchId,
              brand_scope: targetBrandScope,
              source_status: 'count_pending',
              stock_count_required: true,
              duplicated_from: item.remoteItemId,
            }
          }).eq('id', dupData.item_id).eq('organization_id', organizationId);

          const { data: newVariants } = await supabase.from('inventory_variants')
            .select('id, attributes')
            .eq('item_id', dupData.item_id)
            .eq('organization_id', organizationId);
          if (newVariants && newVariants.length) {
            for (const nv of newVariants) {
              await supabase.from('inventory_variants').update({
                attributes: {
                  ...(nv.attributes || {}),
                  initial_branch_id: targetBranchId,
                  branch_id: targetBranchId,
                  source_status: 'count_pending',
                  stock_count_required: true,
                }
              }).eq('id', nv.id).eq('organization_id', organizationId);
            }
          }
        }
      }

      await refreshRemote();
      flash(`Copia creada como ${dupData?.sku || 'nuevo artículo'} en ${targetBranchName}; conserva su sucursal y colección.`);
    } catch (error: any) {
      flash(`No se pudo duplicar el artículo: ${error?.message || 'error desconocido'}`);
    } finally {
      duplicateLock.current = false;
      setDuplicateBusy(false);
    }
  };
  const removeItem=async(item,confirmed=false)=>{if(!canArchiveInventory||!supabase||!organizationId||!item.remoteItemId)return;if(item.customFields?.inventory_model==='roll'){flash('Los artículos con rollos activos se administran desde Libro de rollos para conservar su trazabilidad.');return;}if(!confirmed){const accepted=await confirm({eyebrow:'CATÁLOGO DE INVENTARIO',title:`¿Eliminar ${item.name} del catálogo activo?`,description:'El artículo dejará de aparecer como activo en las vistas operativas.',tone:'danger',destructive:true,confirmLabel:'Eliminar del catálogo',cancelLabel:'Conservar activo',summaryItems:[{label:'Artículo',value:item.name},{label:'Código',value:item.sku||item.id||'—'}],consequences:['Se conserva íntegro el historial de stock, conteos y movimientos.','No se alteran registros de ventas ni recepciones históricas.']});if(!accepted)return;}const {error}=await supabase.from('inventory_items').update({active:false}).eq('id',item.remoteItemId).eq('organization_id',organizationId).select('id').single();if(error){flash(`No se pudo eliminar el artículo: ${error.message}`);return;}if(metadataEdit?.remoteItemId===item.remoteItemId)setMetadataEdit(null);await refreshRemote();flash('Artículo eliminado del catálogo activo; se conservó el historial.');};
  const removeItems=async(selected)=>{if(!canArchiveInventory||!supabase||!organizationId||!selected.length)return;const protectedRolls=selected.filter((item)=>item.customFields?.inventory_model==='roll').length;const ids=[...new Set(selected.filter((item)=>item.customFields?.inventory_model!=='roll').map((item)=>item.remoteItemId).filter(Boolean))];if(!ids.length){flash('Los artículos de rollos se administran desde Libro de rollos para conservar su trazabilidad.');return;}const {data:archived,error}=await supabase.from('inventory_items').update({active:false}).eq('organization_id',organizationId).in('id',ids).select('id');if(error){flash(`No se pudieron eliminar los artículos: ${error.message}`);return;}await refreshRemote();flash(`${archived?.length||0} artículo(s) eliminados del catálogo activo; se conservó su historial.${protectedRolls?` ${protectedRolls} artículo(s) de rollos permanecen activos en Libro de rollos.`:''}`);};
  const saveCost=async(e)=>{
    e.preventDefault();
    if(!costEdit||!canEditCosts||!canViewCost(costEdit.branchId)||!supabase||!organizationId||!user||costSaveLock.current)return;
    const cost=Number(costEdit?.unitCost);
    if(!costEdit||!Number.isFinite(cost)||cost<0)return;
    costSaveLock.current=true;setCostBusy(true);
    try{
      const {error}=await supabase.from('inventory_item_costs').upsert({organization_id:organizationId,variant_id:costEdit.variantId,unit_cost:cost,supplier_name:costEdit.supplierName.trim()||null,updated_by:user.id},{onConflict:'organization_id,variant_id'});
      if(error){flash(`No se pudo guardar el costo: ${error.message}`);return;}
      await refreshRemote();setCostEdit(null);flash('Costo guardado. Solo los perfiles autorizados pueden verlo.');
    }catch(error:any){flash(`No se pudo guardar el costo: ${error?.message||'error desconocido'}`);}
    finally{costSaveLock.current=false;setCostBusy(false);}
  };
  const prepareCatalogLink=(product:any)=>{
    if(!canEditLink(catalogLinkBranchId))return;
    if(classifyCatalogInventoryProduct(product)!=='quantity'){flash('Solo productos clasificados como físicos por unidad usan este vínculo. Los servicios y productos por m² siguen su flujo separado.');return;}
    setLinkDraft(current=>({...current,catalogProductId:product.id,branch:catalogLinkBranch,location:'MAIN',variantId:''}));
    const form=document.getElementById('inventory-catalog-link-form');
    const reduceMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    form?.scrollIntoView({behavior:reduceMotion?'auto':'smooth',block:'center'});
    form?.querySelector<HTMLSelectElement>('select')?.focus();
  };
  const prepareCatalogVariantSetup=(row:any)=>{
    if(!canManageSharedInventory||!canEditLink(catalogLinkBranchId))return;
    if(row?.kind!=='quantity'){flash('Solo productos físicos por unidad pueden tener variantes con stock directo.');return;}
    const linkedStocks=(row.stocks||[]).filter(({stock}:any)=>stock?.remoteItemId&&stock.branchId===catalogLinkBranchId&&inventoryUnitMatchesCatalogSalesUnit(stock.unit));
    const linkedGeneralStock=linkedStocks.find(({stock}:any)=>String(stock.variant||'').trim().toLocaleLowerCase('es')==='general')?.stock;
    const linkedStock=linkedGeneralStock||linkedStocks[0]?.stock;
    if(!linkedStock){flash('Vincula primero una variante física activa en MAIN. Después podrás agregar tallas, colores u otros atributos a esa ficha de inventario.');return;}
    const generalStock=linkedStocks.find(({stock}:any)=>stock.remoteItemId===linkedStock.remoteItemId&&String(stock.variant||'').trim().toLocaleLowerCase('es')==='general')?.stock;
    setCatalogVariantSetupTarget({product:row.product,itemId:linkedStock.remoteItemId,itemName:linkedStock.name,itemSku:linkedStock.sku,branchId:catalogLinkBranchId,branchName:catalogLinkBranch,generalStock:generalStock?{quantity:Number(generalStock.quantity||0),unit:generalStock.unit||'unidad',provisional:Boolean(generalStock.openingBalanceIntentional)}:null});
    setCatalogVariantSetupDraft({label:'',sku:'',size:'',color:'',finish:'',material:'',capacity:'',model:'',otherAttributes:'{}'});
  };
  const saveCatalogVariantSetup=async(event:React.FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    if(catalogVariantSetupBusy||!catalogVariantSetupTarget)return;
    if(!canManageSharedInventory||!canEditLink(catalogVariantSetupTarget.branchId)||!supabase||!organizationId||!user){flash('Tu perfil no puede agregar variantes al inventario.');return;}
    const target=catalogVariantSetupTarget;
    const otherText=catalogVariantSetupDraft.otherAttributes.trim()||'{}';
    let otherAttributes:any;
    try{otherAttributes=JSON.parse(otherText);}catch{flash('Los otros atributos deben tener formato JSON válido.');return;}
    if(!otherAttributes||typeof otherAttributes!=='object'||Array.isArray(otherAttributes)){flash('Los otros atributos deben ser un objeto JSON, por ejemplo {"largo":"estándar"}.');return;}
    const otherEntries=Object.entries(otherAttributes);
    if(otherEntries.some(([,value])=>value===null||(typeof value!=='string'&&typeof value!=='number'&&typeof value!=='boolean')||(typeof value==='number'&&!Number.isFinite(value)))){flash('Usa valores simples en “otros atributos”: texto, número o verdadero/falso. Para listas, agrega cada opción como una variante separada.');return;}
    const normalizedOtherAttributes=Object.fromEntries(otherEntries.filter(([,value])=>typeof value!=='string'||value.trim()!=='').map(([key,value])=>[key,typeof value==='string'?value.trim():value]));
    const details={talla:catalogVariantSetupDraft.size.trim(),color:catalogVariantSetupDraft.color.trim(),acabado:catalogVariantSetupDraft.finish.trim(),material:catalogVariantSetupDraft.material.trim(),capacidad:catalogVariantSetupDraft.capacity.trim(),modelo:catalogVariantSetupDraft.model.trim()};
    const filledDetails=Object.fromEntries(Object.entries(details).filter(([,value])=>Boolean(value)));
    const reservedKeys=new Set(['initial_branch_id','source_status','source_status_origin','stock_count_required','condition_status','physical_count_confirmed_at','physical_count_confirmed_by','__proto__','constructor','prototype',...Object.keys(details)].map(key=>key.toLocaleLowerCase('es')));
    if(Object.keys(otherAttributes).some(key=>!key.trim()||key.length>80||reservedKeys.has(key.toLocaleLowerCase('es')))){flash('Quita de “otros atributos” las claves ya reservadas para talla, color, acabado, material, capacidad, modelo o conteo; usa nombres cortos y únicos.');return;}
    const optionAttributes={...filledDetails,...normalizedOtherAttributes};
    const label=catalogVariantSetupDraft.label.trim()||Object.entries(optionAttributes).map(([key,value])=>`${key}: ${typeof value==='object'?JSON.stringify(value):String(value)}`).join(' · ');
    if(!label){flash('Escribe un nombre de variante o al menos un atributo como talla, color, acabado o modelo.');return;}
    const identityConflicts=findInventoryIdentityConflicts(items,{name:target.itemName,variant:label,sku:catalogVariantSetupSku,branchId:target.branchId});
    if(identityConflicts.skuMatches.length||identityConflicts.nameVariantMatches.length){flash(inventoryIdentityConflictMessage(identityConflicts,{name:target.itemName,variant:label,sku:catalogVariantSetupSku}));return;}
    setCatalogVariantSetupBusy(true);
    try{
      const [{data:item,error:itemError},{data:branchRow,error:branchError},{data:existingVariants,error:variantsError}]=await Promise.all([
        supabase.from('inventory_items').select('id,sku,name,base_unit,custom_fields,active').eq('organization_id',organizationId).eq('id',target.itemId).maybeSingle(),
        supabase.from('branches').select('id,name,active').eq('organization_id',organizationId).eq('id',target.branchId).maybeSingle(),
        supabase.from('inventory_variants').select('id,sku,label,attributes').eq('organization_id',organizationId).eq('item_id',target.itemId).eq('active',true),
      ]);
      if(itemError)throw itemError;if(branchError)throw branchError;if(variantsError)throw variantsError;
      if(!item?.active)throw new Error('La ficha de inventario ya no está activa. Actualiza y revisa el producto.');
      if(!branchRow?.active)throw new Error('La sucursal seleccionada ya no está activa. Actualiza y vuelve a intentarlo.');
      if(!inventoryUnitMatchesCatalogSalesUnit(item.base_unit))throw new Error(`La ficha usa “${item.base_unit||'unidad no identificada'}”; las variantes del catálogo se cuentan por unidad/pieza.`);
      const optionKeys=Object.keys(optionAttributes).sort();
      const normalizedOptions=JSON.stringify(optionKeys.map(key=>[key,(typeof optionAttributes[key]==='object'?JSON.stringify(optionAttributes[key]):String(optionAttributes[key])).trim().toLocaleLowerCase('es')]));
      const duplicateOptions=(existingVariants||[]).some((variant:any)=>{
        const attrs=variant.attributes&&typeof variant.attributes==='object'&&!Array.isArray(variant.attributes)?variant.attributes:{};
        const current=JSON.stringify(optionKeys.map(key=>[key,(typeof attrs[key]==='object'?JSON.stringify(attrs[key]):String(attrs[key]??'')).trim().toLocaleLowerCase('es')]));
        return optionKeys.length>0&&current===normalizedOptions&&optionKeys.every(key=>attrs[key]!==undefined&&attrs[key]!==null&&attrs[key]!=='');
      });
      if(duplicateOptions)throw new Error('Ya existe una variante con esos mismos atributos. Busca y vincula la ficha existente en lugar de duplicar su stock.');
      let sku=catalogVariantSetupDraft.sku.trim();
      if(!sku){
        const base=String(item.sku||'VC-INV').trim();
        const {data:skuRows,error:skuRowsError}=await supabase.from('inventory_variants').select('sku').eq('organization_id',organizationId).like('sku',`${base}-%`);
        if(skuRowsError)throw skuRowsError;
        const used=new Set([...items.flatMap((stock:any)=>[stock.sku,stock.variantSku]),...(skuRows||[]).map((variant:any)=>variant.sku)].map(normalizeInventorySku).filter(Boolean));
        for(let sequence=1;sequence<=9999;sequence++){
          const candidate=`${base}-${String(sequence).padStart(2,'0')}`;
          if(!used.has(normalizeInventorySku(candidate))){sku=candidate;break;}
        }
      }
      if(!sku)throw new Error('No se pudo generar un SKU libre para la variante. Escribe un código manual.');
      const resolvedIdentityConflicts=findInventoryIdentityConflicts(items,{name:target.itemName,variant:label,sku,branchId:target.branchId});
      if(resolvedIdentityConflicts.skuMatches.length||resolvedIdentityConflicts.nameVariantMatches.length)throw new Error(inventoryIdentityConflictMessage(resolvedIdentityConflicts,{name:target.itemName,variant:label,sku}));
      const [{data:itemSkuMatch,error:itemSkuMatchError},{data:skuMatch,error:skuMatchError}]=await Promise.all([
        supabase.from('inventory_items').select('id').eq('organization_id',organizationId).eq('sku',sku).maybeSingle(),
        supabase.from('inventory_variants').select('id').eq('organization_id',organizationId).eq('sku',sku).maybeSingle(),
      ]);
      if(itemSkuMatchError)throw itemSkuMatchError;if(skuMatchError)throw skuMatchError;
      if(itemSkuMatch||skuMatch)throw new Error(`El SKU “${sku}” ya está en uso. Elige otro código.`);
      const attributes={...optionAttributes,initial_branch_id:branchRow.id,source_status:'count_pending',stock_count_required:true,condition_status:'Sin revisar'};
      const {data:created,error:createError}=await supabase.from('inventory_variants').insert({organization_id:organizationId,item_id:item.id,sku,label,attributes,active:true}).select('id,sku,label').single();
      if(createError)throw createError;
      if(!created)throw new Error('No se confirmó la creación de la variante.');
      const {data:existingLink,error:existingLinkError}=await supabase.from('catalog_inventory_links').select('id,active').eq('organization_id',organizationId).eq('catalog_product_id',target.product.id).eq('inventory_variant_id',created.id).eq('branch_id',branchRow.id).maybeSingle();
      if(existingLinkError)throw existingLinkError;
      const linkPayload={organization_id:organizationId,catalog_product_id:target.product.id,inventory_variant_id:created.id,branch_id:branchRow.id,location_code:'MAIN',active:true,created_by:user.id};
      const {error:linkError}=existingLink
        ? await supabase.from('catalog_inventory_links').update({...linkPayload,updated_at:new Date().toISOString()}).eq('id',existingLink.id).eq('organization_id',organizationId)
        : await supabase.from('catalog_inventory_links').insert(linkPayload);
      if(linkError){await refreshRemote();setCatalogVariantSetupTarget(null);flash(`La variante ${created.sku} se creó, pero no se pudo vincular al catálogo: ${linkError.message}. La ficha queda pendiente y puedes vincularla desde la lista.`);return;}
      const {data:linkRows,error:linkReadError}=await supabase.from('catalog_inventory_links').select('id,catalog_product_id,inventory_variant_id,branch_id,location_code,active').eq('organization_id',organizationId).order('created_at');
      if(linkReadError)throw new Error(`La variante quedó creada y vinculada, pero no se pudo refrescar la lista: ${linkReadError.message}.`);
      setCatalogLinks(linkRows||[]);
      setCatalogVariantSetupTarget(null);
      await refreshRemote();
      flash(`${target.product.name} · ${label} agregado a ${target.itemName}. El conteo queda pendiente hasta registrar la cantidad física.`);
    }catch(error:any){flash(`No se pudo agregar la variante: ${error?.message||'error desconocido'}`);}
    finally{setCatalogVariantSetupBusy(false);}
  };
  const prepareCatalogStockCreate=(product:any)=>{
    if(!canEditLink(catalogLinkBranchId))return;
    if(classifyCatalogInventoryProduct(product)!=='quantity'){flash('Solo productos clasificados como físicos por unidad se crean desde este conteo. Revisa servicios y productos por m² en sus flujos separados.');return;}
    const targetBranch=catalogLinkBranch;
    const location='MAIN';
    pendingItemCreation.current=null;
    setCatalogStockCreateProduct(product);
    setActiveSection('catalog');
    setDraft({...blankItem,name:product.name,variant:'General',category:product.family&&product.family!=='General'?product.family:'',branch:targetBranch,location,unit:'unidad',notes:`Catálogo ${product.sku||product.id}. Saldo inicial intencional autorizado; no equivale a un conteo físico.`});
    setSpecificationDraft({});
    setShowForm(true);
  };
  const saveCatalogLink=async(e)=>{
    e.preventDefault();
    if(catalogLinkLock.current||catalogLinkBusy||!canManageLinks||!linkDraft.catalogProductId||!linkDraft.variantId||!supabase||!organizationId||!user)return;
    const product=(data.catalog||[]).find((row:any)=>row.id===linkDraft.catalogProductId);
    if(!product||classifyCatalogInventoryProduct(product)!=='quantity'){flash('Selecciona un producto clasificado como físico por unidad. Los servicios, productos por m² y tipos no confirmados no se pueden vincular aquí.');return;}
    const location=linkDraft.location.trim()||'MAIN';
    if(location!=='MAIN'){flash('Por ahora, los vínculos nuevos usan MAIN. La edición y devolución de ventas todavía revierten existencias a esa ubicación.');return;}
    const inventoryRow=items.find((item)=>item.variantId===linkDraft.variantId&&item.branch===linkDraft.branch&&item.location===location&&!item.archived&&inventoryUnitMatchesCatalogSalesUnit(item.unit));
    if(!inventoryRow?.branchId||!canEditLink(inventoryRow.branchId)){flash('Selecciona una variante física activa con unidad individual (unidad/pieza), en la sucursal y ubicación elegidas.');return;}
    if(catalogLinks.some((link:any)=>link.active&&link.catalog_product_id===linkDraft.catalogProductId&&link.inventory_variant_id===linkDraft.variantId&&link.branch_id===inventoryRow.branchId)){flash('Ese producto ya tiene un vínculo activo con esta variante y sucursal. La ubicación no permite crear un segundo vínculo; revisa el existente.');return;}
    catalogLinkLock.current=true;setCatalogLinkBusy(true);
    try{
      const {data:existingLink,error:existingLinkError}=await supabase.from('catalog_inventory_links').select('id,active').eq('organization_id',organizationId).eq('catalog_product_id',linkDraft.catalogProductId).eq('inventory_variant_id',linkDraft.variantId).eq('branch_id',inventoryRow.branchId).maybeSingle();
      if(existingLinkError){flash(`No se pudo comprobar el vínculo previo: ${existingLinkError.message}`);return;}
      if(existingLink?.active){flash('Esta variante ya está vinculada a este producto y sucursal. Elige otra variante o revisa el vínculo existente.');return;}
      const linkPayload={organization_id:organizationId,catalog_product_id:linkDraft.catalogProductId,inventory_variant_id:linkDraft.variantId,branch_id:inventoryRow.branchId,location_code:location,active:true,created_by:user.id};
      const {error}=existingLink
        ? await supabase.from('catalog_inventory_links').update({...linkPayload,updated_at:new Date().toISOString()}).eq('id',existingLink.id).eq('organization_id',organizationId)
        : await supabase.from('catalog_inventory_links').insert(linkPayload);
      if(error){flash(`No se pudo vincular el producto: ${error.message}`);return;}
      const {data:rows,error:readError}=await supabase.from('catalog_inventory_links').select('id,catalog_product_id,inventory_variant_id,branch_id,location_code,active').eq('organization_id',organizationId).order('created_at');
      if(readError){flash(`El vínculo se guardó, pero no se pudo refrescar la lista: ${readError.message}`);return;}
      setCatalogLinks(rows||[]);setLinkDraft({...linkDraft,catalogProductId:'',variantId:''});flash('Vínculo guardado. Solo esta asignación explícita hará que una venta afecte el inventario.');
    }catch(error:any){flash(`No se pudo vincular el producto: ${error?.message||'error desconocido'}`);}
    finally{catalogLinkLock.current=false;setCatalogLinkBusy(false);}
  };
  const saveMaterialRecipe=async(e)=>{
    e.preventDefault();
    if(materialRecipeLock.current||materialRecipeBusy||!canManageLinks||recipeSchemaStatus!=='ready'||!recipeDraft.catalogProductId||!recipeDraft.variantId||!supabase||!organizationId||!user)return;
    const stock=items.find(item=>item.variantId===recipeDraft.variantId&&item.branch===recipeDraft.branch);
    const product=(data.catalog||[]).find(item=>item.id===recipeDraft.catalogProductId);
    const explicit=recipeDraft.mode==='explicit_quantity';
    const rate=explicit?1:Number(recipeDraft.rate);
    const waste=explicit?0:Number(recipeDraft.waste);
    if(!stock||!stock.branchId||!canEditLink(stock.branchId)||(!explicit&&(!Number.isFinite(rate)||rate<=0||!Number.isFinite(waste)||waste<0))){flash('Revisa el material, la sucursal, la cantidad base y el desperdicio.');return;}
    if(recipeDraft.mode==='area_to_linear'&&product?.mode!=='area'){flash('El producto de la receta debe venderse por medidas (m²).');return;}
    if(recipeDraft.mode==='area_to_linear'&&!/^(metro|metros|m|m lineal|metro lineal)$/i.test(stock.unit||'')){flash('El consumo por área requiere que el material esté contado en metros lineales.');return;}
    if(recipeDraft.mode==='area_to_linear'&&!/107|127|310/.test(stock.variant||'')){flash('Elige una variante de rollo con ancho confirmado (107, 127 o 310 cm).');return;}
    if(catalogLinks.some(link=>link.active&&link.catalog_product_id===recipeDraft.catalogProductId&&link.branch_id===stock.branchId&&link.inventory_variant_id===stock.variantId)){flash('Este producto ya descuenta la misma variante por un vínculo directo. Desactiva ese vínculo antes de agregarla también como material.');return;}
    materialRecipeLock.current=true;setMaterialRecipeBusy(true);
    try{
      const {error}=await supabase.from('catalog_material_recipes').upsert({organization_id:organizationId,catalog_product_id:recipeDraft.catalogProductId,inventory_variant_id:recipeDraft.variantId,branch_id:stock.branchId,location_code:recipeDraft.location||'MAIN',calculation_mode:recipeDraft.mode,fulfillment_stage:recipeDraft.stage,quantity_per_basis:rate,waste_percent:waste,active:true,created_by:user.id},{onConflict:'organization_id,catalog_product_id,inventory_variant_id,branch_id'});
      if(error){flash(`No se pudo guardar la receta: ${error.message}`);return;}
      const {data:rows,error:readError}=await supabase.from('catalog_material_recipes').select('id,catalog_product_id,inventory_variant_id,branch_id,location_code,calculation_mode,fulfillment_stage,quantity_per_basis,waste_percent,active').eq('organization_id',organizationId).order('created_at');
      if(readError){flash(`La receta se guardó, pero no se pudo actualizar la lista: ${readError.message}`);return;}
      setMaterialRecipes(rows||[]);setRecipeDraft({...recipeDraft,catalogProductId:'',variantId:'',rate:'1',waste:'0'});
      flash(recipeDraft.stage==='production'?'Receta guardada; el stock se reservará al confirmar y se consumirá al iniciar producción.':'Receta guardada. El consumo se registrará al confirmar la venta.');
    }catch(error:any){flash(`No se pudo guardar la receta: ${error?.message||'error desconocido'}`);}
    finally{materialRecipeLock.current=false;setMaterialRecipeBusy(false);}
  };
  const archiveMaterialRecipe=async(recipe)=>{if(!canEditLink(recipe.branch_id))return;const {error}=await supabase.from('catalog_material_recipes').update({active:false,updated_at:new Date().toISOString()}).eq('id',recipe.id).eq('organization_id',organizationId);if(error){flash(`No se pudo desactivar la receta: ${error.message}`);return;}setMaterialRecipes(rows=>rows.map(row=>row.id===recipe.id?{...row,active:false}:row));flash('Receta desactivada; se conserva el historial de consumos.');};
  const archiveCatalogLink=async(link)=>{if(!canEditLink(link.branch_id))return;const {error}=await supabase.from('catalog_inventory_links').update({active:false,updated_at:new Date().toISOString()}).eq('id',link.id).eq('organization_id',organizationId);if(error){flash(`No se pudo desactivar el vínculo: ${error.message}`);return;}setCatalogLinks((rows)=>rows.map((row)=>row.id===link.id?{...row,active:false}:row));flash('Vínculo desactivado; el historial de ventas se conserva.');};
  const configureRollWidths=async(event)=>{event.preventDefault();if(!canManageSharedInventory||!supabase||!organizationId||!rollWidthDraft.itemId||!rollWidthDraft.widths.length)return;const roll=items.find(item=>item.remoteItemId===rollWidthDraft.itemId);if(!roll)return;setInventorySetupBusy(true);try{const existingSkus=new Set(items.map(item=>item.variantSku));const rows=rollWidthDraft.widths.filter(width=>!existingSkus.has(`${roll.sku}-${width}CM`)).map(width=>({organization_id:organizationId,item_id:roll.remoteItemId,sku:`${roll.sku}-${width}CM`,label:`Ancho ${width} cm · Existencia física por contar`,attributes:{...(roll.variantAttributes||{}),source_status:'count_pending',stock_count_required:true,width_cm:width,width_unit:'cm'},active:true}));if(rows.length){const {error}=await supabase.from('inventory_variants').upsert(rows,{onConflict:'organization_id,sku',ignoreDuplicates:true});if(error)throw error;}await refreshRemote();setRollWidthDraft({itemId:'',widths:[]});flash(rows.length?`Se agregaron ${rows.length} variante(s) de ancho. Registra el conteo físico antes de venderlas.`:'Esas medidas ya estaban configuradas.');}catch(error){flash(`No se pudieron configurar los anchos: ${error.message}`);}finally{setInventorySetupBusy(false);}};
  const prepareGrommetTracking=async()=>{if(!canSetupGrommets||!supabase||!organizationId||!user)return;setInventorySetupBusy(true);try{const [{data:category,error:categoryError},{data:areaRow,error:areaError},{data:branchRow,error:branchError}]=await Promise.all([supabase.from('inventory_categories').select('id').eq('organization_id',organizationId).eq('code','CAT-TRO-ACABADOS').maybeSingle(),supabase.from('areas').select('id').eq('organization_id',organizationId).eq('code','TRO').maybeSingle(),supabase.from('branches').select('id').eq('organization_id',organizationId).eq('code','VIS').eq('active',true).maybeSingle()]);if(categoryError)throw categoryError;if(areaError)throw areaError;if(branchError)throw branchError;if(!category||!areaRow||!branchRow)throw new Error('Falta el área Troquelado, la categoría de acabados o la sucursal Visual Corp.');const specs=[{sku:'VC-INV-ACC-OJAL-PEQ',name:'Ojal pequeño',catalogId:'prod-extras-ojal-peque-o-c-u'},{sku:'VC-INV-ACC-OJAL-GDE',name:'Ojal grande',catalogId:'prod-extras-ojales-grande-c-u'}];for(const spec of specs){let {data:item,error}=await supabase.from('inventory_items').select('id').eq('organization_id',organizationId).eq('sku',spec.sku).maybeSingle();if(error)throw error;if(!item){const result=await supabase.from('inventory_items').insert({organization_id:organizationId,category_id:category.id,area_id:areaRow.id,sku:spec.sku,name:spec.name,description:'Accesorio de confección; conteo físico inicial pendiente.',item_type:'consumible',tags:['ojales','acabados'],reference_image_url:'/inventory/grommets-reference.webp',custom_fields:{source_status:'count_pending',stock_count_required:true,initial_branch_id:branchRow.id,default_location_code:'MAIN'},base_unit:'unidad',minimum_quantity:0,active:true,created_by:user.id}).select('id').single();if(result.error)throw result.error;item=result.data;}let {data:variant,error:variantError}=await supabase.from('inventory_variants').select('id').eq('organization_id',organizationId).eq('sku',`${spec.sku}-01`).maybeSingle();if(variantError)throw variantError;if(!variant){const result=await supabase.from('inventory_variants').insert({organization_id:organizationId,item_id:item.id,sku:`${spec.sku}-01`,label:'Conteo físico pendiente',attributes:{source_status:'count_pending',stock_count_required:true},active:true}).select('id').single();if(result.error)throw result.error;variant=result.data;}const {data:product,error:productError}=await supabase.from('public_quote_catalog_products').select('id').eq('id',spec.catalogId).maybeSingle();if(productError)throw productError;if(!product)throw new Error(`El producto ${spec.name} no está publicado en el catálogo.`);const {error:linkError}=await supabase.from('catalog_inventory_links').upsert({organization_id:organizationId,catalog_product_id:spec.catalogId,inventory_variant_id:variant.id,branch_id:branchRow.id,location_code:'MAIN',active:true,created_by:user.id},{onConflict:'organization_id,catalog_product_id,branch_id,inventory_variant_id'});if(linkError)throw linkError;}await refreshRemote();const {data:links,error:linksError}=await supabase.from('catalog_inventory_links').select('id,catalog_product_id,inventory_variant_id,branch_id,location_code,active').eq('organization_id',organizationId).order('created_at');if(linksError)throw linksError;setCatalogLinks(links||[]);flash('Ojales conectados al POS. Antes de descontar ventas, asigna la sucursal y confirma el conteo físico de cada tamaño.');}catch(error){flash(`No se pudieron preparar los ojales: ${error.message}`);}finally{setInventorySetupBusy(false);}};
  const loadMoreMovements=async(advanceVisible = true)=>{
    if(!supabase||!organizationId||movementPageBusy)return;
    setMovementPageBusy(true);
    try{
      const start=events.length;
      const {data:rows,error}=await supabase.from('inventory_movements').select('id,variant_id,branch_id,location_code,movement_type,quantity_delta,reason,reference_type,reference_id,created_by,created_at').eq('organization_id',organizationId).order('created_at',{ascending:false}).order('id',{ascending:false}).range(start,start+99);
      if(error)throw error;
      if((rows||[]).length<100)setMovementHistoryExhausted(true);
      const labels={receipt:'entrada',consumption:'consumo',return:'devolución',waste:'merma',sale:'venta',adjustment:'ajuste',transfer_out:'transferencia_salida',transfer_in:'recepcion_transferencia'};
      const branchById=new Map((data.branches||[]).map(branch=>[branch.id,branch.name]));
      const loaded=(rows||[]).map(row=>{const item=items.find(candidate=>candidate.variantId===row.variant_id);return {id:row.id,branchId:row.branch_id,itemId:row.variant_id,itemName:item?.name||item?.variantSku||'Artículo',unit:item?.unit||'',quantity:Math.abs(Number(row.quantity_delta)),quantityDelta:Number(row.quantity_delta),type:labels[row.movement_type]||row.movement_type,actor:row.created_by===user?.id?user.email:`Usuario ${row.created_by}`,reason:row.reason,referenceType:row.reference_type||'',reference:row.reference_id||'',branch:branchById.get(row.branch_id)||'',location:row.location_code||'MAIN',createdAt:row.created_at,shortage:0};});
      const known=new Set(events.map(event=>event.id));
      setData(current=>({...current,inventoryMovements:[...(current.inventoryMovements||[]),...loaded.filter(event=>!known.has(event.id))]}));
      if(advanceVisible)setMovementVisibleCount(count=>count+100);
    }catch(error){flash(`No se pudo cargar el historial anterior: ${error.message}`);}finally{setMovementPageBusy(false);}
  };
  const syncInventoryReferenceImages=async()=>{if(!canManageSharedInventory||!supabase||!organizationId)return;const unique=[...new Map<string,any>(items.filter(item=>item.remoteItemId&&item.sku&&!item.referenceImageUrl).map(item=>[item.remoteItemId,item])).values()];if(!unique.length){flash('Todos los artículos cargados ya tienen una imagen de referencia.');return;}setInventorySetupBusy(true);try{let updated=0;for(const item of unique){const path=`/inventory/${item.sku}.webp`;const response=await fetch(path,{method:'HEAD'});if(!response.ok)continue;const {error}=await supabase.from('inventory_items').update({reference_image_url:path,updated_at:new Date().toISOString()}).eq('id',item.remoteItemId).eq('organization_id',organizationId);if(error)throw error;updated++;}await refreshRemote();flash(`Se asignaron ${updated} imágenes de referencia disponibles. Los archivos faltantes quedan sin cambios.`);}catch(error){flash(`No se pudieron sincronizar las imágenes: ${error.message}`);}finally{setInventorySetupBusy(false);}};
  const startScheduledCount=(result:any)=>{
    const lines=result?.lines||[];
    if(lines.some(line=>!line.branch_id||!canEditInventory(line.branch_id)))return;
    const itemSnapshots=lines.map((line:any)=>{
      const existing=items.find(item=>item.variantId===line.variant_id&&item.branchId===line.branch_id&&item.location===(line.location_code||'MAIN'));
      return existing||{id:line.variant_id+':'+line.branch_id+':'+(line.location_code||'MAIN'),variantId:line.variant_id,branchId:line.branch_id,location:line.location_code||'MAIN',name:line.name_snapshot||line.sku_snapshot||'Artículo de inventario',sku:line.sku_snapshot||'',variantSku:line.sku_snapshot||'',unit:line.unit_snapshot||'',quantity:Number(line.expected_quantity||0),branch:(data.branches||[]).find((row:any)=>row.id===line.branch_id)?.name||''};
    });
    if(!result?.session_id||!lines.length){flash('El conteo inició, pero no se pudieron abrir sus líneas. Recarga el inventario e inténtalo de nuevo.');return;}
    const pendingIndex=lines.findIndex((line:any)=>line.status==='pending');
    if(pendingIndex<0){void closeGuidedCount(result.session_id,'Conteo programado reanudado y cerrado');return;}
    setCountSession({sessionId:result.session_id,ids:itemSnapshots.map((item:any)=>item.id),itemSnapshots,lineIds:lines.map((line:any)=>line.id),statuses:lines.map((line:any)=>line.status),expected:lines.map((line:any)=>line.expected_quantity===null?null:Number(line.expected_quantity)),index:pendingIndex,skipped:lines.filter((line:any)=>line.status==='skipped').length,actor:user?.email||'',quantity:'',reason:''});
    setActiveSection('counts');
    const branchName=(data.branches||[]).find((row:any)=>row.id===lines[pendingIndex]?.branch_id)?.name;
    if(branchName)setBranch(branchName);
    flash('Conteo iniciado. La referencia se capturó al iniciar; las existencias solo cambian al guardar cada conteo físico.');
  };
  const activePrimaryGroup: InventoryPrimaryGroupId = INVENTORY_GROUP_FOR_SECTION[activeSection] || 'articles';
  const brandCounts = useMemo(() => {
    const activeItems = items.filter(item => !item.archived);
    return {
      general: new Set(activeItems.map(item => item.remoteItemId || item.sku)).size,
      visual: new Set(activeItems.filter(item => { const b = brandOf(item); return b === 'visual' || b === 'general'; }).map(item => item.remoteItemId || item.sku)).size,
      giga: new Set(activeItems.filter(item => { const b = brandOf(item); return b === 'giga' || b === 'general'; }).map(item => item.remoteItemId || item.sku)).size,
    };
  }, [items]);
  const mainActiveCount = useMemo(
    () => new Set(mainScopedItems.filter(item => !item.archived).map(item => item.remoteItemId || item.sku)).size,
    [mainScopedItems]
  );
  const rigidItemCount = useMemo(
    () => rigidInventoryGroup
      ? new Set(items.filter(item => !item.archived && item.inventoryGroupId === rigidInventoryGroup.id).map(item => item.remoteItemId || item.sku)).size
      : 0,
    [items, rigidInventoryGroup]
  );
  const settingsAttentionCount = Number(pendingImportCount || 0);
  const subTabs: Array<{ id: string; label: string; active: boolean; badge?: number; icon: React.ReactNode; onClick: () => void }> =
    activePrimaryGroup === 'articles' && rigidInventoryGroup
      ? [
          {
            id: 'articles-all',
            label: 'Todos los artículos',
            active: activeSection === 'catalog' && collectionFilter !== rigidInventoryGroup.id,
            icon: <Boxes size={14} />,
            onClick: () => {
              if (collectionFilter === rigidInventoryGroup.id) setCollectionFilter('main');
              setActiveSection('catalog');
            },
          },
          {
            id: 'articles-rigid',
            label: 'Sustratos rígidos',
            active: activeSection === 'catalog' && collectionFilter === rigidInventoryGroup.id,
            badge: rigidItemCount,
            icon: <Layers size={14} />,
            onClick: () => {
              setCollectionFilter(rigidInventoryGroup.id);
              setActiveSection('catalog');
              setBranch('Todas');
              setCategory('Todas');
            },
          },
        ]
      : activePrimaryGroup === 'stock'
      ? [
          { id: 'stock', label: 'Existencias', active: activeSection === 'stock', icon: <PackageCheck size={14} />, onClick: () => setActiveSection('stock') },
          { id: 'replenishment', label: 'Reposición', active: activeSection === 'replenishment', badge: replenishmentAttentionCount || undefined, icon: <ClipboardList size={14} />, onClick: () => setActiveSection('replenishment') },
        ]
      : activePrimaryGroup === 'workshop'
      ? [
          { id: 'live-rolls', label: 'Rollos de impresión', active: activeSection === 'live-rolls', icon: <Disc size={14} />, onClick: () => setActiveSection('live-rolls') },
          { id: 'live-inks', label: 'Tintas en vivo', active: activeSection === 'live-inks', icon: <Droplets size={14} />, onClick: () => setActiveSection('live-inks') },
        ]
      : activePrimaryGroup === 'operations'
      ? [
          { id: 'movements', label: 'Movimientos', active: activeSection === 'movements', icon: <ArrowLeftRight size={14} />, onClick: () => setActiveSection('movements') },
          { id: 'counts', label: 'Conteos', active: activeSection === 'counts', badge: pendingPhysicalCount || undefined, icon: <ClipboardCheck size={14} />, onClick: () => setActiveSection('counts') },
          { id: 'calendar', label: 'Calendario', active: activeSection === 'calendar', icon: <CalendarDays size={14} />, onClick: () => setActiveSection('calendar') },
        ]
      : activePrimaryGroup === 'settings'
      ? [
          { id: 'locations', label: 'Ubicaciones', active: activeSection === 'locations', icon: <MapPin size={14} />, onClick: () => setActiveSection('locations') },
          { id: 'groups', label: 'Colecciones', active: activeSection === 'groups', badge: inventoryGroups.length || undefined, icon: <FolderHeart size={14} />, onClick: () => setActiveSection('groups') },
          { id: 'integrations', label: 'POS y producción', active: activeSection === 'integrations', icon: <Flame size={14} />, onClick: () => setActiveSection('integrations') },
          { id: 'imports', label: 'Importaciones', active: activeSection === 'imports', badge: Number(pendingImportCount || 0) || undefined, icon: <FileSpreadsheet size={14} />, onClick: () => setActiveSection('imports') },
        ]
      : [];
  return <div className="inventory-workspace">
    <InventoryWorkshopHome
      brandScope={inventoryBrandScope}
      brandCounts={brandCounts}
      onBrandScopeChange={(nextScope) => {
        setInventoryBrandScope(nextScope);
        setBranch('Todas');
        setCategory('Todas');
      }}
      canMove={canManageInventory}
      onEntry={() => setQuickMode('entrada')}
      onExit={() => setQuickMode('consumo')}
      pendingImports={pendingImportCount}
      metrics={{
        activeItems: mainActiveCount,
        lowStock: low.length,
        pendingCounts: pendingPhysicalCount,
        provisionalUnits: provisionalItems.length ? provisionalQuantity : undefined,
      }}
      onSearch={(term) => {
        setInventoryAssignmentRequest(null);
        setLookup({term});
        setCollectionFilter('all');
        openWorkshopSection('catalog');
      }}
      onOpenCatalog={() => openWorkshopSection('catalog')}
      onOpenReplenishment={() => setActiveSection('replenishment')}
      onOpenImports={() => setActiveSection('imports')}
      onCount={() => openWorkshopSection('counts')}
      countProgress={countSession?.ids?.length ? { completed: countCompleted, total: countSession.ids.length } : undefined}
      actions={canManageInventory && (
      <div className="iw-actions-row">
        <button
          type="button"
          className="button button-outline"
          onClick={() => setShowCmykBatchModal(true)}
          title="Crear lote de tintas CMYK (Cian, Magenta, Amarillo, Negro) y vincular a máquinas"
        >
          <Droplets size={16} /> Lote CMYK
        </button>
        <button
          type="button"
          className="button button-dark"
          onClick={() => {
            pendingItemCreation.current=null;
            setCatalogStockCreateProduct(null);
            setActiveSection('catalog');
            const defaultBranch = getDefaultBranchName(inventoryBrandScope, branch, editableBranchNames);
            setDraft({ ...blankItem, branch: defaultBranch, inventoryGroupId: collectionFilter !== 'main' && collectionFilter !== 'all' ? collectionFilter : '' });
            setShowForm(true);
          }}
        >
          <Plus size={16} /> Añadir artículo
        </button>
      </div>
    )}/>
    <div className="inventory-nav-container">
      <nav className="inventory-section-nav-shell" aria-label="Secciones principales del inventario">
        <div className={`inventory-section-nav-wrap${navScrollState.canLeft?' can-scroll-left':''}${navScrollState.canRight?' can-scroll-right':''}`}>
          <button type="button" className="inventory-nav-scroll-btn is-left" aria-label="Desplazar secciones a la izquierda" hidden={!navScrollState.canLeft} onClick={()=>scrollSectionNav(-1)}><ChevronLeft size={15}/></button>
          <div ref={sectionNavRef} role="tablist" aria-label="Espacios del inventario" className="inventory-section-nav" onScroll={updateNavScroll} onKeyDown={handleSectionTabKeyDown}>
            <button type="button" role="tab" aria-selected={activePrimaryGroup==='articles'} tabIndex={activePrimaryGroup==='articles'?0:-1} onClick={()=>setActiveSection('catalog')}>
              <Boxes size={15} /> Artículos
            </button>
            <button type="button" role="tab" aria-selected={activePrimaryGroup==='stock'} tabIndex={activePrimaryGroup==='stock'?0:-1} onClick={()=>setActiveSection(activePrimaryGroup==='stock'?activeSection:'stock')}>
              <PackageCheck size={15} /> Existencias
              {replenishmentAttentionCount > 0 && <span className="inventory-nav-badge is-danger">{replenishmentAttentionCount}</span>}
            </button>
            <button type="button" role="tab" aria-selected={activePrimaryGroup==='workshop'} tabIndex={activePrimaryGroup==='workshop'?0:-1} onClick={()=>setActiveSection(activePrimaryGroup==='workshop'?activeSection:'live-rolls')}>
              <Flame size={15} /> Taller en vivo
            </button>
            <button type="button" role="tab" aria-selected={activePrimaryGroup==='operations'} tabIndex={activePrimaryGroup==='operations'?0:-1} onClick={()=>setActiveSection(activePrimaryGroup==='operations'?activeSection:'movements')}>
              <ClipboardCheck size={15} /> Operación
              {pendingPhysicalCount > 0 && <span className="inventory-nav-badge is-warning">{pendingPhysicalCount}</span>}
            </button>
            <button type="button" role="tab" aria-selected={activePrimaryGroup==='settings'} tabIndex={activePrimaryGroup==='settings'?0:-1} onClick={()=>setActiveSection(activePrimaryGroup==='settings'?activeSection:'locations')}>
              <SlidersHorizontal size={15} /> Configuración
              {settingsAttentionCount > 0 && <span className="inventory-nav-badge">{settingsAttentionCount}</span>}
            </button>
          </div>
          <button type="button" className="inventory-nav-scroll-btn is-right" aria-label="Desplazar secciones a la derecha" hidden={!navScrollState.canRight} onClick={()=>scrollSectionNav(1)}><ChevronRight size={15}/></button>
        </div>
        {(hasPermission('catalog_admin', 'view') || hasPermission('catalog_admin', 'edit') || hasPermission('purchases', 'view')) && (
          <div className="inventory-nav-external-links">
            {(hasPermission('catalog_admin', 'view') || hasPermission('catalog_admin', 'edit')) && (
              <Link to="/operaciones/catalogo?tab=modelos" className="inventory-nav-link-out is-subtle" title="Gestionar plantillas y modelos estándar en Catálogo">
                <Layers size={14} /> Modelos estándar
              </Link>
            )}
            {hasPermission('purchases', 'view') && (
              <Link to="/operaciones/compras" className="inventory-nav-link-out">
                <ShoppingCart size={14} /> Compras
              </Link>
            )}
          </div>
        )}
      </nav>
      {subTabs.length > 0 && (
        <div className="inventory-subtabs" role="navigation" aria-label="Vistas de la sección actual">
          {subTabs.map((sub) => (
            <button
              key={sub.id}
              type="button"
              className={`inventory-subtab${sub.active ? ' is-active' : ''}`}
              aria-current={sub.active ? 'page' : undefined}
              onClick={sub.onClick}
            >
              {sub.icon}
              <span>{sub.label}</span>
              {sub.badge !== undefined && sub.badge > 0 && (
                <span className="inventory-subtab-badge">{sub.badge}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
    {activeSection==='groups'&&<>{navidadGroup&&<section className="inventory-seasonal-import"><div><span className="eyebrow">CARGA DESDE INVENTARIO NAVIDEÑO</span><h3>{navidadImportedCount>=24?'Inventario de Navidad cargado':'Completa la carga de Navidad'}</h3><p>{navidadImportedCount>=24?`Ya hay ${navidadImportedCount} de 24 artículos en la colección. Sus cantidades de origen y condiciones se conservan como referencia; el saldo sigue pendiente de conteo físico.`:`Hay ${navidadImportedCount} de 24 artículos en la colección. Puedes completar los que falten; las cantidades fuente no se convierten en existencias.`}{navidadImportMessage&&<small role="status">{navidadImportMessage}</small>}</p></div><div className="inventory-seasonal-import-actions">{navidadImportedCount<24&&canManageSharedInventory&&<button type="button" className="button button-dark" onClick={()=>void importNavidadInventory()} disabled={navidadImportBusy}>{navidadImportBusy?'Importando…':'Completar importación'}</button>}<button type="button" className={navidadImportedCount>=24?'button button-dark':'button button-outline'} onClick={()=>openInventoryGroup(navidadGroup.id)}>Ver artículos</button></div></section>}<InventoryGroupsPanel groups={inventoryGroups} items={items} canEdit={canManageSharedInventory} canArchive={canArchiveInventory} saving={groupSaving} onCreate={createInventoryGroup} onUpdate={updateInventoryGroup} onArchive={archiveInventoryGroup} onOpen={openInventoryGroup} onPrepareAssignment={(id)=>{setScopeForInventoryGroup(id);const remoteItemIds=[...new Set<string>(items.filter(item=>item.inventoryGroupId===id&&!item.archived&&!item.branchId&&item.variantId&&item.remoteItemId).map(item=>String(item.remoteItemId)))];setCollectionFilter(id);setActiveSection('catalog');setArea('Todas');setBranch('Todas');setCategory('Todas');setTypeFilter('Todos');setStatusFilter('Todos');setTagFilter('Todos');setTerm('');setInventoryAssignmentRequest(current=>({groupId:id,sequence:(current?.sequence||0)+1,remoteItemIds}));flash(remoteItemIds.length?`Colección abierta con ${remoteItemIds.length} artículos sin sucursal seleccionados. Elige la sucursal para preparar el conteo físico; no se cambia el saldo.`:'Esta colección no tiene artículos sin sucursal pendientes de asignación.');}}/></>}
    {activeSection==='calendar'&&<Suspense fallback={<div className="panel" role="status">Cargando calendario operativo…</div>}><InventoryOperationsCalendar organizationId={organizationId} branches={visibleBranches} locations={data.inventoryLocations||[]} items={items} brandScope={inventoryBrandScope} canManageInventory={canManageInventory} canViewPurchases={hasPermission('purchases','view')} onNotice={flash} onStartCount={startScheduledCount}/></Suspense>}
      {activeSection==='live-rolls'&&<div id="inventory-live-rolls" tabIndex={-1}><InventoryRollBook organizationId={organizationId} branches={visibleBranches} canEdit={canManageInventory} onNotice={flash} operatorDefaultName={user?.email?.split('@')[0]||'Taller'} inventoryItems={items} rollGroupId={rollInventoryGroupId} onRefreshInventory={refreshRemote} /></div>}
      {activeSection==='live-inks'&&<div id="inventory-live-inks" tabIndex={-1}><Suspense fallback={<div className="panel" role="status">Cargando monitor de tintas…</div>}><InventoryLiveInkMonitor organizationId={organizationId} branches={visibleBranches} canEdit={canManageInventory} onNotice={flash} operatorDefaultName={user?.email?.split('@')[0]||'Taller'} inventoryItems={items} onRefreshInventory={refreshRemote} categories={data.inventoryCategories||[]} areas={data.areas||[]} /></Suspense></div>}
    {activeSection==='catalog'&&catalogIntegrityStatus==='loading'&&<section className="inventory-catalog-integrity is-loading" role="status">Comprobando que cada ficha tenga al menos una variante activa…</section>}
    {activeSection==='catalog'&&catalogIntegrityStatus==='error'&&<section className="inventory-catalog-integrity is-error" role="status"><CircleAlert size={17}/><span>No se pudo comprobar si hay fichas incompletas. Actualiza la página para reintentar.</span></section>}
    {activeSection==='catalog'&&catalogIntegrityStatus==='ready'&&visibleCatalogIntegrityRows.length>0&&<section className="inventory-catalog-integrity" aria-labelledby="inventory-catalog-integrity-title"><div className="inventory-catalog-integrity-heading"><div><span className="eyebrow">CALIDAD DEL CATÁLOGO</span><h3 id="inventory-catalog-integrity-title">{visibleCatalogIntegrityRows.length} ficha{visibleCatalogIntegrityRows.length===1?'':'s'} sin variante activa</h3><p>No aparecen en existencias ni pueden incluirse en un conteo hasta completar la ficha.</p></div><span className="inventory-catalog-integrity-count">{visibleCatalogIntegrityRows.length}</span></div><div className="inventory-catalog-integrity-list">{visibleCatalogIntegrityRows.map(row=><article key={row.id}><span className="inventory-catalog-integrity-icon"><Boxes size={17}/></span><div className="inventory-catalog-integrity-copy"><b>{row.name}</b><small>{row.sku} · {row.base_unit||'unidad'} · {row.inventory_group_id?inventoryGroups.find(group=>group.id===row.inventory_group_id)?.name||'Colección':''}</small></div>{canManageSharedInventory&&<button type="button" className="button button-outline" onClick={()=>openVariantRepair(row)}>Completar variante</button>}</article>)}</div><p className="inventory-catalog-integrity-note">Completar una ficha no crea existencias. El saldo solo cambia después de registrar un conteo físico.</p></section>}
    <InventoryInsights key={`inventory-catalog-${collectionFilter}`} brandScope={inventoryBrandScope} id="inventory-catalog" lookup={lookup} onLookupHandled={setLookup} hidden={activeSection!=='catalog'} items={mainScopedItems} optionSourceItems={items} inventoryGroups={inventoryGroups} canSeeCosts={canSeeCosts} canViewCost={item=>canViewCost(item.branchId??null)} canEditCosts={canEditCosts} canEdit={canManageSharedInventory} canArchive={canArchiveInventory} canReserve={item=>Boolean(item.branchId&&canEditInventory(item.branchId))} canMove={item=>Boolean(item.branchId&&canEditInventory(item.branchId))} canRequestTransfer={false} assignmentRequest={inventoryAssignmentRequest?.groupId===collectionFilter?inventoryAssignmentRequest:null} onInspect={item=>setDetailItemId(item.id)} onTransfer={(item,branchName)=>item.branchId?openTransferRequest(item,branchName||editableBranchNames.find(value=>value!==item.branch)):flash('Asigna una sucursal antes de solicitar un traspaso.')} onEdit={openMetadataEditor} onReserve={(item)=>item.branchId?setReservationEdit({itemId:item.id,quantity:String(item.reservedQuantity||0),note:''}):flash('Asigna una sucursal antes de reservar existencias.')} onMovement={openItemMovement} onCost={openCostEditor} onArchive={removeItem} onArchiveMany={removeItems} branchOptions={editableBranchNames} onAssignBranch={canManageSharedInventory?assignInventoryBranch:undefined} onAssignBranchMany={canManageSharedInventory?assignInventoryBranchMany:undefined} onDuplicate={duplicateItem} formatDate={formatDate} formatMoney={formatMoney} metadataEdit={metadataEdit} setMetadataEdit={setMetadataEdit} reservationEdit={reservationEdit} setReservationEdit={setReservationEdit} onSaveMetadata={saveMetadata} onSaveReservation={saveReservation} metadataSaveBusy={metadataSaveBusy} reservationSaveBusy={reservationBusy}/>
    {activeSection==='replenishment'&&<InventoryReplenishment
      items={mainScopedItems}
      canAssign={canManageSharedInventory}
      onInspect={item=>setDetailItemId(item.id)}
      onCounts={()=>setActiveSection('counts')}
      onAssign={item=>{
        setCollectionFilter('all'); setTerm(item.sku||item.name); setArea('Todas'); setBranch('Todas');
        setCategory('Todas'); setTypeFilter('Todos'); setStatusFilter('Todos'); setTagFilter('Todos');
        setActiveSection('stock');
        flash('Selecciona la sucursal del artículo en la tabla de existencias para iniciar su conteo.');
      }}
    />}
    {activeSection==='locations'&&<InventoryLocations id="inventory-locations" hidden={false} canManage={canManageInventory} catalogLinks={catalogLinks}/>}
    {activeSection==='integrations'&&<section id="inventory-integrations" className="panel inventory-list-panel inventory-catalog-link-panel">
      <section className="inventory-catalog-integrity" aria-labelledby="inventory-integrity-detector-title">
        <div className="inventory-catalog-integrity-heading"><div><span className="eyebrow">REVISIÓN LOCAL · SOLO LECTURA</span><h3 id="inventory-integrity-detector-title">Posibles duplicados / Sin vincular</h3><p>Analiza solo los artículos, productos y vínculos cargados en el cliente. No borra ni modifica registros.</p></div><span className="inventory-catalog-integrity-count">{inventoryIntegrityFilter==='duplicates'?inventoryDuplicateGroups.length+duplicateCatalogLinkGroups.length:inventoryIntegrityFilter==='unlinked'?unlinkedCatalogQuantityRows.length:inventoryDuplicateGroups.length+duplicateCatalogLinkGroups.length+unlinkedCatalogQuantityRows.length}</span></div>
        <div className="inventory-active-filters" role="group" aria-label="Filtrar revisión de integridad">
          <button type="button" className={`inventory-filter-chip${inventoryIntegrityFilter==='summary'?' is-reset':''}`} aria-pressed={inventoryIntegrityFilter==='summary'} onClick={()=>setInventoryIntegrityFilter('summary')}>Resumen</button>
          <button type="button" className={`inventory-filter-chip${inventoryIntegrityFilter==='duplicates'?' is-reset':''}`} aria-pressed={inventoryIntegrityFilter==='duplicates'} onClick={()=>setInventoryIntegrityFilter('duplicates')}>Posibles duplicados · {inventoryDuplicateGroups.length+duplicateCatalogLinkGroups.length}</button>
          <button type="button" className={`inventory-filter-chip${inventoryIntegrityFilter==='unlinked'?' is-reset':''}`} aria-pressed={inventoryIntegrityFilter==='unlinked'} onClick={()=>setInventoryIntegrityFilter('unlinked')}>Sin vincular · {unlinkedCatalogQuantityRows.length}</button>
        </div>
        {inventoryIntegrityFilter==='summary'&&<div className="inventory-catalog-integrity-list">
          <article><span className="inventory-catalog-integrity-icon"><CircleAlert size={17}/></span><div className="inventory-catalog-integrity-copy"><b>{inventoryDuplicateGroups.length+duplicateCatalogLinkGroups.length} grupo(s) con posibles duplicados</b><small>{inventoryDuplicateGroups.length} de SKU o nombre + variante · {duplicateCatalogLinkGroups.length} de vínculos catálogo ↔ inventario.</small></div></article>
          <article><span className="inventory-catalog-integrity-icon"><Boxes size={17}/></span><div className="inventory-catalog-integrity-copy"><b>{unlinkedCatalogQuantityRows.length} producto(s) físicos sin vincular</b><small>Sucursal revisada: {catalogLinkBranch}. Los vínculos desactivados se muestran aparte en la tabla.</small></div></article>
        </div>}
        {inventoryIntegrityFilter==='duplicates'&&<div className="inventory-catalog-integrity-list">
          {inventoryDuplicateGroups.map((group:any)=>{const title=group.kind==='sku'?`SKU repetido: ${group.value}`:`Nombre + variante repetidos: ${group.name}${group.variant?` · ${group.variant}`:''}`;const existing=group.records[0];return <article key={String(group.key).replaceAll('\u0000',':')}><span className="inventory-catalog-integrity-icon"><CircleAlert size={17}/></span><div className="inventory-catalog-integrity-copy"><b>{title}</b><small>{group.count} registros · {group.kind==='name-variant'?group.branch:'SKU compartido en los registros cargados'}</small><small>{group.records.map((record:any)=>`${record.name}${record.variant?` · ${record.variant}`:''} · ${record.branch||'Sucursal sin asignar'}`).join(' | ')}</small></div>{existing&&<button type="button" className="button button-outline" onClick={()=>openMetadataEditor(existing)}>Abrir ficha</button>}</article>;})}
          {duplicateCatalogLinkGroups.map((group:any)=>{const product=(data.catalog||[]).find((row:any)=>row.id===group.catalogProductId);const stock=items.find((row:any)=>row.variantId===group.inventoryVariantId);const branchName=(data.branches||[]).find((row:any)=>row.id===group.branchId)?.name||group.branchId;return <article key={`link:${String(group.key).replaceAll('\u0000',':')}`}><span className="inventory-catalog-integrity-icon"><CircleAlert size={17}/></span><div className="inventory-catalog-integrity-copy"><b>Vínculo catálogo ↔ inventario repetido</b><small>{product?.name||group.catalogProductId} · {stock?`${stock.name}${stock.variant?` · ${stock.variant}`:''}`:`Variante ${group.inventoryVariantId}`}</small><small>{group.count} vínculos · {group.activeCount} activos · {group.inactiveCount} inactivos · {branchName} · ubicación(es): {(group.locationCodes||[group.locationCode]).join(', ')}</small></div></article>;})}
          {!inventoryDuplicateGroups.length&&!duplicateCatalogLinkGroups.length&&<article><div className="inventory-catalog-integrity-copy"><b>No se detectaron posibles duplicados</b><small>La revisión cubre únicamente los registros cargados en esta sesión.</small></div></article>}
        </div>}
        {inventoryIntegrityFilter==='unlinked'&&<div className="inventory-catalog-integrity-list">
          {unlinkedCatalogQuantityRows.map((row:any)=>{const match=row.matchingInventoryItems[0];return <article key={`unlinked:${row.product.id}`}><span className="inventory-catalog-integrity-icon"><Boxes size={17}/></span><div className="inventory-catalog-integrity-copy"><b>{row.product.name}</b><small>{row.product.sku||row.product.id} · Físico por unidad · {catalogLinkBranch}</small><small>{match?`Posible coincidencia cargada: ${match.name}${match.variant?` · ${match.variant}`:''} · ${match.sku||match.variantSku||''}`:'Sin ficha de inventario coincidente por nombre o SKU.'}</small></div>{match?<button type="button" className="button button-outline" onClick={()=>openMetadataEditor(match)}>Abrir ficha</button>:canEditLink(catalogLinkBranchId)&&<button type="button" className="button button-outline" onClick={()=>prepareCatalogLink(row.product)}>Preparar vínculo</button>}</article>;})}
          {!unlinkedCatalogQuantityRows.length&&<article><div className="inventory-catalog-integrity-copy"><b>No hay productos físicos sin vincular en {catalogLinkBranch}</b><small>La revisión cubre únicamente los productos y vínculos cargados en esta sesión.</small></div></article>}
        </div>}
        <p className="inventory-catalog-integrity-note">Los resultados son sugerencias para revisión humana; ninguna corrección se aplica automáticamente.</p>
      </section>
      <div className="panel-heading"><div><span className="eyebrow">CATÁLOGO COMPARTIDO · POS · COTIZADOR · TIENDA</span><h3>Existencias por producto y sucursal</h3><p>La misma identidad comercial se conserva entre canales. El saldo vive en Inventario; POS descuenta al confirmar una venta con vínculo activo. Cotizar o pedir una cotización en la tienda no cambia existencias.</p></div></div>
      <div className="inventory-catalog-link-note"><CircleAlert size={17}/><span>Solo los SKU clasificados como físicos y vendidos por unidad individual pueden vincularse. Roll up, banner X, gorras, tazas y camisas aparecen en el catálogo; confirma si son productos terminados disponibles o servicios bajo pedido. Los productos por m² y los servicios siguen sus flujos aparte. No se asignan saldos ni vínculos automáticamente.</span></div>
      <div className="inventory-catalog-link-metrics" aria-label={`Resumen de catálogo en ${catalogLinkBranch}`}>
        <article><span>Productos físicos por unidad</span><b>{quantityCatalogInventoryRows.length}</b><small>Clasificación explícita del catálogo</small></article>
        <article><span>Variantes vinculadas · {catalogLinkBranch}</span><b>{quantityCatalogInventoryRows.reduce((sum:number,row:any)=>sum+row.links.length,0)}</b><small>{quantityCatalogInventoryRows.filter((row:any)=>row.links.length>0).length} productos con relación explícita</small></article>
        <article><span>Variantes por contar</span><b>{quantityCatalogInventoryRows.reduce((sum:number,row:any)=>sum+row.stocks.filter(({stock}:any)=>!stock||stock.sourceStatus||getInventoryBalance(stock).physical===null).length,0)}</b><small>Incluye {quantityCatalogInventoryRows.reduce((sum:number,row:any)=>sum+row.stocks.filter(({stock}:any)=>stock?.openingBalanceIntentional).reduce((variantTotal:number,{stock}:any)=>variantTotal+Number(stock.quantity||0),0),0)} unidades provisionales; no disponibles para venta</small></article>
      </div>
      {canManageLinks&&<form id="inventory-catalog-link-form" className="inventory-form-grid" onSubmit={saveCatalogLink}>
        <label>Producto del catálogo<select required value={linkDraft.catalogProductId} onChange={e=>setLinkDraft({...linkDraft,catalogProductId:e.target.value})}><option value="">Seleccionar producto</option>{(data.catalog||[]).filter(product=>classifyCatalogInventoryProduct(product)==='quantity').map(product=><option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
        <label>Sucursal<select value={linkDraft.branch} onChange={e=>{const nextBranch=e.target.value;setCatalogLinkBranch(nextBranch);setLinkDraft({...linkDraft,branch:nextBranch,location:'MAIN',variantId:''});}}>{linkBranchNames.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Variante de inventario<select required value={linkDraft.variantId} onChange={e=>setLinkDraft({...linkDraft,variantId:e.target.value})}><option value="">Seleccionar artículo físico</option>{items.filter(item=>item.variantId&&item.branchId&&item.branch===linkDraft.branch&&item.location==='MAIN'&&!item.archived&&inventoryUnitMatchesCatalogSalesUnit(item.unit)&&!catalogLinks.some((link:any)=>link.active&&link.catalog_product_id===linkDraft.catalogProductId&&link.branch_id===item.branchId&&link.inventory_variant_id===item.variantId)).map(item=><option key={`${item.variantId}:${item.branchId}:${item.location}`} value={item.variantId}>{item.name}{item.variant?` · ${item.variant}`:''} · {item.sku} · {item.sourceStatus||`${item.quantity} ${item.unit}`}</option>)}</select><small>Elige una variante por unidad individual (unidad/pieza). Puedes vincular varias tallas, colores o modelos del mismo producto. Ediciones y devoluciones POS revierten a MAIN.</small></label>
        <p className="inventory-catalog-link-note"><CircleAlert size={17}/><span>Los vínculos directos nuevos usan MAIN por sucursal para conservar la trazabilidad actual de ediciones y devoluciones POS.</span></p>
        {catalogLinkDraftDuplicate&&<div className="inventory-catalog-integrity is-error" role="alert"><CircleAlert size={16}/><span style={{minWidth:0,overflowWrap:'anywhere'}}>Ya existe un vínculo activo para este producto, variante, sucursal y ubicación.</span></div>}
        <button className="button button-dark" type="submit" disabled={catalogLinkDraftDuplicate||catalogLinkBusy}>{catalogLinkBusy?'Guardando…':'Guardar vínculo'}</button>
      </form>}
      <div className="inventory-catalog-link-toolbar">
        <label className="search-box"><Search size={16} aria-hidden="true"/><input aria-label="Buscar producto de venta por nombre, SKU o categoría" type="search" value={catalogLinkSearch} onChange={event=>setCatalogLinkSearch(event.target.value)} placeholder="Buscar producto, SKU o categoría"/></label>
        <label className="inventory-catalog-link-kind-filter">Tipo de catálogo<select aria-label="Filtrar catálogo por tipo de producto" value={catalogLinkKindFilter} onChange={event=>setCatalogLinkKindFilter(event.target.value)}><option value="all">Todo el catálogo</option><option value="quantity">Físicos por unidad</option><option value="area">Por medidas (m²)</option><option value="service">Servicios / bajo pedido</option><option value="unknown">Tipo por revisar</option></select></label>
        <label className="inventory-catalog-link-kind-filter">Sucursal<select aria-label="Ver existencias del catálogo por sucursal" value={catalogLinkBranch} onChange={event=>{const nextBranch=event.target.value;setCatalogLinkBranch(nextBranch);if (linkBranchNames.includes(nextBranch)) setLinkDraft(current=>({...current,branch:nextBranch,location:'MAIN',variantId:''}));}}>{branches.map(value=><option key={value}>{value}</option>)}</select></label>
        <span role="status">{filteredCatalogInventoryRows.length} de {catalogInventoryRows.length} productos · sucursal {catalogLinkBranch}</span>
      </div>
      <div className="table-wrap inventory-catalog-link-table-wrap"><table className="inventory-catalog-link-table" aria-label={`Productos del catálogo y estado de existencias en ${catalogLinkBranch}`}>
        <thead><tr><th scope="col">Producto / SKU</th><th scope="col">Modo de venta</th><th scope="col">Existencia vinculada</th><th scope="col">Estado</th><th scope="col">Acción</th></tr></thead>
        <tbody>{filteredCatalogInventoryRows.map((row:any)=><tr key={row.product.id}>
          <th scope="row" data-label="Producto / SKU"><b>{row.product.name}</b><small>{row.product.sku||row.product.id}{row.product.family?` · ${row.product.family}`:''}</small></th>
          <td data-label="Modo de venta">{row.kind==='quantity'?'Físico por unidad':row.kind==='area'?'Por medidas (m²)':row.kind==='service'?'Servicio / bajo pedido':'Tipo por revisar'}</td>
          <td data-label="Existencia vinculada">{row.stocks.length?<ul className="inventory-catalog-variant-list">{row.stocks.map(({link,stock}:any)=><li key={link.id}><b>{stock?.name||'Ficha no disponible'}{stock?.variant?` · ${stock.variant}`:''}</b><small>{stock?`${stock.sku} · ${stock.unit} · ${stock.branch}`:`Variante ${link.inventory_variant_id}`} · {link.location_code||'MAIN'}</small>{stock&&summarizeInventoryVariantAttributes(stock.variantAttributes)&&<small>{summarizeInventoryVariantAttributes(stock.variantAttributes)}</small>}<small>{stock?.openingBalanceIntentional?`Saldo provisional: ${formatInventoryQuantity(Number(stock.quantity||0),stock.unit)} · pendiente de conteo real · el POS no lo considera existencia disponible hasta conciliar`:stock?.sourceStatus||!stock?'Conteo pendiente':inventoryVariantAvailabilityLabel(stock)}</small></li>)}</ul>:row.inactiveLinks.length?<small>Hay {row.inactiveLinks.length} vínculo(s) desactivado(s). Puedes volver a seleccionar variantes para esta sucursal.</small>:row.kind==='service'?<small>No se descuenta como producto terminado; puede requerir receta de materiales.</small>:row.kind==='area'?<small>Revisar receta y unidad de material; no se convierte a piezas.</small>:row.kind==='unknown'?<small>Confirma el tipo de producto en el catálogo antes de configurar stock.</small>:row.exactInventoryMatch?<small>Hay una ficha con el mismo nombre o SKU en esta sucursal. Reutilízala para evitar duplicados.</small>:<small>Sin vínculo a una variante de inventario.</small>}</td>
          <td data-label="Estado"><span className={`inventory-catalog-link-status is-${row.statusTone}`}>{row.status}</span><small>{row.stockDetail}</small></td>
          <td data-label="Acción">{canEditLink(catalogLinkBranchId)&&row.kind==='quantity'?<div className="inventory-catalog-link-actions"><button className="button button-outline inventory-catalog-link-action" type="button" onClick={()=>prepareCatalogLink(row.product)}>{row.links.length?'Vincular otra variante':'Vincular existente'}</button>{canManageSharedInventory&&row.stocks.some(({stock}:any)=>Boolean(stock?.remoteItemId))&&<button className="button button-outline inventory-catalog-link-action" type="button" onClick={()=>prepareCatalogVariantSetup(row)}>Agregar talla, color o variante</button>}{!row.links.length&&!row.inactiveLinks.length&&!row.exactInventoryMatch&&<button className="button button-dark inventory-catalog-link-action" type="button" title="Crea una ficha física nueva pendiente de conteo y vincula la primera variante" onClick={()=>prepareCatalogStockCreate(row.product)}>Crear ficha y vincular</button>}</div>:row.kind==='area'?<span className="inventory-catalog-link-muted">Control por material</span>:row.kind==='unknown'?<span className="inventory-catalog-link-muted">Revisar tipo del catálogo</span>:<span className="inventory-catalog-link-muted">Sin stock directo</span>}</td>
        </tr>)}
          {!filteredCatalogInventoryRows.length&&<tr><td colSpan={5}>{catalogInventoryRows.length?'No hay productos con esos filtros. Cambia el tipo o limpia la búsqueda.':'El catálogo aún no está disponible.'}</td></tr>}
        </tbody>
      </table></div>
      <div className="inventory-events">{catalogLinks.filter(link=>link.active&&link.branch_id===catalogLinkBranchId).map(link=>{const product=(data.catalog||[]).find(row=>row.id===link.catalog_product_id);const stock=items.find(row=>row.variantId===link.inventory_variant_id&&row.branchId===link.branch_id&&row.location===(link.location_code||'MAIN'));return <article className="inventory-event-row" key={link.id}><span className="inventory-event-icon"><Boxes size={15}/></span><div><b>{product?.name||link.catalog_product_id}</b><small>{stock?`${stock.name}${stock.variant?` · ${stock.variant}`:''} · ${stock.branch} · ${link.location_code||'MAIN'}`:`Variante ${link.inventory_variant_id} · Ubicación ${link.location_code||'MAIN'}`}</small></div>{canEditLink(link.branch_id)&&<button className="button button-outline" type="button" onClick={()=>archiveCatalogLink(link)}>Desactivar</button>}</article>})}{!catalogLinks.some(link=>link.active&&link.branch_id===catalogLinkBranchId)&&<div className="inventory-empty">Todavía no hay vínculos activos en {catalogLinkBranch}. Cada relación apunta a una variante de inventario y conserva la trazabilidad del saldo.</div>}</div>
    </section>}
    {activeSection==='integrations'&&canManageSharedInventory&&<section className="panel inventory-list-panel"><InventoryMaterialCatalogSetup canEdit={canManageInventory} onDone={refreshRemote} onMessage={flash}/><InventoryLonaCutPanel items={items} branches={editableBranches.filter((row:any)=>row.active!==false)} canEdit={canManageInventory} onDone={refreshRemote} onMessage={flash}/><div className="panel-heading"><div><span className="eyebrow">PREPARACIÓN DE MATERIALES</span><h3>Ojales, anchos de rollo e imágenes</h3><p>Configura variantes verificadas sin crear saldos. Cada artículo queda pendiente hasta registrar su conteo físico.</p></div></div><div className="inventory-form-grid"><form onSubmit={configureRollWidths}><label>Rollo específico<select required value={rollWidthDraft.itemId} onChange={event=>setRollWidthDraft({...rollWidthDraft,itemId:event.target.value})}><option value="">Seleccionar SKU de lona o vinil</option>{[...new Map<string,any>(items.filter(item=>!item.archived&&/^(vinil|lona)\b/i.test(item.name||'')&&/^(metro|metros|m|m lineal|metro lineal)$/i.test(item.unit||'')).map(item=>[item.remoteItemId,item])).values()].map(item=><option key={item.remoteItemId} value={item.remoteItemId}>{item.name} · {item.sku}</option>)}</select></label><fieldset className="inventory-width-options"><legend>Anchos confirmados disponibles</legend>{[107,127,310].map(width=><label key={width}><input type="checkbox" checked={rollWidthDraft.widths.includes(width)} onChange={event=>setRollWidthDraft(current=>({...current,widths:event.target.checked?[...current.widths,width]:current.widths.filter(value=>value!==width)}))}/>{width} cm</label>)}</fieldset><button className="button button-dark" type="submit" disabled={inventorySetupBusy||!rollWidthDraft.widths.length}><Ruler size={15}/> Configurar variante(s)</button></form><div className="inventory-setup-actions"><b>Accesorios y ficha visual</b><p>Ojales pequeños y grandes se conectan al catálogo como unidades. El conteo queda pendiente y la imagen es solo una referencia.</p>{canSetupGrommets&&<button className="button button-outline" type="button" onClick={prepareGrommetTracking} disabled={inventorySetupBusy}><Boxes size={15}/> Preparar ojales para el POS</button>}<button className="button button-outline" type="button" onClick={syncInventoryReferenceImages} disabled={inventorySetupBusy}><ImageIcon size={15}/> Asignar imágenes disponibles</button></div></div></section>}
    {activeSection==='integrations'&&<section className="panel inventory-list-panel">
      <div className="panel-heading"><div><span className="eyebrow">CONSUMO DE PRODUCCIÓN · RECETAS</span><h3>Materiales que descuenta cada venta</h3><p>Configura solo consumos confirmados. Los ojales vendidos como producto se descuentan por su vínculo directo; para rollos, el sistema convierte m² facturados a metros lineales según el ancho de la variante.</p></div></div>
      {recipeSchemaStatus==='pending'&&<div className="inventory-empty">La conexión automática está preparada, pero falta aplicar la migración de inventario en Supabase. No se intentará guardar recetas hasta que el esquema esté listo.</div>}
      {recipeSchemaStatus==='error'&&<div className="inventory-alert"><CircleAlert size={17}/><div><b>No se pudo comprobar el esquema de recetas</b><small>Actualiza la pantalla o revisa los permisos de inventario.</small></div></div>}
      {recipeSchemaStatus==='checking'&&<div className="inventory-empty">Comprobando la conexión de recetas…</div>}
      {canManageLinks&&recipeSchemaStatus==='ready'&&<form className="inventory-form-grid" onSubmit={saveMaterialRecipe}>
        <label>Producto del catálogo<select required value={recipeDraft.catalogProductId} onChange={e=>setRecipeDraft({...recipeDraft,catalogProductId:e.target.value})}><option value="">Seleccionar producto fabricado</option>{(data.catalog||[]).map(product=><option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
        <label>Sucursal<select value={recipeDraft.branch} onChange={e=>setRecipeDraft({...recipeDraft,branch:e.target.value,location:'MAIN',variantId:''})}>{linkBranchNames.map(value=><option key={value}>{value}</option>)}</select></label>
        <label>Material / variante<select required value={recipeDraft.variantId} onChange={e=>setRecipeDraft({...recipeDraft,variantId:e.target.value})}><option value="">Seleccionar material contado</option>{items.filter(item=>item.variantId&&item.branchId&&item.branch===recipeDraft.branch&&!item.archived).map(item=><option key={`${item.variantId}:${item.branchId}`} value={item.variantId}>{item.name}{item.variant?` · ${item.variant}`:''} · {item.unit} · {item.sku}</option>)}</select></label>
        <label>Forma de cálculo<select value={recipeDraft.mode} onChange={e=>setRecipeDraft({...recipeDraft,mode:e.target.value})}><option value="per_billed_unit">Por unidad facturada</option><option value="area_to_linear">Área a metros lineales del rollo</option><option value="explicit_quantity">Cantidad real indicada por orden</option></select></label>
        <label>Momento de movimiento<select value={recipeDraft.stage} onChange={e=>setRecipeDraft({...recipeDraft,stage:e.target.value})}><option value="sale">Descontar al confirmar la venta</option><option value="production">Reservar ahora y consumir al iniciar producción</option></select><small>Para recetas de producción, asocia la venta a una orden de producción.</small></label>
        {recipeDraft.mode==='explicit_quantity'
          ? <div className="inventory-explicit-recipe-note"><b>La cantidad se ingresará en cada orden</b><small>No se aplican factor ni desperdicio automáticos. El consumo real se registra al confirmar la venta o iniciar producción.</small></div>
          : <><label>{recipeDraft.mode==='area_to_linear'?'Factor de material':'Material por unidad facturada'}<input required type="number" min="0.000001" step="0.000001" value={recipeDraft.rate} onChange={e=>setRecipeDraft({...recipeDraft,rate:e.target.value})}/><small>{recipeDraft.mode==='area_to_linear'?'Normalmente 1. El ancho (107, 127 o 310 cm) determina los metros lineales por m².':'Ejemplo: unidades de ojales consumidas por cada unidad vendida.'}</small></label>
          <label>Desperdicio (%)<input type="number" min="0" step="0.1" value={recipeDraft.waste} onChange={e=>setRecipeDraft({...recipeDraft,waste:e.target.value})}/><small>Usa 0 hasta confirmar un porcentaje real.</small></label></>}
        <label>Ubicación<select required value={recipeDraft.location} onChange={e=>setRecipeDraft({...recipeDraft,location:e.target.value})}>{locationsForBranch(recipeDraft.branch).map(location=><option key={location.id} value={location.code}>{location.code} · {location.name}</option>)}</select></label>
        <button className="button button-dark" type="submit" disabled={materialRecipeBusy}>{materialRecipeBusy?'Guardando…':'Guardar receta de materiales'}</button>
      </form>}
      <div className="inventory-events">{materialRecipes.filter(recipe=>recipe.active).map(recipe=>{const product=(data.catalog||[]).find(row=>row.id===recipe.catalog_product_id);const stock=items.find(row=>row.variantId===recipe.inventory_variant_id&&row.branchId===recipe.branch_id);const explicit=recipe.calculation_mode==='explicit_quantity';const mode=recipe.calculation_mode==='area_to_linear'?'m² ÷ ancho del rollo → metros':explicit?'cantidad real indicada por orden':'unidad facturada × factor';const stage=recipe.fulfillment_stage==='production'?'Reserva hasta iniciar producción':'Descuento al confirmar venta';return <article className="inventory-event-row" key={recipe.id}><span className="inventory-event-icon"><Boxes size={15}/></span><div><b>{product?.name||recipe.catalog_product_id} → {stock?.name||recipe.inventory_variant_id}{stock?.variant?` · ${stock.variant}`:''}</b><small>{mode} · {stage}{explicit?' · sin factor ni desperdicio calculado':` · factor ${recipe.quantity_per_basis} · desperdicio ${recipe.waste_percent}%`} · {stock?.branch||''} · {recipe.location_code}{stock?.sourceStatus?' · CONTEO FÍSICO PENDIENTE':''}</small></div>{canEditLink(recipe.branch_id)&&<button className="button button-outline" type="button" onClick={()=>archiveMaterialRecipe(recipe)}>Desactivar</button>}</article>})}{!materialRecipes.some(recipe=>recipe.active)&&<div className="inventory-empty">No hay recetas configuradas. No se descontarán materiales de producción hasta configurar la receta y confirmar sus existencias.</div>}</div>

    </section>}

    {activeSection==='imports'&&pendingImportCount>0&&<section id="inventory-imports" className="panel inventory-import-review"><div className="panel-heading"><div><span className="eyebrow">IMPORTACIÓN CON PROCEDENCIA</span><h3>Conciliar inventario fuente</h3><p>Revisa los artículos importados, enlázalos con una variante real o exclúyelos con motivo. Las filas se limitan a la marca de la sucursal de origen; nunca convierten cantidades fuente en saldo.</p></div><span className="muted-count">{pendingImportCount} pendientes totales</span></div><div className="inventory-import-toolbar"><label>Archivo de origen<select value={importBatchFilter} onChange={event=>{setImportBatchFilter(event.target.value);setImportSheet("Todas");setImportPage(0);}}><option value="Todas">Todos los archivos</option>{Object.values(importBatches).map((batch:any)=><option key={batch.id} value={batch.id}>{batch.source_file}</option>)}</select></label><label className="search-box"><Search size={16} aria-hidden="true"/><input aria-label="Buscar en las filas importadas" value={importSearch} onChange={event=>{setImportSearch(event.target.value);setImportPage(0);}} placeholder="Buscar por nombre, código, stock, estado o nota fuente"/></label><span role="status">{matchingImportCount} resultados · página {Math.min(importPage+1,importPages)} de {importPages}</span></div><section className="inventory-import-triage" aria-label="Resumen de cotejo de las filas pendientes"><div className="inventory-import-triage-heading"><div><span className="eyebrow">GUÍA DE REVISIÓN</span><h4>{importSheet==='Todas'?'Cotejo con el catálogo':`Cotejo · ${importSheet}`}</h4><p>{importTriageLoading?'Calculando coincidencias de las filas pendientes…':'Comparación exacta por código y nombre dentro de la marca correspondiente. Las coincidencias solo orientan la revisión; no se vincula ningún artículo automáticamente.'}</p></div><span className="inventory-import-triage-scope">{selectedImportTriage.pending.toLocaleString('es-EC')} filas analizadas</span></div><div className="inventory-import-triage-metrics" aria-live="polite"><article className="is-success"><b>{selectedImportTriage.codeExact.toLocaleString('es-EC')}</b><span>Código exacto</span></article><article className="is-accent"><b>{selectedImportTriage.nameUnique.toLocaleString('es-EC')}</b><span>Nombre único</span></article><article className="is-warning"><b>{selectedImportTriage.ambiguous.toLocaleString('es-EC')}</b><span>Coincidencias ambiguas</span></article><article className="is-muted"><b>{selectedImportTriage.noScopeCatalog.toLocaleString('es-EC')}</b><span>Sin catálogo de su marca</span></article><article className="is-muted"><b>{selectedImportTriage.noExact.toLocaleString('es-EC')}</b><span>Sin coincidencia exacta</span></article><article className="is-muted"><b>{selectedImportTriage.headers.toLocaleString('es-EC')}</b><span>Filas de encabezado</span></article></div>{!importTriageLoading&&selectedImportTriage.noScopeCatalog>0&&<p className="inventory-import-triage-note"><strong>Prioridad:</strong> estas filas no pueden enlazarse todavía porque no hay artículos activos de la marca de origen. Revisa primero el catálogo de esa marca; después vuelve a cotejarlas.</p>}</section><nav className="inventory-import-sheet-breakdown" aria-label="Filtrar pendientes por hoja de origen"><span>Pendientes por hoja</span><button type="button" aria-pressed={importSheet==="Todas"} onClick={()=>{setImportSheet("Todas");setImportPage(0);}}>Todas las hojas <b>{Object.values(importSheetCounts).reduce((sum,count)=>sum+count,0)}</b></button>{importSheets.map(sheet=><button type="button" key={sheet} aria-pressed={importSheet===sheet} onClick={()=>{setImportSheet(sheet);setImportPage(0);}}>{sheet}<b>{importSheetCounts[sheet]||0}</b></button>)}</nav><div className="table-wrap inventory-import-table-wrap"><table><thead><tr><th>Archivo fuente</th><th>Hoja / fila</th><th>ID anterior</th><th>Artículo fuente</th><th>Datos fuente</th><th>Revisión</th></tr></thead><tbody>{importRowsOnPage.map(row=>{const candidate=row.candidate||{};const raw=row.raw_row||{};const identity=inventoryImportSourceIdentity(candidate,raw,row.source_sheet);const sourceFacts=inventoryImportSourceFacts(raw,row.source_sheet);return <tr key={row.id} className="inventory-import-row"><td data-label="Archivo fuente">{importBatches[row.batch_id]?.source_file||'Inventario importado'}</td><td data-label="Hoja / fila">{row.source_sheet}<small>Fila {row.source_row}</small></td><td data-label="ID anterior">{candidate.legacyCode||raw.Id||'—'}</td><td data-label="Artículo fuente"><b>{identity.name}</b><small className={`inventory-import-identity inventory-import-identity-${identity.kind}`}>{identity.origin}</small><small>{candidate.category||candidate.areaCandidate||raw.Tipo||''}</small></td><td data-label="Datos fuente"><div className="inventory-import-source-facts">{sourceFacts.length?sourceFacts.slice(0,4).map(fact=><span key={fact.label}><b>{fact.label}:</b> {fact.value}</span>):<span>Sin cifras reconocidas en esta fila</span>}</div><small className="inventory-import-source-note">Dato de origen · no actualiza existencias</small>{sourceFacts.length>4&&<small className="inventory-import-source-note">+{sourceFacts.length-4} datos en la ficha</small>}</td><td data-label="Revisión"><button className="button button-outline" type="button" disabled={!canReviewImportBatch(row.batch_id)} onClick={()=>openImportReview(row)}>Revisar fila</button></td></tr>;})}{!importRowsOnPage.length&&<tr><td colSpan={6}>{matchingImportCount===0?'No hay coincidencias con estos filtros. Cambia la hoja o limpia la búsqueda.':'No hay filas en esta página; vuelve a la primera o ajusta los filtros.'}</td></tr>}</tbody></table><div className="inventory-import-pagination"><button className="button button-outline" type="button" disabled={importPage===0} onClick={()=>setImportPage(page=>Math.max(0,page-1))}>Anterior</button><span>Mostrando {importRows.length} de {matchingImportCount} resultados{importSheet!=='Todas'?` en ${importSheet}`:''} · {pendingImportCount} pendientes en total.</span><button className="button button-outline" type="button" disabled={importPage+1>=importPages} onClick={()=>setImportPage(page=>Math.min(importPages-1,page+1))}>Siguiente</button></div></div></section>}
    {activeSection==='counts'&&canManageInventory&&<section id="inventory-counts" tabIndex={-1} className="panel inventory-guided-count"><div className="panel-heading"><div><span className="eyebrow">CONCILIACIÓN FÍSICA</span><h3>Conteos físicos</h3><p>{pendingPhysicalCount} artículos siguen pendientes de conteo físico real. {provisionalItems.length?`${provisionalQuantity} unidades tienen saldo inicial intencional; el POS no las considera existencia disponible hasta conciliar.`:''} Las diferencias o movimientos posteriores se revisan antes de actualizar existencias.</p></div>{!countSession&&<button type="button" className="button button-dark" onClick={startGuidedCount} disabled={!countQueue.length||branch==='Todas'||countBusy}><ClipboardCheck size={16}/> {pendingPhysicalCount?'Iniciar conteo':'Nuevo conteo'} ({countQueue.length})</button>}</div>
    {!countSession&&<div className="inventory-counts-scope-bar" aria-label="Alcance del conteo físico">
      <div className="inventory-counts-scope-fields">
        <label><span>Sucursal a contar</span><select aria-label="Sucursal para conteo físico" value={branch} onChange={e=>setBranch(e.target.value)}><option value="Todas">Selecciona una sucursal…</option>{editableBranchNames.map(b=><option key={b} value={b}>{b}</option>)}</select></label>
        <label><span>Área</span><select aria-label="Área para conteo físico" value={area} onChange={e=>setArea(e.target.value)}><option value="Todas">Todas las áreas</option>{areas.map(a=><option key={a} value={a}>{a}</option>)}</select></label>
      </div>
      <div className="inventory-counts-branch-pills" role="group" aria-label="Elegir sucursal rápida para conteo">
        {editableBranchNames.map(b=>{
          const branchItems=scopedItems.filter(item=>!item.archived&&item.customFields?.inventory_model!=='roll'&&item.branch===b&&item.branchId&&canEditInventory(item.branchId)&&item.variantId&&(area==='Todas'||item.area===area));
          const branchPending=branchItems.filter(item=>item.sourceStatus).length;
          return <button key={b} type="button" aria-pressed={branch===b} onClick={()=>setBranch(b)} className="inventory-counts-branch-pill">
            <span>{b}</span>
            <b>{branchItems.length}</b>
            {branchPending>0&&<small>{branchPending} sin contar</small>}
          </button>;
        })}
      </div>
      <p className="inventory-counts-scope-hint" role="status">
        {branch==='Todas'
          ? 'Elige una sucursal arriba para habilitar el recorrido de conteo físico.'
          : `${countQueue.filter(item=>item.branch===branch).length} artículo(s) listos para contar en ${branch}${area!=='Todas'?` · ${area}`:''}.`}
      </p>
    </div>}
    {countSession&&countItem&&<form className="guided-count-card" onSubmit={saveGuidedCount}><div className="guided-count-progress"><div className="guided-count-progress-meta"><b>Avance del conteo</b><small>{countCompleted} de {countSession.ids.length} revisados · {Math.max(0,countSession.ids.length-countCompleted)} pendientes</small></div><div className="guided-count-progress-bar" role="progressbar" aria-label="Avance del conteo físico" aria-valuemin={0} aria-valuemax={countSession.ids.length} aria-valuenow={countCompleted} aria-valuetext={`${countCompleted} de ${countSession.ids.length} revisados`}><i style={{width:`${countProgress}%`}}/></div><button type="button" className="text-link" onClick={cancelGuidedCount} disabled={countBusy}>Cerrar recorrido</button></div><div className="guided-count-product">{countItem.referenceImageUrl?<img src={countItem.referenceImageUrl} alt={`Referencia de ${countItem.name}`}/>:<span className="guided-count-placeholder"><Boxes size={22}/></span>}<div><h4>{countItem.name}{countItem.variant?` · ${countItem.variant}`:''}</h4><p>{countItem.sku||countItem.variantSku||countItem.id} · {countItem.area} · {countItem.branch}</p><small>{countItem.location||'Ubicación sin registrar'} · {countItem.unit}</small><small>{countItem.openingBalanceIntentional?`Saldo provisional al abrir: ${countSession.expected[countSession.index]??countItem.quantity} ${countItem.unit} · no es referencia física`:countSession.expected[countSession.index]===null?'Sin saldo registrado al abrir; este es el primer conteo para la ubicación.':`Saldo registrado al abrir: ${countSession.expected[countSession.index]} ${countItem.unit}`}</small></div><span className="inventory-status pending">Conteo físico</span></div><p className="guided-count-actor" role="status">El conteo se registrará automáticamente a nombre de <strong>{countActorLabel}</strong>.</p><aside className="guided-count-movement-context" aria-labelledby="guided-count-movement-title"><div className="guided-count-movement-heading"><div><span className="eyebrow">TRAZABILIDAD DE ESTA UBICACIÓN</span><h4 id="guided-count-movement-title">Movimientos desde que se abrió el conteo</h4><p>{countItem.branch} · {countItem.location||'MAIN'} · {countMovementContext.openedAt?new Intl.DateTimeFormat('es-EC',{dateStyle:'medium',timeStyle:'short'}).format(new Date(countMovementContext.openedAt)):countMovementContext.status==='loading'?'Consultando fecha de apertura…':'Sesión de conteo'}</p></div><button type="button" className="button button-outline" onClick={()=>setCountMovementRefresh(value=>value+1)} disabled={countMovementContext.status==='loading'}>Actualizar</button></div>{countMovementContext.status==='loading'?<p className="guided-count-movement-state" role="status">Buscando cambios de stock posteriores a la apertura…</p>:countMovementContext.status==='error'?<p className="guided-count-movement-state is-error" role="status">No se pudo consultar la bitácora. El conteo sigue disponible. {countMovementContext.error}</p>:countMovementContext.total===0?<p className="guided-count-movement-state">No hay movimientos registrados para este artículo desde la apertura.</p>:<><p className="guided-count-movement-summary">{countMovementContext.total} movimiento{countMovementContext.total===1?'':'s'} registrado{countMovementContext.total===1?'':'s'} · mostrando los más recientes</p><ul className="guided-count-movement-list">{countMovementContext.events.map((event:any)=><li key={event.id}><span className="guided-count-movement-kind">{countMovementLabels[event.movement_type]||event.movement_type}</span><b className={Number(event.quantity_delta)>0?'is-in':'is-out'}>{Number(event.quantity_delta)>0?'+':''}{Number(event.quantity_delta).toLocaleString('es-EC',{maximumFractionDigits:3})} {countItem.unit}</b><small>{event.reason||event.reference_type||'Movimiento de inventario'} · {new Intl.DateTimeFormat('es-EC',{dateStyle:'short',timeStyle:'short'}).format(new Date(event.created_at))}</small></li>)}</ul><p className="guided-count-movement-note">El saldo de apertura no descuenta estos movimientos automáticamente. Considera cuándo ocurrió cada uno respecto al conteo físico.</p></>}</aside><div className="guided-count-fields"><label>Cantidad observada<input autoFocus required type="number" min="0" step={inventoryUnitIsDiscrete(countItem.unit)?'1':'any'} value={countSession.quantity} onChange={event=>setCountSession({...countSession,quantity:event.target.value})} placeholder="Incluye 0 si está agotado"/></label><label>{countDelta!==null&&countDelta!==0?'Motivo de la diferencia (obligatorio)':'Nota de conteo (opcional)'}<input value={countSession.reason} onChange={event=>setCountSession({...countSession,reason:event.target.value})} required={countDelta!==null&&countDelta!==0} minLength={countDelta!==null&&countDelta!==0?8:undefined} maxLength={1000} placeholder={countDelta!==null&&countDelta!==0?'Ej. consumo durante el conteo, material dañado, error de ubicación…':'Puedes añadir un detalle del conteo'}/></label>{countDelta!==null&&<p className={'guided-count-variance '+(countDelta===0?'is-match':countDelta<0?'is-short':'is-over')} role="status" aria-live="polite">{countDelta===0?'Coincide con el saldo al abrir':(countDelta<0?'Faltan ':'Sobran ')+Math.abs(countDelta).toLocaleString('es-EC',{maximumFractionDigits:3})+' '+(countItem.unit||'')+' frente al saldo al abrir'+(countDelta!==0?'. Explica la diferencia antes de guardar.':'')}</p>}<button type="submit" className="button button-dark" disabled={countBusy}>{countBusy?'Guardando…':(countDelta===null||countDelta!==0||countMovementContext.total>0||countMovementContext.status==='error')?'Revisar y aplicar':countSession.index+1===countSession.ids.length?'Guardar y terminar':'Guardar y siguiente'}</button><button type="button" className="button button-outline" onClick={advanceGuidedCount} disabled={countBusy}>Omitir por ahora</button></div></form>}</section>}
    {activeSection==='stock'&&low.length>0&&<div className="inventory-alert"><CircleAlert size={17}/><div><b>{low.length} saldos requieren atención</b><small>{low.slice(0,4).map(i=>`${i.name}${i.variant?` · ${i.variant}`:''}`).join(' · ')}{low.length>4?' · y más':''}</small></div></div>}
    {activeSection==='catalog'&&<Dialog className="inventory-variant-repair-dialog" open={Boolean(variantRepairTarget)} onOpenChange={open=>{if(!open&&!variantRepairBusy)setVariantRepairTarget(null);}} title="Completar ficha incompleta" description="Crea una variante para que el artículo aparezca en existencias y pueda entrar a un conteo." footer={<><button type="button" className="button button-outline" onClick={()=>setVariantRepairTarget(null)} disabled={variantRepairBusy}>Cancelar</button><button className="button button-dark" type="submit" form="inventory-variant-repair-form" disabled={variantRepairBusy||Boolean(variantRepairIdentityConflicts.skuMatches.length||variantRepairIdentityConflicts.nameVariantMatches.length)}>{variantRepairBusy?'Guardando…':'Crear variante pendiente'}</button></>}>
      {variantRepairTarget&&<form id="inventory-variant-repair-form" className="inventory-variant-repair-form" onSubmit={saveVariantRepair}><div className="inventory-variant-repair-parent"><span className="inventory-catalog-integrity-icon"><Boxes size={18}/></span><div><b>{variantRepairTarget.name}</b><small>{variantRepairTarget.sku} · {variantRepairTarget.base_unit||'unidad'}</small></div></div><InventoryIdentityConflictNotice conflicts={variantRepairIdentityConflicts} identity={{name:variantRepairTarget.name,variant:variantRepairDraft.label,sku:variantRepairDraft.sku}} onOpenExisting={openMetadataEditor}/><label>Nombre o especificación de la variante<input autoFocus required maxLength={120} value={variantRepairDraft.label} onChange={event=>setVariantRepairDraft(current=>({...current,label:event.target.value}))} placeholder="Ej. presentación, tamaño, color o modelo"/></label><label>SKU de la variante<input required maxLength={100} value={variantRepairDraft.sku} onChange={event=>setVariantRepairDraft(current=>({...current,sku:event.target.value}))} placeholder="Código único del artículo"/></label><label>Sucursal para el primer conteo<select required value={variantRepairDraft.branchId} onChange={event=>setVariantRepairDraft(current=>({...current,branchId:event.target.value}))}><option value="">Selecciona una sucursal</option>{(data.branches||[]).filter((branch:any)=>branch.active!==false).map((branch:any)=><option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><div className="inventory-variant-repair-notice"><CircleAlert size={16}/><span>Se creará como <b>pendiente de conteo</b>. No se registra cantidad, recepción ni movimiento; completa después el conteo físico en la sucursal elegida.</span></div></form>}
    </Dialog>}
    <Dialog className="inventory-variant-repair-dialog inventory-catalog-variant-dialog" open={Boolean(catalogVariantSetupTarget)} onOpenChange={open=>{if(!open&&!catalogVariantSetupBusy)setCatalogVariantSetupTarget(null);}} title="Agregar variante de existencias" description="Crea otra variante dentro de la ficha de inventario vinculada. Cada combinación tendrá su propio saldo y conteo." footer={<><button type="button" className="button button-outline" onClick={()=>setCatalogVariantSetupTarget(null)} disabled={catalogVariantSetupBusy}>Cancelar</button><button className="button button-dark" type="submit" form="inventory-catalog-variant-form" disabled={catalogVariantSetupBusy||Boolean(catalogVariantSetupIdentityConflicts.skuMatches.length||catalogVariantSetupIdentityConflicts.nameVariantMatches.length)}>{catalogVariantSetupBusy?'Guardando…':'Crear variante pendiente'}</button></>}>
      {catalogVariantSetupTarget&&<form id="inventory-catalog-variant-form" className="inventory-variant-repair-form inventory-catalog-variant-form" onSubmit={saveCatalogVariantSetup}>
        <div className="inventory-variant-repair-parent"><span className="inventory-catalog-integrity-icon"><Boxes size={18}/></span><div><b>{catalogVariantSetupTarget.product.name}</b><small>{catalogVariantSetupTarget.itemName} · {catalogVariantSetupTarget.itemSku} · {catalogVariantSetupTarget.branchName} · MAIN</small></div></div>
        <InventoryIdentityConflictNotice conflicts={catalogVariantSetupIdentityConflicts} identity={{name:catalogVariantSetupTarget.itemName,variant:catalogVariantSetupPreview,sku:catalogVariantSetupSku}} onOpenExisting={openMetadataEditor}/>
        {catalogVariantSetupTarget.generalStock&&<div className="inventory-variant-repair-notice"><CircleAlert size={16}/><span>La variante <b>General</b> seguirá activa y este flujo no cambiará ni desactivará su saldo de <b>{formatInventoryQuantity(catalogVariantSetupTarget.generalStock.quantity,catalogVariantSetupTarget.generalStock.unit)}</b>. {catalogVariantSetupTarget.generalStock.provisional?'Ese saldo es provisional, no está disponible para vender y solo se sumará al total disponible del producto después de confirmar su conteo físico.':'Como ya tiene conteo confirmado, seguirá sumándose al total del producto junto con las nuevas tallas o colores.'}</span></div>}
        <div className="inventory-catalog-variant-fields">
          <label>Nombre de variante<input maxLength={120} value={catalogVariantSetupDraft.label} onChange={event=>setCatalogVariantSetupDraft(current=>({...current,label:event.target.value}))} placeholder="Ej. Camisa · M · azul"/><small>Si lo dejas vacío, se forma con los atributos ingresados.</small></label>
          <label>SKU de variante<input maxLength={100} value={catalogVariantSetupDraft.sku} onChange={event=>setCatalogVariantSetupDraft(current=>({...current,sku:event.target.value}))} placeholder="Automático si se deja vacío"/></label>
          <label>Talla<input maxLength={80} value={catalogVariantSetupDraft.size} onChange={event=>setCatalogVariantSetupDraft(current=>({...current,size:event.target.value}))} placeholder="Escribe la talla real"/></label>
          <label>Color<input maxLength={80} value={catalogVariantSetupDraft.color} onChange={event=>setCatalogVariantSetupDraft(current=>({...current,color:event.target.value}))} placeholder="Escribe el color real"/></label>
          <label>Acabado<input maxLength={100} value={catalogVariantSetupDraft.finish} onChange={event=>setCatalogVariantSetupDraft(current=>({...current,finish:event.target.value}))} placeholder="Opcional"/></label>
          <label>Material<input maxLength={100} value={catalogVariantSetupDraft.material} onChange={event=>setCatalogVariantSetupDraft(current=>({...current,material:event.target.value}))} placeholder="Opcional"/></label>
          <label>Capacidad<input maxLength={100} value={catalogVariantSetupDraft.capacity} onChange={event=>setCatalogVariantSetupDraft(current=>({...current,capacity:event.target.value}))} placeholder="Opcional · tazas, termos…"/></label>
          <label>Modelo<input maxLength={100} value={catalogVariantSetupDraft.model} onChange={event=>setCatalogVariantSetupDraft(current=>({...current,model:event.target.value}))} placeholder="Opcional"/></label>
        </div>
        <label>Otros atributos en formato JSON<textarea rows={4} value={catalogVariantSetupDraft.otherAttributes} onChange={event=>setCatalogVariantSetupDraft(current=>({...current,otherAttributes:event.target.value}))} placeholder={'{"largo":"estándar","estilo":"..."}'}/><small>Usa valores simples (texto, número o verdadero/falso) para que POS los pueda mostrar como etiquetas. No escribas cantidad aquí: el saldo se registrará luego mediante el conteo físico.</small></label>
        <div className="inventory-variant-repair-notice"><CircleAlert size={16}/><span>Se agregará una ficha por variante a la sucursal <b>{catalogVariantSetupTarget.branchName}</b>. Su stock queda <b>pendiente de conteo</b>; no se inventará una cantidad ni se moverá saldo.</span></div>
      </form>}
    </Dialog>
    {activeSection==='catalog'&&<Dialog className="inventory-create-article-dialog" open={showForm} onOpenChange={(open)=>open?setShowForm(true):closeNewItemForm()} title={catalogStockCreateProduct?'Crear ficha y vincular':'Nuevo artículo'} description={catalogStockCreateProduct?`Se preparará una variante General para ${catalogStockCreateProduct.name}. Toda cantidad ingresada se registrará como saldo inicial intencional, no como conteo físico.`:'Se asigna el siguiente ID del área. El saldo queda pendiente hasta registrar el conteo físico.'} footer={<><button type="button" className="button button-outline" onClick={closeNewItemForm}>Cancelar</button><button className="button button-dark" type="submit" form="inventory-create-form" disabled={savingItem||Boolean(draftIdentityConflicts.skuMatches.length||draftIdentityConflicts.nameVariantMatches.length)}>{savingItem?'Guardando…':catalogStockCreateProduct?'Crear y vincular':'Guardar artículo'}</button></>}><form id="inventory-create-form" className="inventory-form inventory-create-form" onSubmit={saveItem}>
        {catalogStockCreateProduct&&<div className="inventory-catalog-create-context"><b>Producto comercial: {catalogStockCreateProduct.name}</b><small>SKU {catalogStockCreateProduct.sku||catalogStockCreateProduct.id}. Se vinculará una variante General. Si ingresas saldo, se registrará como inicial intencional y no como conteo físico confirmado.</small></div>}
        <InventoryIdentityConflictNotice conflicts={draftIdentityConflicts} identity={{name:draft.name,variant:draft.variant,sku:draftSkuPreview,variantSku:draftSkuPreview?`${draftSkuPreview}-01`:''}} onOpenExisting={openMetadataEditor}/>
        <div className="inventory-quick-preset-bar">
          <span className="inventory-quick-preset-label">Plantillas rápidas con un clic:</span>
          <div className="inventory-quick-preset-chips">
            <button type="button" className="inventory-quick-preset-btn" onClick={() => applyQuickTemplate('tintas')}><Droplets size={13} aria-hidden="true" /> Tintas Eco-Solvent / UV</button>
            <button type="button" className="inventory-quick-preset-btn" onClick={() => applyQuickTemplate('rollos')}><Disc size={13} aria-hidden="true" /> Lonas / Vinil (Rollos)</button>
            <button type="button" className="inventory-quick-preset-btn" onClick={() => applyQuickTemplate('planchas')}><Ruler size={13} aria-hidden="true" /> Planchas (Acrílico / MDF / Sintra)</button>
            <button type="button" className="inventory-quick-preset-btn" onClick={() => applyQuickTemplate('insumos')}><SlidersHorizontal size={13} aria-hidden="true" /> Insumos Taller / Ferretería</button>
            <button type="button" className="inventory-quick-preset-btn" onClick={() => applyQuickTemplate('textil')}><Boxes size={13} aria-hidden="true" /> Promocionales / Textil</button>
          </div>
        </div>
        <div className="inventory-form-grid"><label>Artículo<input required value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} placeholder="Ej. Taza metalizada"/></label><label>Variante<input value={draft.variant} onChange={e=>setDraft({...draft,variant:e.target.value})} placeholder="Color, medida, calibre…"/></label><label>Categoría<input list="inventory-category-options" value={draft.category} onChange={e=>setDraft({...draft,category:e.target.value})} placeholder="Elige una sugerida o escribe otra…"/><datalist id="inventory-category-options">{categories.map(value=><option key={value} value={value}/>)}</datalist></label><InventoryOptionPicker label="Tipo" mode="single" value={draft.itemType} options={itemTypeSuggestions} placeholder="Selecciona un tipo" helpText="Elige una sugerencia o escribe una opción nueva." onChange={next=>setDraft({...draft,itemType:String(next)})}/><label>Condición<select value={draft.condition} onChange={e=>setDraft({...draft,condition:e.target.value})}>{['Sin revisar','Buen estado','Regular','Mal estado','En reparación','Retirado'].map(value=><option key={value}>{value}</option>)}</select><small>Describe cómo está el artículo; no cambia sus existencias.</small></label><InventoryOptionPicker label="Etiquetas" mode="multiple" value={draft.tags.split(',').map(tag=>tag.trim()).filter(Boolean)} options={tagSuggestions} placeholder="Busca y selecciona etiquetas" helpText="Puedes agregar hasta 40 etiquetas." onChange={next=>setDraft({...draft,tags:(Array.isArray(next)?next:[next]).join(', ')})}/><label>Área<select value={draft.area} onChange={e=>setDraft({...draft,area:e.target.value})}>{areas.map(x=><option key={x}>{x}</option>)}</select></label><label>Colección<select value={draft.inventoryGroupId} onChange={e=>setDraft({...draft,inventoryGroupId:e.target.value})}><option value="">Inventario principal</option>{inventoryGroups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select><small>La ficha completa se agrupa junta sin duplicar existencias.</small></label><label>Sucursal<select value={draft.branch} onChange={e=>{const nextBranch=e.target.value;setDraft({...draft,branch:nextBranch,location:locationsForBranch(nextBranch)[0]?.code||'MAIN'})}}>{(catalogStockCreateProduct?linkBranchNames:editableBranchNames).map(x=><option key={x}>{x}</option>)}</select><small>{draft.branch.toLowerCase().includes('visual') ? 'Sucursal por defecto: Visual Corp' : `Guardando en ${draft.branch}`}</small></label><label>Ubicación<select required value={draft.location} onChange={e=>setDraft({...draft,location:e.target.value})}>{locationsForBranch(draft.branch).map(location=><option key={location.id} value={location.code}>{location.code} · {location.name}</option>)}</select></label><InventoryOptionPicker label="Unidad base" mode="single" value={draft.unit} options={baseUnitOptions} placeholder="Selecciona una unidad" helpText="Las unidades nuevas quedan disponibles al guardar el artículo." customActionLabel="Otra unidad (escribir y guardar)" customApplyLabel="Usar unidad" customInputPlaceholder="Ej. pieza, plancha…" onChange={next=>setDraft({...draft,unit:String(next)})}/><label>{catalogStockCreateProduct?'Saldo inicial intencional':'Conteo físico confirmado'}<input type="number" min="0" step={inventoryUnitIsDiscrete(draft.unit)?'1':'any'} value={draft.quantity} onChange={e=>setDraft({...draft,quantity:e.target.value})} placeholder="Dejar vacío si no se contó"/><small>{catalogStockCreateProduct?'Se registrará con auditoría y una nota que indica que no es un conteo físico.':'Un cero explícito es un conteo de cero; vacío significa pendiente.'}</small></label><div className="inventory-new-minimum" role="group" aria-label="Mínimo de reposición"><span>Mínimo de reposición</span><label className="inventory-new-minimum-toggle"><input type="checkbox" checked={draft.minimumConfigured} onChange={e=>setDraft({...draft,minimumConfigured:e.target.checked,minimum:e.target.checked?draft.minimum:"0"})}/> Activar alerta</label><input aria-label="Cantidad mínima de reposición" type="number" min="0" step={inventoryUnitIsDiscrete(draft.unit)?'1':'any'} disabled={!draft.minimumConfigured} value={draft.minimum} onChange={e=>setDraft({...draft,minimum:e.target.value,minimumConfigured:true})}/><small>{draft.minimumConfigured?"Compara el disponible con este umbral.":"Sin alerta hasta que definas un mínimo."}</small></div><label>ID / código<input value={draft.sku} onChange={e=>setDraft({...draft,sku:e.target.value})} placeholder="Automático según área"/></label><label className="inventory-notes">Notas<textarea value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})} rows={2}/></label></div><InventoryProductImageGallery images={newProductImages} disabled={savingItem} title="Fotos del producto" libraryImages={inventoryReferenceOptions} onSelectLibraryImage={image=>setDraft(current=>({...current,referenceImageUrl:image.path}))} onChange={images=>{setNewProductImages(images);setDraft(current=>({...current,referenceImageUrl:images.some(image=>image.path===current.referenceImageUrl)?current.referenceImageUrl:''}));}}/><InventorySpecificationFields idPrefix="new-inventory" value={specificationDraft} onChange={setSpecificationDraft} options={specificationOptions}/></form></Dialog>}
    {activeSection==='stock'&&(()=>{
      const hasStockFilters=Boolean(term||collectionFilter!=='main'||branch!=='Todas'||category!=='Todas'||area!=='Todas'||typeFilter!=='Todos'||tagFilter!=='Todos'||statusFilter!=='Todos');
      const clearStockFilters=()=>{setTerm('');setCollectionFilter('main');setInventoryBrandScope('general');setBranch('Todas');setCategory('Todas');setArea('Todas');setTypeFilter('Todos');setTagFilter('Todos');setStatusFilter('Todos');};
      const totalStockCount=mainScopedItems.filter(r=>!r.archived).length;
      const visibleStockCount=visible.filter(r=>!r.archived).length;
      const collectionLabel=collectionFilter==='all'?'Todo el inventario':inventoryGroups.find(g=>g.id===collectionFilter)?.name||collectionFilter;
      return <section id="inventory-items" className="panel inventory-list-panel">
        <div className="inventory-toolbar">
          <label className="search-box"><Search size={16}/><input aria-label="Buscar en existencias por producto, variante o código" value={term} onChange={e=>setTerm(e.target.value)} placeholder="Buscar producto, variante o código"/></label>
          <select aria-label="Filtrar colección de inventario" value={collectionFilter} onChange={e=>{const next=e.target.value;if(next==='all'||next==='main')setInventoryBrandScope('general');else setScopeForInventoryGroup(next);setCollectionFilter(next);}}><option value="main">Colección: Principal y visibles</option><option value="all">Colección: Todo el inventario</option>{inventoryGroups.map(group=><option key={group.id} value={group.id}>{group.name}</option>)}</select>
          <select aria-label="Filtrar por sucursal" value={branch} onChange={e=>setBranch(e.target.value)}><option value="Todas">Sucursal: Todas</option>{branches.map(x=><option key={x}>{x}</option>)}</select>
          <select aria-label="Filtrar por categoría" value={category} onChange={e=>setCategory(e.target.value)}><option value="Todas">Categoría: Todas</option>{categories.map(x=><option key={x}>{x}</option>)}</select>
          <select aria-label="Filtrar por área" value={area} onChange={e=>setArea(e.target.value)}><option value="Todas">Área: Todas</option>{areas.map(x=><option key={x}>{x}</option>)}</select>
          <select aria-label="Filtrar por tipo" value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}><option value="Todos">Tipo: Todos</option>{itemTypes.map(value=><option key={value}>{value}</option>)}</select>
          <select aria-label="Filtrar por etiqueta" value={tagFilter} onChange={e=>setTagFilter(e.target.value)}><option value="Todos">Etiqueta: Todas</option>{allTags.map(value=><option key={value}>{value}</option>)}</select>
          <select aria-label="Filtrar por estado" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="Todos">Estado: Todos</option><option value="Sin conteo">Sin conteo físico</option><option value="Agotado">Agotado</option><option value="Reponer">Bajo mínimo</option><option value="Mínimo pendiente">Mínimo pendiente</option><option value="En stock">Disponible</option></select>
          <span className="inventory-results-counter" role="status">Mostrando <b>{visibleStockCount}</b> de {totalStockCount} variantes ({groupedInventory.length} artículos)</span>
          {hasStockFilters&&<button type="button" className="inventory-clear-filters" onClick={clearStockFilters}>Limpiar filtros</button>}
        </div>
        {hasStockFilters&&<div className="inventory-active-filters" role="region" aria-label="Filtros aplicados en existencias">
          <span>Filtros activos:</span>
          {term&&<button type="button" className="inventory-filter-chip" onClick={()=>setTerm('')}>Búsqueda: “{term}” <X size={12} aria-hidden="true"/></button>}
          {collectionFilter!=='main'&&<button type="button" className="inventory-filter-chip" onClick={()=>{setCollectionFilter('main');setInventoryBrandScope('general');}}>Colección: {collectionLabel} <X size={12} aria-hidden="true"/></button>}
          {branch!=='Todas'&&<button type="button" className="inventory-filter-chip" onClick={()=>setBranch('Todas')}>Sucursal: {branch} <X size={12} aria-hidden="true"/></button>}
          {category!=='Todas'&&<button type="button" className="inventory-filter-chip" onClick={()=>setCategory('Todas')}>Categoría: {category} <X size={12} aria-hidden="true"/></button>}
          {area!=='Todas'&&<button type="button" className="inventory-filter-chip" onClick={()=>setArea('Todas')}>Área: {area} <X size={12} aria-hidden="true"/></button>}
          {typeFilter!=='Todos'&&<button type="button" className="inventory-filter-chip" onClick={()=>setTypeFilter('Todos')}>Tipo: {typeFilter} <X size={12} aria-hidden="true"/></button>}
          {tagFilter!=='Todos'&&<button type="button" className="inventory-filter-chip" onClick={()=>setTagFilter('Todos')}>Etiqueta: {tagFilter} <X size={12} aria-hidden="true"/></button>}
          {statusFilter!=='Todos'&&<button type="button" className="inventory-filter-chip" onClick={()=>setStatusFilter('Todos')}>Estado: {statusFilter} <X size={12} aria-hidden="true"/></button>}
          <button type="button" className="inventory-filter-chip is-reset" onClick={clearStockFilters}>Limpiar todos</button>
        </div>}
        <InventoryPager data={stockPages} noun="grupos"/>
        <div className="table-wrap inventory-table-wrap"><table><thead><tr><th>Artículo / ID</th><th>Sucursal · área</th><th>Ubicación</th><th>Existencia (Disp / Fís / Res)</th><th>Mínimo</th>{canSeeCosts&&<th>Costo unitario</th>}<th>Estado</th><th>Acciones</th></tr></thead><tbody>{stockPages.rows.map(group=>group.rows.length>1?renderInventoryGroup(group):renderInventoryRow(group.rows[0]))}</tbody></table>{!visible.length&&<div className="inventory-empty"><p>{inventoryBrandScope==='giga'?'El inventario de Giga aún está vacío. Cuando ingreses sus artículos, aparecerán aquí separados de Visual.':'No hay artículos con estos filtros. Agrega uno, importa una fuente revisada o limpia los filtros activos.'}</p>{hasStockFilters&&<button type="button" className="button button-outline" onClick={clearStockFilters}>Limpiar filtros</button>}</div>}</div>
        <InventoryPager data={stockPages} noun="grupos" bottom/>
      </section>;
    })()}
    {activeSection==='movements'&&<section id="inventory-movements" tabIndex={-1} className="panel inventory-events">
      <div className="panel-heading"><div><span className="eyebrow">TRAZABILIDAD POR UBICACIÓN</span><h3>Historial de movimientos</h3><p>Revisa qué cambió, dónde ocurrió y quién lo registró.</p></div><span className="muted-count">{filteredMovementEvents.length} de {scopedEvents.length} movimientos</span></div>
      <div className="inventory-movement-toolbar" role="search" aria-label="Filtrar historial de movimientos">
        <label className="inventory-movement-search"><Search size={15}/><input aria-label="Buscar en movimientos" value={movementSearch} onChange={event=>setMovementSearch(event.target.value)} placeholder="Artículo, código, motivo o referencia"/></label>
        <select aria-label="Filtrar movimientos por sucursal" value={movementBranchFilter} onChange={event=>setMovementBranchFilter(event.target.value)}><option value="Todas">Todas las sucursales</option>{movementBranches.map(value=><option key={value}>{value}</option>)}</select>
        <select aria-label="Filtrar movimientos por ubicación" value={movementLocationFilter} onChange={event=>setMovementLocationFilter(event.target.value)}><option value="Todas">Todas las ubicaciones</option>{movementLocations.map(value=><option key={value}>{value}</option>)}</select>
        <select aria-label="Filtrar movimientos por tipo" value={movementTypeFilter} onChange={event=>setMovementTypeFilter(event.target.value)}><option value="Todos">Todos los tipos</option>{movementTypes.map(value=><option key={value} value={value}>{value.replaceAll('_',' ')}</option>)}</select>
        {(movementSearch||movementBranchFilter!=='Todas'||movementLocationFilter!=='Todas'||movementTypeFilter!=='Todos')&&<button className="button button-outline inventory-movement-clear" type="button" onClick={()=>{setMovementSearch('');setMovementBranchFilter('Todas');setMovementLocationFilter('Todas');setMovementTypeFilter('Todos');}}>Limpiar</button>}
      </div>
      {filteredMovementEvents.length?filteredMovementEvents.slice(0,movementVisibleCount).map(ev=>{const item=items.find(candidate=>candidate.variantId===ev.itemId);const delta=Number(ev.quantityDelta??0);return <article className="inventory-event-row" key={ev.id}><span className="inventory-event-icon"><ArrowLeftRight size={15}/></span><div className="inventory-event-copy"><b>{ev.itemName}</b><div className="inventory-event-context"><span>{ev.type.replaceAll('_',' ')}</span><span>{ev.branch||'Sucursal no disponible'}</span><span>{ev.location||'MAIN'}</span><span>{formatDate(ev.createdAt)}</span></div><small>{ev.actor}{ev.reason?` · ${ev.reason}`:''}{ev.from&&ev.to?` · ${ev.from} → ${ev.to}`:''}{ev.reference?` · Ref. ${String(ev.reference).slice(0,8)}`:''}{ev.shortage?` · faltante ${ev.shortage}`:''}</small><button type="button" className="button button-outline inventory-event-document-button" onClick={() => setHistoryMovementReceipt({
        type: delta > 0 ? 'entrada' : delta < 0 ? 'consumo' : 'ajuste',
        itemName: [ev.itemName,item?.variant].filter(Boolean).join(' · '),
        location: [ev.branch,ev.location||'MAIN'].filter(Boolean).join(' · '),
        quantityLabel: formatInventoryQuantity(Math.abs(delta),item?.unit||ev.unit),
        movementId: ev.id, sku: item?.variantSku||item?.sku, movementLabel: ev.type.replaceAll('_',' '),
        recordedAt: ev.createdAt, actor:ev.actor, reason:ev.reason, reference:ev.reference,
      })}><ClipboardList size={13}/> Ver comprobante</button></div><strong className={delta>0?'is-positive':delta<0?'is-negative':'is-neutral'}>{delta>0?'+':delta<0?'−':'±'}{Math.abs(delta).toLocaleString('es-EC',{maximumFractionDigits:3})} {item?.unit||ev.unit||''}</strong></article>;}):<div className="inventory-empty">{scopedEvents.length?'No hay movimientos que coincidan con estos filtros.':'El historial empezará cuando se registre el primer movimiento.'}</div>}
      {(filteredMovementEvents.length>movementVisibleCount||(events.length>=500&&!movementHistoryExhausted))&&<div className="inventory-movement-more">
        {filteredMovementEvents.length>movementVisibleCount ? (
          <button type="button" className="button button-outline" onClick={()=>{
            const nextCount=movementVisibleCount+100;
            setMovementVisibleCount(nextCount);
            if(!movementHistoryExhausted&&events.length>=500&&nextCount>=events.length-50){
              void loadMoreMovements(false);
            }
          }}>Mostrar más</button>
        ) : (
          <button type="button" className="button button-outline" onClick={()=>void loadMoreMovements(true)} disabled={movementPageBusy}>{movementPageBusy?'Cargando…':'Cargar 100 movimientos anteriores'}</button>
        )}
      </div>}
    </section>}

    {activeSection==='counts'&&!canManageInventory&&<div className="panel inventory-empty">Tu perfil tiene acceso de solo lectura y no puede iniciar conteos físicos.</div>}
    {activeSection==='imports'&&pendingImportCount===0&&<div className="panel inventory-empty">No hay filas de importación pendientes de revisar.</div>}
    {reviewEditor&&canReviewImportBatch(reviewEditor.batchId)&&<div className="inventory-modal-backdrop" role="presentation" onMouseDown={event=>{if(!reviewBusy&&event.target===event.currentTarget)setReviewEditor(null)}}><form className="inventory-modal inventory-review-modal" onSubmit={reviewImportRow}><header><div><span className="eyebrow">REVISIÓN DE PROCEDENCIA</span><h3>{inventoryImportSourceIdentity(reviewEditor.candidate,reviewEditor.raw,reviewEditor.sourceSheet).name}</h3><p>{reviewImportBranchName?`${reviewImportBranchName} · `:''}{reviewEditor.sourceFile} · {reviewEditor.sourceSheet}, fila {reviewEditor.sourceRow} · ID fuente {reviewEditor.candidate?.legacyCode||reviewEditor.raw?.Id||'sin ID'}</p><small className={`inventory-import-identity inventory-import-identity-${inventoryImportSourceIdentity(reviewEditor.candidate,reviewEditor.raw,reviewEditor.sourceSheet).kind}`}>{inventoryImportSourceIdentity(reviewEditor.candidate,reviewEditor.raw,reviewEditor.sourceSheet).origin}</small></div><button className="icon-button" type="button" aria-label="Cerrar" onClick={()=>setReviewEditor(null)}><Plus size={18}/></button></header><section className="inventory-review-source-card" aria-label="Datos de inventario de la fuente"><b>Datos reconocidos de la fuente</b>{inventoryImportSourceFacts(reviewEditor.raw,reviewEditor.sourceSheet).length?<dl>{inventoryImportSourceFacts(reviewEditor.raw,reviewEditor.sourceSheet).map(fact=><div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>:<p>No se reconocieron campos de cantidad, stock, estado u observaciones en esta fila.</p>}<small>Son valores originales de referencia. No cambian existencias ni reemplazan un conteo físico.</small></section><details><summary>Ver registro fuente original</summary><pre>{JSON.stringify(reviewEditor.raw,null,2)}</pre></details><label>Decisión<select value={reviewEditor.decision} onChange={event=>setReviewEditor({...reviewEditor,decision:event.target.value,variantId:event.target.value==='mapped'?reviewEditor.variantId:''})}><option value="mapped">Vincular a una variante existente</option><option value="ignored">Excluir de inventario activo</option></select></label>{reviewEditor.decision==='mapped'&&<><div className="inventory-review-scope-note"><span>{reviewSourceScope?`Alcance de la fuente: ${reviewSourceScope==='giga'?'Giga':'Visual'}`:'No se pudo inferir el alcance de esta fuente'}</span><small>{reviewScopedVariants.length} variantes activas disponibles para cotejar.</small></div>{reviewSuggestedVariants.length>0&&<div className="inventory-review-suggestions"><b>Coincidencias exactas sugeridas · confirma antes de vincular</b>{reviewSuggestedVariants.map(item=><button key={item.variantId} type="button" className="button button-outline" onClick={()=>setReviewEditor({...reviewEditor,variantId:item.variantId})}><span>{item.name}{item.variant?` · ${item.variant}`:''}</span><small>{item.sku||item.variantSku} · {reviewSourceCode&&[item.sku,item.variantSku].some(value=>normalizeImportLookup(value)===reviewSourceCode)?'Código exacto':'Nombre exacto · verifica la variante'}</small></button>)}</div>}<label>Buscar por artículo, variante o SKU<input type="search" value={reviewVariantSearch} onChange={event=>setReviewVariantSearch(event.target.value)} placeholder="Escribe nombre, color, medida o código"/></label><label>Variante real<select required disabled={!reviewVisibleVariants.length} value={reviewEditor.variantId} onChange={event=>setReviewEditor({...reviewEditor,variantId:event.target.value})}><option value="">Seleccionar artículo y variante</option>{reviewVisibleVariants.map(item=><option key={item.variantId} value={item.variantId}>{item.name}{item.variant?` · ${item.variant}`:''} · {item.sku||item.variantSku} · {item.area}</option>)}</select><small>{reviewVisibleVariants.length?`Se muestran ${reviewVisibleVariants.length} de ${reviewScopedVariants.length} variantes del alcance de origen. Vincular la fuente no agrega unidades ni confirma existencias.`:reviewSourceScope==='giga'?'No hay variantes Giga activas para vincular. Crea primero el artículo con alcance Giga; no lo relaciones con Visual Corp.':reviewScopedVariants.length?'No hay coincidencias. Prueba con otra parte del nombre o SKU.':'No hay variantes activas en este alcance; crea o activa el artículo antes de revisar la fila.'}</small></label></>}<label>Nota de revisión<textarea maxLength={1000} required={reviewEditor.decision==='ignored'} value={reviewEditor.note} onChange={event=>setReviewEditor({...reviewEditor,note:event.target.value})} placeholder={reviewEditor.decision==='ignored'?'Motivo obligatorio para excluir esta fila':'Nota opcional sobre el match o los datos pendientes'} rows={3}/></label><div className="inventory-review-notice"><CircleAlert size={17}/><span>El saldo de inventario cambia solo después de registrar un conteo físico confirmado o un movimiento de recepción.</span></div><footer><button type="button" className="button button-outline" onClick={()=>setReviewEditor(null)}>Cancelar</button><button className="button button-outline" type="submit" name="reviewAction" value="save-next" data-review-next disabled={reviewBusy||!canReviewImportBatch(reviewEditor.batchId)||(reviewEditor.decision==='mapped'&&(!reviewEditor.variantId||!reviewScopedVariants.length))}>{reviewBusy?'Guardando…':'Guardar y siguiente'}</button><button className="button button-dark" type="submit" disabled={reviewBusy||!canReviewImportBatch(reviewEditor.batchId)||(reviewEditor.decision==='mapped'&&(!reviewEditor.variantId||!reviewScopedVariants.length))}>{reviewBusy?'Guardando…':'Guardar revisión auditada'}</button></footer></form></div>}
    {costEdit&&canEditCosts&&canViewCost(costEdit.branchId)&&<div className="inventory-modal-backdrop" onMouseDown={event=>{if(!costBusy&&event.target===event.currentTarget)setCostEdit(null)}}><form className="inventory-modal" onSubmit={saveCost}><h3>Costo privado · {costEdit.name}</h3><p>Este dato está disponible para perfiles con permiso de consulta de costos.</p><label>Costo unitario (USD)<input autoFocus type="number" min="0" step="0.0001" required value={costEdit.unitCost} onChange={e=>setCostEdit({...costEdit,unitCost:e.target.value})}/></label><label>Proveedor<input value={costEdit.supplierName} onChange={e=>setCostEdit({...costEdit,supplierName:e.target.value})} placeholder="Opcional"/></label><footer><button type="button" className="button button-outline" onClick={()=>setCostEdit(null)} disabled={costBusy}>Cancelar</button><button className="button button-dark" type="submit" disabled={costBusy}>{costBusy?'Guardando…':'Guardar costo'}</button></footer></form></div>}    {movement && (items.some(item => item.id === movement.itemId && item.branchId && canEditInventory(item.branchId)) ||
      (pendingExpress.current && canEditInventory(pendingExpress.current.request.p_branch_id))) && (
      <InventoryMovementModal
        movement={movement}
        item={items.find(i => i.id === movement.itemId) ?? pendingExpress.current?.item}
        branches={editableBranchNames}
        busy={transferBusy}
        retryLocked={expressRetryLocked}
        error={movement.express ? expressError : undefined}
        onChange={next => { setExpressError(''); setMovement(next); }}
        onClose={() => { if (!pendingExpress.current) setMovement(null); }}
        onSubmit={applyMovement}
        defaultActor={user?.email?.split('@')[0] || 'Esteban'}
        currentUserLabel={countActorLabel}
        locationsForBranch={locationsForBranch}
      />
    )}
    {detailItem && (!movement || !canEditInventory(detailItem.branchId ?? null)) && <InventoryItemDetail
      item={detailItem}
      organizationId={organizationId}
      userId={user?.id}
      canManage={Boolean(detailItem.branchId&&canEditInventory(detailItem.branchId))}
      canSeeCosts={canViewCost(detailItem.branchId??null)}
      onClose={()=>setDetailItemId(null)}
      onMovement={openItemMovement}
    />}
    {historyMovementReceipt && <InventoryMovementReceipt {...historyMovementReceipt} onClose={() => setHistoryMovementReceipt(null)}/>}
    {movementReceipt && <InventoryMovementReceipt
      {...movementReceipt}
      busy={transferBusy}
      onClose={() => setMovementReceipt(null)}
      onHistory={() => {
        setMovementReceipt(null);
        setMovementSearch('');
        setMovementBranchFilter('Todas');
        setMovementLocationFilter('Todas');
        setMovementTypeFilter('Todos');
        openWorkshopSection('movements');
      }}
      onRepeat={() => {
        setQuickMode(movementReceipt.type);
        setMovementReceipt(null);
      }}
    />}
    {canManageInventory && quickMode && (
      <Suspense fallback={null}>
        <InventoryQuickMobilePad
          initialMode={quickMode}
          items={scopedItems.filter(item => item.branchId && canEditInventory(item.branchId) && item.variantId && !item.archived
            && item.customFields?.inventory_model !== 'roll')}
          onClose={() => setQuickMode(null)}
          onSelect={(item, type) => {
            setQuickMode(null);
            openItemMovement(item, type);
          }}
        />
      </Suspense>
    )}
    {showCmykBatchModal && (
      <InventoryCmykBatchModal
        open={showCmykBatchModal}
        onClose={() => setShowCmykBatchModal(false)}
        organizationId={organizationId}
        branches={editableBranches}
        categories={data.inventoryCategories || []}
        areas={data.areas || []}
        printers={liveCmykPrinters.length ? liveCmykPrinters : dataPrinterNames.length ? dataPrinterNames : DEFAULT_CMYK_PRINTERS}
        onSuccess={async () => {
          await refreshRemote();
        }}
        onNotice={flash}
      />
    )}
  </div>;
}

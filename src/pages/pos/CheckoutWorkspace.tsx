import { validateVisit } from '../../lib/workshopAgenda';
import { matchesRate, rateTier, type RateFilter } from '../../lib/rateFilter';
import { resolveCustomerPricingForCart } from '../admin/customerIntelligenceModel';
const POSFastSellAssist = lazy(() => import('./POSFastSellAssist').then((m) => ({ default: m.POSFastSellAssist })));
import { useCommercialStock } from '../../app/useCommercialStock';
import React, { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, BadgeCheck, Boxes, BriefcaseBusiness, CalendarDays, ChartNoAxesCombined, Check, CheckCircle2, ChevronDown, ChevronRight, ChevronUp, CircleHelp, ClipboardList, Copy, Database, FileText, Globe2, History, Image, LayoutDashboard, Link2, LogOut, Megaphone, Menu, Minus, Package, Pencil, Plus, Route, Ruler, Search, Settings2, ShoppingBag, ShoppingCart, Sparkles, Store, Tag, Trash2, TriangleAlert, Truck, Users, Wallet, X } from 'lucide-react';
import { AppFrame, PageHeading, StatCard } from '../../app/layout';
import { EmptyState, StageBadge } from '../../components/feedback';
import { formatDate, formatMoney, useWorkspace } from '../../app/workspace';
import { useSalesAdvisor } from '../../hooks/useSalesAdvisor';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { buildProductWorkflowRecommendations, type FamilyWorkflowRouteRule } from '../../lib/productWorkflowRoutes';
import { QuotePriceComparison } from '../../components/QuotePriceComparison';
import { calculateQuotePrice, getApplicableTier, getQuoteBasis } from '../../lib/quotePricing';
import { QuantityPriceTable } from '../../components/ui/QuantityPriceTable';
import { calculatePOSLine, formatPOSLineDescription } from '../../lib/posPricing';
import { resolvePOSProductContext, selectPOSSearchProducts } from '../../lib/posProductSearch';
import { CommercialFinishingControls } from '../../components/CommercialFinishingControls';
import { calculateCommercialFinishing, emptyCommercialFinishing, sanitizeCommercialFinishing, snapshotCommercialFinishing, type CommercialFinishingValue } from '../../lib/commercialFinishing';
import { calculatePOSPaymentBreakdown, clearPendingPOSBalancePayment, createPOSBalancePaymentKey, isDefinitivePOSBalancePaymentError, loadPendingPOSBalancePayments, savePendingPOSBalancePayment, type PendingPOSBalancePayment } from '../../lib/posPayments';
import { prefillPrimaryPaymentAmount } from '../../lib/posQuickSale';
import { summarizeBatchQuoteDeleteResult, toggleQuoteSelection, toggleSelectAllQuotes } from '../../lib/posQuoteBatchDelete';
import { clearProductCartHandoff, readProductCartHandoff, productCartScope } from '../../lib/productCartHandoff';
import { preparePOSPublicRequestLines } from '../../lib/posPublicRequest';
import type { CommercialDocumentKind } from '../../components/CommercialDocumentDetails';
import { Dialog, Kbd, Sheet, useConfirm } from '../../components/ui/OperationalKit';
import type { LabelOrderPayload } from '../../features/tools/label-studio/LabelStudio';
import { getPOSThumbnail } from '../../lib/posThumbnails';
import { UiBadge, UiNotice } from '../../components/ui/DesignSystemPrimitives';
import { useTheme } from '../../app/ThemeProvider';
import { CommercialAssetsEditor } from '../../components/commercial/CommercialAssetsEditor';
import { CommercialAssetsGallery } from '../../components/commercial/CommercialAssetsGallery';
const GoogleMapsPreview = lazy(() => import('../../components/commercial/GoogleMapsPreview').then((m) => ({ default: m.GoogleMapsPreview })));
const FreeMapPinPicker = lazy(() => import('../../components/commercial/FreeMapPinPicker').then((m) => ({ default: m.FreeMapPinPicker })));
import { buildGoogleMapsPinUrl, formatCompactSaleTitle } from '../../lib/posSalePresentation';
import { POSOptionalPanel, POSBriefEditor } from './components/POSOptionalPanel';
import { commercialAssetManifest, persistCommercialAssets, type CommercialAssetDraft } from '../../lib/commercialAssets';
import { posSaleAssetRecovery } from '../../lib/posSaleAssetRecovery';
import { clearPendingPOSCashMovement, createPOSCashMovementKey, loadPendingPOSCashMovement, savePendingPOSCashMovement, type PendingPOSCashMovement } from '../../lib/posCashMovementRecovery';
import { isGoogleMapsUrl, normalizeGoogleMapsUrl } from '../../lib/maps';
import { POSCustomerPicker } from './components/POSCustomerPicker';
import { POSCheckoutSteps, type POSCheckoutStep } from './components/POSCheckoutSteps';
import { POSProductSearch, type POSStockSemanticMeta } from './components/POSProductSearch';
import { POSMeasurementControls } from './components';
import type { QuoteData } from '../../components/ExecutiveQuotePdfModal';
const LabelStudio = lazy(() => import('../../features/tools/label-studio/LabelStudio').then(module => ({ default: module.LabelStudio })));
const CommercialDocumentDetails = lazy(() => import('../../components/CommercialDocumentDetails').then(module => ({ default: module.CommercialDocumentDetails })));
const POSSaleEditorModal = lazy(() => import('./components/POSSaleEditorModal').then(module => ({ default: module.POSSaleEditorModal })));
const ExecutiveQuotePdfModal = lazy(() => import('../../components/ExecutiveQuotePdfModal').then((module) => ({ default: module.ExecutiveQuotePdfModal })));
import { AdvisorProductFavoriteButton } from '../../components/AdvisorProductFavoriteButton';
import { useAdvisorProductFavorites } from '../../hooks/useAdvisorProductFavorites';
import { buildOperationalQuoteWhatsAppMessage, buildPOSWhatsAppMessage, copyTextToClipboard } from '../../lib/whatsapp';
import { getProductionDetails, isProductionWorkflowCode, POSProductionDetails, type ProductionDetailsValue, type ProductionLine, type ProductionWorkflowCode } from './POSProductionDetails';

import { canAdminDeleteSales } from '../../lib/adminCashSalesControl';
import type { AdminDeleteTarget } from '../../components/AdminDeleteRecordModal';
const AdminDeleteRecordModal = lazy(() => import('../../components/AdminDeleteRecordModal').then((m) => ({ default: m.AdminDeleteRecordModal })));
import { consumeCommercialHandoff, resolveAutoOptionChoice, resolveDepositPercent } from '../../lib/commercialHandoff';
import { POSProductionPipelineStrip } from './components/POSProductionPipelineStrip';
import { POSCounterContextBar } from './components/POSCounterContextBar';
import { POSPriceExplanation } from './components/POSPriceExplanation';
import { POSWorkTemplatesBar } from './components/POSWorkTemplatesBar';
const POSQuoteScenarioCompare = lazy(() => import('./components/POSQuoteScenarioCompare').then((m) => ({ default: m.POSQuoteScenarioCompare })));
const POSRollYieldCard = lazy(() => import('./components/POSRollYieldCard').then((m) => ({ default: m.POSRollYieldCard })));
const POSCounterContinuityPanel = lazy(() => import('./components/POSCounterContinuityPanel').then((m) => ({ default: m.POSCounterContinuityPanel })));
import { getPOSCounterNextAction, type POSCounterIssue } from '../../lib/posCounterReadiness';
import {
  deletePOSWorkTemplate,
  loadPOSWorkTemplates,
  resolvePOSWorkTemplate,
  savePOSWorkTemplate,
  type POSWorkTemplate,
} from '../../lib/posWorkTemplates';
import { createPOSSiblingLine } from '../../lib/posSiblingLines';
import { buildPOSLineProductionSummary } from '../../lib/posLineProductionSummary';
import { summarizePOSArtworkPreflight } from '../../lib/posArtworkPreflight';
import { groupParkedOrdersByBranch } from '../../lib/posParkedBoard';
import { summarizePOSMaterialDemandM2 } from '../../lib/rollSpecsCatalog';
import { resolvePOSScanIntent } from '../../lib/posScanIntent';
import { normalizePOSWorkMetadata } from '../../lib/posOrderMetadata';
import { buildPOSAttemptContentSignature, claimPOSAttemptLock, createPOSTabId, releasePOSAttemptLock } from '../../lib/posSaleAttemptCoordination';
import './pos-fulfillment.css';
import './checkout-workspace.css';
import './pos-material-usage.css';

const trackedAccessoryProductIds = new Set(['prod-extras-ojal-peque-o-c-u','prod-extras-ojales-grande-c-u']);
const roundMoney = (value:number) => Math.round((value + Number.EPSILON) * 100) / 100;
const stablePOSJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stablePOSJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value as Record<string, unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>`${JSON.stringify(key)}:${stablePOSJson(item)}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
};
const pluralizePOSUnit = (unit:string) => /^(?:m|mm|cm|km|m2|m²|cm2|cm²|m3|m³|cm3|cm³|kg|g|mg|l|lt|ml|hz)$/i.test(unit.trim())||/s$/i.test(unit)||/[^\p{L}]$/u.test(unit) ? unit : /[aeiouáéó]$/i.test(unit) ? `${unit}s` : `${unit}es`;
const isPOSServiceProduct = (product:any) => product?.productKind==='service'||String(product?.productType||'').trim().toLocaleLowerCase('es')==='service';
const catalogContexts = [
  { kind: 'product', mode: 'quantity', label: 'Prod. unid.' },
  { kind: 'product', mode: 'area', label: 'Prod. m²' },
  { kind: 'service', mode: 'quantity', label: 'Serv. unid.' },
  { kind: 'service', mode: 'area', label: 'Serv. m²' },
] as const;
const POS_WORK_AREA_OPTIONS = [
  { key: 'design', label: 'Diseño', code: 'DIS' },
  { key: 'print', label: 'Impresión', code: 'IMP' },
  { key: 'structure', label: 'Taller · Estructura', code: 'TAL' },
  { key: 'install', label: 'Instalación', code: 'TAL' },
  { key: 'sublimation', label: 'Sublimación', code: 'SUB' },
  { key: 'laser', label: 'Corte Láser', code: 'LAS' },
] as const;
const normalizeCustomerPhone = (value) => { const digits=String(value||'').replace(/\D/g,'');return digits.startsWith('593')&&digits.length===12?`0${digits.slice(3)}`:digits; };
type POSMaterialRequestDraft = { recipeId: string; quantity: string };
const sanitizePOSMaterialRequests = (value: unknown): POSMaterialRequestDraft[] => {
  if (!Array.isArray(value)) return [];
  const unique = new Map<string, POSMaterialRequestDraft>();
  value.slice(0, 25).forEach((entry: any) => {
    const recipeId = String(entry?.recipeId || entry?.recipe_id || '').trim();
    if (!recipeId) return;
    unique.set(recipeId, { recipeId, quantity: String(entry?.quantity ?? '') });
  });
  return [...unique.values()];
};
const sanitizePOSMaterialRequestMap = (value: unknown): Record<string, POSMaterialRequestDraft[]> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([lineKey, requests]) => [String(lineKey), sanitizePOSMaterialRequests(requests)]).filter(([lineKey, requests]) => Boolean(lineKey) && (requests as POSMaterialRequestDraft[]).length > 0));
};
const sanitizePOSCart = (lines: unknown) => {
  if (!Array.isArray(lines)) return [];
  return lines
    .filter((line) => {
      if (!line || typeof line.name !== 'string') return false;
      const quantity = Number(line.quantity);
      const unitPrice = Number(line.unitPrice);
      const baseUnitPrice = Number(line.baseUnitPrice ?? line.unitPrice);
      return Number.isFinite(quantity) && quantity > 0 && Number.isFinite(unitPrice) && unitPrice >= 0 && Number.isFinite(baseUnitPrice) && baseUnitPrice > 0;
    })
    .map((line, index) => ({
      key: String(line.key || `restored-${line.productId || 'custom'}-${index}`),
      productId: String(line.productId || ''),
      name: String(line.name),
      family: String(line.family || ''),
      image: String(line.image || ''),
      mode: line.mode === 'area' ? 'area' : 'quantity',
      quantity: Number(line.quantity),
      billingQuantity: Number(line.billingQuantity) || Number(line.quantity),
      unit: String(line.unit || 'unidad'),
      unitPrice: Number(line.unitPrice),
      baseUnitPrice: Number(line.baseUnitPrice ?? line.unitPrice),
      total: Number(line.total) || Number(line.quantity) * Number(line.unitPrice),
      widthCm: line.widthCm ?? null,
      heightCm: line.heightCm ?? null,
      areaPerPiece: line.areaPerPiece ?? null,
      areaTotal: line.areaTotal ?? null,
      pricingTier: line.pricingTier || 'pvp',
      pricingTierLabel: String(line.pricingTierLabel || 'Normal'),
      optionChoice: String(line.optionChoice || ''),
      inventoryVariantId: String(line.inventoryVariantId || ''),
      lineDiscountPercent: Math.min(100, Math.max(0, Number(line.lineDiscountPercent) || 0)),
      customUnitPriceApplied: Boolean(line.customUnitPriceApplied),
      finishing: sanitizeCommercialFinishing(line.finishing),
      description: String(line.description || line.name),
    }));
};
const sanitizePOSPayments = (rows: unknown) => {
  const validMethods = new Set(['Efectivo','Transferencia','Tarjeta','Otro']);
  if (!Array.isArray(rows)) return [{id:'payment-1',method:'Efectivo',amount:'',reference:'',note:''}];
  const sanitized = rows.slice(0,4).filter((row)=>row&&typeof row==='object').map((row,index)=>({id:String(row.id||`payment-${index+1}`),method:validMethods.has(String(row.method))?String(row.method):'Efectivo',amount:String(row.amount??''),reference:String(row.reference||''),note:String(row.note||'')}));
  return sanitized.length?sanitized:[{id:'payment-1',method:'Efectivo',amount:'',reference:'',note:''}];
};
const sanitizePOSSaleLines = (lines: unknown) => Array.isArray(lines)?lines.filter((line)=>line&&typeof line==='object'&&Number.isFinite(Number(line.quantity))&&Number(line.quantity)>0&&Number.isFinite(Number(line.unit_price))&&Number(line.unit_price)>=0).map((line,index)=>({line_key:String(line.line_key||`legacy-${index}`),catalog_product_id:line.catalog_product_id||null,variant_id:String(line.variant_id||'')||null,sku:String(line.sku||''),description:String(line.description||'Artículo cotizado'),quantity:Number(line.quantity),unit_price:Number(line.unit_price),finishing_options:sanitizeCommercialFinishing(line.finishing_options||line.finishingOptions||line.finishing),material_requests:sanitizePOSMaterialRequests(line.material_requests||line.materialRequests).map((request)=>({recipe_id:request.recipeId,quantity:request.quantity}))})):[];
const getPOSQuoteFinancial = (quote: any) => quote?.items?.find((item:any)=>item?.document_details?.financial)?.document_details?.financial||null;
const getPOSQuoteSaleLines = (quote: any) => {
  const financial = getPOSQuoteFinancial(quote);
  return Array.isArray(quote?.items) ? quote.items.map((item,index) => {
    const quantity=Number(item.quantity);
    const finalLineTotal=Number(item.total)||0;
    const lineSubtotal=financial
      ? Number(item.subtotal ?? (finalLineTotal-(Number(item.discount_amount)||0)-(Number(item.tax_amount)||0)-(Number(item.shipping_share)||0)))||0
      : finalLineTotal;
    const lineDiscount = financial ? Number(item.discount_amount)||0 : 0;
    const lineTax = financial ? Number(item.tax_amount)||0 : 0;
    const lineShipping = financial ? Number(item.shipping_share)||0 : 0;
    const persistedFinishing = item.finishing && typeof item.finishing === 'object' ? item.finishing : {};
    const persistedEyeletUnitPrice = Number(persistedFinishing.eyelet_unit_price ?? persistedFinishing.eyeletUnitPrice);
    const persistedDesignTotal = Number(persistedFinishing.design_total ?? persistedFinishing.designTotal);
    const finishing = calculateCommercialFinishing(item.finishing, Number(item.piece_quantity)||quantity, {
      eyeletSmallPrice: persistedFinishing.eyelet_type === 'small' ? persistedEyeletUnitPrice : undefined,
      eyeletLargePrice: persistedFinishing.eyelet_type === 'large' ? persistedEyeletUnitPrice : undefined,
      designAdaptationPrice: persistedFinishing.design_service === 'adaptation' ? persistedDesignTotal : undefined,
      designFromScratchPrice: persistedFinishing.design_service === 'from_scratch' ? persistedDesignTotal : undefined,
    });
    const baseUnitPrice = Number(item.unit_price??(quantity>0?lineSubtotal/quantity:0))||0;
    return {
      line_key:`quote-${quote.id}-${index}`,catalog_product_id:item.product_id||null,variant_id:item.variant_id||null,sku:item.sku||item.product_id||'',
      name:item.name||item.product_name||'Artículo cotizado',description:String(item.description||''),
      quantity,pieceQuantity:Number(item.piece_quantity)||quantity,totalArea:item.unit==='m²'?quantity:null,
      unit_price:quantity>0?lineSubtotal/quantity:0,widthCm:item.width_cm||null,heightCm:item.height_cm||null,unit:item.unit||'unidad',optionChoice:item.option_choice||'',finishing_options:item.finishing||{},
      base_unit_price:baseUnitPrice,base_subtotal:Math.max(0,roundMoney(lineSubtotal-finishing.total)),
      eyelet_total:finishing.eyeletTotal,eyelet_label:finishing.eyeletType==='none'?'Sin ojales':`${finishing.eyeletTotalCount} ${finishing.eyeletType==='small'?'ojales pequeños':'ojales grandes'}`,
      design_total:finishing.designTotal,design_label:finishing.designLabel,
      subtotal:lineSubtotal,discount_amount:lineDiscount,tax_amount:lineTax,shipping_share:lineShipping,
      line_total:financial?Number(item.total??(lineSubtotal-lineDiscount+lineTax+lineShipping))||0:finalLineTotal,
    };
  }) : [];
};
const sanitizeProductionDetails = (value: unknown): Record<string, ProductionDetailsValue> => {
  if(!value||typeof value!=='object'||Array.isArray(value))return {};
  return Object.fromEntries(Object.entries(value).filter(([key,entry])=>key.length<=150&&entry&&typeof entry==='object').map(([key,entry]:[string,any])=>[key,{workflow_code:isProductionWorkflowCode(entry.workflow_code)?entry.workflow_code:'review',specifications:entry.specifications&&typeof entry.specifications==='object'&&!Array.isArray(entry.specifications)?entry.specifications:{}}]));
};
const posSaleLinesSignature = (lines: unknown) => JSON.stringify(sanitizePOSSaleLines(lines).map(({ material_requests: _requests, ...line }) => line));
function POSFinancialBreakdown({ subtotal, lineDiscount = 0, discount, discountLabel = 'Descuento', taxRate, taxAmount, total, shipping = 0, taxApplied = true, taxLabel = 'Sin factura (sin IVA)', className = '', totalFirst = false }: { subtotal:number; lineDiscount?:number; discount:number; discountLabel?:string; taxRate:number; taxAmount:number; total:number; shipping?:number; taxApplied?:boolean; taxLabel?:string; className?:string; totalFirst?:boolean }) {
  const safeLineDiscount = Math.max(0, roundMoney(lineDiscount));
  const subtotalAfterLineDiscount = Math.max(0, roundMoney(subtotal - safeLineDiscount));
  const taxableSubtotal = Math.max(0, roundMoney(subtotalAfterLineDiscount - discount));
  const totalRow = <div className={`is-total${totalFirst ? ' is-hero-top' : ''}`}><dt>{totalFirst ? 'Total a pagar' : 'Total por cobrar'}</dt><dd className="tabular-num">{formatMoney(total)}</dd></div>;
  return <dl className={`pos-order-financial-breakdown${totalFirst ? ' is-total-first' : ''} ${className}`} aria-label="Desglose del total de la orden">
    {totalFirst && totalRow}
    <div><dt>{safeLineDiscount > 0 ? 'Subtotal bruto' : 'Subtotal'}</dt><dd>{formatMoney(subtotal)}</dd></div>
    {safeLineDiscount > 0 && <>
      <div className="is-discount"><dt>Descuentos de línea</dt><dd>−{formatMoney(safeLineDiscount)}</dd></div>
      <div className="is-subtotal"><dt>Subtotal neto</dt><dd>{formatMoney(subtotalAfterLineDiscount)}</dd></div>
    </>}
    {discount>0&&<div className="is-discount"><dt>{discountLabel}</dt><dd>−{formatMoney(discount)}</dd></div>}
    {discount > 0 && <div className="is-taxable"><dt>{taxApplied ? 'Base imponible' : 'Subtotal tras descuentos'}</dt><dd>{formatMoney(taxableSubtotal)}</dd></div>}
    {taxApplied?<div className="pos-tax-line is-applied"><dt>IVA ({taxRate}%)</dt><dd>+{formatMoney(taxAmount)}</dd></div>:<div className="pos-tax-line is-exempt"><dt>IVA</dt><dd>{taxLabel}</dd></div>}
    {shipping>0&&<div><dt>Envío / otros cargos</dt><dd>{formatMoney(shipping)}</dd></div>}
    {!totalFirst && totalRow}
  </dl>;
}

function getPOSCartLineFinancials(line: any, prices: Record<string, number> = {}) {
  const quantity = Math.max(0, Number(line.quantity) || 0);
  const billingQuantity = Math.max(0, Number(line.billingQuantity) || quantity);
  const finishing = calculateCommercialFinishing(line.finishing, quantity, prices);
  const baseSubtotal = roundMoney(Math.max(0, Number(line.baseUnitPrice ?? line.unitPrice) || 0) * billingQuantity);
  const subtotal = roundMoney(baseSubtotal + finishing.total);
  const rawTotal = Number(line.total ?? quantity * Number(line.unitPrice));
  const total = roundMoney(Math.max(0, Number.isFinite(rawTotal) ? rawTotal : 0));
  const discount = roundMoney(Math.max(0, subtotal - total));
  return { finishing, billingQuantity, baseSubtotal, subtotal, discount, total };
}

function getPOSCartLinePresentation(line: any) {
  const quantity = Math.max(0, Number(line.quantity) || 0);
  const unit = String(line.unit || 'unidad');
  const unitPrice = Math.max(0, Number(line.baseUnitPrice ?? line.unitPrice) || 0);
  const quantityLabel = `${quantity.toLocaleString('es-EC')} ${quantity === 1 ? unit : pluralizePOSUnit(unit)}`;
  const metadata = line.mode === 'area'
    ? [
        line.widthCm && line.heightCm ? `${line.widthCm} × ${line.heightCm} cm` : '',
        `${quantity.toLocaleString('es-EC')} ${quantity === 1 ? 'pieza' : 'piezas'}`,
        `${Number(line.areaTotal || line.billingQuantity || 0).toLocaleString('es-EC', { maximumFractionDigits: 2 })} m²`,
        `${formatMoney(unitPrice)}/m²`,
        line.optionChoice,
      ].filter(Boolean).join(' · ')
    : [quantityLabel, `${formatMoney(unitPrice)}/${unit}`, line.optionChoice].filter(Boolean).join(' · ');
  const description = String(line.description || '').trim();
  const generatedSuffix = ` · ${unit} ${Number(line.unitPrice || 0).toFixed(4)}`;
  const isGeneratedDescription = description.startsWith(`${String(line.name || '').trim()} ·`)
    && (description.endsWith(generatedSuffix)
      || description.includes(' c/u')
      || description.includes(` · ${quantityLabel} ·`)
      || (line.mode === 'area' && description.includes(` · ${quantity.toLocaleString('es-EC')} piezas ·`) && description.includes('m² · $')));
  return { metadata, description: isGeneratedDescription ? '' : description };
}

// Index each immutable stock snapshot once for catalog and availability checks.
const posStockIndexes = new WeakMap<any[], Map<string, any>>();
const getPOSStock = (inventory: any[], variantId: string, branchId: string, location: string) => {
  let index = posStockIndexes.get(inventory);
  if (!index) {
    index = new Map();
    for (const row of inventory) {
      if (row.archived) continue;
      const key = JSON.stringify([row.variantId, row.branchId, row.location]);
      if (!index.has(key)) index.set(key, row);
    }
    posStockIndexes.set(inventory, index);
  }
  return index.get(JSON.stringify([variantId, branchId, location])) || null;
};
const getPOSLinkedVariantStock = (link: any, inventory: any[]) =>
  getPOSStock(inventory, link.inventory_variant_id, link.branch_id, link.location_code || 'MAIN');

const getPOSLinkedVariantLabel = (link: any, inventory: any[]) => {
  const stock = getPOSLinkedVariantStock(link, inventory);
  const attributes = stock?.variantAttributes && typeof stock.variantAttributes === 'object' ? stock.variantAttributes : {};
  const hiddenAttributes = new Set(['source_status','source_status_origin','stock_count_required','physical_count_confirmed_at','physical_count_confirmed_by','initial_branch_id','condition_status','inventory_create_attempt_token']);
  const internalAttributePattern = /(^|_)(source|status|count|cost|price|supplier|branch|organization|user|created|updated|location|stock|reservation|reserved|email|phone)(_|$)/i;
  const detail = Object.entries(attributes)
    .filter(([key, value]) => !hiddenAttributes.has(key) && !key.toLocaleLowerCase('es').startsWith('opening_balance_') && !internalAttributePattern.test(key) && ['string','number','boolean'].includes(typeof value) && value !== null && value !== undefined && String(value).trim())
    .slice(0, 5)
    .map(([key, value]) => `${key.replace(/_/g, ' ')} ${String(value)}`)
    .join(' · ');
  const label = [stock?.variant, detail].filter(Boolean).join(' · ')
    || stock?.variantSku
    || `Variante ${String(link.inventory_variant_id || '').slice(0, 8)}`;
  const sku = stock?.variantSku || stock?.sku;
  const available = stock && !stock.sourceStatus
    ? Number(stock.availableQuantity ?? (Number(stock.quantity || 0) - Number(stock.reservedQuantity || 0)))
    : null;
  const availability = stock?.openingBalanceIntentional
    ? `saldo provisional ${Number(stock.quantity || 0)} ${stock.unit || 'unidad(es)'} · conteo pendiente`
    : available === null ? 'conteo pendiente' : `${available} ${stock.unit || 'unidad(es)'}`;
  return { stock, label, sku, availability, optionLabel: `${label}${sku ? ` · ${sku}` : ''} · ${availability}` };
};

function POSApprovedQuoteSummary({ lines, quoteCode, total, emptyDescription, variantLinks, branchId, inventory, onVariantChange }: {
  lines: any[];
  quoteCode: string;
  total: number;
  emptyDescription?: string;
  variantLinks: any[];
  branchId: string;
  inventory: any[];
  onVariantChange: (lineKey: string, variantId: string) => void;
}) {
  return <section className="pos-cart pos-quote-cart" aria-label="Resumen de cotización">
    <div className="pos-cart-heading">
      <div><span className="eyebrow">COTIZACIÓN APROBADA</span><h3>{quoteCode}</h3></div>
      <strong>{formatMoney(total)}</strong>
    </div>
    {lines.length ? <div className="pos-quote-approved-lines">{lines.map((line, index) => {
      const hasAdjustments = line.discount_amount > 0 || line.tax_amount > 0 || line.shipping_share > 0;
      const links = variantLinks.filter((link) => link.active && link.branch_id === branchId && link.catalog_product_id === line.catalog_product_id);
      const selectedVariantId = String(line.variant_id || '');
      return <article className="pos-quote-approved-card" key={line.line_key}>
        <div className="pos-quote-approved-item">
          <div><small>ARTÍCULO {String(index + 1).padStart(2, '0')}</small><b>{line.name || 'Artículo cotizado'}</b></div>
          <strong aria-label={`Total del artículo: ${formatMoney(line.line_total)}`}>{formatMoney(line.line_total)}</strong>
        </div>
        <small className="pos-quote-approved-meta">
          {line.pieceQuantity || line.quantity} {(line.pieceQuantity || line.quantity) === 1 ? 'pieza' : 'piezas'}
          {line.widthCm && line.heightCm ? ` · ${line.widthCm} × ${line.heightCm} cm` : ''}
          {line.totalArea ? ` · ${Number(line.totalArea).toLocaleString('es-EC', { maximumFractionDigits: 2 })} m²` : ''}
          {line.base_unit_price !== null ? ` · ${formatMoney(line.base_unit_price)}/${line.unit || 'unidad'}` : ''}
          {line.optionChoice ? ` · ${line.optionChoice}` : ''}
        </small>
        {line.description && <small className="pos-quote-approved-description" title={line.description}>{line.description}</small>}
        {links.length > 0 && <div className="pos-quote-inventory-variant" style={{display:'grid',gap:'.35rem',minWidth:0,maxWidth:'100%'}}>
          <label htmlFor={`quote-inventory-variant-${line.line_key}`} style={{display:'grid',gap:'.35rem',minWidth:0}}>Variante para descontar del inventario
            <select style={{width:'100%',minWidth:0,maxWidth:'100%'}} id={`quote-inventory-variant-${line.line_key}`} value={selectedVariantId} onChange={(event) => onVariantChange(line.line_key, event.target.value)}>
              {links.length > 1 && <option value="">Selecciona talla, color o variante</option>}
              {links.map((link) => {
                const option = getPOSLinkedVariantLabel(link, inventory);
                return <option key={link.inventory_variant_id} value={link.inventory_variant_id}>{option.optionLabel}</option>;
              })}
            </select>
          </label>
          {links.length > 1 && !selectedVariantId && <small role="alert">Elige la variante física antes de confirmar la venta.</small>}
        </div>}
        <dl className="pos-quote-approved-breakdown">
          <div><dt>Material</dt><dd>{formatMoney(line.base_subtotal)}</dd></div>
          {line.unit === 'm²' && <div><dt>Ojales · {line.eyelet_label}</dt><dd>{line.eyelet_total > 0 ? `+${formatMoney(line.eyelet_total)}` : 'Sin costo'}</dd></div>}
          {line.design_label && <div><dt>Diseño · {line.design_label}</dt><dd>{line.design_total > 0 ? `+${formatMoney(line.design_total)}` : 'Sin costo'}</dd></div>}
          {hasAdjustments && <div className="is-subtotal"><dt>Subtotal</dt><dd>{formatMoney(line.subtotal)}</dd></div>}
          {line.discount_amount > 0 && <div className="is-discount"><dt>Descuento</dt><dd>−{formatMoney(line.discount_amount)}</dd></div>}
          {line.tax_amount > 0 && <div><dt>IVA</dt><dd>+{formatMoney(line.tax_amount)}</dd></div>}
          {line.shipping_share > 0 && <div><dt>Envío / otros</dt><dd>+{formatMoney(line.shipping_share)}</dd></div>}
        </dl>
      </article>;
    })}</div> : <p className="pos-cart-empty">{emptyDescription || 'Los conceptos y el total se conservarán como fueron aprobados.'}</p>}
  </section>;
}
const pendingSaleSignature = (snapshot: any) => JSON.stringify({
  ...normalizePOSWorkMetadata(snapshot),
    form: {
    total:String(snapshot?.form?.total||''),amountPaid:String(snapshot?.form?.amountPaid||''),method:String(snapshot?.form?.method||''),customer:String(snapshot?.form?.customer||''),customerId:String(snapshot?.form?.customerId||''),customerPhone:String(snapshot?.form?.customerPhone||''),customerEmail:String(snapshot?.form?.customerEmail||''),customerDocumentReference:String(snapshot?.form?.customerDocumentReference||''),description:String(snapshot?.form?.description||''),productId:String(snapshot?.form?.productId||''),branchCode:String(snapshot?.form?.branchCode||''),quantity:String(snapshot?.form?.quantity||''),advisorId:String(snapshot?.form?.advisorId||''),quoteId:String(snapshot?.form?.quoteId||''),
  },
  cart:sanitizePOSCart(snapshot?.cart).map(({key:_key,...line})=>line),discountPercent:String(snapshot?.discountPercent||'0'),discountReason:String(snapshot?.discountReason||''),saleLines:sanitizePOSSaleLines(snapshot?.saleLines),materialRequestsByLine:sanitizePOSMaterialRequestMap(snapshot?.materialRequestsByLine),saleNote:String(snapshot?.saleNote||''),
  fulfillment:{installationRequired:Boolean(snapshot?.fulfillment?.installationRequired),installationAddress:String(snapshot?.fulfillment?.installationAddress||''),latitude:String(snapshot?.fulfillment?.latitude||''),longitude:String(snapshot?.fulfillment?.longitude||''),installationAt:String(snapshot?.fulfillment?.installationAt||''),deliveryAt:String(snapshot?.fulfillment?.deliveryAt||''),
    deliveryMethod:String(snapshot?.fulfillment?.deliveryMethod||''),
    visitMode:String(snapshot?.fulfillment?.visitMode||'fixed'),
    arrivalEnd:String(snapshot?.fulfillment?.arrivalEnd||''),
    finishBy:String(snapshot?.fulfillment?.finishBy||'')},
    mapLink:String(snapshot?.mapLink||''),payments:sanitizePOSPayments(snapshot?.payments),chargeNow:snapshot?.chargeNow!==false,requiresInvoice:snapshot?.requiresInvoice===true,activeParkedOrderId:String(snapshot?.activeParkedOrderId||''),allowBackorder:typeof snapshot?.allowBackorder==='boolean'?snapshot.allowBackorder:null,productionByLine:sanitizeProductionDetails(snapshot?.productionByLine),
});
const findPOSStockShortages = (lines: any[], catalogLinks: any[], branchId: string, inventory: any[]) => {
  const demandByStock=new Map<string,any>();
  const issues:any[]=[];
  lines.forEach((line)=>{
    if(!line.catalog_product_id)return;
    const links=catalogLinks.filter((link)=>link.active&&link.catalog_product_id===line.catalog_product_id&&link.branch_id===branchId);
    if(!links.length)return;
    const requestedVariantId=String(line.variant_id||'');
    if(links.length>1&&!requestedVariantId){
      issues.push({line,kind:'configuration',message:`${line.description||line.name||'Producto'}: selecciona talla, color o variante de inventario antes de confirmar.`});
      return;
    }
    const linked=requestedVariantId?links.find((link)=>link.inventory_variant_id===requestedVariantId):links[0];
    if(!linked){
      issues.push({line,kind:'configuration',message:`${line.description||line.name||'Producto'}: la variante seleccionada ya no está vinculada al inventario de esta sucursal. Actualiza la selección.`});
      return;
    }
    const location=linked.location_code||'MAIN';
    const key=`${linked.inventory_variant_id}:${branchId}:${location}`;
    const stock=getPOSStock(inventory,linked.inventory_variant_id,branchId,location);
    const entry=demandByStock.get(key)||{line,lines:[],linked,stock,location,requested:0};
    entry.lines.push(line);
    entry.requested+=Number(line.quantity)||0;
    demandByStock.set(key,entry);
  });
  for(const entry of demandByStock.values()){
    const {line,lines:stockLines,stock,requested,linked,location}=entry;
    const available=stock&&!stock.sourceStatus?Number(stock.availableQuantity??(Number(stock.quantity||0)-Number(stock.reservedQuantity||0))):null;
    const productNames=[...new Set(stockLines.map((item)=>item.description||item.name||'Producto'))];
    if(!stock||stock.sourceStatus){
      issues.push({line,lines:stockLines,linked,stock,requested,available,kind:'pending',message:`${productNames.join(', ')}: conteo físico pendiente para ${requested} ${stock?.unit||'unidad(es)'} en ${location}.`});
    }else if(available<requested){
      issues.push({line,lines:stockLines,linked,stock,requested,available,kind:'shortage',message:`${productNames.join(', ')}: se solicitan ${requested} ${stock.unit||'unidad(es)'} y quedan ${available}.`});
    }
  }
  return issues;
};
const findPOSRecipeLinkConflicts = (lines:any[],catalogLinks:any[],recipes:any[],branchId:string) => lines.flatMap((line)=>{
  if(!line.catalog_product_id)return [];
  const links=catalogLinks.filter((link)=>link.active&&link.catalog_product_id===line.catalog_product_id&&link.branch_id===branchId);
  const conflicts=recipes.filter((recipe)=>recipe.active&&recipe.branch_id===branchId&&recipe.catalog_product_id===line.catalog_product_id&&links.some((link)=>link.inventory_variant_id===recipe.inventory_variant_id));
  return conflicts.map((recipe)=>({line,recipe,kind:'configuration',message:`${line.description||line.name||'Producto'}: la misma variante de inventario está vinculada como producto vendido y como material de su receta. Corrige el vínculo o la receta en Inventario.`}));
});
const calculatePOSRecipeRequirement = (line:any,recipe:any,stock:any,materialRequestsByLine:Record<string,POSMaterialRequestDraft[]>={}): { quantity: number | null; unitOverride?: string; isPrinterAllocatedRoll?: boolean; configurationIssue?: string } => {
  if(recipe.calculation_mode==='explicit_quantity'){
    const entered=Number((materialRequestsByLine[line.line_key]||[]).find((request)=>request.recipeId===recipe.id)?.quantity);
    return Number.isFinite(entered)&&entered>0?{quantity:Math.ceil(entered*1000)/1000}: {quantity:null};
  }
  const basis=Number(line.quantity)||0;
  const rate=Number(recipe.quantity_per_basis)||0;
  if(basis<=0||rate<=0)return {quantity:0};
  if(recipe.calculation_mode==='area_to_linear'){
    const demandRate=rate>0?rate:1;
    const m2Demand=Math.ceil((basis*demandRate)*1000)/1000;
    return {quantity:m2Demand,unitOverride:'m²',isPrinterAllocatedRoll:true};
  }
  return {quantity:Math.ceil((basis*rate)*1000)/1000};
};
const findPOSRecipeShortages = (lines:any[],recipes:any[],branchId:string,inventory:any[],materialRequestsByLine:Record<string,POSMaterialRequestDraft[]>={}) => {
  const usedByStock=new Map<string,number>();
  return lines.flatMap((line)=>recipes.filter((recipe)=>recipe.active&&recipe.branch_id===branchId&&recipe.catalog_product_id===line.catalog_product_id).map((recipe)=>{
    const location=recipe.location_code||'MAIN';
    const stock=getPOSStock(inventory,recipe.inventory_variant_id,branchId,location);
    const required=calculatePOSRecipeRequirement(line,recipe,stock,materialRequestsByLine);
    if(required.configurationIssue)return {line,recipe,stock,required:null,available:null,kind:'configuration',message:`${stock?.name||'Material'}: ${required.configurationIssue}.`};
    if(required.quantity===null||required.quantity<=0)return null;
    if((required as any).isPrinterAllocatedRoll){
      return {line,recipe,stock,required:required.quantity,available:null,kind:'roll-allocation',message:`${stock?.name||'Material en rollo'}: demanda ${required.quantity} m². El impresor elige el rollo y registra el % restante.`};
    }
    const key=`${recipe.inventory_variant_id}:${branchId}:${location}`;
    const alreadyUsed=usedByStock.get(key)||0;
    const available=stock&&!stock.sourceStatus?Number(stock.availableQuantity??(Number(stock.quantity||0)-Number(stock.reservedQuantity||0))):null;
    const remaining=available===null?null:Math.max(0,available-alreadyUsed);
    usedByStock.set(key,alreadyUsed+required.quantity);
    if(!stock||stock.sourceStatus)return {line,recipe,stock,required:required.quantity,available,kind:'pending',message:`${stock?.name||'Material'}: conteo físico pendiente; consumo estimado ${required.quantity} ${stock?.unit||''}.`};
    if(remaining===null||remaining<required.quantity)return {line,recipe,stock,required:required.quantity,available:remaining,kind:'shortage',message:`${stock.name}: se estiman ${required.quantity} ${stock.unit||''}; quedan ${remaining??0} ${stock.unit||''}.`};
    return null;
  }).filter(Boolean));
};
const coordinatesFromMapLink=(value:string)=>{try{const decoded=decodeURIComponent(value);const point=decoded.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/)||decoded.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/)||decoded.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);return point?{latitude:point[1],longitude:point[2]}:null;}catch{return null;}};

function mostFrequent(values: string[]) { return values.sort((a,b)=>values.filter((item)=>item===b).length-values.filter((item)=>item===a).length)[0]; }

// Keep event identities stable so catalog cards do not rerender with unrelated
// checkout fields. The callback always uses the latest checkout state.
function usePOSEvent<T extends (...args: any[]) => any>(callback: T): T {
  const ref = useRef(callback);
  ref.current = callback;
  return useCallback(((...args: Parameters<T>) => ref.current(...args)) as T, []);
}

const renderPOSProductImage = (product: any) => <POSProductVisual src={product.image} className="pos-product-image"/>;

function POSProductVisual({ src, alt = '', className = '', iconSize = 17 }: { src?: string | null; alt?: string; className?: string; iconSize?: number }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed) return <span className={`pos-line-placeholder ${className}`.trim()} aria-hidden="true"><Boxes size={iconSize}/></span>;
  return <img className={className} src={getPOSThumbnail(src)} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)}/>;
}

function POSCartLineEditor({
  line,
  product,
  inventoryStatus,
  inventoryTone = 'neutral',
  workflowLabel,
  finishingPrices = {},
  productionChips = [],
  onCreateSibling,
  onRemove,
  onSave,
  onDuplicate,
}: {
  line: any;
  product: any;
  inventoryStatus: string;
  inventoryTone?: 'available' | 'warning' | 'neutral';
  workflowLabel?: string;
  finishingPrices?: Record<string, number>;
  productionChips?: Array<{ code: string; label: string; tone: string }>;
  onCreateSibling?: () => void;
  onRemove: () => void;
  onSave: (nextLine: any) => void;
  onDuplicate?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [quantityPricingError, setQuantityPricingError] = useState('');
  const [draft, setDraft] = useState({
    name: String(line.name || ''),
    description: String(line.description || ''),
    quantity: String(line.quantity),
    widthCm: String(line.widthCm || ''),
    heightCm: String(line.heightCm || ''),
    unitPrice: String(line.baseUnitPrice ?? line.unitPrice),
    priceMode: (line.customUnitPriceApplied || !line.productId ? 'agreed' : 'catalog') as 'agreed' | 'catalog',
    pricingTier: (line.pricingTier || 'pvp') as 'pvp' | 'instalacion' | 'corporativo',
    lineDiscountPercent: String(line.lineDiscountPercent || '0'),
    finishing: sanitizeCommercialFinishing(line.finishing),
  });

  useEffect(() => {
    setDraft({
      name: String(line.name || ''),
      description: String(line.description || ''),
      quantity: String(line.quantity),
      widthCm: String(line.widthCm || ''),
      heightCm: String(line.heightCm || ''),
      unitPrice: String(line.baseUnitPrice ?? line.unitPrice),
      priceMode: (line.customUnitPriceApplied || !line.productId ? 'agreed' : 'catalog') as 'agreed' | 'catalog',
      pricingTier: (line.pricingTier || 'pvp') as 'pvp' | 'instalacion' | 'corporativo',
      lineDiscountPercent: String(line.lineDiscountPercent || '0'),
      finishing: sanitizeCommercialFinishing(line.finishing),
    });
  }, [line.key, line.name, line.description, line.quantity, line.widthCm, line.heightCm, line.unitPrice, line.pricingTier, line.lineDiscountPercent]);

  const lineFinancials = getPOSCartLineFinancials(line, finishingPrices);
  const { finishing: finishingBreakdown, baseSubtotal, subtotal: itemSubtotal, discount: itemDiscount, total: itemTotal } = lineFinancials;
  const linePresentation = getPOSCartLinePresentation(line);
  const allowEyelets = line.mode === 'area' && product?.customOptions?.allow_eyelets !== false;
  const allowDesign = product?.customOptions?.allow_design !== false;

  const applyLineUpdate = (
    nextName: string,
    nextDescription: string,
    nextQty: number,
    nextWidthCm: number,
    nextHeightCm: number,
    nextTier: 'pvp' | 'instalacion' | 'corporativo',
    nextUnitPrice: number,
    nextPriceMode: 'agreed' | 'catalog',
    nextLineDiscount: number,
    nextFinishing: CommercialFinishingValue,
  ) => {
    setQuantityPricingError('');
    if (!Number.isSafeInteger(nextQty) || nextQty <= 0) {
      setQuantityPricingError('Ingresa una cantidad entera mayor que cero.');
      return false;
    }
    const cleanDiscount = Math.min(100, Math.max(0, nextLineDiscount || 0));
    const normalizedFinishing = sanitizeCommercialFinishing(nextFinishing);
    const finishing = calculateCommercialFinishing(normalizedFinishing, nextQty, finishingPrices);
    if (!finishing.valid) return false;

    if (line.productId && product) {
      if (line.mode === 'area' && (!Number.isFinite(nextWidthCm) || !Number.isFinite(nextHeightCm) || nextWidthCm <= 0 || nextHeightCm <= 0)) return false;
      const customPriceArg = nextPriceMode === 'agreed' && Number.isFinite(nextUnitPrice) && nextUnitPrice > 0 ? nextUnitPrice : undefined;
      const calculation = calculatePOSLine({
        product,
        mode: line.mode,
        quantity: nextQty,
        widthCm: nextWidthCm,
        heightCm: nextHeightCm,
        tier: nextTier,
        optionChoice: line.optionChoice || '',
        customUnitPrice: customPriceArg,
        lineDiscountPercent: cleanDiscount,
      });
      if (!calculation) {
        setQuantityPricingError('No hay una tarifa disponible para esta cantidad y modalidad.');
        return false;
      }
      const tierLabel = { pvp: 'Normal', instalacion: 'Con instalación', corporativo: 'Corporativo' }[nextTier] || 'Normal';
      const formattedDesc = formatPOSLineDescription({
        name: nextName || line.name,
        mode: line.mode,
        quantity: calculation.quantity,
        unit: calculation.unit,
        unitPrice: Number(((calculation.baseUnitPrice * calculation.billedQuantity + finishing.total) * (1 - cleanDiscount / 100) / calculation.billedQuantity).toFixed(8)),
        pricingTierLabel: tierLabel,
        widthCm: line.mode === 'area' ? nextWidthCm : undefined,
        heightCm: line.mode === 'area' ? nextHeightCm : undefined,
        areaPerPiece: calculation.areaPerPiece || undefined,
        areaTotal: calculation.areaTotal || undefined,
        optionChoice: line.optionChoice || undefined,
        lineDiscountPercent: cleanDiscount,
        customUnitPriceApplied: calculation.customUnitPriceApplied,
      });

      const nextLine = {
        ...line,
        name: nextName || line.name,
        quantity: calculation.quantity,
        billingQuantity: calculation.billedQuantity,
        baseUnitPrice: calculation.baseUnitPrice,
        unitPrice: Number(((calculation.baseUnitPrice * calculation.billedQuantity + finishing.total) * (1 - cleanDiscount / 100) / calculation.billedQuantity).toFixed(8)),
        total: roundMoney((calculation.baseUnitPrice * calculation.billedQuantity + finishing.total) * (1 - cleanDiscount / 100)),
        finishing: snapshotCommercialFinishing(normalizedFinishing, nextQty, finishingPrices),
        pricingTier: nextTier,
        pricingTierLabel: tierLabel,
        widthCm: line.mode === 'area' ? nextWidthCm : null,
        heightCm: line.mode === 'area' ? nextHeightCm : null,
        areaPerPiece: calculation.areaPerPiece || null,
        areaTotal: calculation.areaTotal || null,
        lineDiscountPercent: cleanDiscount,
        customUnitPriceApplied: calculation.customUnitPriceApplied,
        description: nextDescription.trim() && nextDescription !== String(line.description||'') ? nextDescription : formattedDesc,
      };
      onSave(nextLine);
      return true;
    } else {
      if (!Number.isFinite(nextUnitPrice) || nextUnitPrice < 0) return false;
      let areaPerPiece = 0;
      let billingQuantity = nextQty;
      if (line.mode === 'area') {
        if (!Number.isFinite(nextWidthCm) || !Number.isFinite(nextHeightCm) || nextWidthCm <= 0 || nextHeightCm <= 0) return false;
        areaPerPiece = Math.round((nextWidthCm * nextHeightCm / 10000) * 10000) / 10000;
        billingQuantity = Math.round((areaPerPiece * nextQty) * 10000) / 10000;
      }
      const effectivePrice = Number(((billingQuantity * nextUnitPrice + finishing.total) * (1 - cleanDiscount / 100) / billingQuantity).toFixed(8));
      const total = roundMoney((billingQuantity * nextUnitPrice + finishing.total) * (1 - cleanDiscount / 100));
      const displayUnit = String(line.unit || 'unidad').trim() || 'unidad';
      const quantityUnit = nextQty === 1 ? displayUnit : pluralizePOSUnit(displayUnit);
      const generatedDescription = line.mode === 'area'
        ? `${nextName || line.name} · ${nextWidthCm} × ${nextHeightCm} cm · ${nextQty} ${nextQty === 1 ? 'pieza' : 'piezas'} · ${billingQuantity} m² · $${effectivePrice.toFixed(2)}/m²`
        : `${nextName || line.name} · ${nextQty} ${quantityUnit} · $${effectivePrice.toFixed(2)} c/u`;
      const desc = nextDescription.trim() && nextDescription !== String(line.description||'') ? nextDescription : generatedDescription;

      onSave({
        ...line,
        name: nextName || line.name,
        quantity: nextQty,
        billingQuantity,
        unitPrice: effectivePrice,
        baseUnitPrice: nextUnitPrice,
        total,
        finishing: snapshotCommercialFinishing(normalizedFinishing, nextQty, finishingPrices),
        widthCm: line.mode === 'area' ? nextWidthCm : null,
        heightCm: line.mode === 'area' ? nextHeightCm : null,
        areaPerPiece: line.mode === 'area' ? areaPerPiece : null,
        areaTotal: line.mode === 'area' ? billingQuantity : null,
        lineDiscountPercent: cleanDiscount,
        customUnitPriceApplied: true,
        description: desc,
      });
      return true;
    }
  };

  const stepQuantity = (delta: -1 | 1) => {
    const nextQty = Math.max(1, Number(line.quantity || 1) + delta);
    if (nextQty === Number(line.quantity)) return;
    applyLineUpdate(
      line.name,
      line.description,
      nextQty,
      Number(line.widthCm || 0),
      Number(line.heightCm || 0),
      line.pricingTier || 'pvp',
      Number((line.baseUnitPrice ?? line.unitPrice) || 0),
      line.customUnitPriceApplied ? 'agreed' : 'catalog',
      Number(line.lineDiscountPercent || 0),
      sanitizeCommercialFinishing(line.finishing),
    );
  };

  const save = () => {
    const ok = applyLineUpdate(
      draft.name,
      draft.description,
      Number(draft.quantity),
      Number(draft.widthCm),
      Number(draft.heightCm),
      draft.pricingTier,
      Number(draft.unitPrice),
      draft.priceMode,
      Number(draft.lineDiscountPercent),
      draft.finishing,
    );
    if (ok) setEditing(false);
  };

  const hasExtraInfo = finishingBreakdown.eyeletTotal > 0 || finishingBreakdown.designTotal > 0 || itemDiscount > 0 || Boolean(workflowLabel);
  const compactMeta = line.mode === 'area'
    ? `${line.widthCm}×${line.heightCm} cm · ${line.areaTotal || linePresentation.metadata} m²`
    : `${line.pricingTierLabel || line.unit || 'unidad'}`;
  const hasDetailIndicator = finishingBreakdown.eyeletTotal > 0 || finishingBreakdown.designTotal > 0 || itemDiscount > 0 || productionChips.some((chip) => chip.tone === 'warning');

  return <article className={`pos-cart-line-wrap${detailsOpen ? ' is-details-open' : ''}`}>
    {quantityPricingError && <p className="pos-calculation-warning" role="status">{quantityPricingError}</p>}
    <div className="pos-cart-line pos-cart-line--compact">
      <POSProductVisual src={line.image} className="pos-cart-image" iconSize={16}/>
      <span className="pos-line-main">
        <b title={line.name}>{line.name}</b>
        <small className="pos-line-compact-meta">
          {compactMeta}
          {line.pricingTierLabel && line.mode === 'area' ? ` · ${line.pricingTierLabel}` : ''}
          {Number(line.lineDiscountPercent) > 0 ? ` · −${line.lineDiscountPercent}%` : ''}
          {line.customUnitPriceApplied ? ' · Acordado' : ''}
        </small>
      </span>
      <div className="pos-line-compact-right">
        <strong className="pos-line-compact-total tabular-num" aria-label={`Total del artículo: ${formatMoney(itemTotal)}`}>{formatMoney(itemTotal)}</strong>
        <button className="icon-button danger pos-line-compact-remove" type="button" title="Quitar del carrito" aria-label={`Quitar ${line.name}`} onClick={onRemove}><X size={14}/></button>
      </div>
    </div>
    <div className="pos-line-compact-footer">
      <div className="pos-line-quick-controls" role="group" aria-label={`Cantidad de ${line.name}`}>
        <button type="button" className="pos-line-step-btn" disabled={Number(line.quantity) <= 1} aria-label={`Reducir cantidad de ${line.name}`} onClick={() => stepQuantity(-1)}><Minus size={11}/></button>
        <span className="pos-line-qty-pill tabular-num" title="Cantidad de piezas/unidades">{line.quantity}</span>
        <button type="button" className="pos-line-step-btn" aria-label={`Aumentar cantidad de ${line.name}`} onClick={() => stepQuantity(1)}><Plus size={11}/></button>
      </div>
      <div className="pos-line-footer-actions">
        <button
          type="button"
          className={`pos-line-details-toggle${hasDetailIndicator ? ' has-indicator' : ''}`}
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((open) => !open)}
        >
          <span>{detailsOpen ? 'Ocultar' : 'Ver detalles'}</span>
          <ChevronDown size={13} aria-hidden="true"/>
        </button>
        <button
          type="button"
          className="pos-line-edit-toggle"
          aria-expanded={editing}
          onClick={() => setEditing((value) => !value)}
        >
          <Pencil size={12}/>
          <span>{editing ? 'Cerrar' : 'Editar'}</span>
        </button>
      </div>
    </div>
    {detailsOpen && <div className="pos-line-details-drawer">
      {(linePresentation.description || linePresentation.metadata) && (
        <p className="pos-line-details-text">{linePresentation.metadata}{linePresentation.description ? ` · ${linePresentation.description}` : ''}</p>
      )}
      <dl className="pos-line-financial-breakdown" aria-label={`Desglose de ${line.name}`}>
        <div>
          <dt>{line.mode === 'area' ? 'Material' : 'Producto / servicio'}</dt>
          <dd>{formatMoney(baseSubtotal)}</dd>
        </div>
        {allowEyelets && <div>
          <dt>Ojales · {finishingBreakdown.eyeletType === 'none' ? 'Sin ojales' : `${finishingBreakdown.eyeletType === 'small' ? 'pequeños' : 'grandes'} · ${finishingBreakdown.eyeletsPerPiece} por pieza × ${line.quantity}`}</dt>
          <dd>{finishingBreakdown.eyeletTotal > 0 ? `+${formatMoney(finishingBreakdown.eyeletTotal)}` : formatMoney(0)}</dd>
        </div>}
        {allowDesign && <div>
          <dt>Diseño · {finishingBreakdown.designLabel}{finishingBreakdown.designService === 'custom' ? ' · concepto libre' : ''}</dt>
          <dd>{finishingBreakdown.designTotal > 0 ? `+${formatMoney(finishingBreakdown.designTotal)}` : 'Sin costo'}</dd>
        </div>}
        {itemDiscount > 0 && <div className="is-subtotal">
          <dt>Subtotal del artículo</dt>
          <dd>{formatMoney(itemSubtotal)}</dd>
        </div>}
        {itemDiscount > 0 && <div className="is-discount">
          <dt>Descuento de línea{Number(line.lineDiscountPercent) > 0 ? ` (${Number(line.lineDiscountPercent)}%)` : ''}</dt>
          <dd>−{formatMoney(itemDiscount)}</dd>
        </div>}
      </dl>
      {(hasExtraInfo || productionChips.length > 0 || inventoryStatus) && (
        <div className="pos-line-prod-row">
          <div className="pos-line-prod-chips">
            {productionChips.map((chip) => <span key={chip.code} className={`pos-line-prod-chip is-${chip.tone}`}>{chip.label}</span>)}
            {workflowLabel && !productionChips.some((chip) => chip.label === workflowLabel) && (
              <span className="pos-line-prod-chip"><Route size={10} aria-hidden="true"/> {workflowLabel}</span>
            )}
            <span className={`pos-line-stock-note is-${inventoryTone}`} title={inventoryStatus}>{inventoryStatus}</span>
          </div>
          <div className="pos-line-drawer-links">
            {onDuplicate && <button type="button" className="pos-inline-link-btn" onClick={onDuplicate}><Copy size={11} aria-hidden="true"/> Duplicar</button>}
            {onCreateSibling && <button type="button" className="pos-inline-link-btn" onClick={onCreateSibling}>+ Otra medida</button>}
          </div>
        </div>
      )}
    </div>}
    {editing && <div className="pos-line-editor">
      <label className="pos-line-editor-span-2">Nombre / Concepto<input type="text" value={draft.name} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}/></label>
      <label className="pos-line-editor-span-2">Descripción visible<input type="text" value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))}/></label>
      <label>Cantidad<input type="number" min="0.001" step="any" value={draft.quantity} onChange={(event) => setDraft((current) => ({ ...current, quantity: event.target.value }))}/></label>
      <label>{line.mode === 'area' ? 'Precio por m² ($)' : 'Precio por unidad ($)'}<div className="money-input"><span>$</span><input type="number" min="0" step="0.01" value={draft.unitPrice} onChange={(event) => setDraft((current) => ({ ...current, unitPrice: event.target.value, priceMode: 'agreed' }))}/></div><small>{draft.priceMode==='catalog'?'Se recalcula según la tarifa y la cantidad.':'Se conserva como precio acordado.'}</small></label>
      {line.productId && <label>Tarifa<select value={draft.pricingTier} onChange={(event) => setDraft((current) => ({ ...current, pricingTier: event.target.value as 'pvp' | 'instalacion' | 'corporativo' }))}><option value="pvp">Normal (PVP)</option><option value="instalacion">Con instalación</option><option value="corporativo">Corporativo</option></select></label>}
      <label>Desc. línea (%)<input type="number" min="0" max="100" step="1" value={draft.lineDiscountPercent} onChange={(event) => setDraft((current) => ({ ...current, lineDiscountPercent: event.target.value }))}/></label>
      {line.mode === 'area' && <><label>Ancho (cm)<input type="number" min="0.01" step="0.01" value={draft.widthCm} onChange={(event) => setDraft((current) => ({ ...current, widthCm: event.target.value }))}/></label><label>Alto (cm)<input type="number" min="0.01" step="0.01" value={draft.heightCm} onChange={(event) => setDraft((current) => ({ ...current, heightCm: event.target.value }))}/></label></>}
      <div className="pos-line-editor-span-2"><CommercialFinishingControls value={draft.finishing} onChange={(finishing) => setDraft((current) => ({ ...current, finishing }))} quantity={Number(draft.quantity)||1} prices={finishingPrices} allowEyelets={allowEyelets} allowDesign={allowDesign} idPrefix={`pos-${line.key}`}/></div>
      <button type="button" className="button button-outline" onClick={save}>Guardar cambios</button>
    </div>}
  </article>;
}

function POSMaterialUsage({ lines, recipes, inventory, branchId, values, status, onChange, onRetry }: {
  lines: any[];
  recipes: any[];
  inventory: any[];
  branchId: string;
  values: Record<string, POSMaterialRequestDraft[]>;
  status: 'checking' | 'ready' | 'error';
  onChange: (lineKey: string, recipeId: string, quantity: string) => void;
  onRetry: () => void;
}) {
  const saleLines = lines.filter((line) => line.catalog_product_id);
  if (status !== 'ready') {
    if (!saleLines.length) return null;
    return <section className={`pos-material-usage is-${status}`} aria-live="polite">
      <div className="pos-material-usage-heading"><b>Consumo de materiales variables</b><small>{status === 'checking' ? 'Verificando recetas activas de esta sucursal…' : 'No se pudieron verificar los acabados configurados.'}</small></div>
      {status === 'error' && <button className="button button-outline" type="button" onClick={onRetry}>Reintentar consulta</button>}
    </section>;
  }
  const rows = saleLines.flatMap((line) => recipes
    .filter((recipe) => recipe.active && recipe.branch_id === branchId && recipe.catalog_product_id === line.catalog_product_id)
    .map((recipe) => ({ line, recipe })));
  if (!rows.length) return null;
  const demandTotals = summarizePOSMaterialDemandM2(saleLines, recipes, inventory, branchId);
  return <section className="pos-material-usage" aria-label="Consumo de materiales por orden">
    <div className="pos-material-usage-heading">
      <div><span className="eyebrow">CONTROL DE MATERIALES</span><b>Demanda por artículo y material</b></div>
      <small>Los rollos registran los m² demandados. El impresor elige el rollo según acomodo y actualiza el % restante.</small>
    </div>
    {demandTotals.length > 0 && (
      <div className="pos-material-usage-summary" role="status" aria-label="Resumen de demanda en metros cuadrados">
        {demandTotals.map((entry) => (
          <span key={entry.key} className="pos-material-usage-chip">
            <strong>{entry.materialName}:</strong> {entry.totalDemand} {entry.unit} ({entry.jobsCount} {entry.jobsCount === 1 ? 'trabajo' : 'trabajos'})
          </span>
        ))}
      </div>
    )}
    <div className="pos-material-usage-list">
      {rows.map(({ line, recipe }) => {
        const stock = inventory.find((item) => item.variantId === recipe.inventory_variant_id && item.branchId === recipe.branch_id && item.location === (recipe.location_code||'MAIN'));
        const request = (values[line.line_key] || []).find((entry) => entry.recipeId === recipe.id);
        const quantity = request?.quantity || '';
        const available = stock ? Number(stock.availableQuantity ?? (Number(stock.quantity || 0) - Number(stock.reservedQuantity || 0))) : null;
        const requirement = calculatePOSRecipeRequirement(line,recipe,stock,values);
        const isExplicit = recipe.calculation_mode === 'explicit_quantity';
        const isPrinterRoll = Boolean((requirement as any).isPrinterAllocatedRoll);
        const displayUnit = (requirement as any).unitOverride || stock?.unit || 'unidades';
        const materialName = stock?.name || 'Material vinculado';
        const lineName = line.description || line.name || 'Artículo de la orden';
        const availabilityLabel = isPrinterRoll
          ? 'El impresor decide qué rollo usar y descuenta por % al terminar'
          : !stock ? 'Material aún no asignado al inventario (se notificará sin bloquear la venta)' : stock.sourceStatus ? 'Conteo físico pendiente · se notificará sin bloquear la venta' : available === null || !Number.isFinite(available) ? 'Existencia no disponible para consulta' : `Disponible: ${available} ${stock.unit || ''}`;
        const estimateLabel = requirement.configurationIssue ? requirement.configurationIssue : requirement.quantity!==null&&!isExplicit ? (isPrinterRoll ? `Demanda de impresión: ${requirement.quantity} m² · no bloquea la venta.` : `Consumo estimado: ≈ ${requirement.quantity} ${displayUnit} · el rendimiento depende del acomodo y la merma.`) : '';
        const enteredLabel = isExplicit&&quantity&&available!==null&&Number(quantity)>available ? `Cantidad indicada superior al saldo disponible (${available} ${stock?.unit||''}). Se notificará sin bloquear.` : '';
        return <div className="pos-material-usage-row" key={`${line.line_key}:${recipe.id}`}>
          <span className="pos-material-usage-copy">
            <b>{lineName}</b>
            <small>{materialName}{stock?.variant ? ` · ${stock.variant}` : ''} · {displayUnit} · {isPrinterRoll ? 'rollo gestionado por Impresión' : recipe.fulfillment_stage === 'production' ? 'se reserva para producción' : 'se notifica al confirmar'}</small>
            <small className={stock?.sourceStatus||requirement.configurationIssue||enteredLabel?'pos-material-stock-pending':undefined}>{estimateLabel||availabilityLabel}</small>
            {estimateLabel&&<small className={stock?.sourceStatus?'pos-material-stock-pending':undefined}>{availabilityLabel}</small>}
            {enteredLabel&&<small className="pos-material-stock-pending">{enteredLabel}</small>}
          </span>
          {isExplicit?<label className="pos-material-usage-input">
            <span>Cantidad total usada ({stock?.unit || 'unidad'})</span>
            <input type="number" min="0.001" max="1000000" step="0.001" inputMode="decimal" value={quantity} aria-label={`Cantidad total de ${materialName} usada para ${lineName}`} onChange={(event) => onChange(line.line_key, recipe.id, event.target.value)} />
          </label>:<div className="pos-material-usage-input"><span>{isPrinterRoll?'Demanda total':'Consumo aproximado'}</span><b>{requirement.quantity===null?'Por confirmar':isPrinterRoll?`${requirement.quantity} m²`:`≈ ${requirement.quantity} ${displayUnit}`}</b></div>}
        </div>;
      })}
    </div>
  </section>;
}

export function PosPage({ initialCommercialMode = 'sale' }: { initialCommercialMode?: 'sale' | 'quote' } = {}) {
  const { theme } = useTheme();
  const confirmDialog=useConfirm();
  const [deletingQuoteId,setDeletingQuoteId]=useState('');
  const [selectedQuoteIds,setSelectedQuoteIds]=useState<string[]>([]);
  const [deletingBatchQuotes,setDeletingBatchQuotes]=useState(false);
  const { data, add, update, flash, refreshRemote }=useWorkspace();
  const { organizationId, user, roles, hasPermission, branchScopes }=useAuth();
  const [commercialMode, setCommercialMode] = useState<'sale' | 'quote'>(initialCommercialMode);
  useEffect(() => { setCommercialMode(initialCommercialMode); }, [initialCommercialMode]);
  const [entryParams] = useSearchParams();
  const navigate = useNavigate();
  const appliedEntryQuote = useRef('');
  const appliedExpressRef = useRef('');
  const appliedRequestRef = useRef('');
  const loadingRequestRef = useRef('');
  const fetchedMissingQuotesRef = useRef(new Set<string>());
  const canViewCatalog = hasPermission('catalog_admin', 'view');
  const canEditQuotes = hasPermission('quotes', 'edit');
  const { favoriteIds, toggleFavorite, status: favoriteStorageStatus }=useAdvisorProductFavorites(organizationId, user?.id);
  const productSearchInputRef = useRef<HTMLInputElement>(null);
  const [form,setForm]=useState({total:'',amountPaid:'',method:'Efectivo',customer:'',customerId:'',customerPhone:'',customerEmail:'',customerDocumentReference:'',description:'',productId:'',branchCode:'VIS',quantity:'1',advisorId:'',quoteId:''});
  const autoBranchAppliedRef=useRef(false);
  const [quoteSearchQuery, setQuoteSearchQuery] = useState('');
  const [quoteSearchLoading,setQuoteSearchLoading]=useState(false);
  const [quoteSearchError,setQuoteSearchError]=useState('');
  const [catalogKind,setCatalogKind]=useState<'product'|'service'>('product');
  const [rateFilter,setRateFilter]=useState<RateFilter>("all");
  const [catalogSearchAll,setCatalogSearchAll]=useState(true);
  const [logoChangeCount,setLogoChangeCount]=useState('0');
  const [isExecutivePreviewOpen,setIsExecutivePreviewOpen]=useState(false);
  const [fulfillment,setFulfillment]=useState({installationRequired:false,installationAddress:'',latitude:'',longitude:'',installationAt:'',deliveryAt:'',deliveryMethod:'',visitMode:'fixed',arrivalEnd:'',finishBy:''});
  const [workOrderShortName,setWorkOrderShortName]=useState('');
  const [selectedWorkAreas,setSelectedWorkAreas]=useState<string[]>([]);
  const selectedWorkAreaLabels=POS_WORK_AREA_OPTIONS.filter((area)=>selectedWorkAreas.includes(area.key)).map((area)=>area.label);
  const selectedWorkAreaSummary=selectedWorkAreaLabels.length?selectedWorkAreaLabels.join(' · '):'Sin áreas seleccionadas';
  const selectedWorkAreaSummaryText=selectedWorkAreaLabels.length?selectedWorkAreaLabels.length+(selectedWorkAreaLabels.length===1?' seleccionada · ':' seleccionadas · ')+selectedWorkAreaSummary:selectedWorkAreaSummary;
  const [structureSpecs,setStructureSpecs]=useState({dimensions:'',structureType:'',materials:'',notes:''});
  const [installNotes,setInstallNotes]=useState('');
  const [showLocationPicker,setShowLocationPicker]=useState(false);
  const [showFreeMapInline,setShowFreeMapInline]=useState(false);
  const [saveLocationToCustomer,setSaveLocationToCustomer]=useState(true);
  const [mapLink,setMapLink]=useState('');
  const [clientBriefHtml,setClientBriefHtml]=useState('<p></p>');
  const [saleAssets,setSaleAssets]=useState<CommercialAssetDraft[]>([]);
  const [saleAssetsRecoveryStatus,setSaleAssetsRecoveryStatus]=useState<'loading'|'saving'|'ready'|'error'>('loading');
  const [saleAssetsRecoveryNotice,setSaleAssetsRecoveryNotice]=useState('');
  const [saleAssetsRecoveryMustResolve,setSaleAssetsRecoveryMustResolve]=useState(false);
  const [customerQuery,setCustomerQuery]=useState('');
  const [customerSearch,setCustomerSearch]=useState({loading:false,results:null,error:'',hasMore:false});
  const [customerSearchLimit,setCustomerSearchLimit]=useState(8);
  const [customerSearchRequest,setCustomerSearchRequest]=useState(0);
  const [selectedCustomerSnapshot,setSelectedCustomerSnapshot]=useState(null);
  const [customerHistory,setCustomerHistory]=useState({loading:false,count:0,rows:[],summary:null});
  const [detailTarget,setDetailTarget]=useState<{kind:CommercialDocumentKind;id:string;code:string}|null>(null);
  const [cart,setCart]=useState([]);
  const [cartVariantId,setCartVariantId]=useState('');
  const [selectedQuoteVariants,setSelectedQuoteVariants]=useState<Record<string,string>>({});
  const [discountPercent,setDiscountPercent]=useState('0');
  const [discountReason,setDiscountReason]=useState('');
  const [discountControlsVisible,setDiscountControlsVisible]=useState(false);
  const [materialRequestsByLine,setMaterialRequestsByLine]=useState<Record<string,POSMaterialRequestDraft[]>>({});
  const [productionByLine,setProductionByLine]=useState<Record<string, ProductionDetailsValue>>({});
  const [productWorkflowRoutes,setProductWorkflowRoutes]=useState<Record<string, ProductionWorkflowCode>>({});
  const [familyWorkflowRoutes,setFamilyWorkflowRoutes]=useState<FamilyWorkflowRouteRule[]>([]);
  const [workflowTemplates,setWorkflowTemplates]=useState<Array<{code:string;name:string}>>([]);
  const [workflowRouteStatus,setWorkflowRouteStatus]=useState<'loading'|'ready'|'unavailable'>('loading');
  const [cartMode,setCartMode]=useState<'quantity'|'area'>('quantity');
  const [cartEntryType,setCartEntryType]=useState<'catalog'|'custom-quantity'|'custom-area'>('catalog');
  const [cartProductId,setCartProductId]=useState('');
  const [cartSearch,setCartSearch]=useState('');
  const [cartFamily,setCartFamily]=useState('Todas');
  const [cartItemName,setCartItemName]=useState('');
  const [cartCustomUnit,setCartCustomUnit]=useState('unidad');
  const [cartQuantity,setCartQuantity]=useState('1');
  const [cartUnitPrice,setCartUnitPrice]=useState('');
  const [cartWidthCm,setCartWidthCm]=useState('100');
  const [cartHeightCm,setCartHeightCm]=useState('100');
  const [cartPriceTier,setCartPriceTier]=useState<'pvp'|'instalacion'|'corporativo'>('pvp');
  const [cartOptionChoice,setCartOptionChoice]=useState('');
  const [cartNeckline,setCartNeckline]=useState('');
  const [cartFinishing,setCartFinishing]=useState<CommercialFinishingValue>({...emptyCommercialFinishing});
  const [materialRecipesReload,setMaterialRecipesReload]=useState(0);
  const [centralQuotes,setCentralQuotes]=useState([]);
  const [commercialAdvisors,setCommercialAdvisors]=useState<any[]>([]);
  useEffect(()=>{if(!supabase||!organizationId||!roles.some(role=>['owner','admin','manager'].includes(role)))return;let active=true;supabase.rpc('list_visualcorp_team_members').then(({data})=>{if(active)setCommercialAdvisors((data||[]).filter((member:any)=>member.active&&['owner','admin','manager','advisor'].includes(member.role)));});return()=>{active=false;};},[organizationId,roles]);
  const [configuredTaxRate,setConfiguredTaxRate]=useState(15);
  const [taxConfigurationStatus,setTaxConfigurationStatus]=useState<'loading'|'ready'|'error'>('loading');
  const [sourceRequestId, setSourceRequestId] = useState('');
  const [requestHandoffError, setRequestHandoffError] = useState('');
  const [requestHandoffRetry, setRequestHandoffRetry] = useState(0);
  const [quoteValidityDays, setQuoteValidityDays] = useState('15');
  const [quoteDepositPercent, setQuoteDepositPercent] = useState('50');
  const [requiresInvoice, setRequiresInvoice] = useState(false);
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteHistoryQuery, setQuoteHistoryQuery] = useState('');
  const [savingQuote, setSavingQuote] = useState(false);
  const [acceptingQuoteId, setAcceptingQuoteId] = useState('');
  const [lastSavedQuote, setLastSavedQuote] = useState<{ id: string; quote_code: string; status?: string; total?: number } | null>(null);
  const [paymentTarget,setPaymentTarget]=useState(null);
  const [paymentForm,setPaymentForm]=useState<{amount:string;method:PendingPOSBalancePayment['method'];reference:string;note:string}>({amount:'',method:'Efectivo',reference:'',note:''});
  const paymentRecoveryScopeKey=organizationId&&user?.id?`${organizationId}:${user.id}`:'';
  const [balancePaymentRecovery,setBalancePaymentRecovery]=useState<{scope:string;status:'loading'|'ready'|'error';pending:Record<string,PendingPOSBalancePayment>;error:string}>({scope:'',status:'loading',pending:{},error:''});
  const balancePaymentRecoveryMatches=Boolean(paymentRecoveryScopeKey)&&balancePaymentRecovery.scope===paymentRecoveryScopeKey;
  const balancePaymentRecoveryReady=balancePaymentRecoveryMatches&&balancePaymentRecovery.status==='ready';
  const pendingBalancePaymentBySale=balancePaymentRecoveryReady?balancePaymentRecovery.pending:{};
  const [parkedOrders,setParkedOrders]=useState([]);
  const [parkedOrdersHasMore,setParkedOrdersHasMore]=useState(false);
  const [parkedOrdersOffset,setParkedOrdersOffset]=useState(0);
  const [parkedSearchQuery,setParkedSearchQuery]=useState('');
  const [branchNames,setBranchNames]=useState({});
  const [parkedManagerAccess,setParkedManagerAccess]=useState({all:false,branchIds:[] as string[]});
  const [activeParkedOrderId,setActiveParkedOrderId]=useState('');
  const [parking,setParking]=useState(false);
  const [deletingParkedOrderId,setDeletingParkedOrderId]=useState('');
  const [cashierSession,setCashierSession]=useState({loading:true,session:null,branch:null,error:''});
  const [chargeNow,setChargeNow]=useState(true);
  const [payments,setPayments]=useState<Array<{id:string;method:string;amount:string;reference?:string;note?:string}>>([{id:'payment-1',method:'Efectivo',amount:'',reference:'',note:''}]);
  const [savingSale,setSavingSale]=useState(false);
  const [savingBalancePayment,setSavingBalancePayment]=useState('');
  const [lastSaleConfirmation,setLastSaleConfirmation]=useState(null);
  const [posDaySales,setPosDaySales]=useState([]);
  const [posSalesSummary,setPosSalesSummary]=useState({totalCount:0,totalAmount:0,totalBalance:0,commonMethod:'—'});
  const [posSalesHasMore,setPosSalesHasMore]=useState(false);
  const [posSalesPage,setPosSalesPage]=useState(0);
  const [recentSalesPeriod,setRecentSalesPeriod]=useState<'today'|'7'|'30'|'90'|'all'>('today');
  const [posSalesStatus,setPosSalesStatus]=useState<'loading'|'ready'|'error'|'restricted'>('loading');
  const [pendingSaleRecoveryError,setPendingSaleRecoveryError]=useState('');
  const [pendingSaleRecoveryMode,setPendingSaleRecoveryMode]=useState(false);
  const [idbRecoveredPendingSaleKey,setIdbRecoveredPendingSaleKey]=useState('');
  const [pendingSaleSnapshotMissing,setPendingSaleSnapshotMissing]=useState(false);
  const [pendingSaleSnapshotReviewed,setPendingSaleSnapshotReviewed]=useState(false);
  const [mobileSummaryOpen,setMobileSummaryOpen]=useState(false);
  const [showLabelStudio,setShowLabelStudio]=useState(false);
  const [checkoutStep,setCheckoutStep]=useState<POSCheckoutStep>('order');
  const [showQuickCashOpen,setShowQuickCashOpen]=useState(false);
  const [quickCashAmount,setQuickCashAmount]=useState('20');
  const [openingQuickCash,setOpeningQuickCash]=useState(false);
  const [cashReloadTick,setCashReloadTick]=useState(0);
  const [recentSalesQuery,setRecentSalesQuery]=useState('');
  const [debouncedRecentSalesQuery,setDebouncedRecentSalesQuery]=useState('');
  const [recentSalesFilter,setRecentSalesFilter]=useState<'all'|'balance'|'paid'>('all');
  useEffect(()=>{
    const timer=window.setTimeout(()=>{setDebouncedRecentSalesQuery(recentSalesQuery.trim());setPosSalesPage(0);},250);
    return()=>window.clearTimeout(timer);
  },[recentSalesQuery]);
  const [cartCustomUnitPrice,setCartCustomUnitPrice]=useState('');
  useEffect(()=>{
    if(!organizationId||!user?.id){setBalancePaymentRecovery({scope:'',status:'ready',pending:{},error:''});return;}
    const scope=`${organizationId}:${user.id}`;
    setBalancePaymentRecovery({scope,status:'loading',pending:{},error:''});
    try{setBalancePaymentRecovery({scope,status:'ready',pending:loadPendingPOSBalancePayments(organizationId,user.id),error:''});}
    catch(error:any){setBalancePaymentRecovery({scope,status:'error',pending:{},error:error.message||'No se pudo recuperar el intento de abono pendiente.'});}
  },[organizationId,user?.id]);
  const explicitWorkflowRouteRows=useMemo(()=>Object.entries(productWorkflowRoutes).map(([catalog_product_id,workflow_code])=>({catalog_product_id,workflow_code,active:true})),[productWorkflowRoutes]);
  const productWorkflowRecommendations=useMemo(()=>buildProductWorkflowRecommendations(data.catalog||[],explicitWorkflowRouteRows,{activeWorkflowCodes:new Set(workflowTemplates.map((template)=>template.code)),familyRules:familyWorkflowRoutes}),[data.catalog,explicitWorkflowRouteRows,workflowTemplates,familyWorkflowRoutes]);
  const recommendedWorkflowByProduct=useMemo(()=>Object.fromEntries([...productWorkflowRecommendations].map(([id,recommendation])=>[id,recommendation.workflow_code])) as Record<string,ProductionWorkflowCode>,[productWorkflowRecommendations]);
  const workflowSourceByProduct=useMemo(()=>Object.fromEntries([...productWorkflowRecommendations].map(([id,recommendation])=>[id,recommendation.source])) as Record<string,'product'|'family'>,[productWorkflowRecommendations]);
  const [showEditBaseModal,setShowEditBaseModal]=useState(false);
  const [newBaseAmount,setNewBaseAmount]=useState('');
  const [savingBase,setSavingBase]=useState(false);
  const [showCashMovementModal,setShowCashMovementModal]=useState(false);
  const [cashMovementDirection,setCashMovementDirection]=useState<'in'|'out'>('in');
  const [cashMovementAmount,setCashMovementAmount]=useState('');
  const [cashMovementReason,setCashMovementReason]=useState('');
  const [savingCashMovement,setSavingCashMovement]=useState(false);
  const cashMovementRecoveryStorageKey=organizationId&&user?.id?`visualcorp-pos-pending-cash-movement-v1:${organizationId}:${user.id}`:'';
  const [cashMovementRecovery,setCashMovementRecovery]=useState<{storageKey:string;status:'loading'|'ready'|'error';pending:PendingPOSCashMovement|null;error:string}>({storageKey:'',status:'loading',pending:null,error:''});
  const cashMovementRecoveryMatches=Boolean(cashMovementRecoveryStorageKey)&&cashMovementRecovery.storageKey===cashMovementRecoveryStorageKey;
  const cashMovementRecoveryReady=cashMovementRecoveryMatches&&cashMovementRecovery.status==='ready';
  const pendingCashMovement=cashMovementRecoveryMatches?cashMovementRecovery.pending:null;
  const [editingSaleId,setEditingSaleId]=useState<string|null>(null);
  const [adminDeleteTarget,setAdminDeleteTarget]=useState<AdminDeleteTarget|null>(null);
  const canDeleteSales = canAdminDeleteSales(roles, hasPermission);
  const posDraftStorageKey=`visualcorp-pos-cart-draft-v1:${organizationId||'sin-organizacion'}:${user?.id||'sin-usuario'}`;
  const parkedOrderRetryStorageKey=`visualcorp-pos-park-retry-v1:${organizationId||'sin-organizacion'}:${user?.id||'sin-usuario'}`;
  const parkedOrderRetryRef=useRef<any>(null);
  const pendingQuoteStorageKey=`visualcorp-pos-pending-quote-v1:${organizationId||'sin-organizacion'}:${user?.id||'sin-usuario'}`;
  const [hasPendingQuote,setHasPendingQuote]=useState(false);
  useEffect(()=>{try{setHasPendingQuote(Boolean(localStorage.getItem(pendingQuoteStorageKey)));}catch{setHasPendingQuote(false);}},[pendingQuoteStorageKey]);
  const pendingSaleStorageKey=`visualcorp-pos-pending-sale-key:${organizationId||'sin-organizacion'}:${user?.id||'sin-usuario'}`;
  const pendingSaleSnapshotStorageKey=`${pendingSaleStorageKey}:snapshot`;
  const posSaleAssetScopeKey=`${organizationId||'sin-organizacion'}:${user?.id||'sin-usuario'}`;
  const clearPendingSaleStorage=()=>{try{localStorage.removeItem(pendingSaleStorageKey);}catch{}try{sessionStorage.removeItem(pendingSaleStorageKey);sessionStorage.removeItem(pendingSaleSnapshotStorageKey);}catch{}setIdbRecoveredPendingSaleKey('');setPendingSaleSnapshotMissing(false);setPendingSaleSnapshotReviewed(false);};
  const [draftLoadedKey,setDraftLoadedKey]=useState('');
  const pendingSaleKey=useRef('');
  const pendingSaleSnapshotRef=useRef<any>(null);
  const saleAssetDraftWriteRef=useRef<Promise<void>>(Promise.resolve());
  const saleAssetPreviewRef=useRef(saleAssets);
  useEffect(()=>{saleAssetPreviewRef.current=saleAssets;},[saleAssets]);
  useEffect(()=>()=>saleAssetPreviewRef.current.forEach(asset=>asset.previewUrl&&URL.revokeObjectURL(asset.previewUrl)),[]);
  const pendingSaleSnapshot={form,cart,discountPercent,discountReason,materialRequestsByLine,fulfillment,mapLink,payments,chargeNow,requiresInvoice,activeParkedOrderId,allowBackorder:pendingSaleSnapshotRef.current?.allowBackorder,saleLines:pendingSaleSnapshotRef.current?.saleLines,saleNote:pendingSaleSnapshotRef.current?.saleNote,productionByLine,workOrderShortName,selectedWorkAreas,structureSpecs,installNotes,saveLocationToCustomer,clientBriefHtml};
  const pendingSaleChanged=Boolean(pendingSaleRecoveryMode&&pendingSaleSnapshotRef.current&&pendingSaleSignature(pendingSaleSnapshot)!==pendingSaleSignature(pendingSaleSnapshotRef.current));
  const saleAssetRecoveryPromiseRef=useRef<Promise<{idempotencyKey:string|null;error:unknown|null;hasRecord:boolean;checkedSale?:{id:string;sale_code:string|null}|null}>>(
    Promise.resolve({idempotencyKey:null,error:null,hasRecord:false,checkedSale:undefined}),
  );
  useEffect(()=>{
    setSaleAssets(current=>{current.forEach(asset=>asset.previewUrl&&URL.revokeObjectURL(asset.previewUrl));return[];});setSaleAssetsRecoveryNotice('');setSaleAssetsRecoveryMustResolve(false);
    if(!organizationId||!user?.id){setSaleAssetsRecoveryStatus('ready');saleAssetRecoveryPromiseRef.current=Promise.resolve({idempotencyKey:null,error:null,hasRecord:false,checkedSale:undefined});return;}
    let active=true;
    let previewsAdopted=false;
    let loadedAssets:CommercialAssetDraft[]=[];
    setSaleAssetsRecoveryStatus('loading');
    const recover=async()=>{
      let loadedKey:string|null=null;
      let hasRecord=false;
      try{
        const stored=await posSaleAssetRecovery.load(posSaleAssetScopeKey);
        if(!stored){if(active){setSaleAssetsRecoveryMustResolve(false);setSaleAssetsRecoveryStatus('ready');}return{idempotencyKey:null,error:null,hasRecord:false,checkedSale:undefined};}
        hasRecord=true;loadedKey=stored.idempotencyKey;loadedAssets=stored.assets.map(asset=>asset.kind==='image'&&asset.file?{...asset,previewUrl:URL.createObjectURL(asset.file)}:asset);
        if(loadedKey){
          let pendingKey='';
          try{pendingKey=localStorage.getItem(pendingSaleStorageKey)||sessionStorage.getItem(pendingSaleStorageKey)||'';}catch{}
          if(pendingKey&&pendingKey!==loadedKey)throw new Error('La clave de recuperación de los adjuntos no coincide con la operación pendiente. Conservé ambos datos para evitar vincular archivos a otra venta.');
          if(!pendingKey){pendingSaleKey.current=loadedKey;try{localStorage.setItem(pendingSaleStorageKey,loadedKey);sessionStorage.setItem(pendingSaleStorageKey,loadedKey);}catch{}if(active){setIdbRecoveredPendingSaleKey(loadedKey);setPendingSaleRecoveryMode(true);setPendingSaleSnapshotMissing(true);setPendingSaleSnapshotReviewed(false);}}
          if(!supabase)throw new Error('No hay una conexión para comprobar si la venta con adjuntos se registró.');
          const {data:existingSale,error:saleError}=await supabase.from('sales').select('id,sale_code').eq('organization_id',organizationId).eq('idempotency_key',loadedKey).maybeSingle();
          if(saleError)throw saleError;
          if(existingSale){
            const {count,error:assetsReadError}=await supabase.from('commercial_document_assets').select('id',{count:'exact',head:true}).eq('document_kind','sale').eq('document_id',existingSale.id);
            if(assetsReadError)throw assetsReadError;
            if(count===null)throw new Error('No pude comprobar si los adjuntos ya estaban vinculados a la venta.');
            if(loadedAssets.length)await persistCommercialAssets({organizationId,documentId:existingSale.id,kind:'sale',assets:loadedAssets});
            await posSaleAssetRecovery.clear(posSaleAssetScopeKey);
            if(active){loadedAssets.forEach(asset=>asset.previewUrl&&URL.revokeObjectURL(asset.previewUrl));setSaleAssets([]);previewsAdopted=true;setSaleAssetsRecoveryMustResolve(false);setSaleAssetsRecoveryNotice(loadedAssets.length?`Recuperé y vinculé los adjuntos de la venta ${existingSale.sale_code||existingSale.id}.`:'');setSaleAssetsRecoveryStatus('ready');}
            return{idempotencyKey:loadedKey,error:null,hasRecord:true,checkedSale:existingSale};
          }
        }
        if(active){setSaleAssets(loadedAssets);previewsAdopted=true;setSaleAssetsRecoveryMustResolve(false);setSaleAssetsRecoveryNotice(loadedAssets.length?'Recuperé adjuntos de una sesión anterior. Revisa que correspondan a esta orden antes de confirmar.':'');setSaleAssetsRecoveryStatus('ready');}
        return{idempotencyKey:loadedKey,error:null,hasRecord,checkedSale:loadedKey?null:undefined};
      }catch(error){
        if(active){setSaleAssets(loadedAssets);previewsAdopted=true;setSaleAssetsRecoveryMustResolve(hasRecord);setSaleAssetsRecoveryStatus('error');setSaleAssetsRecoveryNotice('No pude comprobar o guardar el borrador de adjuntos. Conservé la copia local; no la vincularé automáticamente a otra venta.');}
        return{idempotencyKey:loadedKey,error,hasRecord,checkedSale:undefined};
      }
    };
    saleAssetRecoveryPromiseRef.current=recover();
    return()=>{active=false;if(!previewsAdopted)loadedAssets.forEach(asset=>asset.previewUrl&&URL.revokeObjectURL(asset.previewUrl));};
  },[organizationId,user?.id,posSaleAssetScopeKey,pendingSaleStorageKey]);
  const handleSaleAssetsChange=(assets:CommercialAssetDraft[])=>{
    if(saleAssetsRecoveryStatus==='loading'||(saleAssetsRecoveryStatus==='error'&&assets.length>=saleAssets.length)){
      assets.filter(asset=>asset.previewUrl&&!saleAssets.some(current=>current.id===asset.id)).forEach(asset=>URL.revokeObjectURL(asset.previewUrl!));
      flash('Espera a que termine la recuperación de adjuntos antes de modificarlos.');
      return;
    }
    setSaleAssets(assets);setSaleAssetsRecoveryNotice('');setSaleAssetsRecoveryStatus('saving');
    const write=saleAssetDraftWriteRef.current.catch(()=>{}).then(()=>posSaleAssetRecovery.save(posSaleAssetScopeKey,assets,pendingSaleKey.current||null));
    saleAssetDraftWriteRef.current=write;
    void write.then(()=>{if(saleAssetDraftWriteRef.current===write){setSaleAssetsRecoveryMustResolve(false);setSaleAssetsRecoveryStatus('ready');}}).catch(error=>{if(saleAssetDraftWriteRef.current===write){setSaleAssetsRecoveryMustResolve(assets.length>0);setSaleAssetsRecoveryStatus('error');setSaleAssetsRecoveryNotice(`No se pudo guardar la recuperación local de los adjuntos: ${error.message||'revisa el espacio disponible del navegador'}.`);flash('No se pudo guardar la copia recuperable de los adjuntos; no confirmaré una venta con esos archivos hasta resolverlo.');}});
  };
  useEffect(()=>{
    if(!supabase||!organizationId||!user)return;
    let active=true;
    let stored='';
    try{stored=localStorage.getItem(pendingSaleStorageKey)||'';}catch{}
    if(!stored){try{stored=sessionStorage.getItem(pendingSaleStorageKey)||'';}catch{}}
    pendingSaleKey.current=stored;
    if(!stored){pendingSaleSnapshotRef.current=null;setPendingSaleRecoveryMode(false);setPendingSaleRecoveryError('');setPendingSaleSnapshotMissing(false);setPendingSaleSnapshotReviewed(false);return ()=>{active=false;};}
    try{localStorage.setItem(pendingSaleStorageKey,stored);}catch{}
    let snapshotRaw='';
    try{snapshotRaw=sessionStorage.getItem(pendingSaleSnapshotStorageKey)||'';}catch{}
    const verifyKeyWithoutSnapshot=async(hasSnapshot=false)=>{
      const assetRecovery=await saleAssetRecoveryPromiseRef.current;
      if(!active)return;
      if(assetRecovery.error){setPendingSaleRecoveryError('No pude verificar que los adjuntos correspondan a esta venta. La clave quedó protegida; recarga cuando vuelva la conexión para reintentar.');return;}
      if(assetRecovery.hasRecord&&assetRecovery.idempotencyKey&&assetRecovery.idempotencyKey!==stored){setPendingSaleRecoveryError('La clave de la operación y la de sus adjuntos no coinciden. Conservé ambas para evitar duplicar o asignar archivos a otra venta.');return;}
      let existingSale=assetRecovery.hasRecord&&assetRecovery.idempotencyKey===stored?assetRecovery.checkedSale:undefined;
      if(existingSale===undefined){const {data:queriedSale,error}=await supabase.from('sales').select('id,sale_code').eq('organization_id',organizationId).eq('idempotency_key',stored).maybeSingle();if(!active)return;if(error){setPendingSaleRecoveryError('No se pudo comprobar si la venta pendiente quedó registrada. Revisa las ventas antes de continuar.');flash(`No pude verificar la operación protegida: ${error.message}. No vuelvas a cobrarla hasta revisar las ventas.`);return;}existingSale=queriedSale;}
      if(existingSale&&assetRecovery.hasRecord&&assetRecovery.idempotencyKey!==stored){setPendingSaleRecoveryError('Encontré una venta pendiente, pero sus adjuntos tienen otra clave. Conservé ambos datos para evitar asignar archivos a otra venta.');return;}
      if(existingSale){clearPendingSaleStorage();resetCheckout();pendingSaleKey.current='';pendingSaleSnapshotRef.current=null;setPendingSaleRecoveryMode(false);setPendingSaleRecoveryError('');setPendingSaleSnapshotMissing(false);setPendingSaleSnapshotReviewed(false);flash(`La venta ${existingSale.sale_code||existingSale.id} ya quedó registrada. No la repetí; revisa sus archivos adjuntos.`);void refreshPOSDaySales();}
      else if(!hasSnapshot){
        // A negative lookup is only a point-in-time observation. Keep the key and its
        // IndexedDB attachment association so a later retry serializes on that key.
        pendingSaleSnapshotRef.current=null;setPendingSaleRecoveryMode(true);setPendingSaleRecoveryError('');setPendingSaleSnapshotMissing(true);setPendingSaleSnapshotReviewed(false);
        flash('No encontré la venta todavía. Conservé la clave y sus adjuntos: reconstruye y revisa el pedido original antes de reintentar con esa misma clave.');
      }
    };
    if(!snapshotRaw){
      setPendingSaleSnapshotMissing(true);setPendingSaleSnapshotReviewed(false);
      void verifyKeyWithoutSnapshot();
      return ()=>{active=false;};
    }
    try{
      const snapshot=JSON.parse(snapshotRaw);
      if(!snapshot||!snapshot.form){setPendingSaleSnapshotMissing(true);setPendingSaleSnapshotReviewed(false);void verifyKeyWithoutSnapshot();return ()=>{active=false;};}
      setPendingSaleSnapshotMissing(false);setPendingSaleSnapshotReviewed(false);
      const restoredForm={...snapshot.form,branchCode:String(snapshot.form.branchCode||form.branchCode)};
      const restoredCart=sanitizePOSCart(snapshot.cart);
      const restoredPayments=sanitizePOSPayments(snapshot.payments);
      const restoredProductionByLine=sanitizeProductionDetails(snapshot.productionByLine);
      const restoredMaterialRequests=sanitizePOSMaterialRequestMap(snapshot.materialRequestsByLine);
      const restoredDiscountPercent=String(Math.min(40,Math.max(0,Math.round(Number(snapshot.discountPercent)||0))));
      const restoredDiscountReason=String(snapshot.discountReason||'').slice(0,300);
      const restoredSnapshot={form:restoredForm,cart:restoredCart,discountPercent:restoredDiscountPercent,discountReason:restoredDiscountReason,materialRequestsByLine:restoredMaterialRequests,fulfillment:snapshot.fulfillment,mapLink:snapshot.mapLink,payments:restoredPayments,chargeNow:snapshot.chargeNow,requiresInvoice:snapshot.requiresInvoice===true,activeParkedOrderId:snapshot.activeParkedOrderId,allowBackorder:snapshot.allowBackorder,saleLines:Array.isArray(snapshot.saleLines)&&sanitizePOSSaleLines(snapshot.saleLines).length===snapshot.saleLines.length?snapshot.saleLines:undefined,saleNote:String(snapshot.saleNote||''),productionByLine:restoredProductionByLine,productionJobs:Array.isArray(snapshot.productionJobs)?snapshot.productionJobs:undefined,...normalizePOSWorkMetadata(snapshot)};
      pendingSaleSnapshotRef.current=restoredSnapshot;setPendingSaleRecoveryMode(true);
      setForm((current)=>({...current,...restoredForm}));
      setCart(restoredCart);setSelectedQuoteVariants(restoredSnapshot.form.quoteId?Object.fromEntries((restoredSnapshot.saleLines||[]).map((line:any)=>[line.line_key,String(line.variant_id||'')])):{});setDiscountPercent(restoredDiscountPercent);setDiscountReason(restoredDiscountReason);setDiscountControlsVisible(Number(restoredDiscountPercent)>0);setRequiresInvoice(snapshot.requiresInvoice===true);setMaterialRequestsByLine(restoredMaterialRequests);setProductionByLine(restoredProductionByLine);setFulfillment(snapshot.fulfillment||{installationRequired:false,installationAddress:'',latitude:'',longitude:'',installationAt:'',deliveryAt:'',deliveryMethod:'',visitMode:'fixed',arrivalEnd:'',finishBy:''});setMapLink(String(snapshot.mapLink||''));setWorkOrderShortName(restoredSnapshot.workOrderShortName);setSelectedWorkAreas(restoredSnapshot.selectedWorkAreas);setStructureSpecs(restoredSnapshot.structureSpecs);setInstallNotes(restoredSnapshot.installNotes);setClientBriefHtml(restoredSnapshot.clientBriefHtml);setSaveLocationToCustomer(restoredSnapshot.saveLocationToCustomer);
      setPayments(restoredPayments);
      setChargeNow(snapshot.chargeNow!==false);setActiveParkedOrderId(String(snapshot.activeParkedOrderId||''));setCustomerQuery(String(restoredForm.customer||''));setSelectedCustomerSnapshot(restoredForm.customerId?{id:String(restoredForm.customerId),name:String(restoredForm.customer||''),phone:String(restoredForm.customerPhone||''),email:String(restoredForm.customerEmail||''),documentReference:String(restoredForm.customerDocumentReference||'')}:null);setDraftLoadedKey(posDraftStorageKey);
      setPendingSaleRecoveryError('');
      flash('Recuperé una operación pendiente. Confirma de nuevo para completar sus vínculos sin duplicar la venta.');
      void verifyKeyWithoutSnapshot(true);
    }catch{setPendingSaleSnapshotMissing(true);setPendingSaleSnapshotReviewed(false);void verifyKeyWithoutSnapshot();}
   return ()=>{active=false;};
  },[organizationId,user?.id,pendingSaleStorageKey,pendingSaleSnapshotStorageKey,posDraftStorageKey,idbRecoveredPendingSaleKey]);
  useEffect(()=>{
    if(!supabase||!organizationId){setProductWorkflowRoutes({});setFamilyWorkflowRoutes([]);setWorkflowTemplates([]);setWorkflowRouteStatus('unavailable');return;}
    let active=true;
    setWorkflowRouteStatus('loading');
    Promise.all([
      supabase.from('catalog_product_workflow_routes').select('catalog_product_id,workflow_code').eq('organization_id',organizationId).eq('active',true),
      supabase.from('production_workflow_templates').select('code,name').eq('organization_id',organizationId).eq('active',true).order('name'),
      supabase.from('catalog_family_workflow_routes').select('id,family_name,workflow_code,active').eq('organization_id',organizationId).eq('active',true),
    ]).then(([routeResult,templateResult,familyResult])=>{
      if(!active)return;
      if(routeResult.error||templateResult.error){setProductWorkflowRoutes({});setFamilyWorkflowRoutes([]);setWorkflowTemplates([]);setWorkflowRouteStatus('unavailable');return;}
      const rows=routeResult.data||[];
      setWorkflowTemplates((templateResult.data||[]).filter((row)=>isProductionWorkflowCode(row.code)));
      setProductWorkflowRoutes(Object.fromEntries(rows.filter((row)=>isProductionWorkflowCode(row.workflow_code)).map((row)=>[row.catalog_product_id,row.workflow_code as ProductionWorkflowCode])));
      setFamilyWorkflowRoutes(!familyResult.error?(familyResult.data||[]) as FamilyWorkflowRouteRule[]:[]);
      setWorkflowRouteStatus('ready');
    });
    return()=>{active=false;};
  },[organizationId]);
  useEffect(()=>{
    if(!organizationId||!user)return;
    if(sessionStorage.getItem(pendingSaleSnapshotStorageKey)){setDraftLoadedKey(posDraftStorageKey);return;}
    setDraftLoadedKey('');
    setCart([]);setDiscountPercent('0');setDiscountReason('');setMaterialRequestsByLine({});setProductionByLine({});
    try{
      const parkedRetryRaw=sessionStorage.getItem(parkedOrderRetryStorageKey);
      if(parkedRetryRaw){
        const attempt=JSON.parse(parkedRetryRaw);
        const age=Date.now()-Number(attempt.savedAt||0);
        if(attempt.version===1&&typeof attempt.key==='string'&&attempt.key.length>=12&&age>=0&&age<24*60*60*1000&&attempt.payload?.form&&Array.isArray(attempt.payload.cart)&&Number.isSafeInteger(attempt.totalCents)&&attempt.totalCents>0){
          parkedOrderRetryRef.current=attempt;
          const restoredForm={...attempt.payload.form,branchCode:String(attempt.payload.form.branchCode||data.branches?.[0]?.code||'')};
          const restoredCart=sanitizePOSCart(attempt.payload.cart);
          setForm((current)=>({...current,...restoredForm}));setCart(restoredCart);
          setDiscountPercent(String(attempt.payload.discountPercent??'0'));setDiscountReason(String(attempt.payload.discountReason||''));
          setMaterialRequestsByLine(sanitizePOSMaterialRequestMap(attempt.payload.materialRequestsByLine));
          setProductionByLine(sanitizeProductionDetails(attempt.payload.productionByLine));setFulfillment(attempt.payload.fulfillment||{installationRequired:false,installationAddress:'',latitude:'',longitude:'',installationAt:'',deliveryAt:'',deliveryMethod:'',visitMode:'fixed',arrivalEnd:'',finishBy:''});
          setMapLink(String(attempt.payload.mapLink||''));setPayments(sanitizePOSPayments(attempt.payload.payments));setChargeNow(attempt.payload.chargeNow!==false);setRequiresInvoice(attempt.payload.requiresInvoice===true);setDiscountControlsVisible(Number(attempt.payload.discountPercent||0)>0);
          const workMetadata=normalizePOSWorkMetadata(attempt.payload);
          setWorkOrderShortName(workMetadata.workOrderShortName);setSelectedWorkAreas(workMetadata.selectedWorkAreas);setStructureSpecs(workMetadata.structureSpecs);setInstallNotes(workMetadata.installNotes);setSaveLocationToCustomer(workMetadata.saveLocationToCustomer);setClientBriefHtml(workMetadata.clientBriefHtml);setCustomerQuery(String(restoredForm.customer||''));
          setSelectedCustomerSnapshot(restoredForm.customerId?{id:String(restoredForm.customerId),name:String(restoredForm.customer||''),phone:String(restoredForm.customerPhone||''),email:String(restoredForm.customerEmail||''),documentReference:String(restoredForm.customerDocumentReference||'')}:null);
          setDraftLoadedKey(posDraftStorageKey);flash('Recuperé una orden que pudo guardarse en espera. Reintenta sin modificar sus datos para evitar duplicarla.');return;
        }
        sessionStorage.removeItem(parkedOrderRetryStorageKey);
      }
      const raw=sessionStorage.getItem(posDraftStorageKey);
      if(raw){
        const saved=JSON.parse(raw);
        const age=Date.now()-Number(saved.savedAt||0);
        if(age>=0&&age<24*60*60*1000&&Array.isArray(saved.cart)){
          const restored=sanitizePOSCart(saved.cart);
          if(restored.length){setCart(restored);setDiscountPercent(String(Math.min(40,Math.max(0,Math.round(Number(saved.discountPercent)||0)))));setDiscountReason(String(saved.discountReason||'').slice(0,300));setMaterialRequestsByLine(sanitizePOSMaterialRequestMap(saved.materialRequestsByLine));setProductionByLine(sanitizeProductionDetails(saved.productionByLine));flash('Recuperé el carrito de esta sesión. Revisa sucursal, artículos y precios antes de cobrar.');}
          if(typeof saved.branchCode==='string'&&saved.branchCode)setForm((current)=>({...current,branchCode:saved.branchCode}));
        }else sessionStorage.removeItem(posDraftStorageKey);
      }
    }catch{sessionStorage.removeItem(posDraftStorageKey);sessionStorage.removeItem(parkedOrderRetryStorageKey);parkedOrderRetryRef.current=null;}
    setDraftLoadedKey(posDraftStorageKey);
  },[organizationId,user?.id,posDraftStorageKey,pendingSaleSnapshotStorageKey,parkedOrderRetryStorageKey]);
  useEffect(()=>{
    if(!organizationId||!user||draftLoadedKey!==posDraftStorageKey)return;
    if(cart.length)sessionStorage.setItem(posDraftStorageKey,JSON.stringify({version:1,savedAt:Date.now(),branchCode:form.branchCode,cart,discountPercent,discountReason,materialRequestsByLine,productionByLine}));
    else sessionStorage.removeItem(posDraftStorageKey);
  },[organizationId,user?.id,draftLoadedKey,posDraftStorageKey,cart,discountPercent,discountReason,materialRequestsByLine,form.branchCode,productionByLine]);
  const activeCommercialModule: 'sales' | 'quotes' = commercialMode === 'quote' && !form.quoteId ? 'quotes' : 'sales';
  const checkoutBranches = useMemo(() => (data.branches || []).filter(
    (branch) => hasPermission(activeCommercialModule, 'view', branch.id),
  ), [data.branches, hasPermission, activeCommercialModule]);
  useEffect(() => {
    if (activeParkedOrderId) return;
    if (!checkoutBranches.length) {
      if ((data.branches || []).length > 0 && form.branchCode) {
        setForm((current) => current.branchCode ? { ...current, branchCode: '' } : current);
      }
      return;
    }
    setForm((current) => checkoutBranches.some((branch) => branch.code === current.branchCode)
      ? current
      : { ...current, branchCode: checkoutBranches[0].code });
  }, [checkoutBranches, data.branches, activeParkedOrderId, form.branchCode]);
  const resetCheckout=()=>{
    setForm((current)=>({total:'',amountPaid:'',method:'Efectivo',customer:'',customerId:'',customerPhone:'',customerEmail:'',customerDocumentReference:'',description:'',productId:'',branchCode:current.branchCode,quantity:'1',advisorId:'',quoteId:''}));
    setCustomerQuery('');setSelectedCustomerSnapshot(null);setCart([]);setDiscountPercent('0');setDiscountReason('');setMaterialRequestsByLine({});setProductionByLine({});setActiveParkedOrderId('');setChargeNow(true);setPayments([{id:'payment-1',method:'Efectivo',amount:'',reference:'',note:''}]);
    setCartProductId('');setCartVariantId('');setSelectedQuoteVariants({});setCartItemName('');setCartQuantity('1');setCartUnitPrice('');setCartWidthCm('100');setCartHeightCm('100');setCartPriceTier('pvp');setCartOptionChoice('');setCartCustomUnitPrice('');
    setFulfillment({installationRequired:false,installationAddress:'',latitude:'',longitude:'',installationAt:'',deliveryAt:'',deliveryMethod:'',visitMode:'fixed',arrivalEnd:'',finishBy:''});setWorkOrderShortName('');setSelectedWorkAreas([]);setStructureSpecs({dimensions:'',structureType:'',materials:'',notes:''});setInstallNotes('');setMapLink('');setSaveLocationToCustomer(true);setClientBriefHtml('<p></p>');saleAssets.forEach(asset=>asset.previewUrl&&URL.revokeObjectURL(asset.previewUrl));setSaleAssets([]);setMobileSummaryOpen(false);setPaymentTarget(null);
    setSourceRequestId('');setQuoteNotes('');setRequiresInvoice(false);setDiscountControlsVisible(false);
    setCheckoutStep('order');
  };
  useEffect(()=>{
    if(!supabase||!organizationId)return;
    let active=true;
    supabase.from('central_quotes').select('*').eq('organization_id',organizationId).in('status',['draft','sent','accepted']).order('updated_at',{ascending:false}).limit(200).then(async (quotes)=>{
      if(!active)return;
      if(quotes.error){
        flash(`No se pudieron cargar cotizaciones centrales: ${quotes.error.message}`);
      }else{
        let loadedQuotes = quotes.data || [];
        if(form.quoteId && !loadedQuotes.some((q: any)=>q.id===form.quoteId)){
          try{
            const { data: specificQuote } = await supabase
              .from('central_quotes')
              .select('*')
              .eq('organization_id', organizationId)
              .eq('id', form.quoteId)
              .maybeSingle();
            if(specificQuote && active){
              loadedQuotes = [specificQuote, ...loadedQuotes];
            }
          }catch{ /* ignorar fallo opcional */ }
        }
        if(active) setCentralQuotes(loadedQuotes);
      }
    });
    return()=>{active=false;};
  },[organizationId,form.quoteId]);
  useEffect(()=>{
    const targetQuoteId = form.quoteId || entryParams.get('quoteId') || '';
    if(!supabase||!organizationId||!targetQuoteId)return;
    if(centralQuotes.some((q: any)=>q.id===targetQuoteId))return;
    if(fetchedMissingQuotesRef.current.has(targetQuoteId))return;
    fetchedMissingQuotesRef.current.add(targetQuoteId);
    let active=true;
    void (async()=>{
      try{
        const { data: specificQuote, error } = await supabase
          .from('central_quotes')
          .select('*')
          .eq('organization_id', organizationId)
          .eq('id', targetQuoteId)
          .maybeSingle();
        if(!error && specificQuote && active){
          setCentralQuotes((prev: any)=>prev.some((q: any)=>q.id===specificQuote.id)?prev:[specificQuote,...prev]);
        } else if (active && !specificQuote && targetQuoteId === entryParams.get('quoteId')) {
          flash('No se encontró la cotización solicitada para esta organización.');
        }
      }catch{ /* noop */ }
    })();
    return()=>{active=false;};
  },[organizationId,form.quoteId,entryParams,centralQuotes]);
  useEffect(()=>{
    const raw=quoteSearchQuery.trim();
    if(!supabase||!organizationId||raw.length<2){setQuoteSearchLoading(false);setQuoteSearchError('');return;}
    let active=true;
    setQuoteSearchLoading(true);setQuoteSearchError('');
    const timer=window.setTimeout(()=>{
      const query=raw.replace(/[^\p{L}\p{N}\s._@/-]/gu,' ').replace(/\s+/g,' ').trim().slice(0,100);
      if(query.length<2){setQuoteSearchLoading(false);return;}
      void (async()=>{
        try{
          const {data:found,error}=await supabase.from('central_quotes').select('*').eq('organization_id',organizationId).eq('status','accepted')
            .eq('price_confirmed',true).not('selected_total','is',null)
            .or(`quote_code.ilike.%${query}%,customer_name.ilike.%${query}%,notes.ilike.%${query}%`)
            .order('updated_at',{ascending:false}).limit(100);
          if(!active)return;
          if(error){setQuoteSearchError('No se pudieron buscar más cotizaciones aprobadas.');return;}
          setCentralQuotes((current)=>[...(found||[]),...current.filter((quote:any)=>!(found||[]).some((row:any)=>row.id===quote.id))]);
        }catch{if(active)setQuoteSearchError('No se pudieron buscar más cotizaciones aprobadas.');}
        finally{if(active)setQuoteSearchLoading(false);}
      })();
    },250);
    return()=>{active=false;window.clearTimeout(timer);};
  },[organizationId,quoteSearchQuery]);
  useEffect(()=>{
    if(!supabase||!organizationId){setTaxConfigurationStatus('error');return;}
    let active=true;setTaxConfigurationStatus('loading');
    void (async()=>{
      try{
        const {data:settings,error}=await supabase.from('calculator_settings').select('tax_rate').eq('organization_id',organizationId).eq('id','default').maybeSingle();
        if(!active)return;
        if(error){setTaxConfigurationStatus('error');return;}
        const configured=settings?.tax_rate;
        const rate=configured===null||configured===undefined?15:Number(configured);
        if(!Number.isFinite(rate)||rate<0||rate>100){setTaxConfigurationStatus('error');return;}
        setConfiguredTaxRate(rate);setTaxConfigurationStatus('ready');
      }catch{if(active)setTaxConfigurationStatus('error');}
    })();
    return()=>{active=false;};
  },[organizationId]);
  useEffect(()=>{let active=true;const load=async()=>{if(!supabase||!organizationId||!user){setCashierSession({loading:false,session:null,branch:null,error:''});return;}setCashierSession(current=>({...current,loading:true,error:''}));try{const {data:branch,error:branchError}=await supabase.from('branches').select('id,code,name').eq('organization_id',organizationId).eq('code',form.branchCode).maybeSingle();if(branchError)throw branchError;if(!branch?.id){if(active)setCashierSession({loading:false,session:null,branch:null,error:''});return;}const {data:session,error:sessionError}=await supabase.from('cash_sessions').select('id,opened_at,opening_cash,status').eq('organization_id',organizationId).eq('branch_id',branch.id).eq('opened_by',user.id).eq('status','open').maybeSingle();if(sessionError)throw sessionError;if(active)setCashierSession({loading:false,session,branch,error:''});}catch(error){if(active)setCashierSession({loading:false,session:null,branch:null,error:error.message||'Error desconocido'});}};load();return()=>{active=false;};},[organizationId,user?.id,form.branchCode,cashReloadTick]);
  useEffect(()=>{
    let active=true;
    if(!cashMovementRecoveryStorageKey){setCashMovementRecovery({storageKey:'',status:'ready',pending:null,error:''});return()=>{active=false;};}
    setCashMovementRecovery({storageKey:cashMovementRecoveryStorageKey,status:'loading',pending:null,error:''});
    try{
      const pending=loadPendingPOSCashMovement(cashMovementRecoveryStorageKey);
      if(active)setCashMovementRecovery({storageKey:cashMovementRecoveryStorageKey,status:'ready',pending,error:''});
    }catch(error:any){
      if(active)setCashMovementRecovery({storageKey:cashMovementRecoveryStorageKey,status:'error',pending:null,error:error?.message||'No se pudo recuperar el movimiento pendiente.'});
    }
    return()=>{active=false;};
  },[cashMovementRecoveryStorageKey]);
  useEffect(()=>{
    if(!pendingCashMovement)return;
    setCashMovementDirection(pendingCashMovement.direction);
    setCashMovementAmount((pendingCashMovement.amountCents/100).toFixed(2));
    setCashMovementReason(pendingCashMovement.reason);
    setShowCashMovementModal(true);
  },[pendingCashMovement?.idempotencyKey]);
  const ensureOpenCashSession = async (branchCode: string): Promise<string | null> => {
    if (cashierSession.session?.id && cashierSession.branch?.code === branchCode) {
      return cashierSession.session.id;
    }
    if (!supabase || !organizationId || !user?.id) return null;
    const { data: branch, error: branchError } = await supabase
      .from('branches')
      .select('id,code,name')
      .eq('organization_id', organizationId)
      .eq('code', branchCode)
      .maybeSingle();
    if (branchError || !branch?.id) return null;
    const { data: existingShift } = await supabase
      .from('cash_sessions')
      .select('id,opened_at,opening_cash,status')
      .eq('organization_id', organizationId)
      .eq('branch_id', branch.id)
      .eq('opened_by', user.id)
      .eq('status', 'open')
      .maybeSingle();
    if (existingShift?.id) {
      setCashierSession({ loading: false, session: existingShift, branch, error: '' });
      return existingShift.id;
    }
    const { data: opened, error: openError } = await supabase.rpc('open_pos_cash_session', {
      p_branch_id: branch.id,
      p_opening_cash: 0,
    });
    if (openError) throw openError;
    const { data: confirmedShift } = await supabase
      .from('cash_sessions')
      .select('id,opened_at,opening_cash,status')
      .eq('organization_id', organizationId)
      .eq('branch_id', branch.id)
      .eq('opened_by', user.id)
      .eq('status', 'open')
      .maybeSingle();
    const sessionObj = confirmedShift || {
      id: opened?.id || opened?.session_id || 'auto',
      opened_at: new Date().toISOString(),
      opening_cash: Number(opened?.opening_cash ?? 0),
      status: 'open',
    };
    setCashierSession({ loading: false, session: sessionObj, branch, error: '' });
    setCashReloadTick((tick) => tick + 1);
    return sessionObj?.id || null;
  };
  const openCashSessionFromPOS = async (overrideAmount?: number) => {
    if (!supabase || !organizationId || !user || openingQuickCash) return;
    const openingAmount = overrideAmount !== undefined ? overrideAmount : Number(quickCashAmount);
    if (!Number.isFinite(openingAmount) || openingAmount < 0) {
      flash('Ingresa un fondo inicial válido (0 o mayor).');
      return;
    }
    setOpeningQuickCash(true);
    try {
      const { data: branch, error: branchError } = await supabase
        .from('branches')
        .select('id,code,name')
        .eq('organization_id', organizationId)
        .eq('code', form.branchCode)
        .maybeSingle();
      if (branchError) throw branchError;
      if (!branch?.id) throw new Error('No encontramos la sucursal seleccionada.');

      const { data: openedSession, error: openError } = await supabase.rpc('open_pos_cash_session', {
        p_branch_id: branch.id,
        p_opening_cash: openingAmount,
      });
      if (openError) throw openError;

      setShowQuickCashOpen(false);
      setCashReloadTick((tick) => tick + 1);
      if (openedSession?.already_open) {
        flash(`Ya había un turno abierto en ${branch.name || branch.code} con fondo de ${formatMoney(Number(openedSession.opening_cash) || 0)}. No se modificó.`);
      } else {
        flash(`Turno de caja abierto en ${branch.name || branch.code} con fondo inicial de ${formatMoney(Number(openedSession?.opening_cash ?? openingAmount))}.`);
      }
    } catch (error: any) {
      flash(`No se pudo abrir la caja desde el POS: ${error?.message || 'Error desconocido'}`);
    } finally {
      setOpeningQuickCash(false);
    }
  };

  const handleUpdateBase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cashierSession.session?.id || savingBase) return;
    const amount = Number(newBaseAmount);
    if (!Number.isFinite(amount) || amount < 0) {
      flash('Ingresa un monto de base válido.');
      return;
    }
    setSavingBase(true);
    try {
      const { error: rpcErr } = await supabase.rpc('update_cash_session_details', {
        p_session: cashierSession.session.id,
        p_opening_cash: amount,
        p_reason: 'Ajuste desde POS',
      });
      if (rpcErr) {
        const { error: directErr } = await supabase
          .from('cash_sessions')
          .update({ opening_cash: amount })
          .eq('id', cashierSession.session.id);
        if (directErr) throw directErr;
      }
      setShowEditBaseModal(false);
      setCashReloadTick((tick) => tick + 1);
      flash(`Base de caja actualizada a ${formatMoney(amount)}.`);
    } catch (err: any) {
      flash(`Error al actualizar base: ${err.message}`);
    } finally {
      setSavingBase(false);
    }
  };

  const handleRecordCashMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingCashMovement || !cashMovementRecoveryReady || !cashMovementRecoveryStorageKey) return;
    if (!pendingCashMovement && !cashierSession.session?.id) return;
    const amount = pendingCashMovement ? pendingCashMovement.amountCents/100 : Number(cashMovementAmount);
    const reason = (pendingCashMovement?.reason || cashMovementReason.trim()).slice(0,500);
    const direction = pendingCashMovement?.direction || cashMovementDirection;
    if (!Number.isFinite(amount) || amount <= 0) {
      flash('Ingresa un monto mayor a cero.');
      return;
    }
    if (reason.length < 3) {
      flash('Indica el motivo del movimiento (mínimo 3 caracteres).');
      return;
    }
    setSavingCashMovement(true);
    let requestSent=false;
    try {
      const intent = pendingCashMovement || {
        version:1 as const,
        idempotencyKey:createPOSCashMovementKey(),
        sessionId:cashierSession.session.id,
        direction,
        amountCents:Math.round(amount*100),
        reason,
        createdAt:new Date().toISOString(),
      };
      if(!pendingCashMovement){
        savePendingPOSCashMovement(cashMovementRecoveryStorageKey,intent);
        setCashMovementRecovery({storageKey:cashMovementRecoveryStorageKey,status:'ready',pending:intent,error:''});
      }
      requestSent=true;
      const { error } = await supabase.rpc('record_cash_session_movement', {
        p_session: intent.sessionId,
        p_direction: intent.direction,
        p_amount: intent.amountCents/100,
        p_reason: intent.reason,
        p_key: intent.idempotencyKey,
      });
      if (error?.code === '55000') {
        clearPendingPOSCashMovement(cashMovementRecoveryStorageKey);
        setCashMovementRecovery({storageKey:cashMovementRecoveryStorageKey,status:'ready',pending:null,error:''});
        setCashMovementAmount('');
        setCashMovementReason('');
        setShowCashMovementModal(false);
        setCashReloadTick((tick) => tick + 1);
        flash('La caja ya se cerró y no se encontró un movimiento registrado con esta clave. No se agregó ningún movimiento; puedes iniciar otro turno.');
        return;
      }
      if (error) throw error;
      clearPendingPOSCashMovement(cashMovementRecoveryStorageKey);
      setCashMovementRecovery({storageKey:cashMovementRecoveryStorageKey,status:'ready',pending:null,error:''});
      setShowCashMovementModal(false);
      setCashMovementAmount('');
      setCashMovementReason('');
      setCashReloadTick((tick) => tick + 1);
      flash(`Movimiento de ${intent.direction === 'in' ? 'ingreso' : 'retiro'} (${formatMoney(amount)}) registrado.`);
    } catch (err: any) {
      const detail=err?.message||'No se pudo confirmar la respuesta del servidor.';
      flash(!requestSent
        ? `No se envió el movimiento: no se pudo guardar su recuperación segura (${detail}). Revisa el navegador e inténtalo de nuevo.`
        : `No se confirmó el resultado (${detail}). El movimiento quedó guardado para reintentar con la misma clave y evitar duplicarlo.`);
    } finally {
      setSavingCashMovement(false);
    }
  };

  const handleExpressCashCheckout = async () => {
    if (!form.quoteId && !cart.length) {
      focusCheckoutField('[data-pos-product-search-input="true"]');
      flash('Agrega un artículo o cotización antes de cobrar.');
      return;
    }
    if (activeTotal <= 0) {
      flash('La orden requiere un total mayor a cero.');
      return;
    }
    if (!discountReasonValid) {
      focusCheckoutField('#pos-discount-reason');
      flash('Escribe el motivo del descuento antes de continuar.');
      return;
    }
    if (customerNameMissing) {
      focusCheckoutField('.pos-customer-picker input[role="combobox"]');
      flash('Completa el nombre del cliente o limpia la búsqueda.');
      return;
    }
    setChargeNow(true);
    setPayments([
      {
        id: 'payment-1',
        method: 'Efectivo',
        amount: activeTotal.toFixed(2),
        reference: '',
        note: 'Cobro exprés en efectivo',
      },
    ]);
    if (requiresWorkDetails && !validateWorkDetails()) {
      setCheckoutStep('details');
      return;
    }
    setCheckoutStep('payment');
    setMobileSummaryOpen(true);
    flash('Cobro exprés en efectivo seleccionado con monto exacto.');
  };
  const refreshParkedOrders=async(append=false)=>{
    if(!supabase||!organizationId)return;
    const start=append?parkedOrdersOffset:0;
    const [{data:orders,error:ordersError},{data:branches,error:branchesError},{data:memberships,error:membershipsError}]=await Promise.all([
      supabase.from('parked_pos_orders').select('id,branch_id,created_by,payload,total,idempotency_key,created_at,updated_at').eq('organization_id',organizationId).eq('status','parked').order('updated_at',{ascending:false}).range(start,start+49),
      supabase.from('branches').select('id,code,name').eq('organization_id',organizationId),
      user?.id?supabase.from('organization_memberships').select('branch_id,role').eq('organization_id',organizationId).eq('user_id',user.id).eq('active',true):Promise.resolve({data:[],error:null}),
    ]);
    if(ordersError)throw ordersError;
    if(branchesError)throw branchesError;
    setBranchNames(Object.fromEntries((branches||[]).map(branch=>[branch.id,branch.name||branch.code])));
    const activeMemberships=membershipsError?[]:(memberships||[]);
    const memberBranchIds=[...new Set(activeMemberships.map(membership=>membership.branch_id).filter(Boolean))];
    const managerMemberships=membershipsError?[]:(memberships||[]).filter(membership=>['owner','admin','manager'].includes(membership.role));
    const hasOrgWideAccess=managerMemberships.some(membership=>!membership.branch_id);
    if(!autoBranchAppliedRef.current&&!hasOrgWideAccess&&memberBranchIds.length===1&&!activeParkedOrderId&&!pendingSaleRecoveryMode&&!cart.length&&!form.quoteId){
      const assignedBranch=(branches||[]).find(branch=>branch.id===memberBranchIds[0]);
      if(assignedBranch?.code){
        autoBranchAppliedRef.current=true;
        setForm((current)=>current.branchCode===assignedBranch.code?current:{...current,branchCode:assignedBranch.code});
      }
    }
    setParkedManagerAccess({all:managerMemberships.some(membership=>!membership.branch_id),branchIds:managerMemberships.map(membership=>membership.branch_id).filter(Boolean)});
    const visible=(orders||[]).filter(order=>order.created_by===user?.id||order.branch_id===selectedBranchId||memberBranchIds.includes(order.branch_id)||managerMemberships.some(membership=>!membership.branch_id));
    setParkedOrders(current=>append?[...current,...visible.filter(order=>!current.some(existing=>existing.id===order.id))]:visible);
    setParkedOrdersOffset(start+(orders||[]).length);setParkedOrdersHasMore((orders||[]).length===50);
  };
  useEffect(()=>{let active=true;if(!supabase||!organizationId)return undefined;refreshParkedOrders().catch(error=>{if(active)flash(`No se pudieron cargar las órdenes en espera: ${error.message}`);});return()=>{active=false;};},[organizationId,form.branchCode]);
  const canSearchCustomers=hasPermission('crm','view');
  const customerLookupActive=customerQuery.trim().length>=2||normalizeCustomerPhone(form.customerPhone).length>=3||form.customerEmail.trim().length>=3||String(form.customerDocumentReference||'').replace(/\D/g,'').length>=4;
  useEffect(()=>{
    let active=true;
    if(!supabase||!organizationId||!canSearchCustomers||form.customerId||!customerLookupActive){setCustomerSearch({loading:false,results:null,error:'',hasMore:false});return()=>{active=false;};}
    setCustomerSearch({loading:true,results:null,error:'',hasMore:false});
    const timeout=window.setTimeout(()=>{
      void (async()=>{try{
        const {data:rows,error}=await supabase.rpc('search_visualcorp_pos_customers',{p_query:customerQuery,p_phone:form.customerPhone,p_email:form.customerEmail,p_document_reference:form.customerDocumentReference,p_limit:Math.min(customerSearchLimit+1,20)});
        if(!active)return;
        if(error){setCustomerSearch({loading:false,results:null,error:error.message||'No se pudo buscar clientes.',hasMore:false});return;}
        const responseRows=Array.isArray(rows)?rows:[];
        const results=responseRows.slice(0,customerSearchLimit).map((row)=>({id:row.id,name:row.full_name,phone:row.phone||'',email:row.email||'',documentReference:row.document_reference||'',notes:row.notes||'',preferences:row.preferences||{},tags:row.tags||[]}));
        setCustomerSearch({loading:false,results,error:'',hasMore:responseRows.length>customerSearchLimit});
      }catch(error){if(active)setCustomerSearch({loading:false,results:null,error:error.message||'No se pudo buscar clientes.',hasMore:false});}})();
    },260);
    return()=>{active=false;window.clearTimeout(timeout);};
  },[customerQuery,form.customerPhone,form.customerEmail,form.customerDocumentReference,form.customerId,organizationId,canSearchCustomers,customerLookupActive,customerSearchLimit,customerSearchRequest]);
  const selectedCustomer=(data.customers||[]).find((customer)=>customer.id===form.customerId)||(selectedCustomerSnapshot?.id===form.customerId?selectedCustomerSnapshot:undefined)||(form.quoteId&&form.customerId?{id:form.customerId,name:form.customer,phone:form.customerPhone,email:form.customerEmail,documentReference:form.customerDocumentReference}:undefined);
  const customerCandidates=[...(data.customers||[]),...(customerSearch.results||[])];
  const duplicateCustomer=!selectedCustomer&&customerCandidates.find((customer)=>{
    const newEmail=String(form.customerEmail||'').trim().toLocaleLowerCase('es');
    const newDocument=String(form.customerDocumentReference||'').replace(/\W/g,'').toLocaleLowerCase('es');
    const newPhone=normalizeCustomerPhone(form.customerPhone);
    return Boolean((newEmail&&String(customer.email||'').trim().toLocaleLowerCase('es')===newEmail)||(newDocument&&String(customer.documentReference||'').replace(/\W/g,'').toLocaleLowerCase('es')===newDocument)||(newPhone.length>=8&&normalizeCustomerPhone(customer.phone)===newPhone));
  });
  const customerNameMissing=!selectedCustomer&&Boolean((customerQuery.trim()||form.customerPhone.trim()||form.customerEmail.trim()||form.customerDocumentReference.trim())&&!form.customer.trim());
  const customerLookupPending=!selectedCustomer&&customerLookupActive&&canSearchCustomers&&(customerSearch.loading||(!customerSearch.results&&!customerSearch.error));
  const customerLookupFailed=!selectedCustomer&&customerLookupActive&&canSearchCustomers&&Boolean(customerSearch.error);
  const canViewCustomerHistory=hasPermission('sales','view')&&canSearchCustomers;
  useEffect(()=>{
    if(!form.customerId||!canViewCustomerHistory||!supabase||!organizationId){setCustomerHistory({loading:false,count:0,rows:[],summary:null});return;}
    let active=true;setCustomerHistory({loading:true,count:0,rows:[],summary:null});
    supabase.rpc('get_visualcorp_pos_customer_summary',{p_customer_id:form.customerId}).then(({data:result,error})=>{
      if(!active)return;
      if(error){flash(`No se pudo cargar el historial completo del cliente: ${error.message}`);setCustomerHistory({loading:false,count:0,rows:[],summary:null});return;}
      const summary=result&&typeof result==='object'?result:{};
      const rows=Array.isArray(summary.recent_purchases)?summary.recent_purchases:[];
      setCustomerHistory({loading:false,count:Number(summary.purchase_count)||0,rows:rows.map((sale)=>({id:sale.id,code:sale.code,total:Number(sale.total)||0,date:sale.date,description:sale.description||sale.code||'Compra registrada'})),summary:{netSpent:Number(summary.net_spent)||0,netPaid:Number(summary.net_paid)||0,refunded:Number(summary.refunded)||0,balanceDue:Number(summary.balance_due)||0,lastPurchaseAt:summary.last_purchase_at||'',topProducts:Array.isArray(summary.top_products)?summary.top_products.map((product)=>({name:String(product.name||''),quantity:Number(product.quantity)||0})):[]}});
    });
    return()=>{active=false;};
  },[form.customerId,canViewCustomerHistory,organizationId]);
  const selectedBranchId=cashierSession.branch?.code===form.branchCode?cashierSession.branch.id:data.branches.find((branch)=>branch.code===form.branchCode)?.id||'';
  const canEditPOSSales = Boolean(selectedBranchId && hasPermission('sales', 'edit', selectedBranchId));
  const [quickScanEnabled] = useState(true);
  const posTabIdRef = useRef<string>(createPOSTabId());
  const templateScopeKey = `${organizationId || 'sin-org'}:${user?.id || 'sin-user'}`;
  const [workTemplates, setWorkTemplates] = useState<POSWorkTemplate[]>([]);
  useEffect(() => { setWorkTemplates(loadPOSWorkTemplates(templateScopeKey)); }, [templateScopeKey]);
  const artworkPreflightSummary = useMemo(
    () => summarizePOSArtworkPreflight({ assets: saleAssets, cartLines: cart }),
    [saleAssets, cart],
  );
  const canViewPOSCosts = hasPermission('finance', 'view') || roles.some((role) => ['owner', 'admin', 'manager'].includes(role));
  const canDeliverPOS = Boolean(selectedBranchId && (hasPermission('production', 'edit', selectedBranchId) || hasPermission('sales', 'edit', selectedBranchId)));
  const { links: catalogLinks, recipes: materialRecipes, inventory: commercialInventory, status: catalogLinkStatus } =
    useCommercialStock(activeCommercialModule, selectedBranchId, materialRecipesReload);
  const materialRecipesStatus = catalogLinkStatus;
  const branchName=data.branches.find((branch)=>branch.code===form.branchCode)?.name||(form.branchCode==='GIGA'?'Gigaprint':form.branchCode==='VIS'?'Visual Corp':form.branchCode);
  const quotePreview=centralQuotes.find((quote)=>quote.id===form.quoteId);
  const recoveredQuoteLines=pendingSaleRecoveryMode&&pendingSaleSnapshotRef.current?.form?.quoteId===form.quoteId&&Array.isArray(pendingSaleSnapshotRef.current?.saleLines)?pendingSaleSnapshotRef.current.saleLines:[];
  const currentQuoteLines=useMemo(()=>getPOSQuoteSaleLines(quotePreview).map((line)=>{
    const links=catalogLinks.filter((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===line.catalog_product_id);
    const recoveredLine=recoveredQuoteLines.find((candidate:any)=>candidate.line_key===line.line_key);
    const hasSelected=Object.prototype.hasOwnProperty.call(selectedQuoteVariants,line.line_key);
    const requestedVariantId=String(hasSelected?selectedQuoteVariants[line.line_key]:recoveredLine?.variant_id||line.variant_id||'');
    const matchingLink=links.find((link)=>link.inventory_variant_id===requestedVariantId);
    const variantId=matchingLink?.inventory_variant_id||(links.length===1?links[0].inventory_variant_id:'');
    return {...line,variant_id:variantId||null};
  }),[quotePreview,catalogLinks,selectedBranchId,pendingSaleRecoveryMode,selectedQuoteVariants,form.quoteId,pendingSaleSnapshotRef.current]);
  useEffect(()=>{
    if(!form.quoteId){setSelectedQuoteVariants({});return;}
    const quote=centralQuotes.find((row:any)=>row.id===form.quoteId);
    const lines=getPOSQuoteSaleLines(quote);
    setSelectedQuoteVariants((current)=>{
      const next:Record<string,string>={};
      lines.forEach((line)=>{
        const links=catalogLinks.filter((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===line.catalog_product_id);
        const previous=Object.prototype.hasOwnProperty.call(current,line.line_key)?current[line.line_key]:String(line.variant_id||'');
        next[line.line_key]=links.find((link)=>link.inventory_variant_id===previous)?.inventory_variant_id||(links.length===1?links[0].inventory_variant_id:'');
      });
      return next;
    });
  },[form.quoteId,selectedBranchId,catalogLinks,centralQuotes]);
  useEffect(()=>{
    if(!selectedBranchId||catalogLinkStatus!=='ready')return;
    setCart((current)=>{
      let changed=false;
      const next=current.map((line:any)=>{
        if(!line.productId)return line;
        const links=catalogLinks.filter((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===line.productId);
        const stillLinked=links.some((link)=>link.inventory_variant_id===line.inventoryVariantId);
        if(links.length===1&&line.inventoryVariantId!==links[0].inventory_variant_id){changed=true;return {...line,inventoryVariantId:links[0].inventory_variant_id};}
        if(line.inventoryVariantId&&!stillLinked){changed=true;return {...line,inventoryVariantId:''};}
        return line;
      });
      return changed?next:current;
    });
  },[catalogLinks,selectedBranchId,catalogLinkStatus]);
  const hasPreviewItems=Boolean(form.quoteId?currentQuoteLines.length:cart.length);
  const quoteFinancial=getPOSQuoteFinancial(quotePreview);
  const quoteHasFinancial=Boolean(quoteFinancial&&Number.isFinite(Number(quoteFinancial.subtotal)));
  const quoteTaxApplied=quoteHasFinancial&&quoteFinancial.iva_applied===true;
  const quoteTaxRate=quoteHasFinancial?Number(quoteFinancial.iva_rate)||0:0;
  const quoteTaxAmount=quoteTaxApplied?Number(quoteFinancial.iva_amount)||0:0;
  const quoteSubtotal=quoteHasFinancial?Number(quoteFinancial.subtotal)||0:currentQuoteLines.reduce((sum,line)=>sum+Number(line.subtotal??(Number(line.quantity)*Number(line.unit_price))),0);
  const quoteDiscount=quoteHasFinancial?Number(quoteFinancial.discount_amount)||0:0;
  const quoteShipping=quoteHasFinancial?Number(quoteFinancial.shipping_cost)||0:0;
  const cartTotal=roundMoney(cart.reduce((sum,line)=>sum+(Number(line.total)||Number(line.quantity)*Number(line.unitPrice)),0));
  const cartGrossSubtotal=roundMoney(cart.reduce((sum,line)=>sum+getPOSCartLineFinancials(line,data.calculatorSettings||{}).subtotal,0));
  const cartLineDiscountTotal=roundMoney(Math.max(0,cartGrossSubtotal-cartTotal));
  const cartQuantitySummary=[...cart.reduce((summary,line)=>{
    const key=line.mode==='area'?'piezas':String(line.unit||'unidad').trim().toLocaleLowerCase('es');
    const current=summary.get(key)||{label:line.mode==='area'?'piezas':String(line.unit||'unidad').trim(),quantity:0};
    current.quantity+=Number(line.quantity)||0;
    summary.set(key,current);
    return summary;
  },new Map<string,{label:string;quantity:number}>()).values()].map((item)=>`${item.quantity} ${item.quantity===1?item.label:pluralizePOSUnit(item.label)}`).join(' · ');
  const manualDiscountPercent=Math.min(40,Math.max(0,Math.round(Number(discountPercent)||0)));
  const manualDiscountAmount=roundMoney(cartTotal*manualDiscountPercent/100);
  const discountedSubtotal=roundMoney(Math.max(0,cartTotal-manualDiscountAmount));
  const effectiveTaxRate = requiresInvoice ? configuredTaxRate : 0;
  const manualTaxAmount = requiresInvoice ? roundMoney(discountedSubtotal * effectiveTaxRate / 100) : 0;
  const discountReasonValid=Boolean(form.quoteId||manualDiscountAmount===0||(discountReason.trim().length>=3&&discountReason.trim().length<=300));
  const activeTotal=form.quoteId?Number(form.total)||0:roundMoney(discountedSubtotal+manualTaxAmount);
  const activeSubtotal=form.quoteId?quoteSubtotal:cartGrossSubtotal;
  const activeLineDiscount=form.quoteId?0:cartLineDiscountTotal;
  const activeDiscount=form.quoteId?quoteDiscount:manualDiscountAmount;
  const activeTaxRate=form.quoteId?quoteTaxRate:effectiveTaxRate;
  const activeTaxAmount=form.quoteId?quoteTaxAmount:manualTaxAmount;
  const activeShipping=form.quoteId?quoteShipping:0;
  const activeTaxApplied=form.quoteId?quoteTaxApplied:requiresInvoice;
  const activeTaxLabel=form.quoteId?(quoteHasFinancial?'Sin factura (0% IVA)':'No consta en la cotización'):'Sin factura (sin IVA)';
  const quoteDepositRate = resolveDepositPercent(quoteDepositPercent, 50);
  const quoteDepositAmount = roundMoney((activeTotal * quoteDepositRate) / 100);
  const quoteBalanceAmount = roundMoney(Math.max(0, activeTotal - quoteDepositAmount));
  const paymentBreakdown=calculatePOSPaymentBreakdown(activeTotal,payments);
  const paymentPreview=paymentBreakdown.applied;
  const catalogById=useMemo(()=>new Map<string,any>(data.catalog.map(product=>[product.id,product])),[data.catalog]);
  const selectedCartProduct=catalogById.get(cartProductId);
  const catalogKindProducts=useMemo(()=>data.catalog.filter(product=>catalogKind==='service'?isPOSServiceProduct(product):!isPOSServiceProduct(product)),[data.catalog,catalogKind]);
  const catalogContextCounts=useMemo(()=>catalogContexts.map(({kind,mode})=>data.catalog.filter(product=>
    isPOSServiceProduct(product)===(kind==='service')&&(product.mode==='area'?'area':'quantity')===mode).length),[data.catalog]);
  const modeCatalog=useMemo(()=>catalogKindProducts.filter(product=>(product.mode==='area'?'area':'quantity')===cartMode),[catalogKindProducts,cartMode]);
  const productSearchContextCatalog=useMemo(()=>catalogSearchAll?data.catalog:modeCatalog,[catalogSearchAll,data.catalog,modeCatalog]);
  const [poNumber, setPoNumber] = useState('');
  const [poPaymentTerms, setPoPaymentTerms] = useState('');
  const [cashierBarOpen, setCashierBarOpen] = useState(false);
  const [workOrderSetupOpen, setWorkOrderSetupOpen] = useState(false);
  const deferredCartSearch = useDeferredValue(cartSearch);
  const searchCatalog=useMemo(()=>selectPOSSearchProducts<any>(data.catalog,productSearchContextCatalog,deferredCartSearch),[data.catalog,productSearchContextCatalog,deferredCartSearch]);
  const cartFamilies=useMemo(()=>[...new Set<string>(searchCatalog.map(product=>String(product.family||'')).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'es')),[searchCatalog]);
  const canViewPOSSales=hasPermission('sales','view');
  const canManageBackorders=hasPermission('purchases','edit');
  const hasPendingBackorderAuthorization=Boolean(pendingSaleRecoveryMode&&pendingSaleSnapshotRef.current?.allowBackorder===true);
  const salesAdvisor = useSalesAdvisor();
  const useSessionAdvisor = salesAdvisor.delegated || !salesAdvisor.resolved;
  const selectedAdvisorId = useSessionAdvisor ? null : form.quoteId ? quotePreview?.advisor_id : form.advisorId;
  const selectedAdvisor = commercialAdvisors.find((member:any) => member.user_id === selectedAdvisorId);
  const advisorDisplayName = selectedAdvisor?.full_name || (!useSessionAdvisor && form.quoteId && quotePreview?.advisor_name) || salesAdvisor.name;
  const advisorEmail = selectedAdvisor?.email || (!useSessionAdvisor && form.quoteId && quotePreview?.advisor_email)
    || (selectedAdvisorId && selectedAdvisorId !== user?.id ? '' : salesAdvisor.email);
  const posPreviewItems=form.quoteId?currentQuoteLines.map((line:any)=>({
    id:line.line_key,
    name:line.name||line.description,
    description:line.description||line.name,
    category:line.category||'',
    width_cm:line.widthCm,
    height_cm:line.heightCm,
    area_m2:line.totalArea,
    unit:line.unit||'unidad',
    quantity:Number(line.quantity)||0,
    piece_quantity:Number(line.pieceQuantity)||Number(line.quantity)||0,
    unit_price:Number(line.base_unit_price??line.unit_price)||0,
    line_total:Number(line.subtotal??line.line_total)||0,
  })):cart.map((line:any)=>{
    const financials=getPOSCartLineFinancials(line,data.calculatorSettings||{});
    return{
      id:line.key,
      name:line.name,
      description:line.description||line.name,
      category:line.family||'',
      width_cm:line.widthCm,
      height_cm:line.heightCm,
      area_m2:line.mode==='area'?line.areaTotal:undefined,
      unit:line.mode==='area'?'m²':line.unit||'unidad',
      quantity:line.mode==='area'?Number(line.billingQuantity)||Number(line.quantity):Number(line.quantity),
      piece_quantity:Number(line.quantity)||0,
      unit_price:Number(line.baseUnitPrice??line.unitPrice)||0,
      line_total:financials.subtotal,
    };
  });
  const posPreviewSubtotal0=form.quoteId?Number(quoteFinancial?.subtotal_0)||0:0;
  const posPreviewDocument:QuoteData={
    id:form.quoteId||undefined,
    quote_code:quotePreview?.quote_code||quotePreview?.code||'',
    branch_code:form.branchCode,
    branch_name:branchName,
    status:'Vista previa',
    created_at:quotePreview?.created_at,
    advisor_name:advisorDisplayName,
    advisor_email:advisorEmail,
    customer_name:form.customer||quotePreview?.customer_name||'',
    customer_document:form.customerDocumentReference||quotePreview?.customer_document||quotePreview?.customer_ruc||'',
    customer_phone:form.customerPhone||quotePreview?.customer_phone||'',
    customer_email:form.customerEmail||quotePreview?.customer_email||'',
    customer_address:fulfillment.installationRequired?fulfillment.installationAddress:quotePreview?.customer_address||'',
    items:posPreviewItems,
    subtotal_15:form.quoteId&&quoteFinancial?.subtotal_15!=null?Number(quoteFinancial.subtotal_15):(activeTaxApplied?Math.max(0,activeSubtotal-posPreviewSubtotal0):0),
    subtotal_0:form.quoteId?posPreviewSubtotal0:(activeTaxApplied?0:activeSubtotal),
    discount_amount:roundMoney(activeLineDiscount+activeDiscount),
    discount_percent:activeSubtotal>0?Math.round((activeLineDiscount+activeDiscount)/activeSubtotal*100):0,
    tax_rate:activeTaxApplied&&activeTaxRate>0?activeTaxRate:0,
    tax_amount:activeTaxApplied?activeTaxAmount:0,
    tax_applied:activeTaxApplied,
    shipping_cost:activeShipping,
    total:activeTotal,
  };
  const copyPOSWhatsApp=async()=>{
    const messageItems=form.quoteId?currentQuoteLines.map((line:any)=>{const pieces=Number(line.pieceQuantity)||Number(line.quantity)||0;const finishing=calculateCommercialFinishing(line.finishing_options,pieces,data.calculatorSettings||{});return{name:line.description,quantity:line.quantity,pieceQuantity:line.pieceQuantity,pieceUnit:'piezas',totalArea:line.totalArea,unit:line.unit,dimensions:line.widthCm&&line.heightCm?`${line.widthCm} × ${line.heightCm} cm`:undefined,unitPrice:line.unit_price,lineTotal:line.line_total??line.unit_price*line.quantity,finishingSummary:finishing.summary};}):cart.map((line:any)=>{const finishing=calculateCommercialFinishing(line.finishing,line.quantity,data.calculatorSettings||{});return{name:line.name,quantity:line.mode==='area'?line.billingQuantity:line.quantity,pieceQuantity:line.mode==='area'?line.quantity:undefined,pieceUnit:'piezas',totalArea:line.mode==='area'?line.areaTotal:undefined,unit:line.mode==='area'?'m²':line.unit,dimensions:line.widthCm&&line.heightCm?`${line.widthCm} × ${line.heightCm} cm`:undefined,unitPrice:line.unitPrice,lineTotal:line.total,finishingSummary:finishing.summary};});
    if(!messageItems.length){flash('Agrega un artículo o una cotización antes de copiar.');return;}
    const message=buildPOSWhatsAppMessage({advisor:advisorDisplayName,advisorEmail,customer:form.customer,branch:branchName,reference:quotePreview?.quote_code,items:messageItems,total:activeTotal,quoteFinancial,subtotal:form.quoteId?undefined:cartTotal,discountAmount:manualDiscountAmount,discountPercent:manualDiscountPercent,discountReason,taxRate:activeTaxRate,taxAmount:activeTaxAmount});
    try{await copyTextToClipboard(message);flash('Resumen de la orden copiado para WhatsApp.');}catch(error:any){flash(error?.message||'No se pudo copiar el mensaje.');}
  };
  const saleMaterialLines=form.quoteId&&pendingSaleRecoveryMode&&Array.isArray(pendingSaleSnapshotRef.current?.saleLines)&&pendingSaleSnapshotRef.current.saleLines.length?sanitizePOSSaleLines(pendingSaleSnapshotRef.current.saleLines):form.quoteId?currentQuoteLines:cart.map((line)=>({line_key:line.key,catalog_product_id:line.productId||null,description:line.description||line.name,quantity:Number(line.billingQuantity)||line.quantity}));
  const updateMaterialRequest=(lineKey:string,recipeId:string,quantity:string)=>setMaterialRequestsByLine((current)=>{
    const next=(current[lineKey]||[]).filter((request)=>request.recipeId!==recipeId);
    return {...current,[lineKey]:[...next,{recipeId,quantity}]};
  });
  const productionLines:ProductionLine[]=form.quoteId?currentQuoteLines.map((line)=>({line_key:line.line_key,name:line.description,productId:line.catalog_product_id,widthCm:line.widthCm,heightCm:line.heightCm,optionChoice:line.optionChoice})):cart.map((line)=>({line_key:line.key,name:line.name,productId:line.productId,widthCm:line.widthCm,heightCm:line.heightCm,optionChoice:line.optionChoice}));
  const requiresWorkDetails=fulfillment.installationRequired||productionLines.some((line)=>line.productId&&isProductionWorkflowCode(recommendedWorkflowByProduct[line.productId]))||saleMaterialLines.some((line)=>line.catalog_product_id&&(materialRecipesStatus!=='ready'||materialRecipes.some((recipe)=>recipe.active&&recipe.branch_id===selectedBranchId&&recipe.catalog_product_id===line.catalog_product_id&&recipe.calculation_mode==='explicit_quantity')));
  const pendingQuoteSnapshotChanged=Boolean(pendingSaleRecoveryMode&&form.quoteId&&Array.isArray(pendingSaleSnapshotRef.current?.saleLines)&&pendingSaleSnapshotRef.current.saleLines.length&&posSaleLinesSignature(pendingSaleSnapshotRef.current.saleLines)!==posSaleLinesSignature(currentQuoteLines));
  const pendingOperationChanged=pendingSaleChanged||pendingQuoteSnapshotChanged;
  const previewLines=form.quoteId?currentQuoteLines.map((line)=>({line_key:line.line_key,catalog_product_id:line.catalog_product_id,variant_id:line.variant_id||null,quantity:line.quantity})):cart.map((line)=>({line_key:line.key,catalog_product_id:line.productId||null,variant_id:line.inventoryVariantId||null,quantity:Number(line.billingQuantity)||Number(line.quantity)}));
  const previewShortages=findPOSStockShortages(previewLines,catalogLinks,selectedBranchId,commercialInventory);
  const previewRecipeShortages=findPOSRecipeShortages(saleMaterialLines,materialRecipes,selectedBranchId,commercialInventory,materialRequestsByLine);
  const previewRecipeConfigurationIssues=previewRecipeShortages.filter((issue)=>issue.kind==='configuration');
  const previewConfigurationIssues=[...previewShortages.filter((issue)=>issue.kind==='configuration'),...previewRecipeConfigurationIssues,...findPOSRecipeLinkConflicts(saleMaterialLines,catalogLinks,materialRecipes,selectedBranchId)];
  const allPreviewShortages=[...previewShortages.filter((issue)=>issue.kind!=='configuration'),...previewRecipeShortages.filter((issue)=>issue.kind!=='configuration'&&issue.kind!=='roll-allocation')];
  // Notify on missing stock/pending count without blocking the sale.
  const backorderPermissionMissing=false;
  const refreshPOSDaySales=useCallback(async()=>{
    if(!supabase||!organizationId||!selectedBranchId){setPosDaySales([]);setPosSalesSummary({totalCount:0,totalAmount:0,totalBalance:0,commonMethod:'—'});setPosSalesStatus('loading');return;}
    if(!canViewPOSSales){setPosDaySales([]);setPosSalesSummary({totalCount:0,totalAmount:0,totalBalance:0,commonMethod:'—'});setPosSalesStatus('restricted');return;}
    setPosSalesStatus('loading');
    try{
      const now=new Date();
      let from:string|null=null;
      let to:string|null=null;
      if(recentSalesPeriod!=='all'){
        const days=recentSalesPeriod==='today'?1:Number(recentSalesPeriod);
        const start=new Date(now);start.setHours(0,0,0,0);start.setDate(start.getDate()-days+1);
        const end=new Date(now);end.setHours(0,0,0,0);end.setDate(end.getDate()+1);
        from=start.toISOString();to=end.toISOString();
      }
      const pendingIds=balancePaymentRecoveryMatches?Object.keys(balancePaymentRecovery.pending):[];
      const {data,error}=await supabase.rpc('search_visualcorp_pos_sales',{
        p_organization_id:organizationId,p_branch_id:selectedBranchId,p_query:debouncedRecentSalesQuery,
        p_balance_filter:recentSalesFilter,p_from:from,p_to:to,p_limit:40,p_offset:posSalesPage*40,p_include_sale_ids:pendingIds,
      });
      if(error)throw error;
      const rows=Array.isArray(data?.items)?data.items:[];
      const mapped=rows.map((row:any)=>({...row,total:Number(row.total)||0,adjustedTotal:Number(row.adjusted_total)||0,returnedValue:Number(row.returned_value)||0,paid:Number(row.paid)||0,settledRefund:Number(row.settled_refund)||0,balance:Number(row.balance)||0,customerCredit:Number(row.customer_credit)||0,quantity:Number(row.quantity)||0,pendingBalancePayment:Boolean(balancePaymentRecovery.pending[row.id])}));
      setPosDaySales((current) => {
        if (posSalesPage === 0) return mapped;
        const existingIds = new Set(current.map((sale: any) => sale.id));
        return [...current, ...mapped.filter((sale: any) => !existingIds.has(sale.id))];
      });setPosSalesHasMore(Boolean(data?.has_more));
      setPosSalesSummary({totalCount:Number(data?.total_count)||0,totalAmount:Number(data?.total_amount)||0,totalBalance:Number(data?.total_balance)||0,commonMethod:String(data?.common_method||'—')});
      setPosSalesStatus('ready');
    }catch{setPosDaySales([]);setPosSalesHasMore(false);setPosSalesSummary({totalCount:0,totalAmount:0,totalBalance:0,commonMethod:'—'});setPosSalesStatus('error');}
  },[organizationId,selectedBranchId,canViewPOSSales,balancePaymentRecoveryMatches,balancePaymentRecovery.pending,recentSalesPeriod,recentSalesFilter,debouncedRecentSalesQuery,posSalesPage]);
  useEffect(()=>{void refreshPOSDaySales();},[refreshPOSDaySales]);
  const salesToday=posDaySales;
  const inventoryByVariant=useMemo(()=>{
    const rows=new Map<string,any[]>();
    commercialInventory.filter(row=>row.branchId===selectedBranchId&&!row.archived).forEach(row=>rows.set(row.variantId,[...(rows.get(row.variantId)||[]),row]));
    return rows;
  },[commercialInventory,selectedBranchId]);
  const linksByProduct=useMemo(()=>catalogLinks.filter(link=>link.active&&link.branch_id===selectedBranchId).reduce((links,link)=>{
    links.set(link.catalog_product_id,[...(links.get(link.catalog_product_id)||[]),link]);return links;
  },new Map<string,any[]>()),[catalogLinks,selectedBranchId]);
  const skuCodesByProduct=useMemo(()=>Object.fromEntries(data.catalog.map(product=>{
    const links=linksByProduct.get(product.id)||[];
    const codes=links.flatMap(link=>(inventoryByVariant.get(link.inventory_variant_id)||[]).filter(stock=>stock.location===(link.location_code||'MAIN')).flatMap(stock=>[stock.sku,stock.variantSku].filter(Boolean)));
    return [product.id,[...new Set([...codes,...(product.customOptions?.quantity_pricing?.legacy_skus||[])])]];
  })),[data.catalog,linksByProduct,inventoryByVariant]);
  const stockByProduct=useMemo(()=>Object.fromEntries(data.catalog.map(product=>{
    const links=linksByProduct.get(product.id)||[];
    if(!links.length)return [product.id,'Sin vínculo de inventario'];
    const stocks=links.map((link)=>getPOSLinkedVariantStock(link,commercialInventory));
    const counted=stocks.filter((stock)=>stock&&!stock.sourceStatus);
    const available=counted.reduce((sum,stock)=>sum+Number(stock.availableQuantity??(Number(stock.quantity||0)-Number(stock.reservedQuantity||0))),0);
    const unit=counted[0]?.unit||product.unit||'unidades';
    if(!counted.length)return [product.id,links.length>1?`${links.length} variantes · conteo pendiente`:'Disponibilidad por confirmar'];
    if(links.length>1&&counted.length<links.length)return [product.id,`Total parcial ${available} ${unit} · ${links.length-counted.length} variante(s) sin conteo`];
    return [product.id,links.length>1?`Total por ${links.length} variantes: ${available} ${unit}`:`Disponible: ${available} ${unit}`];
  })),[data.catalog,linksByProduct,commercialInventory]);
  const stockMetaByProduct=useMemo<Record<string,POSStockSemanticMeta>>(()=>Object.fromEntries(data.catalog.map(product=>{
    const links=linksByProduct.get(product.id)||[];
    if(!links.length){
      return [product.id,{tone:'unlinked',label:'Sin vínculo · no descuenta stock',linked:false}];
    }
    const stocks=links.map((link)=>({link,...getPOSLinkedVariantLabel(link,commercialInventory)}));
    const counted=stocks.filter((entry)=>entry.stock&&!entry.stock.sourceStatus);
    const primaryLink=links[0];
    if(!counted.length)return [product.id,{tone:'low',label:links.length>1?`${links.length} variantes · conteo pendiente`:'Conteo físico pendiente',locationCode:primaryLink.location_code||'',linked:true}];
    const available=counted.reduce((sum,entry)=>sum+Number(entry.stock.availableQuantity??(Number(entry.stock.quantity||0)-Number(entry.stock.reservedQuantity||0))),0);
    const minStock=counted.reduce((sum,entry)=>sum+Number(entry.stock.minStock||0),0);
    const unit=counted[0].stock.unit||product.unit||'unidades';
    const variantSummary=links.length>1?` · ${links.length} variantes`:
      (counted[0].label?` · ${counted[0].label}`:'');
    if(counted.length<links.length)return [product.id,{tone:'low',label:`Total parcial: ${available} ${unit}${variantSummary} · conteo pendiente`,availableQuantity:available,unit,locationCode:primaryLink.location_code||'',linked:true}];
    if(available<=0){
      return [product.id,{tone:'shortage',label:`Agotado (0 ${unit})${variantSummary} · Compra urgente`,availableQuantity:0,unit,locationCode:primaryLink.location_code||'',linked:true}];
    }
    if(minStock>0&&available<=minStock){
      return [product.id,{tone:'low',label:`Stock bajo: ${available} ${unit}${variantSummary}`,availableQuantity:available,unit,locationCode:primaryLink.location_code||'',linked:true}];
    }
    return [product.id,{tone:'available',label:`En stock: ${available} ${unit}${variantSummary}`,availableQuantity:available,unit,locationCode:primaryLink.location_code||'',linked:true}];
  })),[data.catalog,linksByProduct,commercialInventory]);
  const acceptedQuotes=useMemo(()=>centralQuotes.filter((quote)=>quote.status==='accepted'&&quote.price_confirmed&&quote.selected_total!==null),[centralQuotes]);
  const filteredRecentQuotes=useMemo(()=>{
    const q=quoteHistoryQuery.trim().toLocaleLowerCase('es');
    const list=centralQuotes.filter((quote:any)=>quote?.status!=='cancelled');
    if(!q)return list.slice(0,20);
    return list.filter((quote:any)=>
      String(quote.quote_code||'').toLocaleLowerCase('es').includes(q)||
      String(quote.customer_name||'').toLocaleLowerCase('es').includes(q)||
      String(quote.notes||'').toLocaleLowerCase('es').includes(q)
    ).slice(0,25);
  },[centralQuotes,quoteHistoryQuery]);
  const filteredAcceptedQuotes=useMemo(()=>{
    if(!quoteSearchQuery.trim())return acceptedQuotes;
    const q=quoteSearchQuery.trim().toLocaleLowerCase('es');
    return acceptedQuotes.filter((quote: any)=>
      String(quote.quote_code||'').toLocaleLowerCase('es').includes(q) ||
      String(quote.customer_name||'').toLocaleLowerCase('es').includes(q) ||
      String(quote.title||'').toLocaleLowerCase('es').includes(q)
    );
  },[acceptedQuotes,quoteSearchQuery]);
  const filteredParkedOrders=useMemo(()=>{
    const query=parkedSearchQuery.trim().toLocaleLowerCase('es');
    if(!query)return parkedOrders;
    return parkedOrders.filter((order:any)=>{
      const payload=order.payload||{};
      const quote=centralQuotes.find((candidate:any)=>candidate.id===payload.form?.quoteId);
      const haystack=[payload.form?.customer,payload.form?.description,quote?.quote_code,quote?.customer_name,branchNames[order.branch_id],order.id].join(' ').toLocaleLowerCase('es');
      return haystack.includes(query);
    });
  },[parkedOrders,parkedSearchQuery,centralQuotes,branchNames]);
  const parkedBranchGroups = useMemo(
    () => groupParkedOrdersByBranch(filteredParkedOrders, branchNames),
    [filteredParkedOrders, branchNames],
  );
  const filteredRecentSales=salesToday;
  const missingCartAccessoryLink=cart.some(line=>trackedAccessoryProductIds.has(line.productId)&&!catalogLinks.some(link=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===line.productId));
  const saleAssetsNotDurable=saleAssets.length>0&&saleAssetsRecoveryStatus!=='ready';
  const invoiceBillingMissing=Boolean(
    requiresInvoice && !form.quoteId && (
      !form.customer.trim() || !form.customerDocumentReference.trim() || !form.customerPhone.trim()
    ),
  );
  const selectedCustomerSavedLocation=useMemo(()=>{
    const preferences=(selectedCustomer as any)?.preferences;
    const snapshotPreferences=selectedCustomerSnapshot?.id===form.customerId?(selectedCustomerSnapshot as any)?.preferences:null;
    for(const loc of [preferences?.location,preferences,snapshotPreferences?.location,snapshotPreferences]){
      if(!loc||typeof loc!=='object')continue;
      const address=String(loc.address??'').trim();
      const latitude=String(loc.latitude??'').trim();
      const longitude=String(loc.longitude??'').trim();
      const mapsUrl=String(loc.maps_url||loc.mapsUrl||'').trim()||(latitude&&longitude?buildGoogleMapsPinUrl(latitude,longitude):'');
      if(address||(latitude&&longitude)||mapsUrl)return {address,latitude,longitude,mapsUrl};
    }
    return null;
  },[selectedCustomer,selectedCustomerSnapshot,form.customerId]);
  const applyCustomerSavedLocation=()=>{
    if(!selectedCustomerSavedLocation)return;
    const {address,latitude,longitude,mapsUrl}=selectedCustomerSavedLocation;
    setFulfillment(current=>({...current,installationAddress:address,latitude,longitude}));
    setMapLink(mapsUrl);
    flash('Ubicación del cliente aplicada a esta orden.');
  };
  const canSubmitSale=Boolean(supabase&&user&&organizationId&&selectedBranchId&&canEditPOSSales&&saleAssetsRecoveryStatus!=='loading'&&saleAssetsRecoveryStatus!=='saving'&&!saleAssetsRecoveryMustResolve&&!saleAssetsNotDurable&&catalogLinkStatus==='ready'&&workflowRouteStatus==='ready'&&(form.quoteId||taxConfigurationStatus==='ready')&&(!saleMaterialLines.some((line)=>line.catalog_product_id)||materialRecipesStatus==='ready')&&!previewConfigurationIssues.length&&!missingCartAccessoryLink&&!backorderPermissionMissing&&!pendingSaleRecoveryError&&(!pendingSaleSnapshotMissing||pendingSaleSnapshotReviewed)&&!pendingOperationChanged&&!duplicateCustomer&&!customerLookupPending&&!customerLookupFailed&&!customerNameMissing&&!invoiceBillingMissing&&discountReasonValid&&activeTotal>0&&(form.quoteId||cart.length>0)&&!savingSale);
  const submitBlockReason=pendingSaleRecoveryError||(pendingSaleSnapshotMissing&&!pendingSaleSnapshotReviewed?'Se perdió el snapshot. Reconstruye y coteja el pedido original; confirma la revisión para reintentar con la misma clave protegida.':!canEditPOSSales?'No tienes permiso para registrar ventas en esta sucursal.':saleAssetsRecoveryStatus==='loading'?'Recuperando los adjuntos guardados…':saleAssetsRecoveryStatus==='saving'?'Guardando copia recuperable de los adjuntos…':saleAssetsRecoveryMustResolve?'No continuaré con esta venta hasta comprobar o recuperar los adjuntos pendientes. Recarga para volver a intentarlo.':saleAssetsNotDurable?'No confirmaré con adjuntos hasta guardar su copia recuperable en este navegador.':pendingOperationChanged?'Los datos de la operación o de la cotización cambiaron mientras la venta estaba pendiente. Recarga para restaurar la versión original antes de reintentar.':savingSale?'Guardando la venta…':!discountReasonValid?'Escribe el motivo del descuento (mínimo 3 y máximo 300 caracteres).':!form.quoteId&&taxConfigurationStatus==='loading'?'Consultando la tasa de IVA de la organización…':!form.quoteId&&taxConfigurationStatus==='error'?'No se pudo verificar la tasa de IVA. Recarga antes de confirmar la venta.':!selectedBranchId?'Cargando la sucursal seleccionada…':catalogLinkStatus==='checking'?'Comprobando los vínculos de inventario…':catalogLinkStatus==='error'?'No se pudieron consultar los vínculos de inventario. Recarga antes de confirmarlo.':saleMaterialLines.some((line)=>line.catalog_product_id)&&materialRecipesStatus!=='ready'?(materialRecipesStatus==='checking'?'Comprobando las recetas de materiales de esta sucursal…':'No se pudieron verificar las recetas. Vuelve a Detalles del trabajo y reintenta la consulta.'):previewConfigurationIssues.length?'Corrige los vínculos y datos de inventario indicados antes de cobrar.':missingCartAccessoryLink?'Vincula los ojales con su variante de inventario antes de confirmar esta venta.':backorderPermissionMissing?'Hay artículos sin conteo o materiales con existencias insuficientes. Se requiere permiso de edición de compras para confirmar una compra urgente.':duplicateCustomer?`Ya existe ${duplicateCustomer.name} con ese teléfono, correo o identificación. Selecciónalo para evitar crear un duplicado.`:customerLookupFailed?'No se pudo verificar si el cliente ya existe. Reintenta la búsqueda antes de confirmar.':customerLookupPending?'Buscando coincidencias del cliente…':customerNameMissing?'Completa el nombre del cliente o limpia la búsqueda si será una venta de mostrador.':invoiceBillingMissing?'Para emitir factura ingresa nombre, cédula/RUC y teléfono del cliente.':!form.quoteId&&!cart.length?'Agrega al menos un artículo al carrito para habilitar la venta.':activeTotal<=0?'La orden necesita un total mayor que cero.':!supabase||!user||!organizationId?'No se pudo validar la sesión para guardar la venta.':'');
  const posCounterIssues=useMemo<POSCounterIssue[]>(()=>{
    const issues: POSCounterIssue[]=[];
    if(pendingSaleRecoveryMode||pendingSaleRecoveryError)issues.push({code:'recovery',stage:'payment',state:'blocking',label:'Hay una operación pendiente de confirmar'});
    if(catalogLinkStatus==='checking'||(!form.quoteId&&taxConfigurationStatus==='loading')||workflowRouteStatus==='loading')issues.push({code:'verification',stage:'order',state:'checking',label:'Verificando catálogo, IVA y rutas de producción'});
    if(saleMaterialLines.some((line)=>line.catalog_product_id)&&materialRecipesStatus==='checking')issues.push({code:'recipes',stage:'details',state:'checking',label:'Comprobando recetas de materiales'});
    if(customerNameMissing)issues.push({code:'customer',stage:'order',state:'blocking',label:'Completa el nombre del cliente o limpia la búsqueda',focusId:'.pos-customer-picker input[role="combobox"]'});
    if(invoiceBillingMissing)issues.push({code:'invoice-billing',stage:'order',state:'blocking',label:'Para factura completa nombre, cédula/RUC y teléfono',focusId:'.pos-customer-picker input[role="combobox"]'});
    if(!discountReasonValid)issues.push({code:'discount',stage:'order',state:'blocking',label:'Escribe el motivo del descuento comercial',focusId:'#pos-discount-reason'});
    if(fulfillment.installationRequired&&!fulfillment.installationAddress.trim()&&!(fulfillment.latitude.trim()&&fulfillment.longitude.trim())&&!normalizeGoogleMapsUrl(mapLink))issues.push({code:'installation',stage:'details',state:'blocking',label:'Indica una dirección o ubicación en el mapa',focusId:'.pos-fulfillment-fields input'});
    if(previewConfigurationIssues.length)issues.push({code:'inventory-config',stage:'details',state:'blocking',label:'Revisa los vínculos de inventario o recetas'});
    if(backorderPermissionMissing)issues.push({code:'backorder',stage:'payment',state:'blocking',label:'Falta permiso de compras para confirmar faltantes'});
    return issues;
  },[pendingSaleRecoveryMode,pendingSaleRecoveryError,catalogLinkStatus,form.quoteId,taxConfigurationStatus,workflowRouteStatus,saleMaterialLines,materialRecipesStatus,customerNameMissing,invoiceBillingMissing,discountReasonValid,fulfillment.installationRequired,fulfillment.installationAddress,fulfillment.latitude,fulfillment.longitude,mapLink,previewConfigurationIssues.length,backorderPermissionMissing]);
  const posCounterNextAction=useMemo(()=>getPOSCounterNextAction({
    hasOrder:Boolean(form.quoteId||cart.length>0),
    unresolvedAttempt:Boolean(pendingSaleRecoveryMode||pendingSaleRecoveryError),
    issues:posCounterIssues,
  }),[form.quoteId,cart.length,pendingSaleRecoveryMode,pendingSaleRecoveryError,posCounterIssues]);
  const cartQuantityNumber=Number(cartQuantity);
  const cartWidthNumber=Number(cartWidthCm);
  const cartHeightNumber=Number(cartHeightCm);
  const cartAreaPerPiece=cartMode==='area'&&cartWidthNumber>0&&cartHeightNumber>0?Math.round((cartWidthNumber*cartHeightNumber/10000)*10000)/10000:0;
  const cartPricingBasis=selectedCartProduct?getQuoteBasis(selectedCartProduct,{quantity:cartQuantityNumber,area:cartAreaPerPiece}):0;
  const volumePricing=Boolean(selectedCartProduct?.customOptions?.quantity_pricing);
  const activeVolumeTier=volumePricing?getApplicableTier(selectedCartProduct,cartQuantityNumber):null;
  const customAgreedPriceNumber = Number(cartCustomUnitPrice);
  const hasCustomAgreedPrice = Number.isFinite(customAgreedPriceNumber) && customAgreedPriceNumber > 0;
  const cartCalculation=selectedCartProduct?calculatePOSLine({product:selectedCartProduct,mode:cartMode,quantity:cartQuantityNumber,widthCm:cartWidthNumber,heightCm:cartHeightNumber,tier:cartPriceTier,optionChoice:cartOptionChoice,customUnitPrice:hasCustomAgreedPrice?customAgreedPriceNumber:undefined}):null;
  const cartFinishingEstimate=calculateCommercialFinishing(cartFinishing,cartQuantityNumber,data.calculatorSettings||{});
  const cartPriceAvailable=Boolean(hasCustomAgreedPrice ? cartCalculation : (selectedCartProduct?.confirmed||selectedCartProduct?.published===true)&&cartCalculation&&!(isPOSServiceProduct(selectedCartProduct)&&selectedCartProduct.optionPrices?.length&&!cartOptionChoice));
  const selectedCartVariantLinks=selectedCartProduct?catalogLinks.filter(link=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===selectedCartProduct.id):[];
  const cartVariantStillLinked=selectedCartVariantLinks.some(link=>link.inventory_variant_id===cartVariantId);
  const effectiveCartVariantId=cartVariantStillLinked?cartVariantId:selectedCartVariantLinks.length===1?selectedCartVariantLinks[0].inventory_variant_id:'';
  const selectedCatalogLink=selectedCartVariantLinks.find(link=>link.inventory_variant_id===effectiveCartVariantId)||null;
  const measurementStockLink=selectedCatalogLink;
  const measurementStock=measurementStockLink&&getPOSLinkedVariantStock(measurementStockLink,commercialInventory);
  const measurementStockUnit=String(measurementStock?.unit||'').trim().toLocaleLowerCase('es');
  const measurementStockUnitIsArea=/^(m²|m2|m\^2|metro cuadrado|metros cuadrados)$/.test(measurementStockUnit);
  const invalidMeasurementStockLink=cartMode==='area'&&Boolean(measurementStockLink)&&!measurementStockUnitIsArea;
  const selectedLinkedStock=selectedCatalogLink&&getPOSLinkedVariantStock(selectedCatalogLink,commercialInventory);
  const selectedAvailableStock=selectedLinkedStock?Number(selectedLinkedStock.availableQuantity??(Number(selectedLinkedStock.quantity||0)-Number(selectedLinkedStock.reservedQuantity||0))):0;
  const cartInventoryStatus=(line)=>{
    if(catalogLinkStatus==='checking')return 'Comprobando vínculo de inventario…';
    if(catalogLinkStatus==='error')return 'Inventario sin verificar · recarga antes de confirmar';
    if(!line.productId)return 'Concepto libre · sin control de stock';
    if(!selectedBranchId)return 'Verificando sucursal e inventario…';
    const links=catalogLinks.filter(item=>item.active&&item.branch_id===selectedBranchId&&item.catalog_product_id===line.productId);
    if(!links.length)return trackedAccessoryProductIds.has(line.productId)?'Ojal sin vínculo · no se puede confirmar':'Sin vínculo · no descuenta stock';
    const link=links.find(item=>item.inventory_variant_id===line.inventoryVariantId)||(links.length===1?links[0]:null);
    if(!link)return 'Selecciona talla, color o variante de inventario antes de confirmar.';
    const stock=getPOSLinkedVariantStock(link,commercialInventory);
    if(!stock||stock.sourceStatus)return 'Conteo pendiente · el faltante puede generar compra urgente';
    const available=Number(stock.availableQuantity??(Number(stock.quantity||0)-Number(stock.reservedQuantity||0)));
    const required=Number(line.billingQuantity)||Number(line.quantity)||0;
    const variant=getPOSLinkedVariantLabel(link,commercialInventory);
    return available<required?`Faltan ${Math.max(0,required-available)} ${stock.unit||'unidades'} · ${variant.label} · compra urgente`:`Descontará ${required} ${stock.unit||'unidades'} de ${variant.label}`;
  };
  const cartInventoryTone=(line): 'available'|'warning'|'neutral' => {
    if(!line.productId||catalogLinkStatus!=='ready'||!selectedBranchId)return 'neutral';
    const links=catalogLinks.filter(item=>item.active&&item.branch_id===selectedBranchId&&item.catalog_product_id===line.productId);
    if(!links.length)return trackedAccessoryProductIds.has(line.productId)?'warning':'neutral';
    const link=links.find(item=>item.inventory_variant_id===line.inventoryVariantId)||(links.length===1?links[0]:null);
    if(!link)return 'warning';
    const stock=getPOSLinkedVariantStock(link,commercialInventory);
    if(!stock||stock.sourceStatus)return 'warning';
    const available=Number(stock.availableQuantity??(Number(stock.quantity||0)-Number(stock.reservedQuantity||0)));
    const required=Number(line.billingQuantity)||Number(line.quantity)||0;
    return available<required?'warning':'available';
  };
  const exceedsCartLimit=(additionalLines:number)=>{
    if((form.quoteId?saleMaterialLines.length:cart.length)+additionalLines<=100)return false;
    flash('La venta admite hasta 100 líneas. Reduce el pedido o divídelo en dos ventas.');
    return true;
  };
  const quickAddProductToCart=(product:any)=>{
    if(!product||product.mode==='area')return;
    if(product.customOptions?.neckline_options?.length||product.optionPrices?.length||product.customOptions?.quantity_pricing||Number(product.installPrice)>0||Number(product.corporatePrice)>0||(product.tiers||[]).some((tier:any)=>Number(tier.install_unit_price)>0||Number(tier.corporate_unit_price)>0)){chooseCartProduct(product);return;}
    const variantLinks=catalogLinks.filter((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===product.id);
    if(variantLinks.length>1){chooseCartProduct(product);flash(`Selecciona la talla, el color o la variante de ${product.name} antes de agregarla.`);return;}
    const inventoryVariantId=variantLinks.length===1?variantLinks[0].inventory_variant_id:'';
    const calc=calculatePOSLine({product,mode:'quantity',quantity:1,tier:'pvp',optionChoice:''});
    if(!calc||!(product.confirmed||product.published)){chooseCartProduct(product);return;}
    const existing=cart.find((item:any)=>item.productId===product.id&&item.inventoryVariantId===inventoryVariantId&&item.mode==='quantity'&&(item.pricingTier||'pvp')==='pvp'&&!item.optionChoice&&!item.customUnitPriceApplied&&Number(item.lineDiscountPercent||0)===0&&sanitizeCommercialFinishing(item.finishing).eyeletType==='none'&&sanitizeCommercialFinishing(item.finishing).designService==='ready');
    if(existing){
      const nextQty=Number(existing.quantity||1)+1;
      const nextCalc=calculatePOSLine({product,mode:'quantity',quantity:nextQty,tier:'pvp',optionChoice:''});
      if(nextCalc){
        setCart((current)=>current.map((item:any)=>item.key===existing.key?{
          ...item,
          quantity:nextQty,
          billingQuantity:nextCalc.billedQuantity,
          baseUnitPrice:nextCalc.baseUnitPrice,
          unitPrice:nextCalc.unitPrice,
          total:nextCalc.total,
          customUnitPriceApplied:false,
          lineDiscountPercent:0,
          pricingTierLabel:'Normal',
          description:formatPOSLineDescription({name:item.name,mode:'quantity',quantity:nextQty,unit:nextCalc.unit,unitPrice:nextCalc.unitPrice,pricingTierLabel:'Normal',customUnitPriceApplied:false,lineDiscountPercent:0}),
        }:item));
        flash(`${product.name} actualizado a ${nextQty} ${nextCalc.unit} en el carrito.`);
        return;
      }
    }
    const line={
      key:globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      productId:product.id,sku:product.sku||product.id,name:product.name,family:product.family||'General',image:product.image||'',
      inventoryVariantId,
      mode:'quantity',quantity:1,billingQuantity:calc.billedQuantity,unit:calc.unit,unitPrice:calc.unitPrice,baseUnitPrice:calc.unitPrice,total:calc.total,finishing:{...emptyCommercialFinishing},
      widthCm:null,heightCm:null,areaPerPiece:null,areaTotal:null,
      pricingTier:'pvp',pricingTierLabel:'Normal',optionChoice:'',
      description:formatPOSLineDescription({name:product.name,mode:'quantity',quantity:1,unit:calc.unit,unitPrice:calc.unitPrice,pricingTierLabel:'Normal'}),
    };
    if(exceedsCartLimit(1))return;
    setCart((current)=>[...current,line]);
    flash(`${product.name} agregado al carrito.`);
  };
  const duplicateCartLine=(line:any)=>{
    if(exceedsCartLimit(1))return;
    const copy={
      ...line,
      key:globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    };
    setCart((current)=>[...current,copy]);
    flash(`Se duplicó “${line.name}” en el carrito. Puedes editar su medida o tarifa.`);
  };
  const createSiblingCartLine=(line:any)=>{
    if(exceedsCartLimit(1))return;
    const product=data.catalog.find((item:any)=>item.id===line.productId);
    const newKey=globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const sibling=createPOSSiblingLine(line,product,{newKey,nameSuffix:line.mode==='area'?'Otra medida':'Variante'});
    setCart((current)=>[...current,sibling]);
    flash(`Se creó una línea hermana independiente para “${line.name}”.`);
  };
  const handleSaveCurrentTemplate=(name:string)=>{
    if(!selectedCartProduct)return;
    const id=globalThis.crypto?.randomUUID?.()||`tpl-${Date.now()}`;
    const next=savePOSWorkTemplate(templateScopeKey,{
      id,
      name,
      productId:selectedCartProduct.id,
      mode:cartMode,
      quantity:Math.max(1,Math.round(cartQuantityNumber||1)),
      widthCm:cartMode==='area'?cartWidthNumber:null,
      heightCm:cartMode==='area'?cartHeightNumber:null,
      tier:cartPriceTier,
      optionChoice:cartOptionChoice,
      finishing:cartFinishing,
    });
    setWorkTemplates(next);
    flash(`Plantilla “${name}” guardada en este navegador.`);
  };
  const handleApplyWorkTemplate=(template:POSWorkTemplate)=>{
    const resolved=resolvePOSWorkTemplate(template,data.catalog||[]);
    if(resolved.status==='missing_product'){flash(resolved.reason);return;}
    chooseCartProduct(resolved.product);
    setCartMode(template.mode);
    setCartQuantity(String(template.quantity));
    if(template.mode==='area'&&template.widthCm&&template.heightCm){
      setCartWidthCm(String(template.widthCm));
      setCartHeightCm(String(template.heightCm));
    }
    setCartPriceTier(template.tier);
    setCartOptionChoice(template.optionChoice||'');
    if(template.finishing){
      setCartFinishing(sanitizeCommercialFinishing(template.finishing));
    }
    flash(resolved.status==='ready'?`Plantilla “${template.name}” cargada con tarifa actual.`:resolved.reason);
  };
  const handleDeleteWorkTemplate=(templateId:string)=>{
    setWorkTemplates(deletePOSWorkTemplate(templateScopeKey,templateId));
  };
  const chooseCartProduct=(product)=>{
    const links=catalogLinks.filter((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===product.id);
    const context=resolvePOSProductContext(product);
    setCatalogKind(context.catalogKind);
    setCartVariantId(links.length===1?links[0].inventory_variant_id:'');setCartMode(context.cartMode);setCartFamily(catalogSearchAll?'Todas':product.family||'Todas');setCartProductId(product.id);setCartNeckline('');setCartItemName('');setCartUnitPrice('');setCartCustomUnitPrice('');setCartPriceTier(rateTier(rateFilter));setCartFinishing({...emptyCommercialFinishing});setCartSearch('');
    const quantityPricing = product.customOptions?.quantity_pricing;
    setCartOptionChoice(resolveAutoOptionChoice(product, ''));
    if (quantityPricing) {
      const minimum = Math.min(...(product.tiers || []).map((tier) => tier.min_qty));
      setCartQuantity(Number.isSafeInteger(minimum) ? String(minimum) : '1');
    }
    requestAnimationFrame(()=>document.getElementById(product.mode==='area'?'pos-cart-width':'pos-cart-quantity')?.focus());
  };
  const changeCatalogContext=(nextKind:'product'|'service'|'all',nextMode?:'quantity'|'area')=>{
    if(nextKind==='all')setCatalogSearchAll(true);
    else{setCatalogSearchAll(false);setCatalogKind(nextKind);setCartMode(nextMode||'quantity');}
    setCartProductId('');setCartVariantId('');setCartFamily('Todas');setCartSearch('');setCartPriceTier('pvp');setCartOptionChoice('');setCartUnitPrice('');setCartCustomUnitPrice('');setCartFinishing({...emptyCommercialFinishing});
  };
  const handleCartScan=(query:string,highlightedProduct?:any)=>{
    const scannedCode=query.trim().toLocaleUpperCase('es');
    if(!scannedCode)return;
    const matchesCode=(code:unknown)=>String(code||'').trim().toLocaleUpperCase('es')===scannedCode;
    const stockRows=commercialInventory.filter(row=>row.branchId===selectedBranchId&&!row.archived);
    const exactVariants=stockRows.filter(row=>matchesCode(row.variantSku));
    const catalogMatches=data.catalog.filter(product=>[product.sku,...(product.customOptions?.quantity_pricing?.legacy_skus||[])]
      .some(sku=>String(sku||'').trim().toLocaleUpperCase('es')===scannedCode));
    const catalogProduct=catalogMatches[0];
    if(!exactVariants.length&&catalogProduct&&!matchesRate(catalogProduct,rateFilter)){flash("El código no coincide con la tarifa filtrada. Selecciona Todos para verlo.");return;}
    if(!exactVariants.length&&catalogMatches.length){
      if(catalogMatches.length>1){flash('El código corresponde a varios artículos. Selecciona manualmente el producto.');return;}
      const scanCandidates=catalogMatches.map(product=>{
        const links=catalogLinks.filter(link=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===product.id);
        const canQuickAdd=Boolean(
          catalogLinkStatus==='ready'
          && product.mode!=='area'
          && !isPOSServiceProduct(product)
          && !product.optionPrices?.length
          && !product.customOptions?.neckline_options?.length
          && (product.confirmed||product.published===true)
          && links.length<=1,
        );
        return { productId: product.id, branchId: selectedBranchId, variantId: links.length===1?links[0].inventory_variant_id:undefined, canQuickAdd };
      });
      const intent=resolvePOSScanIntent({ enabled: quickScanEnabled, branchId: selectedBranchId, candidates: scanCandidates });
      if(intent.kind==='add'){
        const target=catalogMatches.find(product=>product.id===intent.productId);
        if(target){quickAddProductToCart(target);return;}
      }
      chooseCartProduct(catalogProduct);
      flash(catalogMatches.length>1?`Código ${scannedCode} coincide con varios artículos. Selecciona cuál deseas agregar.`:`Código ${scannedCode} reconocido: ${catalogProduct.name}. Revisa cantidad, medidas y tarifa.`);
      return;
    }
    const stock=exactVariants.length?exactVariants:stockRows.filter(row=>matchesCode(row.sku));
    const variantIds=new Set(stock.map(row=>row.variantId));
    const links=catalogLinks.filter(link=>link.active&&link.branch_id===selectedBranchId&&variantIds.has(link.inventory_variant_id)&&data.catalog.some(product=>product.id===link.catalog_product_id));
    const candidateKeys=new Set(links.map(link=>JSON.stringify([link.catalog_product_id,link.inventory_variant_id])));
    if(variantIds.size>1||candidateKeys.size>1){
      flash(`El código ${scannedCode} corresponde a varios artículos. Selecciona el producto y la variante manualmente.`);
      return;
    }
    if(!stock.length){if(highlightedProduct){chooseCartProduct(highlightedProduct);return;}flash(`No encontramos el código ${scannedCode} en el catálogo ni en el inventario de ${branchName}.`);return;}
    const link=links[0];
    const product=link&&data.catalog.find(item=>item.id===link.catalog_product_id);
    if(!product){flash(`El SKU ${scannedCode} existe, pero todavía no está vinculado a un producto vendible.`);return;}
    if(!matchesRate(product,rateFilter)){flash("La tarifa filtrada no está disponible para este SKU.");return;}
    if(exactVariants.length&&quickScanEnabled&&catalogLinkStatus==='ready'&&product.mode!=='area'&&!isPOSServiceProduct(product)
      && !product.optionPrices?.length&&!product.customOptions?.neckline_options?.length&&(product.confirmed||product.published===true)
      && catalogLinks.filter(item=>item.active&&item.branch_id===selectedBranchId&&item.catalog_product_id===product.id).length===1){
      quickAddProductToCart(product);
      return;
    }
    chooseCartProduct(product);
    setCartVariantId(link.inventory_variant_id);
    flash(`Artículo reconocido: ${product.name}. Revisa cantidad, medidas y tarifa del catálogo.`);
  };
  const onSearchChoose=usePOSEvent(chooseCartProduct);
  const onSearchEnter=usePOSEvent(handleCartScan);
  const onSearchQuickAdd=usePOSEvent(quickAddProductToCart);
  const searchEmptyAction=useMemo(()=>catalogKind==='service'&&canViewCatalog?<Link className="button button-outline pos-service-catalog-link" to="/operaciones/servicios">Abrir catálogo de servicios <ArrowUpRight size={14}/></Link>:undefined,[catalogKind,canViewCatalog]);
  useEffect(() => {
    let scanBuffer = '';
    let lastKeyTime = 0;
    let resetTimer: ReturnType<typeof setTimeout> | null = null;

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && mobileSummaryOpen) {
        event.preventDefault();
        setMobileSummaryOpen(false);
        return;
      }

      if (mobileSummaryOpen || document.querySelector('dialog[open], [role=dialog]:not([hidden]):not([aria-hidden=true])')) {
        scanBuffer = '';
        return;
      }

      if (event.key === 'F2' || (event.altKey && (event.key === 'b' || event.key === 'B'))) {
        event.preventDefault();
        if (checkoutStep !== 'order') setCheckoutStep('order');
        if (cartEntryType !== 'catalog') setCartEntryType('catalog');
        window.setTimeout(() => {
          productSearchInputRef.current?.focus();
          productSearchInputRef.current?.select();
        }, 30);
        return;
      }

      const activeEl = document.activeElement;
      const isInputActive = activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement ||
        activeEl instanceof HTMLSelectElement ||
        activeEl?.getAttribute('contenteditable') === 'true' ||
        Boolean(activeEl?.closest('[role="dialog"]'));

      if (isInputActive) {
        scanBuffer = '';
        return;
      }

      const now = performance.now();
      const interval = now - lastKeyTime;
      lastKeyTime = now;

      if (event.key === 'Enter') {
        if (scanBuffer.length >= 3) {
          event.preventDefault();
          const code = scanBuffer;
          scanBuffer = '';
          if (resetTimer) clearTimeout(resetTimer);
          if (checkoutStep !== 'order') setCheckoutStep('order');
          if (cartEntryType !== 'catalog') setCartEntryType('catalog');
          onSearchEnter(code);
        } else {
          scanBuffer = '';
        }
        return;
      }

      if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
        if (scanBuffer.length > 0 && interval > 120) {
          scanBuffer = '';
        }
        scanBuffer += event.key;
        if (resetTimer) clearTimeout(resetTimer);
        resetTimer = setTimeout(() => {
          scanBuffer = '';
        }, 120);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown);
      if (resetTimer) clearTimeout(resetTimer);
    };
  }, [mobileSummaryOpen, checkoutStep, cartEntryType, onSearchEnter]);
  const focusCheckoutField=(selector:string)=>requestAnimationFrame(()=>document.querySelector<HTMLInputElement>(selector)?.focus());
  const validateWorkDetails=()=>{
    if(cart.some((line:any)=>line.pricingTier==='instalacion')&&!fulfillment.installationRequired){setCheckoutStep('details');flash('Activa la instalación para los artículos con esta tarifa.');return false;}
    if(fulfillment.installationRequired&&!fulfillment.installationAddress.trim()&&!(fulfillment.latitude.trim()&&fulfillment.longitude.trim())&&!normalizeGoogleMapsUrl(mapLink)){
      setCheckoutStep('details');focusCheckoutField('.pos-fulfillment-fields input[placeholder="Dirección o referencia"]');flash('Indica una dirección o ubicación en el mapa antes de cobrar.');return false;
    }
    if(Boolean(fulfillment.latitude)!==Boolean(fulfillment.longitude)||fulfillment.latitude&&(!Number.isFinite(Number(fulfillment.latitude))||Math.abs(Number(fulfillment.latitude))>90)||fulfillment.longitude&&(!Number.isFinite(Number(fulfillment.longitude))||Math.abs(Number(fulfillment.longitude))>180)){
      setCheckoutStep('details');focusCheckoutField('.pos-fulfillment-fields .pos-cart-inputs input');flash('Revisa las coordenadas de instalación.');return false;
    }
    if(mapLink&&!normalizeGoogleMapsUrl(mapLink)){
      setCheckoutStep('details');setShowLocationPicker(true);focusCheckoutField('.pos-map-dialog input[inputmode="url"]');flash('Revisa el enlace de Google Maps.');return false;
    }
    const missingMaterial=saleMaterialLines.some((line)=>materialRecipes.some((recipe)=>recipe.active&&recipe.branch_id===selectedBranchId&&recipe.catalog_product_id===line.catalog_product_id&&recipe.calculation_mode==='explicit_quantity'&&(()=>{const quantity=Number((materialRequestsByLine[line.line_key]||[]).find((request)=>request.recipeId===recipe.id)?.quantity);return !Number.isFinite(quantity)||quantity<=0||quantity>1000000;})()));
    if(missingMaterial){setCheckoutStep('details');focusCheckoutField('.pos-material-usage-input input');flash('Completa el consumo de materiales variables antes de cobrar.');return false;}
    return true;
  };
  const continueToPayment=()=>{
    if(exceedsCartLimit(0))return;
    if(!form.quoteId&&!cart.length){setCheckoutStep('order');focusCheckoutField('[data-pos-product-search-input="true"]');flash('Agrega un artículo o carga una cotización.');return;}
    if(activeTotal<=0){setCheckoutStep('order');flash('La orden necesita un total mayor que cero.');return;}
    if(!discountReasonValid){setCheckoutStep('order');focusCheckoutField('#pos-discount-reason');flash('Escribe el motivo del descuento comercial para continuar.');return;}
    if(customerNameMissing){setCheckoutStep('order');focusCheckoutField('.pos-customer-picker input[role="combobox"]');flash('Completa el nombre del cliente o limpia la búsqueda para una venta de mostrador.');return;}
    if(saleMaterialLines.some((line)=>line.catalog_product_id)&&materialRecipesStatus!=='ready'){setCheckoutStep('details');flash(materialRecipesStatus==='checking'?'Espera a que se comprueben las recetas de materiales.':'Reintenta la consulta de recetas antes de cobrar.');return;}
    if(!validateWorkDetails())return;
    setShowLocationPicker(false);
    setCheckoutStep('payment');setMobileSummaryOpen(true);
  };
  const advanceFromOrder=()=>{
    if(exceedsCartLimit(0))return;
    if(!form.quoteId&&!cart.length){focusCheckoutField('[data-pos-product-search-input="true"]');flash('Agrega un artículo o carga una cotización.');return;}
    if(activeTotal<=0){flash('La orden necesita un total mayor que cero.');return;}
    if(!discountReasonValid){focusCheckoutField('#pos-discount-reason');flash('Escribe el motivo del descuento comercial para continuar.');return;}
    if(customerNameMissing){focusCheckoutField('.pos-customer-picker input[role="combobox"]');flash('Completa el nombre del cliente o limpia la búsqueda para una venta de mostrador.');return;}
    if(requiresWorkDetails){setCheckoutStep('details');setMobileSummaryOpen(false);return;}
    continueToPayment();
  };
  const chooseCheckoutStep=(step:POSCheckoutStep)=>{
    if(step==='payment'){if(checkoutStep==='order'){advanceFromOrder();return;}continueToPayment();return;}
    setShowLocationPicker(false);setCheckoutStep(step);setMobileSummaryOpen(false);
  };
  const updateCustomerQuery=(value)=>{const trimmed=value.trim();const identityOnly=/^[\d\s+().-]+$/.test(trimmed)||trimmed.includes('@');setSelectedCustomerSnapshot(null);setCustomerSearchLimit(8);setCustomerQuery(value);setForm((current)=>({...current,customerId:'',customer:identityOnly?'':value,customerPhone:'',customerEmail:'',customerDocumentReference:''}));};
  const choosePOSCustomer=(customer)=>{
    setSelectedCustomerSnapshot(customer||null);
    setForm((current)=>({...current,customerId:customer?.id||'',customer:customer?.name||'',customerPhone:customer?.phone||'',customerEmail:customer?.email||'',customerDocumentReference:customer?.documentReference||''}));
    setCustomerQuery(customer?.name||'');
    const isCorporate=Boolean(customer?.is_corporate||customer?.isCorporate||(Array.isArray(customer?.tags)&&customer.tags.includes('corporativo')));
    const productById=new Map((data.catalog||[]).map((p:any)=>[String(p.id),p]));
    const pricingPlan=resolveCustomerPricingForCart({
      isCorporate,
      lines:cart.map((line:any)=>{
        const prod:any=line.productId?productById.get(String(line.productId)):null;
        const hasCorp=Boolean(prod&&(Number(prod.corporatePrice)>0||(prod.tiers||[]).some((t:any)=>Number(t.corporate_unit_price)>0)));
        return {key:String(line.key),productId:line.productId,pricingTier:line.pricingTier||'pvp',customUnitPriceApplied:Boolean(line.customUnitPriceApplied),hasCorporatePrice:hasCorp};
      }),
    });
    setCartPriceTier(pricingPlan.defaultTier);
    if(isCorporate&&pricingPlan.updatedKeys.length>0){
      const updateSet=new Set(pricingPlan.updatedKeys);
      setCart((current:any[])=>current.map((line:any)=>{
        if(!updateSet.has(String(line.key)))return line;
        const prod:any=productById.get(String(line.productId));
        if(!prod)return line;
        const calc=calculatePOSLine({product:prod,mode:line.mode||'quantity',quantity:Number(line.quantity||1),widthCm:Number(line.widthCm||100),heightCm:Number(line.heightCm||100),tier:'corporativo',optionChoice:line.optionChoice||''});
        if(!calc||!Number.isFinite(calc.unitPrice)||calc.unitPrice<=0)return line;
        return {...line,pricingTier:'corporativo',pricingTierLabel:'Corporativo',unitPrice:calc.unitPrice,total:Math.max(0,Number(calc.total||0))};
      }));
      flash(`Cliente corporativo: ${pricingPlan.updatedKeys.length} ${pricingPlan.updatedKeys.length===1?'línea actualizada':'líneas actualizadas'} a tarifa Corporativo${pricingPlan.fallbackPvpKeys.length?` (${pricingPlan.fallbackPvpKeys.length} sin tarifa corporativa mantienen PVP)`:''}.`);
    } else if(isCorporate){
      flash(`Tarifa Corporativo activada para este cliente${pricingPlan.fallbackPvpKeys.length?` (${pricingPlan.fallbackPvpKeys.length} ${pricingPlan.fallbackPvpKeys.length===1?'línea mantiene':'líneas mantienen'} PVP por no tener precio corporativo)`:''}.`);
    }
  };
  const parkCurrentOrder=async()=>{
    if(!user||!organizationId||parking)return;
    if(saleAssets.length){flash('Esta orden tiene adjuntos guardados solo en este navegador. Las órdenes en espera no sincronizan esos archivos; quítalos antes de aparcar o confirma la venta para vincularlos.');return;}
    if(!form.quoteId&&taxConfigurationStatus!=='ready'){flash(taxConfigurationStatus==='loading'?'Espera a que se confirme la tasa de IVA antes de guardar el total.':'No se pudo verificar la tasa de IVA. Recarga antes de guardar la orden.');return;}
    if(!form.quoteId&&!cart.length){flash('Agrega artículos o elige una cotización antes de guardar en espera.');return;}
    if(!activeTotal||activeTotal<=0){flash('La orden necesita un total mayor que cero para guardarse en espera.');return;}
    setParking(true);
    try{
      const payload={form:{...form},cart,discountPercent:manualDiscountPercent,discountReason,materialRequestsByLine,productionByLine,fulfillment,mapLink,payments,chargeNow,requiresInvoice,workOrderShortName,selectedWorkAreas,structureSpecs,installNotes,saveLocationToCustomer,clientBriefHtml};
      if(activeParkedOrderId){
        const {error}=await supabase.rpc('update_parked_pos_order',{p_parked_order:activeParkedOrderId,p_payload:payload,p_total:activeTotal});
        if(error)throw error;
        clearPendingSaleStorage();pendingSaleKey.current='';pendingSaleSnapshotRef.current=null;setPendingSaleRecoveryMode(false);
        await refreshParkedOrders();resetCheckout();
        flash('Se actualizaron los datos de la orden en espera. No se reservaron existencias.');return;
      }
      const totalCents=Math.round(activeTotal*100);
      let attempt=parkedOrderRetryRef.current;
      if(attempt&&(stablePOSJson({...attempt.payload,...normalizePOSWorkMetadata(attempt.payload)})!==stablePOSJson({...payload,...normalizePOSWorkMetadata(payload)})||Number(attempt.totalCents)!==totalCents)){
        throw new Error('Hay un intento de guardado que pudo completarse. No cambies el pedido; recarga para recuperar exactamente los datos guardados o verifica si ya aparece en Órdenes en espera.');
      }
      if(!attempt){
        attempt={version:1,savedAt:Date.now(),key:globalThis.crypto?.randomUUID?.()||`park-${Date.now()}-${Math.random().toString(36).slice(2)}`,payload,totalCents};
        sessionStorage.setItem(parkedOrderRetryStorageKey,JSON.stringify(attempt));
        const verified=JSON.parse(sessionStorage.getItem(parkedOrderRetryStorageKey)||'null');
        if(stablePOSJson(verified)!==stablePOSJson(attempt))throw new Error('No se pudo guardar la protección de reintento en esta pestaña; la orden no se envió.');
        parkedOrderRetryRef.current=attempt;
      }
      const {data:branch,error:branchError}=await supabase.from('branches').select('id').eq('organization_id',organizationId).eq('code',form.branchCode).maybeSingle();
      if(branchError)throw branchError;
      if(!branch?.id)throw new Error('No encontramos la sucursal seleccionada.');
      const {data:parkedId,error}=await supabase.rpc('park_pos_order',{p_organization_id:organizationId,p_branch_code:form.branchCode,p_idempotency_key:attempt.key,p_payload:attempt.payload,p_total:attempt.totalCents/100});
      if(error)throw error;
      sessionStorage.removeItem(parkedOrderRetryStorageKey);parkedOrderRetryRef.current=null;
      await refreshParkedOrders();
      resetCheckout();
      flash(`Orden guardada en espera · ${String(parkedId).slice(0,8).toUpperCase()}. No se reservó ni descontó inventario.`);
    }catch(error){
      const code=String(error?.code||'');
      if(/^[0-9A-Z]{5}$/.test(code)&&code!=='00000'){sessionStorage.removeItem(parkedOrderRetryStorageKey);parkedOrderRetryRef.current=null;}
      flash(`No se pudo guardar la orden en espera: ${error.message}`);
    }
    finally{setParking(false);}
  };
  const deleteParkedOrder=async(order)=>{
    if(!supabase)return;
    if(activeParkedOrderId===order.id){flash('No se puede eliminar una orden recuperada que está abierta en el POS.');return;}
    const isOwnOrder=order.created_by===user?.id;
    const canManageOrderBranch=parkedManagerAccess.all||parkedManagerAccess.branchIds.includes(order.branch_id);
    if(!isOwnOrder&&!canManageOrderBranch){flash('Solo puedes eliminar órdenes que guardaste tú o que pertenecen a una sucursal que administras.');return;}
    const payload=order.payload||{};
    const customerName=payload.form?.customer||payload.form?.quoteId&&centralQuotes.find(quote=>quote.id===payload.form.quoteId)?.customer_name||'Sin cliente';
    const accepted=await confirmDialog({eyebrow:'ÓRDENES RECUPERABLES',title:'¿Eliminar esta orden en espera?',description:'La orden se quitará de la lista y no se podrá recuperar después.',tone:'danger',destructive:true,confirmLabel:'Eliminar orden',cancelLabel:'Conservar orden',summaryItems:[{label:'Cliente',value:customerName},{label:'Sucursal',value:branchNames[order.branch_id]||'Sucursal'},{label:'Total',value:formatMoney(order.total)}],consequences:['Esta orden todavía no es una venta y no descontó inventario.','La eliminación es permanente.']});
    if(!accepted)return;
    setDeletingParkedOrderId(order.id);
    try{
      const {error}=await supabase.rpc('delete_parked_pos_order',{p_parked_order:order.id});
      if(error){
        const message=String(error.message||'');
        if(/no tienes acceso|solo quien guardó|responsable de la sucursal/i.test(message)){
          flash('No tienes permiso para eliminar esta orden. Solo quien la guardó o un responsable de esa sucursal puede hacerlo.');
          return;
        }
        throw error;
      }
      setParkedOrders(current=>current.filter(item=>item.id!==order.id));
      flash('Orden en espera eliminada.');
      try{await refreshParkedOrders();}
      catch{flash('Orden eliminada. No se pudo actualizar la lista; vuelve a cargarla para ver los cambios.');}
    }catch(error){flash(`No se pudo eliminar la orden: ${error.message||'Revisa tu conexión e inténtalo de nuevo.'}`);}
    finally{setDeletingParkedOrderId('');}
  };
  const resumeParkedOrder=async(order)=>{
    const payload=order.payload||{};
    if(!payload.form){flash('Esta orden guardada tiene un formato que no se puede recuperar desde esta pantalla.');return;}
    if(pendingSaleKey.current&&pendingSaleKey.current!==order.idempotency_key){flash('Primero completa o revisa la operación de venta pendiente antes de recuperar otra orden.');return;}
    if(cart.length||form.quoteId||customerQuery.trim()||form.customer.trim()||form.description.trim()){const accepted=await confirmDialog({eyebrow:'RECUPERAR ORDEN EN ESPERA',title:'¿Reemplazar el pedido actual?',description:'Al recuperar esta orden, los datos que tienes abiertos en el POS serán sustituidos por la orden guardada.',tone:'warning',confirmLabel:'Recuperar orden',cancelLabel:'Seguir con el pedido actual',summaryItems:[{label:'Cliente',value:payload.form.customer||'Sin cliente'},{label:'Sucursal',value:branchNames[order.branch_id]||'Sucursal'},{label:'Total guardado',value:formatMoney(order.total)}],consequences:['La orden guardada no reservó ni descontó existencias.','Puedes revisar los artículos y datos antes de confirmar la venta.']});if(!accepted)return;}
    const savedForm={...payload.form,branchCode:String(payload.form.branchCode||form.branchCode)};
    const restoredFulfillment=payload.fulfillment||{installationRequired:false,installationAddress:'',latitude:'',longitude:'',installationAt:'',deliveryAt:'',deliveryMethod:'',visitMode:'fixed',arrivalEnd:'',finishBy:''};
    const restoredMapLink=String(payload.mapLink||'');
    const restoredCart=sanitizePOSCart(payload.cart).map((line,index)=>({...line,key:line.key||`${line.productId||`custom-${line.name?.toLowerCase?.()||'articulo'}`}::${line.widthCm||''}x${line.heightCm||''}::${index}`}));
    const restoredPayments=sanitizePOSPayments(payload.payments);
    const restoredChargeNow=payload.chargeNow!==false;
    const restoredRequiresInvoice=payload.requiresInvoice===true;
    const restoredProductionByLine=sanitizeProductionDetails(payload.productionByLine);
    const restoredMaterialRequests=sanitizePOSMaterialRequestMap(payload.materialRequestsByLine);
    const restoredDiscountPercent=String(Math.min(40,Math.max(0,Math.round(Number(payload.discountPercent)||0))));
    const restoredDiscountReason=String(payload.discountReason||'').slice(0,300);
    const recoveredSnapshot={form:savedForm,cart:restoredCart,discountPercent:restoredDiscountPercent,discountReason:restoredDiscountReason,materialRequestsByLine:restoredMaterialRequests,productionByLine:restoredProductionByLine,fulfillment:restoredFulfillment,mapLink:restoredMapLink,payments:restoredPayments,chargeNow:restoredChargeNow,requiresInvoice:restoredRequiresInvoice,activeParkedOrderId:order.id,...normalizePOSWorkMetadata(payload)};
    try{localStorage.setItem(pendingSaleStorageKey,order.idempotency_key);sessionStorage.setItem(pendingSaleStorageKey,order.idempotency_key);sessionStorage.setItem(pendingSaleSnapshotStorageKey,JSON.stringify({version:1,savedAt:Date.now(),...recoveredSnapshot}));}
    catch{if(!pendingSaleKey.current)clearPendingSaleStorage();flash('No se pudo guardar la recuperación de esta orden. No se envió la venta.');return;}
    setWorkOrderShortName(recoveredSnapshot.workOrderShortName);setSelectedWorkAreas(recoveredSnapshot.selectedWorkAreas);setStructureSpecs(recoveredSnapshot.structureSpecs);setInstallNotes(recoveredSnapshot.installNotes);setSaveLocationToCustomer(recoveredSnapshot.saveLocationToCustomer);setClientBriefHtml(recoveredSnapshot.clientBriefHtml);
    setFulfillment(restoredFulfillment);setMapLink(restoredMapLink);setPayments(restoredPayments);setChargeNow(restoredChargeNow);setRequiresInvoice(restoredRequiresInvoice);setDiscountControlsVisible(Number(restoredDiscountPercent)>0);setCustomerQuery(String(savedForm.customer||''));setSelectedCustomerSnapshot(savedForm.customerId?{id:String(savedForm.customerId),name:String(savedForm.customer||''),phone:String(savedForm.customerPhone||''),email:String(savedForm.customerEmail||''),documentReference:String(savedForm.customerDocumentReference||'')}:null);
    setForm(savedForm);setCart(restoredCart);setDiscountPercent(restoredDiscountPercent);setDiscountReason(restoredDiscountReason);setMaterialRequestsByLine(restoredMaterialRequests);setProductionByLine(restoredProductionByLine);
    setCartProductId('');setCartItemName('');setCartUnitPrice('');setCartQuantity('1');setActiveParkedOrderId(order.id);
    setCheckoutStep('order');
    pendingSaleKey.current=order.idempotency_key;pendingSaleSnapshotRef.current=recoveredSnapshot;setPendingSaleRecoveryMode(true);setPendingSaleRecoveryError('');
    flash('Orden recuperada. Revisa los datos y confirma la venta cuando esté lista.');
  };
  const handleQuoteSelection=async(nextQuoteId:string,select?:HTMLSelectElement)=>{
    if(nextQuoteId&&(cart.length||form.quoteId)){const accepted=await confirmDialog({eyebrow:'ORIGEN DE LA VENTA',title:'¿Cargar esta cotización aprobada?',description:'Los artículos o la cotización que ya tienes en el POS serán reemplazados por el contenido de la cotización elegida.',tone:'warning',confirmLabel:'Cargar cotización',cancelLabel:'Conservar pedido actual',consequences:['Se conserva la cotización aprobada y su total confirmado.','Puedes revisar los datos antes de registrar la venta.']});if(!accepted){if(select)select.value=form.quoteId;return;}}
    const quote=centralQuotes.find((item)=>item.id===nextQuoteId);
    // Only a previously confirmed customer ID may link a quote to a customer.
    const knownCustomer=(data.customers||[]).find((customer)=>quote?.customer_id&&customer.id===quote.customer_id);
    setSelectedCustomerSnapshot(knownCustomer||null);
    setForm({...form,quoteId:nextQuoteId,total:quote?.selected_total??'',amountPaid:quote?.selected_total??'',customerId:quote?.customer_id||knownCustomer?.id||'',customer:knownCustomer?.name||quote?.customer_name||'',customerPhone:knownCustomer?.phone||quote?.customer_phone||'',customerEmail:knownCustomer?.email||'',customerDocumentReference:knownCustomer?.documentReference||'',description:Array.isArray(quote?.items)?quote.items.map(item=>item.name||item.product_name).join(', '):''});
    if(nextQuoteId){setDiscountPercent('0');setDiscountReason('');}
    setSelectedQuoteVariants({});setCustomerQuery(knownCustomer?.name||quote?.customer_name||'');setClientBriefHtml(quote?.client_brief_html||'<p></p>');if(nextQuoteId)setCart([]);
  };
  useEffect(() => {
    const quoteId = entryParams.get('quoteId');
    if (!quoteId || appliedEntryQuote.current === quoteId || !centralQuotes.some(quote => quote.id === quoteId) || pendingSaleRecoveryMode || saleAssetsRecoveryStatus !== 'ready') return;
    appliedEntryQuote.current = quoteId;
    void handleQuoteSelection(quoteId);
  }, [entryParams, centralQuotes, pendingSaleRecoveryMode, saleAssetsRecoveryStatus]);
  const appliedProducts = useRef('');
  useEffect(() => {
    const token = entryParams.get('fromProducts');
    if (!token || initialCommercialMode !== 'quote' || appliedProducts.current === token || pendingSaleRecoveryMode ||
        saleAssetsRecoveryStatus !== 'ready' || !data.catalog?.length || !organizationId || !user) return;
    appliedProducts.current = token;
    const scope = productCartScope(organizationId, user.id, branchScopes);
    const items = readProductCartHandoff(scope, token);
    if (!items || !hasPermission('quotes', 'edit', selectedBranchId || undefined)) {
      flash('No se pudo importar la selección. Revisa tu permiso de cotización y vuelve a Productos.');
      return;
    }
    if (form.quoteId || cart.length > 0 || items.length > 40 || sourceRequestId) {
      flash('Conservamos el borrador actual. Abre una cotización nueva y vuelve a transferir desde Productos.');
      return;
    }
    const {cartLines} = preparePOSPublicRequestLines({quote_data:{items}},data.catalog,data.calculatorSettings);
    if (items.length !== cartLines.length || cartLines.some((line,i) => {
      const src = items[i];
      return line.sku !== src.sku || line.productId !== src.productId || line.customUnitPriceApplied ||
        (line.mode === 'area' && (src.widthCm !== line.widthCm || src.heightCm !== line.heightCm)) ||
        Math.abs(line.total - src.total) > 0.005;
    })) {
      flash('Hay diferencias de medidas o tarifas. Revisa la selección en Productos antes de continuar.');
      return;
    }
    if(exceedsCartLimit(cartLines.length))return;
    setCommercialMode('quote');
    setCart(current=>[...current,...cartLines.map(line=>({...line,description:line.name}))]);
    clearProductCartHandoff(scope, token);
    navigate('/operaciones/cotizador', { replace:true });
    flash('Productos añadidos. Verifica el cliente, descuentos e impuestos antes de guardar.');
  }, [entryParams, data.catalog, initialCommercialMode, saleAssetsRecoveryStatus, pendingSaleRecoveryMode, selectedBranchId, organizationId, user, branchScopes, cart.length, form.quoteId, sourceRequestId]);
  useEffect(() => {
    const fromExpress = entryParams.get('fromExpress');
    if (fromExpress !== '1' || appliedExpressRef.current === '1' || pendingSaleRecoveryMode || saleAssetsRecoveryStatus !== 'ready' || !(data.catalog || []).length) return;
    appliedExpressRef.current = '1';
    const handoff = consumeCommercialHandoff('pos');
    if (handoff) {
      const product = (data.catalog || []).find((item: any) => item.id === handoff.productId);
      if (product) {
        const links = catalogLinks.filter((link) => link.active && link.branch_id === selectedBranchId && link.catalog_product_id === product.id);
        setForm((current) => (current.quoteId ? { ...current, quoteId: '' } : current));
        setCatalogKind(isPOSServiceProduct(product) ? 'service' : 'product');
        setCartVariantId(links.length === 1 ? links[0].inventory_variant_id : '');
        setCartMode(product.mode === 'area' ? 'area' : 'quantity');
        setCartFamily(product.family || 'Todas');
        setCartProductId(product.id);setCartNeckline('');
        setCartItemName('');
        setCartUnitPrice('');
        setCartCustomUnitPrice('');
        setCartSearch('');
        if (product.mode === 'area') {
          setCartWidthCm(String(handoff.widthCm || 100));
          setCartHeightCm(String(handoff.heightCm || 100));
        }
        const nextTier = handoff.priceTier === 'instalacion' || handoff.priceTier === 'corporativo' ? handoff.priceTier : 'pvp';
        setCartQuantity(String(handoff.quantity || 1));
        setCartPriceTier(nextTier);
        setCartOptionChoice(resolveAutoOptionChoice(product, handoff.optionChoice || ''));
        setCartFinishing(handoff.finishing ? sanitizeCommercialFinishing(handoff.finishing) : { ...emptyCommercialFinishing });
        if (typeof handoff.discountPercent === 'number' && handoff.discountPercent > 0) {
          setDiscountPercent(String(handoff.discountPercent));
          setDiscountControlsVisible(true);
        }
        flash(`Producto "${product.name}" cargado desde Calculadora Exprés. Revisa y agrégalo al carrito.`);
      }
    }
    navigate('/operaciones/pos', { replace: true });
  }, [entryParams, data.catalog, catalogLinks, selectedBranchId, pendingSaleRecoveryMode, saleAssetsRecoveryStatus, navigate]);
  useEffect(() => {
    const fromRequest = entryParams.get('fromRequest');
    if (!fromRequest || appliedRequestRef.current === fromRequest || loadingRequestRef.current === fromRequest || !supabase || !organizationId || !(data.catalog || []).length) return;
    if (pendingSaleRecoveryMode || pendingSaleRecoveryError || pendingSaleSnapshotMissing || saleAssetsRecoveryStatus !== 'ready' || activeParkedOrderId) {
      setRequestHandoffError('Resuelve la recuperación pendiente o la orden en espera antes de importar la solicitud web.');
      return;
    }
    loadingRequestRef.current = fromRequest;
    let active = true;
    void (async () => {
      try {
        const { data: req, error } = await supabase
          .from('public_requests')
          .select('*')
          .eq('id', fromRequest)
          .maybeSingle();
        if (!active) return;
        if (error) {
          setRequestHandoffError('No se pudo consultar la solicitud web. Verifica tu permiso CRM y vuelve a intentarlo.');
          return;
        }
        if (!req) {
          setRequestHandoffError('No encontramos la solicitud web o tu perfil no tiene permiso CRM para leerla.');
          return;
        }

        const prepared = preparePOSPublicRequestLines(req, data.catalog || [], data.calculatorSettings || {});
        if (prepared.unimportedCount > 0) {
          setRequestHandoffError(`No se importaron los artículos: ${prepared.unimportedCount} de ${prepared.rawItems.length} no coincidieron con el catálogo. El pedido actual se conserva.`);
          return;
        }

        const linkedCustomer = (data.customers || []).find((customer: any) => customer.id === req.customer_id);
        const requestCustomer = linkedCustomer || (req.customer_id ? {
          id: req.customer_id,
          name: String(req.name || ''),
          phone: String(req.phone || ''),
          email: String(req.email || ''),
          documentReference: '',
        } : null);
        const installationRequired = Boolean((req.quote_data?.request || req.quote_data)?.installation);

        setCommercialMode('quote');
        setSourceRequestId(req.id);
        setSelectedCustomerSnapshot(requestCustomer);
        setForm((current) => ({
          ...current,
          quoteId: '',
          total: '',
          amountPaid: '',
          customerId: requestCustomer?.id || '',
          customer: String(req.name || ''),
          customerPhone: String(req.phone || ''),
          customerEmail: String(req.email || ''),
          customerDocumentReference: requestCustomer?.documentReference || '',
          description: String(req.message || ''),
        }));
        setCustomerQuery(String(req.name || ''));
        setQuoteNotes(String(req.message || '').slice(0, 1000));
        setCart(prepared.cartLines);
        setSelectedQuoteVariants({});
        setDiscountPercent('0');
        setDiscountReason('');
        setMaterialRequestsByLine({});
        setProductionByLine({});
        setFulfillment({ installationRequired, installationAddress: '', latitude: '', longitude: '', installationAt: '', deliveryAt: '', deliveryMethod:'', visitMode:'fixed', arrivalEnd:'', finishBy:'' });
        setSelectedWorkAreas(installationRequired ? ['install'] : []);
        setPayments([{ id: 'payment-1', method: 'Efectivo', amount: '', reference: '', note: '' }]);
        setClientBriefHtml('<p></p>');
        setCheckoutStep('order');
        appliedRequestRef.current = fromRequest;
        setRequestHandoffError('');
      } catch {
        if (active) setRequestHandoffError('No se pudo preparar la solicitud web. Revisa los datos y vuelve a intentarlo.');
      } finally {
        if (loadingRequestRef.current === fromRequest) loadingRequestRef.current = '';
      }
    })();
    return () => {
      active = false;
      if (loadingRequestRef.current === fromRequest) loadingRequestRef.current = '';
    };
  }, [entryParams, organizationId, data.catalog, data.calculatorSettings, pendingSaleRecoveryMode, pendingSaleRecoveryError, pendingSaleSnapshotMissing, saleAssetsRecoveryStatus, activeParkedOrderId, requestHandoffRetry]);
  const copyQuickProductWhatsApp = async () => {
    if (!selectedCartProduct || !cartCalculation) return;
    const tierLabel = { pvp: 'Normal', instalacion: 'Con instalación', corporativo: 'Corporativo' }[cartPriceTier] || 'Normal';
    const itemSubtotal = roundMoney(cartCalculation.total + cartFinishingEstimate.total);
    const taxRateApplied = requiresInvoice ? configuredTaxRate : 0;
    const taxAmountVal = roundMoney((itemSubtotal * taxRateApplied) / 100);
    const grandVal = roundMoney(itemSubtotal + taxAmountVal);
    const message = buildOperationalQuoteWhatsAppMessage({
      advisor: advisorDisplayName,
      advisorEmail,
      customer: form.customer.trim(),
      tierLabel,
      items: [{
        name: selectedCartProduct.name,
        dimensions: cartMode === 'area' ? `${cartWidthNumber} × ${cartHeightNumber} cm` : '',
        areaPerPiece: cartCalculation.areaPerPiece || 0,
        totalArea: cartCalculation.areaTotal || 0,
        quantity: cartQuantityNumber,
        unit: cartMode === 'area' ? 'pieza' : selectedCartProduct.unit || 'unidad',
        rate: cartCalculation.baseUnitPrice,
        rateUnit: cartMode === 'area' ? 'm²' : selectedCartProduct.unit || 'unidad',
        option: cartOptionChoice || undefined,
        description: cartFinishingEstimate.summary.filter(Boolean).join(' · '),
        lineTotal: itemSubtotal,
      }],
      subtotal: itemSubtotal,
      discountAmount: 0,
      discountPercent: 0,
      taxRate: taxRateApplied,
      taxAmount: taxAmountVal,
      otherCharges: 0,
      total: grandVal,
    });
    try {
      await copyTextToClipboard(message);
      flash('Cálculo exprés copiado para WhatsApp.');
    } catch (err: any) {
      flash(err?.message || 'No se pudo copiar para WhatsApp.');
    }
  };
  const acceptAndLoadQuote = async (quoteDoc: any) => {
    if (!quoteDoc?.id) return;
    setCommercialMode('sale');
    setCheckoutStep('order');
    if (quoteDoc.status === 'accepted' && quoteDoc.price_confirmed) {
      await handleQuoteSelection(quoteDoc.id);
      return;
    }
    if (!supabase || !canEditQuotes || acceptingQuoteId) return;
    setAcceptingQuoteId(quoteDoc.id);
    try {
      const { error } = await supabase.rpc('update_central_quote_status', {
        p_quote: quoteDoc.id,
        p_status: 'accepted',
        p_note: 'Aceptada y enviada a cobro desde POS y Cotizador',
      });
      if (error) throw error;
      const updated = { ...quoteDoc, status: 'accepted', price_confirmed: true };
      setCentralQuotes((rows: any) => rows.map((row: any) => row.id === quoteDoc.id ? updated : row));
      setLastSavedQuote((cur) => cur?.id === quoteDoc.id ? { ...cur, status: 'accepted' } : cur);
      await handleQuoteSelection(quoteDoc.id);
      flash(`Cotización ${quoteDoc.quote_code} aceptada y lista para cobrar.`);
    } catch (err: any) {
      flash(err?.message || 'No se pudo aceptar la cotización.');
    } finally {
      setAcceptingQuoteId('');
    }
  };
  const deleteQuote = async (quote:any) => {
    if(!supabase || deletingQuoteId || deletingBatchQuotes || !hasPermission('quotes','delete_records')) return;
    if(form.quoteId===quote.id){flash('Cierra la cotización abierta antes de eliminarla.');return;}
    setDeletingQuoteId(quote.id);
    try {
      const {error}=await supabase.rpc('delete_commercial_quote',{p_quote_id:quote.id,p_reason:'Eliminación rápida desde POS'});
      if(error)throw error;
      setCentralQuotes(rows=>rows.filter((row:any)=>row.id!==quote.id));
      setSelectedQuoteIds(ids=>ids.filter(id=>id!==quote.id));
      flash('Cotización eliminada.');
    }
    catch(error:any){flash(error?.message||'No se pudo eliminar la cotización.');}
    finally{setDeletingQuoteId('');}
  };
  const deleteSelectedQuotes = async () => {
    if(!supabase || deletingBatchQuotes || deletingQuoteId || !selectedQuoteIds.length || !hasPermission('quotes','delete_records')) return;
    const idsToDelete=selectedQuoteIds.filter((id)=>id!==form.quoteId);
    if(!idsToDelete.length){flash('Cierra la cotización abierta antes de eliminarla.');return;}
    setDeletingBatchQuotes(true);
    try {
      const {data:result,error}=await supabase.rpc('delete_commercial_quotes_batch',{p_quote_ids:idsToDelete,p_reason:'Eliminación múltiple desde POS'});
      if(error)throw error;
      const deletedIds=Array.isArray(result?.deleted_ids)?result.deleted_ids.map(String):[];
      if(deletedIds.length){
        const deletedSet=new Set(deletedIds);
        setCentralQuotes(rows=>rows.filter((row:any)=>!deletedSet.has(String(row.id))));
        setSelectedQuoteIds(ids=>ids.filter(id=>!deletedSet.has(id)));
      }
      flash(summarizeBatchQuoteDeleteResult(result));
    }
    catch(error:any){flash(error?.message||'No se pudieron eliminar las cotizaciones.');}
    finally{setDeletingBatchQuotes(false);}
  };
  const saveCartAsQuote = async () => {
    if (!supabase || !organizationId || !user?.id || savingQuote) return;
    if (!canEditQuotes) { flash('No tienes permiso para guardar cotizaciones.'); return; }
    if (!cart.length) { flash('Agrega al menos un artículo antes de guardar la cotización.'); return; }
    if (cart.some((line:any)=>line.pricingTier==='instalacion') && !fulfillment.installationRequired) { flash('Activa la instalación para los artículos con esta tarifa.'); setCheckoutStep('details'); return; }
    if (!discountReasonValid) { focusCheckoutField('#pos-discount-reason'); flash('Escribe el motivo del descuento antes de guardar.'); return; }
    if (mapLink && !isGoogleMapsUrl(mapLink) && !normalizeGoogleMapsUrl(mapLink)) { focusCheckoutField('.pos-map-dialog input[inputmode="url"]'); flash('Revisa el enlace de Google Maps antes de guardar.'); return; }
    setSavingQuote(true);
    try {
      const ratePct = requiresInvoice ? configuredTaxRate : 0;
      const discPct = manualDiscountPercent;
      const computeTierCartSubtotal = (tierId: 'pvp' | 'instalacion' | 'corporativo') => {
        let sum = 0;
        for (const line of cart) {
          const prod = line.productId ? data.catalog.find((p: any) => p.id === line.productId) : null;
          if (!prod || line.customUnitPriceApplied) {
            sum += Number(line.total) || (Number(line.quantity) * Number(line.unitPrice));
            continue;
          }
          const finishingCalc = calculateCommercialFinishing(line.finishing, line.quantity, data.calculatorSettings || {});
          const calc = calculatePOSLine({
            product: prod,
            mode: line.mode === 'area' ? 'area' : 'quantity',
            quantity: line.quantity,
            widthCm: line.widthCm || undefined,
            heightCm: line.heightCm || undefined,
            tier: tierId,
            optionChoice: line.optionChoice || '',
            lineDiscountPercent: line.lineDiscountPercent || 0,
          });
          if (!calc) return null;
          sum += roundMoney(calc.total + finishingCalc.total);
        }
        const disc = roundMoney((sum * discPct) / 100);
        const taxable = roundMoney(Math.max(0, sum - disc));
        const tax = roundMoney((taxable * ratePct) / 100);
        return roundMoney(taxable + tax);
      };
      const normalTotal = computeTierCartSubtotal('pvp') ?? activeTotal;
      const installTotal = computeTierCartSubtotal('instalacion');
      const corpTotal = computeTierCartSubtotal('corporativo');
      const itemPayload = cart.map((line: any) => {
        const sub = roundMoney(Number(line.total) || (Number(line.quantity) * Number(line.unitPrice)));
        const discAmt = roundMoney((sub * discPct) / 100);
        const taxAmt = roundMoney((Math.max(0, sub - discAmt) * ratePct) / 100);
        const lineTot = roundMoney(sub - discAmt + taxAmt);
        const fin = calculateCommercialFinishing(line.finishing, line.quantity, data.calculatorSettings || {});
        return {
          product_id: line.productId || null,
          name: line.name,
          description: line.description || '',
          category: line.family || 'General',
          quantity: line.mode === 'area' ? (line.billingQuantity || line.quantity) : line.quantity,
          piece_quantity: line.quantity,
          unit: line.mode === 'area' ? 'm²' : (line.unit || 'unidad'),
          unit_price: line.baseUnitPrice ?? line.unitPrice,
          total: lineTot,
          subtotal: sub,
          discount_amount: discAmt,
          tax_rate: ratePct,
          tax_amount: taxAmt,
          shipping_share: 0,
          price_tier: line.pricingTier || 'pvp',
          option: line.optionChoice || null,
          finishing: {
            eyelet_type: fin.eyeletType,
            eyelets_per_piece: fin.eyeletsPerPiece,
            eyelet_unit_price: fin.eyeletUnitPrice,
            eyelet_total_count: fin.eyeletTotalCount,
            eyelet_total: fin.eyeletTotal,
            design_service: fin.designService,
            design_label: fin.designLabel,
            design_total: fin.designTotal,
            total: fin.total,
          },
          dimensions: line.mode === 'area' ? { width_cm: line.widthCm, height_cm: line.heightCm, area_per_piece: line.areaPerPiece, total_area: line.areaTotal } : null,
        };
      });
      const chosenTierAlias = cart.some((l: any) => l.pricingTier === 'instalacion') || fulfillment.installationRequired
        ? 'installation'
        : cart.some((l: any) => l.pricingTier === 'corporativo')
          ? 'corporate'
          : 'normal';
      const documentDetails = {
        schema_version: 1,
        branch_code: form.branchCode,
        customer_document: form.customerDocumentReference.trim(),
        customer_email: form.customerEmail.trim(),
        job_name: workOrderShortName.trim(),
        delivery_date: fulfillment.deliveryAt || '',
        validity_days: Number(quoteValidityDays) || 15,
        deposit_percent: quoteDepositRate,
        financial: {
          chosen_tier: chosenTierAlias,
          subtotal: activeSubtotal,
          discount_percent: discPct,
          discount_amount: activeDiscount,
          discount_reason: discountReason.trim(),
          iva_applied: requiresInvoice,
          iva_rate: ratePct,
          iva_amount: activeTaxAmount,
          taxable_subtotal: discountedSubtotal,
          shipping_cost: 0,
          total: activeTotal,
          deposit_percent: quoteDepositRate,
          deposit_amount: quoteDepositAmount,
          balance_amount: quoteBalanceAmount,
        },
        installation: {
          required: fulfillment.installationRequired,
          address: fulfillment.installationAddress.trim(),
          maps_url: mapLink ? normalizeGoogleMapsUrl(mapLink) : '',
        },
        notes: quoteNotes.trim(),
      };
      const itemsWithDetails = itemPayload.map((item, idx) => idx === 0 ? { ...item, document_details: documentDetails } : item);
      const quotePayload = {
          p_customer_id: form.customerId || null,
          p_customer_name: form.customer.trim() || 'Cliente por confirmar',
          p_customer_phone: form.customerPhone.trim(),
          p_items: itemsWithDetails,
          p_normal: normalTotal,
          p_installation: installTotal,
          p_corporate: corpTotal,
          p_chosen: chosenTierAlias,
          p_selected: activeTotal,
          p_confirmed: true,
          p_notes: quoteNotes.trim(),
          p_client_brief_html: clientBriefHtml,
          p_public_request_id: sourceRequestId || null,
      };
      await saleAssetDraftWriteRef.current;
      const manifest = await commercialAssetManifest(saleAssets);
      const fingerprint = JSON.stringify({payload:quotePayload,manifest,sourceQuoteId:form.quoteId||null});
      // Persist before the request: an unknown response must never create a fresh operation.
      const rawPending = localStorage.getItem(pendingQuoteStorageKey);
      const pending = rawPending ? JSON.parse(rawPending) : null;
      if (pending && (typeof pending.key !== 'string' || pending.fingerprint !== fingerprint)) {
        throw new Error('Hay una cotización pendiente de confirmar con otros datos. Recupera el borrador original y reintenta; revisa las cotizaciones antes de crear otra.');
      }
      const operationKey = pending?.key || globalThis.crypto?.randomUUID?.() || `quote-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      if (!pending) {
        if (saleAssets.length) await posSaleAssetRecovery.save(`${posSaleAssetScopeKey}:quote:${operationKey}`, saleAssets, null);
        localStorage.setItem(pendingQuoteStorageKey, JSON.stringify({key:operationKey,fingerprint}));
        setHasPendingQuote(true);
      }
      const { data: created, error } = await supabase.rpc('create_commercial_quote_durable', {
        p_payload: quotePayload, p_operation_key: operationKey, p_manifest: manifest, p_source_quote_id: form.quoteId || null,
      });
      if (error) throw error;
      if (!created?.id || !created?.quote_code) throw new Error('El servidor no devolvió el código de la cotización.');
      if (saleAssets.length) {
        await persistCommercialAssets({ organizationId, documentId: created.id, kind: 'quote', assets: saleAssets });
        await posSaleAssetRecovery.clear(posSaleAssetScopeKey);
      }
      const { data: refreshedQuote } = await supabase
        .from('central_quotes')
        .select('*')
        .eq('organization_id', organizationId)
        .eq('id', created.id)
        .maybeSingle();
      if (refreshedQuote) {
        setCentralQuotes((prev: any) => [refreshedQuote, ...prev.filter((q: any) => q.id !== refreshedQuote.id)]);
      }
      const savedTotal = activeTotal;
      localStorage.removeItem(pendingQuoteStorageKey);
      await posSaleAssetRecovery.clear(`${posSaleAssetScopeKey}:quote:${operationKey}`).catch(()=>{});
      setHasPendingQuote(false);
      resetCheckout();
      setLastSavedQuote({ id: created.id, quote_code: created.quote_code, status: refreshedQuote?.status || 'draft', total: savedTotal });
      flash(`Cotización ${created.quote_code} guardada (${formatMoney(savedTotal)}). Ya puedes aceptarla y cobrar aquí mismo.`);
    } catch (err: any) {
      flash(`No se pudo guardar la cotización: ${err?.message || 'Error desconocido'}`);
    } finally {
      setSavingQuote(false);
    }
  };
  const recoverPendingQuote = async () => {
    if (!supabase || !organizationId || !user?.id || savingQuote || !canEditQuotes) return;
    setSavingQuote(true);
    try {
      const raw = localStorage.getItem(pendingQuoteStorageKey);
      const pending = raw ? JSON.parse(raw) : null;
      if (!pending || typeof pending.key !== 'string' || typeof pending.fingerprint !== 'string') throw new Error('No se encontró una operación recuperable.');
      const original = JSON.parse(pending.fingerprint);
      if (!original.payload || !Array.isArray(original.manifest)) throw new Error('Los datos de recuperación están incompletos.');
      const scope = `${posSaleAssetScopeKey}:quote:${pending.key}`;
      const recovered = await posSaleAssetRecovery.load(scope);
      const assets = recovered?.assets || [];
      if (JSON.stringify(await commercialAssetManifest(assets)) !== JSON.stringify(original.manifest)) throw new Error('Faltan adjuntos originales o no coinciden. Conserva la operación y solicita ayuda para recuperar los archivos.');
      const { data: created, error } = await supabase.rpc('create_commercial_quote_durable', {
        p_payload: original.payload, p_operation_key: pending.key, p_manifest: original.manifest, p_source_quote_id: original.sourceQuoteId || null,
      });
      if (error) throw error;
      if (!created?.id || !created?.quote_code) throw new Error('El servidor no devolvió el código de la cotización.');
      if (assets.length) await persistCommercialAssets({organizationId,documentId:created.id,kind:'quote',assets});
      localStorage.removeItem(pendingQuoteStorageKey);
      await posSaleAssetRecovery.clear(scope).catch(()=>{});
      setHasPendingQuote(false);
      const {data: refreshed} = await supabase.from('central_quotes').select('*').eq('organization_id',organizationId).eq('id',created.id).maybeSingle();
      if (refreshed) setCentralQuotes((prev:any)=>[refreshed,...prev.filter((q:any)=>q.id!==refreshed.id)]);
      setLastSavedQuote({id:created.id,quote_code:created.quote_code,status:refreshed?.status||created.status||'draft',total:Number(original.payload.p_selected)||0});
      flash(`Cotización ${created.quote_code} recuperada. Revisa el documento antes de continuar.`);
    } catch (error:any) { flash(`No se pudo recuperar la cotización: ${error?.message || 'Error desconocido'}`); }
    finally { setSavingQuote(false); }
  };
  const addCartLine=()=>{
    const quantity=cartQuantityNumber;
    if(!Number.isSafeInteger(quantity)||quantity<1){flash('La cantidad debe ser un número entero mayor que cero.');return;}
    const finishing=calculateCommercialFinishing(cartFinishing,quantity,data.calculatorSettings||{});
    if(!finishing.valid){flash('Completa el concepto y el monto del servicio de diseño libre.');return;}
    if(selectedCartProduct){
      const productInventoryLinks=catalogLinks.filter((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===selectedCartProduct.id);
      const selectedInventoryLink=productInventoryLinks.find((link)=>link.inventory_variant_id===effectiveCartVariantId)||(productInventoryLinks.length===1?productInventoryLinks[0]:null);
      if(productInventoryLinks.length>1&&!selectedInventoryLink){flash('Selecciona la talla, el color o la variante de inventario antes de agregar este producto.');return;}
      if(effectiveCartVariantId&&!selectedInventoryLink){flash('La variante seleccionada ya no está vinculada en esta sucursal. Actualiza la selección antes de continuar.');return;}
      if(isPOSServiceProduct(selectedCartProduct)&&selectedCartProduct.optionPrices?.length&&!cartOptionChoice){flash('Elige el paquete o concepto de servicio para usar su tarifa confirmada.');return;}
      if(selectedCartProduct.customOptions?.neckline_options?.length&&!selectedCartProduct.customOptions.neckline_options.includes(cartNeckline)){flash('Selecciona el tipo de cuello antes de agregar la camiseta.');return;}
      if(!cartPriceAvailable){flash('Este producto no tiene tarifa disponible para esta cantidad o medida. Ingresa un precio acordado o completa el catálogo.');return;}
      if(cartMode==='area'&&(!Number.isFinite(cartWidthNumber)||!Number.isFinite(cartHeightNumber)||cartWidthNumber<=0||cartHeightNumber<=0)){flash('Ingresa el ancho y el alto en centímetros para calcular la superficie.');return;}
      if(invalidMeasurementStockLink){flash(`El producto por medidas está vinculado a inventario en “${measurementStockUnit||'unidad no identificada'}”. Cambia ese vínculo a una existencia medida en m² antes de venderlo.`);return;}
      const pricingTierLabel={pvp:'Normal',instalacion:'Con instalación',corporativo:'Corporativo'}[cartPriceTier]||'Normal';
      const baseTotal=cartCalculation.baseUnitPrice*cartCalculation.billedQuantity;
      const lineTotal=roundMoney(baseTotal+finishing.total);
      const effectiveUnitPrice=Number((lineTotal/cartCalculation.billedQuantity).toFixed(8));
      const configuredName=cartNeckline && selectedCartProduct.customOptions?.neckline_options?.includes(cartNeckline) ? `${selectedCartProduct.name} · ${cartNeckline}` : selectedCartProduct.name;
      const line={
        key:globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        productId:selectedCartProduct.id,sku:selectedCartProduct.sku||selectedCartProduct.id,name:configuredName,family:selectedCartProduct.family||'General',image:selectedCartProduct.image||'',
        inventoryVariantId:selectedInventoryLink?.inventory_variant_id||'',
        mode:cartMode,quantity,billingQuantity:cartCalculation.billedQuantity,unit:cartCalculation.unit,unitPrice:effectiveUnitPrice,baseUnitPrice:cartCalculation.baseUnitPrice,total:lineTotal,finishing:snapshotCommercialFinishing(cartFinishing,quantity,data.calculatorSettings||{}),
        widthCm:cartMode==='area'?cartWidthNumber:null,heightCm:cartMode==='area'?cartHeightNumber:null,areaPerPiece:cartCalculation.areaPerPiece||null,areaTotal:cartCalculation.areaTotal||null,
        pricingTier:cartPriceTier,pricingTierLabel,optionChoice:cartOptionChoice||'',customUnitPriceApplied:Boolean(hasCustomAgreedPrice),description:formatPOSLineDescription({name:configuredName,mode:cartMode,quantity,unit:cartCalculation.unit,unitPrice:effectiveUnitPrice,pricingTierLabel,widthCm:cartMode==='area'?cartWidthNumber:undefined,heightCm:cartMode==='area'?cartHeightNumber:undefined,areaPerPiece:cartCalculation.areaPerPiece||undefined,areaTotal:cartCalculation.areaTotal||undefined,optionChoice:cartOptionChoice||undefined,customUnitPriceApplied:Boolean(hasCustomAgreedPrice)}),
      };
      const changeCount=Number(logoChangeCount);
      const changeRate=Number(selectedCartProduct.customOptions?.service?.changeFee);
      const changeOption=selectedCartProduct.optionPrices?.find((option)=>option.label==='Cambio adicional');
      if(isPOSServiceProduct(selectedCartProduct)&&selectedCartProduct.customOptions?.service?.type==='logo'&&(!Number.isSafeInteger(changeCount)||changeCount<0||changeCount>100||(changeCount>0&&(!changeOption||!(changeRate>0))))){flash('Revisa la cantidad de cambios y confirma la tarifa de cambio adicional en el catálogo.');return;}
      const extraChangeCalculation=isPOSServiceProduct(selectedCartProduct)&&changeCount>0&&changeOption?calculatePOSLine({product:selectedCartProduct,mode:'quantity',quantity:changeCount,tier:'pvp',optionChoice:changeOption.label}):null;
      const extraChangeLine=extraChangeCalculation?{key:globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`,productId:selectedCartProduct.id,inventoryVariantId:'',sku:selectedCartProduct.sku||selectedCartProduct.id,name:`${selectedCartProduct.name} · Cambio adicional`,family:selectedCartProduct.family||'Diseño de identidad',image:selectedCartProduct.image||'',mode:'quantity',quantity:changeCount,billingQuantity:changeCount,unit:'unidad',unitPrice:extraChangeCalculation.unitPrice,baseUnitPrice:extraChangeCalculation.unitPrice,total:extraChangeCalculation.total,finishing:{...emptyCommercialFinishing},widthCm:null,heightCm:null,areaPerPiece:null,areaTotal:null,pricingTier:'pvp',pricingTierLabel:'Precio acordado',optionChoice:changeOption.label,description:`${selectedCartProduct.name} · ${changeCount} ${changeCount===1?'cambio adicional':'cambios adicionales'} · ${formatMoney(changeOption.price)} c/u`}:null;
      if(exceedsCartLimit(extraChangeLine?2:1))return;
      setCart(current=>[...current,line,...(extraChangeLine?[extraChangeLine]:[])]);
      if(cartPriceTier==='instalacion'){setFulfillment(current=>({...current,installationRequired:true}));setSelectedWorkAreas(current=>[...new Set([...current,'install'])]);}
      setCartProductId('');setCartNeckline('');setCartVariantId('');setCartQuantity('1');setCartWidthCm('100');setCartHeightCm('100');setCartPriceTier('pvp');setCartOptionChoice('');setCartUnitPrice('');setCartCustomUnitPrice('');setCartFinishing({...emptyCommercialFinishing});setLogoChangeCount('0');
      requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('[data-pos-product-search-input="true"]')?.focus());
      return;
    }
    if(cartEntryType==='custom-area'){
      if(!cartItemName.trim()){flash('Escribe el concepto libre por m².');return;}
      if(!Number.isFinite(cartWidthNumber)||!Number.isFinite(cartHeightNumber)||cartWidthNumber<=0||cartHeightNumber<=0){flash('Ingresa el ancho y alto en centímetros para calcular los m².');return;}
      const unitPrice=Number(cartUnitPrice);
      if(!Number.isFinite(unitPrice)||unitPrice<=0){flash('Ingresa el precio acordado por m² para el concepto libre.');return;}
      const name=cartItemName.trim();
      const areaPerPiece=Math.round((cartWidthNumber*cartHeightNumber/10000)*10000)/10000;
      const billedArea=Math.round((areaPerPiece*quantity)*10000)/10000;
      const total=roundMoney(billedArea*unitPrice+finishing.total);
      const effectiveUnitPrice=Number((total/billedArea).toFixed(8));
      const line={
        key:globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        productId:'',sku:'LIBRE-M2',name,family:'Concepto libre por m²',image:'',mode:'area',
        quantity,billingQuantity:billedArea,unit:'m²',unitPrice:effectiveUnitPrice,baseUnitPrice:unitPrice,total,finishing:snapshotCommercialFinishing(cartFinishing,quantity,data.calculatorSettings||{}),
        widthCm:cartWidthNumber,heightCm:cartHeightNumber,areaPerPiece,areaTotal:billedArea,
        pricingTier:'pvp',pricingTierLabel:'Precio acordado',optionChoice:'',customUnitPriceApplied:true,
        description:`${name} · ${cartWidthNumber} × ${cartHeightNumber} cm · ${quantity} ${quantity===1?'pieza':'piezas'} · ${billedArea} m² · $${unitPrice.toFixed(2)}/m²`,
      };
      if(exceedsCartLimit(1))return;
      setCart(current=>[...current,line]);
      setCartItemName('');setCartQuantity('1');setCartWidthCm('100');setCartHeightCm('100');setCartUnitPrice('');setCartCustomUnitPrice('');setCartFinishing({...emptyCommercialFinishing});
      requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('[data-pos-product-search-input="true"]')?.focus());
      return;
    }
    const unitPrice=Number(cartUnitPrice);
    if(cartEntryType!=='custom-quantity'){flash('Selecciona un producto del catálogo o elige el tipo de concepto libre.');return;}
    if(!cartItemName.trim()){flash('Escribe el concepto libre por unidad.');return;}
    if(!Number.isFinite(unitPrice)||unitPrice<=0){flash('Ingresa el precio acordado para el concepto libre.');return;}
    const name=cartItemName.trim();
    const unit=cartCustomUnit.trim().slice(0,40)||'unidad';
    const quantityLabel=quantity===1?unit:pluralizePOSUnit(unit);
    const total=roundMoney(quantity*unitPrice+finishing.total);
    const effectiveUnitPrice=Number((total/quantity).toFixed(8));
    const line={key:globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`,productId:'',sku:'LIBRE',name,family:'Concepto libre',image:'',mode:'quantity',quantity,billingQuantity:quantity,unit,unitPrice:effectiveUnitPrice,baseUnitPrice:unitPrice,total,finishing:snapshotCommercialFinishing(cartFinishing,quantity,data.calculatorSettings||{}),customUnitPriceApplied:true,description:`${name} · ${quantity} ${quantityLabel} · $${unitPrice.toFixed(2)} c/u`};
    if(exceedsCartLimit(1))return;
    setCart(current=>[...current,line]);
    setCartItemName('');setCartQuantity('1');setCartUnitPrice('');setCartCustomUnitPrice('');setCartFinishing({...emptyCommercialFinishing});
    requestAnimationFrame(()=>document.querySelector<HTMLInputElement>('[data-pos-product-search-input="true"]')?.focus());
  };
  const handleAddLabelsToCart=(payload:LabelOrderPayload)=>{
    const newLines:any[]=[];
    const buildCatalogLabelLine=(refId:string,refSku:string,qty:number,attachDesign:boolean)=>{
      const product=(data.catalog||[]).find((item:any)=>item.id===refId||String(item.sku||'').toUpperCase()===refSku.toUpperCase());
      const finishingDraft=attachDesign?{...emptyCommercialFinishing,designService:'custom' as const,designLabel:'Diseño de etiqueta (según complejidad)',designAmount:payload.suggestedDesignFee}:{...emptyCommercialFinishing};
      const finishingCalc=calculateCommercialFinishing(finishingDraft,qty,data.calculatorSettings||{});
      if(product){
        const calc=calculatePOSLine({product,mode:'quantity',quantity:qty,tier:'pvp',optionChoice:''});
        if(calc){
          const lineTotal=roundMoney(calc.baseUnitPrice*calc.billedQuantity+finishingCalc.total);
          const effectiveUnitPrice=Number((lineTotal/calc.billedQuantity).toFixed(8));
          const variantLinks=catalogLinks.filter((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===product.id);
          return {
            key:globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            productId:product.id,sku:product.sku||product.id,name:product.name,family:product.family||'Etiquetas y Stickers',image:product.image||'',
            inventoryVariantId:variantLinks.length===1?variantLinks[0].inventory_variant_id:'',
            mode:'quantity',quantity:qty,billingQuantity:calc.billedQuantity,unit:calc.unit,unitPrice:effectiveUnitPrice,baseUnitPrice:calc.baseUnitPrice,total:lineTotal,
            finishing:snapshotCommercialFinishing(finishingDraft,qty,data.calculatorSettings||{}),
            widthCm:null,heightCm:null,areaPerPiece:null,areaTotal:null,
            pricingTier:'pvp',pricingTierLabel:'Normal',optionChoice:'',customUnitPriceApplied:false,
            description:`${formatPOSLineDescription({name:product.name,mode:'quantity',quantity:qty,unit:calc.unit,unitPrice:effectiveUnitPrice,pricingTierLabel:'Normal'})} · ${payload.technicalSummary}`,
          };
        }
      }
      const fallbackTotal=roundMoney((attachDesign?payload.materialTotal+finishingCalc.total:payload.materialTotal));
      const unitRate=Number((fallbackTotal/Math.max(1,qty)).toFixed(8));
      return {
        key:globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        productId:'',sku:refSku,name:`Etiquetas ${payload.materialLabel} (${payload.labelWidthCm}×${payload.labelHeightCm} cm)`,family:'Etiquetas y Stickers',image:'',
        inventoryVariantId:'',
        mode:'quantity',quantity:qty,billingQuantity:qty,unit:'plancha',unitPrice:unitRate,baseUnitPrice:unitRate,total:fallbackTotal,
        finishing:snapshotCommercialFinishing(finishingDraft,qty,data.calculatorSettings||{}),
        widthCm:null,heightCm:null,areaPerPiece:null,areaTotal:null,
        pricingTier:'pvp',pricingTierLabel:'Normal',optionChoice:'',customUnitPriceApplied:true,
        description:payload.technicalSummary,
      };
    };

    if(payload.sheetKind==='custom'){
      const qty=Math.max(1,payload.fullSheets);
      const finishingDraft=payload.includeDesign?{...emptyCommercialFinishing,designService:'custom' as const,designLabel:'Diseño de etiqueta (según complejidad)',designAmount:payload.suggestedDesignFee}:{...emptyCommercialFinishing};
      const finishingCalc=calculateCommercialFinishing(finishingDraft,qty,data.calculatorSettings||{});
      const total=roundMoney(payload.materialTotal+finishingCalc.total);
      const unitPrice=Number((total/qty).toFixed(8));
      newLines.push({
        key:globalThis.crypto?.randomUUID?.()||`line-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        productId:'',sku:payload.catalogProductSku,
        name:`Etiquetas ${payload.materialLabel} · Plancha ${payload.customSheetWidthCm}×${payload.customSheetHeightCm} cm`,
        family:'Etiquetas y Stickers',image:'',inventoryVariantId:'',
        mode:'quantity',quantity:qty,billingQuantity:qty,unit:'plancha',unitPrice,baseUnitPrice:Number((payload.materialTotal/qty).toFixed(8)),total,
        finishing:snapshotCommercialFinishing(finishingDraft,qty,data.calculatorSettings||{}),
        widthCm:null,heightCm:null,areaPerPiece:null,areaTotal:null,
        pricingTier:'pvp',pricingTierLabel:'Normal',optionChoice:'',customUnitPriceApplied:true,
        description:payload.technicalSummary,
      });
    } else if(payload.fullSheets>0){
      newLines.push(buildCatalogLabelLine(payload.catalogProductId,payload.catalogProductSku,payload.fullSheets,payload.includeDesign));
      if(payload.halfSheets>0&&payload.halfCatalogProductId&&payload.halfCatalogProductSku){
        newLines.push(buildCatalogLabelLine(payload.halfCatalogProductId,payload.halfCatalogProductSku,payload.halfSheets,false));
      }
    } else if(payload.halfSheets>0){
      newLines.push(buildCatalogLabelLine(payload.catalogProductId,payload.catalogProductSku,payload.halfSheets,payload.includeDesign));
    }

    if(newLines.length){
      if(exceedsCartLimit(newLines.length))return;
      setCart(current=>[...current,...newLines]);
      setShowLabelStudio(false);
      flash(`Etiquetas agregadas al carrito (${payload.totalLabelsProduced} uds · ${formatMoney(payload.estimatedTotal)}).`);
    }
  };
  const save=async(event)=>{
    event.preventDefault();
    if(checkoutStep==='order'){advanceFromOrder();return;}
    if(checkoutStep==='details'){continueToPayment();return;}
    if(exceedsCartLimit(0))return;
    if(!validateWorkDetails())return;
    if(savingSale)return;
    if(pendingOperationChanged){flash('La operación pendiente cambió. Recarga para restaurar sus datos originales antes de reintentar.');return;}
    if(!canSubmitSale)return;
    const quote=centralQuotes.find(q=>q.id===form.quoteId);
    const total=activeTotal;
    if(!total||total<=0||!user||!organizationId)return;
    if(cart.some((line:any)=>line.pricingTier==='instalacion')&&!fulfillment.installationRequired){setCheckoutStep('details');flash('Activa la instalación para los artículos con esta tarifa.');return false;}
    if(fulfillment.installationRequired&&!fulfillment.installationAddress.trim()&&!(fulfillment.latitude.trim()&&fulfillment.longitude.trim())&&!normalizeGoogleMapsUrl(mapLink)){flash('Agrega una dirección o ubicación en el mapa antes de confirmar.');return;}
    if(Boolean(fulfillment.latitude)!==Boolean(fulfillment.longitude)){flash('Completa ambas coordenadas del pin o deja los dos campos vacíos.');return;}
    if(fulfillment.latitude&&(!Number.isFinite(Number(fulfillment.latitude))||Math.abs(Number(fulfillment.latitude))>90)||fulfillment.longitude&&(!Number.isFinite(Number(fulfillment.longitude))||Math.abs(Number(fulfillment.longitude))>180)){flash('Revisa las coordenadas del pin; latitud y longitud están fuera de rango.');return;}
    const normalizedMapLink=mapLink?normalizeGoogleMapsUrl(mapLink):'';
    if(mapLink&&!normalizedMapLink){flash('Pega un enlace válido de Google Maps; puedes omitir https://.');return;}
    if(!form.quoteId&&!cart.length){flash('Agrega al menos un artículo antes de confirmar la orden.');return;}
    if(chargeNow&&payments.some(payment=>payment.amount!==''&&(!Number.isFinite(Number(payment.amount))||Number(payment.amount)<=0))){flash('Cada monto ingresado debe ser un valor mayor que cero.');return;}
    const paymentState=calculatePOSPaymentBreakdown(total,payments);
    const salePayments=chargeNow?paymentState.payments:[];
    if(chargeNow&&!salePayments.length){flash('Ingresa al menos un pago o marca que la orden queda pendiente de cobro.');return;}
    if(chargeNow&&paymentState.nonCashOverpayment>0){flash('Los pagos que no son en efectivo superan el total. Ajusta los importes; el vuelto solo se calcula para efectivo.');return;}
    if(chargeNow&&paymentState.cashWithoutBalance){flash('Tarjeta o transferencia ya cubren el total. Quita el efectivo adicional para no registrar un cobro innecesario.');return;}
    const currentQuoteLinesForSale=form.quoteId===quote?.id?currentQuoteLines:getPOSQuoteSaleLines(quote);
    const recoveredSaleLines=pendingSaleRecoveryMode&&pendingSaleKey.current&&Array.isArray(pendingSaleSnapshotRef.current?.saleLines)&&pendingSaleSnapshotRef.current.saleLines.length&&sanitizePOSSaleLines(pendingSaleSnapshotRef.current.saleLines).length===pendingSaleSnapshotRef.current.saleLines.length?pendingSaleSnapshotRef.current.saleLines as ReturnType<typeof sanitizePOSSaleLines>:null;
    const quoteLines=recoveredSaleLines||currentQuoteLinesForSale;
    if(form.quoteId&&(!quoteLines.length||quoteLines.some(line=>!Number.isFinite(line.quantity)||line.quantity<=0||!Number.isFinite(line.unit_price)||line.unit_price<0))){flash('La cotización no tiene conceptos completos para crear la venta. Corrige sus artículos antes de cobrar.');return;}
    if(quoteLines.some(line=>line.catalog_product_id&&trackedAccessoryProductIds.has(line.catalog_product_id)&&!catalogLinks.some(link=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===line.catalog_product_id))){flash('La cotización incluye ojales sin vínculo de inventario en esta sucursal. Corrige el vínculo antes de confirmar para no registrar una venta sin descuento de stock.');return;}
    const quoteLinesTotal=roundMoney(quoteLines.reduce((sum,line)=>sum+line.quantity*line.unit_price,0));
    const quoteExpectedSubtotal=quoteHasFinancial?Number(quoteFinancial.subtotal)||0:total;
    if(form.quoteId&&Math.abs(quoteLinesTotal-roundMoney(quoteExpectedSubtotal))>0.02){flash(`El subtotal de los conceptos de la cotización (${formatMoney(quoteLinesTotal)}) no coincide con su desglose (${formatMoney(quoteExpectedSubtotal)}). No se registró la venta.`);return;}
    const saleProductLines=saleMaterialLines.filter((line)=>line.catalog_product_id);
    if(saleProductLines.length&&materialRecipesStatus!=='ready'){flash('No se pueden verificar las recetas de materiales de esta sucursal. Reintenta la consulta antes de confirmar la venta.');return;}
    const missingMaterialUsage=saleMaterialLines.flatMap((line)=>materialRecipes.filter((recipe)=>recipe.active&&recipe.branch_id===selectedBranchId&&recipe.catalog_product_id===line.catalog_product_id&&recipe.calculation_mode==='explicit_quantity').filter((recipe)=>{const entry=(materialRequestsByLine[line.line_key]||[]).find((request)=>request.recipeId===recipe.id);const quantity=Number(entry?.quantity);return !Number.isFinite(quantity)||quantity<=0||quantity>1000000;}).map((recipe)=>({line,recipe})));
    if(missingMaterialUsage.length){flash(`Ingresa la cantidad total usada de cada acabado variable antes de confirmar (${missingMaterialUsage.length} pendiente${missingMaterialUsage.length===1?'':'s'}).`);return;}
    const requestsForLine=(line)=>({ ...line,material_requests:(materialRequestsByLine[line.line_key]||[]).filter((request)=>materialRecipes.some((recipe)=>recipe.id===request.recipeId&&recipe.active&&recipe.branch_id===selectedBranchId&&recipe.catalog_product_id===line.catalog_product_id&&recipe.calculation_mode==='explicit_quantity')).map((request)=>({recipe_id:request.recipeId,quantity:Number(request.quantity)})) });
    const lines=recoveredSaleLines||(form.quoteId?sanitizePOSSaleLines(quoteLines).map((line,index)=>{
      const sourceLine=quoteLines[index];
      const pieces=Number(sourceLine.pieceQuantity)||line.quantity;
      const finishing=calculateCommercialFinishing(sourceLine.finishing_options,pieces);
      const finishingSnapshot={...snapshotCommercialFinishing(sourceLine.finishing_options,pieces),eyelet_total_count:finishing.eyeletTotalCount,eyelet_unit_price:finishing.eyeletUnitPrice,eyelet_total:finishing.eyeletTotal,design_label:finishing.designLabel,design_total:finishing.designTotal,total:finishing.total};
      const linkedVariant=catalogLinks.find((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===line.catalog_product_id&&link.inventory_variant_id===line.variant_id);
      const variantLabel=linkedVariant?getPOSLinkedVariantLabel(linkedVariant,commercialInventory):null;
      const variantSnapshot=variantLabel?`Inventario: ${variantLabel.label}${variantLabel.sku?` · ${variantLabel.sku}`:''}`:'';
      return { ...requestsForLine({...line,variant_id:line.variant_id||null,description:[line.description,...(variantSnapshot?[variantSnapshot]:[]),...finishing.summary].filter(Boolean).join(' · '),finishing_options:finishingSnapshot}),sku:data.catalog.find(product=>product.id===line.catalog_product_id)?.sku||line.sku||line.catalog_product_id||'' };
    }):cart.map(line=>{
      const finishing=calculateCommercialFinishing(line.finishing,line.quantity,data.calculatorSettings||{});
      const productLinks=catalogLinks.filter((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===line.productId);
      const variantId=productLinks.find((link)=>link.inventory_variant_id===line.inventoryVariantId)?.inventory_variant_id||(productLinks.length===1?productLinks[0].inventory_variant_id:'');
      const linkedVariant=catalogLinks.find((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===line.productId&&link.inventory_variant_id===variantId);
      const variantLabel=linkedVariant?getPOSLinkedVariantLabel(linkedVariant,commercialInventory):null;
      const variantSnapshot=variantLabel?`Inventario: ${variantLabel.label}${variantLabel.sku?` · ${variantLabel.sku}`:''}`:'';
      return requestsForLine({
        line_key:line.key,
        catalog_product_id:line.productId||null,
        variant_id:variantId||null,
        sku:line.sku||line.productId||'',
        description:[line.description||line.name,variantSnapshot,...finishing.summary].filter(Boolean).join(' · '),
        quantity:Number(line.billingQuantity)||line.quantity,
        unit_price:line.unitPrice,
        finishing_options:{...snapshotCommercialFinishing(line.finishing,line.quantity,data.calculatorSettings||{}),eyelet_total_count:finishing.eyeletTotalCount,eyelet_unit_price:finishing.eyeletUnitPrice,eyelet_total:finishing.eyeletTotal,design_label:finishing.designLabel,design_total:finishing.designTotal,total:finishing.total},
      });
    }));
    const saleNote=pendingSaleRecoveryMode&&pendingSaleKey.current&&typeof pendingSaleSnapshotRef.current?.saleNote==='string'?pendingSaleSnapshotRef.current.saleNote:[form.description,quote?`Cotización ${quote.quote_code}`:cart.map(line=>`${line.name} × ${line.quantity}`).join(' · ')].filter(Boolean).join(' · ');
    const discountAuditNote=!form.quoteId&&manualDiscountAmount>0?`Descuento comercial (${manualDiscountPercent}%): ${discountReason.trim()}`:'';
    const quoteDiscountAuditNote=form.quoteId&&quoteDiscount>0?`Descuento comercial (${Math.round(Number(quoteFinancial?.discount_percent)||0)}%): ${String(quoteFinancial?.discount_reason||'Descuento aprobado en cotización').trim()}`:'';
    const saleNoteWithDiscount=[discountAuditNote,quoteDiscountAuditNote,saleNote].filter(Boolean).join('\n');
    const recipeShortages=findPOSRecipeShortages(lines,materialRecipes,selectedBranchId,commercialInventory,materialRequestsByLine);
    const directStockIssues=findPOSStockShortages(lines,catalogLinks,selectedBranchId,commercialInventory);
    const hadPendingSaleKey=Boolean(pendingSaleKey.current);
    let saleRequestStarted=false;
    let quoteAlreadyLinked=false;
    setSavingSale(true);
    try{
      let existingProtectedSale=false;
      if(pendingSaleRecoveryMode&&pendingSaleKey.current){
        const {data:existingSale,error:existingSaleError}=await supabase.from('sales').select('id,central_quote_id').eq('organization_id',organizationId).eq('idempotency_key',pendingSaleKey.current).maybeSingle();
        if(existingSaleError)throw existingSaleError;
        existingProtectedSale=Boolean(existingSale);
        quoteAlreadyLinked=Boolean(existingSale&&existingSale.central_quote_id===form.quoteId);
      }
      const configurationIssues=[...directStockIssues.filter((issue)=>issue.kind==='configuration'),...recipeShortages.filter((issue)=>issue.kind==='configuration'),...findPOSRecipeLinkConflicts(lines,catalogLinks,materialRecipes,selectedBranchId)];
      if(!existingProtectedSale&&configurationIssues.length){flash(configurationIssues[0].message||'Corrige los vínculos y datos de inventario antes de cobrar.');return;}
      // Roll allocation is recorded for the printer without an urgent purchase.
      const shortages=[...directStockIssues,...recipeShortages].filter((issue)=>issue.kind!=='roll-allocation');
      if(!existingProtectedSale&&shortages.length&&!canManageBackorders&&!hasPendingBackorderAuthorization){flash('Hay productos sin conteo o con existencias insuficientes. Se requiere permiso de edición de compras para confirmar una compra urgente.');return;}
      if(!existingProtectedSale&&shortages.length){const accepted=await confirmDialog({eyebrow:'VENTA CON FALTANTE DE INVENTARIO',title:'¿Confirmar la orden como compra urgente?',description:`${shortages.length} producto(s) o material(es) tienen conteo pendiente o existencias insuficientes en esta sucursal.`,tone:'warning',confirmLabel:'Confirmar y solicitar compra',cancelLabel:'Volver a revisar',summaryItems:[{label:'Faltantes estimados',value:String(shortages.length)},...shortages.slice(0,4).map((issue:any,index:number)=>({label:`Detalle ${index+1}`,value:issue.message}))],consequences:['La venta continuará y los faltantes quedarán señalados para compra urgente.']});if(!accepted)return;}
      if(form.quoteId&&(!quote||(!quoteAlreadyLinked&&quote.status!=='accepted')||!quote.price_confirmed||Math.round(Number(quote.selected_total)*100)!==Math.round(total*100))){flash('La cotización debe seguir aceptada y el total debe coincidir exactamente antes de confirmar.');return;}
      if(salePayments.some(payment=>payment.method==='cash')&&!(pendingSaleRecoveryMode&&pendingSaleKey.current&&!pendingSaleSnapshotMissing)){
        await ensureOpenCashSession(form.branchCode);
      }
      await saleAssetDraftWriteRef.current;
      if(!pendingSaleKey.current)pendingSaleKey.current=globalThis.crypto?.randomUUID?.()||`sale-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      if(saleAssets.length)await posSaleAssetRecovery.save(posSaleAssetScopeKey,saleAssets,pendingSaleKey.current);
      else if(saleAssetsRecoveryStatus==='ready')await posSaleAssetRecovery.clear(posSaleAssetScopeKey);
      localStorage.setItem(pendingSaleStorageKey,pendingSaleKey.current);sessionStorage.setItem(pendingSaleStorageKey,pendingSaleKey.current);
      const normalizedWorkAreas=selectedWorkAreas.length?selectedWorkAreas:(fulfillment.installationRequired?['install']:[]);
      const workShortClean=workOrderShortName.trim();
      const structureClean={
        dimensions:structureSpecs.dimensions.trim(),
        structure_type:structureSpecs.structureType.trim(),
        materials:structureSpecs.materials.trim(),
        notes:structureSpecs.notes.trim(),
      };
      const hasStructureData=normalizedWorkAreas.includes('structure')||Boolean(structureClean.dimensions||structureClean.structure_type||structureClean.materials||structureClean.notes);
      if (fulfillment.installationRequired && !pendingSaleSnapshotRef.current?.productionJobs) {
        const issue = validateVisit(fulfillment.visitMode, fulfillment.installationAt, fulfillment.arrivalEnd, fulfillment.finishBy);
        if (issue) throw new Error(issue);
      }
      const installSpecsClean={
        address:fulfillment.installationAddress.trim(),
        maps_url:normalizedMapLink,
        notes:installNotes.trim(),
      };
      const productionJobs=Array.isArray(pendingSaleSnapshotRef.current?.productionJobs)?pendingSaleSnapshotRef.current.productionJobs:lines.map((line,index)=>{
        const displayLine=productionLines[index]||{line_key:line.line_key,name:line.description,productId:line.catalog_product_id};
        const defaultRoute=line.catalog_product_id?recommendedWorkflowByProduct[line.catalog_product_id]||'review':'review';
        const value=getProductionDetails(displayLine,productionByLine[line.line_key],defaultRoute);
        const physicalPieces=form.quoteId ? Number(quoteLines[index]?.pieceQuantity) : Number(cart.find(item=>item.key===line.line_key)?.quantity);
        return {
          line_index:index,
          workflow_code:fulfillment.installationRequired && value.workflow_code==='none' ? 'installation_only' : value.workflow_code,
          specifications:{
            ...value.specifications,
            ...(Number.isSafeInteger(physicalPieces)&&physicalPieces>0?{piece_quantity:physicalPieces}:{}),
            ...(workShortClean?{work_order_short_name:workShortClean}:{}),
            ...(normalizedWorkAreas.length?{selected_areas:normalizedWorkAreas}:{}),
            ...(hasStructureData?{structure_specs:structureClean}:{}),
            ...((fulfillment.installationRequired||normalizedWorkAreas.includes('install'))?{installation_specs:installSpecsClean}:{}),
            delivery_method: fulfillment.installationRequired ? 'installation' : fulfillment.deliveryMethod || 'unknown',
            installation_window: fulfillment.installationRequired && fulfillment.installationAt ? {
              mode: fulfillment.visitMode,
              start: new Date(fulfillment.installationAt).toISOString(),
              end: fulfillment.arrivalEnd ? new Date(fulfillment.arrivalEnd).toISOString() : null,
              finish_by: fulfillment.finishBy ? new Date(fulfillment.finishBy).toISOString() : null,
            } : null,
            installation_required:fulfillment.installationRequired,
            installation_address:fulfillment.installationAddress.trim()||normalizeGoogleMapsUrl(mapLink)||(fulfillment.latitude&&fulfillment.longitude?buildGoogleMapsPinUrl(fulfillment.latitude,fulfillment.longitude):''),
          },
        };
      });
      const fulfillmentPayload={
        ...(workShortClean?{work_order_short_name:workShortClean}:{}),
        installation_required:fulfillment.installationRequired,
        installation_address:fulfillment.installationAddress.trim()||normalizeGoogleMapsUrl(mapLink)||(fulfillment.latitude&&fulfillment.longitude?buildGoogleMapsPinUrl(fulfillment.latitude,fulfillment.longitude):''),
        installation_maps_url:normalizedMapLink,
        installation_latitude:fulfillment.latitude,
        installation_longitude:fulfillment.longitude,
        installation_estimated_at:fulfillment.installationAt?new Date(fulfillment.installationAt).toISOString():null,
        delivery_due_at:fulfillment.deliveryAt?new Date(fulfillment.deliveryAt).toISOString():null,
      };
      const currentSnapshot={form,cart,discountPercent:manualDiscountPercent,discountReason:discountReason.trim(),materialRequestsByLine,productionByLine,productionJobs,fulfillment,mapLink:normalizedMapLink,workOrderShortName,selectedWorkAreas,structureSpecs,installNotes,saveLocationToCustomer,payments,chargeNow,requiresInvoice,activeParkedOrderId,allowBackorder:typeof pendingSaleSnapshotRef.current?.allowBackorder==='boolean'?pendingSaleSnapshotRef.current.allowBackorder:canManageBackorders,saleLines:lines,saleNote,clientBriefHtml};
      sessionStorage.setItem(pendingSaleSnapshotStorageKey,JSON.stringify({version:1,savedAt:Date.now(),...currentSnapshot}));
      pendingSaleSnapshotRef.current=currentSnapshot;setPendingSaleRecoveryMode(true);
      const lockClaim=claimPOSAttemptLock({
        storage:typeof window!=='undefined'?window.localStorage:null,
        organizationId,
        userId:user.id,
        resource:'checkout',
        tabId:posTabIdRef.current,
        idempotencyKey:pendingSaleKey.current,
      });
      if(lockClaim.status==='conflict'){
        flash('Otra pestaña está procesando un intento de cobro activo para tu usuario. Espera o recupera esa pestaña antes de confirmar.');
        return;
      }
      const attemptContentSignature=buildPOSAttemptContentSignature({
        snapshot:currentSnapshot,
        clientBriefHtml,
        assets:saleAssets.map((asset)=>({
          id:String(asset.id||''),
          kind:String(asset.kind||''),
          title:asset.title,
          url:asset.kind==='link'?asset.url:undefined,
          fileName:asset.kind==='image'?asset.file?.name:undefined,
          fileSize:asset.kind==='image'?asset.file?.size:undefined,
        })),
      });
      pendingSaleSnapshotRef.current={...currentSnapshot,attemptContentSignature};
      saleRequestStarted=true;
      const {data:sale,error}=await supabase.rpc('confirm_pos_sale_with_assets',{
        p_idempotency_key:pendingSaleKey.current,
        p_branch_code:form.branchCode,
        p_customer_id:form.customerId||null,
        p_customer_data:{full_name:form.customer.trim(),phone:form.customerPhone.trim(),email:form.customerEmail.trim(),document_reference:form.customerDocumentReference.trim(),central_quote_id:form.quoteId||null,requires_invoice:form.quoteId?quoteTaxApplied:requiresInvoice,apply_tax:form.quoteId?quoteTaxApplied:requiresInvoice,save_location_to_customer:saveLocationToCustomer,...(!form.quoteId&&salesAdvisor.resolved&&!salesAdvisor.delegated&&form.advisorId?{advisor_id:form.advisorId}:{})},
        p_discount:form.quoteId?quoteDiscount:manualDiscountAmount,
        p_note:saleNoteWithDiscount,
        p_allow_backorder:Boolean(currentSnapshot.allowBackorder),
        p_lines:lines,
        p_payments:salePayments,
        p_fulfillment:fulfillmentPayload,
        p_production_jobs:productionJobs,
        p_client_brief_html:clientBriefHtml,
        p_parked_order:activeParkedOrderId||null,
        p_expected_assets_manifest:await commercialAssetManifest(saleAssets),
      });
      if(error)throw error;
      if(saleAssets.length){const {count:existingAssets,error:assetsReadError}=await supabase.from('commercial_document_assets').select('id',{count:'exact',head:true}).eq('document_kind','sale').eq('document_id',sale.sale_id);if(assetsReadError)throw assetsReadError;if(existingAssets===null)throw new Error('No pude comprobar si los adjuntos ya se guardaron. Conservé la clave de recuperación.');await persistCommercialAssets({organizationId,documentId:sale.sale_id,kind:'sale',assets:saleAssets});await posSaleAssetRecovery.clear(posSaleAssetScopeKey);}
      window.dispatchEvent(new Event('visualcorp:production-changed'));
      let materialBackorder=false;
      try{const {data:materialRows}=await supabase.from('sale_material_consumptions').select('backordered_quantity').eq('sale_id',sale.sale_id).neq('calculation_mode','area_to_linear').gt('backordered_quantity',0);materialBackorder=Boolean(materialRows?.length);}catch{}
      const completingParkedOrder=activeParkedOrderId;
      if(form.quoteId)setCentralQuotes(rows=>rows.map(q=>q.id===form.quoteId?{...q,status:'converted'}:q));
      await refreshRemote();
      setMaterialRecipesReload((value) => value + 1);
      await refreshPOSDaySales();
      if(completingParkedOrder)await refreshParkedOrders().catch(()=>{});
      setLastSaleConfirmation({code:sale.sale_code||sale.sale_id,customer:form.customer?.trim()||'CLIENTE',total:Number(sale.total??total),paid:Number(sale.paid??paymentState.applied),balance:Number(sale.balance??Math.max(0,total-paymentState.applied)),branch:branchName,change:paymentState.change,deliveryAt:fulfillment.deliveryAt||''});
      releasePOSAttemptLock({storage:typeof window!=='undefined'?window.localStorage:null,organizationId,userId:user.id,resource:'checkout',tabId:posTabIdRef.current,idempotencyKey:pendingSaleKey.current});
      resetCheckout();clearPendingSaleStorage();pendingSaleKey.current='';pendingSaleSnapshotRef.current=null;setPendingSaleRecoveryMode(false);
      flash(existingProtectedSale?`La venta ${sale.sale_code||''} ya estaba registrada. Se verificaron sus vínculos sin repetir el cobro.`:shortages.length||sale.backordered_quantity||materialBackorder?'Orden confirmada; el faltante de producto o material quedó como compra urgente.':`Venta ${sale.sale_code||''} confirmada con sus datos de entrega e instalación.`);
    }catch(error){if(!saleRequestStarted&&!hadPendingSaleKey){pendingSaleKey.current='';pendingSaleSnapshotRef.current=null;setPendingSaleRecoveryMode(false);clearPendingSaleStorage();}flash(saleRequestStarted?`La orden puede haberse registrado antes de la falla. Se conserva la clave de recuperación y los datos locales de esta sesión para reintentar sin duplicarla: ${error.message}`:`No se envió la venta porque no se pudo preparar la recuperación de la sesión: ${error.message}`);}
    finally{setSavingSale(false);}
  };
  const toggleBalancePayment=(sale)=>{
    if(!balancePaymentRecoveryReady){flash(balancePaymentRecovery.error||'Estoy comprobando los intentos de abono guardados. Espera un momento antes de registrar otro.');return;}
    const pending=pendingBalancePaymentBySale[sale.id];
    if(paymentTarget===sale.id){setPaymentTarget(null);return;}
    setPaymentTarget(sale.id);
    setPaymentForm(pending
      ? {amount:(pending.receivedCents/100).toFixed(2),method:pending.method,reference:pending.reference,note:pending.note}
      : {amount:String(sale.balance),method:'Efectivo',reference:'',note:''});
  };
  const registerBalancePayment=async(event,sale)=>{
    event.preventDefault();
    if(savingBalancePayment===sale.id)return;
    if(!balancePaymentRecoveryReady){flash(balancePaymentRecovery.error||'No se puede registrar el abono hasta comprobar el almacenamiento de recuperación.');return;}
    setSavingBalancePayment(sale.id);
    let requestStarted=false;
    let paymentAccepted=false;
    let intent=pendingBalancePaymentBySale[sale.id]||null;
    try{
      if(!supabase||!organizationId||!user?.id)throw new Error('No se validó la sesión para registrar el abono.');
      if(intent&&intent.saleId!==sale.id)throw new Error('El intento guardado no coincide con esta venta.');
      if(!intent){
        const receivedCents=Math.round(Number(paymentForm.amount)*100);
        const balanceCents=Math.max(0,Math.round(Number(sale.balance)*100));
        if(!Number.isSafeInteger(receivedCents)||receivedCents<=0){flash('Ingresa un monto mayor a cero.');return;}
        if(paymentForm.method!=='Efectivo'&&receivedCents>balanceCents){flash('El abono no puede superar el saldo pendiente.');return;}
        const appliedCents=paymentForm.method==='Efectivo'?Math.min(receivedCents,balanceCents):receivedCents;
        if(appliedCents<=0){flash('La venta ya no tiene saldo pendiente para aplicar un abono nuevo.');return;}
        intent={version:2,idempotencyKey:createPOSBalancePaymentKey(),saleId:sale.id,method:paymentForm.method,receivedCents,appliedCents,reference:paymentForm.reference.trim(),note:paymentForm.note.trim(),createdAt:new Date().toISOString()};
        savePendingPOSBalancePayment(organizationId,user.id,intent);
        setBalancePaymentRecovery(current=>({...current,pending:{...current.pending,[sale.id]:intent}}));
      }
      const methodMap:Record<PendingPOSBalancePayment['method'],'cash'|'transfer'|'card'|'other'>={Efectivo:'cash',Transferencia:'transfer',Tarjeta:'card',Otro:'other'};
      if (intent.method === 'Efectivo') {
        await ensureOpenCashSession(form.branchCode);
      }
      requestStarted=true;
      const {error}=await supabase.rpc('record_sale_payment',{p_idempotency_key:intent.idempotencyKey,p_sale_id:intent.saleId,p_method:methodMap[intent.method],p_amount:intent.appliedCents/100,p_reference:intent.reference,p_note:intent.note});
      if(error){
        if(isDefinitivePOSBalancePaymentError(error)){
          clearPendingPOSBalancePayment(organizationId,user.id,sale.id);
          setBalancePaymentRecovery(current=>{const pending={...current.pending};delete pending[sale.id];return{...current,pending};});
        }
        throw error;
      }
      paymentAccepted=true;
      window.dispatchEvent(new Event('visualcorp:production-changed'));
      let recoveryCleared=true;
      try{clearPendingPOSBalancePayment(organizationId,user.id,sale.id);}
      catch{recoveryCleared=false;}
      if(recoveryCleared)setBalancePaymentRecovery(current=>{const pending={...current.pending};delete pending[sale.id];return{...current,pending};});
      setPaymentTarget(null);
      setPaymentForm({amount:'',method:'Efectivo',reference:'',note:''});
      try{
        await refreshRemote();
        setMaterialRecipesReload((value) => value + 1);
        await refreshPOSDaySales();
      }
      catch{flash('El abono sí quedó guardado. No se pudo actualizar la vista; consulta de nuevo las ventas antes de registrar otro.');return;}
      const changeCents=Math.max(0,intent.receivedCents-intent.appliedCents);
      if(!recoveryCleared)flash('El abono quedó guardado. No pude limpiar el respaldo local; usa “Reintentar abono pendiente” para confirmar y limpiar la misma clave.');
      else flash(changeCents>0?`Abono aplicado. Vuelto: ${formatMoney(changeCents/100)}.`:'Abono guardado y saldo actualizado.');
    }catch(error:any){
      if(paymentAccepted){flash(`El abono sí quedó guardado; no se registrará otra vez. Actualiza las ventas: ${error.message||'falló la actualización local'}`);}
      else if(isDefinitivePOSBalancePaymentError(error)){flash(`El servidor rechazó el abono y no lo aplicó. Puedes corregir los datos e intentarlo de nuevo: ${error.message||'solicitud inválida'}`);}
      else if(requestStarted){flash('No llegó la confirmación del abono. Conservé el método, monto, referencia y nota originales. Reintenta el abono pendiente sin cambiar sus datos.');}
      else{flash(`No se envió el abono porque no se pudo guardar su recuperación segura: ${error.message||'revisa el almacenamiento del navegador'}`);}
    }finally{setSavingBalancePayment('');}
  };
  const connectedStockCount=useMemo(()=>Object.values(stockMetaByProduct).filter((meta)=>meta.tone==='available').length,[stockMetaByProduct]);
  const quickCashDenominations=useMemo(()=>{
    const base=[5,10,20,50,100];
    if(activeTotal>0){
      const nextTen=Math.ceil(activeTotal/10)*10;
      const nextTwenty=Math.ceil(activeTotal/20)*20;
      return [...new Set([nextTen,nextTwenty,...base].filter((val)=>val>=activeTotal&&val<=500))].sort((a,b)=>a-b).slice(0,5);
    }
    return base;
  },[activeTotal]);

  return <AppFrame area="operations">
    <div className="pos-workspace-shell" data-vc-theme={theme}>
      {hasPendingQuote && <UiNotice tone="warning" title="Cotización pendiente de confirmar"><p>Recupera el guardado anterior y sus adjuntos antes de iniciar otra cotización.</p><button className="button button-outline" type="button" disabled={savingQuote||!canEditQuotes} onClick={()=>void recoverPendingQuote()}>{savingQuote?'Recuperando…':'Recuperar cotización pendiente'}</button></UiNotice>}
      <PageHeading
        eyebrow="COMERCIAL · POS Y COTIZADOR UNIFICADO"
        title={commercialMode === 'quote' ? 'Mostrador · Cotización / Proforma' : 'Mostrador · Venta y Caja'}
        description="Cotiza al instante, envía por WhatsApp, guarda proformas con PDF o confirma la venta con Orden de Trabajo sin cambiar de pantalla."
        action={<div className="pos-heading-actions">
          <div className="pos-mode-switch pos-commercial-mode-switch" role="group" aria-label="Modo del mostrador comercial">
            <button
              type="button"
              className={commercialMode === 'sale' ? 'active' : ''}
              aria-pressed={commercialMode === 'sale'}
              onClick={() => { setCommercialMode('sale'); }}
            >
              <ShoppingCart size={14} aria-hidden="true" /> Venta directa (POS)
            </button>
            <button
              type="button"
              className={commercialMode === 'quote' ? 'active' : ''}
              aria-pressed={commercialMode === 'quote'}
              onClick={() => { setCommercialMode('quote'); setCheckoutStep('order'); }}
            >
              <FileText size={14} aria-hidden="true" /> Cotización / Proforma
            </button>
          </div>
          <UiBadge tone={catalogLinkStatus==='ready'?'success':catalogLinkStatus==='error'?'danger':'neutral'} className="pos-heading-link-badge">
            <span className="status-dot"/> {catalogLinkStatus==='ready'?`${linksByProduct.size} vínculos activos en ${branchName}`:catalogLinkStatus==='error'?'No se pudieron consultar los vínculos':'Consultando vínculos de inventario'}
          </UiBadge>
        </div>}
      />
      {requestHandoffError && <UiNotice tone="warning" title="Solicitud web no cargada">
        <p>{requestHandoffError}</p>
        <button type="button" className="button button-outline" onClick={() => {
          appliedRequestRef.current = '';
          setRequestHandoffError('');
          setRequestHandoffRetry((attempt) => attempt + 1);
        }}>Reintentar importación</button>
      </UiNotice>}
      {lastSavedQuote && (
        <section className="pos-sale-success" role="status" aria-live="polite">
          <span className="pos-sale-success-icon"><FileText size={19}/></span>
          <div className="pos-sale-success-copy">
            <small>COTIZACIÓN GUARDADA · {branchName}</small>
            <h2>{lastSavedQuote.quote_code}</h2>
            <span>Total {formatMoney(lastSavedQuote.total || 0)} · Lista para compartir o convertir a venta</span>
          </div>
          <button
            className="button button-dark"
            type="button"
            disabled={acceptingQuoteId === lastSavedQuote.id}
            onClick={() => void acceptAndLoadQuote({ id: lastSavedQuote.id, quote_code: lastSavedQuote.quote_code, status: lastSavedQuote.status })}
          >
            <ShoppingCart size={15}/> {acceptingQuoteId === lastSavedQuote.id ? 'Preparando…' : 'Cobrar ahora en POS'}
          </button>
          <button className="icon-button" type="button" aria-label="Cerrar aviso de cotización" onClick={() => setLastSavedQuote(null)}><X size={16}/></button>
        </section>
      )}
      {lastSaleConfirmation&&<section className="pos-sale-success" role="status" aria-live="polite"><span className="pos-sale-success-icon"><Check size={19}/></span><div className="pos-sale-success-copy"><small>VENTA REGISTRADA · {lastSaleConfirmation.branch}</small><h2>{lastSaleConfirmation.code}</h2><span>Total {formatMoney(lastSaleConfirmation.total)} · Aplicado {formatMoney(lastSaleConfirmation.paid)} · Saldo {formatMoney(lastSaleConfirmation.balance)}{lastSaleConfirmation.change>0?` · Vuelto ${formatMoney(lastSaleConfirmation.change)}`:''}</span></div><button className="button button-outline" type="button" onClick={async()=>{const tpl=`VN ${lastSaleConfirmation.code} ${String(lastSaleConfirmation.customer||'CLIENTE').trim().toUpperCase().slice(0,28)}`.replace(/\s+/g,' ').trim();try{await copyTextToClipboard(tpl);flash(`Plantilla para Diseño copiada: ${tpl}`);}catch(err:any){flash(err?.message||'No se pudo copiar la plantilla.');}}}><Copy size={15}/> Copiar plantilla para Diseño</button><button className="icon-button" type="button" aria-label="Cerrar confirmación de venta" onClick={()=>setLastSaleConfirmation(null)}><X size={16}/></button></section>}

      <POSCounterContextBar
        mode={commercialMode==='quote'&&!form.quoteId?'quote':'sale'}
        branchLabel={branchName}
        cashStatusLabel={cashierSession.loading?'Caja: consultando…':cashierSession.session?'Caja abierta':'Caja cerrada'}
        totalLabel={formatMoney(activeTotal)}
      >
      <section className="pos-counter-strip" aria-label="Cinta operativa de mostrador">
        <div className="pos-counter-block pos-counter-branch">
          <span className="pos-counter-block-label"><Store size={13} aria-hidden="true"/> SUCURSAL</span>
          <div className="pos-branch-pills" role="group" aria-label="Cambiar sucursal activa">
            {checkoutBranches.map((branch)=><button
              key={branch.code}
              type="button"
              className={`pos-branch-pill${form.branchCode===branch.code?' is-active':''}`}
              aria-pressed={form.branchCode===branch.code}
              disabled={Boolean(activeParkedOrderId)&&form.branchCode!==branch.code}
              onClick={()=>{setPosSalesPage(0);setPosDaySales([]);setForm((current)=>({...current,branchCode:branch.code}));}}
            >{branch.name||branch.code}</button>)}
          </div>
          <UiBadge tone={catalogLinkStatus==='ready'?'success':catalogLinkStatus==='error'?'danger':'neutral'} className="pos-counter-link-badge">
            <span className="status-dot"/> {catalogLinkStatus==='ready'?`${linksByProduct.size} vínc. activos`:catalogLinkStatus==='error'?'Sin vínculos':'Comprobando…'}
          </UiBadge>
        </div>

        <div className="pos-counter-block pos-counter-metrics">
          <span className="pos-counter-block-label"><ChartNoAxesCombined size={13} aria-hidden="true"/> VENTAS DEL PERIODO</span>
          <div className="pos-counter-metric-group">
            <div className="pos-counter-metric-item">
              <small>Total neto tras devoluciones</small>
              <strong className="tabular-num">{posSalesStatus==='ready'?formatMoney(posSalesSummary.totalAmount):'—'}</strong>
            </div>
            <div className="pos-counter-metric-separator" aria-hidden="true"/>
            <div className="pos-counter-metric-item">
              <small>Transacciones</small>
              <strong className="tabular-num">{posSalesStatus==='ready'?posSalesSummary.totalCount:'—'}</strong>
            </div>
            <div className="pos-counter-metric-separator" aria-hidden="true"/>
            <div className="pos-counter-metric-item">
              <small>Método común</small>
              <strong>{posSalesStatus==='ready'?posSalesSummary.commonMethod:'—'}</strong>
            </div>
          </div>
        </div>

        <div className="pos-counter-block pos-counter-shortcuts">
          <span className="pos-counter-block-label"><Route size={13} aria-hidden="true"/> ACCESOS RÁPIDOS</span>
          <nav className="pos-counter-links" aria-label="Enlaces operativos rápidos">
            <Link to="/operaciones/catalogo" className="pos-counter-quicklink" title="Abrir catálogo y tarifas">
              <ShoppingBag size={12} aria-hidden="true"/>
              <span>Catálogo <b>({data.catalog.length})</b></span>
            </Link>
            <Link to="/operaciones/inventario?tab=pos" className="pos-counter-quicklink" title="Vínculos POS y conteos físicos">
              <Boxes size={12} aria-hidden="true"/>
              <span>Inventario <b>({connectedStockCount})</b></span>
            </Link>
            <Link to="/operaciones/cotizador" className="pos-counter-quicklink" title="Cotizaciones aprobadas listas para cobrar">
              <FileText size={12} aria-hidden="true"/>
              <span>Cotizador <b>({acceptedQuotes.length})</b></span>
            </Link>
            <Link to="/operaciones/clientes" className="pos-counter-quicklink" title="Directorio de clientes">
              <Users size={12} aria-hidden="true"/>
              <span>Clientes <b>({data.customers?.length||0})</b></span>
            </Link>
          </nav>
        </div>
      </section>
      </POSCounterContextBar>
      {posCounterNextAction.kind==='resolve'&&posCounterNextAction.issue?.label&&(
        <div className="pos-readiness-banner" role="status" aria-live="polite">
          <span>{posCounterNextAction.issue.label}</span>
          <button
            type="button"
            className="button button-outline"
            onClick={()=>{
              const issue=posCounterNextAction.issue;
              if(!issue)return;
              chooseCheckoutStep(issue.stage);
              if(issue.focusId)focusCheckoutField(issue.focusId);
            }}
          >
            Ir al campo
          </button>
        </div>
      )}
      {posCounterNextAction.kind==='wait'&&posCounterNextAction.issue?.label&&(
        <div className="pos-readiness-banner is-checking" role="status" aria-live="polite">
          <span>{posCounterNextAction.issue.label}…</span>
        </div>
      )}

    {(() => {
      const cashierDetailsVisible = cashierBarOpen || showEditBaseModal || showCashMovementModal || showQuickCashOpen || Boolean(pendingCashMovement) || (cashMovementRecoveryMatches && cashMovementRecovery.status === 'error');
      const cashierStatusLabel = cashierSession.loading
        ? 'Verificando caja…'
        : cashierSession.session
          ? `Turno activo · ${new Date(cashierSession.session.opened_at).toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit'})}`
          : `Caja automática · ${branchName}`;
      return (
    <section className={`pos-cashier-card${cashierDetailsVisible?'':' is-collapsed'}`}>
      {cashierDetailsVisible ? <>
      <span className="pos-cashier-icon"><Users size={18}/></span>
      <span className="pos-cashier-copy">
        <small>CAJERO Y TURNO DE CAJA</small>
        <b>{user?.email||'Sesión autenticada'}</b>
        <span>{cashierSession.branch?.name||branchName} · la venta y los pagos en efectivo se registran en tu turno activo</span>
      </span>
      <div className="pos-cashier-actions">
        {cashMovementRecoveryMatches&&cashMovementRecovery.status==='error'&&<span className="inventory-status pending" title={cashMovementRecovery.error}>Hay una recuperación de caja que requiere revisión</span>}
        {cashMovementRecoveryMatches&&cashMovementRecovery.status==='loading'&&<span className="inventory-status pending">Revisando movimientos pendientes…</span>}
        {pendingCashMovement&&<span className="inventory-status pending">Movimiento pendiente · reintenta antes de registrar otro</span>}
        {cashierSession.loading?<span className="inventory-status pending">Verificando caja…</span>:cashierSession.session?<>
          <span className="inventory-status available">Turno activo · {new Date(cashierSession.session.opened_at).toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit'})}{Number.isFinite(Number(cashierSession.session.opening_cash))?` · Base ${formatMoney(Number(cashierSession.session.opening_cash))}`:''}</span>
          <button type="button" className="button button-outline pos-cashier-ctrl-btn" onClick={()=>{setNewBaseAmount(String(cashierSession.session.opening_cash||'0'));setShowEditBaseModal(true);}}><Pencil size={12}/> Editar base</button>
          <button type="button" className="button button-outline pos-cashier-ctrl-btn is-in" disabled={!cashMovementRecoveryReady||Boolean(pendingCashMovement)} onClick={()=>{setCashMovementDirection('in');setCashMovementAmount('');setCashMovementReason('');setShowCashMovementModal(true);}}><Plus size={12}/> + Entrada</button>
          <button type="button" className="button button-outline pos-cashier-ctrl-btn is-out" disabled={!cashMovementRecoveryReady||Boolean(pendingCashMovement)} onClick={()=>{setCashMovementDirection('out');setCashMovementAmount('');setCashMovementReason('');setShowCashMovementModal(true);}}><Minus size={12}/> - Retiro</button>
          <Link to="/operaciones/flujos?tab=cash" className="button button-outline">Arqueo / Cerrar <ArrowUpRight size={14}/></Link>
          {hasPermission('cash', 'view') && <Link to="/operaciones/cajas-abiertas" className="button button-outline">Cajas abiertas <ArrowUpRight size={14}/></Link>}
        </>:<>
          <span className="inventory-status available">Caja automática · se inicia sola al cobrar en {branchName}</span>
          <button type="button" className="button button-outline pos-quick-cash-trigger" onClick={()=>setShowQuickCashOpen((open)=>!open)}><Wallet size={14}/> {showQuickCashOpen?'Ocultar base':'Declarar base'}</button>
          <Link to="/operaciones/flujos?tab=cash" className="button button-outline">Flujos de caja <ArrowUpRight size={14}/></Link>
          {hasPermission('cash', 'view') && <Link to="/operaciones/cajas-abiertas" className="button button-outline">Cajas abiertas <ArrowUpRight size={14}/></Link>}
        </>}
        <button type="button" className="button button-outline pos-cashier-toggle-btn" aria-expanded="true" onClick={()=>setCashierBarOpen(false)}>Ocultar <ChevronUp size={14} aria-hidden="true"/></button>
      </div>
      </> : (
        <div className="pos-cashier-summary-line">
          <span className="pos-cashier-summary-info">
            <Wallet size={15} aria-hidden="true"/>
            <strong>Turno de caja</strong>
            <span className={`inventory-status ${cashierSession.loading?'pending':'available'}`}>{cashierStatusLabel}</span>
          </span>
          <button type="button" className="button button-outline pos-cashier-toggle-btn" aria-expanded="false" onClick={()=>setCashierBarOpen(true)}>
            Opciones de caja <ChevronDown size={14} aria-hidden="true"/>
          </button>
        </div>
      )}
      {showEditBaseModal&&cashierSession.session&&<form className="pos-quick-cash-drawer" onSubmit={handleUpdateBase}>
        <div>
          <span className="eyebrow">AJUSTAR BASE INICIAL</span>
          <b>Modificar fondo de apertura ({formatMoney(Number(cashierSession.session.opening_cash||0))})</b>
          <small>Corrige el efectivo inicial con el que empezó el turno de caja actual.</small>
        </div>
        <div className="pos-quick-cash-controls">
          <label className="pos-quick-cash-input">
            <span>Nueva base ($)</span>
            <input type="number" min="0" step="0.01" required value={newBaseAmount} onChange={(e)=>setNewBaseAmount(e.target.value)}/>
          </label>
          <button type="submit" className="button button-dark" disabled={savingBase}>{savingBase?'Guardando…':'Guardar base'}</button>
          <button type="button" className="button button-outline" onClick={()=>setShowEditBaseModal(false)}>Cancelar</button>
        </div>
      </form>}
      {showCashMovementModal&&(cashierSession.session||pendingCashMovement)&&<form className="pos-quick-cash-drawer is-movement" onSubmit={handleRecordCashMovement}>
        <div>
          <span className="eyebrow">{pendingCashMovement?'RESULTADO PENDIENTE · MISMA CLAVE':cashMovementDirection==='in'?'+ ENTRADA DE EFECTIVO':'− RETIRO DE EFECTIVO'}</span>
          <b>{pendingCashMovement?'Confirma el movimiento original de caja':cashMovementDirection==='in'?'Ingreso rápido a la gaveta de caja':'Salida o retiro de efectivo'}</b>
          <small>{pendingCashMovement?`Se reintentará en el turno original (${pendingCashMovement.sessionId.slice(0,8)}…). No cambies el importe ni el motivo.`:'Registra el importe y el motivo para cuadrar en el arqueo final.'}</small>
        </div>
        <div className="pos-quick-cash-controls">
          <div className="pos-mode-switch compact" role="group">
            <button type="button" className={cashMovementDirection==='in'?'active':''} disabled={Boolean(pendingCashMovement)} onClick={()=>setCashMovementDirection('in')}>+ Entrada</button>
            <button type="button" className={cashMovementDirection==='out'?'active':''} disabled={Boolean(pendingCashMovement)} onClick={()=>setCashMovementDirection('out')}>− Retiro</button>
          </div>
          <label className="pos-quick-cash-input">
            <span>Monto ($)</span>
            <input type="number" min="0.01" step="0.01" required placeholder="0.00" value={cashMovementAmount} readOnly={Boolean(pendingCashMovement)} onChange={(e)=>setCashMovementAmount(e.target.value)}/>
          </label>
          <label className="pos-quick-cash-input is-wide">
            <span>Motivo del movimiento *</span>
            <input type="text" required maxLength={500} placeholder="Ej.: Cambio de sencillo, pago de delivery, etc." value={cashMovementReason} readOnly={Boolean(pendingCashMovement)} onChange={(e)=>setCashMovementReason(e.target.value)}/>
          </label>
          <button type="submit" className="button button-dark" disabled={savingCashMovement||!cashMovementRecoveryReady}>{savingCashMovement?'Confirmando…':pendingCashMovement?'Reintentar el mismo movimiento':'Registrar movimiento'}</button>
          <button type="button" className="button button-outline" disabled={savingCashMovement||Boolean(pendingCashMovement)} onClick={()=>setShowCashMovementModal(false)}>Cancelar</button>
        </div>
      </form>}
      {showQuickCashOpen&&!cashierSession.session&&<div className="pos-quick-cash-drawer" role="region" aria-label="Apertura rápida de turno de caja">
        <div>
          <span className="eyebrow">APERTURA PERSONALIZADA EN {branchName.toUpperCase()}</span>
          <b>Habilita cobros en efectivo sin salir del POS</b>
          <small>Ingresa cualquier fondo inicial de sencillo en gaveta para iniciar tu turno.</small>
        </div>
        <div className="pos-quick-cash-controls">
          <div className="pos-quick-cash-presets" role="group" aria-label="Fondos iniciales sugeridos">
            {['0','20','50','100'].map((val)=><button key={val} type="button" className={`pos-denomination-pill${quickCashAmount===val?' is-active':''}`} onClick={()=>setQuickCashAmount(val)}>${val}</button>)}
          </div>
          <label className="pos-quick-cash-input">
            <span>Fondo inicial ($)</span>
            <input type="number" min="0" step="0.01" value={quickCashAmount} onChange={(e)=>setQuickCashAmount(e.target.value)}/>
          </label>
          <button type="button" className="button button-dark" disabled={openingQuickCash} onClick={()=>void openCashSessionFromPOS()}>{openingQuickCash?'Abriendo…':'Confirmar apertura'}</button>
        </div>
      </div>}
    </section>
      );
    })()}

    <div className="pos-grid">
      <form className="panel form-panel pos-checkout-form" onSubmit={save}>
        <div className="panel-heading"><div><span className="eyebrow">NUEVA ORDEN</span><h2>{checkoutStep==='order'?'Agrega los productos':checkoutStep==='details'?'Prepara el trabajo':'Revisa y cobra'}</h2><p className="pos-step-caption">Elige del catálogo o carga una cotización aprobada. Revisa el total y el cobro antes de confirmar.</p></div><ShoppingCart size={19}/></div>
        <POSCheckoutSteps active={checkoutStep} onChange={chooseCheckoutStep} itemCount={form.quoteId?currentQuoteLines.length:cart.length} requiresDetails={requiresWorkDetails}/>
        {pendingSaleRecoveryMode&&<UiNotice tone={pendingOperationChanged||pendingSaleSnapshotMissing?'warning':'info'} title={pendingSaleSnapshotMissing?'Pedido pendiente sin snapshot':'Operación protegida'} className={`pos-pending-sale-notice${pendingOperationChanged||pendingSaleSnapshotMissing?' is-changed':''}`}>
          <p>{pendingSaleSnapshotMissing?'No se recuperó el pedido de esta sesión. Conservé la clave de idempotencia y la asociación de adjuntos. Reconstruye y coteja cliente, artículos, cantidades, descuentos, pagos y datos del trabajo con la orden original. Reintentar debe usar esa misma clave; si no puedes verificar el pedido, no lo reenvíes.':'Si la respuesta anterior se interrumpió, puedes reintentar con esta misma clave y estos datos para evitar una venta duplicada.'}</p>
          {pendingSaleSnapshotMissing&&!pendingSaleSnapshotReviewed&&<button className="button button-outline" type="button" onClick={()=>setPendingSaleSnapshotReviewed(true)}>Reconstruí y revisé el pedido original</button>}
          {pendingSaleSnapshotMissing&&pendingSaleSnapshotReviewed&&<p role="status">Revisión marcada. El reintento conservará la clave original; el servidor rechazará si detecta que los datos financieros ya confirmados difieren.</p>}
          {pendingOperationChanged&&<button className="button button-outline" type="button" onClick={()=>window.location.reload()}>Restaurar datos originales</button>}
        </UiNotice>}
        <div className="pos-checkout-main" hidden={checkoutStep!=='order'}>
        <div className="pos-origin-branch-row">
          <label>
            <span>Origen de la venta</span>
            {(acceptedQuotes.length > 6 || quoteSearchQuery.trim().length > 0) && (
              <div className="pos-quote-search-inline">
                <Search size={13} aria-hidden="true"/>
                <input
                  type="search"
                  value={quoteSearchQuery}
                  onChange={(event) => setQuoteSearchQuery(event.target.value)}
                  placeholder="Buscar cotización por código o cliente…"
                  aria-label="Filtrar cotizaciones aprobadas"
                />
                {quoteSearchQuery && (
                  <button type="button" className="pos-quote-search-clear" aria-label="Limpiar filtro de cotizaciones" onClick={() => setQuoteSearchQuery('')}>
                    <X size={12}/>
                  </button>
                )}
              </div>
            )}
            {quoteSearchLoading&&<small className="pos-field-help" role="status">Buscando cotizaciones aprobadas…</small>}
            {quoteSearchError&&<small className="pos-field-help" role="alert">{quoteSearchError} Revisa que la búsqueda del servidor esté disponible.</small>}
            <select value={form.quoteId} onChange={(event)=>void handleQuoteSelection(event.target.value,event.currentTarget)}>
              <option value="">Venta manual: catálogo y carrito</option>
              {filteredAcceptedQuotes.map((quote)=><option key={quote.id} value={quote.id}>{quote.quote_code} · {quote.customer_name||'Cliente'} · {formatMoney(quote.selected_total)}</option>)}
              {form.quoteId && !filteredAcceptedQuotes.some((q) => q.id === form.quoteId) && quotePreview && (
                <option key={quotePreview.id} value={quotePreview.id}>{quotePreview.quote_code} · {quotePreview.customer_name||'Cliente'} · {formatMoney(quotePreview.selected_total)}</option>
              )}
            </select>
          </label>
          <label className="pos-payment-fields pos-branch-selector"><span>Sucursal</span><select value={form.branchCode} disabled={!checkoutBranches.length||Boolean(activeParkedOrderId)} onChange={(event)=>{setPosSalesPage(0);setPosDaySales([]);setForm((current)=>({...current,branchCode:event.target.value}));}}>{checkoutBranches.length?checkoutBranches.map((branch)=><option key={branch.id} value={branch.code}>{branch.name||branch.code}</option>):<option value="">Sin sucursal autorizada</option>}</select>{(activeParkedOrderId||!checkoutBranches.length)&&<small className="pos-field-help">{activeParkedOrderId?'La sucursal queda fija mientras editas una orden recuperada.':'No tienes permiso para ver sucursales en este modo.'}</small>}</label>
        </div>
        <POSCustomerPicker customers={data.customers||[]} remoteMatches={customerLookupActive&&canSearchCustomers&&!form.customerId&&customerSearch.results!==null&&!customerSearch.error?customerSearch.results:null} searchingCustomers={customerSearch.loading} searchError={customerSearch.error} onRetrySearch={()=>setCustomerSearchRequest((request)=>request+1)} canShowMore={Boolean(customerSearch.hasMore&&customerSearchLimit<20)} onShowMore={()=>setCustomerSearchLimit(20)} selectedCustomer={selectedCustomer} duplicateCustomer={duplicateCustomer} customerName={form.customer} onNewNameChange={(value)=>setForm((current)=>({...current,customer:value}))} query={customerQuery} onQueryChange={updateCustomerQuery} onSelect={choosePOSCustomer} phone={form.customerPhone} email={form.customerEmail} documentReference={form.customerDocumentReference} onContactChange={(field,value)=>setForm((current)=>({...current,[field==='phone'?'customerPhone':field==='email'?'customerEmail':'customerDocumentReference']:value}))} canViewSales={canViewCustomerHistory} historyLoading={customerHistory.loading} historyCount={customerHistory.count} historySummary={customerHistory.summary} recentPurchases={customerHistory.rows} onOpenPurchase={(purchase)=>setDetailTarget({kind:'sale',id:purchase.id,code:purchase.code})}/>
        <section className={`pos-work-order-box${workOrderSetupOpen?'':' is-collapsed'}`} aria-label="Orden de Trabajo General y división por áreas">
          <button
            type="button"
            className="pos-work-order-toggle"
            aria-expanded={workOrderSetupOpen}
            onClick={()=>setWorkOrderSetupOpen((open)=>!open)}
          >
            <span className="pos-work-order-toggle-copy">
              <strong>Orden de trabajo y áreas (opcional)</strong>
              {(workOrderShortName.trim()||selectedWorkAreas.length>0||fulfillment.installationRequired)&&(
                <small>{[workOrderShortName.trim(),selectedWorkAreas.length>0?selectedWorkAreaSummaryText:''].filter(Boolean).join(' · ')}</small>
              )}
            </span>
            {workOrderSetupOpen?<ChevronUp size={15} aria-hidden="true"/>:<ChevronDown size={15} aria-hidden="true"/>}
          </button>
          {workOrderSetupOpen&&<>
          <div className="pos-work-order-head">
            <div>
              <span className="eyebrow">ORDEN DE TRABAJO GENERAL</span>
              <h3>Nombre corto y sub-órdenes por área</h3>
              <p>Al dividir por áreas cada responsable recibe solo lo que le toca.</p>
            </div>
          </div>
          <label>Nombre corto descriptivo de la orden
            <input
              type="text"
              maxLength={120}
              value={workOrderShortName}
              onChange={(event)=>setWorkOrderShortName(event.target.value)}
              placeholder="Ej.: Rótulo luminoso Farmacia Cruz"
            />
          </label>
          <div className="pos-work-presets" role="group" aria-label="Plantillas rápidas de áreas">
            <button type="button" className="button button-outline" onClick={()=>{setSelectedWorkAreas(['print']);setFulfillment((c)=>({...c,installationRequired:false}));}}>Solo Impresión</button>
            <button type="button" className="button button-outline" onClick={()=>{setSelectedWorkAreas(['design','print']);setFulfillment((c)=>({...c,installationRequired:false}));}}>Diseño + Impresión</button>
            <button type="button" className="button button-outline" onClick={()=>{setSelectedWorkAreas(['design','print','structure','install']);setFulfillment((c)=>({...c,installationRequired:true}));}}>Rótulo completo (Diseño + Impresión + Estructura + Instalación)</button>
          </div>
          <details className="pos-work-area-disclosure">
            <summary>
              <span className="pos-work-area-summary-copy">
                <strong>Áreas de producción</strong>
                <small>{selectedWorkAreaSummaryText}</small>
              </span>
              <ChevronDown className="pos-work-area-chevron" size={16} aria-hidden="true"/>
            </summary>
            <div className="pos-work-area-grid" role="group" aria-label="Áreas de producción">
              {POS_WORK_AREA_OPTIONS.map((areaOpt)=>{
                const checked=selectedWorkAreas.includes(areaOpt.key);
                return (
                  <label key={areaOpt.key} className={'pos-work-area-chip'+(checked?' is-selected':'')}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event)=>{
                        const isOn=event.target.checked;
                        setSelectedWorkAreas((cur)=>isOn?[...new Set([...cur,areaOpt.key])]:cur.filter((k)=>k!==areaOpt.key));
                        if(areaOpt.key==='install'){
                          setFulfillment((cur)=>({...cur,installationRequired:isOn}));
                        }
                      }}
                    />
                    <span>{areaOpt.label} ({areaOpt.code})</span>
                  </label>
                );
              })}
            </div>
          </details>
          {selectedWorkAreas.includes('structure')&&(
            <div className="pos-work-subcard">
              <strong>Orden para Taller · Fabricación de estructura</strong>
              <div className="pos-work-subcard-grid">
                <label>Medidas de la estructura
                  <input type="text" value={structureSpecs.dimensions} onChange={(e)=>setStructureSpecs((c)=>({...c,dimensions:e.target.value}))} placeholder="Ej.: 3.00m × 1.20m × 0.15m"/>
                </label>
                <label>Tipo de estructura
                  <input type="text" value={structureSpecs.structureType} onChange={(e)=>setStructureSpecs((c)=>({...c,structureType:e.target.value}))} placeholder="Ej.: Caja luminosa LED / Tubo cuadrado 1x1"/>
                </label>
                <label>Materiales / perfiles
                  <input type="text" value={structureSpecs.materials} onChange={(e)=>setStructureSpecs((c)=>({...c,materials:e.target.value}))} placeholder="Ej.: Galvanizado, ACM, acrílico opal, fuentes 12V"/>
                </label>
                <label>Indicaciones técnicas para taller
                  <input type="text" value={structureSpecs.notes} onChange={(e)=>setStructureSpecs((c)=>({...c,notes:e.target.value}))} placeholder="Ej.: Anclajes laterales a pared de hormigón"/>
                </label>
              </div>
            </div>
          )}
          {(selectedWorkAreas.includes('install')||fulfillment.installationRequired)&&(
            <div className="pos-work-subcard">
              <strong>Orden de Instalación en sitio</strong>
              <div className="pos-work-subcard-grid">
                {selectedCustomerSavedLocation&&<button type="button" className="button button-outline" onClick={applyCustomerSavedLocation}>Usar ubicación del cliente</button>}
                <label>Ubicación / Dirección exacta *
                  <input type="text" value={fulfillment.installationAddress} onChange={(e)=>setFulfillment((c)=>({...c,installationAddress:e.target.value}))} placeholder="Dirección y referencia visible"/>
                </label>
                <label>Enlace Google Maps (opcional)
                  <input type="text" inputMode="url" value={mapLink} onChange={(e)=>{setMapLink(e.target.value);const pt=coordinatesFromMapLink(e.target.value);if(pt)setFulfillment((c)=>({...c,...pt}));}} placeholder="maps.app.goo.gl/…"/>
                </label>
              </div>
              {(fulfillment.installationAddress||mapLink||(fulfillment.latitude&&fulfillment.longitude))&&(
                <Suspense fallback={<p className="pos-field-help">Cargando mapa…</p>}>
                  <GoogleMapsPreview url={mapLink} address={fulfillment.installationAddress} coordinates={fulfillment.latitude&&fulfillment.longitude?`${fulfillment.latitude},${fulfillment.longitude}`:''}/>
                </Suspense>
              )}
              <label>Altura, escalera/andamio, horario o notas de instalación
                <input type="text" value={installNotes} onChange={(e)=>setInstallNotes(e.target.value)} placeholder="Ej.: Segundo piso, llevar andamio, instalar 08:30 AM"/>
              </label>
            </div>
          )}
          </>}
        </section>
        {form.quoteId?<div className="pos-quote-total"><span>Total aprobado en cotización</span><strong>{formatMoney(form.total)}</strong><small>El total se conserva igual al aprobado.</small></div>:<>
          <section className="pos-cart-builder" aria-label="Agregar artículos">
            <div className="pos-cart-builder-heading"><span className="eyebrow">CATÁLOGO Y CONCEPTOS CONECTADOS</span><span>Precios en USD · {requiresInvoice?`Con factura (+IVA ${configuredTaxRate}%)`:'Sin factura (sin IVA)'}</span></div>
            <div className="pos-entry-kind" role="group" aria-label="Tipo de artículo que deseas añadir">
              <button type="button" title="Añadir producto del catálogo" className={cartEntryType==='catalog'?'is-active':''} aria-pressed={cartEntryType==='catalog'} onClick={()=>{setCartEntryType('catalog');setCartProductId('');setCartUnitPrice('');setCartCustomUnitPrice('');}}><Package size={14}/> Catálogo</button>
              <button type="button" title="Añadir concepto libre por unidad" className={cartEntryType==='custom-quantity'?'is-active':''} aria-pressed={cartEntryType==='custom-quantity'} onClick={()=>{setCartEntryType('custom-quantity');setCartMode('quantity');setCartProductId('');setCartUnitPrice('');setCartCustomUnitPrice('');}}><Plus size={14}/> Libre (unid.)</button>
              <button type="button" title="Añadir concepto libre por medidas (m²)" className={cartEntryType==='custom-area'?'is-active':''} aria-pressed={cartEntryType==='custom-area'} onClick={()=>{setCartEntryType('custom-area');setCartMode('area');setCartProductId('');setCartUnitPrice('');setCartCustomUnitPrice('');}}><Ruler size={14}/> Libre (m²)</button>
              <button type="button" title="Estudio de etiquetas y planchas" className={showLabelStudio?'is-active':''} onClick={()=>setShowLabelStudio(true)}><Tag size={14}/> Etiquetas</button>
            </div>
            {cartEntryType!=='catalog'&&<p className="pos-entry-kind-note">Concepto manual · no descuenta inventario · precio confirmado por el asesor.</p>}
            {cartEntryType==='catalog'&&<>
            <div className="pos-mode-switch pos-catalog-contexts" role="group" aria-label="Tipo de artículo y forma de cálculo">
              <button type="button" className={catalogSearchAll?'active':''} aria-pressed={catalogSearchAll}
                onClick={()=>changeCatalogContext('all')}>Todo ({data.catalog.length})</button>
              {catalogContexts.map(({kind,mode,label},index)=>{
                const selected=!catalogSearchAll&&catalogKind===kind&&cartMode===mode;
                if(!catalogContextCounts[index]&&!selected) return null;
                return <button key={`${kind}:${mode}`} type="button" className={selected?'active':''}
                  aria-pressed={selected}
                  onClick={()=>changeCatalogContext(kind,mode)}>{label} ({catalogContextCounts[index]})</button>;
              })}
            </div>
            <Suspense fallback={null}><POSFastSellAssist
              selectedProductName={selectedCartProduct?.name || ''}
              isCorporateCustomer={Boolean(selectedCustomerSnapshot?.is_corporate || selectedCustomerSnapshot?.isCorporate || (Array.isArray(selectedCustomerSnapshot?.tags) && selectedCustomerSnapshot.tags.includes('corporativo')))}
              poNumber={poNumber}
              paymentTerms={poPaymentTerms}
              onPoChange={(patch) => {
                if (patch.poNumber !== undefined) setPoNumber(patch.poNumber);
                if (patch.paymentTerms !== undefined) setPoPaymentTerms(patch.paymentTerms);
              }}
              onApplyWhatsAppDraft={(draft) => {
                if (draft.productKeyword) setCartSearch(draft.productKeyword);
                if (draft.quantity > 0) setCartQuantity(String(draft.quantity));
                if (draft.widthCm) setCartWidthCm(String(draft.widthCm));
                if (draft.heightCm) setCartHeightCm(String(draft.heightCm));
                flash(`Borrador cargado: ${draft.quantity} × ${draft.productKeyword || 'producto'}${draft.widthCm && draft.heightCm ? ` (${draft.widthCm}×${draft.heightCm} cm)` : ''}. Revisa y confirma.`);
              }}
              onSearchAccessory={(q) => setCartSearch(q)}
            /></Suspense>
            <POSProductSearch
              rateFilter={rateFilter} onRateChange={setRateFilter}
              contextKey={catalogSearchAll ? 'all' : catalogKind + ':' + cartMode}
              inputRef={productSearchInputRef}
              products={searchCatalog} indexProducts={data.catalog} query={cartSearch} onQueryChange={setCartSearch}
              onChoose={onSearchChoose} onEnter={onSearchEnter} selectedId={cartProductId}
              disabled={!selectedBranchId} family={cartFamily} onFamilyChange={setCartFamily}
              families={cartFamilies} codesByProduct={skuCodesByProduct}
              stockByProduct={stockByProduct}
              stockMetaByProduct={stockMetaByProduct}
              renderImage={renderPOSProductImage}
              favoriteIds={favoriteIds} onToggleFavorite={toggleFavorite}
              onQuickAdd={catalogKind==='product'&&cartMode==='quantity'?onSearchQuickAdd:undefined}
              emptyStateTitle={catalogSearchAll?'Aún no hay artículos o servicios disponibles':catalogKind==='service'?'Aún no hay servicios disponibles para vender':'No hay artículos en esta modalidad'}
              emptyStateDescription={catalogSearchAll?'Pide a administración que complete el catálogo.':catalogKind==='service'?'Publica un servicio con al menos un paquete y una tarifa confirmada para habilitarlo aquí.':'Pide a administración que complete el catálogo.'}
              emptyStateAction={searchEmptyAction}
              resultNoun={catalogSearchAll||cartSearch.trim()?'artículo':catalogKind==='service'?'servicio':'producto'} showInventoryFilters={catalogSearchAll||Boolean(cartSearch.trim())||catalogKind==='product'}
            />
            {favoriteStorageStatus==='local'&&<small className="pos-favorite-storage-note">No se pudieron sincronizar con tu cuenta; tus favoritos siguen guardados en este navegador.</small>}
            </>}
            {cartEntryType==='custom-quantity'&&<div className="pos-custom-quantity-box">
              <label>Concepto o producto personalizado<input value={cartItemName} onChange={(event)=>setCartItemName(event.target.value)} placeholder="Ej.: instalación, diseño especial, servicio…" maxLength={160}/></label>
              <label>Unidad de medida<input value={cartCustomUnit} onChange={(event)=>setCartCustomUnit(event.target.value)} placeholder="unidad, servicio, rollo, metro…" maxLength={40}/></label>
            </div>}
            {cartEntryType==='custom-area'&&<div className="pos-custom-area-box">
              <label><span>Concepto libre por m²</span><input value={cartItemName} onChange={(event)=>setCartItemName(event.target.value)} placeholder="Ej.: Lona banner medida especial, Rotulación libre"/></label>
              <POSMeasurementControls widthValue={cartWidthCm} heightValue={cartHeightCm} quantityValue={cartQuantity} widthCm={cartWidthNumber} heightCm={cartHeightNumber} quantity={cartQuantityNumber} onWidthChange={setCartWidthCm} onHeightChange={setCartHeightCm} onQuantityChange={setCartQuantity}/>
              <label><span>Precio acordado por m² ($)</span><div className="money-input"><span>$</span><input type="number" min="0.01" step="0.01" value={cartUnitPrice} onChange={(event)=>setCartUnitPrice(event.target.value)} placeholder="Ej.: 12.00"/></div></label>
              {cartAreaPerPiece>0&&Number(cartUnitPrice)>0&&<div className="pos-calculation-total"><span>{cartAreaPerPiece.toFixed(4)} m² c/u × {cartQuantityNumber} · {(cartAreaPerPiece*cartQuantityNumber).toFixed(4)} m² en total</span><strong>{formatMoney((cartAreaPerPiece*cartQuantityNumber)*Number(cartUnitPrice)+cartFinishingEstimate.total)}</strong></div>}
            </div>}
            {selectedCartProduct&&<div className="pos-selected-product">
              <POSProductVisual src={selectedCartProduct.image} alt={selectedCartProduct.name} className="pos-selected-image" iconSize={18}/>
              <span>
                <b>{selectedCartProduct.name}</b>
                <small>{selectedCartProduct.sku||selectedCartProduct.id} · {selectedCartProduct.family} · {selectedCartProduct.unit||'unidad'}{cartPriceAvailable?' · tarifa lista para venta':' · tarifa pendiente de configurar'}{selectedCatalogLink?.location_code?` · Ubicación: ${selectedCatalogLink.location_code}`:''}</small>
                <small className={`pos-selected-stock-line is-${stockMetaByProduct[selectedCartProduct.id]?.tone||'unlinked'}`}>
                  {!selectedCartVariantLinks.length?'Sin vínculo: esta venta no descontará inventario.':selectedCartVariantLinks.length>1&&!selectedCatalogLink?'Selecciona una talla, color o variante para ver su existencia.':!selectedLinkedStock||selectedLinkedStock.sourceStatus?'Variante vinculada; falta conteo físico para confirmar disponibilidad.':`Disponible en ${branchName}: ${selectedAvailableStock} ${selectedLinkedStock.unit}.`}
                  {(!selectedCartVariantLinks.length||!selectedLinkedStock||selectedLinkedStock.sourceStatus)&&<> · <Link to="/operaciones/inventario?tab=pos" className="pos-inline-inv-link">Configurar en Inventario</Link></>}
                </small>
              </span>
              <AdvisorProductFavoriteButton favorite={favoriteIds.has(selectedCartProduct.id)} onToggle={()=>toggleFavorite(selectedCartProduct.id)}/>
              <button className="icon-button" type="button" aria-label="Quitar artículo seleccionado" onClick={()=>{setCartProductId('');setCartVariantId('');setCartUnitPrice('');setCartCustomUnitPrice('');}}><X size={14}/></button>
            </div>}
            {selectedCartProduct&&selectedCartVariantLinks.length>1&&<label className="pos-inventory-variant-select" style={{display:'grid',gap:'.35rem',minWidth:0,maxWidth:'100%'}}>Variante física · talla, color u opción registrada
              <select style={{width:'100%',minWidth:0,maxWidth:'100%'}} value={effectiveCartVariantId} onChange={(event)=>setCartVariantId(event.target.value)}>
                <option value="">Selecciona una variante</option>
                {selectedCartVariantLinks.map((link)=>{const option=getPOSLinkedVariantLabel(link,commercialInventory);return <option key={link.inventory_variant_id} value={link.inventory_variant_id}>{option.optionLabel}</option>;})}
              </select>
              <small>La venta descontará exactamente la variante elegida.</small>
            </label>}
            {catalogKind==='service'&&selectedCartProduct?.customOptions?.service&&<div className="pos-entry-kind-note"><b>{selectedCartProduct.customOptions.service.brief||'Confirma el brief con el cliente.'}</b>{selectedCartProduct.customOptions.service.conditions&&<span> Condiciones: {selectedCartProduct.customOptions.service.conditions}</span>}{selectedCartProduct.customOptions.service.deliverables&&<span> Entregables: {selectedCartProduct.customOptions.service.deliverables}</span>}</div>}
            {catalogKind==='service'&&selectedCartProduct?.customOptions?.service?.type==='logo'&&selectedCartProduct.customOptions.service.changeFee!=null&&<label className="pos-service-change-count">Cambios adicionales de logo · ${Number(selectedCartProduct.customOptions.service.changeFee).toFixed(2)} c/u<input type="number" min="0" max="100" step="1" value={logoChangeCount} onChange={(event)=>setLogoChangeCount(event.target.value)}/><small>Se añade una línea de venta por cada cambio indicado.</small></label>}
            {cartMode==='area'&&selectedCartProduct&&<POSMeasurementControls widthValue={cartWidthCm} heightValue={cartHeightCm} quantityValue={cartQuantity} widthCm={cartWidthNumber} heightCm={cartHeightNumber} quantity={cartQuantityNumber} onWidthChange={setCartWidthCm} onHeightChange={setCartHeightCm} onQuantityChange={setCartQuantity}/>}
            {(cartMode==='quantity'||cartEntryType==='custom-quantity')&&<div className="pos-cart-inputs">
              <div className="pos-qty-control-group">
                <label htmlFor="pos-cart-quantity">Cantidad</label>
                <div className="pos-qty-stepper-row">
                  <button type="button" className="pos-qty-step-btn" aria-label="Reducir cantidad" onClick={()=>setCartQuantity(String(Math.max(1,(Number(cartQuantity)||1)-1)))}><Minus size={14}/></button>
                  <input id="pos-cart-quantity" type="number" min="1" step="1" value={cartQuantity} onChange={(event)=>setCartQuantity(event.target.value)}/>
                  <button type="button" className="pos-qty-step-btn" aria-label="Aumentar cantidad" onClick={()=>setCartQuantity(String(Math.max(1,(Number(cartQuantity)||0)+1)))}><Plus size={14}/></button>
                </div>
                <div className="pos-qty-presets" role="group" aria-label="Cantidades rápidas">
                  {[1,2,5,10,25,50,100].map((preset)=><button key={preset} type="button" className={`pos-qty-preset${Number(cartQuantity)===preset?' is-active':''}`} onClick={()=>setCartQuantity(String(preset))}>×{preset}</button>)}
                </div>
              </div>
              {cartEntryType==='custom-quantity'&&<label>Precio acordado por {cartCustomUnit.trim()||'unidad'}<div className="money-input"><span>$</span><input type="number" min="0.01" step="0.01" value={cartUnitPrice} onChange={(event)=>setCartUnitPrice(event.target.value)} placeholder="0,00"/></div></label>}
            </div>}
            {cartEntryType==='custom-quantity'&&cartQuantityNumber>0&&Number(cartUnitPrice)>0&&<div className="pos-calculation-total"><span>{cartQuantityNumber} {cartQuantityNumber===1?(cartCustomUnit.trim()||'unidad'):pluralizePOSUnit(cartCustomUnit.trim()||'unidad')} · precio acordado por unidad</span><strong>{formatMoney(cartQuantityNumber*Number(cartUnitPrice)+cartFinishingEstimate.total)}</strong></div>}
            {selectedCartProduct?.customOptions?.neckline_options?.length>0&&<label className="pos-inventory-variant-select">Tipo de cuello<select value={cartNeckline} onChange={(event)=>setCartNeckline(event.target.value)} required><option value="">Selecciona el tipo de cuello</option>{selectedCartProduct.customOptions.neckline_options.map((neck:string)=><option key={neck} value={neck}>{neck}</option>)}</select><small>Ambas opciones usan la misma tarifa de talla y cantidad.</small></label>}
            {selectedCartProduct&&<div className="pos-agreed-price-wrap">
              <label><span>Precio acordado ($) · <small>Opcional: sobrescribe PVP unitario/m²</small></span><div className="money-input"><span>$</span><input type="number" min="0.01" step="0.01" value={cartCustomUnitPrice} onChange={(event)=>setCartCustomUnitPrice(event.target.value)} placeholder={cartCalculation?cartCalculation.unitPrice.toFixed(2):'0.00'}/></div></label>
              {hasCustomAgreedPrice&&<button type="button" className="button button-outline pos-reset-agreed-btn" onClick={()=>setCartCustomUnitPrice('')}>Usar catálogo</button>}
            </div>}
            {selectedCartProduct&&<>{selectedCartProduct.optionPrices?.length>0&&<label>{volumePricing?'Talla u opción de producción':catalogKind==='service'?'Paquete de servicio':'Material / acabado'}<select value={cartOptionChoice} onChange={(event)=>setCartOptionChoice(event.target.value)}><option value="">{volumePricing?'Selecciona una opción':catalogKind==='service'?'Selecciona un paquete':'Tarifa base'}</option>{selectedCartProduct.optionPrices.filter((option)=>catalogKind!=='service'||option.label!=='Cambio adicional').map(option=><option key={option.label} value={option.label}>{option.label}{!volumePricing&&` · ${formatMoney(option.price)}${catalogKind==='service'?' / unidad':''}`}</option>)}</select></label>}<QuotePriceComparison product={selectedCartProduct} basis={cartPricingBasis} selectedTier={cartPriceTier} onSelect={setCartPriceTier} optionChoice={cartOptionChoice}/ >{cartMode==='area'&&invalidMeasurementStockLink&&<p className="pos-calculation-warning">Este artículo descuenta inventario medido en “{measurementStockUnit}”. Asigna una existencia en m² antes de venderlo para evitar un descuento incorrecto.</p>}</>}
            {volumePricing&&<>
              <QuantityPriceTable product={selectedCartProduct} quantity={cartQuantityNumber}/>
              {Number.isSafeInteger(cartQuantityNumber)&&cartQuantityNumber>0&&!activeVolumeTier&&!hasCustomAgreedPrice&&
                <p className="pos-calculation-warning" role="status">No hay tarifa para esa cantidad. Ingresa un precio acordado para continuar.</p>}
              {cartPriceAvailable&&cartCalculation&&<p className="pos-entry-kind-note" aria-live="polite">{formatMoney(cartCalculation.baseUnitPrice)} por unidad</p>}
            </>}
            {(selectedCartProduct||cartEntryType==='custom-area'||cartEntryType==='custom-quantity')&&<CommercialFinishingControls value={cartFinishing} onChange={setCartFinishing} quantity={cartQuantityNumber} prices={data.calculatorSettings||{}} allowEyelets={cartMode==='area'&&(cartEntryType!=='catalog'||selectedCartProduct?.customOptions?.allow_eyelets!==false)} allowDesign={selectedCartProduct?.customOptions?.allow_design!==false} idPrefix="pos-cart-finishing"/>}
            {selectedCartProduct&&cartCalculation&&<POSPriceExplanation
              product={selectedCartProduct}
              mode={cartMode}
              quantity={cartQuantityNumber}
              widthCm={cartWidthNumber}
              heightCm={cartHeightNumber}
              tier={cartPriceTier}
              optionChoice={cartOptionChoice}
              unitPrice={cartCalculation.baseUnitPrice}
              billedQuantity={cartCalculation.billedQuantity}
              unit={cartCalculation.unit}
              customUnitPriceApplied={hasCustomAgreedPrice}
            />}
            <POSWorkTemplatesBar
              templates={workTemplates}
              canSaveCurrent={Boolean(selectedCartProduct)}
              onSaveCurrent={handleSaveCurrentTemplate}
              onApplyTemplate={handleApplyWorkTemplate}
              onDeleteTemplate={handleDeleteWorkTemplate}
            />
            {cartMode==='area'&&cartWidthNumber>0&&cartHeightNumber>0&&(
              <Suspense fallback={null}><POSRollYieldCard
                pieceWidthCm={cartWidthNumber}
                pieceHeightCm={cartHeightNumber}
                quantity={Math.max(1,Math.round(cartQuantityNumber||1))}
              /></Suspense>
            )}
            {selectedCartProduct&&(
              <Suspense fallback={null}><POSQuoteScenarioCompare
                product={selectedCartProduct}
                mode={cartMode}
                baseQuantity={Math.max(1,Math.round(cartQuantityNumber||1))}
                baseWidthCm={cartMode==='area'?cartWidthNumber:undefined}
                baseHeightCm={cartMode==='area'?cartHeightNumber:undefined}
                tier={cartPriceTier}
                optionChoice={cartOptionChoice}
                lockedAcceptedQuote={Boolean(form.quoteId)}
                onApplyScenario={(scenario)=>{setCartQuantity(String(scenario.quantity));flash(`Cantidad actualizada a ${scenario.quantity} desde el comparador.`);}}
              /></Suspense>
            )}
            {selectedCartProduct&&cartCalculation&&<div className="pos-calculation-total"><span>{cartMode==='area'?`${cartAreaPerPiece.toFixed(4)} m² por pieza × ${cartQuantityNumber} · ${cartCalculation.billedQuantity.toFixed(4)} m² en total`:`${cartQuantityNumber} ${selectedCartProduct.unit||'unidades'} · tarifa por ${selectedCartProduct.unit||'unidad'}`}</span><strong>{formatMoney(cartCalculation.total+cartFinishingEstimate.total)}</strong></div>}
            <div className="pos-builder-action-row">
              <button className="button button-outline pos-add-item" type="button" onClick={addCartLine} disabled={Boolean(selectedCartProduct&&!cartPriceAvailable)||Boolean(invalidMeasurementStockLink)}><Plus size={15}/> Agregar al carrito</button>
              {selectedCartProduct&&cartCalculation&&<button className="button button-outline" type="button" onClick={()=>void copyQuickProductWhatsApp()} title="Copiar cálculo rápido para WhatsApp sin agregar al carrito"><Copy size={14}/> WhatsApp rápido</button>}
            </div>
           </section>
         </>}
         <div className="pos-step-actions">
           <button className="button button-outline pos-express-cash-btn" type="button" onClick={()=>void handleExpressCashCheckout()}><Wallet size={15}/> Cobro exprés efectivo</button>
           <button className="button button-outline" type="button" onClick={()=>setIsExecutivePreviewOpen(true)} disabled={!hasPreviewItems}><FileText size={15}/> Ver documento</button>
           <button className="button button-dark" type="button" onClick={advanceFromOrder}>{requiresWorkDetails?'Continuar con detalles':'Revisar y cobrar'} <ChevronRight size={15}/></button>
         </div>
        </div>
        {checkoutStep==='details'&&<section className="pos-checkout-details" aria-label="Detalles del trabajo">
          <div className="pos-stage-heading"><span className="eyebrow">ETAPA 2 DE 3</span><h3>Detalles del trabajo</h3><p>Completa producción, entrega y referencias cuando el pedido las necesite.</p></div>
          <POSMaterialUsage lines={saleMaterialLines} recipes={materialRecipes} inventory={commercialInventory} branchId={selectedBranchId} values={materialRequestsByLine} status={materialRecipesStatus} onChange={updateMaterialRequest} onRetry={()=>setMaterialRecipesReload((value)=>value+1)}/>
        <POSProductionDetails lines={productionLines} values={productionByLine} routeByProduct={recommendedWorkflowByProduct} routeSourceByProduct={workflowSourceByProduct} templates={workflowTemplates} routeStatus={workflowRouteStatus} onChange={(lineKey,value)=>setProductionByLine((current)=>({...current,[lineKey]:value}))}/>
        <section className="pos-fulfillment-fields" aria-labelledby="pos-fulfillment-title">
          <div className="pos-fulfillment-top-row">
            <div>
              <span className="eyebrow">ENTREGA Y PRODUCCIÓN</span>
              <h3 id="pos-fulfillment-title">Fechas y ubicación</h3>
            </div>
            <div className="pos-install-segmented" role="group" aria-label="Tipo de entrega">
              <button
                type="button"
                className={!fulfillment.installationRequired ? 'is-active' : ''}
                aria-pressed={!fulfillment.installationRequired}
                onClick={() => {
                  setFulfillment((current) => ({ ...current, installationRequired: false }));
                  setSelectedWorkAreas((current) => current.filter((area) => area !== 'install'));
                  setShowFreeMapInline(false);
                }}
              >
                Retiro / entrega
              </button>
              <button
                type="button"
                className={fulfillment.installationRequired ? 'is-active is-install' : ''}
                aria-pressed={fulfillment.installationRequired}
                onClick={() => {
                  setFulfillment((current) => ({ ...current, installationRequired: true }));
                  setSelectedWorkAreas((current) => [...new Set([...current, 'install'])]);
                }}
              >
                Requiere instalación
              </button>
            </div>
          </div>
          <div className="pos-fulfillment-dates-row">
            <label>Fecha de entrega<input type="datetime-local" value={fulfillment.deliveryAt} onChange={(event)=>setFulfillment({...fulfillment,deliveryAt:event.target.value})}/></label>
            {fulfillment.installationRequired ? <>
              <label>Horario de llegada<select value={fulfillment.visitMode} onChange={e=>setFulfillment({...fulfillment,visitMode:e.target.value,arrivalEnd:''})}>
                <option value="fixed">Hora fija</option><option value="window">Franja horaria</option><option value="flexible">Fecha flexible</option>
              </select></label>
              <label>{fulfillment.visitMode==='fixed'?'Instalación estimada':'Llegada desde'}<input type="datetime-local" value={fulfillment.installationAt} onChange={e=>setFulfillment({...fulfillment,installationAt:e.target.value})}/></label>
              {fulfillment.visitMode!=='fixed' && <label>Llegada hasta<input type="datetime-local" min={fulfillment.installationAt} value={fulfillment.arrivalEnd} onChange={e=>setFulfillment({...fulfillment,arrivalEnd:e.target.value})}/></label>}
              <label>Terminar antes de (opcional)<input type="datetime-local" min={fulfillment.installationAt} value={fulfillment.finishBy} onChange={e=>setFulfillment({...fulfillment,finishBy:e.target.value})}/></label>
            </> : <label>Modalidad<select value={fulfillment.deliveryMethod} onChange={e=>setFulfillment({...fulfillment,deliveryMethod:e.target.value})}>
              <option value="">Por clasificar</option><option value="pickup">Retiro en local</option><option value="delivery">Entrega a domicilio</option>
            </select></label>}
          </div>
          {fulfillment.installationRequired&&<>
            <label>Ubicación de instalación<input value={fulfillment.installationAddress} onChange={(event)=>setFulfillment({...fulfillment,installationAddress:event.target.value})} placeholder="Dirección o referencia"/></label>
            <div className="pos-location-tools">
              {selectedCustomerSavedLocation&&(
                <button
                  type="button"
                  className="button button-outline"
                  onClick={applyCustomerSavedLocation}
                >
                  Usar ubicación del cliente
                </button>
              )}
              <button type="button" className={`button ${showFreeMapInline?'button-dark':'button-outline'}`} onClick={()=>setShowFreeMapInline((open)=>!open)}>
                {showFreeMapInline?'Ocultar mapa libre':'Mapa libre (pin)'}
              </button>
              <button type="button" className="button button-outline" onClick={()=>setShowLocationPicker(true)}>Enlace Google Maps</button>
              {fulfillment.latitude&&fulfillment.longitude&&<span className="pos-pin-badge tabular-num">Pin: {fulfillment.latitude}, {fulfillment.longitude}</span>}
            </div>
            {showFreeMapInline&&(
              <Suspense fallback={<p className="pos-field-help">Cargando mapa libre…</p>}>
                <FreeMapPinPicker
                  latitude={fulfillment.latitude}
                  longitude={fulfillment.longitude}
                  onPick={(value)=>{
                    setFulfillment((current)=>({...current,latitude:value.latitude,longitude:value.longitude}));
                    setMapLink(value.mapsUrl);
                  }}
                />
              </Suspense>
            )}
            {!showFreeMapInline&&(fulfillment.latitude&&fulfillment.longitude||mapLink)&&(
              <Suspense fallback={null}><GoogleMapsPreview url={mapLink} address={fulfillment.installationAddress} coordinates={fulfillment.latitude&&fulfillment.longitude?`${fulfillment.latitude},${fulfillment.longitude}`:""}/></Suspense>
            )}
            <div className="pos-fulfillment-bottom-options">
              <div className="pos-cart-inputs">
                <label>Latitud<input inputMode="decimal" value={fulfillment.latitude} onChange={(event)=>setFulfillment({...fulfillment,latitude:event.target.value})} placeholder="-2.134000"/></label>
                <label>Longitud<input inputMode="decimal" value={fulfillment.longitude} onChange={(event)=>setFulfillment({...fulfillment,longitude:event.target.value})} placeholder="-79.594100"/></label>
              </div>
              {(form.customerId||form.customer.trim())&&(
                <label className="pos-save-location-check">
                  <input type="checkbox" checked={saveLocationToCustomer} onChange={(e)=>setSaveLocationToCustomer(e.target.checked)}/>
                  <span>Guardar esta ubicación en la ficha del cliente</span>
                </label>
              )}
            </div>
          </>}
          {invoiceBillingMissing&&(
            <div className="pos-invoice-missing-notice" role="status">
              <span>Para emitir factura completa nombre, cédula/RUC y teléfono del cliente.</span>
              <button type="button" className="button button-outline" onClick={()=>setCheckoutStep('order')}>Ir a datos del cliente</button>
            </div>
          )}
        </section>{showLocationPicker&&<div className="pos-map-backdrop" role="presentation" onMouseDown={(event)=>{if(event.target===event.currentTarget)setShowLocationPicker(false);}}><section className="pos-map-dialog" role="dialog" aria-modal="true" aria-labelledby="pos-map-title"><div className="panel-heading"><div><span className="eyebrow">UBICACIÓN DEL PEDIDO</span><h2 id="pos-map-title">Selecciona el lugar</h2></div><button className="icon-button" type="button" aria-label="Cerrar mapa" onClick={()=>setShowLocationPicker(false)}><X size={17}/></button></div><p>Abre Google Maps para buscar el sitio o colocar un pin. Puedes pegar el enlace compartido tal como lo copiaste, sin escribir https://.</p><label>Dirección o referencia<input value={fulfillment.installationAddress} onChange={(event)=>setFulfillment({...fulfillment,installationAddress:event.target.value})} placeholder="Busca la dirección o el sitio"/></label><label>Enlace compartido de Google Maps<input type="text" inputMode="url" autoCapitalize="off" autoCorrect="off" value={mapLink} onChange={(event)=>{setMapLink(event.target.value);const point=coordinatesFromMapLink(event.target.value);if(point)setFulfillment(current=>({...current,...point}));}} placeholder="maps.app.goo.gl/… o google.com/maps/…"/></label><Suspense fallback={null}><GoogleMapsPreview url={mapLink} address={fulfillment.installationAddress} coordinates={fulfillment.latitude&&fulfillment.longitude?`${fulfillment.latitude},${fulfillment.longitude}`:""}/></Suspense><div className="pos-map-coordinates"><label>Latitud<input inputMode="decimal" value={fulfillment.latitude} onChange={(event)=>setFulfillment({...fulfillment,latitude:event.target.value})}/></label><label>Longitud<input inputMode="decimal" value={fulfillment.longitude} onChange={(event)=>setFulfillment({...fulfillment,longitude:event.target.value})}/></label></div><div className="pos-submit-actions"><a className="button button-outline" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fulfillment.latitude&&fulfillment.longitude?`${fulfillment.latitude},${fulfillment.longitude}`:fulfillment.installationAddress||'Milagro, Ecuador')}`} target="_blank" rel="noreferrer">Abrir Google Maps</a><button className="button button-dark" type="button" onClick={()=>setShowLocationPicker(false)}>Guardar ubicación</button></div></section></div>}
        <label>Notas internas<textarea rows={2} value={form.description} onChange={(event)=>setForm({...form,description:event.target.value})} placeholder="Detalles acordados para esta orden"/></label><section className="panel"><div className="panel-heading"><div><span className="eyebrow">BRIEF DEL TRABAJO</span><h3>Descripción e indicaciones</h3></div></div><POSBriefEditor value={clientBriefHtml} onChange={setClientBriefHtml}/></section>{form.quoteId&&<CommercialAssetsGallery kind="quote" documentId={form.quoteId}/>}{saleAssetsRecoveryNotice&&<UiNotice tone={saleAssetsRecoveryStatus==='error'?'warning':'info'} title={saleAssetsRecoveryStatus==='error'?'Adjuntos conservados localmente':'Adjuntos recuperados'}><p>{saleAssetsRecoveryNotice}</p></UiNotice>}<div id="pos-assets-section" className={`pos-artwork-preflight-badge${artworkPreflightSummary.readyForProduction?' is-ready':' is-pending'}`} role="status"><strong>{artworkPreflightSummary.revisionLabel}</strong><span>{artworkPreflightSummary.latestFileName||artworkPreflightSummary.nextStepLabel}</span></div>{saleAssetsRecoveryStatus==='loading'?<UiNotice tone="info" title="Recuperando adjuntos"><p>Estoy comprobando los archivos guardados antes de habilitar otra venta.</p></UiNotice>:<CommercialAssetsEditor value={saleAssets} onChange={handleSaleAssetsChange} label="Fotos del sitio, referencias y diseños"/>}
          <div className="pos-step-actions"><button className="button button-outline" type="button" onClick={()=>setCheckoutStep('order')}>Volver al pedido</button><button className="button button-dark" type="button" onClick={continueToPayment}>Revisar y cobrar <ChevronRight size={15}/></button></div>
        </section>}
        {checkoutStep==='payment'&&<section className="pos-checkout-review" aria-label="Revisión antes de confirmar">
          <div className="pos-stage-heading"><span className="eyebrow">ETAPA 3 DE 3</span><h3>Revisa la orden antes de confirmar</h3><p>Comprueba artículos, cliente, entrega y cobro. La venta se registra una sola vez.</p></div>
          {(()=>{
            const firstItemName=form.quoteId
              ?String(currentQuoteLines[0]?.name||currentQuoteLines[0]?.description||'').split('·')[0].trim()
              :String(cart[0]?.name||'').split('·')[0].trim();
            const suggestedBatchName=[form.customer.trim().split(/\s+/)[0]||'',firstItemName].filter(Boolean).join(' ').slice(0,80);
            return (
              <div className="pos-batch-name-field">
                <label htmlFor="pos-batch-short-name">Nombre corto del lote / trabajo <small>(opcional)</small></label>
                <div className="pos-batch-name-row">
                  <input
                    id="pos-batch-short-name"
                    type="text"
                    maxLength={120}
                    value={workOrderShortName}
                    onChange={(event)=>setWorkOrderShortName(event.target.value)}
                    placeholder={suggestedBatchName?`Ej.: ${suggestedBatchName}`:'Ej.: Karina Lonas Decoración Spiderman'}
                  />
                  {!workOrderShortName.trim()&&suggestedBatchName&&(
                    <button type="button" className="button button-outline" onClick={()=>setWorkOrderShortName(suggestedBatchName)}>
                      Usar sugerido
                    </button>
                  )}
                </div>
              </div>
            );
          })()}
          {useSessionAdvisor ? <p>Asesor comercial: {advisorDisplayName}</p> : form.quoteId?<p>Asesor comercial: {selectedAdvisor?.full_name||'Asignado en la cotización'}</p>:roles.some(role=>['owner','admin','manager'].includes(role))&&<label>Asesor comercial<select value={form.advisorId||''} onChange={event=>setForm(current=>({...current,advisorId:event.target.value}))} disabled={pendingSaleRecoveryMode}><option value="">Yo</option>{commercialAdvisors.filter((member:any)=>member.user_id!==user?.id&&(!member.branch_id||member.branch_id===selectedBranchId)).map((member:any)=><option key={member.user_id} value={member.user_id}>{member.full_name||member.email||member.user_id}</option>)}</select></label>}<dl className="pos-review-grid"><div><dt>Cliente</dt><dd>{form.customer||'Venta de mostrador'}</dd></div><div><dt>Sucursal</dt><dd>{branchName}</dd></div><div><dt>Artículos</dt><dd>{form.quoteId?'Cotización '+(centralQuotes.find((quote)=>quote.id===form.quoteId)?.quote_code||''):cart.length+' '+(cart.length===1?'artículo':'artículos')}</dd></div><div><dt>Entrega</dt><dd>{fulfillment.deliveryAt?new Date(fulfillment.deliveryAt).toLocaleString('es-EC',{dateStyle:'medium',timeStyle:'short'}):'Sin fecha indicada'}</dd></div><div><dt>Instalación</dt><dd>{fulfillment.installationRequired?fulfillment.installationAddress||'Dirección pendiente':'No solicitada'}</dd></div><div><dt>Cobro</dt><dd>{chargeNow?'Aplicado '+formatMoney(paymentBreakdown.applied)+' · Saldo '+formatMoney(paymentBreakdown.balance):'Pendiente de cobro'}</dd></div></dl>
          {(form.quoteId||cart.length>0)&&<POSFinancialBreakdown subtotal={activeSubtotal} lineDiscount={activeLineDiscount} discount={activeDiscount} discountLabel={form.quoteId?'Descuento':'Descuento de la venta'} taxRate={activeTaxRate} taxAmount={activeTaxAmount} total={activeTotal} shipping={activeShipping} taxApplied={activeTaxApplied} taxLabel={activeTaxLabel} className="pos-review-financial pos-review-financial--mobile-only"/>}
          <section className="pos-payment-section pos-payment-section--review" aria-label="Forma de pago y recaudación">
            <div className="pos-payment-title"><div><span className="eyebrow">COBRO Y RECAUDACIÓN</span><h3>Forma de pago</h3></div><label className="pos-charge-toggle"><input type="checkbox" checked={chargeNow} onChange={(event)=>setChargeNow(event.target.checked)}/> Cobrar ahora</label></div>
            {chargeNow?<>
              <div className="pos-payment-rows">{payments.map((payment,idx)=>{
                const otherApplied=payments.filter((r)=>r.id!==payment.id).reduce((s,r)=>s+(Number(r.amount)||0),0);
                const remainingForRow=Math.max(0,roundMoney(activeTotal-otherApplied));
                return <div className="pos-payment-row" key={payment.id}>
                  <label>Método<select value={payment.method} onChange={(event)=>setPayments(current=>current.map(row=>row.id===payment.id?{...row,method:event.target.value}:row))}><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option><option>Otro</option></select></label>
                  <label>{payment.method==='Efectivo'?'Entregado en efectivo':payments.length===1&&payment.amount===''?'Monto (vacío = total)':'Monto aplicado'}<div className="money-input"><span>$</span><input type="number" min={0.01} max={payment.method==='Efectivo'?undefined:activeTotal||undefined} step={0.01} value={payment.amount} onChange={(event)=>setPayments(current=>current.map(row=>row.id===payment.id?{...row,amount:event.target.value}:row))} placeholder={payments.length===1?'Total de la venta':'0,00'}/></div></label>
                  <button className="icon-button danger" type="button" aria-label="Quitar forma de pago" title={payments.length===1?'Debe quedar al menos un método de pago':'Quitar forma de pago'} disabled={payments.length===1} onClick={()=>setPayments(current=>current.length>1?current.filter(row=>row.id!==payment.id):current)}><X size={14}/></button>
                  {payment.method==='Efectivo'&&activeTotal>0&&<div className="pos-cash-denominations" role="group" aria-label="Billetes rápidos en efectivo">
                    <button type="button" className={`pos-denomination-pill${Number(payment.amount)===remainingForRow||payment.amount===''?' is-active':''}`} onClick={()=>setPayments(current=>current.map(row=>row.id===payment.id?{...row,amount:remainingForRow.toFixed(2)}:row))}>Exacto ({formatMoney(remainingForRow)})</button>
                    {quickCashDenominations.map((bill)=><button key={bill} type="button" className={`pos-denomination-pill${Number(payment.amount)===bill?' is-active':''}`} onClick={()=>setPayments(current=>current.map(row=>row.id===payment.id?{...row,amount:String(bill)}:row))}>${bill}</button>)}
                  </div>}
                  {payment.method!=='Efectivo'&&payments.length>1&&remainingForRow>0&&<div className="pos-cash-denominations">
                    <button type="button" className="pos-denomination-pill" onClick={()=>setPayments(current=>current.map(row=>row.id===payment.id?{...row,amount:remainingForRow.toFixed(2)}:row))}>Completar saldo ({formatMoney(remainingForRow)})</button>
                  </div>}
                  {(payment.method==='Transferencia'||payment.method==='Tarjeta')&&<label className="pos-payment-reference">Referencia (opcional)<input value={payment.reference||''} onChange={(event)=>setPayments(current=>current.map(row=>row.id===payment.id?{...row,reference:event.target.value}:row))} placeholder="Código comprobante o últimos dígitos"/></label>}
                  <label className="pos-payment-reference">Nota del pago (opcional)<input value={payment.note||''} onChange={(event)=>setPayments(current=>current.map(row=>row.id===payment.id?{...row,note:event.target.value}:row))} placeholder={idx===0?'Detalle para identificar este pago':'Detalle del segundo pago'}/></label>
                </div>;
              })}</div>
              <button type="button" className="button button-outline pos-add-payment" onClick={()=>setPayments(current=>{
                const currentAssigned=current.reduce((s,r)=>s+(Number(r.amount)||(current.length===1&&r.amount===''?activeTotal:0)),0);
                const rem=Math.max(0,roundMoney(activeTotal-currentAssigned));
                return [...current,{id:globalThis.crypto?.randomUUID?.()||`payment-${Date.now()}-${current.length}`,method:'Transferencia',amount:rem>0?rem.toFixed(2):'',reference:'',note:''}];
              })}><Plus size={14}/> Dividir pago / Agregar otro método</button>
              <div className="pos-payment-balance">
                <span>Recibido: <b>{formatMoney(paymentBreakdown.received)}</b></span>
                <span>Aplicado: <b>{formatMoney(paymentBreakdown.applied)}</b></span>
                {paymentBreakdown.change>0&&<span className="pos-change-due">Vuelto a entregar: <b>{formatMoney(paymentBreakdown.change)}</b></span>}
                <span className={paymentBreakdown.balance>0?'pos-balance-pending':''}>Saldo pendiente: <b>{formatMoney(paymentBreakdown.balance)}</b></span>
              </div>
              {paymentBreakdown.nonCashOverpayment>0&&<p className="pos-checkout-guidance" role="alert">Los pagos con tarjeta o transferencia superan el total. Ajusta esos importes; el vuelto se calcula para efectivo.</p>}{paymentBreakdown.cashWithoutBalance&&<p className="pos-checkout-guidance" role="alert">Tarjeta o transferencia ya cubren el total. Quita el efectivo adicional.</p>}
            </>:<p className="pos-credit-note">La orden se registrará como crédito / cuenta por cobrar con saldo pendiente ({formatMoney(activeTotal)}) y sin pagos iniciales.</p>}
          </section>
          {previewConfigurationIssues.length>0&&<div className="pos-material-availability-note is-blocking" role="alert"><b>Corrige la configuración del inventario</b><ul>{previewConfigurationIssues.map((issue:any,index:number)=><li key={`${issue.recipe?.id||issue.line?.line_key||issue.line?.catalog_product_id||'config'}:${index}`}>{issue.message}</li>)}</ul><small>Resuelve los vínculos, anchos o unidades pendientes en <Link to="/operaciones/inventario?tab=pos">Inventario</Link> antes de cobrar.</small></div>}
          {allPreviewShortages.length>0&&<div className="pos-material-availability-note" role="status"><b>Existencias que requieren revisión</b><ul>{allPreviewShortages.slice(0,8).map((issue:any,index:number)=><li key={`${issue.recipe?.id||issue.line?.line_key||index}:${index}`}>{issue.message}</li>)}</ul>{allPreviewShortages.length>8&&<small>Y {allPreviewShortages.length-8} faltante(s) más.</small>}<small>Las necesidades de rollos son aproximadas. La medición física del impresor concilia el saldo después del trabajo.</small></div>}
          <div className="pos-review-actions"><button className="button button-outline" type="button" onClick={()=>void copyPOSWhatsApp()}><Copy size={15}/> Copiar WhatsApp</button><button className="button button-outline" type="button" onClick={()=>setIsExecutivePreviewOpen(true)} disabled={!hasPreviewItems}><FileText size={15}/> Ver documento</button><button className="button button-outline" type="button" onClick={()=>setCheckoutStep('details')}>Editar detalles del trabajo</button><button className="button button-outline" type="button" onClick={()=>setCheckoutStep('order')}>Agregar más artículos</button></div>
        </section>}
        {mobileSummaryOpen && (checkoutStep === 'order' || checkoutStep === 'details') && (
          <div
            className="pos-mobile-summary-backdrop"
            role="presentation"
            aria-hidden="true"
            onClick={() => setMobileSummaryOpen(false)}
          />
        )}
        <aside className={`pos-order-summary${mobileSummaryOpen?' is-open':''}`} data-checkout-step={checkoutStep}>
          <div className="pos-mobile-summary-bar">
            <span className="pos-mobile-summary-handle" aria-hidden="true"/>
            <div className="pos-mobile-summary-info">
              <small className="pos-mobile-summary-eyebrow">
                ORDEN ACTUAL · {form.quoteId ? 'Cotización' : `${cart.length} ${cart.length === 1 ? 'artículo' : 'artículos'}`}
              </small>
              <b className="pos-mobile-summary-total tabular-num">{formatMoney(activeTotal)}</b>
            </div>
            <button
              className="button button-dark pos-mobile-summary-toggle"
              type="button"
              aria-expanded={mobileSummaryOpen}
              onClick={()=>setMobileSummaryOpen((open)=>!open)}
            >
              {mobileSummaryOpen ? 'Ocultar' : `Ver pedido (${form.quoteId ? (currentQuoteLines.length || 1) : cart.length})`}
            </button>
          </div>
          <div className="pos-order-hero-summary">
            <div className="pos-cart-heading">
              <div>
                <span className="eyebrow">ORDEN ACTUAL · {branchName.toUpperCase()}</span>
                <h3>{form.quoteId ? (quotePreview?.quote_code || 'Cotización aprobada') : `${cart.length} ${cart.length===1?'artículo':'artículos'}${cartQuantitySummary?` · ${cartQuantitySummary}`:''}`}</h3>
              </div>
              <div className="pos-cart-heading-right">
                {!form.quoteId&&cart.length>0&&<button type="button" className="pos-clear-cart-btn is-express" onClick={()=>void handleExpressCashCheckout()} title="Cobrar inmediatamente en efectivo exacto">Cobro exprés</button>}
                {!form.quoteId&&cart.length>1&&!pendingSaleRecoveryMode&&<button type="button" className="pos-clear-cart-btn" onClick={()=>{setCart([]);setMaterialRequestsByLine({});setProductionByLine({});flash('Carrito vaciado.');}}>Vaciar</button>}
              </div>
            </div>
            {(form.quoteId||cart.length>0)?(
              <POSFinancialBreakdown
                subtotal={activeSubtotal}
                lineDiscount={activeLineDiscount}
                discount={activeDiscount}
                discountLabel={form.quoteId?'Descuento':'Descuento de la venta'}
                taxRate={activeTaxRate}
                taxAmount={activeTaxAmount}
                total={activeTotal}
                shipping={activeShipping}
                taxApplied={activeTaxApplied}
                taxLabel={activeTaxLabel}
                className="pos-sidebar-financial"
                totalFirst
              />
            ):(
              <div className="pos-empty-hero-total">
                <span>Total a pagar</span>
                <strong className="tabular-num">{formatMoney(0)}</strong>
              </div>
            )}
            {!form.quoteId&&(
              <div className="pos-invoice-segmented" role="group" aria-label="Facturación e IVA">
                <button
                  type="button"
                  className={!requiresInvoice ? 'is-active' : ''}
                  aria-pressed={!requiresInvoice}
                  disabled={pendingSaleRecoveryMode}
                  onClick={() => setRequiresInvoice(false)}
                >
                  Sin factura · 0%
                </button>
                <button
                  type="button"
                  className={requiresInvoice ? 'is-active is-invoiced' : ''}
                  aria-pressed={requiresInvoice}
                  disabled={pendingSaleRecoveryMode}
                  onClick={() => setRequiresInvoice(true)}
                >
                  Con factura · +{configuredTaxRate}% IVA
                </button>
              </div>
            )}
            {!form.quoteId&&cart.length>0&&(
              <section className={`pos-discount-editor${discountControlsVisible?' is-open':' is-collapsed'}`} aria-labelledby="pos-discount-title">
                <div className="pos-discount-heading">
                  <div className="pos-discount-title-inline">
                    <h3 id="pos-discount-title">Descuento</h3>
                    <strong className="tabular-num">{manualDiscountPercent}%</strong>
                  </div>
                  <button
                    className="pos-discount-visibility-toggle"
                    type="button"
                    aria-expanded={discountControlsVisible}
                    aria-controls="pos-discount-controls"
                    aria-label={`${discountControlsVisible?'Ocultar':'Mostrar'} controles de descuento`}
                    onClick={()=>setDiscountControlsVisible(visible=>!visible)}
                  >
                    {discountControlsVisible?'Ocultar':'Aplicar'}
                    <ChevronDown size={13} aria-hidden="true"/>
                  </button>
                </div>
                <div id="pos-discount-controls" className="pos-discount-controls" hidden={!discountControlsVisible}>
                  <div className="pos-discount-slider-row">
                    <label htmlFor="pos-discount-percent">Porcentaje <span>Hasta 40%</span></label>
                    <input id="pos-discount-percent" type="range" min="0" max="40" step="1" value={manualDiscountPercent} onChange={(event)=>setDiscountPercent(event.target.value)} aria-describedby="pos-discount-hint"/>
                    <div className="pos-discount-milestones">{[0,5,10,15,20,40].map((value)=><button key={value} type="button" className={manualDiscountPercent===value?'is-active':''} onClick={()=>setDiscountPercent(String(value))}>{value}%</button>)}</div>
                  </div>
                  {manualDiscountAmount>0&&<label className="pos-discount-reason" htmlFor="pos-discount-reason">Motivo del descuento <span>Obligatorio · {discountReason.trim().length}/300</span><input id="pos-discount-reason" type="text" maxLength={300} value={discountReason} onChange={(event)=>setDiscountReason(event.target.value)} aria-invalid={!discountReasonValid} placeholder="Ej.: cliente frecuente, volumen acordado"/></label>}
                  <p id="pos-discount-hint" className="pos-discount-hint">Requiere motivo. Las cotizaciones aprobadas conservan su desglose.</p>
                </div>
              </section>
            )}
          </div>
          {form.quoteId
            ? <POSApprovedQuoteSummary lines={currentQuoteLines} quoteCode={quotePreview?.quote_code || 'Pedido aprobado'} total={activeTotal} emptyDescription={form.description} variantLinks={catalogLinks} branchId={selectedBranchId} inventory={commercialInventory} onVariantChange={(lineKey,variantId)=>setSelectedQuoteVariants((current)=>({...current,[lineKey]:variantId}))}/>
            : <section className="pos-cart" aria-label="Carrito de venta">
                {cart.length===0?<p className="pos-cart-empty">Agrega productos del catálogo o registra un concepto libre con precio acordado.</p>:<div className="pos-cart-lines">{cart.map((line)=>{
                  const routeCode=productionByLine[line.key]?.workflow_code||(line.productId?recommendedWorkflowByProduct[line.productId]||productWorkflowRoutes[line.productId]:undefined);
                  const routeName=routeCode?workflowTemplates.find((t)=>t.code===routeCode)?.name||routeCode:undefined;
                  const lineVariantLinks=catalogLinks.filter((link)=>link.active&&link.branch_id===selectedBranchId&&link.catalog_product_id===line.productId);
                  const prodSummary=buildPOSLineProductionSummary(line,{routeLabel:routeName,hasArtFile:saleAssets.length>0,requiresArt:Boolean(line.finishing?.designService&&line.finishing.designService!=='ready'),requiredDate:fulfillment.deliveryAt?new Date(fulfillment.deliveryAt).toLocaleDateString('es-EC'):null});
                  return <div key={line.key} style={{minWidth:0,maxWidth:'100%'}}>
                    <POSCartLineEditor
                      line={line}
                      product={data.catalog.find((product)=>product.id===line.productId)}
                      inventoryStatus={cartInventoryStatus(line)}
                      inventoryTone={cartInventoryTone(line)}
                      workflowLabel={routeName}
                      finishingPrices={data.calculatorSettings||{}}
                      productionChips={prodSummary.chips}
                      onCreateSibling={()=>createSiblingCartLine(line)}
                      onDuplicate={()=>duplicateCartLine(line)}
                      onRemove={()=>{setCart(current=>current.filter(item=>item.key!==line.key));setMaterialRequestsByLine(current=>{const next={...current};delete next[line.key];return next;});}}
                      onSave={(nextLine)=>{setCart(current=>current.map(item=>item.key===line.key?{...nextLine,inventoryVariantId:line.inventoryVariantId}:item));if(nextLine.pricingTier==='instalacion'){setFulfillment(current=>({...current,installationRequired:true}));setSelectedWorkAreas(current=>[...new Set([...current,'install'])]);}}}
                    />
                    {lineVariantLinks.length>1&&<label className="pos-inventory-variant-select" style={{display:'grid',gap:'.35rem',minWidth:0,maxWidth:'100%'}}>Variante de inventario
                      <select style={{width:'100%',minWidth:0,maxWidth:'100%'}} value={lineVariantLinks.some((link)=>link.inventory_variant_id===line.inventoryVariantId)?line.inventoryVariantId:''} onChange={(event)=>setCart(current=>current.map(item=>item.key===line.key?{...item,inventoryVariantId:event.target.value}:item))}>
                        <option value="">Selecciona talla, color o variante</option>
                        {lineVariantLinks.map((link)=>{const option=getPOSLinkedVariantLabel(link,commercialInventory);return <option key={link.inventory_variant_id} value={link.inventory_variant_id}>{option.optionLabel}</option>;})}
                      </select>
                    </label>}
                  </div>;
                })}</div>}
              </section>}
          {(form.quoteId||cart.length>0)&&<POSProductionPipelineStrip
            lines={productionLines}
            values={productionByLine}
            recommendedWorkflowByProduct={recommendedWorkflowByProduct}
            workflowTemplates={workflowTemplates}
            catalog={data.catalog}
            mode={commercialMode==='quote'&&!form.quoteId?'quote':'sale'}
            onAdjustDetails={()=>chooseCheckoutStep('details')}
          />}
          {commercialMode==='quote'&&!form.quoteId&&(
            <section className="pos-quote-options-card" aria-label="Condiciones de cotización y proforma">
              <div className="pos-quote-options-head">
                <span className="eyebrow">CONDICIONES DE PROFORMA</span>
                <span className="pos-quote-iva-status">{requiresInvoice ? `Con factura (+IVA ${configuredTaxRate}%)` : 'Sin factura (0% IVA)'}</span>
              </div>
              <div className="pos-quote-options-grid">
                <label>
                  <span>Validez (días)</span>
                  <input type="number" min={1} max={180} value={quoteValidityDays} onChange={(e)=>setQuoteValidityDays(e.target.value)}/>
                </label>
                <label>
                  <span>Anticipo (%)</span>
                  <input type="number" min={0} max={100} value={quoteDepositPercent} onChange={(e)=>setQuoteDepositPercent(e.target.value)}/>
                </label>
              </div>
              {cart.length>0&&<div className="pos-quote-deposit-summary">
                <span>Anticipo ({quoteDepositRate}%): <b>{formatMoney(quoteDepositAmount)}</b></span>
                <span>Saldo contra entrega: <b>{formatMoney(quoteBalanceAmount)}</b></span>
              </div>}
              <label className="pos-quote-notes-field">
                <span>Notas de la propuesta</span>
                <textarea rows={2} maxLength={1200} value={quoteNotes} onChange={(e)=>setQuoteNotes(e.target.value)} placeholder="Condiciones comerciales, tiempos de entrega o garantías…"/>
              </label>
            </section>
          )}
          {commercialMode==='sale'&&checkoutStep!=='payment'&&cart.length>0&&!fulfillment.installationRequired&&<button type="button" className="button button-outline pos-direct-payment-button" disabled={pendingSaleRecoveryMode} title={pendingSaleRecoveryMode?'Resuelve la recuperación pendiente antes de editar el cobro':undefined} onClick={()=>{setPayments((current)=>prefillPrimaryPaymentAmount(current,activeTotal));continueToPayment();}}>Ir directo a cobrar <ChevronRight size={15} aria-hidden="true"/></button>}
        {activeParkedOrderId&&<div className="pos-parked-active"><span>ORDEN RECUPERADA</span><b>Se conserva en espera hasta confirmar la venta.</b></div>}
        <div className="pos-submit-actions">
          <button className="button button-outline" type="button" disabled={parking||(pendingSaleRecoveryMode&&!activeParkedOrderId)||(!form.quoteId&&!cart.length)||(!form.quoteId&&taxConfigurationStatus!=='ready')} onClick={parkCurrentOrder}>{parking?'Guardando…':activeParkedOrderId?'Actualizar orden en espera':'Guardar en espera'} <ClipboardList size={15}/></button>
          {commercialMode==='quote' && canEditQuotes && !form.quoteId && (
            <button className="button button-dark" type="button" disabled={savingQuote||!cart.length||activeSubtotal<=0} onClick={()=>void saveCartAsQuote()}>
              <FileText size={15}/> {savingQuote?'Guardando…':'Guardar cotización'}
            </button>
          )}
          {commercialMode==='quote' && cart.length>0 && (
            <button className="button button-outline" type="button" onClick={()=>{setCommercialMode('sale'); advanceFromOrder();}}>
              <ShoppingCart size={15}/> Pasar a cobro
            </button>
          )}
          {commercialMode==='sale' && (checkoutStep==='order'?<button className="button button-dark" type="button" onClick={advanceFromOrder}>{requiresWorkDetails?'Ir a detalles':'Revisar y cobrar'} <ChevronRight size={15}/></button>:checkoutStep==='details'?<button className="button button-dark" type="button" onClick={continueToPayment}>Revisar y cobrar <ChevronRight size={15}/></button>:<button className="button button-dark form-submit" type="submit" disabled={!canSubmitSale}>{savingSale?'Guardando venta…':'Confirmar orden'} <Check size={16}/></button>)}
        </div>
        {submitBlockReason&&<p className="pos-submit-guidance" role="status">{submitBlockReason}</p>}
        </aside>
      </form>
      <section className="panel pos-parked-panel">
        <div className="panel-heading"><div><span className="eyebrow">ÓRDENES RECUPERABLES</span><h2>En espera</h2></div><span className="muted-count">{filteredParkedOrders.length} visibles</span></div>
        <div className="pos-parked-toolbar"><div className="search-input"><Search size={14}/><input type="search" value={parkedSearchQuery} onChange={(event)=>setParkedSearchQuery(event.target.value)} placeholder="Buscar cliente, cotización o sucursal…" aria-label="Buscar órdenes en espera"/></div></div>
        {parkedOrders.length===0?<EmptyState icon={ClipboardList} title="No hay órdenes en espera" text="Guarda aquí un carrito o cotización para continuarla desde una sucursal. No reserva existencias."/>:filteredParkedOrders.length===0?<div className="pos-sales-state">No hay órdenes que coincidan con la búsqueda.</div>:<div className="pos-parked-groups">{parkedBranchGroups.map((group)=><div className="pos-parked-branch-group" key={group.branchId}><div className="pos-parked-branch-head"><strong>{group.branchName}</strong><span className="tabular-num">{group.orders.length} en espera · {formatMoney(group.totalAmount)}</span></div><div className="activity-list">{group.orders.map(order=>{const payload=order.payload||{};const quote=centralQuotes.find((candidate:any)=>candidate.id===payload.form?.quoteId);const customerName=payload.form?.customer||quote?.customer_name||'Sin cliente';const orderIsOpen=activeParkedOrderId===order.id;const canManageOrderBranch=parkedManagerAccess.all||parkedManagerAccess.branchIds.includes(order.branch_id);const canDeleteOrder=order.created_by===user?.id||canManageOrderBranch;return <article className="sale-activity pos-parked-card" key={order.id}><div className="sale-row"><span className="sale-icon"><ClipboardList size={17}/></span><span><b>{customerName}</b><small>{branchNames[order.branch_id]||'Sucursal'} · Actualizada {new Date(order.updated_at||order.created_at).toLocaleString('es-EC',{dateStyle:'short',timeStyle:'short'})}</small></span><strong>{formatMoney(order.total)}</strong></div><div className="sale-payment-summary"><span>{payload.cart?.length|| (payload.form?.quoteId?'Cotización aprobada':'')} artículo(s)</span><span>Guardada por <b>{order.created_by===user?.id?'ti':'el equipo'}</b></span></div><div className="pos-parked-actions">{orderIsOpen?<span className="pos-parked-open-badge">Abierta en el POS · guarda cambios desde el formulario</span>:<button className="button button-outline" type="button" disabled={Boolean(deletingParkedOrderId)} onClick={()=>resumeParkedOrder(order)}>Recuperar orden</button>}{canDeleteOrder&&!orderIsOpen&&<button className="button button-outline pos-parked-delete" type="button" disabled={Boolean(deletingParkedOrderId)} aria-label={`Eliminar orden de ${customerName}`} onClick={()=>deleteParkedOrder(order)}><Trash2 size={14} aria-hidden="true"/>{deletingParkedOrderId===order.id?'Eliminando…':'Eliminar orden'}</button>}</div></article>;})}</div></div>)}</div>}
        {parkedOrdersHasMore&&<div className="pos-recent-pagination"><span>Se cargaron {parkedOrders.length} órdenes accesibles</span><button type="button" className="button button-outline" onClick={()=>void refreshParkedOrders(true)}>Cargar más órdenes</button></div>}
      </section>
      <section className="panel pos-recent-panel"><div className="panel-heading"><div><span className="eyebrow">HISTORIAL Y SALDOS · {branchName}</span><h2>Ventas confirmadas</h2></div><span className="muted-count">{posSalesStatus==='ready'?`${posSalesSummary.totalCount} registros`:posSalesStatus==='loading'?'Consultando…':posSalesStatus==='restricted'?'Acceso limitado':'Error de consulta'}</span></div>
        <Suspense fallback={null}><POSCounterContinuityPanel
          sales={salesToday}
          catalogProducts={data.catalog||[]}
          branchId={selectedBranchId}
          favoriteIds={Array.from(favoriteIds)}
          canDeliver={canDeliverPOS}
          canViewCosts={canViewPOSCosts}
          onCollectBalance={(sale)=>toggleBalancePayment(sale)}
          onPinFavorite={(productId)=>toggleFavorite(productId)}
        /></Suspense>
        <div className="pos-recent-toolbar">
          <div className="search-input pos-recent-search"><Search size={14}/><input type="search" value={recentSalesQuery} onChange={(e)=>{setRecentSalesQuery(e.target.value);setPosSalesPage(0);}} placeholder="Buscar cliente, código VEN, nota o producto…" aria-label="Buscar ventas de la sucursal"/></div>
          <label className="pos-recent-period"><span>Periodo</span><select value={recentSalesPeriod} onChange={(event)=>{setRecentSalesPeriod(event.target.value as typeof recentSalesPeriod);setPosSalesPage(0);}}><option value="today">Hoy</option><option value="7">Últimos 7 días</option><option value="30">Últimos 30 días</option><option value="90">Últimos 90 días</option><option value="all">Todo el historial</option></select></label>
          <div className="pos-recent-filter-pills" role="group" aria-label="Filtrar ventas por saldo">
            <button type="button" className={recentSalesFilter==='all'?'is-active':''} aria-pressed={recentSalesFilter==='all'} onClick={()=>{setRecentSalesFilter('all');setPosSalesPage(0);}}>Todas</button>
            <button type="button" className={recentSalesFilter==='balance'?'is-active':''} aria-pressed={recentSalesFilter==='balance'} onClick={()=>{setRecentSalesFilter('balance');setPosSalesPage(0);}}>Con saldo</button>
            <button type="button" className={recentSalesFilter==='paid'?'is-active':''} aria-pressed={recentSalesFilter==='paid'} onClick={()=>{setRecentSalesFilter('paid');setPosSalesPage(0);}}>Pagadas</button>
          </div>
        </div>
        {balancePaymentRecoveryMatches&&balancePaymentRecovery.status==='error'&&<div className="pos-sales-state" role="alert">No se puede registrar otro abono hasta resolver la recuperación guardada: {balancePaymentRecovery.error}</div>}{posSalesStatus==='loading'?<div className="pos-sales-state" role="status">Consultando ventas para {branchName}…</div>:posSalesStatus==='restricted'?<div className="pos-sales-state">Tu perfil no tiene permiso para consultar ventas.</div>:posSalesStatus==='error'?<div className="pos-sales-state" role="alert"><span>No se pudieron cargar las ventas de esta sucursal.</span><button className="button button-outline" type="button" onClick={()=>void refreshPOSDaySales()}>Reintentar</button></div>:salesToday.length===0?<EmptyState icon={Wallet} title="Todavía no hay ventas" text={`Las ventas confirmadas del periodo seleccionado en ${branchName} aparecerán aquí.`}/>:filteredRecentSales.length===0?<div className="pos-sales-state"><span>No hay ventas que coincidan con el filtro actual.</span><button className="button button-outline" type="button" onClick={()=>{setRecentSalesQuery('');setRecentSalesFilter('all');setPosSalesPage(0);}}>Ver todas</button></div>:<div className="activity-list">{filteredRecentSales.map((sale)=>{const compact=formatCompactSaleTitle(sale);return <article className="sale-activity pos-sale-card" key={sale.id}><div className="sale-row"><span className="sale-icon"><ShoppingCart size={17}/></span><span><b title={sale.description||sale.customer||'Venta'}>{compact.primaryTitle}</b>{compact.itemsSummary&&<small className="pos-sale-items-summary">{compact.itemsSummary}</small>}<small>{pendingBalancePaymentBySale[sale.id]?<>Abono pendiente · {sale.code} · {new Date(sale.date).toLocaleDateString('es-EC')}</>:<>{sale.method} · {new Date(sale.date).toLocaleTimeString('es-EC',{hour:'2-digit',minute:'2-digit'})} · {sale.code}</>}</small></span><strong>{formatMoney(sale.adjustedTotal)}</strong></div>{(Number(sale.returnedValue)>0||Number(sale.settledRefund)>0)&&<div className="sale-payment-summary pos-sale-return-summary"><span>Venta original: <b>{formatMoney(sale.total)}</b></span>{Number(sale.returnedValue)>0&&<span>Devoluciones: <b>−{formatMoney(sale.returnedValue)}</b></span>}{Number(sale.settledRefund)>0&&<span>Reembolsado: <b>−{formatMoney(sale.settledRefund)}</b></span>}</div>}<div className="sale-payment-summary"><span>Pagado neto: <b>{formatMoney(sale.paid||0)}</b></span><span className={pendingBalancePaymentBySale[sale.id]?'pos-sale-balance-tag is-due':Number(sale.balance)>0?'pos-sale-balance-tag is-due':'pos-sale-balance-tag is-paid'}>Saldo{pendingBalancePaymentBySale[sale.id]?' consultado':''}: <b>{formatMoney(sale.balance||0)}</b></span>{Number(sale.customerCredit)>0&&<span className="pos-sale-balance-tag is-paid">Saldo a favor: <b>{formatMoney(sale.customerCredit)}</b></span>}{pendingBalancePaymentBySale[sale.id]&&<span className="inventory-status pending">Abono por confirmar</span>}{sale.urgent&&<span className="inventory-status pending">Compra urgente pendiente</span>}</div><div className="pos-sale-card-actions"><button className="button button-outline pos-sale-detail-trigger" type="button" onClick={()=>setDetailTarget({kind:'sale',id:sale.id,code:sale.code})}>Ver ficha completa</button><button className="button button-outline pos-sale-detail-trigger pos-sale-edit-btn" type="button" onClick={()=>setEditingSaleId(sale.id)}><Pencil size={13}/> Editar venta</button>{(Number(sale.balance)>0||pendingBalancePaymentBySale[sale.id])&&<button className="button button-outline pos-sale-detail-trigger" type="button" disabled={!balancePaymentRecoveryReady} onClick={()=>toggleBalancePayment(sale)}>{pendingBalancePaymentBySale[sale.id]?'Reintentar abono pendiente':'Registrar abono'}</button>}{canDeleteSales&&<button className="button button-outline pos-sale-detail-trigger" style={{color:'#dc2626',borderColor:'rgba(239,68,68,0.45)'}} type="button" onClick={()=>setAdminDeleteTarget({kind:'sale',saleId:sale.id,saleCode:sale.code,customerName:sale.customer,total:sale.total,status:sale.status,paymentMethod:sale.method,createdAt:sale.date})}><Trash2 size={13}/> Eliminar</button>}</div>{(Number(sale.balance)>0||pendingBalancePaymentBySale[sale.id])&&paymentTarget===sale.id&&<form className="payment-form" onSubmit={(event)=>registerBalancePayment(event,sale)}>{pendingBalancePaymentBySale[sale.id]&&<p className="pos-calculation-warning" role="status">Este abono conserva el intento original para evitar duplicarlo. Reinténtalo con los mismos datos; no edites el monto, método, referencia ni nota.</p>}
          <label>{paymentForm.method==='Efectivo'?'Monto recibido':'Monto aplicado'}<input type="number" min={0.01} max={pendingBalancePaymentBySale[sale.id]?undefined:(paymentForm.method==='Efectivo'?undefined:sale.balance)} step={0.01} required disabled={Boolean(pendingBalancePaymentBySale[sale.id])} value={paymentForm.amount} onChange={(event)=>setPaymentForm({...paymentForm,amount:event.target.value})}/></label>
          {paymentForm.method==='Efectivo'&&<small className="pos-balance-change-preview">{pendingBalancePaymentBySale[sale.id]?<>Se aplicará {formatMoney(pendingBalancePaymentBySale[sale.id].appliedCents/100)} · Vuelto {formatMoney(Math.max(0,pendingBalancePaymentBySale[sale.id].receivedCents-pendingBalancePaymentBySale[sale.id].appliedCents)/100)}</>:<>Se aplicará {formatMoney(Math.min(Number(paymentForm.amount)||0,Number(sale.balance)))} · Vuelto {formatMoney(Math.max(0,(Number(paymentForm.amount)||0)-Number(sale.balance)))}</>}</small>}
          <label>Forma de pago<select disabled={Boolean(pendingBalancePaymentBySale[sale.id])} value={paymentForm.method} onChange={(event)=>setPaymentForm({...paymentForm,method:event.target.value as PendingPOSBalancePayment['method']})}><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option><option>Otro</option></select></label>
          {(paymentForm.method==='Transferencia'||paymentForm.method==='Tarjeta')&&<label>Referencia (opcional)<input disabled={Boolean(pendingBalancePaymentBySale[sale.id])} value={paymentForm.reference} onChange={(event)=>setPaymentForm({...paymentForm,reference:event.target.value})} placeholder="Código o últimos dígitos"/></label>}
          <label>Nota (opcional)<input disabled={Boolean(pendingBalancePaymentBySale[sale.id])} value={paymentForm.note} onChange={(event)=>setPaymentForm({...paymentForm,note:event.target.value})} placeholder="Detalle del abono"/></label>
          <button className="button button-dark" type="submit" disabled={savingBalancePayment===sale.id||!balancePaymentRecoveryReady}>{savingBalancePayment===sale.id?'Guardando…':pendingBalancePaymentBySale[sale.id]?'Reintentar abono pendiente':'Guardar abono'}</button>
         </form>}</article>;})}</div>}
        {posSalesStatus==='ready'&&posSalesHasMore&&<div className="pos-recent-pagination"><span>Mostrando {posSalesPage*40+salesToday.length} de {posSalesSummary.totalCount}</span><button type="button" className="button button-outline" onClick={()=>setPosSalesPage((page)=>page+1)}>Cargar más ventas</button></div>}
      </section>
      <section className="panel pos-quotes-panel" aria-label="Cotizaciones recientes">
        <div className="panel-heading"><div><span className="eyebrow">PROFORMAS Y COTIZACIONES</span><h2>Cotizaciones recientes</h2></div><span className="muted-count">{filteredRecentQuotes.length} visibles</span></div>
        <div className="pos-parked-toolbar">
          <div className="search-input"><Search size={14}/><input type="search" value={quoteHistoryQuery} onChange={(e)=>setQuoteHistoryQuery(e.target.value)} placeholder="Buscar código COT-, cliente o nota…" aria-label="Buscar cotizaciones recientes"/></div>
          {hasPermission('quotes','delete_records')&&filteredRecentQuotes.length>0&&(()=>{
            const visibleIds=filteredRecentQuotes.map((q:any)=>String(q.id));
            const selectableVisibleIds=visibleIds.filter((id)=>id!==form.quoteId);
            const allVisibleSelected=selectableVisibleIds.length>0&&selectableVisibleIds.every((id)=>selectedQuoteIds.includes(id));
            return (
              <div className="pos-quotes-bulk-bar" role="group" aria-label="Acciones masivas de cotizaciones">
                <label className="pos-quote-select-all">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    disabled={!selectableVisibleIds.length||deletingBatchQuotes||Boolean(deletingQuoteId)}
                    onChange={()=>setSelectedQuoteIds((cur)=>toggleSelectAllQuotes(cur,visibleIds,form.quoteId||undefined))}
                  />
                  <span>Seleccionar todas ({selectableVisibleIds.length})</span>
                </label>
                {selectedQuoteIds.length>0&&(
                  <button
                    className="button button-outline pos-quotes-bulk-delete"
                    type="button"
                    disabled={deletingBatchQuotes||Boolean(deletingQuoteId)}
                    onClick={()=>void deleteSelectedQuotes()}
                  >
                    <Trash2 size={13} aria-hidden="true"/>
                    {deletingBatchQuotes?'Eliminando…':`Eliminar seleccionadas (${selectedQuoteIds.length})`}
                  </button>
                )}
              </div>
            );
          })()}
        </div>
        {filteredRecentQuotes.length===0?<EmptyState icon={FileText} title="Sin cotizaciones recientes" text="Cambia arriba a «Cotización / Proforma» para guardar presupuestos con 1 clic."/>:<div className="activity-list">{filteredRecentQuotes.map((quote:any)=>{
          const isAccepted=quote.status==='accepted'&&quote.price_confirmed;
          const isQuoteOpen=form.quoteId===quote.id;
          const canDeleteQuotes=hasPermission('quotes','delete_records');
          const isSelected=selectedQuoteIds.includes(quote.id);
          return <article className={`sale-activity pos-parked-card${isSelected?' is-selected':''}`} key={quote.id}>
            <div className="sale-row">
              {canDeleteQuotes&&(
                <input
                  type="checkbox"
                  className="pos-quote-select-check"
                  aria-label={`Seleccionar ${quote.quote_code||'cotización'}`}
                  checked={isSelected}
                  disabled={isQuoteOpen||deletingBatchQuotes||Boolean(deletingQuoteId)}
                  onChange={()=>setSelectedQuoteIds((cur)=>toggleQuoteSelection(cur,String(quote.id)))}
                />
              )}
              <span className="sale-icon"><FileText size={17}/></span>
              <span>
                <b>{quote.quote_code||'COT'} · {quote.customer_name||'Cliente'}</b>
                <small>{isAccepted?'Aceptada para POS':quote.status==='draft'?'Borrador / propuesta':quote.status} · {quote.updated_at?new Date(quote.updated_at).toLocaleString('es-EC',{dateStyle:'short',timeStyle:'short'}):''}</small>
              </span>
              <strong>{formatMoney(quote.selected_total??quote.normal_total??0)}</strong>
            </div>
            <div className="pos-sale-card-actions">
              <button className="button button-dark" type="button" disabled={acceptingQuoteId===quote.id} onClick={()=>void acceptAndLoadQuote(quote)}>
                <ShoppingCart size={13}/> {acceptingQuoteId===quote.id?'Cargando…':isAccepted?'Cobrar en POS':'Aceptar y cobrar'}
              </button>
              <button className="button button-outline" type="button" onClick={()=>setDetailTarget({kind:'quote',id:quote.id,code:quote.quote_code||'COT'})}>
                Ver ficha
              </button>
              {canDeleteQuotes&&<button className="button button-outline" type="button" disabled={Boolean(deletingQuoteId)||deletingBatchQuotes||isQuoteOpen} onClick={()=>void deleteQuote(quote)}><Trash2 size={13}/>{deletingQuoteId===quote.id?'Eliminando…':'Eliminar'}</button>}
            </div>
          </article>;
        })}</div>}
      </section>
    </div><div className="notice-box"><span><CircleHelp size={17}/></span><div><b>Antes de confirmar</b><p>Los vínculos conectan productos con variantes de inventario; la disponibilidad depende de un conteo físico registrado por sucursal. Si falta el conteo o la existencia no alcanza, el POS lo muestra como pendiente y permite marcar la compra urgente al confirmar. Las órdenes en espera no reservan existencias y esta pantalla no emite comprobantes tributarios.</p></div></div>
     {isExecutivePreviewOpen && (
       <POSOptionalPanel fallback={<div className="pos-sales-state" role="alert">No se pudo abrir la vista previa. <button type="button" onClick={()=>setIsExecutivePreviewOpen(false)}>Cerrar</button></div>}><Suspense fallback={<div className="pos-sales-state" role="status">Cargando vista previa PDF…</div>}>
         <ExecutiveQuotePdfModal
           isOpen
           onClose={() => setIsExecutivePreviewOpen(false)}
           quote={commercialMode==='quote'&&!form.quoteId?{...posPreviewDocument, status:'Borrador', validity_days:Number(quoteValidityDays)||undefined, notes:quoteNotes.trim(), deposit_amount:quoteDepositAmount, remaining_balance:quoteBalanceAmount}:posPreviewDocument}
           variant={commercialMode==='quote'&&!form.quoteId?'quote':'pos'}
         />
       </Suspense></POSOptionalPanel>
     )}
    <Sheet open={Boolean(detailTarget)} onOpenChange={(open)=>{if(!open)setDetailTarget(null);}} title={detailTarget ? `Ficha completa · ${detailTarget.code}` : 'Ficha completa'} description="Productos, imágenes, valores y pagos registrados en esta compra.">{detailTarget&&<Suspense fallback={<p role="status">Cargando ficha…</p>}><CommercialDocumentDetails kind={detailTarget.kind} documentId={detailTarget.id} onAmended={()=>{void refreshPOSDaySales();void refreshRemote();}} onDeleted={(msg)=>{setDetailTarget(null);void refreshPOSDaySales();void refreshRemote();flash(msg);}}/></Suspense>}</Sheet>
    {editingSaleId&&<Suspense fallback={<p role="status">Cargando editor…</p>}><POSSaleEditorModal open={Boolean(editingSaleId)} saleId={editingSaleId} organizationId={organizationId} branchName={branchName} onSaved={()=>{void refreshPOSDaySales();void refreshRemote();flash('Venta modificada exitosamente.');}} onDeleted={(msg)=>{setEditingSaleId(null);void refreshPOSDaySales();void refreshRemote();flash(msg);}} onClose={()=>setEditingSaleId(null)}/></Suspense>}
    {adminDeleteTarget&&<Suspense fallback={null}><AdminDeleteRecordModal open={Boolean(adminDeleteTarget)} onOpenChange={(open)=>{if(!open)setAdminDeleteTarget(null);}} target={adminDeleteTarget} onDeleted={(msg)=>{void refreshPOSDaySales();void refreshRemote();flash(msg);}}/></Suspense>}
    <Dialog open={showLabelStudio} onOpenChange={setShowLabelStudio} size="xl" title="Calculadora de etiquetas y trazo SignMaster" description="Calcula planchas 90×90 o medidas personalizadas y agrega directo al carrito POS.">
      {showLabelStudio&&<Suspense fallback={<p role="status">Cargando calculadora…</p>}><LabelStudio mode="internal" integrationMode="pos" onApplyCalculation={handleAddLabelsToCart}/></Suspense>}
    </Dialog>
    </div>
  </AppFrame>;
}

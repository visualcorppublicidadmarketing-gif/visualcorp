import { WeeklyAdvisorGoals } from './WeeklyAdvisorGoals';
import { FinancialReportButton, type FinancialReportData } from '../../components/FinancialReportDocument';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FINANCE_SUB_TABS, ModuleSubTabs } from '../../components/ui/ModuleSubTabs';
import { FinanceIntelligenceStrip } from '../../components/suite/FinanceIntelligenceStrip';
import {
  ArrowUpRight,
  Award,
  Banknote,
  Calendar,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Coins,
  Download,
  Edit3,
  Eye,
  Filter,
  FlaskConical,
  Layers,
  LayoutDashboard,
  LoaderCircle,
  Package,
  PackageCheck,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  PRODUCT_FAMILIES,
  type ProductFamily,
  type ProductFamilyKey,
  classifyLineToFamily,
  getFamilyDef,
} from './financeCategories';
import { useAuth } from '../../auth/AuthProvider';
import { supabase } from '../../lib/supabaseClient';
import { AdvisorIncomeEntry } from './AdvisorIncomeEntry';
import { OperationsFinanceControls } from './OperationsFinanceControls';
import { FleetConsumablesAndCostPanel } from '../../features/tools/printer-remote/FleetConsumablesAndCostPanel';
import { FinanceSalesInsights } from './FinanceSalesInsights';
import { PermanentReceivablesPanel } from './PermanentReceivablesPanel';
import { FinanceControlPanel } from './FinanceControlPanel';
import { FinanceCashRegisters } from './FinanceCashRegisters';
import { AdvisorFinance } from './AdvisorFinance';
import { netSaleAmount } from './financeSales';
import { normalizePersonName } from '../../lib/personName';
import { canAdminDeleteCash, canAdminDeleteSales, canManageCashControl } from '../../lib/adminCashSalesControl';
import { AdminDeleteRecordModal, type AdminDeleteTarget } from '../../components/AdminDeleteRecordModal';
import { CommercialDocumentDetails } from '../../components/CommercialDocumentDetails';
import { POSSaleEditorModal } from '../pos/components/POSSaleEditorModal';
import { CashSessionInspectorModal } from './cash-monitor/CashSessionInspectorModal';
import { Sheet } from '../../components/ui/OperationalKit';
import './operations-lifecycle.css';
import './operations-finance-enhanced.css';

export type FinanceTab = 'resumen' | 'ventas' | 'cajas' | 'flujo' | 'cartera' | 'costos' | 'asesoras' | 'todo';

const BUSINESS_TIME_ZONE = 'America/Guayaquil';
const PAGE_SIZE = 500;
const isSalesAdvisor = (person) => person.active && (person.role === 'advisor' || person.access_profile_key === 'asesoras');
type InventoryCostSummary = { inventory_lines: number; missing_inventory_cost_lines: number; non_inventory_lines: number; cost_total: number; restocked_return_units: number; restocked_return_cost: number };
type MaterialCostSummary = { consumption_movements: number; costed_movements: number; missing_cost_movements: number; material_cost_total: number };
type InventoryCatalogCostSummary = { active_variants: number; configured_variants: number; missing_variants: any[] };
const money = (value) => new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(Number(value) || 0);
const PAYMENT_METHOD_LABELS: Record<string, string> = { cash: 'Efectivo', transfer: 'Transferencia', card: 'Tarjeta', cheque: 'Cheque', check: 'Cheque', other: 'Otro medio' };
const PAYMENT_METHOD_ORDER = ['cash', 'transfer', 'card', 'cheque', 'other'];
const PAYMENT_METHOD_COLORS: Record<string, string> = { cash: '#059669', transfer: '#0284c7', card: '#793fa0', cheque: '#d97706', other: '#64748b' };
const normalizePaymentMethod = (value: string) => value === 'check' ? 'cheque' : value || 'other';
const paymentMethodLabel = (value: string) => PAYMENT_METHOD_LABELS[normalizePaymentMethod(value)] || value || 'Sin medio';
const paymentMethodSortOrder = (value: string) => {
  const index = PAYMENT_METHOD_ORDER.indexOf(value);
  return index < 0 ? PAYMENT_METHOD_ORDER.length : index;
};

function monthInBusinessTimeZone(value) {
  if (!value) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date(value));
  const year = parts.find((part) => part.type === 'year')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  return year && month ? `${year}-${month}` : '';
}

const currentMonth = () => monthInBusinessTimeZone(new Date());
const businessMonthRange = (value) => {
  if (!value) return null;
  const [year, month] = value.split('-').map(Number);
  return {
    start: new Date(Date.UTC(year, month - 1, 1, 5)).toISOString(),
    end: new Date(Date.UTC(year, month, 1, 5)).toISOString(),
  };
};
const shiftBusinessMonth = (value, offset) => {
  if (!value) return '';
  const [year, month] = value.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}`;
};
const previousBusinessMonth = (value) => shiftBusinessMonth(value, -1);
const monthLabel = (value) => value
  ? new Date(`${value}-01T12:00:00`).toLocaleDateString('es-EC', { timeZone: BUSINESS_TIME_ZONE, month: 'long', year: 'numeric' })
  : '';
const timestamp = (value) => value
  ? new Date(value).toLocaleString('es-EC', { timeZone: BUSINESS_TIME_ZONE, dateStyle: 'short', timeStyle: 'short' })
  : '—';
const businessDate = (value) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(value));
  return `${parts.find((part) => part.type === 'year')?.value}-${parts.find((part) => part.type === 'month')?.value}-${parts.find((part) => part.type === 'day')?.value}`;
};
const businessWeekStart = (date) => {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() - ((parsed.getUTCDay() + 6) % 7));
  return parsed.toISOString().slice(0, 10);
};
const daysSinceBusinessDate = (value, todayValue = businessDate(new Date())) => {
  const [year, month, day] = value.split('-').map(Number);
  const [todayYear, todayMonth, todayDay] = todayValue.split('-').map(Number);
  return Math.max(0, Math.round((Date.UTC(todayYear, todayMonth - 1, todayDay) - Date.UTC(year, month - 1, day)) / 86_400_000));
};

async function readAllRows(createQuery) {
  const allRows = [];
  let offset = 0;
  while (true) {
    const { data, error } = await createQuery().range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    const page = data || [];
    allRows.push(...page);
    if (page.length < PAGE_SIZE) return allRows;
    offset += PAGE_SIZE;
  }
}


function FamilyIcon({ familyKey, size = 16 }: { familyKey: ProductFamilyKey; size?: number }) {
  switch (familyKey) {
    case 'gran_formato': return <Layers size={size} />;
    case 'rotulos_corporeos': return <Award size={size} />;
    case 'textil_confeccion': return <PackageCheck size={size} />;
    case 'promocionales_souvenirs': return <Coins size={size} />;
    case 'imprenta_papeleria': return <Receipt size={size} />;
    case 'corte_laser': return <Clock3 size={size} />;
    case 'exhibicion_stands': return <LayoutDashboard size={size} />;
    case 'diseno_creatividad': return <ChartNoAxesCombined size={size} />;
    case 'otros':
    default: return <Wallet size={size} />;
  }
}

type PaymentMethodRow = { method: string; amount: number; count: number; share: number };

function PaymentMethodBreakdown({
  rows,
  selectedMethod,
  onSelect,
}: {
  rows: PaymentMethodRow[];
  selectedMethod: string;
  onSelect: (method: string) => void;
}) {
  const hasPayments = rows.some((row) => row.count > 0);

  return (
    <div className="op-finance-methods" role="group" aria-label="Recaudación por forma de pago; selecciona una forma para filtrar los cobros">
      {rows.map((row) => {
        const selected = selectedMethod === row.method;
        const color = PAYMENT_METHOD_COLORS[row.method] || '#64748b';
        return (
          <button
            key={row.method}
            type="button"
            className={`op-finance-method-row ${selected ? 'is-selected' : ''}`}
            aria-pressed={selected}
            aria-label={`${paymentMethodLabel(row.method)}: ${money(row.amount)}, ${row.count} ${row.count === 1 ? 'cobro' : 'cobros'}, ${row.share.toFixed(0)}% de la recaudación`}
            onClick={() => onSelect(selected ? 'all' : row.method)}
            style={{ '--method-color': color } as React.CSSProperties}
          >
            <span className="op-finance-method-heading">
              <span className="op-finance-method-name"><i aria-hidden="true" />{paymentMethodLabel(row.method)}</span>
              <b>{money(row.amount)}</b>
            </span>
            <span className="op-finance-method-track" aria-hidden="true"><i style={{ width: `${Math.min(100, row.share)}%` }} /></span>
            <small>{row.count ? `${row.count} ${row.count === 1 ? 'cobro' : 'cobros'} · ${row.share.toFixed(0)}%` : 'Sin cobros en el periodo'}</small>
          </button>
        );
      })}
      {!hasPayments && <p className="op-finance-method-empty">No hay cobros registrados en el periodo con estos filtros.</p>}
    </div>
  );
}

export function OperationsFinance() {
  const navigate = useNavigate();
  const location = useLocation();
  const [documentParams] = useSearchParams();
  const { organizationId, hasPermission, user, roles } = useAuth();
  const canManageFinance = hasPermission('finance', 'manage_finance');
  const canManageCashRegisters = canManageCashControl(roles, hasPermission);
  const canManageTeam = hasPermission('team', 'manage_members');
  const canSeePayrollDeductions = hasPermission('personnel', 'view_compensation');
  const canSeeInventoryCosts = hasPermission('inventory_costs', 'view') && hasPermission('inventory_costs', 'view_costs');
  const canSeeRefundSettlements = hasPermission('sales', 'view');
  const canSeeCrm = hasPermission('crm', 'view');
  const canSeeQuotes = hasPermission('quotes', 'view');
  const canSeeCashReconciliation = hasPermission('cash', 'view');
  const canEditSales = hasPermission('sales', 'edit');
  const canDeleteSales = canAdminDeleteSales(roles, hasPermission);
  const canDeleteCash = canAdminDeleteCash(roles, hasPermission);
  const [realtimeStatus, setRealtimeStatus] = useState('connecting');
  const [realtimeRevision, setRealtimeRevision] = useState({ sales: 0, cash: 0, expenses: 0, expensePayments: 0, inventoryCosts: 0, materialCosts: 0, catalogCosts: 0 });
  const realtimePending = useRef(new Set<string>());
  const realtimeFlushTimer = useRef<number | null>(null);
  const [sales, setSales] = useState([]);
  const [saleLinesError, setSaleLinesError] = useState('');
  const [saleLineCostSnapshots, setSaleLineCostSnapshots] = useState<any[]>([]);
  const [saleLineCostsError, setSaleLineCostsError] = useState('');
  const [payments, setPayments] = useState([]);
  const [saleReturns, setSaleReturns] = useState([]);
  const [saleReturnsError, setSaleReturnsError] = useState('');
  const [cashSessions, setCashSessions] = useState([]);
  const [cashSessionMovements, setCashSessionMovements] = useState([]);
  const [cashSessionLoading, setCashSessionLoading] = useState(false);
  const [cashSessionError, setCashSessionError] = useState('');
  const [cashMovementError, setCashMovementError] = useState('');
  const [cashRefreshKey, setCashRefreshKey] = useState(0);
  const [refundSettlements, setRefundSettlements] = useState([]);
  const [refundSettlementError, setRefundSettlementError] = useState('');
  const [expensePayments, setExpensePayments] = useState([]);
  const [expensePaymentsLoading, setExpensePaymentsLoading] = useState(false);
  const [expensePaymentsError, setExpensePaymentsError] = useState('');
  const [advisors, setAdvisors] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customersError, setCustomersError] = useState('');
  const [branches, setBranches] = useState([]);
  const [businessToday, setBusinessToday] = useState(() => businessDate(new Date()));
  const [month, setMonth] = useState(currentMonth);
  const [advisor, setAdvisor] = useState('all');
  const [branch, setBranch] = useState('all');
  const [method, setMethod] = useState('all');
  const [saleOriginFilter, setSaleOriginFilter] = useState('all');
  const [familyFilter, setFamilyFilter] = useState('all');
  const requestedTab = documentParams.get('tab') as FinanceTab;
  const activeTab: FinanceTab = ['resumen', 'ventas', 'cajas', 'flujo', 'cartera', 'costos', 'asesoras', 'todo'].includes(requestedTab)
    ? requestedTab
    : 'resumen';

  const handleTabChange = (tab: FinanceTab) => {
    const params = new URLSearchParams(documentParams);
    if (tab === 'resumen') params.delete('tab');
    else params.set('tab', tab);
    navigate({ pathname: location.pathname, search: params.toString(), hash: '' }, { replace: true });
  };
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (loading || activeTab !== 'cajas' || location.hash !== '#configurar-metas') return;
    const target = document.getElementById('configurar-metas');
    if (target) {
      target.scrollIntoView({ block: 'start' });
      target.focus({ preventScroll: true });
    }
  }, [activeTab, loading, location.hash, location.key]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState('');
  const [inventoryCostSummary, setInventoryCostSummary] = useState<InventoryCostSummary | null>(null);
  const [inventoryCostLoading, setInventoryCostLoading] = useState(false);
  const [inventoryCostError, setInventoryCostError] = useState('');
  const [inventoryCatalogCostSummary, setInventoryCatalogCostSummary] = useState<InventoryCatalogCostSummary | null>(null);
  const [inventoryCatalogCostLoading, setInventoryCatalogCostLoading] = useState(false);
  const [inventoryCatalogCostError, setInventoryCatalogCostError] = useState('');
  const [inventoryCatalogCostRefreshKey, setInventoryCatalogCostRefreshKey] = useState(0);
  const [materialCostSummary, setMaterialCostSummary] = useState<MaterialCostSummary | null>(null);
  const [materialCostLoading, setMaterialCostLoading] = useState(false);
  const [materialCostError, setMaterialCostError] = useState('');
  const [inspectorSessionId, setInspectorSessionId] = useState<string | null>(null);
  const [docSaleTarget, setDocSaleTarget] = useState<{ id: string; code: string } | null>(null);
  const documentSaleId = documentParams.get('saleId');
  useEffect(() => { if (documentSaleId) setDocSaleTarget({ id: documentSaleId, code: 'Venta' }); }, [documentSaleId]);
  const [editingSaleTarget, setEditingSaleTarget] = useState<{ id: string; branchName: string } | null>(null);
  const [adminDeleteTarget, setAdminDeleteTarget] = useState<AdminDeleteTarget | null>(null);
  const [selectedTestSaleIds, setSelectedTestSaleIds] = useState<string[]>([]);
  const [salesSearch, setSalesSearch] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  const triggerFinanceRefresh = (message?: string) => {
    if (message) setActionNotice(message);
    setLoadAttempt((current) => current + 1);
    setCashRefreshKey((current) => current + 1);
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextDate = businessDate(new Date());
      setBusinessToday((current) => current === nextDate ? current : nextDate);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!supabase || !organizationId) {
      setRealtimeStatus('offline');
      return undefined;
    }

    const channel = supabase.channel(`operations-finance-${organizationId}`);
    const sources: Array<{ table: string; areas: Array<keyof typeof realtimeRevision>; enabled?: boolean }> = [
      { table: 'organization_memberships', areas: ['sales'] },
      { table: 'branches', areas: ['sales', 'expenses'], enabled: canManageFinance },
      { table: 'customers', areas: ['sales'] },
      { table: 'suppliers', areas: ['expenses'], enabled: canManageFinance },
      { table: 'personnel_records', areas: ['expenses'], enabled: canSeePayrollDeductions },
      { table: 'personnel_account_links', areas: ['expenses'], enabled: canSeePayrollDeductions },
      { table: 'sales', areas: ['sales', 'inventoryCosts'] },
      { table: 'sale_lines', areas: ['sales'] },
      { table: 'sale_payments', areas: ['sales', 'cash'] },
      { table: 'sale_returns', areas: ['sales'] },
      { table: 'sale_refund_settlements', areas: ['sales', 'cash'], enabled: canSeeRefundSettlements },
      { table: 'finance_expenses', areas: ['expenses'], enabled: canManageFinance },
      { table: 'finance_expense_payments', areas: ['expenses', 'expensePayments'], enabled: canManageFinance },
      { table: 'finance_recurring_templates', areas: ['expenses'], enabled: canManageFinance },
      { table: 'finance_recurring_occurrences', areas: ['expenses'], enabled: canManageFinance },
      { table: 'finance_payroll_deductions', areas: ['expenses'], enabled: canSeePayrollDeductions },
      { table: 'finance_budgets', areas: ['expenses'], enabled: canManageFinance },
      { table: 'purchase_orders', areas: ['expenses'], enabled: canManageFinance },
      { table: 'purchase_order_lines', areas: ['expenses'], enabled: canManageFinance },
      { table: 'purchase_receipts', areas: ['expenses'], enabled: canManageFinance },
      { table: 'purchase_receipt_lines', areas: ['expenses'], enabled: canManageFinance },
      { table: 'cash_sessions', areas: ['cash'], enabled: canSeeCashReconciliation },
      { table: 'cash_session_movements', areas: ['cash'], enabled: canSeeCashReconciliation },
      { table: 'cash_registers', areas: ['cash'] },
      { table: 'cash_register_weekly_goals', areas: ['cash'] },
      { table: 'inventory_variants', areas: ['catalogCosts'], enabled: canSeeInventoryCosts },
      { table: 'inventory_items', areas: ['catalogCosts'], enabled: canSeeInventoryCosts },
      { table: 'inventory_item_costs', areas: ['catalogCosts'], enabled: canSeeInventoryCosts },
      { table: 'sale_line_cost_snapshots', areas: ['inventoryCosts'], enabled: canSeeInventoryCosts },
      { table: 'inventory_movement_cost_snapshots', areas: ['materialCosts'], enabled: canSeeInventoryCosts },
    ];

    sources.filter((source) => source.enabled !== false).forEach((source) => {
      channel.on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: source.table,
        filter: `organization_id=eq.${organizationId}`,
      }, () => {
        source.areas.forEach((area) => realtimePending.current.add(area));
        if (realtimeFlushTimer.current !== null) return;
        realtimeFlushTimer.current = window.setTimeout(() => {
          const changedAreas = new Set(realtimePending.current);
          realtimePending.current.clear();
          realtimeFlushTimer.current = null;
          setRealtimeRevision((current) => Object.fromEntries(
            Object.entries(current).map(([area, revision]) => [area, revision + (changedAreas.has(area as keyof typeof current) ? 1 : 0)]),
          ) as typeof current);
        }, 350);
      });
    });

    channel.subscribe((status) => {
      setRealtimeStatus(status === 'SUBSCRIBED' ? 'live' : status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' ? 'reconnecting' : 'connecting');
    });
    return () => {
      if (realtimeFlushTimer.current !== null) window.clearTimeout(realtimeFlushTimer.current);
      realtimeFlushTimer.current = null;
      realtimePending.current.clear();
      void supabase.removeChannel(channel);
    };
  }, [organizationId, canManageFinance, canSeePayrollDeductions, canSeeInventoryCosts, canSeeCashReconciliation]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setHasLoaded(false);
      setError('');
      setSaleLinesError('');
      setSaleLineCostSnapshots([]);
      setSaleLineCostsError('');
      if (!supabase) {
        setError('La conexión con la base de datos no está disponible.');
        setLoading(false);
        return;
      }
      if (!organizationId) {
        setError('Esta cuenta no tiene una organización asignada.');
        setLoading(false);
        return;
      }

      setRefundSettlementError('');
      setSaleReturnsError('');
      try {
        const [salesRows, paymentRows, teamResult, branchResult, customersResult] = await Promise.all([
          readAllRows(() => supabase
            .from('sales')
            .select(`id,sale_code,status,subtotal,discount_total,total,note,created_at,branch_id,advisor_id,created_by,customer_id${canSeeQuotes ? ',central_quote_id' : ''},customers(${canSeeCrm ? 'full_name,preferences' : 'full_name'})`)
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false })),
          readAllRows(() => supabase
            .from('sale_payments')
            .select(canSeeCashReconciliation
              ? 'id,sale_id,amount,method,created_by,created_at,cash_session_id'
              : 'id,sale_id,amount,method,created_by,created_at')
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false })),
          hasPermission('team', 'view')
            ? supabase.rpc('list_visualcorp_team_members')
            : Promise.resolve({ data: [], error: null }),
          supabase
            .from('branches')
            .select('id,code,name')
            .eq('organization_id', organizationId)
            .eq('active', true)
            .order('name'),
          canSeeCrm
            ? readAllRows(() => supabase.from('customers').select('id,full_name,phone').eq('organization_id', organizationId).order('full_name'))
              .then((data) => ({ data, error: null }))
              .catch((loadError) => ({ data: [], error: loadError }))
            : Promise.resolve({ data: [], error: null }),
        ]);

        if (branchResult.error) throw branchResult.error;
        let enrichedSales = salesRows;
        let productLineError = '';
        let productCostSnapshots: any[] = [];
        let productCostLoadError = '';
        try {
          const today = businessDate(new Date());
          const weekStart = businessWeekStart(today);
          const weekEnd = new Date(`${weekStart}T12:00:00Z`);
          weekEnd.setUTCDate(weekEnd.getUTCDate() + 6);
          const weekEndDate = weekEnd.toISOString().slice(0, 10);
          const insightSales = salesRows.filter((sale) => sale.status === 'confirmed' && (
            (!month || monthInBusinessTimeZone(sale.created_at) === month)
            || (businessDate(sale.created_at) >= weekStart && businessDate(sale.created_at) <= weekEndDate)
          ));
          const insightSaleIds = insightSales.map((sale) => sale.id);
          const lineBatches = [];
          for (let index = 0; index < insightSaleIds.length; index += 250) lineBatches.push(insightSaleIds.slice(index, index + 250));
          const lineRowsByBatch = await Promise.all(lineBatches.map((saleIds) => readAllRows(() => supabase
            .from('sale_lines')
            .select('id,sale_id,variant_id,catalog_product_id,sku_snapshot,description_snapshot,quantity,fulfilled_quantity,unit_price,line_total')
            .eq('organization_id', organizationId)
            .in('sale_id', saleIds)
            .order('sale_id')
            .order('id'))));
          const linesBySale = new Map<string, any[]>();
          const lineRows = lineRowsByBatch.flat();
          lineRows.forEach((line) => {
            const lines = linesBySale.get(line.sale_id) || [];
            lines.push(line);
            linesBySale.set(line.sale_id, lines);
          });
          enrichedSales = salesRows.map((sale) => ({ ...sale, sale_lines: linesBySale.get(sale.id) || [] }));
          if (canSeeInventoryCosts && lineRows.length) {
            const lineIds = lineRows.map((line) => line.id);
            const costBatches = [];
            for (let index = 0; index < lineIds.length; index += 250) costBatches.push(lineIds.slice(index, index + 250));
            try {
              const costRows = await Promise.all(costBatches.map((ids) => readAllRows(() => supabase
                .from('sale_line_cost_snapshots')
                .select('sale_line_id,source_kind,unit_cost_snapshot,cost_total_snapshot')
                .eq('organization_id', organizationId)
                .in('sale_line_id', ids))));
              productCostSnapshots = costRows.flat();
            } catch (costError) {
              productCostLoadError = costError?.message || 'No se pudieron cargar los costos reales de las líneas.';
            }
          }
        } catch (lineLoadError) {
          productLineError = lineLoadError?.message || 'No se pudieron cargar las líneas de producto.';
        }
        if (active) {
          setSales(enrichedSales);
          setSaleLinesError(productLineError);
          setSaleLineCostSnapshots(productCostSnapshots);
          setSaleLineCostsError(productCostLoadError);
          setPayments(paymentRows);
          setAdvisors(teamResult.error ? [] : teamResult.data || []);
          setBranches(branchResult.data || []);
          setCustomers(customersResult.data || []);
          setCustomersError(customersResult.error?.message || '');
        }
        try {
          const returnRows = await readAllRows(() => supabase
            .from('sale_returns')
            .select('id,sale_id,kind,refund_amount,refund_status,sale_return_lines(quantity,disposition,sale_lines(id,unit_price))')
            .eq('organization_id', organizationId)
            .order('created_at', { ascending: false }));
          if (active) setSaleReturns(returnRows);
        } catch (returnLoadError) {
          if (active) {
            setSaleReturns([]);
            setSaleReturnsError(returnLoadError?.message || 'No se pudieron cargar las devoluciones; los saldos ajustados no están disponibles.');
          }
        }
        if (canSeeRefundSettlements) {
          try {
            const refundRows = await readAllRows(() => supabase
              .from('sale_refund_settlements')
              .select('id,return_id,return_code,sale_id,branch_id,amount,method,reference,cash_session_id,settled_at,settled_by')
              .eq('organization_id', organizationId)
              .order('settled_at', { ascending: false }));
            if (active) setRefundSettlements(refundRows);
          } catch (refundLoadError) {
            if (active) {
              setRefundSettlements([]);
              setRefundSettlementError(refundLoadError?.message || 'No se pudieron cargar los reembolsos liquidados.');
            }
          }
        } else if (active) {
          setRefundSettlements([]);
        }
        if (active) setHasLoaded(true);
      } catch (loadError) {
        if (active) setError(loadError?.message || 'No se pudieron cargar las ventas y los pagos.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => { active = false; };
  }, [organizationId, hasPermission, canSeeCrm, canSeeInventoryCosts, canSeeRefundSettlements, canSeeCashReconciliation, realtimeRevision.sales, realtimeRevision.inventoryCosts, loadAttempt, month]);

  useEffect(() => {
    let active = true;
    const range = businessMonthRange(month);
    if (!canManageFinance || !supabase || !organizationId || !range) {
      setExpensePayments([]);
      setExpensePaymentsError('');
      setExpensePaymentsLoading(false);
      return () => { active = false; };
    }
    setExpensePaymentsLoading(true);
    setExpensePaymentsError('');
    const trendRange = businessMonthRange(shiftBusinessMonth(month, -5));
    void readAllRows(() => supabase
      .from('finance_expense_payments')
      .select('id,amount,method,paid_at,reference,finance_expenses!inner(description,category,branch_id,reference)')
      .eq('organization_id', organizationId)
      .gte('paid_at', trendRange?.start || range.start)
      .lt('paid_at', range.end)
      .order('paid_at', { ascending: false })
      .order('id'))
      .then((rows) => {
        if (!active) return;
        setExpensePayments(rows);
        setExpensePaymentsLoading(false);
      }, (cause) => {
        if (!active) return;
        setExpensePayments([]);
        setExpensePaymentsError(cause?.message || 'No se pudieron cargar los pagos de egresos.');
        setExpensePaymentsLoading(false);
      });
    return () => { active = false; };
  }, [organizationId, canManageFinance, month, realtimeRevision.expensePayments]);

  useEffect(() => {
    let active = true;
    if (!canSeeCashReconciliation) {
      setCashSessions([]);
      setCashSessionMovements([]);
      setCashSessionError('');
      setCashMovementError('');
      setCashSessionLoading(false);
      return () => { active = false; };
    }
    if (!supabase || !organizationId) {
      setCashSessions([]);
      setCashSessionMovements([]);
      setCashMovementError('');
      setCashSessionError(!supabase ? 'La conexión con la base de datos no está disponible.' : 'Esta cuenta no tiene una organización asignada.');
      setCashSessionLoading(false);
      return () => { active = false; };
    }

    setCashSessionLoading(true);
    setCashSessionError('');
    setCashMovementError('');
    const loadCashSessions = async () => {
      try {
        let openQuery = () => supabase.from('cash_sessions')
          .select('id,branch_id,status,opening_cash,opened_by,opened_at,expected_cash,counted_cash,difference,closed_by,closed_at')
          .eq('organization_id', organizationId)
          .eq('status', 'open')
          .order('opened_at', { ascending: false })
          .order('id');
        let closedQuery = () => supabase.from('cash_sessions')
          .select('id,branch_id,status,opening_cash,opened_by,opened_at,expected_cash,counted_cash,difference,closed_by,closed_at')
          .eq('organization_id', organizationId)
          .eq('status', 'closed')
          .order('closed_at', { ascending: false })
          .order('id');
        if (branch !== 'all') {
          const selectedBranch = branch;
          const baseOpenQuery = openQuery;
          const baseClosedQuery = closedQuery;
          openQuery = () => baseOpenQuery().eq('branch_id', selectedBranch);
          closedQuery = () => baseClosedQuery().eq('branch_id', selectedBranch);
        }
        if (month) {
          const [year, monthNumber] = month.split('-').map(Number);
          const start = new Date(Date.UTC(year, monthNumber - 1, 1, 5)).toISOString();
          const end = new Date(Date.UTC(year, monthNumber, 1, 5)).toISOString();
          const baseClosedQuery = closedQuery;
          closedQuery = () => baseClosedQuery().gte('closed_at', start).lt('closed_at', end);
        }
        const [openRows, closedRows] = await Promise.all([
          readAllRows(openQuery),
          readAllRows(closedQuery),
        ]);
        if (!active) return;
        // Separate PostgREST requests can observe a session on both sides of a
        // concurrent close. Keep one row per session and prefer its closed state.
        const sessionsById = new Map<string, any>();
        [...openRows, ...closedRows].forEach((session) => {
          const current = sessionsById.get(session.id);
          if (!current || session.status === 'closed') sessionsById.set(session.id, session);
        });
        const sessions = [...sessionsById.values()];
        setCashSessions(sessions);
        const openSessionIds = sessions.filter((session) => session.status === 'open').map((session) => session.id);
        if (!openSessionIds.length) {
          setCashSessionMovements([]);
          return;
        }
        try {
          const movements = await readAllRows(() => supabase
            .from('cash_session_movements')
            .select('id,session_id,direction,amount,created_at')
            .eq('organization_id', organizationId)
            .eq('voided', false)
            .in('session_id', openSessionIds)
            .order('created_at', { ascending: false })
            .order('id'));
          if (!active) return;
          setCashSessionMovements(movements);
        } catch (movementError) {
          if (!active) return;
          setCashSessionMovements([]);
          setCashMovementError(movementError?.message || 'No se pudieron cargar los movimientos manuales.');
        }
      } catch (loadError) {
        if (active) {
          setCashSessionError(loadError?.message || 'No se pudieron cargar los cierres de Caja.');
          setCashSessions([]);
          setCashSessionMovements([]);
        }
      } finally {
        if (active) setCashSessionLoading(false);
      }
    };
    void loadCashSessions();
    return () => { active = false; };
  }, [organizationId, canSeeCashReconciliation, month, branch, cashRefreshKey, realtimeRevision.cash]);

  useEffect(() => {
    let active = true;
    if (!canSeeInventoryCosts || !supabase || !organizationId || !month) {
      setInventoryCostSummary(null);
      setInventoryCostError('');
      return () => { active = false; };
    }
    setInventoryCostLoading(true);
    setInventoryCostError('');
    void supabase.rpc('get_finance_inventory_cost_summary', {
      p_month: `${month}-01`,
      p_branch_id: branch === 'all' ? null : branch,
      p_advisor_id: advisor === 'all' ? null : advisor,
    }).then(({ data, error: summaryError }) => {
      if (!active) return;
      if (summaryError) {
        setInventoryCostError(summaryError.message || 'No se pudo consultar el costo capturado de inventario.');
        setInventoryCostSummary(null);
      } else {
        setInventoryCostSummary(data);
      }
      setInventoryCostLoading(false);
    }, (cause) => {
      if (!active) return;
      setInventoryCostError(cause instanceof Error ? cause.message : 'No se pudo consultar el costo capturado de inventario.');
      setInventoryCostSummary(null);
      setInventoryCostLoading(false);
    });
    return () => { active = false; };
  }, [organizationId, canSeeInventoryCosts, month, branch, advisor, realtimeRevision.inventoryCosts]);

  useEffect(() => {
    let active = true;
    if (!canSeeInventoryCosts || !supabase || !organizationId) {
      setInventoryCatalogCostSummary(null);
      setInventoryCatalogCostError('');
      setInventoryCatalogCostLoading(false);
      return () => { active = false; };
    }
    setInventoryCatalogCostLoading(true);
    setInventoryCatalogCostError('');
    void readAllRows(() => supabase
      .from('inventory_variants')
      .select('id,item_id,sku,label,inventory_items!inner(id,sku,name,active),inventory_item_costs(variant_id)')
      .eq('organization_id', organizationId)
      .eq('active', true)
      .eq('inventory_items.active', true)
      .order('sku')
      .order('id'))
      .then((rows) => {
        if (!active) return;
        const variants = rows.map((variant) => ({
          ...variant,
          inventory_item: Array.isArray(variant.inventory_items) ? variant.inventory_items[0] : variant.inventory_items,
        }));
        const missingVariants = variants.filter((variant) => (
          Array.isArray(variant.inventory_item_costs)
            ? variant.inventory_item_costs.length === 0
            : !variant.inventory_item_costs
        ));
        setInventoryCatalogCostSummary({
          active_variants: variants.length,
          configured_variants: variants.length - missingVariants.length,
          missing_variants: missingVariants,
        });
        setInventoryCatalogCostLoading(false);
      }, (cause) => {
        if (!active) return;
        setInventoryCatalogCostError(cause instanceof Error ? cause.message : 'No se pudieron consultar los costos vigentes del inventario.');
        setInventoryCatalogCostSummary(null);
        setInventoryCatalogCostLoading(false);
      });
    return () => { active = false; };
  }, [organizationId, canSeeInventoryCosts, inventoryCatalogCostRefreshKey, realtimeRevision.catalogCosts]);

  useEffect(() => {
    let active = true;
    if (!canSeeInventoryCosts || !supabase || !organizationId || !month) {
      setMaterialCostSummary(null);
      setMaterialCostError('');
      setMaterialCostLoading(false);
      return () => { active = false; };
    }
    setMaterialCostLoading(true);
    setMaterialCostError('');
    void Promise.resolve(supabase.rpc('get_finance_material_cost_summary', {
      p_month: `${month}-01`,
      p_branch_id: branch === 'all' ? null : branch,
      p_advisor_id: advisor === 'all' ? null : advisor,
    })).then(({ data, error: summaryError }) => {
      if (!active) return;
      if (summaryError) {
        setMaterialCostError(summaryError.message || 'No se pudo consultar el costo capturado de materiales.');
        setMaterialCostSummary(null);
      } else {
        setMaterialCostSummary(data);
      }
      setMaterialCostLoading(false);
    }, (cause) => {
      if (!active) return;
      setMaterialCostError(cause instanceof Error ? cause.message : 'No se pudo consultar el costo capturado de materiales.');
      setMaterialCostSummary(null);
      setMaterialCostLoading(false);
    });
    return () => { active = false; };
  }, [organizationId, canSeeInventoryCosts, month, branch, advisor, realtimeRevision.materialCosts]);

  const advisorNames = useMemo(() => new Map(advisors.map((person) => [
    person.user_id,
    normalizePersonName(person.full_name) || person.email || `Usuario ${String(person.user_id).slice(0, 8)}`,
  ])), [advisors]);
  const financeAdvisorOptions = [...new Map(
    advisors
      .filter(isSalesAdvisor)
      .map((person) => [person.user_id, person]),
  ).values()];
  const salesById = useMemo(() => new Map(sales.map((sale) => [sale.id, sale])), [sales]);
  const paymentsBySale = useMemo(() => payments.reduce((totals, payment) => {
    totals.set(payment.sale_id, (totals.get(payment.sale_id) || 0) + Number(payment.amount || 0));
    return totals;
  }, new Map()), [payments]);
  const returnsBySale = useMemo(() => saleReturns.reduce((totals, saleReturn) => {
    const current = totals.get(saleReturn.sale_id) || { returnedValue: 0, settledRefund: 0, pendingRefund: 0, count: 0 };
    const sale = salesById.get(saleReturn.sale_id);
    const subtotal = Number(sale?.subtotal || 0);
    const discountRate = subtotal > 0 ? Math.min(1, Number(sale?.discount_total || 0) / subtotal) : 0;
    const lines = Array.isArray(saleReturn.sale_return_lines) ? saleReturn.sale_return_lines : [];
    const returnedValue = saleReturn.kind === 'cancellation' ? 0 : lines.reduce((sum, line) => {
      const saleLine = Array.isArray(line.sale_lines) ? line.sale_lines[0] : line.sale_lines;
      return sum + Number(line.quantity || 0) * Number(saleLine?.unit_price || 0) * (1 - discountRate);
    }, 0);
    current.returnedValue += returnedValue;
    current.settledRefund += saleReturn.refund_status === 'refunded' ? Number(saleReturn.refund_amount || 0) : 0;
    current.pendingRefund += saleReturn.refund_status === 'pending' ? Number(saleReturn.refund_amount || 0) : 0;
    current.count += 1;
    totals.set(saleReturn.sale_id, current);
    return totals;
  }, new Map()), [saleReturns, salesById]);
  const branchNames = useMemo(() => new Map(branches.map((item) => [item.id, item.name])), [branches]);
  const branchName = (id) => branchNames.get(id) || 'Sucursal';
  const cashMovementTotals = useMemo(() => cashSessionMovements.reduce((totals, movement) => {
    const amount = Number(movement.amount || 0) * (movement.direction === 'in' ? 1 : -1);
    totals.set(movement.session_id, (totals.get(movement.session_id) || 0) + amount);
    return totals;
  }, new Map()), [cashSessionMovements]);
  const cashPaymentTotals = useMemo(() => payments.reduce((totals, payment) => {
    if (payment.method === 'cash' && payment.cash_session_id) {
      totals.set(payment.cash_session_id, (totals.get(payment.cash_session_id) || 0) + Number(payment.amount || 0));
    }
    return totals;
  }, new Map()), [payments]);

  const saleMatchesFamily = (sale: any, targetFamily: string) => {
    if (targetFamily === 'all') return true;
    const lines = sale.sale_lines || [];
    if (!lines.length) return targetFamily === 'otros';
    return lines.some((line: any) => classifyLineToFamily(line) === targetFamily);
  };

  const saleMatchesAdvisor = (sale: any) => advisor === 'all'
    || (advisor === 'unassigned' ? !sale.advisor_id : sale.advisor_id === advisor);
  const saleMatchesOrigin = (sale: any) => {
    if (saleOriginFilter === 'all' || !canSeeQuotes) return true;
    const hasQuote = Boolean(sale.central_quote_id);
    return saleOriginFilter === 'quote' ? hasQuote : !hasQuote;
  };
  const selectedMethodMatches = (value: string) => method === 'all' || normalizePaymentMethod(value) === method;

  const salesFamilyBreakdown = useMemo(() => {
    const baseSales = sales.filter((sale) => (
      sale.status === 'confirmed'
      && (!month || monthInBusinessTimeZone(sale.created_at) === month)
      && saleMatchesAdvisor(sale)
      && (branch === 'all' || sale.branch_id === branch)
      && saleMatchesOrigin(sale)
    ));
    const totalBaseSold = baseSales.reduce((sum, sale) => sum + netSaleAmount(sale, returnsBySale), 0);

    const familyStats = new Map<ProductFamilyKey, {
      family: ProductFamily;
      totalAmount: number;
      totalUnits: number;
      linesCount: number;
      salesCount: number;
      saleIds: Set<string>;
    }>();

    PRODUCT_FAMILIES.forEach((fam) => {
      familyStats.set(fam.key, {
        family: fam,
        totalAmount: 0,
        totalUnits: 0,
        linesCount: 0,
        salesCount: 0,
        saleIds: new Set<string>(),
      });
    });

    baseSales.forEach((sale) => {
      const lines = sale.sale_lines || [];
      const subtotal = Number(sale.subtotal || 0);
      const discountRate = subtotal > 0 ? Math.min(1, Number(sale.discount_total || 0) / subtotal) : 0;
      const saleNet = netSaleAmount(sale, returnsBySale);

      if (!lines.length) {
        const otros = familyStats.get('otros')!;
        otros.totalAmount += saleNet;
        otros.totalUnits += 1;
        otros.linesCount += 1;
        otros.saleIds.add(sale.id);
        return;
      }

      lines.forEach((line: any) => {
        const famKey = classifyLineToFamily(line);
        const stat = familyStats.get(famKey) || familyStats.get('otros')!;
        const netLine = Number(line.line_total || (Number(line.quantity || 1) * Number(line.unit_price || 0))) * (1 - discountRate);
        stat.totalAmount += netLine;
        stat.totalUnits += Number(line.quantity || 0);
        stat.linesCount += 1;
        stat.saleIds.add(sale.id);
      });
    });

    const rows = [...familyStats.values()]
      .map((stat) => ({
        ...stat,
        salesCount: stat.saleIds.size,
        percentage: totalBaseSold > 0 ? Math.max(0, (stat.totalAmount / totalBaseSold) * 100) : 0,
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount || b.salesCount - a.salesCount);

    return {
      totalBaseSold,
      rows,
      activeRows: rows.filter((r) => r.totalAmount > 0 || r.salesCount > 0),
    };
  }, [sales, month, advisor, branch, saleOriginFilter, canSeeQuotes, returnsBySale]);

  const salesInPeriod = useMemo(() => sales.filter((sale) => (
    sale.status === 'confirmed'
    && (!month || monthInBusinessTimeZone(sale.created_at) === month)
    && saleMatchesAdvisor(sale)
    && (branch === 'all' || sale.branch_id === branch)
    && saleMatchesOrigin(sale)
    && (familyFilter === 'all' || saleMatchesFamily(sale, familyFilter))
  )), [sales, month, advisor, branch, saleOriginFilter, canSeeQuotes, familyFilter]);
  const selectedIds = useMemo(() => new Set(salesInPeriod.map((sale) => sale.id)), [salesInPeriod]);
  const isProbableTestSaleRecord = (sale: any) => {
    const lineText = (sale?.sale_lines || []).map((l: any) => l?.description_snapshot || '').join(' ');
    const haystack = `${sale?.sale_code || ''} ${sale?.customers?.full_name || ''} ${sale?.note || ''} ${lineText}`.toLowerCase();
    return (
      haystack.includes('prueba')
      || haystack.includes('test')
      || haystack.includes('ejemplo')
      || haystack.includes('demo')
      || Number(sale?.total || 0) <= 1
    );
  };
  const sortedPeriodSales = useMemo(() => {
    const query = salesSearch.trim().toLowerCase();
    return [...salesInPeriod]
      .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
      .filter((sale) => {
        if (!query) return true;
        const lineText = (sale.sale_lines || []).map((l: any) => l?.description_snapshot || '').join(' ');
        const haystack = `${sale.sale_code || ''} ${sale.customers?.full_name || ''} ${sale.note || ''} ${lineText}`.toLowerCase();
        return haystack.includes(query);
      });
  }, [salesInPeriod, salesSearch]);
  const selectedBulkSales = useMemo(
    () => salesInPeriod.filter((sale) => selectedTestSaleIds.includes(sale.id)),
    [salesInPeriod, selectedTestSaleIds],
  );
  const salesMatchingTeamAndBranch = useMemo(() => sales.filter((sale) => (
    sale.status === 'confirmed'
    && saleMatchesAdvisor(sale)
    && (branch === 'all' || sale.branch_id === branch)
    && saleMatchesOrigin(sale)
    && (familyFilter === 'all' || saleMatchesFamily(sale, familyFilter))
  )), [sales, advisor, branch, saleOriginFilter, canSeeQuotes, familyFilter]);
  const openReceivables = useMemo(() => salesMatchingTeamAndBranch.flatMap((sale) => {
    const total = Number(sale.total || 0);
    const returns = returnsBySale.get(sale.id) || { returnedValue: 0, settledRefund: 0, pendingRefund: 0, count: 0 };
    const adjustedTotal = Math.max(0, total - returns.returnedValue);
    const collected = Number(paymentsBySale.get(sale.id) || 0) - returns.settledRefund;
    const balance = Math.max(0, adjustedTotal - collected);
    const customerCredit = Math.max(0, collected - adjustedTotal);
    if (balance < 0.005 && customerCredit < 0.005) return [];
    return [{ sale, total, adjustedTotal, returnedValue: returns.returnedValue, settledRefund: returns.settledRefund, pendingRefund: returns.pendingRefund, returnCount: returns.count, collected, balance, customerCredit, ageDays: daysSinceBusinessDate(sale.created_at) }];
  }).sort((a, b) => b.ageDays - a.ageDays || b.balance - a.balance), [salesMatchingTeamAndBranch, paymentsBySale, returnsBySale]);
  const receivableAging = useMemo(() => {
    const buckets = [
      { label: '0–7 días', min: 0, max: 7, amount: 0, count: 0 },
      { label: '8–30 días', min: 8, max: 30, amount: 0, count: 0 },
      { label: '31–60 días', min: 31, max: 60, amount: 0, count: 0 },
      { label: 'Más de 60 días', min: 61, max: Number.POSITIVE_INFINITY, amount: 0, count: 0 },
    ];
    openReceivables.forEach((item) => {
      const bucket = buckets.find((entry) => item.ageDays >= entry.min && item.ageDays <= entry.max);
      if (bucket) {
        bucket.amount += item.balance;
        bucket.count += 1;
      }
    });
    return buckets;
  }, [openReceivables]);
  const receivablesWithBalance = useMemo(() => openReceivables.filter(({ balance }) => balance > 0.005), [openReceivables]);
  const customerCredits = useMemo(() => openReceivables.filter(({ customerCredit }) => customerCredit > 0.005), [openReceivables]);
  const receivablesWithoutCrm = useMemo(() => receivablesWithBalance.filter(({ sale }) => !sale.customer_id), [receivablesWithBalance]);
  const receivablesWithoutCrmAmount = receivablesWithoutCrm.reduce((sum, item) => sum + item.balance, 0);
  const customerRevenueAnalysis = useMemo(() => {
    const byCustomer = new Map();
    const returnedUnitsBySaleLine = new Map<string, number>();
    saleReturns.forEach((saleReturn) => {
      if (saleReturn.kind === 'cancellation') return;
      (saleReturn.sale_return_lines || []).forEach((returnLine) => {
        const saleLine = Array.isArray(returnLine.sale_lines) ? returnLine.sale_lines[0] : returnLine.sale_lines;
        if (!saleLine?.id) return;
        returnedUnitsBySaleLine.set(saleLine.id, (returnedUnitsBySaleLine.get(saleLine.id) || 0) + Number(returnLine.quantity || 0));
      });
    });
    let unlinkedSales = 0;
    let unlinkedRevenue = 0;
    let linkedRevenue = 0;
    let websiteOriginRevenue = 0;
    let websiteOriginSales = 0;
    const websiteOriginCustomers = new Set<string>();
    salesInPeriod.forEach((sale) => {
      const returns = returnsBySale.get(sale.id) || { returnedValue: 0, settledRefund: 0 };
      const adjustedTotal = Math.max(0, Number(sale.total || 0) - returns.returnedValue);
      const collected = Number(paymentsBySale.get(sale.id) || 0) - returns.settledRefund;
      const openBalance = Math.max(0, adjustedTotal - collected);
      if (!sale.customer_id) {
        unlinkedSales += 1;
        unlinkedRevenue += adjustedTotal;
        return;
      }
      const customer = byCustomer.get(sale.customer_id) || {
        id: sale.customer_id,
        name: sale.customers?.full_name || 'Cliente sin nombre',
        sales: 0,
        revenue: 0,
        openBalance: 0,
        productUnits: new Map<string, { label: string; units: number; saleIds: Set<string> }>(),
      };
      customer.sales += 1;
      customer.revenue += adjustedTotal;
      customer.openBalance += openBalance;
      (sale.sale_lines || []).forEach((line) => {
        if (!line.catalog_product_id && !line.variant_id && !line.sku_snapshot) return;
        const productKey = line.catalog_product_id || line.variant_id || line.sku_snapshot;
        const product = customer.productUnits.get(productKey) || { label: line.description_snapshot || 'Producto sin descripción', units: 0, saleIds: new Set<string>() };
        const netUnits = Math.max(0, Number(line.quantity || 0) - (line.id ? returnedUnitsBySaleLine.get(line.id) || 0 : 0));
        product.units += netUnits;
        if (netUnits > 0) product.saleIds.add(sale.id);
        customer.productUnits.set(productKey, product);
      });
      byCustomer.set(sale.customer_id, customer);
      linkedRevenue += adjustedTotal;
      if (sale.customers?.preferences?.source === 'solicitud web') {
        websiteOriginRevenue += adjustedTotal;
        websiteOriginSales += 1;
        websiteOriginCustomers.add(sale.customer_id);
      }
    });
    const rankedCustomers = [...byCustomer.values()].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name, 'es'));
    const topCustomers = rankedCustomers.slice(0, 5).map((customer) => {
      const topProduct = [...customer.productUnits.values()].sort((a, b) => b.saleIds.size - a.saleIds.size || b.units - a.units || a.label.localeCompare(b.label, 'es'))[0];
      return {
        ...customer,
        topProduct: topProduct?.label || '',
        topProductSales: topProduct?.saleIds.size || 0,
      };
    });
    const topFiveRevenue = topCustomers.reduce((sum, customer) => sum + customer.revenue, 0);
    return {
      customers: rankedCustomers.length,
      repeatCustomers: rankedCustomers.filter((customer) => customer.sales > 1).length,
      linkedRevenue,
      unlinkedRevenue,
      unlinkedSales,
      websiteOriginRevenue,
      websiteOriginSales,
      websiteOriginCustomers: websiteOriginCustomers.size,
      topCustomers,
      topFiveShare: linkedRevenue > 0 ? topFiveRevenue / linkedRevenue : 0,
    };
  }, [salesInPeriod, returnsBySale, paymentsBySale, saleReturns]);
  const quoteSalesAnalysis = useMemo(() => {
    const linkedSales = salesInPeriod.filter((sale) => Boolean(sale.central_quote_id));
    const quoteIds = new Set(linkedSales.map((sale) => sale.central_quote_id));
    const netSalesValue = linkedSales.reduce((sum, sale) => {
      const returnedValue = returnsBySale.get(sale.id)?.returnedValue || 0;
      return sum + Math.max(0, Number(sale.total || 0) - returnedValue);
    }, 0);
    return {
      sales: linkedSales.length,
      quotes: quoteIds.size,
      netSalesValue,
      salesShare: salesInPeriod.length ? linkedSales.length / salesInPeriod.length : 0,
    };
  }, [salesInPeriod, returnsBySale]);
  const paymentSaleIds = useMemo(() => new Set(salesMatchingTeamAndBranch.map((sale) => sale.id)), [salesMatchingTeamAndBranch]);
  const salesInScope = useMemo(() => sales.filter((sale) => (
    saleMatchesAdvisor(sale)
    && (branch === 'all' || sale.branch_id === branch)
    && saleMatchesOrigin(sale)
    && (familyFilter === 'all' || saleMatchesFamily(sale, familyFilter))
  )), [sales, advisor, branch, saleOriginFilter, canSeeQuotes, familyFilter]);
  const salesInScopeIds = useMemo(() => new Set(salesInScope.map((sale) => sale.id)), [salesInScope]);
  const paymentsInPeriodAllMethods = useMemo(() => payments.filter((payment) => (
    paymentSaleIds.has(payment.sale_id)
    && (!month || monthInBusinessTimeZone(payment.created_at) === month)
  )), [payments, paymentSaleIds, month]);
  const paymentsInPeriod = useMemo(() => paymentsInPeriodAllMethods.filter((payment) => (
    selectedMethodMatches(payment.method)
  )), [paymentsInPeriodAllMethods, method]);

  const totalSold = salesInPeriod.reduce((sum, sale) => sum + netSaleAmount(sale, returnsBySale), 0);
  const totalCollected = paymentsInPeriod.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const outstanding = salesInPeriod.reduce((sum, sale) => (
    sum + Math.max(0,
      Math.max(0, Number(sale.total || 0) - (returnsBySale.get(sale.id)?.returnedValue || 0))
      - ((paymentsBySale.get(sale.id) || 0) - (returnsBySale.get(sale.id)?.settledRefund || 0)),
    )
  ), 0);
  const periodSalesWithBalance = salesInPeriod.filter((sale) => (
    Math.max(0,
      Math.max(0, Number(sale.total || 0) - (returnsBySale.get(sale.id)?.returnedValue || 0))
      - ((paymentsBySale.get(sale.id) || 0) - (returnsBySale.get(sale.id)?.settledRefund || 0)),
    ) > 0.005
  )).length;
  const collectedFromPeriodSales = Math.max(0, totalSold - outstanding);
  const periodSalesCollectionRate = saleReturnsError || totalSold <= 0
    ? null
    : Math.min(100, Math.round((collectedFromPeriodSales / totalSold) * 100));
  const posCashInflows = payments.filter((payment) => (
    salesInScopeIds.has(payment.sale_id)
    && (!month || monthInBusinessTimeZone(payment.created_at) === month)
    && selectedMethodMatches(payment.method)
  ));
  const refundsSettledInPeriod = refundSettlements.filter((refund) => (
    salesInScopeIds.has(refund.sale_id)
    && (!month || monthInBusinessTimeZone(refund.settled_at) === month)
    && selectedMethodMatches(refund.method)
  ));
  const posRefundOutflow = refundsSettledInPeriod.reduce((sum, refund) => sum + Number(refund.amount || 0), 0);
  const posCashInflow = posCashInflows.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const posNetCashFlow = posCashInflow - posRefundOutflow;
  const operatingCashflow = useMemo(() => {
    const paymentsInPeriod = payments.filter((payment) => (
      (!month || monthInBusinessTimeZone(payment.created_at) === month)
      && (branch === 'all' || salesById.get(payment.sale_id)?.branch_id === branch)
    ));
    const refundsInPeriod = refundSettlements.filter((refund) => (
      (!month || monthInBusinessTimeZone(refund.settled_at) === month)
      && (branch === 'all' || refund.branch_id === branch)
    ));
    const expensesInPeriod = expensePayments.filter((payment) => (
      (!month || monthInBusinessTimeZone(payment.paid_at) === month)
      && (branch === 'all' || payment.finance_expenses?.branch_id === branch)
    ));
    const collections = paymentsInPeriod.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const refunds = refundsInPeriod.reduce((sum, refund) => sum + Number(refund.amount || 0), 0);
    const branchExpenses = expensesInPeriod.filter((payment) => payment.finance_expenses?.branch_id)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const generalExpenses = expensesInPeriod.filter((payment) => !payment.finance_expenses?.branch_id)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    return {
      collections,
      refunds,
      branchExpenses,
      generalExpenses,
      expenses: branchExpenses + (branch === 'all' ? generalExpenses : 0),
      net: collections - refunds - branchExpenses - (branch === 'all' ? generalExpenses : 0),
      refundCount: refundsInPeriod.length,
      paymentCount: paymentsInPeriod.length,
      expenseCount: expensesInPeriod.length,
    };
  }, [payments, salesById, refundSettlements, expensePayments, month, branch]);
  const previousMonth = previousBusinessMonth(month);
  const previousOperatingCashflow = useMemo(() => {
    const paymentsInPeriod = payments.filter((payment) => (
      monthInBusinessTimeZone(payment.created_at) === previousMonth
      && (branch === 'all' || salesById.get(payment.sale_id)?.branch_id === branch)
    ));
    const refundsInPeriod = refundSettlements.filter((refund) => (
      monthInBusinessTimeZone(refund.settled_at) === previousMonth
      && (branch === 'all' || refund.branch_id === branch)
    ));
    const expensesInPeriod = expensePayments.filter((payment) => (
      monthInBusinessTimeZone(payment.paid_at) === previousMonth
      && (branch === 'all' || payment.finance_expenses?.branch_id === branch)
    ));
    const collections = paymentsInPeriod.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const refunds = refundsInPeriod.reduce((sum, refund) => sum + Number(refund.amount || 0), 0);
    const branchExpenses = expensesInPeriod.filter((payment) => payment.finance_expenses?.branch_id)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    const generalExpenses = expensesInPeriod.filter((payment) => !payment.finance_expenses?.branch_id)
      .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    return {
      collections,
      refunds,
      expenses: branchExpenses + (branch === 'all' ? generalExpenses : 0),
      net: collections - refunds - branchExpenses - (branch === 'all' ? generalExpenses : 0),
    };
  }, [payments, salesById, refundSettlements, expensePayments, previousMonth, branch]);
  const operatingCashflowTrend = useMemo(() => {
    if (!month) return [];
    return Array.from({ length: 6 }, (_, index) => shiftBusinessMonth(month, index - 5)).map((period) => {
      const collections = payments.filter((payment) => (
        monthInBusinessTimeZone(payment.created_at) === period
        && (branch === 'all' || salesById.get(payment.sale_id)?.branch_id === branch)
      )).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      const refunds = refundSettlements.filter((refund) => (
        monthInBusinessTimeZone(refund.settled_at) === period
        && (branch === 'all' || refund.branch_id === branch)
      )).reduce((sum, refund) => sum + Number(refund.amount || 0), 0);
      const expenses = expensePayments.filter((payment) => (
        monthInBusinessTimeZone(payment.paid_at) === period
        && (branch === 'all' || payment.finance_expenses?.branch_id === branch)
      )).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      return { period, collections, outflows: refunds + expenses, net: collections - refunds - expenses };
    });
  }, [month, payments, salesById, refundSettlements, expensePayments, branch]);
  const operatingCashflowTrendScale = Math.max(1, ...operatingCashflowTrend.map((item) => Math.abs(item.net)));
  const operatingCashflowRows = useMemo(() => {
    const rows = [];
    payments.forEach((payment) => {
      const sale = salesById.get(payment.sale_id);
      if ((!month || monthInBusinessTimeZone(payment.created_at) === month)
        && (branch === 'all' || sale?.branch_id === branch)) {
        rows.push({ date: payment.created_at, type: 'Cobro POS', reference: sale?.sale_code || payment.sale_id, description: sale?.customers?.full_name ? `Cobro POS · ${sale.customers.full_name}` : 'Cobro POS', category: 'Venta', branch: branchName(sale?.branch_id), method: payment.method || '', amount: Number(payment.amount || 0) });
      }
    });
    refundSettlements.forEach((refund) => {
      if ((!month || monthInBusinessTimeZone(refund.settled_at) === month)
        && (branch === 'all' || refund.branch_id === branch)) {
        const sale = salesById.get(refund.sale_id);
        rows.push({ date: refund.settled_at, type: 'Devolución liquidada', reference: refund.return_code || refund.return_id, description: `Reembolso de venta ${sale?.sale_code || refund.sale_id}`, category: 'Devolución', branch: branchName(refund.branch_id), method: refund.method || '', amount: -Math.abs(Number(refund.amount || 0)) });
      }
    });
    expensePayments.forEach((payment) => {
      const expense = payment.finance_expenses;
      if ((branch === 'all' || expense?.branch_id === branch)
        && (!month || monthInBusinessTimeZone(payment.paid_at) === month)) {
        rows.push({ date: payment.paid_at, type: 'Pago de egreso', reference: payment.reference || expense?.reference || '', description: expense?.description || 'Egreso', category: expense?.category || 'Sin categoría', branch: expense?.branch_id ? branchName(expense.branch_id) : 'General', method: payment.method || '', amount: -Math.abs(Number(payment.amount || 0)) });
      }
    });
    return rows.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [payments, salesById, refundSettlements, expensePayments, month, branch, branchNames]);
  const operatingExpenseCategories = useMemo(() => {
    const totals = new Map<string, number>();
    expensePayments
      .filter((payment) => (!month || monthInBusinessTimeZone(payment.paid_at) === month)
        && (branch === 'all' || payment.finance_expenses?.branch_id === branch))
      .forEach((payment) => {
        const category = payment.finance_expenses?.category || 'Sin categoría';
        totals.set(category, (totals.get(category) || 0) + Number(payment.amount || 0));
      });
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }, [expensePayments, month, branch]);
  const largestOperatingExpenseCategory = Math.max(1, ...operatingExpenseCategories.map(([, amount]) => amount));
  const cashReconciliationRows = useMemo(() => cashSessions.map((session) => {
    const expected = session.status === 'closed'
      ? Number(session.expected_cash || 0)
      : cashMovementError
        ? null
        : Number(session.opening_cash || 0) + Number(cashPaymentTotals.get(session.id) || 0) + Number(cashMovementTotals.get(session.id) || 0);
    return {
      ...session,
      expected,
      counted: session.status === 'closed' ? Number(session.counted_cash || 0) : null,
      difference: session.status === 'closed' ? Number(session.difference || 0) : null,
    };
  }), [cashSessions, cashPaymentTotals, cashMovementError, cashMovementTotals]);
  const openCashRows = cashReconciliationRows.filter((session) => session.status === 'open');
  const closedCashRows = cashReconciliationRows.filter((session) => session.status === 'closed');
  const cashExpectedInOpenSessions = openCashRows.some((session) => session.expected === null)
    ? null
    : openCashRows.reduce((sum, session) => sum + session.expected, 0);
  const cashShortfall = closedCashRows.reduce((sum, session) => sum + Math.max(0, -session.difference), 0);
  const cashSurplus = closedCashRows.reduce((sum, session) => sum + Math.max(0, session.difference), 0);
  const cashSessionsWithDifference = closedCashRows.filter((session) => Math.abs(session.difference) >= 0.005).length;

  const grouped = new Map();
  salesInPeriod.forEach((sale) => {
    const id = sale.advisor_id || 'unassigned';
    const item = grouped.get(id) || { id, sold: 0, collected: 0, count: 0 };
    item.sold += netSaleAmount(sale, returnsBySale);
    item.count += 1;
    grouped.set(id, item);
  });
  paymentsInPeriod.forEach((payment) => {
    const sale = salesById.get(payment.sale_id);
    const id = sale?.advisor_id || 'unassigned';
    const item = grouped.get(id) || { id, sold: 0, collected: 0, count: 0 };
    item.collected += Number(payment.amount || 0);
    grouped.set(id, item);
  });
  const advisorSummary = [...grouped.values()].sort((a, b) => b.sold - a.sold || b.collected - a.collected);
  const maxAdvisorSold = Math.max(1, ...advisorSummary.map((item) => item.sold));
  const maxAdvisorCollected = Math.max(1, ...advisorSummary.map((item) => item.collected));
  const paymentMethodSummary = useMemo(() => {
    const totals: Record<string, number> = {};
    const counts: Record<string, number> = {};
    paymentsInPeriodAllMethods.forEach((payment) => {
      const name = normalizePaymentMethod(payment.method);
      totals[name] = (totals[name] || 0) + Number(payment.amount || 0);
      counts[name] = (counts[name] || 0) + 1;
    });
    const methods = [...new Set([...PAYMENT_METHOD_ORDER, ...Object.keys(totals)])];
    const total = Object.values(totals).reduce((sum, amount) => sum + amount, 0);
    return methods
      .map((methodName) => ({
        method: methodName,
        amount: totals[methodName] || 0,
        count: counts[methodName] || 0,
        share: total > 0 ? ((totals[methodName] || 0) / total) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount || paymentMethodSortOrder(a.method) - paymentMethodSortOrder(b.method) || paymentMethodLabel(a.method).localeCompare(paymentMethodLabel(b.method), 'es'));
  }, [paymentsInPeriodAllMethods]);
  const paymentMethods = [...new Set([...PAYMENT_METHOD_ORDER, ...payments.map((payment) => normalizePaymentMethod(payment.method))])]
    .sort((a, b) => paymentMethodSortOrder(a) - paymentMethodSortOrder(b) || paymentMethodLabel(a).localeCompare(paymentMethodLabel(b), 'es'));
  const activeFilterCount = Number(advisor !== 'all') + Number(branch !== 'all') + Number(method !== 'all') + Number(familyFilter !== 'all') + Number(canSeeQuotes && saleOriginFilter !== 'all');
  const personName = (id) => advisorNames.get(id) || `Usuario ${String(id || '').slice(0, 8) || 'sin asignar'}`;
  const advisorDisplayName = (id) => id === 'unassigned' ? 'Sin asesora asignada' : personName(id);

  const downloadCsv = () => {
    const rows = [
      ['Fecha', 'Asesora', 'Venta', 'Cliente', 'Sucursal', 'Medio', 'Registró el pago', 'Monto'],
      ...paymentsInPeriod.map((payment) => {
        const sale = salesById.get(payment.sale_id);
        return [
          payment.created_at,
          personName(sale?.advisor_id),
          sale?.sale_code || payment.sale_id,
          sale?.customers?.full_name || '',
          branchName(sale?.branch_id),
          payment.method || '',
          personName(payment.created_by),
          Number(payment.amount || 0).toFixed(2),
        ];
      }),
    ];
    const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const blob = new Blob(['\ufeff', rows.map((row) => row.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `finanzas-${month || 'historico'}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const downloadReceivablesCsv = () => {
    const rows = [
      ['Fecha de venta', 'Antigüedad en días', 'Asesora responsable', 'Venta', 'Cliente', 'Ficha CRM', 'Sucursal', 'Total venta USD', 'Artículos devueltos USD', 'Venta ajustada USD', 'Pagos POS USD', 'Reembolsos liquidados USD', 'Reembolso pendiente USD', 'Cobrado neto USD', 'Saldo por cobrar USD', 'Saldo a favor del cliente USD', 'Devoluciones'],
      ...openReceivables.map(({ sale, total, returnedValue, adjustedTotal, settledRefund, pendingRefund, collected, balance, customerCredit, returnCount, ageDays }) => [
        timestamp(sale.created_at), ageDays, personName(sale.advisor_id), sale.sale_code || sale.id,
        sale.customers?.full_name || '', sale.customer_id ? 'Vinculada' : 'Sin ficha', branchName(sale.branch_id), total.toFixed(2), returnedValue.toFixed(2), adjustedTotal.toFixed(2), (collected + settledRefund).toFixed(2), settledRefund.toFixed(2), pendingRefund.toFixed(2), collected.toFixed(2), balance.toFixed(2), customerCredit.toFixed(2), returnCount,
      ]),
    ];
    const escape = (value) => {
      let text = String(value ?? '');
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const blob = new Blob(['\ufeff', rows.map((row) => row.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `saldos-por-cobrar-${businessDate(new Date())}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const downloadRefundsCsv = () => {
    const rows = [
      ['Fecha de liquidación', 'Devolución', 'Venta', 'Asesora', 'Sucursal', 'Medio', 'Referencia', 'Caja', 'Monto de salida USD'],
      ...refundsSettledInPeriod.map((refund) => {
        const sale = salesById.get(refund.sale_id);
        return [timestamp(refund.settled_at), refund.return_code, sale?.sale_code || refund.sale_id, personName(sale?.advisor_id), branchName(refund.branch_id), refund.method, refund.reference, refund.cash_session_id || '', Number(refund.amount || 0).toFixed(2)];
      }),
    ];
    const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const blob = new Blob(['\ufeff', rows.map((row) => row.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reembolsos-liquidados-${month || 'historico'}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const downloadOperatingCashflowCsv = () => {
    const rows = [
      ['Fecha efectiva', 'Tipo', 'Referencia', 'Detalle', 'Categoría', 'Sucursal', 'Medio de pago', 'Monto USD (+/-)'],
      ...operatingCashflowRows.map((row) => [timestamp(row.date), row.type, row.reference, row.description, row.category, row.branch, row.method, row.amount.toFixed(2)]),
    ];
    const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const blob = new Blob(['\ufeff', rows.map((row) => row.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `flujo-operativo-${month || 'historico'}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const downloadMissingInventoryCostsCsv = () => {
    const missingVariants = inventoryCatalogCostSummary?.missing_variants || [];
    if (!missingVariants.length) return;
    const rows = [
      ['Producto', 'SKU de producto', 'Variante', 'SKU de variante', 'ID de variante', 'Estado del costo'],
      ...missingVariants.map((variant) => [
        variant.inventory_item?.name || 'Producto sin nombre',
        variant.inventory_item?.sku || '',
        variant.label || 'Variante general',
        variant.sku || '',
        variant.id,
        'Sin costo unitario configurado',
      ]),
    ];
    const escape = (value) => {
      let text = String(value ?? '');
      if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
      return `"${text.replaceAll('"', '""')}"`;
    };
    const blob = new Blob(['\ufeff', rows.map((row) => row.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'inventario-variantes-sin-costo.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const downloadCashReconciliationCsv = () => {
    const rows = [
      ['Estado', 'Apertura', 'Cierre', 'Sucursal', 'Responsable', 'Efectivo esperado USD', 'Efectivo contado USD', 'Diferencia USD'],
      ...cashReconciliationRows.map((session) => [
        session.status === 'open' ? 'Abierta' : 'Cerrada',
        timestamp(session.opened_at),
        timestamp(session.closed_at),
        branchName(session.branch_id),
        personName(session.opened_by),
        session.expected === null ? '' : session.expected.toFixed(2),
        session.counted === null ? '' : session.counted.toFixed(2),
        session.difference === null ? '' : session.difference.toFixed(2),
      ]),
    ];
    const escape = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const blob = new Blob(['\ufeff', rows.map((row) => row.map(escape).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `conciliacion-caja-${month || 'historico'}.csv`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  const buildMonthlyReport = (): FinancialReportData => {
    const section = (name: FinanceTab) => activeTab === name || activeTab === 'todo';
    const labels: Record<FinanceTab,string> = {resumen:'Resumen financiero',ventas:'Reporte de ventas y cobros',cajas:'Conciliación de cajas',flujo:'Flujo financiero operativo',cartera:'Reporte de cartera',costos:'Reporte de costos',asesoras:'Reporte de asesoras',todo:'Reporte financiero consolidado'};
    const tables: NonNullable<FinancialReportData['tables']> = [];
    const facts: NonNullable<FinancialReportData['facts']> = [
      {label:'Periodo',value:month?monthLabel(month):'Histórico'},
      {label:'Sucursal',value:branch==='all'?'Todas las sucursales':branchName(branch)},
      {label:'Asesora (ventas/cartera)',value:advisor==='all'?'Todas':personName(advisor)},
      {label:'Medio (cobros)',value:method==='all'?'Todos':paymentMethodLabel(method)},
      {label:'Familia (ventas)',value:familyFilter==='all'?'Todas':getFamilyDef(familyFilter).label},
      ...(canSeeQuotes?[{label:'Origen de venta',value:saleOriginFilter==='all'?'Todos':saleOriginFilter==='quote'?'Desde cotización':'Sin cotización'}]:[]),
    ];
    const notes = ['Los datos respetan los filtros y permisos vigentes de la vista. Fecha y hora de Ecuador.'];
    const amountOrMissing = (value: number | null | undefined) => value == null ? '—' : money(value);
    if (section('resumen') || section('ventas')) {
      facts.push(
        {label:'Ventas netas confirmadas',value:saleReturnsError?'No disponible':money(totalSold)},
        {label:'Recaudación del periodo',value:money(totalCollected)},
        {label:'Pendiente de ventas del periodo',value:saleReturnsError?'No disponible':money(outstanding)},
        {label:'Promedio neto por venta',value:saleReturnsError?'No disponible':money(salesInPeriod.length?totalSold/salesInPeriod.length:0)},
        {label:'Número de ventas',value:salesInPeriod.length},
      );
      tables.push(
        {title:'Desempeño por asesora',columns:['Asesora','Ventas netas','Cobros recibidos','N.º ventas'],rows:advisorSummary.map(row=>[advisorDisplayName(row.id),saleReturnsError?'—':money(row.sold),money(row.collected),row.count])},
        {title:'Cobros por forma de pago',columns:['Medio','Importe','Movimientos','Participación'],rows:paymentMethodSummary.map(row=>[paymentMethodLabel(row.method),money(row.amount),row.count,row.share.toFixed(1)+'%']),note:'Composición de todos los medios en los filtros de venta y sucursal.'},
      );
      if (!saleLinesError && !saleReturnsError) tables.push({title:'Composición por familia / categoría',columns:['Familia','Importe','Unidades','Ventas','Participación'],rows:salesFamilyBreakdown.rows.map(row=>[row.family.label,money(row.totalAmount),row.totalUnits,row.salesCount,row.percentage.toFixed(1)+'%'])});
      if (saleReturnsError) notes.push('No se pudo confirmar el valor neto de devoluciones: '+saleReturnsError);
      if (saleLinesError) notes.push('Detalle de artículos no disponible: '+saleLinesError);
    }
    if (section('ventas')) {
      tables.push({
        title:'Ventas confirmadas',columns:['Fecha','Venta / cliente','Asesora / sucursal','Productos / servicios','Neto','Cobrado neto','Saldo'],
        rows:sortedPeriodSales.map(sale=>{
          const net=netSaleAmount(sale,returnsBySale), collected=Number(paymentsBySale.get(sale.id)||0)-Number(returnsBySale.get(sale.id)?.settledRefund||0);
          return [timestamp(sale.created_at),[sale.sale_code||sale.id,sale.customers?.full_name||'Mostrador'].join(' · '),[personName(sale.advisor_id),branchName(sale.branch_id)].join(' · '),
            (sale.sale_lines||[]).map(line=>[line.description_snapshot,line.quantity].filter(Boolean).join(' · ')).join('\n'),saleReturnsError?'—':money(net),saleReturnsError?'—':money(collected),saleReturnsError?'—':money(Math.max(0,net-collected))];
        }),note:salesSearch?'Búsqueda de ventas: '+salesSearch:undefined,
      });
      tables.push({title:'Abonos recibidos',columns:['Fecha','Venta / cliente','Asesora','Sucursal','Medio','Registró','Monto'],rows:paymentsInPeriod.map(payment=>{
        const sale=salesById.get(payment.sale_id);
        return [timestamp(payment.created_at),[sale?.sale_code||payment.sale_id,sale?.customers?.full_name].filter(Boolean).join(' · '),personName(sale?.advisor_id),branchName(sale?.branch_id),paymentMethodLabel(payment.method),personName(payment.created_by),money(payment.amount)];
      })});
      if (canSeeQuotes) facts.push({label:'Ventas vinculadas a cotizaciones',value:quoteSalesAnalysis.sales},{label:'Cotizaciones asociadas',value:quoteSalesAnalysis.quotes},{label:'Valor neto de ventas vinculadas',value:saleReturnsError?'—':money(quoteSalesAnalysis.netSalesValue)});
    }
    if (section('cajas') && canSeeCashReconciliation) {
      if (cashSessionLoading || cashSessionError) notes.push('Conciliación de caja no disponible: '+(cashSessionError||'cargando registros'));
      else {
        facts.push({label:'Cierres del periodo',value:closedCashRows.length},{label:'Faltante total',value:money(cashShortfall)},{label:'Sobrante total',value:money(cashSurplus)},{label:'Esperado en cajas abiertas',value:amountOrMissing(cashExpectedInOpenSessions)});
        tables.push({title:'Conciliación de sesiones de caja',columns:['Estado','Apertura / cierre','Sucursal','Responsable','Esperado','Contado','Diferencia'],rows:cashReconciliationRows.map(session=>[
          session.status==='open'?'Abierta':'Cerrada',[timestamp(session.opened_at),session.closed_at?timestamp(session.closed_at):''].filter(Boolean).join('\n'),branchName(session.branch_id),personName(session.opened_by),
          amountOrMissing(session.status==='closed'&&session.expected_cash==null?null:session.expected),amountOrMissing(session.counted_cash==null?null:session.counted),amountOrMissing(session.status==='closed'&&session.difference==null?null:session.difference),
        ]),note:'Aplica mes de cierre y sucursal; no filtros de asesora o medio.'});
        if(cashMovementError)notes.push('Esperado de cajas abiertas no disponible: '+cashMovementError);
      }
    }
    if (section('flujo') && canManageFinance) {
      if (expensePaymentsLoading || refundSettlementError || expensePaymentsError) notes.push('Flujo operativo no disponible: '+(refundSettlementError||expensePaymentsError||'cargando registros'));
      else {
        facts.push({label:'Flujo neto registrado',value:money(operatingCashflow.net)},{label:'Cobros del flujo',value:money(operatingCashflow.collections)},{label:'Devoluciones liquidadas',value:money(operatingCashflow.refunds)},{label:'Egresos de sucursal',value:money(operatingCashflow.branchExpenses)},{label:'Egresos generales',value:money(operatingCashflow.generalExpenses)});
        tables.push(
          {title:'Movimientos de efectivo operativo',columns:['Fecha','Tipo','Referencia / detalle','Categoría','Sucursal','Medio','Monto'],rows:operatingCashflowRows.map(row=>[timestamp(row.date),row.type,[row.reference,row.description].filter(Boolean).join(' · '),row.category,row.branch,paymentMethodLabel(row.method),money(row.amount)]),note:'Fecha efectiva y sucursal; no usa filtros de asesora o medio. No es utilidad contable.'},
          {title:'Tendencia de seis meses',columns:['Mes','Cobros','Salidas','Neto'],rows:operatingCashflowTrend.map(row=>[monthLabel(row.period),money(row.collections),money(row.outflows),money(row.net)])},
          {title:'Egresos por categoría',columns:['Categoría','Importe'],rows:operatingExpenseCategories.map(([category,total])=>[category,money(total)])},
        );
      }
    }
    if (section('cartera')) {
      if(saleReturnsError)notes.push('Cartera ajustada no disponible: '+saleReturnsError);
      else {
        tables.push(
          {title:'Saldos abiertos y créditos',columns:['Venta / cliente','Fecha / antigüedad','Asesora / sucursal','Venta / devuelto / ajustado','Pagos / reembolsos','Cobrado neto / saldo','Saldo a favor'],rows:openReceivables.map(row=>[
            [row.sale.sale_code||row.sale.id,row.sale.customers?.full_name].filter(Boolean).join(' · '),timestamp(row.sale.created_at)+' · '+row.ageDays+' días',
            personName(row.sale.advisor_id)+' · '+branchName(row.sale.branch_id),
            'Venta '+money(row.total)+'\nDevuelto '+money(row.returnedValue)+'\nAjustado '+money(row.adjustedTotal),
            'Pagos '+money(row.collected+row.settledRefund)+'\nLiquidado '+money(row.settledRefund)+'\nPendiente '+money(row.pendingRefund),
            'Neto '+money(row.collected)+'\nSaldo '+money(row.balance),money(row.customerCredit),
          ]),note:'Antigüedad histórica; aplica asesora y sucursal, no mes ni medio de pago.'},
          {title:'Antigüedad de cartera',columns:['Tramo','Saldo','Ventas'],rows:receivableAging.map(row=>[row.label,money(row.amount),row.count])},
        );
      }
      if(refundSettlementError)notes.push('Reembolsos liquidados no disponibles: '+refundSettlementError);
      else tables.push({title:'Reembolsos liquidados',columns:['Fecha','Devolución / venta','Asesora','Sucursal','Medio','Referencia / caja','Monto'],rows:refundsSettledInPeriod.map(refund=>{
        const sale=salesById.get(refund.sale_id);
        return [timestamp(refund.settled_at),[refund.return_code,sale?.sale_code||refund.sale_id].join(' · '),personName(sale?.advisor_id),branchName(refund.branch_id),paymentMethodLabel(refund.method),refund.reference||refund.cash_session_id||'—',money(refund.amount)];
      })});
    }
    if (section('costos') && canSeeInventoryCosts) {
      const cost = inventoryCostLoading||inventoryCostError?null:inventoryCostSummary;
      const materials = materialCostLoading||materialCostError?null:materialCostSummary;
      const catalog = inventoryCatalogCostLoading||inventoryCatalogCostError?null:inventoryCatalogCostSummary;
      facts.push({label:'Costo neto de artículos vendidos',value:cost?money(cost.cost_total):'No disponible'},{label:'Costo restituido',value:cost?money(cost.restocked_return_cost):'No disponible'},{label:'Líneas con costo / sin costo',value:cost?cost.inventory_lines+' / '+cost.missing_inventory_cost_lines:'No disponible'},{label:'Costo de materiales registrados',value:materials?money(materials.material_cost_total):'No disponible'},{label:'Consumos con costo / sin costo',value:materials?materials.costed_movements+' / '+materials.missing_cost_movements:'No disponible'},{label:'Variantes activas / con costo',value:catalog?catalog.active_variants+' / '+catalog.configured_variants:'No disponible'});
      if(catalog)tables.push({title:'Variantes activas sin costo unitario',columns:['Producto','SKU producto','Variante','SKU variante'],rows:catalog.missing_variants.map(variant=>[variant.inventory_item?.name,variant.inventory_item?.sku,variant.label,variant.sku]),note:'Catálogo actual, global; no cambia con filtros de mes, asesora o sucursal.'});
      notes.push('Los costos capturados son referencia operativa y excluyen costos indirectos.',inventoryCostError,materialCostError,inventoryCatalogCostError);
    }
    return { title:labels[activeTab],code:month||'Histórico',facts,tables,notes:notes.filter(Boolean) };
  };

  if (loading) return <div className="op-flow-loading"><LoaderCircle className="spin" /> Cargando ventas y pagos registrados…</div>;
  if (!hasLoaded) return <section className="panel op-finance-unavailable" role="alert">
    <div><span className="eyebrow">RESUMEN FINANCIERO</span><h2>No pudimos confirmar los datos</h2><p>{error || 'El resumen aún no está disponible. Vuelve a intentarlo para consultar los registros actuales.'}</p></div>
    <button className="button button-outline" type="button" onClick={() => setLoadAttempt((current) => current + 1)}>Reintentar carga</button>
  </section>;

    const tabs: Array<{ id: FinanceTab; label: string; icon: React.ReactNode; badge?: string }> = [
    { id: 'resumen', label: 'Resumen', icon: <LayoutDashboard size={15} /> },
    { id: 'ventas', label: 'Ventas', icon: <TrendingUp size={15} />, badge: salesInPeriod.length ? String(salesInPeriod.length) : undefined },
    { id: 'cajas', label: 'Cajas', icon: <Coins size={15} />, badge: openCashRows.length ? `${openCashRows.length} abiertas` : undefined },
    { id: 'flujo', label: 'Flujo', icon: <Receipt size={15} /> },
    { id: 'cartera', label: 'Cartera', icon: <Users size={15} />, badge: openReceivables.length ? String(openReceivables.length) : undefined },
    ...(canSeeInventoryCosts ? [{ id: 'costos' as const, label: 'Costos', icon: <PackageCheck size={15} />, badge: inventoryCatalogCostSummary?.missing_variants.length ? `${inventoryCatalogCostSummary.missing_variants.length} s/c` : undefined }] : []),
    { id: 'asesoras', label: 'Asesoras', icon: <Award size={15} /> },
    { id: 'todo', label: 'Todo', icon: <Layers size={15} /> },
  ];

  return <div className="op-finance-page">
    <ModuleSubTabs tabs={FINANCE_SUB_TABS} ariaLabel="Vistas de finanzas" />
    <FinanceIntelligenceStrip canViewCosts={canSeeInventoryCosts} />
    <section className="panel op-finance-intro">
      <div className="op-finance-intro-copy">
        <span className="eyebrow">CENTRO FINANCIERO · VISUAL CORP</span>
        <h2>Finanzas y Recaudación</h2>
        <p>Control integral de ingresos confirmados, recaudación en POS, conciliación de cajas, flujo de efectivo operativo y cartera de cobranzas.</p>
        <span className={`op-finance-sync ${realtimeStatus === 'live' ? 'is-live' : ''}`} role="status">
          <i aria-hidden="true" />{realtimeStatus === 'live' ? 'Conectado a cambios en vivo' : realtimeStatus === 'offline' ? 'Sin conexión en vivo' : 'Reconectando datos…'}
        </span>
      </div>
      <div className="op-finance-intro-actions">
        {activeTab !== "asesoras" && <FinancialReportButton label="Ver reporte financiero" disabled={!!error} buildReport={buildMonthlyReport}/>}
        <a className="button button-outline" href="/operaciones/pos">Abrir POS <ArrowUpRight size={15} /></a>
        <a className="button button-outline" href="/operaciones/cajas-abiertas"><Coins size={15} /> Cajas abiertas</a>
      </div>
    </section>

    {error && <div className="op-flow-alert error" role="alert"><ShieldAlert size={16} />{error}</div>}
    {actionNotice && <div className="op-flow-alert success" role="status"><CheckCircle2 size={16} /><span>{actionNotice}</span><button type="button" className="op-finance-notice-dismiss" aria-label="Cerrar aviso" onClick={() => setActionNotice('')}><X size={14} /></button></div>}

    <CashSessionInspectorModal
      open={Boolean(inspectorSessionId)}
      sessionId={inspectorSessionId}
      organizationId={organizationId || ''}
      canManageCash={canManageCashRegisters}
      canEditSales={canEditSales}
      canDeleteSales={canDeleteSales}
      canDeleteCash={canDeleteCash}
      onOpenChange={(isOpen) => {
        if (!isOpen) setInspectorSessionId(null);
      }}
      onEditSession={() => {
        navigate('/operaciones/cajas-abiertas');
      }}
      onCloseOrReopenSession={() => {
        navigate('/operaciones/cajas-abiertas');
      }}
      onDeleteSession={(detail) => {
        setInspectorSessionId(null);
        setAdminDeleteTarget({
          kind: 'session',
          sessionId: detail.session.id,
          registerName: detail.session.register_name || 'Caja sin asignar',
          branchName: detail.session.branch_name || branchName(detail.session.branch_id),
          advisorName: personName(detail.session.opened_by),
          openingCash: detail.session.opening_cash,
          status: detail.session.status,
          salesCount: detail.live_totals.sales_count,
          movementsCount: detail.movements.length,
          openedAt: detail.session.opened_at,
        });
      }}
      onDataChanged={(msg) => triggerFinanceRefresh(msg)}
    />

    <POSSaleEditorModal
      open={Boolean(editingSaleTarget)}
      saleId={editingSaleTarget?.id || null}
      organizationId={organizationId || ''}
      branchName={editingSaleTarget?.branchName || 'Sucursal'}
      onSaved={() => triggerFinanceRefresh('Venta modificada y cuadre recalculado.')}
      onDeleted={(msg) => {
        setEditingSaleTarget(null);
        triggerFinanceRefresh(msg);
      }}
      onClose={() => setEditingSaleTarget(null)}
    />

    <Sheet
      open={Boolean(docSaleTarget)}
      onOpenChange={(isOpen) => {
        if (!isOpen) setDocSaleTarget(null);
      }}
      title={docSaleTarget ? `Ficha completa · ${docSaleTarget.code}` : 'Ficha completa'}
      description="Productos, cobros, documentos y acciones administrativas de esta venta."
    >
      {docSaleTarget && (
        <CommercialDocumentDetails
          kind="sale"
          documentId={docSaleTarget.id}
          onAmended={() => triggerFinanceRefresh('Venta actualizada.')}
          onDeleted={(msg) => {
            setDocSaleTarget(null);
            triggerFinanceRefresh(msg);
          }}
        />
      )}
    </Sheet>

    <AdminDeleteRecordModal
      open={Boolean(adminDeleteTarget)}
      onOpenChange={(isOpen) => {
        if (!isOpen) setAdminDeleteTarget(null);
      }}
      target={adminDeleteTarget}
      onDeleted={(msg) => {
        setSelectedTestSaleIds([]);
        triggerFinanceRefresh(msg);
      }}
    />

    {/* Sub-Navigation Tab Bar */}
    <div className="op-finance-nav-wrap">
      <div className="op-finance-tab-bar" role="tablist" aria-label="Secciones del centro financiero">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={`op-finance-tab-btn ${activeTab === tab.id ? 'is-active' : ''}`}
            onClick={() => handleTabChange(tab.id)}
          >
            {tab.icon}
            <span>{tab.label}</span>
            {tab.badge && <span className="op-finance-tab-badge">{tab.badge}</span>}
          </button>
        ))}
      </div>
    </div>

    {/* Monthly filters, hero KPIs & progress meter are only shown for financial overview and transaction tabs */}
    {activeTab !== 'costos' && activeTab !== 'asesoras' && (
      <>
        {/* Enhanced Filter Toolbar */}
        <section className="op-finance-filters-bar" aria-label="Filtros del resumen financiero">
          <div className="op-finance-filters-top">
            <div className="op-finance-month-stepper">
              <button
                type="button"
                className="op-finance-stepper-btn"
                onClick={() => setMonth((m) => shiftBusinessMonth(m, -1))}
                title="Mes anterior"
                aria-label="Ir al mes anterior"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className={`op-finance-stepper-btn ${month === currentMonth() ? 'is-current' : ''}`}
                onClick={() => setMonth(currentMonth())}
                title="Volver al mes actual"
              >
                <Calendar size={14} />
                <span>{month ? monthLabel(month) : 'Mes actual'}</span>
              </button>
              <button
                type="button"
                className="op-finance-stepper-btn"
                onClick={() => setMonth((m) => shiftBusinessMonth(m, 1))}
                title="Mes siguiente"
                aria-label="Ir al mes siguiente"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="op-finance-filters-top-actions">
              <span className="op-finance-active-filter-count" aria-live="polite">
                {activeFilterCount ? `${activeFilterCount} ${activeFilterCount === 1 ? 'filtro activo' : 'filtros activos'}` : 'Vista completa'}
              </span>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  className="op-finance-reset-filters"
                  onClick={() => { setAdvisor('all'); setBranch('all'); setMethod('all'); setSaleOriginFilter('all'); setFamilyFilter('all'); }}
                  title="Restablecer filtros a valores por defecto"
                >
                  <RotateCcw size={13} /> Limpiar filtros
                </button>
              )}
            </div>
          </div>

          <div className="op-finance-filters-grid">
            <label className="op-finance-filter-field">
              <span>Asesora</span>
              <select value={advisor} onChange={(event) => setAdvisor(event.target.value)}>
                <option value="all">Todas las asesoras</option>
                {financeAdvisorOptions.map((person) => (
                  <option key={person.user_id} value={person.user_id}>
                    {normalizePersonName(person.full_name) || person.email || person.user_id.slice(0, 8)}
                  </option>
                ))}
                {(sales.some((sale) => !sale.advisor_id) || payments.some((payment) => !salesById.get(payment.sale_id)?.advisor_id)) && (
                  <option value="unassigned">Sin asesora asignada</option>
                )}
              </select>
            </label>

            <label className="op-finance-filter-field">
              <span>Sucursal</span>
              <select value={branch} onChange={(event) => setBranch(event.target.value)}>
                <option value="all">Todas las sucursales</option>
                {branches.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>

            <label className="op-finance-filter-field">
              <span>Forma de cobro</span>
              <select value={method} onChange={(event) => setMethod(event.target.value)}>
                <option value="all">Todas las formas</option>
                {paymentMethods.map((item) => <option key={item} value={item}>{paymentMethodLabel(item)}</option>)}
              </select>
            </label>

            {canSeeQuotes && (
              <label className="op-finance-filter-field">
                <span>Tipo / origen de venta</span>
                <select value={saleOriginFilter} onChange={(event) => setSaleOriginFilter(event.target.value)}>
                  <option value="all">Todos los tipos</option>
                  <option value="quote">Con cotización vinculada</option>
                  <option value="direct">Sin cotización vinculada</option>
                </select>
              </label>
            )}

            <label className="op-finance-filter-field">
              <span>Familia / Categoría</span>
              <select value={familyFilter} onChange={(event) => setFamilyFilter(event.target.value)}>
                <option value="all">Todas las familias ({PRODUCT_FAMILIES.length})</option>
                {PRODUCT_FAMILIES.map((fam) => {
                  const stat = salesFamilyBreakdown.rows.find((r) => r.family.key === fam.key);
                  const count = stat ? stat.salesCount : 0;
                  return (
                    <option key={fam.key} value={fam.key}>
                      {fam.shortLabel} {count > 0 ? `(${count})` : ''}
                    </option>
                  );
                })}
              </select>
            </label>
          </div>

          <p className="op-finance-filter-note">
            El mes agrupa ventas por fecha de venta y cobros por fecha de abono. La forma de cobro filtra la recaudación; las ventas y los saldos conservan el resto de filtros.
          </p>

          {familyFilter !== 'all' && (
            <div className="op-finance-active-family-banner">
              <span>
                <Filter size={14} /> Filtrando por <b>{getFamilyDef(familyFilter).label}</b>
              </span>
              <button
                type="button"
                className="op-finance-banner-clear-btn"
                onClick={() => setFamilyFilter('all')}
              >
                Mostrar todas las familias <X size={13} />
              </button>
            </div>
          )}
        </section>

        {/* Hero KPIs & Collection Meter */}
        <section className="op-finance-kpis-grid" role="group" aria-label="Indicadores financieros principales">
          <article className="op-finance-kpi-card is-sales">
            <div className="op-finance-kpi-top">
              <span className="op-finance-kpi-label">Ventas netas confirmadas</span>
              <span className="op-finance-kpi-icon"><TrendingUp size={16} /></span>
            </div>
            <b className="op-finance-kpi-value">{saleReturnsError ? '—' : money(totalSold)}</b>
            <p className="op-finance-kpi-note">{saleReturnsError ? 'Error al cargar devoluciones' : `${salesInPeriod.length} ventas · menos devoluciones`}</p>
          </article>

          <article className="op-finance-kpi-card is-collected">
            <div className="op-finance-kpi-top">
              <span className="op-finance-kpi-label">Recaudación del periodo</span>
              <span className="op-finance-kpi-icon"><Banknote size={16} /></span>
            </div>
            <b className="op-finance-kpi-value">{money(totalCollected)}</b>
            <p className="op-finance-kpi-note">Cobros recibidos este mes por fecha de abono</p>
          </article>

          <article className={`op-finance-kpi-card ${saleReturnsError ? '' : outstanding > 0 ? 'is-outstanding' : 'is-settled'}`}>
            <div className="op-finance-kpi-top">
              <span className="op-finance-kpi-label">Pendiente de ventas del periodo</span>
              <span className="op-finance-kpi-icon">{outstanding > 0 ? <Clock3 size={16} /> : <CheckCircle2 size={16} />}</span>
            </div>
            <b className="op-finance-kpi-value">{saleReturnsError ? '—' : money(outstanding)}</b>
            <p className="op-finance-kpi-note">{saleReturnsError ? 'Error al cargar devoluciones' : outstanding > 0 ? `${periodSalesWithBalance} ${periodSalesWithBalance === 1 ? 'venta' : 'ventas'} del periodo con saldo` : salesInPeriod.length ? 'Ventas del periodo cobradas' : 'Sin ventas en el periodo'}</p>
          </article>

          <article className="op-finance-kpi-card is-average">
            <div className="op-finance-kpi-top">
              <span className="op-finance-kpi-label">Promedio neto / venta</span>
              <span className="op-finance-kpi-icon"><ChartNoAxesCombined size={16} /></span>
            </div>
            <b className="op-finance-kpi-value">{saleReturnsError ? '—' : money(salesInPeriod.length ? totalSold / salesInPeriod.length : 0)}</b>
            <p className="op-finance-kpi-note">{saleReturnsError ? 'Error en devoluciones' : 'Ticket promedio neto ajustado'}</p>
          </article>
        </section>

        {/* Collection progress for sales created during the selected period */}
        <div className="op-finance-collection-overview">
          <div className="op-finance-collection-stats">
            <div>
              <span className="op-finance-collection-label">Ventas del periodo cobradas a la fecha</span>
              <strong>{periodSalesCollectionRate === null ? '—' : `${periodSalesCollectionRate}%`}</strong>
              <small>{saleReturnsError ? 'No se pudo calcular por un problema al cargar devoluciones.' : `Cobrado de estas ventas: ${money(collectedFromPeriodSales)} de ${money(totalSold)}, con todos los medios.`}</small>
            </div>
            <div className="op-finance-collection-status">
              {saleReturnsError ? (
                <span className="op-finance-badge is-warning"><ShieldAlert size={13} /> Revisión pendiente</span>
              ) : !salesInPeriod.length ? (
                <span className="op-finance-badge">Sin ventas en el periodo</span>
              ) : outstanding > 0 ? (
                <span className="op-finance-badge is-warning"><Clock3 size={13} /> {money(outstanding)} por cobrar</span>
              ) : (
                <span className="op-finance-badge is-success"><CheckCircle2 size={13} /> Ventas cobradas</span>
              )}
            </div>
          </div>
          <div
            className="op-finance-collection-track"
            role="progressbar"
            aria-label="Porcentaje cobrado a la fecha de las ventas del periodo"
            aria-valuenow={periodSalesCollectionRate ?? 0}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="op-finance-collection-fill" style={{ width: `${periodSalesCollectionRate ?? 0}%` }} />
          </div>
        </div>
      </>
    )}

    {activeTab !== "asesoras" && <WeeklyAdvisorGoals/>}
    {/* Executive Shortcuts (Only on Resumen) */}
    {activeTab === 'resumen' && (
      <div className="op-finance-executive-shortcuts">
        <button type="button" className="op-finance-shortcut-card" onClick={() => handleTabChange('cajas')}>
          <div>
            <b>Cajas y Conciliación</b>
            <span>{openCashRows.length} abiertas · {closedCashRows.length} cierres</span>
          </div>
          <Coins size={18} />
        </button>
        <button type="button" className="op-finance-shortcut-card" onClick={() => handleTabChange('cartera')}>
          <div>
            <b>Cartera y Cobranzas</b>
            <span>{openReceivables.length} saldos abiertos · {money(outstanding)}</span>
          </div>
          <Users size={18} />
        </button>
        <button type="button" className="op-finance-shortcut-card" onClick={() => handleTabChange('flujo')}>
          <div>
            <b>Flujo Operativo</b>
            <span>Neto {money(operatingCashflow.net)} · 6 meses</span>
          </div>
          <Receipt size={18} />
        </button>
        <button type="button" className="op-finance-shortcut-card" onClick={() => handleTabChange('asesoras')}>
          <div>
            <b>Rendimiento Asesoras</b>
            <span>{advisors.length} asesoras · rutas y metas</span>
          </div>
          <Award size={18} />
        </button>
      </div>
    )}

    {/* TAB: RESUMEN OR TODO */}
    {(activeTab === 'resumen' || activeTab === 'todo') && (
      <>
        <div className="op-finance-grid">
          <section className="panel">
            <div className="panel-heading"><div><span className="eyebrow">VENTAS Y COBROS · COMPARATIVO</span><h2>Desempeño por asesora</h2></div><ChartNoAxesCombined size={19} /></div>
            <div className="op-finance-advisors">{advisorSummary.map((item) => (
              <article key={item.id}>
                <div className="op-finance-advisor-line"><b>{advisorDisplayName(item.id)}</b><span>{item.count} {item.count === 1 ? 'venta' : 'ventas'}</span></div>
                <div className="op-finance-advisor-metric is-sales">
                  <div><span>Ventas netas</span><b>{money(item.sold)}</b></div>
                  <div className="op-finance-bar" role="img" aria-label={`Ventas netas ${money(item.sold)}`}><i style={{ width: `${Math.max(item.sold > 0 ? 2 : 0, item.sold / maxAdvisorSold * 100)}%` }} /></div>
                </div>
                <div className="op-finance-advisor-metric is-collected">
                  <div><span>Cobros recibidos</span><b>{money(item.collected)}</b></div>
                  <div className="op-finance-bar" role="img" aria-label={`Cobros recibidos ${money(item.collected)}`}><i style={{ width: `${Math.max(item.collected > 0 ? 2 : 0, item.collected / maxAdvisorCollected * 100)}%` }} /></div>
                </div>
              </article>
            ))}{!advisorSummary.length && <p className="muted">No hay ventas confirmadas ni cobros para estos filtros.</p>}</div>
            <p className="op-finance-note">{saleReturnsError ? 'No se pudieron cargar las devoluciones; los importes de ventas son brutos provisionales.' : 'Las ventas netas descuentan artículos devueltos.'} Las ventas se agrupan por fecha de venta y los cobros por fecha del abono, incluso si corresponden a ventas de otros meses.</p>
          </section>
          <section className="panel">
            <div className="panel-heading"><div><span className="eyebrow">COMPOSICIÓN DE RECAUDACIÓN</span><h2>Cobros por forma de pago</h2></div></div>
            <PaymentMethodBreakdown rows={paymentMethodSummary} selectedMethod={method} onSelect={setMethod} />
            <p className="op-finance-note">Importes por fecha de abono del mes seleccionado. Selecciona un medio para filtrar los cobros de la vista.</p>
          </section>
        </div>

        <FinanceSalesInsights today={businessToday} month={month} monthSales={salesInPeriod} currentWeekSales={salesMatchingTeamAndBranch} returnsBySale={returnsBySale} saleReturns={saleReturns} saleReturnsError={saleReturnsError} saleLinesError={saleLinesError} saleLineCostSnapshots={saleLineCostSnapshots} saleLineCostsError={saleLineCostsError} canViewProductMargins={canSeeInventoryCosts} />


        {/* Visual Corp Product Families Composition */}
        <section className="panel op-finance-families-panel" aria-labelledby="op-finance-families-title">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">INTELIGENCIA DE VENTAS · FAMILIAS VISUAL CORP</span>
              <h2 id="op-finance-families-title">Composición de Ventas por Familia / Categoría</h2>
              <p className="op-finance-cost-note">
                Clasificación inteligente según líneas de producto confirmadas en el POS. Haz clic en cualquier tarjeta para filtrar.
              </p>
            </div>
            <div className="op-finance-family-actions">
              {familyFilter !== 'all' && (
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setFamilyFilter('all')}
                >
                  <RotateCcw size={14} /> Ver todas ({PRODUCT_FAMILIES.length})
                </button>
              )}
              <Layers size={19} />
            </div>
          </div>

          <div className="op-finance-family-cards-grid" role="group" aria-label="Tarjetas de familias de productos">
            {salesFamilyBreakdown.rows.map((item) => {
              const isSelected = familyFilter === item.family.key;
              return (
                <article
                  key={item.family.key}
                  className={`op-finance-family-card ${isSelected ? 'is-selected' : ''} ${item.totalAmount > 0 ? 'has-sales' : 'is-empty'}`}
                  onClick={() => setFamilyFilter(isSelected ? 'all' : item.family.key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFamilyFilter(isSelected ? 'all' : item.family.key); } }}
                  style={{ '--family-color': item.family.color } as React.CSSProperties}
                >
                  <div className="op-finance-family-card-top">
                    <span className="op-finance-family-badge" style={{ backgroundColor: item.family.badgeBg, color: item.family.color }}>
                      <FamilyIcon familyKey={item.family.key} size={15} />
                      {item.family.shortLabel}
                    </span>
                    <span className="op-finance-family-share">{item.percentage.toFixed(1)}%</span>
                  </div>

                  <div className="op-finance-family-card-main">
                    <b className="op-finance-family-amount">{money(item.totalAmount)}</b>
                    <p className="op-finance-family-desc">{item.family.description}</p>
                  </div>

                  <div className="op-finance-family-progress">
                    <i style={{ width: `${Math.min(100, Math.max(0, item.percentage))}%`, backgroundColor: item.family.color }} />
                  </div>

                  <div className="op-finance-family-card-footer">
                    <span>{item.salesCount} {item.salesCount === 1 ? 'pedido' : 'pedidos'}</span>
                    <span>{item.totalUnits.toLocaleString('es-EC')} un.</span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

      </>
    )}

    {/* TAB: VENTAS */}
    {activeTab === 'ventas' && (
      <>
        {/* Visual Corp Product Families Composition */}
        <section className="panel op-finance-families-panel" aria-labelledby="op-finance-families-title">
          <div className="panel-heading">
            <div>
              <span className="eyebrow">INTELIGENCIA DE VENTAS · FAMILIAS VISUAL CORP</span>
              <h2 id="op-finance-families-title">Composición de Ventas por Familia / Categoría</h2>
              <p className="op-finance-cost-note">
                Clasificación inteligente según líneas de producto confirmadas en el POS. Haz clic en cualquier tarjeta para filtrar.
              </p>
            </div>
            <div className="op-finance-family-actions">
              {familyFilter !== 'all' && (
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setFamilyFilter('all')}
                >
                  <RotateCcw size={14} /> Ver todas ({PRODUCT_FAMILIES.length})
                </button>
              )}
              <Layers size={19} />
            </div>
          </div>

          <div className="op-finance-family-cards-grid" role="group" aria-label="Tarjetas de familias de productos">
            {salesFamilyBreakdown.rows.map((item) => {
              const isSelected = familyFilter === item.family.key;
              return (
                <article
                  key={item.family.key}
                  className={`op-finance-family-card ${isSelected ? 'is-selected' : ''} ${item.totalAmount > 0 ? 'has-sales' : 'is-empty'}`}
                  onClick={() => setFamilyFilter(isSelected ? 'all' : item.family.key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setFamilyFilter(isSelected ? 'all' : item.family.key); } }}
                  style={{ '--family-color': item.family.color } as React.CSSProperties}
                >
                  <div className="op-finance-family-card-top">
                    <span className="op-finance-family-badge" style={{ backgroundColor: item.family.badgeBg, color: item.family.color }}>
                      <FamilyIcon familyKey={item.family.key} size={15} />
                      {item.family.shortLabel}
                    </span>
                    <span className="op-finance-family-share">{item.percentage.toFixed(1)}%</span>
                  </div>

                  <div className="op-finance-family-card-main">
                    <b className="op-finance-family-amount">{money(item.totalAmount)}</b>
                    <p className="op-finance-family-desc">{item.family.description}</p>
                  </div>

                  <div className="op-finance-family-progress">
                    <i style={{ width: `${Math.min(100, Math.max(0, item.percentage))}%`, backgroundColor: item.family.color }} />
                  </div>

                  <div className="op-finance-family-card-footer">
                    <span>{item.salesCount} {item.salesCount === 1 ? 'pedido' : 'pedidos'}</span>
                    <span>{item.totalUnits.toLocaleString('es-EC')} un.</span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <FinanceSalesInsights today={businessToday} month={month} monthSales={salesInPeriod} currentWeekSales={salesMatchingTeamAndBranch} returnsBySale={returnsBySale} saleReturns={saleReturns} saleReturnsError={saleReturnsError} saleLinesError={saleLinesError} saleLineCostSnapshots={saleLineCostSnapshots} saleLineCostsError={saleLineCostsError} canViewProductMargins={canSeeInventoryCosts} />
        <div className="op-finance-grid">
          <section className="panel">
            <div className="panel-heading"><div><span className="eyebrow">VENTAS Y COBROS · COMPARATIVO</span><h2>Desempeño por asesora</h2></div><ChartNoAxesCombined size={19} /></div>
            <div className="op-finance-advisors">{advisorSummary.map((item) => (
              <article key={item.id}>
                <div className="op-finance-advisor-line"><b>{advisorDisplayName(item.id)}</b><span>{item.count} {item.count === 1 ? 'venta' : 'ventas'}</span></div>
                <div className="op-finance-advisor-metric is-sales">
                  <div><span>Ventas netas</span><b>{money(item.sold)}</b></div>
                  <div className="op-finance-bar" role="img" aria-label={`Ventas netas ${money(item.sold)}`}><i style={{ width: `${Math.max(item.sold > 0 ? 2 : 0, item.sold / maxAdvisorSold * 100)}%` }} /></div>
                </div>
                <div className="op-finance-advisor-metric is-collected">
                  <div><span>Cobros recibidos</span><b>{money(item.collected)}</b></div>
                  <div className="op-finance-bar" role="img" aria-label={`Cobros recibidos ${money(item.collected)}`}><i style={{ width: `${Math.max(item.collected > 0 ? 2 : 0, item.collected / maxAdvisorCollected * 100)}%` }} /></div>
                </div>
              </article>
            ))}{!advisorSummary.length && <p className="muted">No hay ventas confirmadas ni cobros para estos filtros.</p>}</div>
          </section>
          <section className="panel">
            <div className="panel-heading"><div><span className="eyebrow">COMPOSICIÓN DE RECAUDACIÓN</span><h2>Cobros por forma de pago</h2></div></div>
            <PaymentMethodBreakdown rows={paymentMethodSummary} selectedMethod={method} onSelect={setMethod} />
          </section>
        </div>
        <AdvisorIncomeEntry branches={branches} advisors={advisors} customers={canSeeCrm ? customers : null} customersError={customersError} currentUserId={user?.id || ''} canChooseAdvisor={hasPermission('team', 'view')} selectedBranch={branch} onRecorded={() => setRealtimeRevision((current) => ({ ...current, sales: current.sales + 1, cash: current.cash + 1 }))} />
      </>
    )}

    {/* TAB: CAJAS OR TODO */}
    {(activeTab === 'cajas' || activeTab === 'todo') && (
      <>
        <FinanceCashRegisters today={businessToday} organizationId={organizationId || ''} branches={branches} advisors={advisors} sales={sales} returnsBySale={returnsBySale} saleReturnsError={saleReturnsError} canManage={canManageCashRegisters} canDeleteCash={canDeleteCash} canManageTeam={canManageTeam} refreshKey={realtimeRevision.cash} onChanged={() => triggerFinanceRefresh()} />
        {canSeeCashReconciliation && <section className="panel op-finance-cash-panel" aria-labelledby="op-finance-cash-title">
          <div className="panel-heading">
            <div><span className="eyebrow">CAJA → FINANZAS</span><h2 id="op-finance-cash-title">Conciliación de cierres de caja</h2><p className="op-finance-cost-note">Los cierres usan esperado y contado de Caja; las sesiones abiertas muestran el efectivo esperado al momento. Aplica mes de cierre y sucursal, no filtros de asesora o medio de pago.</p></div>
            <div className="op-finance-cash-actions"><button className="button button-outline" onClick={() => setCashRefreshKey((value) => value + 1)} disabled={cashSessionLoading}><RefreshCw size={15}/> Actualizar</button><button className="button button-outline" onClick={downloadCashReconciliationCsv} disabled={cashSessionLoading || !cashReconciliationRows.length}><Download size={15}/> Exportar CSV</button><a className="button button-outline" href="/operaciones/cajas-abiertas"><Coins size={15}/> Control cajas abiertas <ArrowUpRight size={14}/></a><a className="button button-outline" href="/operaciones/flujos"><Banknote size={15}/> Abrir Caja <ArrowUpRight size={14}/></a></div>
          </div>
          <div className="op-finance-cash-metrics">
            <article><span>Efectivo esperado en cajas abiertas</span><b>{cashSessionError || cashExpectedInOpenSessions === null ? '—' : money(cashExpectedInOpenSessions)}</b><small>{cashSessionError ? 'No disponible por error de carga' : `${openCashRows.length} sesiones abiertas · fuera del efectivo ya cerrado`}</small></article>
            <article><span>Cierres del periodo</span><b>{cashSessionError ? '—' : closedCashRows.length}</b><small>{cashSessionError ? 'No disponible por error de carga' : `${cashSessionsWithDifference} con diferencia registrada`}</small></article>
            <article className="is-shortfall"><span>Faltante registrado</span><b>{cashSessionError ? '—' : money(cashShortfall)}</b><small>{cashSessionError ? 'No disponible por error de carga' : 'Suma de diferencias negativas, sin compensarlas con sobrantes'}</small></article>
            <article className="is-surplus"><span>Sobrante registrado</span><b>{cashSessionError ? '—' : money(cashSurplus)}</b><small>{cashSessionError ? 'No disponible por error de carga' : 'Suma de diferencias positivas del periodo'}</small></article>
          </div>
          {cashSessionError ? <p className="op-finance-cost-error" role="alert">{cashSessionError}</p> : cashSessionLoading ? <p className="muted">Cargando cierres y turnos abiertos…</p> : !cashReconciliationRows.length ? <div className="op-finance-cash-empty"><Banknote size={22}/><b>Sin cierres ni cajas abiertas para este filtro</b><span>Prueba otro mes o sucursal, o revisa los turnos en Caja.</span></div> : <div className="op-finance-table-wrap"><table className="op-finance-table op-finance-cash-table"><thead><tr><th>Estado</th><th>Apertura / cierre</th><th>Sucursal</th><th>Responsable</th><th>Esperado</th><th>Contado</th><th>Diferencia</th><th>Acciones</th></tr></thead><tbody>{cashReconciliationRows.map((session) => <tr key={session.id}><td><span className={`op-finance-cash-status ${session.status === 'open' ? 'is-open' : 'is-closed'}`}>{session.status === 'open' ? 'Abierta' : 'Cerrada'}</span></td><td>{session.status === 'open' ? `Abierta ${timestamp(session.opened_at)}` : `Cerrada ${timestamp(session.closed_at)}`}</td><td>{branchName(session.branch_id)}</td><td>{personName(session.opened_by)}</td><td>{session.expected === null ? 'No disponible' : money(session.expected)}</td><td>{session.counted === null ? 'Pendiente' : money(session.counted)}</td><td className={session.difference < 0 ? 'is-negative' : session.difference > 0 ? 'is-positive' : ''}>{session.difference === null ? 'Pendiente' : money(session.difference)}</td><td><div className="op-finance-row-actions"><button type="button" className="op-finance-mini-btn" onClick={() => setInspectorSessionId(session.id)} title="Inspeccionar movimientos y ventas del turno"><Eye size={13}/> Inspeccionar</button>{canDeleteCash && <button type="button" className="op-finance-mini-btn is-danger" onClick={() => setAdminDeleteTarget({ kind: 'session', sessionId: session.id, branchName: branchName(session.branch_id), advisorName: personName(session.opened_by), openingCash: Number(session.opening_cash || 0), status: session.status, openedAt: session.opened_at })} title="Eliminar turno de caja permanentemente"><Trash2 size={13}/> Eliminar</button>}</div></td></tr>)}</tbody></table></div>}
          {cashMovementError && <p className="op-finance-cost-error" role="alert">No se pudieron cargar todos los movimientos de las cajas abiertas; se oculta su esperado para evitar mostrar un importe incompleto. {cashMovementError}</p>}
          <p className="op-finance-cost-note">El esperado en una caja abierta se calcula con efectivo inicial + pagos POS en efectivo + entradas y salidas manuales registradas. La diferencia es contado menos esperado. Este informe no vuelve a sumar los cobros ni los reembolsos en los KPIs de ingresos.</p>
        </section>}
      </>
    )}

    {/* TAB: FLUJO OR TODO */}
    {(activeTab === 'flujo' || activeTab === 'todo') && (
      <>
        {canManageFinance && <section className="panel op-finance-refund-panel" aria-labelledby="op-finance-operating-title">
          <div className="panel-heading"><div><span className="eyebrow">POS + DEVOLUCIONES + EGRESOS → FINANZAS</span><h2 id="op-finance-operating-title">Flujo de efectivo operativo registrado</h2><p className="op-finance-cost-note">Solo considera cobros POS y pagos efectivos de egresos o devoluciones en el mes y sucursal seleccionados. No usa filtros de asesora ni medio de pago. Es un flujo de movimientos registrados, no una medida de utilidad.</p></div><div className="op-finance-heading-actions"><button className="button button-outline" onClick={downloadOperatingCashflowCsv} disabled={!operatingCashflowRows.length || expensePaymentsLoading || !!refundSettlementError || !!expensePaymentsError}><Download size={15}/> Exportar flujo CSV</button><a className="button button-outline" href="/operaciones/flujos">Gestionar egresos <ArrowUpRight size={15}/></a></div></div>
          {refundSettlementError && <p className="op-finance-cost-error" role="alert">{refundSettlementError}</p>}
          {expensePaymentsError && <p className="op-finance-cost-error" role="alert">{expensePaymentsError}</p>}
          {!refundSettlementError && !expensePaymentsError && expensePaymentsLoading && <p className="muted">Cargando cobros, liquidaciones y pagos efectivos de egresos…</p>}
          {!refundSettlementError && !expensePaymentsError && !expensePaymentsLoading && <>
            <div className="op-finance-refund-metrics">
              <article><span>Cobros recibidos</span><b>{money(operatingCashflow.collections)}</b><small>{operatingCashflow.paymentCount} pagos registrados en POS</small></article>
              <article><span>Devoluciones liquidadas</span><b>{money(operatingCashflow.refunds)}</b><small>{operatingCashflow.refundCount} salidas efectivas</small></article>
              <article><span>Egresos pagados de la sucursal</span><b>{money(operatingCashflow.branchExpenses)}</b><small>{operatingCashflow.expenseCount} pagos de egreso con este alcance</small></article>
              <article><span>Egresos generales</span><b>{money(operatingCashflow.generalExpenses)}</b><small>{branch === 'all' ? 'Incluidos en el flujo neto de toda la empresa' : 'Visibles aparte; excluidos del neto de esta sucursal'}</small></article>
              <article className={operatingCashflow.net < 0 ? 'is-negative' : ''}><span>Flujo neto registrado</span><b>{money(operatingCashflow.net)}</b><small>{branch === 'all' ? 'Cobros menos devoluciones y todos los egresos pagados' : 'Cobros menos devoluciones y egresos de la sucursal'}</small></article>
            </div>
            {month && <div className="op-finance-month-comparison" aria-labelledby="op-finance-cash-trend-title">
              <div className="op-finance-month-comparison-heading"><div><span className="eyebrow">TENDENCIA DE CAJA · MISMO ALCANCE</span><h3 id="op-finance-cash-trend-title">Tendencia de seis meses</h3><p>{monthLabel(operatingCashflowTrend[0]?.period || month)} a {monthLabel(month)} · {branch === 'all' ? 'toda la empresa' : `sucursal ${branchName(branch)}`}</p></div></div>
              <div className="op-finance-cash-trend" role="list" aria-label="Flujo de caja neto por mes">
                {operatingCashflowTrend.map((item) => {
                  const extent = Math.min(50, Math.abs(item.net) / operatingCashflowTrendScale * 50);
                  return <article role="listitem" key={item.period}>
                    <b>{monthLabel(item.period)}</b>
                    <span>Cobros <strong>{money(item.collections)}</strong></span>
                    <span>Salidas <strong>{money(item.outflows)}</strong></span>
                    <span className={`op-finance-cash-trend-net ${item.net < 0 ? 'is-negative' : 'is-positive'}`}>Neto <strong>{money(item.net)}</strong></span>
                    <div className="op-finance-cash-trend-track" role="img" aria-label={`Neto ${money(item.net)}`}><i className={item.net < 0 ? 'is-negative' : 'is-positive'} style={{ width: `${extent}%`, left: item.net < 0 ? `calc(50% - ${extent}%)` : '50%' }}/></div>
                  </article>;
                })}
              </div>
              <p className="op-finance-cost-note">Usa cobros POS, reembolsos liquidados y pagos efectivos de egresos por su fecha registrada. La sucursal seleccionada excluye gastos generales; “Todas” los incluye. No es utilidad contable ni presupuesto y no aplica los filtros de asesora o medio de pago.</p>
            </div>}
            {month && <div className="op-finance-month-comparison" aria-labelledby="op-finance-month-comparison-title">
              <div className="op-finance-month-comparison-heading"><div><span className="eyebrow">ANÁLISIS DEL PERIODO</span><h3 id="op-finance-month-comparison-title">Comparación con el mes anterior</h3><p>{monthLabel(month)} frente a {monthLabel(previousMonth)} · {branch === 'all' ? 'toda la empresa' : `sucursal ${branchName(branch)}`}</p></div></div>
              <div className="op-finance-month-comparison-grid">
                {[
                  { label: 'Cobros recibidos', current: operatingCashflow.collections, previous: previousOperatingCashflow.collections },
                  { label: 'Devoluciones liquidadas', current: operatingCashflow.refunds, previous: previousOperatingCashflow.refunds },
                  { label: 'Egresos pagados', current: operatingCashflow.expenses, previous: previousOperatingCashflow.expenses },
                  { label: 'Flujo neto registrado', current: operatingCashflow.net, previous: previousOperatingCashflow.net },
                ].map((item) => {
                  const difference = item.current - item.previous;
                  return <article key={item.label}>
                    <span>{item.label}</span><b>{money(item.current)}</b>
                    <small>Mes anterior: {money(item.previous)}</small>
                    <small className={difference < 0 ? 'is-negative' : difference > 0 ? 'is-positive' : ''}>Variación: {difference > 0 ? '+' : ''}{money(difference)}</small>
                  </article>;
                })}
              </div>
              <p className="op-finance-cost-note">Compara movimientos según su fecha efectiva y la sucursal seleccionada; no aplica los filtros de asesora o medio de pago. La variación es nominal y no representa presupuesto ni utilidad.</p>
            </div>}
            <div className="op-finance-expense-breakdown" aria-labelledby="op-finance-expense-breakdown-title">
              <div className="op-finance-expense-breakdown-heading"><div><span className="eyebrow">SALIDAS EFECTIVAS</span><h3 id="op-finance-expense-breakdown-title">Egresos pagados por categoría</h3></div><b>{money(operatingCashflow.branchExpenses + (branch === 'all' ? operatingCashflow.generalExpenses : 0))}</b></div>
              {operatingExpenseCategories.length ? <div className="op-finance-expense-breakdown-list">{operatingExpenseCategories.map(([category, amount]) => <div className="op-finance-expense-category" key={category}><div><span>{category}</span><b>{money(amount)}</b></div><div className="op-finance-expense-track" role="progressbar" aria-label={`${category}: ${money(amount)}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(amount / largestOperatingExpenseCategory * 100)}><i style={{ width: `${Math.max(2, amount / largestOperatingExpenseCategory * 100)}%` }} /></div></div>)}</div> : <p className="muted">No hay pagos efectivos de egresos para el mes y sucursal seleccionados.</p>}
              <p className="op-finance-cost-note">{branch === 'all' ? 'Incluye egresos generales y de sucursales.' : 'Incluye solo egresos asignados a la sucursal elegida; los generales aparecen aparte arriba.'} Las barras comparan montos entre categorías del filtro actual.</p>
            </div>
          </>}
          <p className="op-finance-cost-note">La cifra es un flujo de efectivo basado en registros, no utilidad contable. No incluye obligaciones pendientes, descuentos de nómina ni movimientos entre cajas. Los gastos generales no se distribuyen entre sucursales.</p>
        </section>}
        <FinanceControlPanel
          systemTransfers={payments
            .filter((p: any) => String(p.method || '').toLowerCase().includes('transfer'))
            .map((p: any) => {
              const sale = salesById.get(p.sale_id);
              return {
                id: String(p.id),
                saleCode: sale?.sale_code || String(p.sale_id || '').slice(0, 8),
                date: String(p.created_at || '').slice(0, 10),
                reference: String(p.reference || ''),
                amountCents: Math.round(Number(p.amount || 0) * 100),
              };
            })}
          discrepancyRecords={salesMatchingTeamAndBranch.map((sale: any) => {
            const ret = returnsBySale.get(sale.id) || { returnedValue: 0, settledRefund: 0 };
            const adjusted = Math.max(0, Number(sale.total || 0) - Number(ret.returnedValue || 0));
            const collected = Number(paymentsBySale.get(sale.id) || 0) - Number(ret.settledRefund || 0);
            return {
              saleId: String(sale.id),
              saleCode: sale.sale_code || String(sale.id).slice(0, 8),
              customerName: sale.customers?.full_name || 'Cliente sin identificar',
              saleTotalCents: Math.round(adjusted * 100),
              collectedNetCents: Math.round(collected * 100),
            };
          })}
        />
        <OperationsFinanceControls month={month} branch={branch} realtimeRefreshKey={realtimeRevision.expenses} />
      </>
    )}

    {/* TAB: CARTERA OR TODO */}
    {(activeTab === 'cartera' || activeTab === 'todo') && (
      <>
        {!saleReturnsError && (
          <PermanentReceivablesPanel
            rows={openReceivables.map(({ sale, adjustedTotal, returnedValue, settledRefund, pendingRefund, collected, balance, customerCredit }) => {
              let lastPaymentAt: string | null = null;
              for (const p of payments) {
                if (p.sale_id !== sale.id) continue;
                if (!lastPaymentAt || p.created_at > lastPaymentAt) lastPaymentAt = p.created_at;
              }
              return {
                id: sale.id,
                sale_code: sale.sale_code,
                customer_id: sale.customer_id,
                customer_name: sale.customers?.full_name || null,
                customer_phone: sale.customers?.phone || null,
                branch_id: sale.branch_id,
                branch_name: branchName(sale.branch_id),
                advisor_id: sale.advisor_id,
                advisor_name: personName(sale.advisor_id),
                created_at: sale.created_at,
                adjusted_total: adjustedTotal,
                returned_value: returnedValue,
                settled_refund: settledRefund,
                pending_refund: pendingRefund,
                collected,
                balance,
                customer_credit: customerCredit,
                last_payment_at: lastPaymentAt,
              };
            })}
            today={businessToday}
            branchId={branch}
            advisorId={advisor}
            canSeeCrm={canSeeCrm}
            canRecordPayment={canEditSales || canManageCashRegisters}
            onPaymentRecorded={() => triggerFinanceRefresh('Abono registrado y cartera actualizada.')}
          />
        )}
        <section className="panel op-finance-receivables" aria-labelledby="op-finance-receivables-title">
          <div className="panel-heading"><div><span className="eyebrow">POS → DEVOLUCIONES → FINANZAS → CRM · SALDOS ABIERTOS</span><h2 id="op-finance-receivables-title">Antigüedad de saldos por cobrar</h2><p className="op-finance-cost-note">La venta se ajusta por el valor de artículos devueltos. Solo los reembolsos liquidados reducen el cobro neto. El filtro de mes y medio de pago no aplica; se usan asesora y sucursal.</p></div><div className="op-finance-heading-actions"><button className="button button-outline" onClick={downloadReceivablesCsv} disabled={!openReceivables.length || !!saleReturnsError}><Download size={15}/> Exportar saldos CSV</button><a className="button button-outline" href="/operaciones/pos">Abrir POS <ArrowUpRight size={15}/></a>{canSeeCrm && <a className="button button-outline" href="/operaciones/clientes">Abrir CRM <ArrowUpRight size={15}/></a>}</div></div>
          {saleReturnsError && <p className="op-finance-cost-error" role="alert">{saleReturnsError}</p>}
          {!saleReturnsError && <><div className="op-finance-receivables-metrics"><article className="is-total"><span>Saldo abierto ajustado</span><b>{money(openReceivables.reduce((sum, item) => sum + item.balance, 0))}</b><small>{receivablesWithBalance.length} ventas con saldo</small></article>{receivableAging.map((bucket) => <article key={bucket.label}><span>{bucket.label}</span><b>{money(bucket.amount)}</b><small>{bucket.count} ventas desde POS</small></article>)}<article className={customerCredits.length ? 'is-unlinked' : ''}><span>Saldo a favor por revisar</span><b>{money(customerCredits.reduce((sum, item) => sum + item.customerCredit, 0))}</b><small>{customerCredits.length} ventas · sin liquidación automática</small></article><article className={receivablesWithoutCrm.length ? 'is-unlinked' : ''}><span>Sin ficha CRM vinculada</span><b>{money(receivablesWithoutCrmAmount)}</b><small>{receivablesWithoutCrm.length} ventas con saldo</small></article></div>
          {openReceivables.length ? <div className="op-finance-receivables-list">{openReceivables.slice(0, 10).map(({ sale, total, adjustedTotal, returnedValue, settledRefund, pendingRefund, collected, balance, customerCredit, ageDays }) => <article key={sale.id}>
            <div className="op-finance-receivables-sale"><b>{sale.sale_code || sale.id.slice(0, 8)} · {sale.customers?.full_name || 'Cliente sin nombre'}</b><span>{timestamp(sale.created_at)} · {personName(sale.advisor_id)} · {branchName(sale.branch_id)}</span></div>
            <div className="op-finance-receivables-progress"><div><span>Cobrado neto {money(collected)} de {money(adjustedTotal)}{returnedValue > 0 ? ` · devuelto ${money(returnedValue)}` : ''}{settledRefund > 0 ? ` · reembolsado ${money(settledRefund)}` : ''}{pendingRefund > 0 ? ` · reembolso pendiente ${money(pendingRefund)}` : ''}</span><b>{balance > 0 ? money(balance) : `A favor ${money(customerCredit)}`}</b></div><div className="op-finance-receivables-track" role="progressbar" aria-label={`Cobrado neto ${money(collected)} de ${money(adjustedTotal)}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(adjustedTotal > 0 ? Math.max(0, collected) / adjustedTotal * 100 : 100))}><i style={{ width: `${Math.min(100, Math.max(0, adjustedTotal > 0 ? Math.max(0, collected) / adjustedTotal * 100 : 100))}%` }}/></div></div>
            <span className={`op-finance-receivables-age ${ageDays > 30 ? 'is-aged' : ''}`}>{ageDays} días desde la venta</span>
            {sale.customer_id && canSeeCrm ? <a className="op-finance-receivables-crm" href={`/operaciones/clientes?cliente=${encodeURIComponent(sale.customer_id)}`}>Abrir ficha CRM <ArrowUpRight size={13}/></a> : <span className={`op-finance-receivables-crm ${sale.customer_id ? '' : 'is-unlinked'}`}>{sale.customer_id ? 'Ficha CRM vinculada' : 'Sin ficha CRM'}</span>}
          </article>)}</div> : <div className="op-finance-ledger-empty"><Banknote size={23}/><b>Sin saldos abiertos en este alcance</b><span>Cambia la asesora o la sucursal para revisar otras ventas confirmadas.</span></div>}
          {openReceivables.length > 10 && <p className="op-finance-cost-note">Se muestran las 10 ventas con mayor antigüedad; el resumen y el CSV consideran {receivablesWithBalance.length} saldos abiertos y {customerCredits.length} saldos a favor.</p>}
          <p className="op-finance-cost-note">Los días son antigüedad desde la venta, no mora contractual. El valor devuelto usa cantidad por precio unitario guardado en POS; cobrado neto resta únicamente reembolsos liquidados. Los reembolsos pendientes se muestran aparte y el saldo a favor requiere revisión manual. No se crean pagos, créditos ni compensaciones automáticamente. Las fichas CRM permiten documentar el seguimiento.</p></>}
        </section>

        {canSeeRefundSettlements && <section className="panel op-finance-refund-panel" aria-labelledby="op-finance-refund-title">
          <div className="panel-heading"><div><span className="eyebrow">POS → DEVOLUCIONES → CAJA → FINANZAS</span><h2 id="op-finance-refund-title">Cobros y reembolsos liquidados</h2><p className="op-finance-cost-note">Filtra por la fecha real del cobro o de la liquidación, además de asesora, sucursal y medio.</p></div><button className="button button-outline" onClick={downloadRefundsCsv} disabled={!refundsSettledInPeriod.length}><Download size={15}/> Exportar reembolsos</button></div>
          {refundSettlementError ? <p className="op-finance-cost-error" role="alert">{refundSettlementError}</p> : <>
            <div className="op-finance-refund-metrics"><article><span>Cobros POS del periodo</span><b>{money(posCashInflow)}</b><small>Incluye ventas anuladas si hubo cobro efectivo registrado</small></article><article><span>Reembolsos liquidados</span><b>{money(posRefundOutflow)}</b><small>{refundsSettledInPeriod.length} liquidaciones con fecha efectiva</small></article><article className={posNetCashFlow < 0 ? 'is-negative' : ''}><span>Flujo neto POS</span><b>{money(posNetCashFlow)}</b><small>Cobros menos reembolsos liquidados</small></article></div>
            <div className="op-finance-table-wrap"><table className="op-finance-table"><thead><tr><th>Liquidado</th><th>Devolución</th><th>Venta</th><th>Asesora</th><th>Sucursal</th><th>Medio</th><th>Referencia / caja</th><th>Monto</th></tr></thead><tbody>{[...refundsSettledInPeriod].sort((a, b) => new Date(b.settled_at).getTime() - new Date(a.settled_at).getTime()).slice(0, 100).map((refund) => { const sale = salesById.get(refund.sale_id); return <tr key={refund.id}><td>{timestamp(refund.settled_at)}</td><td><Link to={`/operaciones/finanzas?saleId=${refund.sale_id}&returnId=${refund.return_id}`}>{refund.return_code}</Link></td><td><Link to={`/operaciones/finanzas?saleId=${refund.sale_id}`}>{sale?.sale_code || refund.sale_id.slice(0, 8)}</Link></td><td>{personName(sale?.advisor_id)}</td><td>{branchName(refund.branch_id)}</td><td>{refund.method}</td><td>{refund.reference || (refund.cash_session_id ? `Caja ${refund.cash_session_id.slice(0, 8)}` : '—')}</td><td>{money(refund.amount)}</td></tr>; })}{!refundsSettledInPeriod.length && <tr><td colSpan={8}>No hay reembolsos liquidados en el periodo seleccionado.</td></tr>}</tbody></table></div>
            <p className="op-finance-cost-note">El flujo neto POS incluye cobros y reembolsos liquidados; no descuenta compras, nómina ni otros egresos. Los reembolsos en efectivo se registran también como salida en el cierre de su caja. La tabla muestra hasta 100 liquidaciones; los indicadores incluyen todo el periodo.</p>
          </>}
        </section>}

        {canSeeCrm && <section className="panel op-finance-customer-analysis" aria-labelledby="op-finance-customer-analysis-title">
          <div className="panel-heading"><div><span className="eyebrow">FINANZAS → CRM · CLIENTES</span><h2 id="op-finance-customer-analysis-title">Concentración de ventas por cliente</h2><p className="op-finance-cost-note">Ventas confirmadas del periodo, asesora y sucursal seleccionados; los retornos registrados reducen el valor. El filtro de medio de pago no aplica.</p></div><a className="button button-outline" href="/operaciones/clientes">Abrir CRM <ArrowUpRight size={15}/></a></div>
          {saleReturnsError ? <p className="op-finance-cost-error" role="alert">No se calcula el valor ajustado por cliente porque no se pudieron cargar las devoluciones.</p> : <>
            <div className="op-finance-customer-metrics">
              <article><span>Clientes con compras</span><b>{customerRevenueAnalysis.customers}</b><small>En el periodo seleccionado</small></article>
              <article><span>Clientes recurrentes</span><b>{customerRevenueAnalysis.repeatCustomers}</b><small>Más de una venta en el periodo</small></article>
              <article><span>Ventas de los 5 principales</span><b>{customerRevenueAnalysis.customers ? `${Math.round(customerRevenueAnalysis.topFiveShare * 100)}%` : '—'}</b><small>Porción de ventas vinculadas al CRM</small></article>
              <article className={customerRevenueAnalysis.unlinkedSales ? 'is-unlinked' : ''}><span>Ventas sin ficha CRM</span><b>{money(customerRevenueAnalysis.unlinkedRevenue)}</b><small>{customerRevenueAnalysis.unlinkedSales} ventas sin cliente asociado</small></article>
            </div>
            <div className="op-finance-customer-source-summary">
              <div><span className="eyebrow">SITIO WEB → CRM → FINANZAS</span><h3>Compras de clientes captados desde el sitio</h3><p>Ventas del periodo vinculadas a clientes cuyo origen en CRM es una solicitud web.</p></div>
              <div><b>{money(customerRevenueAnalysis.websiteOriginRevenue)}</b><span>{customerRevenueAnalysis.websiteOriginSales} ventas · {customerRevenueAnalysis.websiteOriginCustomers} clientes</span></div>
              <small>Conecta solicitudes públicas, CRM y POS; no mide retorno ni atribuye ventas a una campaña específica.</small>
            </div>
            {customerRevenueAnalysis.topCustomers.length ? <div className="op-finance-customer-list">{customerRevenueAnalysis.topCustomers.map((customer, index) => <article key={customer.id}>
              <div className="op-finance-customer-rank"><span>{index + 1}</span><div><b>{customer.name}</b><small>{customer.sales} {customer.sales === 1 ? 'venta' : 'ventas'} · saldo abierto {money(customer.openBalance)}</small><small>{saleLinesError ? 'Producto frecuente no disponible: falló la carga de líneas.' : customer.topProduct ? `Producto más frecuente: ${customer.topProduct} · ${customer.topProductSales} ${customer.topProductSales === 1 ? 'venta' : 'ventas'}` : 'Sin líneas de producto vinculadas en este periodo'}</small><small>{customer.openBalance > 0.005 ? 'Seguimiento sugerido: revisar el saldo abierto antes de cerrar otra venta.' : customer.sales > 1 && customer.topProductSales > 1 ? `Seguimiento sugerido: consultar si necesita reponer ${customer.topProduct}.` : customer.sales > 1 ? 'Seguimiento sugerido: revisar compras recientes y registrar preferencias en CRM.' : 'Seguimiento sugerido: registrar preferencias y próxima fecha de contacto en CRM.'}</small></div></div>
              <div className="op-finance-customer-value"><b>{money(customer.revenue)}</b><a href={`/operaciones/clientes?cliente=${encodeURIComponent(customer.id)}`}>Ver ficha CRM <ArrowUpRight size={13}/></a></div>
              <div className="op-finance-customer-track" role="progressbar" aria-label={`${customer.name}: ${money(customer.revenue)} de ventas`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(customer.revenue / Math.max(1, customerRevenueAnalysis.linkedRevenue) * 100)}><i style={{ width: `${Math.max(2, customer.revenue / Math.max(1, customerRevenueAnalysis.linkedRevenue) * 100)}%` }}/></div>
            </article>)}</div> : <div className="op-finance-ledger-empty"><Banknote size={22}/><b>Sin ventas vinculadas al CRM en este alcance</b><span>Las ventas sin ficha se cuentan aparte y pueden asociarse al registrar un ingreso manual.</span></div>}
            <p className="op-finance-cost-note">El porcentaje de concentración compara los 5 clientes principales con todas las ventas que sí tienen ficha CRM. El valor no es utilidad y no incluye costos ni gastos.</p>
          </>}
        </section>}
      </>
    )}

    {/* TAB: COSTOS OR TODO */}
    {canSeeInventoryCosts && (activeTab === 'costos' || activeTab === 'todo') && (
      <>
        <section className="panel op-finance-cost-panel" aria-labelledby="op-finance-cost-title">
          <div className="panel-heading"><div><span className="eyebrow">INVENTARIO → POS → FINANZAS</span><h2 id="op-finance-cost-title">Costo de inventario capturado en ventas</h2></div></div>
          {inventoryCostError ? <p className="op-finance-cost-error" role="alert">{inventoryCostError}</p> : inventoryCostLoading ? <p className="muted">Calculando referencia de costos para este periodo…</p> : inventoryCostSummary ? <div className="op-finance-cost-metrics op-finance-return-cost-metrics">
            <article><span>Costo neto de artículos vendidos</span><b>{money(Number(inventoryCostSummary.cost_total || 0))}</b><small>Descuenta las unidades devueltas que reingresaron al stock</small></article>
            <article><span>Costo restituido por devoluciones</span><b>{money(Number(inventoryCostSummary.restocked_return_cost || 0))}</b><small>{Number(inventoryCostSummary.restocked_return_units || 0)} unidades registradas como reingresadas a inventario</small></article>
            <article><span>Cobertura de costo en líneas de inventario</span><b>{Number(inventoryCostSummary.inventory_lines || 0) + Number(inventoryCostSummary.missing_inventory_cost_lines || 0) > 0 ? `${Math.round(Number(inventoryCostSummary.inventory_lines || 0) / (Number(inventoryCostSummary.inventory_lines || 0) + Number(inventoryCostSummary.missing_inventory_cost_lines || 0)) * 100)}%` : '—'}</b><small>{inventoryCostSummary.inventory_lines || 0} con costo · {inventoryCostSummary.missing_inventory_cost_lines || 0} sin costo configurado</small></article>
          </div> : <p className="muted">Aún no hay datos de costo para este periodo.</p>}
          <p className="op-finance-cost-note">Se agrupa por fecha de venta y descuenta devoluciones con destino «Reintegrar como vendible». «Separar para revisión» y «Registrar como merma» conservan el costo de la venta. Es una referencia operativa, no utilidad contable; excluye servicios y costos indirectos.</p>
        </section>

        <section className="panel op-finance-cost-panel" aria-labelledby="op-finance-catalog-cost-title">
          <div className="panel-heading op-finance-catalog-cost-heading"><div><span className="eyebrow">INVENTARIO → FINANZAS · CATÁLOGO ACTUAL</span><h2 id="op-finance-catalog-cost-title">Variantes activas sin costo unitario</h2></div><div className="op-finance-cost-actions"><button className="button button-outline" onClick={() => setInventoryCatalogCostRefreshKey((key) => key + 1)} disabled={inventoryCatalogCostLoading}><RefreshCw className={inventoryCatalogCostLoading ? 'spin' : ''} size={15}/> Actualizar</button><a className="button button-outline" href="/operaciones/inventario">Revisar en Inventario <ArrowUpRight size={15}/></a><button className="button button-outline" onClick={downloadMissingInventoryCostsCsv} disabled={!inventoryCatalogCostSummary?.missing_variants.length}><Download size={15}/> Exportar pendientes</button></div></div>
          <p className="op-finance-cost-note">Este control es global para las variantes activas del catálogo y no cambia con los filtros de mes, asesora o sucursal. Configurar un costo mejora las próximas capturas; no modifica los snapshots de ventas pasadas.</p>
          {inventoryCatalogCostError ? <p className="op-finance-cost-error" role="alert">{inventoryCatalogCostError}</p> : inventoryCatalogCostLoading ? <p className="muted">Revisando costos unitarios del catálogo activo…</p> : inventoryCatalogCostSummary ? <>
            <div className="op-finance-cost-metrics op-finance-catalog-cost-metrics">
              <article><span>Variantes activas</span><b>{inventoryCatalogCostSummary.active_variants}</b><small>Productos vigentes en Inventario</small></article>
              <article><span>Con costo configurado</span><b>{inventoryCatalogCostSummary.configured_variants}</b><small>Costos privados gestionados desde Inventario</small></article>
              <article><span>Sin costo configurado</span><b>{inventoryCatalogCostSummary.missing_variants.length}</b><small>Requieren revisión de costo unitario</small></article>
              <article><span>Cobertura del catálogo</span><b>{inventoryCatalogCostSummary.active_variants ? `${Math.round(inventoryCatalogCostSummary.configured_variants / inventoryCatalogCostSummary.active_variants * 100)}%` : '—'}</b><small>Variantes activas con costo registrado</small></article>
            </div>
            {inventoryCatalogCostSummary.missing_variants.length ? <>
              <div className="op-finance-table-wrap"><table className="op-finance-table"><thead><tr><th>Producto</th><th>SKU de producto</th><th>Variante</th><th>SKU de variante</th></tr></thead><tbody>{inventoryCatalogCostSummary.missing_variants.slice(0, 12).map((variant) => <tr key={variant.id}><td>{variant.inventory_item?.name || 'Producto sin nombre'}</td><td>{variant.inventory_item?.sku || '—'}</td><td>{variant.label || 'Variante general'}</td><td>{variant.sku}</td></tr>)}</tbody></table></div>
              {inventoryCatalogCostSummary.missing_variants.length > 12 && <p className="op-finance-cost-note">Se muestran las primeras 12 variantes por SKU; el CSV exporta las {inventoryCatalogCostSummary.missing_variants.length} pendientes.</p>}
            </> : <p className="op-finance-cost-note">Todas las variantes activas tienen un costo unitario configurado.</p>}
          </> : <p className="muted">No se pudo preparar el resumen de costos del catálogo.</p>}
        </section>

        <section className="panel op-finance-cost-panel" aria-labelledby="op-finance-material-title">
          <div className="panel-heading"><div><span className="eyebrow">INVENTARIO → POS Y PRODUCCIÓN → FINANZAS</span><h2 id="op-finance-material-title">Costo de materiales consumidos</h2></div></div>
          {materialCostError ? <p className="op-finance-cost-error" role="alert">{materialCostError}</p> : materialCostLoading ? <p className="muted">Calculando consumos de materiales para este periodo…</p> : materialCostSummary ? <div className="op-finance-cost-metrics">
            <article><span>Costo de materiales registrados</span><b>{money(Number(materialCostSummary.material_cost_total || 0))}</b><small>Basado en el costo guardado al descontar stock</small></article>
            <article><span>Cobertura de costo por movimiento</span><b>{Number(materialCostSummary.consumption_movements || 0) > 0 ? `${Math.round(Number(materialCostSummary.costed_movements || 0) / Number(materialCostSummary.consumption_movements || 1) * 100)}%` : '—'}</b><small>{materialCostSummary.costed_movements || 0} con costo · {materialCostSummary.missing_cost_movements || 0} sin costo al consumir</small></article>
          </div> : <p className="muted">Aún no hay consumos de materiales capturados para este periodo.</p>}
          <div className="op-finance-material-links"><a className="button button-outline" href="/operaciones/flujos">Ver producción</a><a className="button button-outline" href="/operaciones/inventario">Ver inventario</a></div>
          <p className="op-finance-cost-note">Incluye salidas registradas por recetas de venta y consumos de órdenes de producción. Se captura desde la activación del control; no estima costos históricos sin snapshot ni representa utilidad contable.</p>
        </section>

        <FleetConsumablesAndCostPanel
          organizationId={organizationId || undefined}
          branchId={branch !== 'all' ? branch : undefined}
          mode="finance"
        />
      </>
    )}

    {/* TAB: ASESORAS OR TODO */}
    {(activeTab === 'asesoras' || activeTab === 'todo') && (
      <AdvisorFinance allAdvisors embedded />
    )}

    {/* Shared Quotes Analysis & Payments Table (Always in Ventas or Todo) */}
    {(activeTab === 'ventas' || activeTab === 'todo') && (
      <>
        {canSeeQuotes && <section className="panel op-finance-quote-analysis" aria-labelledby="op-finance-quote-analysis-title">
          <div className="panel-heading"><div><span className="eyebrow">COTIZADOR → POS → FINANZAS</span><h2 id="op-finance-quote-analysis-title">Ventas vinculadas a cotizaciones</h2><p className="op-finance-cost-note">Ventas confirmadas del periodo, asesora y sucursal seleccionados. El filtro de medio de pago no aplica.</p></div><a className="button button-outline" href="/operaciones/cotizador">Abrir Cotizador <ArrowUpRight size={15}/></a></div>
          {saleReturnsError && <p className="op-finance-cost-error" role="alert">No se puede calcular el valor neto de ventas cotizadas porque no se pudieron cargar las devoluciones; los conteos de vínculos siguen disponibles.</p>}
          <div className="op-finance-quote-metrics">
            <article><span>Valor de ventas con vínculo</span><b>{saleReturnsError ? '—' : money(quoteSalesAnalysis.netSalesValue)}</b><small>{saleReturnsError ? 'Devoluciones pendientes de cargar' : 'Valor neto de devoluciones registradas'}</small></article>
            <article><span>Ventas vinculadas</span><b>{quoteSalesAnalysis.sales}</b><small>{Math.round(quoteSalesAnalysis.salesShare * 100)}% de {salesInPeriod.length} ventas confirmadas del periodo</small></article>
            <article><span>Cotizaciones asociadas</span><b>{quoteSalesAnalysis.quotes}</b><small>Identificadores únicos vinculados a ventas</small></article>
          </div>
          {!quoteSalesAnalysis.sales && <div className="op-finance-ledger-empty"><ChartNoAxesCombined size={22}/><b>Sin ventas vinculadas a cotizaciones en este alcance</b><span>Al confirmar en POS una venta que parte de una cotización, Finanzas podrá medir su valor en este periodo.</span></div>}
          <p className="op-finance-cost-note">La proporción mide ventas con un vínculo guardado en POS; no es una tasa de conversión del Cotizador porque no compara la cohorte completa de cotizaciones emitidas. El valor no es recaudo ni utilidad.</p>
        </section>}

        <section className="panel op-finance-sales-control-panel" aria-labelledby="op-finance-sales-control-title">
          <div className="panel-heading op-finance-sales-control-head">
            <div>
              <span className="eyebrow">CONTROL ADMINISTRATIVO · POS</span>
              <h2 id="op-finance-sales-control-title">Ventas confirmadas del periodo ({sortedPeriodSales.length})</h2>
              <p className="op-finance-cost-note">Revisa la ficha completa, corrige precios o pagos y elimina ventas duplicadas o de ejemplo con restitución atómica de inventario.</p>
            </div>
            <div className="op-finance-sales-toolbar">
              <input
                type="search"
                className="op-finance-search-input"
                value={salesSearch}
                onChange={(event) => setSalesSearch(event.target.value)}
                placeholder="Buscar código, cliente, producto o nota…"
                aria-label="Buscar ventas confirmadas"
              />
              {canDeleteSales && (
                <>
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => {
                      const detected = sortedPeriodSales.filter(isProbableTestSaleRecord).map((sale) => sale.id);
                      if (!detected.length) {
                        setActionNotice('No se detectaron ventas con palabras de prueba/ejemplo ni montos <= $1 en este periodo.');
                        return;
                      }
                      setSelectedTestSaleIds(detected);
                      setActionNotice(`${detected.length} ventas marcadas como candidatas de prueba o ejemplo para revisión.`);
                    }}
                  >
                    <FlaskConical size={15} /> Detectar pruebas
                  </button>
                  {selectedBulkSales.length > 0 && (
                    <>
                      <button
                        type="button"
                        className="button button-outline op-finance-danger-btn"
                        onClick={() => setAdminDeleteTarget({
                          kind: 'bulk_test',
                          saleIds: selectedBulkSales.map((sale) => sale.id),
                          sessionIds: [],
                          saleCodes: selectedBulkSales.map((sale) => sale.sale_code || sale.id.slice(0, 8)),
                          totalAmount: selectedBulkSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0),
                        })}
                      >
                        <Trash2 size={15} /> Limpiar {selectedBulkSales.length}
                      </button>
                      <button
                        type="button"
                        className="button button-outline"
                        onClick={() => setSelectedTestSaleIds([])}
                      >
                        Quitar selección
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="op-finance-table-wrap">
            <table className="op-finance-table">
              <thead>
                <tr>
                  {canDeleteSales && <th className="op-finance-col-check">Sel.</th>}
                  <th>Fecha</th>
                  <th>Venta</th>
                  <th>Cliente</th>
                  <th>Asesora / Sucursal</th>
                  <th>Neto</th>
                  <th>Cobrado</th>
                  <th>Saldo</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {sortedPeriodSales.slice(0, 80).map((sale) => {
                  const netTotal = netSaleAmount(sale, returnsBySale);
                  const collected = Number(paymentsBySale.get(sale.id) || 0) - Number(returnsBySale.get(sale.id)?.settledRefund || 0);
                  const balance = Math.max(0, netTotal - collected);
                  const probableTest = isProbableTestSaleRecord(sale);
                  const checked = selectedTestSaleIds.includes(sale.id);
                  return (
                    <tr key={sale.id} className={probableTest ? 'is-probable-test' : ''}>
                      {canDeleteSales && (
                        <td className="op-finance-col-check">
                          <input
                            type="checkbox"
                            checked={checked}
                            aria-label={`Seleccionar venta ${sale.sale_code || sale.id.slice(0, 8)}`}
                            onChange={(event) => {
                              setSelectedTestSaleIds((prev) => (
                                event.target.checked
                                  ? [...new Set([...prev, sale.id])]
                                  : prev.filter((id) => id !== sale.id)
                              ));
                            }}
                          />
                        </td>
                      )}
                      <td>{timestamp(sale.created_at)}</td>
                      <td>
                        <div className="op-finance-sale-code-cell">
                          <Link to={`/operaciones/finanzas?saleId=${sale.id}`}><b>{sale.sale_code || sale.id.slice(0, 8)}</b></Link>{sale.central_quote_id && <Link to={`/operaciones/cotizador?quoteId=${sale.central_quote_id}`}>Cotización origen</Link>}
                          {probableTest && <span className="op-finance-test-pill"><FlaskConical size={11} /> Ejemplo/Test</span>}
                        </div>
                      </td>
                      <td>{sale.customers?.full_name || 'Mostrador / Sin ficha'}</td>
                      <td>{personName(sale.advisor_id)} · {branchName(sale.branch_id)}</td>
                      <td>{money(netTotal)}</td>
                      <td>{money(collected)}</td>
                      <td>{money(balance)}</td>
                      <td>
                        <div className="op-finance-row-actions">
                          <button
                            type="button"
                            className="op-finance-mini-btn"
                            onClick={() => setDocSaleTarget({ id: sale.id, code: sale.sale_code || sale.id.slice(0, 8) })}
                            title="Ver ficha completa de la venta"
                          >
                            <Eye size={13} /> Ficha
                          </button>
                          {canEditSales && (
                            <button
                              type="button"
                              className="op-finance-mini-btn"
                              onClick={() => setEditingSaleTarget({ id: sale.id, branchName: branchName(sale.branch_id) })}
                              title="Editar venta confirmada"
                            >
                              <Edit3 size={13} /> Editar
                            </button>
                          )}
                          {canDeleteSales && (
                            <button
                              type="button"
                              className="op-finance-mini-btn is-danger"
                              onClick={() => setAdminDeleteTarget({
                                kind: 'sale',
                                saleId: sale.id,
                                saleCode: sale.sale_code || sale.id.slice(0, 8),
                                customerName: sale.customers?.full_name || 'Mostrador',
                                total: Number(sale.total || 0),
                                status: sale.status,
                                createdAt: sale.created_at,
                                isLikelyTest: probableTest,
                              })}
                              title="Eliminar venta permanentemente y restituir stock"
                            >
                              <Trash2 size={13} /> Eliminar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!sortedPeriodSales.length && (
                  <tr>
                    <td colSpan={canDeleteSales ? 9 : 8}>No hay ventas confirmadas que coincidan con estos filtros.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {sortedPeriodSales.length > 80 && (
            <p className="op-finance-cost-note">Mostrando las 80 ventas confirmadas más recientes de {sortedPeriodSales.length} en este filtro.</p>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading"><div><span className="eyebrow">MOVIMIENTOS REGISTRADOS</span><h2>Abonos recibidos</h2></div><button className="button button-outline" onClick={downloadCsv} disabled={!paymentsInPeriod.length}><Download size={15} /> Exportar CSV</button></div>
          <div className="op-finance-table-wrap"><table className="op-finance-table">
            <thead><tr><th>Fecha</th><th>Asesora</th><th>Venta</th><th>Sucursal</th><th>Medio</th><th>Registró el pago</th><th>Monto</th></tr></thead>
            <tbody>{[...paymentsInPeriod].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map((payment) => {
              const sale = salesById.get(payment.sale_id);
              return <tr key={payment.id}>
                <td>{timestamp(payment.created_at)}</td><td>{personName(sale?.advisor_id)}</td>
                <td><Link to={`/operaciones/finanzas?saleId=${payment.sale_id}`}>{sale?.sale_code || payment.sale_id.slice(0, 8)}</Link> · {sale?.customers?.full_name || 'Cliente sin nombre'}</td>
                <td>{branchName(sale?.branch_id)}</td><td>{paymentMethodLabel(payment.method)}</td>
                <td>{personName(payment.created_by)}</td><td>{money(payment.amount)}</td>
              </tr>;
            })}{!paymentsInPeriod.length && <tr><td colSpan={7}>No hay abonos para mostrar con los filtros elegidos.</td></tr>}</tbody>
          </table></div>
        </section>
      </>
    )}

    <aside className="op-flow-footnote"><PackageCheck size={16} /><span>Las ventas confirmadas y sus abonos provienen de POS. El centro financiero incorpora egresos operativos, obligaciones y previsiones; nómina permanece separada y no se procesa aquí.</span></aside>
  </div>;
}

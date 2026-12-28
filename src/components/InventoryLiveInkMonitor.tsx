import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CMYK_COLOR_CONFIG,
  CMYK_INK_STOCK_THRESHOLDS,
  getColorConfig,
  getCmykInkStatusClass,
  getCmykInkStockLabel,
  getCmykInkStockLevel,
  getCmykInkStockPercent,
  type CmykInkStockLevel,
} from '../lib/cmykInkConfig';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Check,
  ChevronDown,
  Droplet,
  Droplets,
  Edit2,
  ExternalLink,
  Flame,
  Info,
  Layers,
  LayoutGrid,
  Link,
  LoaderCircle,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  Archive,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlink,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../auth/AuthProvider';
import { InventoryLiveActionBar } from './InventoryLiveActionBar';
import { InventoryCmykBatchModal } from './InventoryCmykBatchModal';
import './inventory-live-ink-monitor.css';

const closeLiveModalOnBackdrop = (
  event: React.MouseEvent<HTMLDivElement>,
  onClose: () => void,
  busy = false,
) => {
  if (event.target === event.currentTarget && !busy) onClose();
};

export type ActiveInk = {
  id: string;
  organization_id: string;
  branch_id: string;
  variant_id: string | null;
  location_code: string;
  machine_name: string;
  color_code: 'C' | 'M' | 'Y' | 'K' | 'LC' | 'LM' | 'W' | 'V' | 'FL' | 'OTRO';
  color_name: string;
  color_hex: string;
  ink_type: 'ecosolvente' | 'solvente' | 'sublimacion' | 'uv' | 'dtf' | 'acuosa' | 'otro';
  tank_capacity_ml: number;
  remaining_percent: number;
  status: 'en_uso' | 'bajo' | 'critico' | 'agotado';
  operator_name: string;
  notes: string;
  last_measured_at: string;
  created_at: string;
  updated_at: string;
  archived_at?: string | null;
};

export type InventoryVariantOption = {
  variantId: string;
  name: string;
  variant: string;
  sku: string;
  quantity: number;
  unit: string;
  category: string;
};

type InventoryLiveInkMonitorProps = {
  organizationId: string;
  branches: Array<{ id: string; name: string }>;
  canEdit: boolean;
  onNotice?: (msg: string) => void;
  operatorDefaultName?: string;
  inventoryItems?: any[];
  onRefreshInventory?: () => Promise<void> | void;
  categories?: Array<{ id: string; name: string; code?: string }>;
  areas?: Array<{ id: string; name: string; code?: string }>;
};

export type { ColorConfig, CmykInkStockLevel } from '../lib/cmykInkConfig';
export { CMYK_COLOR_CONFIG, getColorConfig };

export type ChannelDraft = {
  id?: string;
  colorCode: ActiveInk['color_code'];
  colorName: string;
  colorHex: string;
  capacityMl: number;
  initialPercent: number;
  variantId: string;
};

export type PrinterPreset = 'cmyk' | 'cmyk_lc_lm' | 'cmyk_uv_w_v' | 'custom';

// Datos por defecto para arranque
const INITIAL_DEMO_INKS: ActiveInk[] = [
  {
    id: 'demo-c1',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Gran Formato 3.20m',
    color_code: 'C',
    color_name: 'Cian',
    color_hex: '#00AEEF',
    ink_type: 'ecosolvente',
    tank_capacity_ml: 1000,
    remaining_percent: 65,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-m1',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Gran Formato 3.20m',
    color_code: 'M',
    color_name: 'Magenta',
    color_hex: '#EC008C',
    ink_type: 'ecosolvente',
    tank_capacity_ml: 1000,
    remaining_percent: 45,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-y1',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Gran Formato 3.20m',
    color_code: 'Y',
    color_name: 'Amarillo',
    color_hex: '#FACC15',
    ink_type: 'ecosolvente',
    tank_capacity_ml: 1000,
    remaining_percent: 18,
    status: 'bajo',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-k1',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Gran Formato 3.20m',
    color_code: 'K',
    color_name: 'Negro',
    color_hex: '#18181B',
    ink_type: 'ecosolvente',
    tank_capacity_ml: 1000,
    remaining_percent: 80,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-c2',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Impresión y Corte',
    color_code: 'C',
    color_name: 'Cian',
    color_hex: '#00AEEF',
    ink_type: 'ecosolvente',
    tank_capacity_ml: 1000,
    remaining_percent: 90,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-m2',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Impresión y Corte',
    color_code: 'M',
    color_name: 'Magenta',
    color_hex: '#EC008C',
    ink_type: 'ecosolvente',
    tank_capacity_ml: 1000,
    remaining_percent: 12,
    status: 'critico',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-y2',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Impresión y Corte',
    color_code: 'Y',
    color_name: 'Amarillo',
    color_hex: '#FACC15',
    ink_type: 'ecosolvente',
    tank_capacity_ml: 1000,
    remaining_percent: 75,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-k2',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Impresión y Corte',
    color_code: 'K',
    color_name: 'Negro',
    color_hex: '#18181B',
    ink_type: 'ecosolvente',
    tank_capacity_ml: 1000,
    remaining_percent: 85,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-c3',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Sublimación / Calandra',
    color_code: 'C',
    color_name: 'Cian',
    color_hex: '#00AEEF',
    ink_type: 'sublimacion',
    tank_capacity_ml: 1000,
    remaining_percent: 50,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-m3',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Sublimación / Calandra',
    color_code: 'M',
    color_name: 'Magenta',
    color_hex: '#EC008C',
    ink_type: 'sublimacion',
    tank_capacity_ml: 1000,
    remaining_percent: 60,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-y3',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Sublimación / Calandra',
    color_code: 'Y',
    color_name: 'Amarillo',
    color_hex: '#FACC15',
    ink_type: 'sublimacion',
    tank_capacity_ml: 1000,
    remaining_percent: 40,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'demo-k3',
    organization_id: '57b8e2ab-9dd3-491b-9402-7176da9ba98c',
    branch_id: 'f499caf7-6286-4c6e-abd7-d79fa58c27d0',
    variant_id: null,
    location_code: 'MAIN',
    machine_name: 'Plotter Sublimación / Calandra',
    color_code: 'K',
    color_name: 'Negro',
    color_hex: '#18181B',
    ink_type: 'sublimacion',
    tank_capacity_ml: 1000,
    remaining_percent: 70,
    status: 'en_uso',
    operator_name: 'Taller',
    notes: 'Configuración inicial',
    last_measured_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

function getInkLevelStatus(percent: number): ActiveInk['status'] {
  const level = getCmykInkStockLevel(percent);
  if (level === 'empty') return 'agotado';
  if (level === 'critical') return 'critico';
  if (level === 'low') return 'bajo';
  return 'en_uso';
}

function dedupeActiveInkChannels(entries: ActiveInk[]) {
  const visibleByChannel = new Map<string, ActiveInk>();
  let duplicateCount = 0;

  for (const ink of entries) {
    const machineKey = String(ink.machine_name || '')
      .trim()
      .toLocaleLowerCase('es')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    const channelKey = ink.variant_id ? `variant:${ink.variant_id}` : `unlinked:${ink.id}`;
    const key = `${ink.branch_id}:${machineKey}:${channelKey}`;
    const existing = visibleByChannel.get(key);

    if (!existing) {
      visibleByChannel.set(key, ink);
      continue;
    }

    duplicateCount += 1;
    if (Date.parse(ink.updated_at || '') > Date.parse(existing.updated_at || '')) {
      visibleByChannel.set(key, ink);
    }
  }

  return { items: Array.from(visibleByChannel.values()), duplicateCount };
}

function InkQuickLevels({ ink, busy, onSelect }: {
  ink: ActiveInk;
  busy: boolean;
  onSelect: (ink: ActiveInk, percent: number) => void;
}) {
  return (
    <div className="vc-cartridge-quick-touch">
      <div className="vc-touch-btn-row" role="group" aria-label={`Medición de ${ink.color_name} en ${ink.machine_name}`}>
        {[100, 75, 50, 25, 10, 0].map((percent) => (
          <button
            key={percent}
            type="button"
            className={Number(ink.remaining_percent) === percent ? 'is-selected' : ''}
            aria-pressed={Number(ink.remaining_percent) === percent}
            onClick={() => onSelect(ink, percent)}
            disabled={busy}
          >
            {percent}%
          </button>
        ))}
      </div>
    </div>
  );
}

export function InventoryLiveInkMonitor({
  organizationId,
  branches,
  canEdit: canManageInventory,
  onNotice,
  operatorDefaultName = '',
  inventoryItems = [],
  onRefreshInventory,
  categories = [],
  areas = [],
}: InventoryLiveInkMonitorProps) {
  const { user, allowedBranchIds } = useAuth();
  const autoOperatorName = useMemo(() => {
    const meta = user?.user_metadata as Record<string, unknown> | undefined;
    const fullName = typeof meta?.full_name === 'string' ? meta.full_name.trim() : '';
    const name = typeof meta?.name === 'string' ? meta.name.trim() : '';
    return fullName || name || user?.email?.trim() || operatorDefaultName.trim() || 'Usuario autenticado';
  }, [user, operatorDefaultName]);
  const [loadError, setLoadError] = useState('');
  const [printerSaving, setPrinterSaving] = useState(false);
  const [quickEntryRequestId, setQuickEntryRequestId] = useState('');
  const loadRevision = useRef(0);
  const [loadedOrganization, setLoadedOrganization] = useState('');
  const [allInks, setInks] = useState<ActiveInk[]>([]);
  const [branchSelection, setBranchSelection] = useState('');
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchModalPrinter, setBatchModalPrinter] = useState<string>('');
  const [machineStatusMap, setMachineStatusMap] = useState<Record<string, 'operativa' | 'standby' | 'mantenimiento' | 'parada'>>({});
  const [machineNozzleCheck, setMachineNozzleCheck] = useState<Record<string, { status: 'ok' | 'warning' | 'error'; time: string; operator: string }>>({});
  const [nozzleCheckModalMachine, setNozzleCheckModalMachine] = useState<string | null>(null);
  const [quickEntryInk, setQuickEntryInk] = useState<{ ink: ActiveInk; variant: InventoryVariantOption } | null>(null);
  const [quickEntryQty, setQuickEntryQty] = useState<number>(1);
  const [quickEntryBusy, setQuickEntryBusy] = useState<boolean>(false);
  const inkOperationLockRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [selectedMachine, setSelectedMachine] = useState<string>('todas');
  const [colorFilter, setColorFilter] = useState<string>('todos');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'machines' | 'grid'>('machines');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  // Modal de recarga individual
  const [refillTarget, setRefillTarget] = useState<ActiveInk | null>(null);

  // Modal de ajuste por lote de máquina
  const [batchMachine, setBatchMachine] = useState<string | null>(null);
  const [batchDraft, setBatchDraft] = useState<Record<string, number>>({});
  const [batchSaving, setBatchSaving] = useState(false);

  // --- NUEVAS CAPACIDADES: CREAR / EDITAR / ELIMINAR IMPRESORAS Y GESTIÓN DE TINTAS ---
  const [showCreatePrinterModal, setShowCreatePrinterModal] = useState(false);
  const [editPrinterTarget, setEditPrinterTarget] = useState<string | null>(null);
  const [deletePrinterTarget, setDeletePrinterTarget] = useState<string | null>(null);
  const [showFleetModal, setShowFleetModal] = useState(false);
  const [quickLinkInk, setQuickLinkInk] = useState<ActiveInk | null>(null);

  // Estado del formulario de creación de impresora
  const [createForm, setCreateForm] = useState({
    name: '',
    manufacturer: '',
    model: '',
    inkType: 'ecosolvente' as ActiveInk['ink_type'],
    preset: 'cmyk' as PrinterPreset,
    defaultCapacityMl: 1000,
    notes: '',
    channels: [] as ChannelDraft[],
  });

  // Estado del formulario de edición de impresora
  const [editForm, setEditForm] = useState({
    originalName: '',
    name: '',
    inkType: 'ecosolvente' as ActiveInk['ink_type'],
    branchId: '',
    notes: '',
    channels: [] as ChannelDraft[],
  });

  const visibleBranchIds = allowedBranchIds('inventory', 'view');
  const editableBranchIds = allowedBranchIds('inventory', 'edit');
  const visibleBranches = visibleBranchIds === null ? branches : branches.filter((branch) => visibleBranchIds.includes(branch.id));
  const editableBranches = editableBranchIds === null ? branches : branches.filter((branch) => editableBranchIds.includes(branch.id));
  const activeBranch = visibleBranches.find((branch) => branch.id === branchSelection) || visibleBranches[0];
  const currentBranchId = activeBranch?.id || '';
  const demo = !supabase || !organizationId;
  const inkView = useMemo(() => {
    const branchInks = demo
      ? allInks
      : loadedOrganization === organizationId
      ? allInks.filter((ink) => ink.branch_id === currentBranchId)
      : [];
    return dedupeActiveInkChannels(branchInks);
  }, [allInks, currentBranchId, demo, loadedOrganization, organizationId]);
  const inks = inkView.items;
  const duplicateChannelCount = inkView.duplicateCount;
  const canEdit = Boolean(!demo && loadedOrganization === organizationId && currentBranchId && user?.id && canManageInventory && editableBranches.some((branch) => branch.id === currentBranchId) && !loadError && !loading);

  // Extraer las opciones de tintas disponibles en el inventario físico de bodega
  const inkInventoryOptions = useMemo<InventoryVariantOption[]>(() => {
    if (!inventoryItems || !Array.isArray(inventoryItems)) return [];

    const map = new Map<string, InventoryVariantOption>();
    for (const item of inventoryItems) {
      if (!item.variantId || item.archived || item.branchId !== currentBranchId) continue;
      const cat = String(item.category || '').toLowerCase();
      const name = String(item.name || '').toLowerCase();
      const type = String(item.itemType || '').toLowerCase();
      const sku = String(item.sku || '').toLowerCase();
      const tags = Array.isArray(item.tags) ? item.tags.join(' ').toLowerCase() : '';

      const isInk =
        cat.includes('tinta') ||
        name.includes('tinta') ||
        type.includes('tinta') ||
        sku.includes('ink') ||
        tags.includes('tinta') ||
        cat.includes('toner') ||
        name.includes('toner');

      if (isInk && !map.has(item.variantId)) {
        map.set(item.variantId, {
          variantId: item.variantId,
          name: item.name,
          variant: item.variant || '',
          sku: item.sku || '',
          quantity: Number(item.quantity ?? item.availableQuantity ?? 0),
          unit: item.unit || 'botella',
          category: item.category || 'Tintas',
        });
      }
    }

    // Incluir cualquier variante vinculada aunque no haya coincidido con la heurística (incluyendo variantes sin sucursal)
    const existingLinkedIds = new Set(inks.map((i) => i.variant_id).filter(Boolean));
    for (const item of inventoryItems) {
      if (!item.archived && item.branchId === currentBranchId && item.variantId && existingLinkedIds.has(item.variantId) && !map.has(item.variantId)) {
        map.set(item.variantId, {
          variantId: item.variantId,
          name: item.name,
          variant: item.variant || '',
          sku: item.sku || '',
          quantity: Number(item.quantity ?? item.availableQuantity ?? 0),
          unit: item.unit || 'botella',
          category: item.category || 'Tintas',
        });
      }
    }
    for (const item of inventoryItems) {
      if (!item.archived && item.branchId == null && item.variantId && existingLinkedIds.has(item.variantId) && !map.has(item.variantId)) {
        map.set(item.variantId, {
          variantId: item.variantId,
          name: item.name,
          variant: item.variant || '',
          sku: item.sku || '',
          quantity: Number(item.quantity ?? item.availableQuantity ?? 0),
          unit: item.unit || 'botella',
          category: item.category || 'Tintas',
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }, [inventoryItems, inks, currentBranchId]);

  // Función para obtener información del artículo de bodega vinculado
  const getLinkedVariantInfo = (variantId: string | null) => {
    if (!variantId) return null;
    const foundInOptions = inkInventoryOptions.find((v) => v.variantId === variantId);
    if (foundInOptions) return foundInOptions;

    const foundInAll =
      inventoryItems.find((item: any) => !item.archived && item.branchId === currentBranchId && item.variantId === variantId) ||
      inventoryItems.find((item: any) => !item.archived && item.branchId == null && item.variantId === variantId);
    if (foundInAll) {
      return {
        variantId,
        name: foundInAll.name,
        variant: foundInAll.variant || '',
        sku: foundInAll.sku || '',
        quantity: Number(foundInAll.quantity ?? foundInAll.availableQuantity ?? 0),
        unit: foundInAll.unit || 'botella',
        category: foundInAll.category || 'Tintas',
      };
    }
    return null;
  };

  // Helper para sugerir variante según tecnología y color
  const suggestVariantForColor = (colorCode: string, inkType: string): string => {
    const code = colorCode.toUpperCase();
    const type = inkType.toLowerCase();

    // Intentar buscar coincidencia precisa en el inventario real cargado
    const match = inkInventoryOptions.find((opt) => {
      const optSku = opt.sku.toUpperCase();
      const optName = opt.name.toLowerCase();
      const optVariant = opt.variant.toLowerCase();

      const matchesType =
        type === 'sublimacion'
          ? optSku.includes('FUSION') || optName.includes('sublimaci')
          : type === 'ecosolvente'
          ? optSku.includes('GALAXY') || optName.includes('eco')
          : type === 'acuosa'
          ? optSku.includes('T544') || optSku.includes('T664') || optName.includes('epson')
          : true;

      const matchesColor =
        code === 'C'
          ? optSku.includes('CYAN') || optVariant.includes('cian') || optVariant.includes('cyan')
          : code === 'M'
          ? optSku.includes('MAGENTA') || optVariant.includes('magenta')
          : code === 'Y'
          ? optSku.includes('YELLOW') || optVariant.includes('amarillo') || optVariant.includes('yellow')
          : code === 'K'
          ? optSku.includes('BLACK') || optVariant.includes('negro') || optVariant.includes('black')
          : code === 'LC'
          ? optSku.includes('LC') || optVariant.includes('light cyan')
          : code === 'LM'
          ? optSku.includes('LM') || optVariant.includes('light magenta')
          : code === 'W'
          ? optSku.includes('WHITE') || optVariant.includes('blanco')
          : false;

      return matchesType && matchesColor;
    });

    return match ? match.variantId : '';
  };

  // Generador de canales según preset
  const generateChannelsForPreset = (
    preset: PrinterPreset,
    capacity: number,
    inkType: ActiveInk['ink_type']
  ): ChannelDraft[] => {
    let codes: ActiveInk['color_code'][] = ['C', 'M', 'Y', 'K'];

    if (preset === 'cmyk_lc_lm') {
      codes = ['C', 'M', 'Y', 'K', 'LC', 'LM'];
    } else if (preset === 'cmyk_uv_w_v') {
      codes = ['C', 'M', 'Y', 'K', 'W', 'V'];
    } else if (preset === 'custom') {
      codes = ['C', 'M', 'Y', 'K'];
    }

    return codes.map((code) => {
      const cfg = getColorConfig(code);
      return {
        colorCode: code,
        colorName: cfg.name,
        colorHex: cfg.hex,
        capacityMl: capacity,
        initialPercent: 100,
        variantId: suggestVariantForColor(code, inkType),
      };
    });
  };

  const loadInks = async (): Promise<ActiveInk[] | null> => {
    const revision = ++loadRevision.current;
    setLoading(true);
    try {
      if (!supabase || !organizationId) {
        setInks(INITIAL_DEMO_INKS);
        setLoadError('');
        return INITIAL_DEMO_INKS;
      }

      const { data, error } = await supabase
        .from('directory_inventory_active_inks')
        .select('*')
        .eq('organization_id', organizationId)
        .order('machine_name', { ascending: true })
        .order('color_code', { ascending: true });

      if (revision !== loadRevision.current) return null;
      if (error) throw error;

      const active = (data as ActiveInk[]).filter((ink) => !ink.archived_at);
      setInks(active);
      setLoadedOrganization(organizationId);
      setLoadError('');
      return active;
    } catch (error: any) {
      if (revision !== loadRevision.current) return null;
      setInks([]);
      setLoadError(`No se pudieron cargar las tintas. ${error.message}`);
      return null;
    } finally {
      if (revision === loadRevision.current) setLoading(false);
    }
  };

  useEffect(() => {
    void loadInks();
    return () => { loadRevision.current += 1; };
  }, [organizationId]);

  useEffect(() => {
    if (demo || loadedOrganization !== organizationId || loading || loadError) return;
    try {
      localStorage.setItem(`vc_live_inks_${organizationId}`, JSON.stringify(allInks));
    } catch {
      // The current monitor does not rely on local storage.
    }
  }, [allInks, demo, loadedOrganization, organizationId, loading, loadError]);

  const applyLevels = (levels: Record<string, number>) => {
    const now = new Date().toISOString();
    setInks((previous) => previous.map((ink) => {
      const percent = levels[ink.id];
      if (percent === undefined) return ink;
      return {
        ...ink,
        remaining_percent: percent,
        status: getInkLevelStatus(percent),
        operator_name: autoOperatorName,
        last_measured_at: now,
      };
    }));
  };

  const updatePercent = async (ink: ActiveInk, newPercent: number) => {
    if (!Number.isFinite(newPercent) || newPercent < 0 || newPercent > 100) {
      onNotice?.(`Canal ${ink.color_code} · ${ink.color_name}: ingresa un nivel entre 0% y 100%.`);
      return;
    }
    if (!canEdit || !supabase || updatingId || inkOperationLockRef.current || ink.remaining_percent === newPercent) return;
    inkOperationLockRef.current = true;
    setUpdatingId(ink.id);
    try {
      const { error } = await supabase.rpc('record_ink_daily_percent', {
        p_ink_id: ink.id,
        p_percent: newPercent,
        p_operator: autoOperatorName,
        p_notes: `Medición de tinta: ${newPercent}%`,
      });
      if (error) throw error;

      applyLevels({ [ink.id]: newPercent });
      onNotice?.(`${ink.machine_name} · canal ${ink.color_code} (${ink.color_name}) actualizado a ${newPercent}%.`);
    } catch (error: any) {
      onNotice?.(`Error en canal ${ink.color_code} · ${ink.color_name} de ${ink.machine_name}: ${error.message}`);
    } finally {
      inkOperationLockRef.current = false;
      setUpdatingId(null);
    }
  };

  const refillInk = async (ink: ActiveInk, consumeWarehouse: boolean) => {
    if (consumeWarehouse && !ink.variant_id) {
      onNotice?.(`Canal ${ink.color_code} · ${ink.color_name}: vincúlalo a una variante de bodega antes de descontar stock.`);
      return;
    }
    if (!canEdit || !supabase || updatingId || inkOperationLockRef.current) return;
    inkOperationLockRef.current = true;
    setUpdatingId(ink.id);

    try {
      const { data, error } = await supabase.rpc('refill_active_ink', {
        p_ink_id: ink.id,
        p_consume_warehouse_bottle: consumeWarehouse,
        p_operator: autoOperatorName,
        p_notes: 'Tanque rellenado al 100%',
      });
      if (error) throw error;

      const deducted = data?.warehouse_after != null;
      applyLevels({ [ink.id]: 100 });
      setRefillTarget(null);
      onNotice?.(deducted
        ? `Canal ${ink.color_code} · ${ink.color_name} de ${ink.machine_name}: recargado al 100%; salida de 1 unidad registrada en bodega.`
        : `Canal ${ink.color_code} · ${ink.color_name} de ${ink.machine_name}: recarga registrada al 100%.`);
      if (deducted) {
        try {
          await onRefreshInventory?.();
        } catch {
          onNotice?.(`Canal ${ink.color_code} recargado y salida registrada; actualiza el inventario para consultar el saldo de bodega.`);
        }
      }
    } catch (error: any) {
      onNotice?.(`Error al recargar canal ${ink.color_code} · ${ink.color_name} de ${ink.machine_name}: ${error.message}`);
    } finally {
      inkOperationLockRef.current = false;
      setUpdatingId(null);
    }
  };

  const handleQuickEntrySubmit = async () => {
    if (!quickEntryInk) return;
    const { ink, variant } = quickEntryInk;
    if (!Number.isFinite(quickEntryQty) || !Number.isInteger(quickEntryQty) || quickEntryQty <= 0) {
      onNotice?.(`Canal ${ink.color_code} · ${ink.color_name}: ingresa una cantidad entera de botellas mayor que 0.`);
      return;
    }
    if (!canEdit || !supabase || quickEntryBusy || inkOperationLockRef.current) return;

    inkOperationLockRef.current = true;
    setQuickEntryBusy(true);
    const requestId = quickEntryRequestId || globalThis.crypto.randomUUID();
    if (!quickEntryRequestId) setQuickEntryRequestId(requestId);

    try {
      const { data, error } = await supabase.rpc('record_inventory_express_movement', {
        p_request_id: requestId,
        p_variant_id: variant.variantId,
        p_branch_id: ink.branch_id,
        p_movement_type: 'receipt',
        p_quantity: quickEntryQty,
        p_location_code: ink.location_code || 'MAIN',
        p_reason: `Recepción de tinta para ${ink.machine_name}`,
      });
      if (error) throw error;
      setQuickEntryInk(null);
      onNotice?.(`Canal ${ink.color_code} · ${ink.color_name} de ${ink.machine_name}: ingreso de ${quickEntryQty} ${variant.unit} registrado. Saldo: ${data.quantity_after} ${variant.unit}.`);
      try {
        await onRefreshInventory?.();
      } catch {
        onNotice?.(`Canal ${ink.color_code}: entrada registrada; actualiza el inventario para consultar el saldo.`);
      }
    } catch (error: any) {
      onNotice?.(`Error en ingreso del canal ${ink.color_code} · ${ink.color_name}: ${error.message}`);
    } finally {
      inkOperationLockRef.current = false;
      setQuickEntryBusy(false);
    }
  };

  // Abrir modal de ajuste rápido por máquina
  const openMachineBatchModal = (machineName: string) => {
    const machineInks = inks.filter((i) => i.machine_name === machineName);
    const draft: Record<string, number> = {};
    machineInks.forEach((i) => {
      draft[i.id] = Number(i.remaining_percent);
    });
    setBatchDraft(draft);
    setBatchMachine(machineName);
  };

  const handleSaveBatchMachine = async () => {
    if (!canEdit || !supabase || !batchMachine || batchSaving || updatingId || inkOperationLockRef.current) return;
    const changed = Object.entries(batchDraft).filter(([id, percent]) => {
      const ink = inks.find((item) => item.id === id);
      return ink && percent !== Number(ink.remaining_percent);
    });
    if (!changed.length) {
      setBatchMachine(null);
      return;
    }

    const invalid = changed.filter(([, percent]) => !Number.isFinite(percent) || percent < 0 || percent > 100);
    if (invalid.length) {
      const codes = invalid.map(([id]) => inks.find((ink) => ink.id === id)?.color_code).filter(Boolean).join(', ');
      onNotice?.(`Niveles inválidos en ${codes || 'la máquina'}: usa porcentajes entre 0% y 100%.`);
      return;
    }

    inkOperationLockRef.current = true;
    setBatchSaving(true);
    try {
      const { error } = await supabase.rpc('batch_record_machine_inks', {
        p_updates: changed.map(([id, percent]) => ({ id, percent })),
        p_operator: autoOperatorName,
        p_notes: `Medición por máquina: ${batchMachine}`,
      });
      if (error) throw error;

      applyLevels(Object.fromEntries(changed));
      const changedChannels = changed.map(([id]) => inks.find((ink) => ink.id === id)).filter(Boolean);
      onNotice?.(`Niveles guardados en ${batchMachine}: ${changedChannels.map((ink) => `${ink!.color_code} · ${ink!.color_name}`).join(', ')}.`);
      setBatchMachine(null);
    } catch (error: any) {
      const channelCodes = changed.map(([id]) => inks.find((ink) => ink.id === id)?.color_code).filter(Boolean).join(', ');
      onNotice?.(`Error en canales ${channelCodes || 'de ' + batchMachine}: ${error.message}`);
    } finally {
      inkOperationLockRef.current = false;
      setBatchSaving(false);
    }
  };

  // --- ACCIONES DE CREAR NUEVA IMPRESORA ---
  const handleOpenCreatePrinter = () => {
    const initialChannels = generateChannelsForPreset('cmyk', 1000, 'ecosolvente');
    setCreateForm({
      name: '',
      manufacturer: '',
      model: '',
      inkType: 'ecosolvente',
      preset: 'cmyk',
      defaultCapacityMl: 1000,
      notes: '',
      channels: initialChannels,
    });
    setShowCreatePrinterModal(true);
  };

  const handleCreatePrinterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !supabase || !user?.id || printerSaving) return;
    const machineName = createForm.name.trim();
    if (!machineName) {
      onNotice?.('Por favor ingresa el nombre de la impresora o plotter.');
      return;
    }

    if (createForm.channels.length === 0) {
      onNotice?.('Debes configurar al menos un canal de tinta para la impresora.');
      return;
    }

    const branchId = currentBranchId;

    if (!branchId) {
      onNotice?.('Selecciona una sucursal para la impresora.');
      return;
    }
    if (inks.some((ink) => ink.machine_name.toLocaleLowerCase('es') === machineName.toLocaleLowerCase('es'))) {
      onNotice?.('Ya existe una impresora activa con ese nombre.');
      return;
    }

    const rowsToInsert = createForm.channels.map((ch) => {
      const cfg = getColorConfig(ch.colorCode);
      return {
                organization_id: organizationId,
        branch_id: branchId,
        variant_id: ch.variantId || null,
        location_code: 'MAIN',
        machine_name: machineName,
        color_code: ch.colorCode,
        color_name: ch.colorName || cfg.name,
        color_hex: ch.colorHex || cfg.hex,
        ink_type: createForm.inkType,
        tank_capacity_ml: ch.capacityMl || createForm.defaultCapacityMl || 1000,
        remaining_percent: ch.initialPercent,
        operator_name: autoOperatorName,
        notes: createForm.notes.trim() || `Instalado en ${machineName}`,
        status: getInkLevelStatus(ch.initialPercent),
        last_measured_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
    });

    setPrinterSaving(true);
    try {
      const { data, error } = await supabase.from('inventory_active_inks').insert(rowsToInsert).select();
      if (error) throw error;
      setInks((prev) => [...prev, ...(data as ActiveInk[])]);
      setShowCreatePrinterModal(false);
      setSelectedMachine(machineName);
      onNotice?.(`${machineName} registrada con ${rowsToInsert.length} canales de tinta.`);

      const { error: assetError } = await supabase.from('equipment_assets').insert({
        organization_id: organizationId,
        branch_id: branchId,
        asset_code: `PLT-${Date.now().toString(36).toUpperCase()}`,
        name: machineName,
        equipment_type: 'Impresora gran formato',
        manufacturer: createForm.manufacturer,
        model: createForm.model.trim(),
        status: 'Operativo',
        condition: 'Bueno',
        notes: `Tecnología: ${createForm.inkType}. Canales: ${rowsToInsert.map((row) => row.color_code).join(', ')}. ${createForm.notes}`,
        created_by: user.id,
      });
      if (assetError) onNotice?.(`${machineName} registrada en tintas. Faltó guardarla en Equipos: ${assetError.message}`);
    } catch (error: any) {
      onNotice?.(`Error al registrar impresora: ${error.message}`);
    } finally {
      setPrinterSaving(false);
    }
  };

  // --- ACCIONES DE EDITAR IMPRESORA Y GESTIONAR CANALES ---
  const handleOpenEditPrinter = (machineName: string) => {
    if (!canEdit) return;
    const machineInks = inks.filter((i) => i.machine_name === machineName);
    if (machineInks.length === 0) return;

    const currentInkType = machineInks[0]?.ink_type || 'ecosolvente';

    const channels: ChannelDraft[] = machineInks.map((i) => ({
      id: i.id,
      colorCode: i.color_code,
      colorName: i.color_name,
      colorHex: i.color_hex,
      capacityMl: i.tank_capacity_ml,
      initialPercent: i.remaining_percent,
      variantId: i.variant_id || '',
    }));

    setEditForm({
      originalName: machineName,
      name: machineName,
      inkType: currentInkType,
      branchId: currentBranchId,
      notes: machineInks[0]?.notes || '',
      channels,
    });
    setEditPrinterTarget(machineName);
  };

  const handleEditPrinterSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canEdit || !supabase || !editPrinterTarget || printerSaving) return;

    const name = editForm.name.trim();
    if (!name || !editForm.channels.length) {
      onNotice?.('Ingresa un nombre y conserva al menos un canal. Para dar de baja toda la impresora, usa Archivar.');
      return;
    }
    if (inks.some((ink) => ink.machine_name !== editPrinterTarget
      && ink.machine_name.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))) {
      onNotice?.('Ya existe una impresora activa con ese nombre.');
      return;
    }

    const keptIds = new Set(editForm.channels.map((channel) => channel.id).filter(Boolean));
    const removedIds = allInks
      .filter((ink) => ink.branch_id === editForm.branchId && ink.machine_name === editPrinterTarget && !keptIds.has(ink.id))
      .map((ink) => ink.id);
    setPrinterSaving(true);
    try {
      const { error } = await supabase.rpc('save_live_ink_printer', {
        p_organization_id: organizationId,
        p_original_name: editPrinterTarget,
        p_name: name,
        p_ink_type: editForm.inkType,
        p_branch_id: editForm.branchId,
        p_channels: editForm.channels.map((channel) => ({
          id: channel.id || null,
          color_code: channel.colorCode,
          color_name: channel.colorName,
          color_hex: channel.colorHex,
          tank_capacity_ml: channel.capacityMl,
          variant_id: channel.variantId || null,
          remaining_percent: channel.initialPercent,
          operator_name: autoOperatorName,
        })),
        p_removed_ids: removedIds,
      });
      if (error) throw error;
      setEditPrinterTarget(null);
      if (selectedMachine === editPrinterTarget) setSelectedMachine(name);
      onNotice?.(`Cambios guardados en ${name}.`);
      await loadInks();
    } catch (error: any) {
      onNotice?.(`Error al editar impresora: ${error.message}`);
    } finally {
      setPrinterSaving(false);
    }
  };

  const handleArchivePrinter = async () => {
    if (!canEdit || !supabase || !deletePrinterTarget || printerSaving) return;
    const channels = allInks.filter(
      (ink) => ink.branch_id === currentBranchId && ink.machine_name === deletePrinterTarget
    );
    setPrinterSaving(true);
    try {
      const { error } = await supabase.rpc('save_live_ink_printer', {
        p_organization_id: organizationId,
        p_original_name: deletePrinterTarget,
        p_name: deletePrinterTarget,
        p_ink_type: channels[0]?.ink_type || 'otro',
        p_branch_id: currentBranchId,
        p_channels: [],
        p_removed_ids: channels.map((channel) => channel.id),
      });
      if (error) throw error;

      const archivedIds = new Set(channels.map((channel) => channel.id));
      setInks((prev) => prev.filter((ink) => !archivedIds.has(ink.id)));
      if (selectedMachine === deletePrinterTarget) setSelectedMachine('todas');
      onNotice?.(`${deletePrinterTarget} archivada. Sus lecturas se conservan.`);
      setDeletePrinterTarget(null);
    } catch (error: any) {
      onNotice?.(`Error al archivar impresora: ${error.message}`);
    } finally {
      setPrinterSaving(false);
    }
  };

  // --- VINCULACIÓN RÁPIDA DE VARIANTE DESDE LA TARJETA ---
  const handleSaveQuickLink = async (variantId: string) => {
    if (!canEdit || !supabase || !quickLinkInk || updatingId || inkOperationLockRef.current) return;
    inkOperationLockRef.current = true;
    setUpdatingId(quickLinkInk.id);

    try {
      const nextVariantId = variantId || null;
      const { error } = await supabase
        .from('inventory_active_inks')
        .update({ variant_id: nextVariantId, updated_at: new Date().toISOString() })
        .eq('id', quickLinkInk.id)
        .is('archived_at', null)
        .select('id')
        .single();
      if (error) throw error;

      setInks((prev) =>
        prev.map((i) => (i.id === quickLinkInk.id ? { ...i, variant_id: nextVariantId } : i))
      );

      const linked = getLinkedVariantInfo(nextVariantId);
      onNotice?.(
        linked
          ? `Canal ${quickLinkInk.color_code} · ${quickLinkInk.color_name} vinculado a “${linked.name} (${linked.sku})”.`
          : `Canal ${quickLinkInk.color_code} · ${quickLinkInk.color_name} desvinculado de bodega.`
      );
      setQuickLinkInk(null);
    } catch (err: any) {
      onNotice?.(`Error al vincular canal ${quickLinkInk.color_code} · ${quickLinkInk.color_name}: ${err.message}`);
    } finally {
      inkOperationLockRef.current = false;
      setUpdatingId(null);
    }
  };

  // Listado de máquinas únicas y datos agregados
  const machineList = useMemo(() => {
    return Array.from(new Set(inks.map((i) => i.machine_name))).sort();
  }, [inks]);

  // Filtrado de tintas
  const filteredInks = useMemo(() => {
    return inks.filter((i) => {
      if (selectedMachine !== 'todas' && i.machine_name !== selectedMachine) return false;
      if (colorFilter === 'peligro' && !['empty', 'critical', 'low'].includes(getCmykInkStockLevel(i.remaining_percent))) return false;
      if (colorFilter !== 'todos' && colorFilter !== 'peligro' && i.color_code !== colorFilter)
        return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesMachine = i.machine_name.toLowerCase().includes(q);
        const matchesColor = i.color_name.toLowerCase().includes(q);
        const matchesCode = i.color_code.toLowerCase().includes(q);
        const matchesType = i.ink_type.toLowerCase().includes(q);
        const linkedInfo = getLinkedVariantInfo(i.variant_id);
        const matchesLinked =
          linkedInfo &&
          (linkedInfo.name.toLowerCase().includes(q) || linkedInfo.sku.toLowerCase().includes(q));
        if (!matchesMachine && !matchesColor && !matchesCode && !matchesType && !matchesLinked)
          return false;
      }
      return true;
    });
  }, [inks, selectedMachine, colorFilter, search, inkInventoryOptions]);

  // Agrupadas por máquina para la vista por estaciones
  const groupedByMachine = useMemo(() => {
    const map = new Map<string, ActiveInk[]>();
    filteredInks.forEach((ink) => {
      const list = map.get(ink.machine_name) || [];
      list.push(ink);
      map.set(ink.machine_name, list);
    });

    const order = ['C', 'M', 'Y', 'K', 'LC', 'LM', 'W', 'V', 'FL', 'OTRO'];
    map.forEach((list) => {
      list.sort((a, b) => order.indexOf(a.color_code) - order.indexOf(b.color_code));
    });

    return Array.from(map.entries());
  }, [filteredInks]);

  // Flota consolidada de máquinas para el modal de resumen
  const fleetSummary = useMemo(() => {
    const map = new Map<string, ActiveInk[]>();
    inks.forEach((ink) => {
      const list = map.get(ink.machine_name) || [];
      list.push(ink);
      map.set(ink.machine_name, list);
    });

    return Array.from(map.entries()).map(([name, channels]) => {
      const inkType = channels[0]?.ink_type || 'ecosolvente';
      const levels = channels.map((channel) => getCmykInkStockLevel(channel.remaining_percent));
      const percentages = channels
        .map((channel) => getCmykInkStockPercent(channel.remaining_percent))
        .filter((percent): percent is number => percent !== null);
      const lowestPercent = percentages.length ? Math.min(...percentages) : null;
      const emptyCount = levels.filter((level) => level === 'empty').length;
      const criticalCount = levels.filter((level) => level === 'critical').length;
      const lowCount = levels.filter((level) => level === 'low').length;
      const unknownCount = levels.filter((level) => level === 'unknown').length;
      const stockLevel: CmykInkStockLevel = emptyCount
        ? 'empty'
        : criticalCount
        ? 'critical'
        : lowCount
        ? 'low'
        : unknownCount
        ? 'unknown'
        : 'optimal';
      return {
        name,
        inkType,
        channels,
        lowestPercent,
        emptyCount,
        criticalCount,
        lowCount,
        stockLevel,
      };
    });
  }, [inks]);

  // Conteo de canales que requieren atención según el umbral CMYK compartido.
  const attentionCount = useMemo(
    () => inks.filter((ink) => ['empty', 'critical', 'low'].includes(getCmykInkStockLevel(ink.remaining_percent))).length,
    [inks]
  );

  const getMlEstimate = (ink: ActiveInk) => {
    const percent = getCmykInkStockPercent(ink.remaining_percent);
    const capacity = Number(ink.tank_capacity_ml);
    if (percent === null || !Number.isFinite(capacity)) return 0;
    const ml = (capacity * percent) / 100;
    return Math.round(ml);
  };

  const getInkStatusClass = (pct: number) => {
    return getCmykInkStatusClass(getCmykInkStockLevel(pct));
  };

  return (
    <div className="vc-live-inks-container">
      <InventoryLiveActionBar
        title="Tintas en máquina"
        description="Consulta los niveles y registra las recargas del taller."
        actions={[
          ...(canEdit ? [
            { label: 'Nueva impresora', icon: Plus, onClick: handleOpenCreatePrinter, primary: true },
            { label: 'Lote CMYK', icon: Droplets, onClick: () => {
              setBatchModalPrinter('');
              setShowBatchModal(true);
            } },
          ] : []),
          { label: 'Ver flota', icon: Printer, onClick: () => setShowFleetModal(true), disabled: loading || !machineList.length },
          { label: 'Actualizar', icon: RefreshCw, onClick: () => void loadInks(), disabled: loading || Boolean(updatingId) || printerSaving },
        ]}
      >
        <div className="vc-live-view-toggle" role="group" aria-label="Modo de vista">
          <button
            type="button"
            className={viewMode === 'machines' ? 'is-active' : ''}
            aria-pressed={viewMode === 'machines'}
            onClick={() => setViewMode('machines')}
          >
            <Printer size={15} /> Estaciones
          </button>
          <button
            type="button"
            className={viewMode === 'grid' ? 'is-active' : ''}
            aria-pressed={viewMode === 'grid'}
            onClick={() => setViewMode('grid')}
          >
            <LayoutGrid size={15} /> Cuadrícula
          </button>
        </div>
      </InventoryLiveActionBar>
      {loadError && <p className="vc-live-load-note" role="alert">{loadError} Usa Actualizar para volver a intentar.</p>}
      {(!supabase || !organizationId) && (
        <p className="vc-live-load-note">Datos de demostración en modo de consulta.</p>
      )}

      {!demo && visibleBranches.length > 1 && (
        <label className="vc-ink-branch-filter">
          Sucursal
          <select
            value={currentBranchId}
            disabled={loading || printerSaving || Boolean(updatingId)}
            onChange={(event) => {
              setBranchSelection(event.target.value);
              setSelectedMachine('todas');
            }}
          >
            {visibleBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </label>
      )}

      {/* Barra de Filtros y Búsqueda */}
      <div className="vc-live-inks-filters">
        <div className="vc-live-filter-chips" role="group" aria-label="Filtrar por máquina o color">
          {/* Selector de Máquina */}
          <button
            type="button"
            className={selectedMachine === 'todas' ? 'is-active' : ''}
            onClick={() => setSelectedMachine('todas')}
          >
            Todas las máquinas ({machineList.length})
          </button>
          {machineList.map((m) => (
            <button
              key={m}
              type="button"
              className={selectedMachine === m ? 'is-active' : ''}
              onClick={() => setSelectedMachine(m)}
            >
              {m}
            </button>
          ))}

          {/* Separador */}
          <span className="vc-filter-divider" />

          {/* Filtros rápidos por Canal CMYK */}
          <button
            type="button"
            className={`chip-cmyk chip-c ${colorFilter === 'C' ? 'is-active' : ''}`}
            onClick={() => setColorFilter(colorFilter === 'C' ? 'todos' : 'C')}
          >
            <span className="cmyk-dot dot-c" /> Cian (C)
          </button>
          <button
            type="button"
            className={`chip-cmyk chip-m ${colorFilter === 'M' ? 'is-active' : ''}`}
            onClick={() => setColorFilter(colorFilter === 'M' ? 'todos' : 'M')}
          >
            <span className="cmyk-dot dot-m" /> Magenta (M)
          </button>
          <button
            type="button"
            className={`chip-cmyk chip-y ${colorFilter === 'Y' ? 'is-active' : ''}`}
            onClick={() => setColorFilter(colorFilter === 'Y' ? 'todos' : 'Y')}
          >
            <span className="cmyk-dot dot-y" /> Amarillo (Y)
          </button>
          <button
            type="button"
            className={`chip-cmyk chip-k ${colorFilter === 'K' ? 'is-active' : ''}`}
            onClick={() => setColorFilter(colorFilter === 'K' ? 'todos' : 'K')}
          >
            <span className="cmyk-dot dot-k" /> Negro (K)
          </button>

          {attentionCount > 0 && (
            <button
              type="button"
              className={`chip-danger ${colorFilter === 'peligro' ? 'is-active' : ''}`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
              onClick={() => setColorFilter(colorFilter === 'peligro' ? 'todos' : 'peligro')}
            >
              <AlertTriangle size={13} aria-hidden="true" /> Bajo, crítico o terminado ({attentionCount})
            </button>
          )}
        </div>

        <div className="vc-live-search-box">
          <Search size={15} />
          <input
            type="text"
            placeholder="Buscar por máquina, color, SKU o tinta de bodega…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div className="vc-live-stock-legend" role="note" aria-label="Niveles de alerta de tinta">
        <span className="is-optimal">Óptimo: más de {CMYK_INK_STOCK_THRESHOLDS.lowMaxPercent}%</span>
        <span className="is-low">Bajo: {CMYK_INK_STOCK_THRESHOLDS.criticalMaxPercent + 1}–{CMYK_INK_STOCK_THRESHOLDS.lowMaxPercent}%</span>
        <span className="is-critical">Crítico: 1–{CMYK_INK_STOCK_THRESHOLDS.criticalMaxPercent}%</span>
        <span className="is-empty">Terminado: 0%</span>
      </div>
      {duplicateChannelCount > 0 && (
        <p className="vc-live-duplicate-note" role="status">
          Se agruparon {duplicateChannelCount} canal{duplicateChannelCount === 1 ? '' : 'es'} duplicado{duplicateChannelCount === 1 ? '' : 's'} por impresora y vínculo de bodega. No se modificaron registros.
        </p>
      )}

      {/* Contenido Principal: Estaciones o Cuadrícula */}
      {loadError ? null : loading && inks.length === 0 ? (
        <div className="vc-live-loading">
          <LoaderCircle size={28} className="vc-spin" />
          <p>Cargando niveles de tinta…</p>
        </div>
      ) : filteredInks.length === 0 ? (
        <div className="vc-live-empty">
          <Droplet size={36} />
          <h3>{inks.length ? 'No hay tintas con estos filtros' : 'No hay impresoras activas en esta sucursal'}</h3>
          {inks.length > 0 && <p>Prueba con otro filtro de máquina o color.</p>}
          {canEdit && (
            <button
              type="button"
              className="button button-outline"
              style={{ marginTop: 12 }}
              onClick={handleOpenCreatePrinter}
            >
              <Plus size={15} /> Registrar nueva impresora
            </button>
          )}
        </div>
      ) : viewMode === 'machines' ? (
        /* VISTA DE ESTACIONES POR MÁQUINA */
        <div className="vc-machine-stations-grid">
          {groupedByMachine.map(([machineName, machineInks]) => {
            const hasCritical = machineInks.some((i) => ['empty', 'critical'].includes(getCmykInkStockLevel(i.remaining_percent)));
            const hasWarning = machineInks.some((i) => getCmykInkStockLevel(i.remaining_percent) === 'low');
            const machineType = machineInks[0]?.ink_type || 'ecosolvente';
            const sessionKey = `${currentBranchId}:${machineName}`;
            const machineStatus = machineStatusMap[sessionKey];
            const nozzleCheck = machineNozzleCheck[sessionKey];

            return (
              <section
                key={machineName}
                className={`vc-machine-station-card ${
                  hasCritical ? 'has-critical-ink' : hasWarning ? 'has-warning-ink' : ''
                }`}
              >
                <header className="vc-station-header">
                  <div className="vc-station-title-group">
                    <span className="vc-station-icon">
                      <Printer size={18} />
                    </span>
                    <div>
                      <div className="vc-station-name-row">
                        <h3>{machineName}</h3>
                        <select
                          className={`vc-machine-status-select is-${machineStatus || 'sin-registro'}`}
                          value={machineStatus || ''}
                          disabled={!canEdit}
                          onChange={(e) => {
                            const val = e.target.value as any;
                            setMachineStatusMap((prev) => ({ ...prev, [sessionKey]: val }));
                            const labels = {
                              operativa: 'Operativa',
                              standby: 'Standby',
                              mantenimiento: 'En Mantenimiento',
                              parada: 'Parada Técnica',
                            };
                            onNotice?.(`Estado de “${machineName}”: ${labels[val as keyof typeof labels]}`);
                          }}
                          title="Estado de la máquina en esta sesión"
                          aria-label={`Estado de ${machineName} en esta sesión`}
                        >
                          <option value="" disabled>Estado sin registrar</option>
                          <option value="operativa">Operativa</option>
                          <option value="standby">Standby</option>
                          <option value="mantenimiento">Mantenimiento</option>
                          <option value="parada">Parada</option>
                        </select>
                      </div>
                      <div className="vc-station-tags">
                        <span className="vc-ink-type-tag">{machineType.toUpperCase()}</span>
                        <span className="vc-station-channel-count">
                          {machineInks.length} canales activos
                        </span>
                        <button
                          type="button"
                          className={`vc-station-nozzle-badge is-${nozzleCheck?.status || 'sin-registro'}`}
                          onClick={() => setNozzleCheckModalMachine(machineName)}
                          disabled={!canEdit}
                          title="Registrar o consultar Test de Inyectores (Nozzle Check)"
                        >
                          <Sparkles size={11} />
                          <span>
                            Inyectores: <b>{nozzleCheck?.status === 'warning' ? 'Desvíos leves' : nozzleCheck?.status === 'error' ? 'Tapados' : nozzleCheck?.status === 'ok' ? '100% OK' : 'Sin registro'}</b>
                          </span>
                          {nozzleCheck && <small>{nozzleCheck.time}</small>}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="vc-station-actions">
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          className="button button-outline button-small"
                          onClick={() => openMachineBatchModal(machineName)}
                          title="Ajustar todos los canales CMYK juntos"
                        >
                          <SlidersHorizontal size={13} /> Medir niveles
                        </button>
                        <button
                          type="button"
                          className="button button-outline button-small"
                          onClick={() => handleOpenEditPrinter(machineName)}
                          title="Editar impresora, nombre y configurar qué tintas utiliza"
                        >
                          <Pencil size={13} /> Configurar
                        </button>
                        <button
                          type="button"
                          className="button button-ghost button-small vc-btn-danger-ghost"
                          onClick={() => setDeletePrinterTarget(machineName)}
                          aria-label={`Archivar ${machineName}`}
                          title="Archivar impresora"
                        >
                          <Archive size={13} /> Archivar
                        </button>
                      </>
                    )}
                  </div>
                </header>

                {/* Bahía de Tanques CMYK de la Máquina */}
                <div className="vc-station-cmyk-bay">
                  {machineInks.map((ink) => {
                    const isBusy = updatingId === ink.id;
                    const stockPercent = getCmykInkStockPercent(ink.remaining_percent);
                    const stockLevel = getCmykInkStockLevel(ink.remaining_percent);
                    const statusClass = getInkStatusClass(ink.remaining_percent);
                    const estMl = getMlEstimate(ink);
                    const colorCfg = getColorConfig(ink.color_code, ink.color_name, ink.color_hex);
                    const linkedVariant = getLinkedVariantInfo(ink.variant_id);
                    const warehouseStock = linkedVariant ? linkedVariant.quantity : null;
                    const isMachineLow = ['empty', 'critical', 'low'].includes(stockLevel);

                    return (
                      <div
                        key={ink.id}
                        className={`vc-bay-cartridge ${statusClass} is-color-${ink.color_code.toLowerCase()}`}
                      >
                        {/* Header de Tanque */}
                        <div className="vc-cartridge-header">
                          <span
                            className="vc-cmyk-channel-badge"
                            style={{
                              backgroundColor: colorCfg.badgeBg,
                              color: colorCfg.textDark ? '#713f12' : colorCfg.hex,
                              borderColor: colorCfg.hex,
                            }}
                          >
                            <b>{ink.color_code}</b>
                          </span>
                          <span className="vc-cartridge-color-name">{colorCfg.name}</span>
                        </div>

                        {/* Visualizador de Tanque / Fluido */}
                        <div className="vc-tank-visual-wrap">
                          <div className="vc-tank-cylinder">
                            {/* Líneas de graduación */}
                            <div className="vc-tank-marks">
                              <span className="mark-100">100%</span>
                              <span className="mark-75">75%</span>
                              <span className="mark-50">50%</span>
                              <span className="mark-25">25%</span>
                            </div>

                            {/* Líquido coloreado */}
                            <div
                              className="vc-tank-fluid"
                              style={{
                                height: `${stockPercent ?? 0}%`,
                                background: colorCfg.bgGradient,
                              }}
                            >
                              <div className="vc-tank-liquid-wave" />
                            </div>

                            {/* Brillo de vidrio */}
                            <div className="vc-tank-glass-glare" />
                          </div>

                          {/* Métrica de Nivel */}
                          <div className="vc-tank-metrics">
                            <div className="vc-tank-pct">
                              <b>{stockPercent === null ? '—' : Math.round(stockPercent)}</b>
                              {stockPercent !== null && <span>%</span>}
                            </div>
                            <div className="vc-tank-ml">
                              ~{stockPercent === null ? '—' : estMl} ml <span>/ {ink.tank_capacity_ml} ml</span>
                            </div>
                            <span className={`vc-ink-level-label is-${stockLevel}`}>{getCmykInkStockLabel(stockLevel)}</span>
                          </div>
                        </div>

                        {/* Bloque de Conexión con Inventario de Bodega */}
                        <div className="vc-cartridge-inventory-block">
                          {linkedVariant ? (
                            <div className="vc-inv-link-active" title={`SKU: ${linkedVariant.sku}`}>
                              <div className="vc-inv-link-header">
                                <Boxes size={12} className="vc-inv-link-icon" />
                                <span className="vc-inv-link-title" title={linkedVariant.name}>
                                  {linkedVariant.name}
                                </span>
                                {canEdit && (
                                  <button
                                    type="button"
                                    className="vc-inv-link-change-btn"
                                    onClick={() => setQuickLinkInk(ink)}
                                    title="Cambiar tinta vinculada de bodega"
                                  >
                                    Cambiar
                                  </button>
                                )}
                              </div>
                              <div className="vc-inv-link-stock-row">
                                <span
                                  className={`vc-inv-stock-pill ${
                                    linkedVariant.quantity > 0 ? 'is-in-stock' : 'is-out-of-stock'
                                  }`}
                                >
                                  Bodega: <b>{linkedVariant.quantity}</b> {linkedVariant.unit || 'botellas'}
                                </span>
                              </div>
                              {/* Alerta contextual */}
                              {isMachineLow && linkedVariant.quantity > 0 && (
                                <small className="vc-inv-alert-note ok">
                                  Hay {linkedVariant.quantity} botellas en bodega para recargar
                                </small>
                              )}
                              {linkedVariant.quantity <= 0 ? (
                                <div className="vc-inv-alert-action-row">
                                  <small className="vc-inv-alert-note danger">
                                    <AlertTriangle size={12} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }} />¡Sin stock en bodega!
                                  </small>
                                  {canEdit && (
                                    <button
                                      type="button"
                                      className="vc-quick-entry-btn"
                                      onClick={() => {
                                        setQuickEntryQty(1);
                                        setQuickEntryRequestId(globalThis.crypto.randomUUID());
                                        setQuickEntryInk({ ink, variant: linkedVariant });
                                      }}
                                      title="Registrar entrada rápida de botellas a bodega"
                                    >
                                      <Plus size={12} /> Entrada
                                    </button>
                                  )}
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <div className="vc-inv-link-none">
                              <span className="vc-inv-unlinked-label">Sin vincular a bodega</span>
                              {canEdit && (
                                <button
                                  type="button"
                                  className="vc-inv-bind-btn"
                                  onClick={() => setQuickLinkInk(ink)}
                                  title="Vincular con un artículo de tinta del inventario físico"
                                >
                                  <Link size={11} /> Vincular
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {canEdit && (
                          <InkQuickLevels ink={ink} busy={Boolean(updatingId)} onSelect={updatePercent} />
                        )}

                        {/* Pie de Tanque: Rellenar */}
                        <div className="vc-cartridge-footer">
                          <small>
                            {new Date(ink.last_measured_at).toLocaleTimeString('es-EC', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </small>
                          {canEdit && (
                            <button
                              type="button"
                              className="vc-btn-refill"
                              onClick={() => setRefillTarget(ink)}
                              disabled={isBusy}
                              title="Recargar tanque al 100%"
                            >
                              <Zap size={13} /> Rellenar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : (
        /* VISTA CUADRÍCULA INDIVIDUAL */
        <div className="vc-live-inks-grid">
          {filteredInks.map((ink) => {
            const isBusy = updatingId === ink.id;
            const stockPercent = getCmykInkStockPercent(ink.remaining_percent);
            const stockLevel = getCmykInkStockLevel(ink.remaining_percent);
            const statusClass = getInkStatusClass(ink.remaining_percent);
            const estMl = getMlEstimate(ink);
            const colorCfg = getColorConfig(ink.color_code, ink.color_name, ink.color_hex);
            const linkedVariant = getLinkedVariantInfo(ink.variant_id);

            return (
              <article key={ink.id} className={`vc-ink-card ${statusClass}`}>
                <div className="vc-ink-card-head">
                  <div>
                    <span className="vc-ink-machine-badge">{ink.machine_name}</span>
                    <div className="vc-ink-title-row">
                      <span
                        className="vc-cmyk-channel-badge large"
                        style={{
                          backgroundColor: colorCfg.badgeBg,
                          color: colorCfg.textDark ? '#713f12' : colorCfg.hex,
                          borderColor: colorCfg.hex,
                        }}
                      >
                        {ink.color_code}
                      </span>
                      <h3>{colorCfg.name}</h3>
                    </div>
                    <span className="vc-ink-type-tag">{ink.ink_type.toUpperCase()}</span>
                  </div>
                  <div className="vc-ink-icon-status">
                    <Droplet
                      size={20}
                      style={{ color: colorCfg.hex, fill: colorCfg.hex, fillOpacity: 0.2 }}
                    />
                  </div>
                </div>

                {/* Visualizador de Tanque */}
                <div className="vc-tank-visual-wrap-grid">
                  <div className="vc-tank-cylinder">
                    <div
                      className="vc-tank-fluid"
                      style={{
                        height: `${stockPercent ?? 0}%`,
                        background: colorCfg.bgGradient,
                      }}
                    />
                    <div className="vc-tank-glass-glare" />
                  </div>

                  <div className="vc-tank-metrics">
                    <div className="vc-tank-pct">
                      <b>{stockPercent === null ? '—' : Math.round(stockPercent)}</b>
                      {stockPercent !== null && <span>%</span>}
                    </div>
                    <div className="vc-tank-ml">
                      ~{stockPercent === null ? '—' : estMl} ml <span>/ {ink.tank_capacity_ml} ml</span>
                    </div>
                    <span className={`vc-ink-level-label is-${stockLevel}`}>{getCmykInkStockLabel(stockLevel)}</span>
                  </div>
                </div>

                {/* Info de Inventario Vinculado */}
                <div className="vc-cartridge-inventory-block">
                  {linkedVariant ? (
                    <div className="vc-inv-link-active">
                      <div className="vc-inv-link-header">
                        <Boxes size={12} className="vc-inv-link-icon" />
                        <span className="vc-inv-link-title">{linkedVariant.name}</span>
                      </div>
                      <div className="vc-inv-link-stock-row">
                        <span
                          className={`vc-inv-stock-pill ${
                            linkedVariant.quantity > 0 ? 'is-in-stock' : 'is-out-of-stock'
                          }`}
                        >
                          Stock en bodega: <b>{linkedVariant.quantity}</b> {linkedVariant.unit}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="vc-inv-link-none">
                      <span className="vc-inv-unlinked-label">Sin vincular a bodega</span>
                      {canEdit && (
                        <button
                          type="button"
                          className="vc-inv-bind-btn"
                          onClick={() => setQuickLinkInk(ink)}
                        >
                          <Link size={11} /> Vincular
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {canEdit && (
                  <InkQuickLevels ink={ink} busy={Boolean(updatingId)} onSelect={updatePercent} />
                )}

                <div className="vc-cartridge-footer">
                  <small>
                    Medido:{' '}
                    {new Date(ink.last_measured_at).toLocaleTimeString('es-EC', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · {ink.operator_name || 'Taller'}
                  </small>
                  {canEdit && (
                    <div className="vc-cartridge-footer-btns">
                      <button
                        type="button"
                        className="vc-btn-refill"
                        onClick={() => setRefillTarget(ink)}
                        disabled={isBusy}
                        title="Registrar recarga del tanque"
                      >
                        <Zap size={13} /> Rellenar 100%
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL: Crear Nueva Impresora / Plotter */}
      {showCreatePrinterModal && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => closeLiveModalOnBackdrop(event, () => setShowCreatePrinterModal(false), printerSaving)}
        >
          <form className="vc-live-modal vc-printer-form-modal" onSubmit={handleCreatePrinterSubmit}>
            <header>
              <Printer size={22} className="vc-modal-icon-printer" />
              <div>
                <h3>Nueva impresora</h3>
              </div>
              <button
                type="button"
                className="vc-modal-close-btn"
                onClick={() => setShowCreatePrinterModal(false)}
                disabled={printerSaving}
                aria-label="Cerrar modal"
              >
                <X size={18} />
              </button>
            </header>

            <div className="vc-live-modal-body vc-form-grid">
              <label className="vc-field-full">
                Nombre de la impresora
                <input
                  required
                  type="text"
                  placeholder="Ej. Plotter de gran formato"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                />
              </label>

              <label>
                Tecnología de Tinta
                <select
                  value={createForm.inkType}
                  onChange={(e) => {
                    const nextType = e.target.value as ActiveInk['ink_type'];
                    setCreateForm((prev) => ({
                      ...prev,
                      inkType: nextType,
                      channels: generateChannelsForPreset(prev.preset, prev.defaultCapacityMl, nextType),
                    }));
                  }}
                >
                  <option value="ecosolvente">Eco-solvente</option>
                  <option value="solvente">Solvente</option>
                  <option value="sublimacion">Sublimación</option>
                  <option value="uv">UV Curable</option>
                  <option value="dtf">DTF / Textil</option>
                  <option value="acuosa">Acuosa / EcoTank</option>
                  <option value="otro">Otro</option>
                </select>
              </label>

              <label>
                Plantilla de Canales
                <select
                  value={createForm.preset}
                  onChange={(e) => {
                    const nextPreset = e.target.value as PrinterPreset;
                    setCreateForm((prev) => ({
                      ...prev,
                      preset: nextPreset,
                      channels: generateChannelsForPreset(nextPreset, prev.defaultCapacityMl, prev.inkType),
                    }));
                  }}
                >
                  <option value="cmyk">CMYK Estándar (4 canales: C, M, Y, K)</option>
                  <option value="cmyk_lc_lm">CMYK + LcLm (6 canales con Light Cyan/Magenta)</option>
                  <option value="cmyk_uv_w_v">CMYK + Blanco + Barniz (6 canales UV)</option>
                  <option value="custom">Personalizado (canales a medida)</option>
                </select>
              </label>

              <details className="vc-field-full vc-ink-details" open={createForm.preset === 'custom' ? true : undefined}>
                <summary>Configurar tanques ({createForm.channels.length})</summary>
                <div className="vc-channels-config-section">

                <div className="vc-channels-section-header">
              <label>
                Capacidad estándar por tanque (ml)
                <input
                  type="number"
                  min="100"
                  step="50"
                  value={createForm.defaultCapacityMl}
                  onChange={(e) => {
                    const cap = Number(e.target.value) || 1000;
                    setCreateForm((prev) => ({
                      ...prev,
                      defaultCapacityMl: cap,
                      channels: prev.channels.map((ch) => ({ ...ch, capacityMl: cap })),
                    }));
                  }}
                />
              </label>

                  <button
                    type="button"
                    className="button button-outline button-small"
                    onClick={() => {
                      const newColorCode: ActiveInk['color_code'] = 'OTRO';
                      setCreateForm((prev) => ({
                        ...prev,
                        channels: [
                          ...prev.channels,
                          {
                            colorCode: newColorCode,
                            colorName: 'Tinta especial',
                            colorHex: '#ea580c',
                            capacityMl: prev.defaultCapacityMl,
                            initialPercent: 100,
                            variantId: '',
                          },
                        ],
                      }));
                    }}
                  >
                    <Plus size={13} /> Añadir otro canal
                  </button>
                </div>

                <div className="vc-channels-config-table">
                  {createForm.channels.map((channel, idx) => {
                    const colorCfg = getColorConfig(channel.colorCode);
                    const linkedVariant = inkInventoryOptions.find((v) => v.variantId === channel.variantId);

                    return (
                      <div key={idx} className="vc-channel-config-row">
                        <div className="vc-channel-badge-col">
                          <select
                            value={channel.colorCode}
                            className="vc-channel-code-select"
                            onChange={(e) => {
                              const newCode = e.target.value as ActiveInk['color_code'];
                              const nextCfg = getColorConfig(newCode);
                              setCreateForm((prev) => {
                                const nextChannels = [...prev.channels];
                                nextChannels[idx] = {
                                  ...nextChannels[idx],
                                  colorCode: newCode,
                                  colorName: nextCfg.name,
                                  colorHex: nextCfg.hex,
                                  variantId: suggestVariantForColor(newCode, prev.inkType),
                                };
                                return { ...prev, channels: nextChannels };
                              });
                            }}
                          >
                            <option value="C">C (Cian)</option>
                            <option value="M">M (Magenta)</option>
                            <option value="Y">Y (Amarillo)</option>
                            <option value="K">K (Negro)</option>
                            <option value="LC">LC (Light Cyan)</option>
                            <option value="LM">LM (Light Magenta)</option>
                            <option value="W">W (Blanco)</option>
                            <option value="V">V (Barniz)</option>
                            <option value="FL">FL (Flush)</option>
                            <option value="OTRO">OTRO</option>
                          </select>
                          <span
                            className="vc-cmyk-dot-preview"
                            style={{ backgroundColor: colorCfg.hex }}
                          />
                        </div>

                        <div className="vc-channel-variant-col">
                          <label>Tinta vinculada en bodega:</label>
                          <select
                            value={channel.variantId}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCreateForm((prev) => {
                                const nextChannels = [...prev.channels];
                                nextChannels[idx] = { ...nextChannels[idx], variantId: val };
                                return { ...prev, channels: nextChannels };
                              });
                            }}
                          >
                            <option value="">-- Sin vincular (Solo monitoreo virtual) --</option>
                            {inkInventoryOptions.map((opt) => (
                              <option key={opt.variantId} value={opt.variantId}>
                                {opt.name} {opt.variant ? `(${opt.variant})` : ''} · Stock: {opt.quantity} {opt.unit} [{opt.sku}]
                              </option>
                            ))}
                          </select>
                          {linkedVariant && (
                            <span
                              className={`vc-inv-stock-indicator ${
                                linkedVariant.quantity > 0 ? 'in-stock' : 'no-stock'
                              }`}
                            >
                              Disponible en bodega: <b>{linkedVariant.quantity}</b> {linkedVariant.unit}
                            </span>
                          )}
                        </div>

                        <div className="vc-channel-capacity-col">
                          <label>Tanque (ml):</label>
                          <input
                            type="number"
                            min="50"
                            step="50"
                            value={channel.capacityMl}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 1000;
                              setCreateForm((prev) => {
                                const nextChannels = [...prev.channels];
                                nextChannels[idx] = { ...nextChannels[idx], capacityMl: val };
                                return { ...prev, channels: nextChannels };
                              });
                            }}
                          />
                        </div>

                        <div className="vc-channel-remove-col">
                          <button
                            type="button"
                            className="vc-btn-icon-danger"
                            title="Quitar este canal"
                            onClick={() => {
                              setCreateForm((prev) => ({
                                ...prev,
                                channels: prev.channels.filter((_, i) => i !== idx),
                              }));
                            }}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              </details>

              <details className="vc-field-full vc-ink-details">
                <summary>Datos del equipo (opcional)</summary>
                <div className="vc-form-grid vc-ink-optional-fields">
              <label>
                Fabricante
                <select
                  value={createForm.manufacturer}
                  onChange={(e) => setCreateForm({ ...createForm, manufacturer: e.target.value })}
                >
                  <option value="">Seleccionar fabricante</option>
                  <option value="Galaxy">Galaxy</option>
                  <option value="Mimaki">Mimaki</option>
                  <option value="Roland">Roland</option>
                  <option value="Epson">Epson</option>
                  <option value="Ricoh">Ricoh</option>
                  <option value="HP">HP</option>
                  <option value="Canon">Canon</option>
                  <option value="Otro">Otro fabricante</option>
                </select>
              </label>

                  <label>
                    Modelo
                    <input value={createForm.model} onChange={(event) => setCreateForm({ ...createForm, model: event.target.value })} />
                  </label>
                  <label className="vc-field-full">
                    Nota
                    <input value={createForm.notes} onChange={(event) => setCreateForm({ ...createForm, notes: event.target.value })} />
                  </label>
                </div>
              </details>
            </div>

            <footer>
              <button
                type="button"
                className="button button-outline"
                onClick={() => setShowCreatePrinterModal(false)}
                disabled={printerSaving}
              >
                Cancelar
              </button>
              <button type="submit" className="button button-dark" disabled={printerSaving || !createForm.channels.length}>
                <Check size={15} /> {printerSaving ? 'Guardando…' : 'Agregar impresora'}
              </button>
            </footer>
          </form>
        </div>
      )}

      {/* MODAL: Configurar / Editar Impresora y Canales */}
      {editPrinterTarget && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => closeLiveModalOnBackdrop(event, () => setEditPrinterTarget(null), printerSaving)}
        >
          <form className="vc-live-modal vc-printer-form-modal" onSubmit={handleEditPrinterSubmit}>
            <header>
              <Settings size={22} className="vc-modal-icon-settings" />
              <div>
                <h3>Configurar Impresora: {editPrinterTarget}</h3>
                <p>Modifica el nombre, tecnología y administra las tintas vinculadas a cada tanque.</p>
              </div>
              <button
                type="button"
                className="vc-modal-close-btn"
                onClick={() => setEditPrinterTarget(null)}
                disabled={printerSaving}
                aria-label="Cerrar modal"
              >
                <X size={18} />
              </button>
            </header>

            <div className="vc-live-modal-body vc-form-grid">
              <label className="vc-field-full">
                Nombre de la impresora
                <input
                  required
                  type="text"
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                />
              </label>

              <label>
                Tecnología de Tinta
                <select
                  value={editForm.inkType}
                  onChange={(e) =>
                    setEditForm({ ...editForm, inkType: e.target.value as ActiveInk['ink_type'] })
                  }
                >
                  <option value="ecosolvente">Eco-solvente</option>
                  <option value="solvente">Solvente</option>
                  <option value="sublimacion">Sublimación</option>
                  <option value="uv">UV Curable</option>
                  <option value="dtf">DTF / Textil</option>
                  <option value="acuosa">Acuosa / EcoTank</option>
                  <option value="otro">Otro</option>
                </select>
              </label>

              {/* GESTIÓN DE CANALES ACTIVOS */}
              <div className="vc-field-full vc-channels-config-section">
                <div className="vc-channels-section-header">
                  <div>
                    <h4>Canales y Tanques en Máquina ({editForm.channels.length})</h4>
                    <p>Gestiona los colores instalados y qué artículo de bodega abastece cada uno.</p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="button button-outline button-small"
                      onClick={() => {
                        setBatchModalPrinter(editForm.originalName);
                        setShowBatchModal(true);
                      }}
                      title="Crear lote de tintas CMYK en bodega y vincular a esta máquina"
                      style={{ borderColor: '#a855f7', color: '#9333ea' }}
                    >
                      <Droplets size={13} /> + Crear Lote CMYK en Bodega
                    </button>
                    <button
                    type="button"
                    className="button button-outline button-small"
                    onClick={() => {
                      setEditForm((prev) => ({
                        ...prev,
                        channels: [
                          ...prev.channels,
                          {
                            colorCode: 'W',
                            colorName: 'Blanco',
                            colorHex: '#ffffff',
                            capacityMl: 1000,
                            initialPercent: 100,
                            variantId: '',
                          },
                        ],
                      }));
                    }}
                  >
                    <Plus size={13} /> Añadir Canal a esta Máquina
                  </button>
                  </div>
                </div>

                <div className="vc-channels-config-table">
                  {editForm.channels.map((channel, idx) => {
                    const colorCfg = getColorConfig(channel.colorCode);
                    const linkedVariant = inkInventoryOptions.find((v) => v.variantId === channel.variantId);

                    return (
                      <div key={idx} className="vc-channel-config-row">
                        <div className="vc-channel-badge-col">
                          <select
                            value={channel.colorCode}
                            className="vc-channel-code-select"
                            onChange={(e) => {
                              const newCode = e.target.value as ActiveInk['color_code'];
                              const nextCfg = getColorConfig(newCode);
                              setEditForm((prev) => {
                                const nextChannels = [...prev.channels];
                                nextChannels[idx] = {
                                  ...nextChannels[idx],
                                  colorCode: newCode,
                                  colorName: nextCfg.name,
                                  colorHex: nextCfg.hex,
                                  variantId: suggestVariantForColor(newCode, prev.inkType),
                                };
                                return { ...prev, channels: nextChannels };
                              });
                            }}
                          >
                            <option value="C">C (Cian)</option>
                            <option value="M">M (Magenta)</option>
                            <option value="Y">Y (Amarillo)</option>
                            <option value="K">K (Negro)</option>
                            <option value="LC">LC (Light Cyan)</option>
                            <option value="LM">LM (Light Magenta)</option>
                            <option value="W">W (Blanco)</option>
                            <option value="V">V (Barniz)</option>
                            <option value="FL">FL (Flush)</option>
                            <option value="OTRO">OTRO</option>
                          </select>
                          <span
                            className="vc-cmyk-dot-preview"
                            style={{ backgroundColor: colorCfg.hex }}
                          />
                        </div>

                        <div className="vc-channel-variant-col">
                          <label>Tinta de inventario vinculada:</label>
                          <select
                            value={channel.variantId}
                            onChange={(e) => {
                              const val = e.target.value;
                              setEditForm((prev) => {
                                const nextChannels = [...prev.channels];
                                nextChannels[idx] = { ...nextChannels[idx], variantId: val };
                                return { ...prev, channels: nextChannels };
                              });
                            }}
                          >
                            <option value="">-- Sin vincular a bodega --</option>
                            {inkInventoryOptions.map((opt) => (
                              <option key={opt.variantId} value={opt.variantId}>
                                {opt.name} {opt.variant ? `(${opt.variant})` : ''} · Stock: {opt.quantity} {opt.unit} [{opt.sku}]
                              </option>
                            ))}
                          </select>
                          {linkedVariant && (
                            <span
                              className={`vc-inv-stock-indicator ${
                                linkedVariant.quantity > 0 ? 'in-stock' : 'no-stock'
                              }`}
                            >
                              Stock actual en bodega: <b>{linkedVariant.quantity}</b> {linkedVariant.unit}
                            </span>
                          )}
                        </div>

                        <div className="vc-channel-capacity-col">
                          <label>Tanque (ml):</label>
                          <input
                            type="number"
                            min="50"
                            step="50"
                            value={channel.capacityMl}
                            onChange={(e) => {
                              const val = Number(e.target.value) || 1000;
                              setEditForm((prev) => {
                                const nextChannels = [...prev.channels];
                                nextChannels[idx] = { ...nextChannels[idx], capacityMl: val };
                                return { ...prev, channels: nextChannels };
                              });
                            }}
                          />
                        </div>

                        <div className="vc-channel-remove-col">
                          <button
                            type="button"
                            className="vc-btn-icon-danger"
                            title="Eliminar este canal de la máquina"
                            onClick={() => {
                              setEditForm((prev) => ({
                                ...prev,
                                channels: prev.channels.filter((_, i) => i !== idx),
                              }));
                            }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <footer>
              <div className="vc-modal-footer-left">
                <button
                  type="button"
                  className="button button-ghost vc-btn-danger-ghost"
                  onClick={() => {
                    setEditPrinterTarget(null);
                    setDeletePrinterTarget(editPrinterTarget);
                  }}
                >
                  <Archive size={14} /> Archivar impresora
                </button>
              </div>

              <div className="vc-modal-footer-right">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setEditPrinterTarget(null)}
                disabled={printerSaving}
                >
                  Cancelar
                </button>
                <button type="submit" className="button button-dark" disabled={printerSaving || !editForm.channels.length}>
                  <Check size={15} /> {printerSaving ? 'Guardando…' : 'Guardar cambios'}
                </button>
              </div>
            </footer>
          </form>
        </div>
      )}

      {deletePrinterTarget && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => closeLiveModalOnBackdrop(event, () => setDeletePrinterTarget(null), printerSaving)}
        >
          <div className="vc-live-modal vc-delete-printer-modal" role="dialog" aria-modal="true" aria-labelledby="ink-archive-title">
            <header>
              <Archive size={22} />
              <div>
                <h3 id="ink-archive-title">Archivar {deletePrinterTarget}</h3>
                <p>Retira sus canales del monitor y conserva las lecturas y el stock de bodega.</p>
              </div>
            </header>
            <footer>
              <button type="button" className="button button-outline" onClick={() => setDeletePrinterTarget(null)} disabled={printerSaving}>
                Cancelar
              </button>
              <button type="button" className="button button-dark" onClick={handleArchivePrinter} disabled={printerSaving}>
                <Archive size={14} /> {printerSaving ? 'Archivando…' : 'Archivar impresora'}
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* MODAL: Flota Completa de Impresoras (Resumen Ejecutivo) */}
      {showFleetModal && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => closeLiveModalOnBackdrop(event, () => setShowFleetModal(false))}
        >
          <div className="vc-live-modal vc-fleet-modal">
            <header>
              <Printer size={22} className="vc-modal-icon-printer" />
              <div>
                <h3>Flota de Impresoras y Plotters ({fleetSummary.length})</h3>
                <p>Sucursal: {activeBranch?.name || 'Sin sucursal'} · estado de canales por impresora.</p>
              </div>
              <button
                type="button"
                className="vc-modal-close-btn"
                onClick={() => setShowFleetModal(false)}
                aria-label="Cerrar modal"
              >
                <X size={18} />
              </button>
            </header>

            <div className="vc-live-modal-body vc-fleet-modal-body">
              <div className="vc-fleet-cards-grid">
                {fleetSummary.map((m) => (
                  <div key={m.name} className="vc-fleet-card">
                    <div className="vc-fleet-card-header">
                      <div>
                        <h4>{m.name}</h4>
                        <div className="vc-station-tags">
                          <span className="vc-ink-type-tag">{m.inkType.toUpperCase()}</span>
                          <span className="vc-station-channel-count">
                            {m.channels.length} canales · {m.emptyCount} terminados · {m.criticalCount} críticos · {m.lowCount} bajos
                          </span>
                        </div>
                      </div>
                      <span className={`vc-fleet-health-badge ${
                        m.stockLevel === 'empty' || m.stockLevel === 'critical'
                          ? 'critical'
                          : m.stockLevel === 'low'
                          ? 'warning'
                          : m.stockLevel === 'unknown'
                          ? 'unknown'
                          : 'healthy'
                      }`}>
                        {getCmykInkStockLabel(m.stockLevel)}
                      </span>
                    </div>

                    <div className="vc-fleet-channels-preview">
                      {m.channels.map((ch) => {
                        const cfg = getColorConfig(ch.color_code);
                        const channelPercent = getCmykInkStockPercent(ch.remaining_percent);
                        return (
                          <div key={ch.id} className="vc-fleet-channel-mini">
                            <span
                              className="vc-fleet-mini-badge"
                              style={{ backgroundColor: cfg.badgeBg, color: cfg.hex }}
                            >
                              {ch.color_code}
                            </span>
                            <div className="vc-fleet-mini-bar">
                              <div
                                className="vc-fleet-mini-fill"
                                style={{
                                  width: `${channelPercent ?? 0}%`,
                                  background: cfg.bgGradient,
                                }}
                              />
                            </div>
                            <small>{channelPercent === null ? '—' : `${Math.round(channelPercent)}%`}</small>
                          </div>
                        );
                      })}
                    </div>

                    <div className="vc-fleet-card-footer">
                      {canEdit && (
                      <button
                        type="button"
                        className="button button-outline button-small"
                        onClick={() => {
                          setShowFleetModal(false);
                          handleOpenEditPrinter(m.name);
                        }}
                      >
                        <Settings size={13} /> Configurar Tintas
                      </button>
                      )}
                      <button
                        type="button"
                        className="button button-dark button-small"
                        onClick={() => {
                          setShowFleetModal(false);
                          setSelectedMachine(m.name);
                        }}
                      >
                        Ver en Estaciones
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <footer>
              {canEdit && (
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => {
                    setShowFleetModal(false);
                    handleOpenCreatePrinter();
                  }}
                >
                  <Plus size={14} /> Registrar Otra Impresora
                </button>
              )}
              <button
                type="button"
                className="button button-dark"
                onClick={() => setShowFleetModal(false)}
              >
                Cerrar
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* MODAL: Vinculación Rápida de Tinta con Bodega */}
      {quickLinkInk && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => closeLiveModalOnBackdrop(event, () => setQuickLinkInk(null), Boolean(updatingId))}
        >
          <div className="vc-live-modal vc-quick-link-modal">
            <header>
              <Link size={20} className="vc-modal-icon-zap" />
              <div>
                <h3>Vincular Canal con Inventario Físico</h3>
                <p>
                  {quickLinkInk.machine_name} · Tinta {quickLinkInk.color_name} (
                  {quickLinkInk.color_code})
                </p>
              </div>
            </header>

            <div className="vc-live-modal-body">
              <p className="vc-modal-p-intro">
                Selecciona la botella o artículo de bodega que surte a este tanque para ver su stock
                en tiempo real y descontar existencias automáticamente al rellenar:
              </p>

              <div className="vc-quick-link-picker">
                <select
                  defaultValue={quickLinkInk.variant_id || ''}
                  id="vc-quick-link-select"
                  className="vc-quick-link-select-input"
                  disabled={Boolean(updatingId)}
                >
                  <option value="">-- Sin vincular a bodega (Solo monitoreo de tanque) --</option>
                  {inkInventoryOptions.map((opt) => (
                    <option key={opt.variantId} value={opt.variantId}>
                      {opt.name} {opt.variant ? `(${opt.variant})` : ''} · Stock: {opt.quantity} {opt.unit} [{opt.sku}]
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <footer>
              <button
                type="button"
                className="button button-outline"
                disabled={Boolean(updatingId)}
                onClick={() => setQuickLinkInk(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="button button-dark"
                disabled={Boolean(updatingId)}
                onClick={() => {
                  const selectEl = document.getElementById(
                    'vc-quick-link-select'
                  ) as HTMLSelectElement;
                  void handleSaveQuickLink(selectEl?.value || '');
                }}
              >
                <Check size={14} /> {updatingId ? 'Guardando…' : 'Guardar Vínculo'}
              </button>
            </footer>
          </div>
        </div>
      )}

      {refillTarget && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => closeLiveModalOnBackdrop(event, () => setRefillTarget(null), Boolean(updatingId))}
        >
          <div className="vc-live-modal" role="dialog" aria-modal="true" aria-labelledby="ink-refill-title">
            <header>
              <Zap size={22} className="vc-modal-icon-zap" />
              <div>
                <h3 id="ink-refill-title">Recargar {refillTarget.color_name} al 100%</h3>
                <p>{refillTarget.machine_name} · Nivel registrado {Math.round(refillTarget.remaining_percent)}%</p>
              </div>
              <button type="button" className="vc-modal-close-btn" onClick={() => setRefillTarget(null)} disabled={Boolean(updatingId)} aria-label="Cerrar recarga">
                <X size={18} />
              </button>
            </header>
            {refillTarget.variant_id && (
              <div className="vc-live-modal-body">
                <div className="vc-refill-warehouse-link-info">
                  <Boxes size={16} />
                  <div>
                    <b>{getLinkedVariantInfo(refillTarget.variant_id)?.name || 'Tinta vinculada a bodega'}</b>
                    <div>Si abriste una unidad de bodega, registra también su salida.</div>
                  </div>
                </div>
              </div>
            )}
            <footer>
              <button
                type="button"
                className={refillTarget.variant_id ? 'button button-outline' : 'button button-dark'}
                onClick={() => void refillInk(refillTarget, false)}
                disabled={Boolean(updatingId)}
              >
                {updatingId ? 'Guardando…' : 'Registrar solo recarga'}
              </button>
              {refillTarget.variant_id && (
                <button
                  type="button"
                  className="button button-dark"
                  onClick={() => void refillInk(refillTarget, true)}
                  disabled={Boolean(updatingId)}
                >
                  {updatingId ? 'Guardando…' : 'Recargar y descontar 1 de bodega'}
                </button>
              )}
            </footer>
          </div>
        </div>
      )}

      {/* MODAL: Ajuste Rápido por Lote de Máquina */}
      {batchMachine && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => closeLiveModalOnBackdrop(event, () => setBatchMachine(null), batchSaving)}
        >
          <div className="vc-live-modal vc-batch-modal">
            <header>
              <SlidersHorizontal size={22} className="vc-modal-icon-zap" />
              <div>
                <h3>Medir niveles</h3>
                <p>{batchMachine}</p>
              </div>
            </header>

            <div className="vc-live-modal-body vc-batch-modal-body">
              <div className="vc-batch-channels-list">
                {inks
                  .filter((i) => i.machine_name === batchMachine)
                  .map((ink) => {
                    const currentVal = batchDraft[ink.id] ?? Math.round(ink.remaining_percent);
                    const colorCfg = getColorConfig(ink.color_code, ink.color_name, ink.color_hex);
                    const estimatedMl = Number.isFinite(currentVal) && Number.isFinite(Number(ink.tank_capacity_ml))
                      ? Math.round((Number(ink.tank_capacity_ml) * currentVal) / 100)
                      : null;

                    return (
                      <div key={ink.id} className="vc-batch-channel-row">
                        <div className="vc-batch-col-badge">
                          <span
                            className="vc-cmyk-channel-badge"
                            style={{
                              backgroundColor: colorCfg.badgeBg,
                              color: colorCfg.textDark ? '#713f12' : colorCfg.hex,
                              borderColor: colorCfg.hex,
                            }}
                          >
                            <b>{ink.color_code}</b>
                          </span>
                          <div>
                            <b>{colorCfg.name}</b>
                            <small>
                              ~{estimatedMl === null ? '—' : estimatedMl} ml
                            </small>
                          </div>
                        </div>

                        <div className="vc-batch-col-controls">
                          <label className="vc-ink-level-input">
                            <input
                              type="number"
                              inputMode="decimal"
                              aria-label={`Porcentaje de ${colorCfg.name}`}
                              min="0"
                              max="100"
                              step="0.01"
                              value={Number.isFinite(currentVal) ? currentVal : ''}
                              onChange={(event) => {
                                const value = event.target.value === '' ? Number.NaN : Number(event.target.value);
                                setBatchDraft((previous) => ({ ...previous, [ink.id]: value }));
                              }}
                            />
                            <span>%</span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            <footer>
              <button
                type="button"
                className="button button-outline"
                onClick={() => setBatchMachine(null)}
                disabled={batchSaving}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="button button-dark"
                onClick={handleSaveBatchMachine}
                disabled={batchSaving}
              >
                {batchSaving ? 'Guardando cambios…' : 'Guardar niveles'}
              </button>
            </footer>
          </div>
        </div>
      )}
      {/* MODAL: Crear Lote de Tintas CMYK en Bodega */}
      {showBatchModal && (
        <InventoryCmykBatchModal
          open={showBatchModal}
          onClose={() => setShowBatchModal(false)}
          organizationId={organizationId}
          branches={activeBranch ? [activeBranch] : []}
          categories={categories}
          areas={areas}
          printers={machineList}
          defaultPrinter={batchModalPrinter}
          onSuccess={async () => {
            const reloaded = await loadInks();
            if (reloaded && editPrinterTarget) {
              const byId = new Map(reloaded.map((ink) => [ink.id, ink]));
              setEditForm((prev) => ({
                ...prev,
                channels: prev.channels.map((ch) => {
                  const fresh = ch.id ? byId.get(ch.id) : undefined;
                  return fresh ? { ...ch, variantId: fresh.variant_id || '' } : ch;
                }),
              }));
            }
            if (onRefreshInventory) {
              await onRefreshInventory();
            }
          }}
          onNotice={onNotice}
        />
      )}

      {/* MODAL: Test de Inyectores (Nozzle Check) */}
      {nozzleCheckModalMachine && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => closeLiveModalOnBackdrop(event, () => setNozzleCheckModalMachine(null))}
        >
          <div className="vc-live-modal vc-nozzle-modal">
            <header>
              <Sparkles size={22} className="vc-modal-icon-settings" />
              <div>
                <h3>Test de Inyectores (Nozzle Check)</h3>
                <p>{nozzleCheckModalMachine} · Resultado de esta sesión</p>
              </div>
              <button
                type="button"
                className="vc-modal-close-btn"
                onClick={() => setNozzleCheckModalMachine(null)}
                aria-label="Cerrar modal"
              >
                <X size={18} />
              </button>
            </header>
            <div className="vc-live-modal-body">
              <p style={{ fontSize: '13.5px', marginBottom: '14px', color: 'var(--text-muted, #67597a)' }}>
                Selecciona el resultado de la impresión del patrón de inyectores:
              </p>
              <div className="vc-nozzle-options">
                <button
                  type="button"
                  className="vc-nozzle-opt-btn is-ok"
                  onClick={() => {
                    const time = new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
                    setMachineNozzleCheck((prev) => ({
                      ...prev,
                      [`${currentBranchId}:${nozzleCheckModalMachine}`]: { status: 'ok', time, operator: autoOperatorName },
                    }));
                    onNotice?.(`Test de inyectores para “${nozzleCheckModalMachine}”: 100% OK.`);
                    setNozzleCheckModalMachine(null);
                  }}
                >
                  <span className="vc-nozzle-dot green" />
                  <div>
                    <b>100% OK (Test perfecto)</b>
                    <small>Todos los canales disparan nítidos sin cortes.</small>
                  </div>
                </button>
                <button
                  type="button"
                  className="vc-nozzle-opt-btn is-warning"
                  onClick={() => {
                    const time = new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
                    setMachineNozzleCheck((prev) => ({
                      ...prev,
                      [`${currentBranchId}:${nozzleCheckModalMachine}`]: { status: 'warning', time, operator: autoOperatorName },
                    }));
                    onNotice?.(
                      `Test de inyectores para “${nozzleCheckModalMachine}”: Desvíos leves (Limpieza cabezal recomendada).`
                    );
                    setNozzleCheckModalMachine(null);
                  }}
                >
                  <span className="vc-nozzle-dot yellow" />
                  <div>
                    <b>Desvíos leves (Limpieza recomendada)</b>
                    <small>Algunas líneas discontinuas. Requiere limpieza estándar de cabezal.</small>
                  </div>
                </button>
                <button
                  type="button"
                  className="vc-nozzle-opt-btn is-error"
                  onClick={() => {
                    const time = new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' });
                    setMachineNozzleCheck((prev) => ({
                      ...prev,
                      [`${currentBranchId}:${nozzleCheckModalMachine}`]: { status: 'error', time, operator: autoOperatorName },
                    }));
                    onNotice?.(
                      `Test de inyectores para “${nozzleCheckModalMachine}”: Inyectores tapados (Limpieza profunda / Flush).`
                    );
                    setNozzleCheckModalMachine(null);
                  }}
                >
                  <span className="vc-nozzle-dot red" />
                  <div>
                    <b>Inyectores tapados (Flush / Parada)</b>
                    <small>Cortes severos de tinta. Requiere flush o mantenimiento preventivo.</small>
                  </div>
                </button>
              </div>
            </div>
            <footer>
              <button
                type="button"
                className="button button-outline"
                onClick={() => setNozzleCheckModalMachine(null)}
              >
                Cancelar
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* MODAL: Entrada Rápida a Bodega */}
      {quickEntryInk && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => closeLiveModalOnBackdrop(event, () => setQuickEntryInk(null), quickEntryBusy)}
        >
          <div className="vc-live-modal">
            <header>
              <Boxes size={22} className="vc-modal-icon-settings" />
              <div>
                <h3>Entrada de bodega</h3>
                <p>
                  {quickEntryInk.variant.name} ({quickEntryInk.variant.sku})
                </p>
              </div>
              <button
                type="button"
                className="vc-modal-close-btn"
                onClick={() => setQuickEntryInk(null)}
                disabled={quickEntryBusy}
                aria-label="Cerrar modal"
              >
                <X size={18} />
              </button>
            </header>
            <div className="vc-live-modal-body">
              <div style={{ display: 'grid', gap: '14px', margin: '14px 0' }}>
                <label style={{ fontSize: '13px', display: 'grid', gap: '4px' }}>
                  Cantidad a recibir ({quickEntryInk.variant.unit})
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={Number.isFinite(quickEntryQty) ? quickEntryQty : ''}
                    onChange={(event) => {
                      setQuickEntryQty(Number(event.target.value));
                      setQuickEntryRequestId(globalThis.crypto.randomUUID());
                    }}
                    style={{ padding: '8px 12px', fontSize: '15px', borderRadius: '8px' }}
                  />
                </label>
              </div>
            </div>
            <footer>
              <button
                type="button"
                className="button button-outline"
                onClick={() => setQuickEntryInk(null)}
                disabled={quickEntryBusy}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="button button-dark"
                disabled={quickEntryBusy || inkOperationLockRef.current || !Number.isFinite(quickEntryQty) || !Number.isInteger(quickEntryQty) || quickEntryQty <= 0}
                onClick={() => void handleQuickEntrySubmit()}
              >
                {quickEntryBusy ? 'Guardando…' : 'Registrar entrada'}
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}

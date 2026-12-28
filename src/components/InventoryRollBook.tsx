import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowRightLeft,
  CircleHelp,
  Clock3,
  Disc3,
  LoaderCircle,
  Plus,
  RefreshCw,
  Ruler,
  Search,
  Settings2,
  Warehouse,
  X,
} from 'lucide-react';
import { MotionConfig } from 'motion/react';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabaseClient';
import {
  computeMetersForPercent,
  computeRollMetrics,
  inferRollFamily,
  isRollRpcMissingError,
  LOW_ROLL_PERCENT,
  normalizeRollTag,
  resolveRollFamilyMeta,
  resolveRollOperationalStatus,
  type RollFamily,
} from '../lib/inventoryRollHelpers.mjs';
import { BorderBeam } from './ui/MagicComponents';
import { InventoryLiveActionBar } from './InventoryLiveActionBar';
import './InventoryRollBook.css';
import {
  RollLiveMetric,
  RollSpoolPreview,
  RollInspectorPanel,
  type Branch,
  type InventoryItem,
  type LocationOption,
  type RollInspectorTab,
  type RollLogRecord,
  type RollRecord,
} from './inventory/rolls';
import { RollPresetsEditor } from './inventory/rolls/RollPresetsEditor';
import {
  BATCH_COUNT_QUICK_OPTIONS,
  DEFAULT_ROLL_SPEC_PRESETS,
  formatRollDisplaySpec,
  getCompatibleMachinesForRoll,
  mapDbPresetRow,
  PRINTING_AREA_LABEL,
  type RollSpecPreset,
} from '../lib/rollSpecsCatalog';

type Props = {
  organizationId: string;
  branches: Branch[];
  canEdit: boolean;
  onNotice?: (message: string) => void;
  operatorDefaultName?: string;
  inventoryItems: InventoryItem[];
  rollGroupId: string | null;
  onRefreshInventory?: () => Promise<void> | void;
  availableMachines?: string[];
  defaultBranchName?: string;
};

const unitIsMeters = (unit = '') => /^(m|metro|metros|metro lineal|metros lineales)$/i.test(unit.trim());
const errorMessage = (error: unknown) =>
  error instanceof Error
    ? error.message
    : String((error as { message?: string })?.message || 'Ocurrió un error inesperado.');
const formatNumber = (value: number, digits = 2) =>
  new Intl.NumberFormat('es-EC', { maximumFractionDigits: digits }).format(value);

const rollColumns =
  'id,organization_id,branch_id,variant_id,location_code,machine_name,material_name,material_family,roll_tag,standard_length_m,nominal_width_cm,remaining_m,remaining_percent,remaining_is_estimate,roll_state,status,operator_name,notes,last_measured_at,created_at,updated_at';

export function InventoryRollBook({
  organizationId,
  branches,
  canEdit,
  onNotice,
  operatorDefaultName = '',
  inventoryItems = [],
  rollGroupId,
  onRefreshInventory,
  availableMachines = [],
}: Props) {
  const [rolls, setRolls] = useState<RollRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const operationLockRef = useRef(false);
  const beginBusy = (key: string) => {
    if (operationLockRef.current) return false;
    operationLockRef.current = true;
    setBusy(key);
    return true;
  };
  const endBusy = () => {
    operationLockRef.current = false;
    setBusy(null);
  };
  const { hasPermission, user } = useAuth();
  const autoOperatorName = String(
    user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email || operatorDefaultName || 'Usuario autenticado',
  ).trim();
  const [rollPresets, setRollPresets] = useState<RollSpecPreset[]>(DEFAULT_ROLL_SPEC_PRESETS);
  const loadRollPresets = useCallback(async () => {
    if (!supabase || !organizationId) return;
    try {
      const { data, error } = await supabase
        .from('inventory_roll_presets')
        .select('*')
        .eq('organization_id', organizationId)
        .eq('active', true)
        .order('material_name', { ascending: true })
        .order('real_width_cm', { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        setRollPresets(data.map(mapDbPresetRow));
      }
    } catch {
      // Keep default presets if table is unavailable offline.
    }
  }, [organizationId]);
  useEffect(() => { void loadRollPresets(); }, [loadRollPresets]);
  const handleSavePreset = async (draft: Omit<RollSpecPreset, 'id'> & { id?: string }) => {
    if (!supabase || !organizationId) return;
    const payload = {
      organization_id: organizationId,
      material_name: draft.materialName,
      material_family: draft.materialFamily,
      standard_label: draft.standardLabel,
      real_width_cm: draft.realWidthCm,
      printable_width_cm: draft.isPrintable ? draft.printableWidthCm : null,
      standard_length_m: draft.standardLengthM || 50,
      is_printable: draft.isPrintable,
      margin_each_side_cm: draft.isPrintable ? draft.marginEachSideCm : 0,
      notes: draft.notes || '',
      active: true,
      updated_by: user?.id || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = draft.id && !/^(lona-|op-|micro-|vinil-|tela-|arenado-|backlight-|trasl-|transfer-)/.test(draft.id)
      ? await supabase.from('inventory_roll_presets').update(payload).eq('id', draft.id).eq('organization_id', organizationId)
      : await supabase.from('inventory_roll_presets').upsert({ ...payload, created_by: user?.id || null }, { onConflict: 'organization_id,lower(trim(material_name)),real_width_cm' });
    if (error) {
      // Fallback plain insert when unique expression conflict isn't accepted by PostgREST
      const retry = await supabase.from('inventory_roll_presets').insert({ ...payload, created_by: user?.id || null });
      if (retry.error) {
        onNotice?.(`No se pudo guardar la medida: ${retry.error.message}`);
        return;
      }
    }
    await loadRollPresets();
    onNotice?.(`Medida “${draft.materialName} ${draft.standardLabel}” guardada.`);
  };
  const handleDeletePreset = async (id: string) => {
    if (!supabase || !organizationId) return;
    if (/^(lona-|op-|micro-|vinil-|tela-|arenado-|backlight-|trasl-|transfer-)/.test(id)) {
      setRollPresets((current) => current.filter((item) => item.id !== id));
      return;
    }
    const { error } = await supabase.from('inventory_roll_presets').delete().eq('id', id).eq('organization_id', organizationId);
    if (error) {
      onNotice?.(`No se pudo eliminar la medida: ${error.message}`);
      return;
    }
    await loadRollPresets();
    onNotice?.('Medida de rollo eliminada.');
  };
  const canEditBranch = (id: string) => Boolean(id && canEdit && hasPermission('inventory', 'edit', id));
  const editableBranches = branches.filter(branch => canEditBranch(branch.id));
  const canReceive = editableBranches.length > 0;
  const [branchId, setBranchId] = useState('all');
  const [stateFilter, setStateFilter] = useState<
    'activos' | 'todos' | 'bodega' | 'machine' | 'agotado' | 'bajo' | 'estimado'
  >('activos');
  const [familyFilter, setFamilyFilter] = useState<'todos' | RollFamily>('todos');
  const [search, setSearch] = useState('');
  const [machineFilter, setMachineFilter] = useState('all');
  const [locationFilter, setLocationFilter] = useState('all');
  const [showReceive, setShowReceive] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [realtimeState, setRealtimeState] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const [lastUpdatedAt, setLastUpdatedAt] = useState('');
  const [locationsByBranch, setLocationsByBranch] = useState<Record<string, LocationOption[]>>({});
  const [equipmentMachines, setEquipmentMachines] = useState<string[]>([]);

  // Unified Inspector state
  const [inspectedRollId, setInspectedRollId] = useState<string | null>(null);
  const [draftPercentByRoll, setDraftPercentByRoll] = useState<Record<string, number>>({});
  const [inspectorTab, setInspectorTab] = useState<RollInspectorTab>('config');
  const [historyRows, setHistoryRows] = useState<RollLogRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [markExhausted, setMarkExhausted] = useState(false);

  // Default reception branch
  const defaultBranchId = useMemo(() => {
    const found = branches.find(b => canEditBranch(b.id) && b.name?.toLowerCase().includes('visual')) || branches.find(b => canEditBranch(b.id));
    return found?.id || '';
  }, [branches, canEdit, hasPermission]);

  // Reception form state
  const [formBranchId, setFormBranchId] = useState('');
  const [rollCondition, setRollCondition] = useState<'full' | 'partial'>('full');
  const [batchCount, setBatchCount] = useState<number>(1);
  const [materialSearchQuery, setMaterialSearchQuery] = useState('');

  const [form, setForm] = useState({
    variantId: '',
    width: '',
    nominal: '',
    remaining: '',
    location: 'MAIN',
    tag: '',
    operator: operatorDefaultName,
    reason: 'Ingreso de nuevo rollo en bodega',
    reference: '',
  });

  const rollItems = useMemo(() => {
    const candidates = inventoryItems.filter(
      (item) => !item.archived && item.variantId && unitIsMeters(item.unit)
    );
    const groupKey = String(rollGroupId || '').trim().toLowerCase();
    if (!groupKey) {
      return candidates.filter(
        (item) =>
          item.customFields?.inventory_model === 'roll' &&
          /lona|vinil|papel|rollo|bobina|microperforado|banner|esmerilado|arenado/i.test(
            `${item.name} ${item.category} ${item.itemType} ${(item.tags || []).join(' ')}`
          )
      );
    }
    return candidates.filter((item) => {
      const keys = [
        item.rollGroupId,
        item.groupId,
        item.inventoryGroupId,
        item.categoryId,
        item.remoteItemId,
        item.category,
        item.name,
        item.itemType,
        ...(item.tags || []),
      ]
        .filter(Boolean)
        .map((value) => String(value).trim().toLowerCase());
      return item.customFields?.inventory_model === 'roll' && keys.includes(groupKey);
    });
  }, [inventoryItems, rollGroupId]);

  const selectedMaterial = useMemo(
    () => rollItems.find((item) => item.variantId === form.variantId) || null,
    [rollItems, form.variantId]
  );

  const filteredMaterialCandidates = useMemo(() => {
    const q = materialSearchQuery.trim().toLowerCase();
    const candidates = new Map<string, InventoryItem>();
    for (const item of rollItems) {
      if (!item.variantId || candidates.has(item.variantId)) continue;
      const text = [item.name, item.variant, item.sku, item.variantSku].join(' ').toLowerCase();
      if (item.variantId === form.variantId || !q || text.includes(q)) {
        candidates.set(item.variantId, item);
      }
    }
    return [...candidates.values()];
  }, [rollItems, materialSearchQuery, form.variantId]);

  const normalizeRollText = (value: string) =>
    value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

  const availableQuickPresets = rollPresets.flatMap((preset) => {
    const target = normalizeRollText(preset.materialName);
    const exactOrPartial = rollItems.find((item) => {
      const text = normalizeRollText([item.name, item.variant, item.sku, item.variantSku].join(' '));
      return text.includes(target) || target.split(' ').every((word) => word.length < 3 || text.includes(word));
    });
    const byFamily = rollItems.find((item) => inferRollFamily(item.name || '') === preset.materialFamily);
    const material = exactOrPartial || byFamily || rollItems[0];
    return material ? [{ preset, material }] : [];
  });

  const branchName = useCallback(
    (id: string) => branches.find((branch) => branch.id === id)?.name || 'Sucursal',
    [branches]
  );

  const generateAutoTag = useCallback((prefix = 'ROL') => {
    const date = new Date();
    const yy = String(date.getFullYear()).slice(2);
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const rnd = Math.floor(1000 + Math.random() * 9000);
    return `${prefix}-${yy}${mm}-${rnd}`;
  }, []);

  const generateTagForMaterial = useCallback(
    (materialName: string) => {
      const lower = materialName.toLowerCase();
      const prefix = /lona/i.test(lower)
        ? 'ROL-LONA'
        : /micro/i.test(lower)
          ? 'ROL-MICRO'
          : /papel|sublim/i.test(lower)
            ? 'ROL-PAPEL'
            : 'ROL-VIN';
      return generateAutoTag(prefix);
    },
    [generateAutoTag]
  );

  const findActiveTagConflict = async (tag: string, targetBranchId: string, excludeRollId?: string) => {
    if (!supabase || !normalizeRollTag(tag)) return null;
    let query = supabase
      .from('inventory_active_rolls')
      .select('id,roll_tag,material_name')
      .eq('organization_id', organizationId)
      .eq('branch_id', targetBranchId)
      .neq('status', 'agotado');
    if (excludeRollId) query = query.neq('id', excludeRollId);
    const { data, error } = await query;
    if (error) throw error;
    const normalizedTag = normalizeRollTag(tag);
    return (data || []).find((candidate) => normalizeRollTag(candidate.roll_tag) === normalizedTag) || null;
  };

  const loadRolls = useCallback(async () => {
    if (!supabase || !organizationId) {
      setLoading(false);
      setLoadError('No hay conexión con el inventario.');
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      let query = supabase
        .from('directory_inventory_active_rolls')
        .select(rollColumns)
        .eq('organization_id', organizationId);
      const allowedBranchIds = branches.map((branch) => branch.id).filter(Boolean);
      if (branchId === 'all' && allowedBranchIds.length) {
        query = query.in('branch_id', allowedBranchIds);
      } else if (branchId !== 'all') {
        query = query.eq('branch_id', branchId);
      }
      const { data, error } = await query
        .order('roll_state')
        .order('remaining_m', { ascending: true })
        .order('created_at', { ascending: false });
      if (error) throw error;
      setRolls((data || []) as RollRecord[]);
      setLastUpdatedAt(new Date().toISOString());
    } catch (error) {
      const message = errorMessage(error);
      setLoadError(message);
      onNotice?.(`No se pudieron cargar los rollos: ${message}`);
    } finally {
      setLoading(false);
    }
  }, [organizationId, branchId, branches, onNotice]);

  useEffect(() => {
    void loadRolls();
    if (!supabase || !organizationId) {
      setRealtimeState('offline');
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`inventory-roll-book:${organizationId}:${branchId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'inventory_active_rolls',
          filter: `organization_id=eq.${organizationId}`,
        },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            void loadRolls();
          }, 250);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'inventory_roll_logs',
          filter: `organization_id=eq.${organizationId}`,
        },
        () => {
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => {
            void loadRolls();
          }, 250);
        }
      )
      .subscribe((status) =>
        setRealtimeState(
          status === 'SUBSCRIBED'
            ? 'live'
            : status === 'CHANNEL_ERROR' || status === 'TIMED_OUT'
              ? 'offline'
              : 'connecting'
        )
      );
    return () => {
      if (timer) clearTimeout(timer);
      void supabase?.removeChannel(channel);
    };
  }, [organizationId, branchId, loadRolls]);

  // Fetch & cache active locations per branch (used by reception form AND inspector)
  const ensureBranchLocations = useCallback(
    async (targetBranchId: string) => {
      if (!supabase || !organizationId || !targetBranchId) return;
      if (locationsByBranch[targetBranchId]) return;
      const { data, error } = await supabase
        .from('inventory_locations')
        .select('code,name')
        .eq('organization_id', organizationId)
        .eq('branch_id', targetBranchId)
        .eq('active', true)
        .order('name');
      if (error) return;
      const next = (data || []) as LocationOption[];
      setLocationsByBranch((prev) => ({ ...prev, [targetBranchId]: next }));
    },
    [organizationId, locationsByBranch]
  );

  const requestedFormBranch = formBranchId || branchId;
  const targetFormBranch = canEditBranch(requestedFormBranch) ? requestedFormBranch : defaultBranchId;
  const activeLocations = locationsByBranch[targetFormBranch] || [];

  useEffect(() => {
    if (!targetFormBranch) return;
    void ensureBranchLocations(targetFormBranch);
  }, [targetFormBranch, ensureBranchLocations]);

  useEffect(() => {
    if (!activeLocations.length) {
      setForm((current) => (current.location === 'MAIN' ? current : { ...current, location: 'MAIN' }));
      return;
    }
    setForm((current) => {
      const nextLocation = activeLocations.some((loc) => loc.code === current.location)
        ? current.location
        : activeLocations.find((l) => l.code === 'MAIN')?.code || activeLocations[0]?.code || 'MAIN';
      return current.location === nextLocation ? current : { ...current, location: nextLocation };
    });
  }, [targetFormBranch, activeLocations]);

  useEffect(() => {
    if (branchId !== 'all') {
      setFormBranchId(branchId);
    }
  }, [branchId]);

  useEffect(() => {
    if (!supabase || !organizationId) {
      setEquipmentMachines([]);
      return;
    }
    let active = true;
    let query = supabase
      .from('equipment_assets')
      .select('name,equipment_type,status,branch_id')
      .eq('organization_id', organizationId)
      .neq('status', 'Retirado');
    if (branchId !== 'all') query = query.or(`branch_id.eq.${branchId},branch_id.is.null`);
    void query.order('name').then(({ data, error }) => {
      if (!active || error) return;
      const values = (data || [])
        .filter((asset: any) =>
          /impresora|plotter|sublim|calandra|imprenta/i.test(`${asset.name} ${asset.equipment_type}`)
        )
        .map((asset: any) => String(asset.name || '').trim())
        .filter(Boolean);
      setEquipmentMachines([...new Set(values)]);
    });
    return () => {
      active = false;
    };
  }, [organizationId, branchId]);

  const groupVariantIds = useMemo(
    () => new Set(rollItems.map((item) => item.variantId).filter((id): id is string => Boolean(id))),
    [rollItems]
  );

  // Never hide active rolls silently if their variant isn't yet linked to the roll group.
  const scopedRolls = rolls;

  const inspectedRoll = useMemo(
    () => scopedRolls.find((r) => r.id === inspectedRollId) || null,
    [scopedRolls, inspectedRollId]
  );

  useEffect(() => {
    if (inspectedRoll?.branch_id) {
      void ensureBranchLocations(inspectedRoll.branch_id);
    }
  }, [inspectedRoll?.branch_id, ensureBranchLocations]);

  const visibleRolls = useMemo(
    () =>
      scopedRolls.filter((roll) => {
        if (machineFilter !== 'all' && roll.machine_name !== machineFilter) return false;
        if (locationFilter !== 'all' && roll.location_code !== locationFilter) return false;
        const family = inferRollFamily(roll.material_family, roll.material_name);
        if (familyFilter !== 'todos' && family !== familyFilter) return false;

        const metrics = computeRollMetrics(roll);
        const exhausted = roll.status === 'agotado' || metrics.remainingM <= 0;
        if (stateFilter === 'agotado' && !exhausted) return false;
        if (stateFilter === 'activos' && exhausted) return false;
        if (
          stateFilter === 'bajo' &&
          (exhausted || metrics.percent === null || metrics.percent > LOW_ROLL_PERCENT)
        ) {
          return false;
        }
        if (stateFilter === 'estimado' && !roll.remaining_is_estimate) return false;
        if (stateFilter === 'bodega' && roll.roll_state !== 'bodega') return false;
        if (stateFilter === 'machine' && (roll.roll_state !== 'machine' || exhausted)) return false;

        const needle = search.trim().toLowerCase();
        return (
          !needle ||
          `${roll.material_name} ${roll.roll_tag} ${roll.machine_name} ${roll.notes || ''} ${roll.variant_id}`
            .toLowerCase()
            .includes(needle)
        );
      }),
    [scopedRolls, machineFilter, locationFilter, familyFilter, stateFilter, search]
  );

  const lowRolls = scopedRolls.filter((roll) => {
    const metrics = computeRollMetrics(roll);
    if (roll.status === 'agotado' || metrics.remainingM <= 0) return false;
    return metrics.percent !== null && metrics.percent <= LOW_ROLL_PERCENT;
  });
  const exhaustedCount = scopedRolls.filter(
    (roll) => roll.status === 'agotado' || computeRollMetrics(roll).remainingM <= 0
  ).length;
  const estimatedCount = scopedRolls.filter((roll) => roll.remaining_is_estimate).length;
  const warehouseMeters = scopedRolls
    .filter((roll) => roll.roll_state === 'bodega')
    .reduce((sum, roll) => sum + computeRollMetrics(roll).remainingM, 0);
  const machines = [...new Set(scopedRolls.map((roll) => roll.machine_name).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'es')
  );
  const availableMachineNames = [
    ...new Set([...equipmentMachines, ...availableMachines, ...machines]),
  ].sort((a, b) => a.localeCompare(b, 'es'));
  const locations = [...new Set(scopedRolls.map((roll) => roll.location_code).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'es')
  );

  const getWarehouseReplacements = useCallback(
    (roll: RollRecord) =>
      scopedRolls
        .filter(
          (candidate) =>
            candidate.id !== roll.id &&
            candidate.branch_id === roll.branch_id &&
            candidate.variant_id === roll.variant_id &&
            candidate.roll_state === 'bodega' &&
            candidate.status === 'en_bodega' &&
            Number(candidate.remaining_m || 0) > 0
        )
        .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || a.id.localeCompare(b.id)),
    [scopedRolls]
  );

  const loadHistory = useCallback(
    async (roll: RollRecord) => {
      if (!supabase) return;
      setHistoryRows([]);
      setHistoryError('');
      setHistoryLoading(true);
      try {
        const { data, error } = await supabase
          .from('directory_inventory_roll_logs')
          .select(
            'id,event_type,previous_m,new_m,previous_percent,new_percent,previous_state,new_state,reason,work_reference,operator_name,recorded_at,notes'
          )
          .eq('organization_id', organizationId)
          .eq('roll_id', roll.id)
          .order('recorded_at', { ascending: false })
          .limit(40);
        if (error) throw error;
        setHistoryRows((data || []) as RollLogRecord[]);
      } catch (error) {
        const message = errorMessage(error);
        setHistoryError(message);
        onNotice?.(`No se pudo cargar el historial: ${message}`);
      } finally {
        setHistoryLoading(false);
      }
    },
    [organizationId, onNotice]
  );

  const openInspector = useCallback(
    (roll: RollRecord, tab: RollInspectorTab = 'config', exhausted = false) => {
      setMarkExhausted(exhausted);
      setInspectedRollId(roll.id);
      setInspectorTab(tab);
      void loadHistory(roll);
      void ensureBranchLocations(roll.branch_id);
    },
    [loadHistory, ensureBranchLocations]
  );

  const handleSelectMaterial = (item: InventoryItem) => {
    const { variantId } = item;
    if (!variantId) return;
    const nameLower = `${item.name || ''} ${item.variant || ''} ${item.sku || ''}`.toLowerCase();
    const catalogWidth = Number(item.variantAttributes?.width_cm || item.customFields?.width_cm);
    const widthInCm = nameLower.match(/\b(\d+(?:[.,]\d+)?)\s*cm\b/);
    const widthInMeters = nameLower.match(/\b(\d[.,]\d{1,2})\s*m\b/);
    const detectedWidth = catalogWidth > 0
      ? String(catalogWidth)
      : widthInCm
        ? widthInCm[1].replace(',', '.')
        : widthInMeters
          ? String(Math.round(Number(widthInMeters[1].replace(',', '.')) * 100))
          : '';

    const catalogLength = Number(item.variantAttributes?.length_m || item.customFields?.default_nominal_roll_length_m);
    const nominal = catalogLength > 0 ? String(catalogLength) : '';

    setForm((current) => ({
      ...current,
      variantId,
      width: detectedWidth,
      nominal,
      remaining: '',
    }));
    setRollCondition('full');
  };

  const applyQuickPreset = (preset: RollSpecPreset, item: InventoryItem) => {
    handleSelectMaterial(item);
    const lengthStr = String(preset.standardLengthM || 50);
    setForm((current) => ({
      ...current,
      width: String(preset.realWidthCm),
      nominal: lengthStr,
      remaining: lengthStr,
    }));
  };

  const submitReceive = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canEdit || !supabase || operationLockRef.current) return;

    const selected = rollItems.find((item) => item.variantId === form.variantId);
    const targetBranch = targetFormBranch;
    const width = Number(form.width);
    const nominal = form.nominal.trim() ? Number(form.nominal) : null;
    const remaining = Number(rollCondition === 'full' ? form.nominal : form.remaining);

    if (!selected || !canEditBranch(targetBranch)) {
      return onNotice?.('Selecciona un material de rollo y confirma la sucursal de destino.');
    }
    if (!Number.isFinite(width) || width <= 0) return onNotice?.('Indica el ancho del rollo en centímetros.');
    if (nominal !== null && (!Number.isFinite(nominal) || nominal <= 0)) {
      return onNotice?.('El largo nominal debe ser mayor que cero.');
    }
    if (!Number.isFinite(remaining) || remaining <= 0 || (nominal !== null && remaining > nominal)) {
      return onNotice?.('Indica un metraje mayor que cero y que no supere el largo nominal.');
    }

    if (!Number.isInteger(batchCount) || batchCount < 1 || batchCount > 100) {
      return onNotice?.('Indica una cantidad de 1 a 100 rollos.');
    }
    if (!beginBusy('receive')) return;
    let receivedCount = 0;

    try {
      const baseTag = form.tag.trim() || generateTagForMaterial(selected.name || '');
      const itemTags = Array.from({ length: batchCount }, (_, i) =>
        batchCount > 1 ? `${baseTag}-${String(i + 1).padStart(2, '0')}` : baseTag
      );
      const uniqueTags = new Set(itemTags.map(normalizeRollTag));
      if (uniqueTags.size !== itemTags.length) {
        onNotice?.('Los códigos de lote generados se repiten. Cambia el lote e intenta de nuevo.');
        return;
      }
      for (const itemTag of itemTags) {
        const conflict = await findActiveTagConflict(itemTag, targetBranch);
        if (conflict) {
          onNotice?.(`El lote “${conflict.roll_tag}” ya está activo en esta sucursal (${conflict.material_name}). Usa otro código o abre el rollo existente.`);
          return;
        }
      }
      const locationCode = form.location.trim() || 'MAIN';
      const operator = autoOperatorName;
      const reason = form.reason.trim() || 'Ingreso de rollo nuevo en bodega';

      for (let i = 0; i < batchCount; i++) {
        const itemTag = itemTags[i];
        const { error } = await supabase.rpc('receive_inventory_roll', {
          p_variant_id: selected.variantId,
          p_branch_id: targetBranch,
          p_location_code: locationCode,
          p_roll_tag: itemTag,
          p_nominal_length_m: nominal,
          p_nominal_width_cm: width,
          p_remaining_m: remaining,
          p_remaining_percent: null,
          p_operator: operator,
          p_reason: reason,
          p_work_reference: form.reference.trim(),
        });
        if (error) throw error;
        receivedCount += 1;
      }

      setForm((current) => ({
        ...current,
        remaining: '',
        tag: '',
        reason: 'Ingreso de nuevo rollo en bodega',
        reference: '',
        operator: operatorDefaultName,
      }));
      setBatchCount(1);
      setRollCondition('full');
      setShowReceive(false);
      await Promise.allSettled([loadRolls(), Promise.resolve().then(onRefreshInventory)]);
      onNotice?.(batchCount === 1 ? 'Rollo recibido en bodega.' : 'Rollos recibidos: ' + batchCount + '.');
    } catch (error) {
      if (receivedCount > 0) {
        setBatchCount(batchCount - receivedCount);
        setForm((current) => ({ ...current, tag: '' }));
        await Promise.allSettled([loadRolls(), Promise.resolve().then(onRefreshInventory)]);
        onNotice?.('Se guardaron ' + receivedCount + ' de ' + batchCount + ' rollos. Revisa los pendientes antes de reintentar. ' + errorMessage(error));
      } else {
        onNotice?.('No se pudo recibir el rollo: ' + errorMessage(error));
      }
    } finally {
      endBusy();
    }
  };

  const applyQuickPercent = async (roll: RollRecord, targetPercent: number) => {
    if (!canEditBranch(roll.branch_id) || !supabase || operationLockRef.current) return false;
    if (roll.standard_length_m === null || Number(roll.standard_length_m) <= 0) {
      onNotice?.('Este rollo no tiene largo nominal; registra su medida exacta en metros.');
      return false;
    }
    const clamped = Math.max(0, Math.min(100, Math.round(targetPercent)));
    if (!beginBusy(roll.id)) return false;
    try {
      const { error } = await supabase.rpc('update_inventory_roll_remaining', {
        p_roll_id: roll.id,
        p_remaining_m: null,
        p_remaining_percent: clamped,
        p_reason: `Ajuste rápido en vivo: ${clamped}%`,
        p_operator: autoOperatorName,
        p_work_reference: '',
      });
      if (error) throw error;
      await loadRolls();
      await onRefreshInventory?.();
      if (inspectedRollId === roll.id) void loadHistory(roll);
      const estMeters = computeMetersForPercent(roll.standard_length_m, clamped);
      setDraftPercentByRoll((current) => {
        const next = { ...current };
        delete next[roll.id];
        return next;
      });
      onNotice?.(
        `Rollo “${roll.material_name}” ajustado al ${clamped}% (~${formatNumber(estMeters ?? 0, 2)} m estimados).`
      );
      return true;
    } catch (error) {
      onNotice?.(`No se pudo ajustar el rollo: ${errorMessage(error)}`);
      return false;
    } finally {
      endBusy();
    }
  };

  const applyQuickMeterStep = async (roll: RollRecord, nextMeters: number, label: string) => {
    if (!canEditBranch(roll.branch_id) || !supabase || !beginBusy(roll.id)) return false;
    try {
      const { error } = await supabase.rpc('update_inventory_roll_remaining', {
        p_roll_id: roll.id,
        p_remaining_m: nextMeters,
        p_remaining_percent: null,
        p_reason: label,
        p_operator: autoOperatorName,
        p_work_reference: '',
      });
      if (error) throw error;
      await loadRolls();
      await onRefreshInventory?.();
      if (inspectedRollId === roll.id) void loadHistory(roll);
      onNotice?.(`Restante de “${roll.material_name}” actualizado a ${formatNumber(nextMeters, 2)} m.`);
      return true;
    } catch (error) {
      onNotice?.(`No se pudo actualizar el metraje: ${errorMessage(error)}`);
      return false;
    } finally {
      endBusy();
    }
  };

  const saveExactMeasurement = async (
    roll: RollRecord,
    payload: { meters: number; reason: string; workReference: string }
  ) => {
    if (!canEditBranch(roll.branch_id) || !supabase || !beginBusy(roll.id)) return false;
    try {
      const { error } = await supabase.rpc('update_inventory_roll_remaining', {
        p_roll_id: roll.id,
        p_remaining_m: payload.meters,
        p_remaining_percent: null,
        p_reason: payload.reason,
        p_operator: autoOperatorName,
        p_work_reference: payload.workReference,
      });
      if (error) throw error;
      await loadRolls();
      await onRefreshInventory?.();
      if (inspectedRollId === roll.id) void loadHistory(roll);
      onNotice?.(`Saldo medido confirmado: ${roll.material_name} → ${formatNumber(payload.meters, 3)} m.`);
      return true;
    } catch (error) {
      onNotice?.(`No se pudo guardar la medición: ${errorMessage(error)}`);
      return false;
    } finally {
      endBusy();
    }
  };

  const quickMoveRoll = async (
    roll: RollRecord,
    destination: 'bodega' | 'machine',
    targetMachine?: string
  ) => {
    if (!canEditBranch(roll.branch_id) || !supabase || !beginBusy(roll.id)) return false;
    const machine = targetMachine || availableMachineNames[0] || 'Plotter';
    const reason =
      destination === 'machine'
        ? `Carga directa a ${machine} para producción`
        : 'Retorno de rollo a bodega tras producción';
    const operator = autoOperatorName;

    try {
      const { error } = await supabase.rpc('move_inventory_roll', {
        p_roll_id: roll.id,
        p_destination: destination,
        p_machine_name: destination === 'machine' ? machine : '',
        p_reason: reason,
        p_operator: operator,
        p_work_reference: '',
      });
      if (error) throw error;
      await loadRolls();
      if (inspectedRollId === roll.id) void loadHistory(roll);
      onNotice?.(
        destination === 'machine'
          ? `Rollo cargado en “${machine}”. Trazabilidad registrada.`
          : 'Rollo devuelto a bodega. Trazabilidad registrada.'
      );
      return true;
    } catch (error) {
      onNotice?.(`No se pudo mover el rollo: ${errorMessage(error)}`);
      return false;
    } finally {
      endBusy();
    }
  };

  const saveRollConfig = async (
    roll: RollRecord,
    payload: {
      rollTag: string;
      materialFamily: RollFamily;
      standardLengthM: number | null;
      clearStandardLength: boolean;
      locationCode: string;
      notes: string;
      reason: string;
    }
  ) => {
    if (!canEditBranch(roll.branch_id) || !supabase || !beginBusy(roll.id)) return false;
    try {
      if (normalizeRollTag(payload.rollTag) !== normalizeRollTag(roll.roll_tag)) {
        const conflict = await findActiveTagConflict(payload.rollTag, roll.branch_id, roll.id);
        if (conflict) {
          onNotice?.(`El lote “${conflict.roll_tag}” ya está activo en esta sucursal (${conflict.material_name}). Elige otro código.`);
          return false;
        }
      }
      const { data, error } = await supabase.rpc('update_inventory_roll_config', {
        p_roll_id: roll.id,
        p_roll_tag: payload.rollTag,
        p_material_family: payload.materialFamily,
        p_standard_length_m: payload.standardLengthM,
        p_clear_standard_length: payload.clearStandardLength,
        p_location_code: payload.locationCode,
        p_notes: payload.notes,
        p_operator: autoOperatorName,
        p_reason: payload.reason,
      });
      if (error) throw error;
      const changed = (data as { changed?: boolean } | null)?.changed !== false;
      await loadRolls();
      if (payload.locationCode !== roll.location_code) {
        await onRefreshInventory?.();
      }
      if (inspectedRollId === roll.id) void loadHistory(roll);
      onNotice?.(
        changed
          ? `Configuración de “${roll.material_name}” actualizada y registrada en trazabilidad.`
          : 'No hubo cambios pendientes en la configuración del rollo.'
      );
      return true;
    } catch (error) {
      if (isRollRpcMissingError(error)) {
        onNotice?.(
          'Falta aplicar la migración SQL 20261119175920_inventory_roll_config_rpc.sql en Supabase para guardar cambios de ficha.'
        );
      } else {
        onNotice?.(`No se pudo actualizar la configuración: ${errorMessage(error)}`);
      }
      return false;
    } finally {
      endBusy();
    }
  };

  const replaceRoll = async (roll: RollRecord) => {
    if (!canEditBranch(roll.branch_id) || !supabase || !beginBusy(roll.id)) return false;
    try {
      const { data, error } = await supabase.rpc('replace_active_roll', {
        p_roll_id: roll.id,
        p_consume_warehouse_roll: false,
        p_new_tag: '',
        p_operator: autoOperatorName,
        p_notes: 'Intercambio físico de rollos: usado a bodega y nuevo a máquina',
      });
      if (error) throw error;
      await loadRolls();
      if (inspectedRollId === roll.id) void loadHistory(roll);
      const activeId = (data as { active_roll_id?: string } | null)?.active_roll_id;
      const active = rolls.find((item) => item.id === activeId);
      onNotice?.(
        `Intercambio registrado. El rollo anterior quedó en bodega y ${
          active?.roll_tag ? `el lote ${active.roll_tag}` : 'el rollo de bodega'
        } pasó a máquina.`
      );
      return true;
    } catch (error) {
      onNotice?.(`No se pudo intercambiar: ${errorMessage(error)}`);
      return false;
    } finally {
      endBusy();
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <main className="roll-book" aria-label="Rollos y bobinas en vivo">
        <InventoryLiveActionBar
          title="Rollos y bobinas en vivo"
          actions={[
            ...(canReceive ? [{
              label: showReceive ? 'Cerrar recepción' : 'Recibir rollo',
              icon: showReceive ? X : Plus,
              primary: true,
              onClick: () => setShowReceive((value) => !value),
              disabled: busy === 'receive',
            }] : []),
            {
              label: 'Actualizar',
              icon: RefreshCw,
              onClick: () => void loadRolls(),
              disabled: loading,
            },
          ]}
        >
          <div className="roll-book__context-line">
            <label className="roll-book__branch">
              Sucursal
              <select
                value={branchId}
                onChange={(event) => {
                  setBranchId(event.target.value);
                  setMachineFilter('all');
                  setLocationFilter('all');
                }}
              >
                <option value="all">Todas las sucursales</option>
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </select>
            </label>
            <span className="roll-book__eyebrow" role="status">
              <span className={'roll-book__live-dot is-' + realtimeState} aria-hidden="true" />
              {realtimeState === 'live' ? 'Sincronizado en vivo' : realtimeState === 'connecting' ? 'Conectando' : 'Actualización manual'}
            </span>
          </div>
        </InventoryLiveActionBar>

        {showReceive && canReceive && (
          <section className="roll-book__receive vc-glass-frosted" aria-labelledby="roll-book-receive-title">
            <h2 id="roll-book-receive-title">Recibir en bodega</h2>
            {availableQuickPresets.length > 0 && (
              <details className="roll-book__disclosure" open>
                <summary>Usar tipo de rollo confirmado ({availableQuickPresets.length})</summary>
                <div className="roll-book__preset-options">
                  {availableQuickPresets.map(({ preset, material }) => (
                    <button
                      key={preset.id}
                      className="roll-book__inspect-btn"
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => applyQuickPreset(preset, material)}
                    >
                      {preset.materialName} {preset.standardLabel} · {preset.isPrintable && preset.printableWidthCm ? `${preset.printableWidthCm} cm imp.` : 'Solo transferencia'}
                    </button>
                  ))}
                </div>
              </details>
            )}
            <form onSubmit={submitReceive} className="roll-book__receive-form">
              <fieldset disabled={Boolean(busy)}>
                <div className="roll-book__receive-fields">
                  <label>
                    Buscar material
                    <input
                      type="search"
                      value={materialSearchQuery}
                      onChange={(event) => setMaterialSearchQuery(event.target.value)}
                      placeholder="Nombre, variante o SKU"
                    />
                  </label>
                  <label>
                    Material
                    <select
                      required
                      value={form.variantId}
                      onChange={(event) => {
                        const item = filteredMaterialCandidates.find(({ variantId }) => variantId === event.target.value);
                        if (item) handleSelectMaterial(item);
                        else setForm((current) => ({ ...current, variantId: '', width: '', nominal: '', remaining: '' }));
                      }}
                    >
                      <option value="">{filteredMaterialCandidates.length ? 'Selecciona un material' : 'Sin materiales disponibles'}</option>
                      {filteredMaterialCandidates.map((item) => (
                        <option key={item.variantId} value={item.variantId}>
                          {[item.name, item.variant, item.variantSku || item.sku].filter(Boolean).join(' · ')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Sucursal de recepción
                    <select required value={targetFormBranch} onChange={(event) => setFormBranchId(event.target.value)}>
                      <option value="" disabled>Selecciona una sucursal</option>
                      {editableBranches.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                    </select>
                  </label>
                  <label>
                    Ubicación
                    <select required value={form.location} onChange={(event) => setForm((current) => ({ ...current, location: event.target.value }))}>
                      {activeLocations.length
                        ? activeLocations.map(({ code, name }) => <option key={code} value={code}>{name}</option>)
                        : <option value="MAIN">Bodega principal</option>}
                    </select>
                  </label>
                  <label>
                    Condición
                    <select value={rollCondition} onChange={(event) => setRollCondition(event.target.value === 'partial' ? 'partial' : 'full')}>
                      <option value="full">Completo</option>
                      <option value="partial">Empezado</option>
                    </select>
                  </label>
                  <label>
                    Ancho (cm)
                    <input required type="number" min="0.01" step="0.01" inputMode="decimal" value={form.width}
                      onChange={(event) => setForm((current) => ({ ...current, width: event.target.value }))} />
                  </label>
                  <label>
                    Largo nominal (m){rollCondition === 'partial' && ' · opcional'}
                    <input required={rollCondition === 'full'} type="number" min="0.01" step="0.01" inputMode="decimal" value={form.nominal}
                      onChange={(event) => setForm((current) => ({ ...current, nominal: event.target.value }))} />
                  </label>
                  {rollCondition === 'partial' && (
                    <label>
                      Saldo medido (m)
                      <input required type="number" min="0.001" max={form.nominal || undefined} step="0.001" inputMode="decimal" value={form.remaining}
                        onChange={(event) => setForm((current) => ({ ...current, remaining: event.target.value }))} />
                    </label>
                  )}
                  <label>
                    {rollCondition === 'full' ? 'Cantidad de rollos iguales (por lote)' : 'Cantidad con el mismo saldo'}
                    <input required type="number" min="1" max="100" step="1" value={Number.isNaN(batchCount) ? '' : batchCount}
                      onChange={(event) => setBatchCount(event.target.valueAsNumber)} />
                  </label>
                  <div className="roll-batch-chips" role="group" aria-label="Cantidades rápidas por lote">
                    {BATCH_COUNT_QUICK_OPTIONS.map((count) => (
                      <button
                        key={count}
                        type="button"
                        className={`roll-batch-chip${batchCount === count ? ' is-selected' : ''}`}
                        onClick={() => setBatchCount(count)}
                      >
                        {count}
                      </button>
                    ))}
                  </div>
                </div>
                <details className="roll-book__disclosure">
                  <summary>Detalles de trazabilidad</summary>
                  <div className="roll-book__receive-fields">
                    <label>
                      Lote (automático si se deja vacío)
                      <input value={form.tag} onChange={(event) => setForm((current) => ({ ...current, tag: event.target.value }))} />
                    </label>
                    <p className="roll-auto-operator-note" role="status">
                      Registrado automáticamente por <strong>{autoOperatorName}</strong> · fecha y hora del sistema.
                    </p>
                    <label>
                      Motivo
                      <input value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} />
                    </label>
                    <label>
                      Orden o referencia
                      <input value={form.reference} onChange={(event) => setForm((current) => ({ ...current, reference: event.target.value }))} />
                    </label>
                  </div>
                </details>
                <div className="roll-book__receive-actions">
                  <button className="button button-outline" type="button" onClick={() => setShowReceive(false)}>Cancelar</button>
                  <button className="button button-dark" type="submit" disabled={!selectedMaterial || !targetFormBranch}>
                    {busy === 'receive' ? 'Guardando…' : 'Guardar recepción'}
                  </button>
                </div>
              </fieldset>
            </form>
          </section>
        )}

        {/* Métricas Generales con NumberFlow */}
        <section className="roll-book__metrics" aria-label="Resumen de rollos">
          <article className="vc-glass-blur">
            <span className="roll-book__metric-icon is-violet">
              <Disc3 size={17} />
            </span>
            <div>
              <small>Rollos identificados</small>
              <strong>
                <RollLiveMetric value={scopedRolls.length} format="integer" />
              </strong>
              <span>En todas las ubicaciones</span>
            </div>
          </article>

          <article className="vc-glass-blur">
            <span className="roll-book__metric-icon is-teal">
              <Warehouse size={17} />
            </span>
            <div>
              <small>En bodega</small>
              <strong>
                <RollLiveMetric
                  value={scopedRolls.filter((roll) => roll.roll_state === 'bodega').length}
                  format="integer"
                />
              </strong>
              <span>
                <RollLiveMetric value={warehouseMeters} decimals={2} suffix=" m disponibles" />
              </span>
            </div>
          </article>

          <article className="vc-glass-blur">
            <span className="roll-book__metric-icon is-blue">
              <Activity size={17} />
            </span>
            <div>
              <small>En máquinas</small>
              <strong>
                <RollLiveMetric
                  value={
                    scopedRolls.filter(
                      (roll) =>
                        roll.roll_state === 'machine' &&
                        roll.status !== 'agotado' &&
                        computeRollMetrics(roll).remainingM > 0
                    ).length
                  }
                  format="integer"
                />
              </strong>
              <span>Asignados a producción</span>
            </div>
          </article>

          <article className={`vc-glass-blur ${lowRolls.length + exhaustedCount > 0 ? 'is-attention' : ''}`}>
            <span className="roll-book__metric-icon is-amber">
              <AlertTriangle size={17} />
            </span>
            <div>
              <small>Necesitan atención</small>
              <strong>
                <RollLiveMetric value={lowRolls.length + exhaustedCount} format="integer" />
              </strong>
              <span>
                {lowRolls.length} bajo {LOW_ROLL_PERCENT}% · {exhaustedCount} agotados
              </span>
            </div>
          </article>
        </section>

        {estimatedCount > 0 && (
          <aside className="roll-book__estimate-notice" aria-label="Saldos estimados pendientes de medición">
            <span className="roll-book__estimate-icon">
              <Ruler size={17} />
            </span>
            <div>
              <strong>
                {estimatedCount} {estimatedCount === 1 ? 'saldo estimado' : 'saldos estimados'} por confirmar
              </strong>
              <p>
                El ajuste rápido o consumo POS calcula el restante. Confirma la medida física para certificar el metraje real.
              </p>
            </div>
            <button type="button" onClick={() => setStateFilter('estimado')}>
              Revisar saldos <span aria-hidden="true">→</span>
            </button>
          </aside>
        )}

        {realtimeState !== 'live' && (
          <p className="roll-book__sync-note">
            <Clock3 size={14} />{' '}
            {lastUpdatedAt
              ? `Última consulta ${new Date(lastUpdatedAt).toLocaleTimeString('es-EC', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}.`
              : 'La conexión en vivo aún no está disponible.'}{' '}
            La pantalla se actualiza al recargar.
          </p>
        )}

        {loadError && (
          <div className="roll-book__error" role="alert">
            <CircleHelp size={17} />
            <span>No se pudieron actualizar los datos. Se conserva la última lectura disponible.</span>
            <button type="button" onClick={() => void loadRolls()} disabled={loading}>
              Reintentar
            </button>
          </div>
        )}

        <RollPresetsEditor
          presets={rollPresets}
          canEdit={canReceive}
          onSave={handleSavePreset}
          onDelete={handleDeletePreset}
        />

        {/* MONITOR EN VIVO + SPLIT STAGE CON INSPECTOR */}
        <section className="roll-book__inventory" aria-labelledby="roll-book-list-title">
          <div className="roll-book__section-heading roll-book__section-heading--list">
            <div>
              <h2 id="roll-book-list-title">
                Rollos por ubicación <small>{visibleRolls.length}</small>
              </h2>
            </div>

            <div className="roll-book__filters">
              <label className="roll-book__search">
                <Search size={16} />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Buscar material, lote, máquina o nota"
                  aria-label="Buscar rollos"
                />
                {search && (
                  <button type="button" aria-label="Limpiar búsqueda" onClick={() => setSearch('')}>
                    <X size={14} />
                  </button>
                )}
              </label>
            </div>
          </div>

          <details className="roll-book__disclosure roll-book__filter-details">
            <summary>Filtros de ubicación y material</summary>
            <div className="roll-book__filters">
              <select
                value={machineFilter}
                onChange={(event) => setMachineFilter(event.target.value)}
                aria-label="Filtrar por máquina"
              >
                <option value="all">Todas las máquinas</option>
                {machines.map((machine) => (
                  <option key={machine} value={machine}>
                    {machine}
                  </option>
                ))}
              </select>

              <select
                value={locationFilter}
                onChange={(event) => setLocationFilter(event.target.value)}
                aria-label="Filtrar por ubicación de bodega"
              >
                <option value="all">Todas las ubicaciones</option>
                {locations.map((location) => (
                  <option key={location} value={location}>
                    {location}
                  </option>
                ))}
              </select>
            </div>
            {/* Filtros por Familia de Material */}
            <div className="roll-book__family-filters" role="group" aria-label="Filtrar por familia de material">
              {(
                [
                  ['todos', 'Todas las familias'],
                  ['lona', 'Lonas'],
                  ['vinil', 'Viniles'],
                  ['papel', 'Papel'],
                  ['otro', 'Otros'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={familyFilter === key ? 'is-active' : ''}
                  aria-pressed={familyFilter === key}
                  onClick={() => setFamilyFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </details>

          {/* Filtros por Estado */}
          <div className="roll-book__state-filters" role="group" aria-label="Filtrar rollos por estado">
            {(
              [
                ['activos', 'Activos', scopedRolls.length - exhaustedCount],
                ['todos', 'Todos', scopedRolls.length],
                ['machine', 'En máquina', scopedRolls.filter((r) => r.roll_state === 'machine' && r.status !== 'agotado' && computeRollMetrics(r).remainingM > 0).length],
                ['bodega', 'En bodega', scopedRolls.filter((r) => r.roll_state === 'bodega').length],
                ['estimado', 'Por confirmar', estimatedCount],
                ['bajo', 'Bajo mínimo', lowRolls.length],
                ['agotado', 'Agotados', exhaustedCount],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                className={stateFilter === key ? 'is-active' : ''}
                aria-pressed={stateFilter === key}
                onClick={() => setStateFilter(key)}
              >
                {label} <b>{count}</b>
              </button>
            ))}
          </div>

          {loading && rolls.length === 0 ? (
            <div className="roll-book__empty">
              <LoaderCircle className="roll-book__spin" size={20} /> Cargando rollos en vivo…
            </div>
          ) : visibleRolls.length ? (
            <div className={`roll-book__stage ${inspectedRoll ? 'has-inspector' : ''}`}>
              <div className="roll-book__grid">
                {visibleRolls.map((roll) => {
                  const baseMetrics = computeRollMetrics(roll);
                  const displayPercent = baseMetrics.percent;
                  const displayMeters = baseMetrics.remainingM;
                  const displayAreaM2 = baseMetrics.areaM2;

                  const { tier, label: healthLabel } = resolveRollOperationalStatus({
                    status: roll.status,
                    remainingM: displayMeters,
                    percent: displayPercent,
                  });
                  const familyMeta = resolveRollFamilyMeta(roll.material_family, roll.material_name);
                  const replacements = getWarehouseReplacements(roll);
                  const isInspected = inspectedRollId === roll.id;
                  const isCatalogLinked = groupVariantIds.has(roll.variant_id);

                  return (
                    <article
                      key={roll.id}
                      className={`roll-book__card vc-glass-blur ${
                        roll.roll_state === 'machine' ? 'is-machine' : ''
                      } is-${tier} ${isInspected ? 'is-inspected' : ''}`}
                    >
                      {tier === 'critical' && (
                        <BorderBeam
                          label="Rollo por agotarse"
                          colorFrom="#ef4444"
                          colorTo="#f59e0b"
                          borderWidth={1.5}
                          duration={5.5}
                        />
                      )}

                      {/* Top Status & Placement */}
                      <div className="roll-book__card-top">
                        <span className={`roll-book__location ${roll.roll_state}`}>
                          <span className="roll-book__location-pulse" aria-hidden="true" />
                          {roll.roll_state === 'machine'
                            ? (roll.machine_name === PRINTING_AREA_LABEL
                              ? PRINTING_AREA_LABEL
                              : `En máquina: ${roll.machine_name || 'Plotter'}`)
                            : `En bodega · ${roll.location_code}`}
                        </span>

                        <div className="roll-book__status-group">
                          {!isCatalogLinked && (
                            <span
                              className="roll-book__unlinked-badge"
                              title="Variante fuera del grupo principal de rollos"
                            >
                              Sin grupo
                            </span>
                          )}
                          <span className={`roll-book__status is-tier-${tier}`}>{healthLabel}</span>
                        </div>
                      </div>

                      {/* Title: BIG standard measure + SMALL real/printable spec */}
                      {(() => {
                        const spec = formatRollDisplaySpec(roll, rollPresets);
                        return (
                          <div className="roll-book__card-title-row">
                            <h3 className="roll-book__headline" title={spec.headline}>{spec.headline}</h3>
                            <p className="roll-book__spec-subline">{spec.subline}</p>
                            <p className="roll-book__variant">
                              {branchName(roll.branch_id)} · {roll.location_code}
                              {roll.roll_tag ? ` · Lote: ${roll.roll_tag}` : ' · Sin lote'}
                            </p>
                          </div>
                        );
                      })()}

                      {/* Live Visual Spool + Animated Metrics */}
                      <div className="roll-book__visual-hero">
                        <RollSpoolPreview
                          materialName={roll.material_name}
                          materialFamily={familyMeta.id}
                          remainingM={displayMeters}
                          standardLengthM={baseMetrics.nominalM}
                          percent={displayPercent}
                          widthCm={baseMetrics.widthCm}
                          isActiveOnMachine={roll.roll_state === 'machine'}
                          status={displayMeters <= 0 ? 'agotado' : roll.status}
                          size="compact"
                          showWidthBar
                        />

                        <div className="roll-book__visual-metrics">
                          <div className="roll-book__primary-readout">
                            {displayPercent !== null ? (
                              <strong className="roll-book__pct-hero">
                                <RollLiveMetric
                                  value={displayPercent}
                                  decimals={1}
                                  suffix="%"
                                  willChange
                                />
                              </strong>
                            ) : (
                              <strong className="roll-book__pct-hero">
                                <RollLiveMetric value={displayMeters} decimals={2} suffix=" m" willChange />
                              </strong>
                            )}
                            {displayPercent !== null && (
                              <span className="roll-book__meters-hero">
                                <RollLiveMetric value={displayMeters} decimals={2} suffix=" m" willChange />
                              </span>
                            )}
                          </div>

                          <div className="roll-book__sub-metrics">
                            <span>
                              {baseMetrics.nominalM
                                ? `de ${formatNumber(baseMetrics.nominalM, 0)} m nominal`
                                : 'Sin largo nominal'}
                            </span>
                            {displayAreaM2 !== null && (
                              <span>
                                · <RollLiveMetric value={displayAreaM2} decimals={2} suffix=" m²" />
                              </span>
                            )}
                          </div>

                          <div className="roll-book__confidence-row">
                            <span
                              className={`roll-book__confidence${roll.remaining_is_estimate ? ' is-estimate' : ''}`}
                            >
                              {roll.remaining_is_estimate ? 'Saldo estimado' : 'Saldo medido'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Visible Configuration Summary Chips */}
                      <div className="roll-book__spec-strip" aria-label="Configuración resumida del rollo">
                        <span className="roll-book__spec-chip">
                          Ancho: {baseMetrics.widthCm ? `${formatNumber(baseMetrics.widthCm)} cm` : 'Estándar'}
                        </span>
                        <span className="roll-book__spec-chip">Familia: {familyMeta.label}</span>
                        {roll.notes && (
                          <span className="roll-book__spec-chip" title={roll.notes}>
                            Nota: {roll.notes.length > 26 ? `${roll.notes.slice(0, 26)}…` : roll.notes}
                          </span>
                        )}
                      </div>

                      <div className="roll-book__card-meta">
                        <span>
                          <Clock3 size={12} />{' '}
                          {roll.last_measured_at
                            ? new Date(roll.last_measured_at).toLocaleString('es-EC', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })
                            : 'sin fecha'}
                        </span>
                        {roll.operator_name && <span>Por {roll.operator_name}</span>}
                      </div>

                      {/* Direct inline percentage slider + 1-click print dispatch */}
                      {canEditBranch(roll.branch_id) && baseMetrics.nominalM && baseMetrics.nominalM > 0 && (() => {
                        const savedPct = displayPercent !== null ? Math.round(displayPercent) : 0;
                        const draftPct = draftPercentByRoll[roll.id] ?? savedPct;
                        const isDirty = Math.abs(draftPct - savedPct) >= 1;
                        const draftMeters = computeMetersForPercent(baseMetrics.nominalM, draftPct) ?? 0;
                        const compatibleMachines = getCompatibleMachinesForRoll(baseMetrics.widthCm, availableMachineNames);
                        return (
                          <div className="roll-inline-controls" aria-label={`Control rápido de ${roll.material_name}`}>
                            <div className="roll-inline-slider-head">
                              <label htmlFor={`roll-slider-${roll.id}`}>Restante del rollo</label>
                              <strong className="tabular-num">{draftPct}% · {formatNumber(draftMeters, 1)} m</strong>
                            </div>
                            <input
                              id={`roll-slider-${roll.id}`}
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={draftPct}
                              disabled={Boolean(busy)}
                              className="roll-inline-slider"
                              onChange={(event) => {
                                const nextVal = Number(event.target.value);
                                setDraftPercentByRoll((current) => ({ ...current, [roll.id]: nextVal }));
                              }}
                            />
                            <div className="roll-inline-pct-row">
                              <div className="roll-inline-pct-chips" role="group" aria-label="Porcentajes rápidos">
                                {[100, 75, 50, 25, 10, 0].map((pct) => (
                                  <button
                                    key={pct}
                                    type="button"
                                    disabled={Boolean(busy)}
                                    className={`roll-inline-pct-chip${draftPct === pct ? ' is-active' : ''}`}
                                    onClick={() => setDraftPercentByRoll((current) => ({ ...current, [roll.id]: pct }))}
                                  >
                                    {pct}%
                                  </button>
                                ))}
                              </div>
                              {isDirty && (
                                <button
                                  type="button"
                                  className="roll-book__inspect-btn is-primary"
                                  disabled={Boolean(busy)}
                                  onClick={() => void applyQuickPercent(roll, draftPct)}
                                >
                                  Guardar {draftPct}%
                                </button>
                              )}
                            </div>
                            <div className="roll-inline-dispatch">
                              {roll.roll_state === 'bodega' ? (
                                <button
                                  type="button"
                                  className="roll-book__inspect-btn is-primary roll-dispatch-btn"
                                  disabled={Boolean(busy) || tier === 'exhausted'}
                                  onClick={() => void quickMoveRoll(roll, 'machine', PRINTING_AREA_LABEL)}
                                >
                                  Enviar a Impresión
                                </button>
                              ) : (
                                <>
                                  <select
                                    className="roll-machine-select"
                                    aria-label={`Máquina asignada para ${roll.material_name}`}
                                    disabled={Boolean(busy)}
                                    value={roll.machine_name || PRINTING_AREA_LABEL}
                                    onChange={(event) => void quickMoveRoll(roll, 'machine', event.target.value)}
                                  >
                                    <option value={PRINTING_AREA_LABEL}>Área de Impresión (sin montar)</option>
                                    {compatibleMachines.map((machine) => (
                                      <option key={machine} value={machine}>{machine}</option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="roll-book__inspect-btn"
                                    disabled={Boolean(busy)}
                                    onClick={() => void quickMoveRoll(roll, 'bodega')}
                                  >
                                    <Warehouse size={14} aria-hidden="true" /> Devolver a bodega
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      <div className="roll-book__card-actions-foot">
                        {canEditBranch(roll.branch_id) && (
                          <>
                            <button
                              type="button"
                              className="roll-book__inspect-btn is-primary"
                              disabled={Boolean(busy)}
                              onClick={() => openInspector(roll, 'calibrate')}
                            >
                              <Ruler size={15} aria-hidden="true" /> Medir saldo
                            </button>
                            <button
                              type="button"
                              className="roll-book__inspect-btn"
                              disabled={Boolean(busy)}
                              onClick={() => openInspector(roll, 'config')}
                            >
                              <Settings2 size={15} aria-hidden="true" /> Editar
                            </button>
                            {roll.roll_state === 'machine' && (
                              <button
                                type="button"
                                className="roll-book__inspect-btn"
                                disabled={Boolean(busy)}
                                onClick={() => void quickMoveRoll(roll, 'bodega')}
                              >
                                <Warehouse size={15} aria-hidden="true" /> Desmontar
                              </button>
                            )}
                            {roll.roll_state === 'bodega' && tier !== 'exhausted' && availableMachineNames.length === 1 && (
                              <button
                                type="button"
                                className="roll-book__inspect-btn"
                                disabled={Boolean(busy)}
                                onClick={() => void quickMoveRoll(roll, 'machine', availableMachineNames[0])}
                              >
                                <ArrowDownToLine size={15} aria-hidden="true" /> Montar en {availableMachineNames[0]}
                              </button>
                            )}
                          </>
                        )}
                        <button
                          type="button"
                          className="roll-book__inspect-btn"
                          onClick={() => openInspector(roll, 'traceability')}
                        >
                          <Clock3 size={15} aria-hidden="true" /> Historial
                        </button>
                      </div>
                      {canEditBranch(roll.branch_id) && (tier !== 'exhausted' || replacements.length > 0 && roll.roll_state === 'machine') && (
                        <details className="roll-book__disclosure roll-book__card-more">
                          <summary>Más acciones</summary>
                          {/* Direct inline percentage slider + 1-click print dispatch */}
                      {canEditBranch(roll.branch_id) && baseMetrics.nominalM && baseMetrics.nominalM > 0 && (() => {
                        const savedPct = displayPercent !== null ? Math.round(displayPercent) : 0;
                        const draftPct = draftPercentByRoll[roll.id] ?? savedPct;
                        const isDirty = Math.abs(draftPct - savedPct) >= 1;
                        const draftMeters = computeMetersForPercent(baseMetrics.nominalM, draftPct) ?? 0;
                        const compatibleMachines = getCompatibleMachinesForRoll(baseMetrics.widthCm, availableMachineNames);
                        return (
                          <div className="roll-inline-controls" aria-label={`Control rápido de ${roll.material_name}`}>
                            <div className="roll-inline-slider-head">
                              <label htmlFor={`roll-slider-${roll.id}`}>Restante del rollo</label>
                              <strong className="tabular-num">{draftPct}% · {formatNumber(draftMeters, 1)} m</strong>
                            </div>
                            <input
                              id={`roll-slider-${roll.id}`}
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={draftPct}
                              disabled={Boolean(busy)}
                              className="roll-inline-slider"
                              onChange={(event) => {
                                const nextVal = Number(event.target.value);
                                setDraftPercentByRoll((current) => ({ ...current, [roll.id]: nextVal }));
                              }}
                            />
                            <div className="roll-inline-pct-row">
                              <div className="roll-inline-pct-chips" role="group" aria-label="Porcentajes rápidos">
                                {[100, 75, 50, 25, 10, 0].map((pct) => (
                                  <button
                                    key={pct}
                                    type="button"
                                    disabled={Boolean(busy)}
                                    className={`roll-inline-pct-chip${draftPct === pct ? ' is-active' : ''}`}
                                    onClick={() => setDraftPercentByRoll((current) => ({ ...current, [roll.id]: pct }))}
                                  >
                                    {pct}%
                                  </button>
                                ))}
                              </div>
                              {isDirty && (
                                <button
                                  type="button"
                                  className="roll-book__inspect-btn is-primary"
                                  disabled={Boolean(busy)}
                                  onClick={() => void applyQuickPercent(roll, draftPct)}
                                >
                                  Guardar {draftPct}%
                                </button>
                              )}
                            </div>
                            <div className="roll-inline-dispatch">
                              {roll.roll_state === 'bodega' ? (
                                <button
                                  type="button"
                                  className="roll-book__inspect-btn is-primary roll-dispatch-btn"
                                  disabled={Boolean(busy) || tier === 'exhausted'}
                                  onClick={() => void quickMoveRoll(roll, 'machine', PRINTING_AREA_LABEL)}
                                >
                                  Enviar a Impresión
                                </button>
                              ) : (
                                <>
                                  <select
                                    className="roll-machine-select"
                                    aria-label={`Máquina asignada para ${roll.material_name}`}
                                    disabled={Boolean(busy)}
                                    value={roll.machine_name || PRINTING_AREA_LABEL}
                                    onChange={(event) => void quickMoveRoll(roll, 'machine', event.target.value)}
                                  >
                                    <option value={PRINTING_AREA_LABEL}>Área de Impresión (sin montar)</option>
                                    {compatibleMachines.map((machine) => (
                                      <option key={machine} value={machine}>{machine}</option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="roll-book__inspect-btn"
                                    disabled={Boolean(busy)}
                                    onClick={() => void quickMoveRoll(roll, 'bodega')}
                                  >
                                    <Warehouse size={14} aria-hidden="true" /> Devolver a bodega
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      <div className="roll-book__card-actions-foot">
                            {tier !== 'exhausted' && (
                              <button
                                type="button"
                                className="roll-book__inspect-btn"
                                disabled={Boolean(busy)}
                                onClick={() => openInspector(roll, 'calibrate', true)}
                              >
                                Marcar agotado
                              </button>
                            )}
                            {roll.roll_state === 'machine' && replacements.length > 0 && (
                              <button
                                type="button"
                                className="roll-book__inspect-btn"
                                disabled={Boolean(busy)}
                                onClick={() => openInspector(roll, 'traceability')}
                              >
                                <ArrowRightLeft size={15} aria-hidden="true" /> Intercambiar ({replacements.length})
                              </button>
                            )}
                          </div>
                        </details>
                      )}
                    </article>
                  );
                })}
              </div>

              {/* Dedicated Inspector Panel (Sticky Desktop / Sheet Tablet / Vaul Mobile) */}
              <RollInspectorPanel
                roll={inspectedRoll}
                measureAsExhausted={markExhausted}
                open={Boolean(inspectedRoll)}
                activeTab={inspectorTab}
                onTabChange={setInspectorTab}
                onClose={() => setInspectedRollId(null)}
                canEdit={Boolean(inspectedRoll && canEditBranch(inspectedRoll.branch_id))}
                busy={Boolean(busy)}
                isCatalogLinked={Boolean(inspectedRoll && groupVariantIds.has(inspectedRoll.variant_id))}
                branchName={inspectedRoll ? branchName(inspectedRoll.branch_id) : 'Sucursal'}
                availableMachines={availableMachineNames}
                locations={inspectedRoll ? locationsByBranch[inspectedRoll.branch_id] || [] : []}
                warehouseReplacements={inspectedRoll ? getWarehouseReplacements(inspectedRoll) : []}
                onQuickPercent={applyQuickPercent}
                onQuickMeterStep={applyQuickMeterStep}
                onSaveMeasurement={saveExactMeasurement}
                onMoveRoll={quickMoveRoll}
                onSaveConfig={saveRollConfig}
                onReplaceRoll={replaceRoll}
                historyRows={historyRows}
                historyLoading={historyLoading}
                historyError={historyError}
                onReloadHistory={loadHistory}
                onAutoGenerateTag={generateTagForMaterial}
              />
            </div>
          ) : scopedRolls.length > 0 ? (
            <div className="roll-book__empty">
              <Search size={21} />
              <b>{stateFilter === 'activos' && exhaustedCount === scopedRolls.length ? 'No hay rollos activos' : 'No hay rollos que coincidan'}</b>
              <span>Ajusta la búsqueda o los filtros para ver los rollos de esta sucursal.</span>
              <button
                type="button"
                className="roll-book__clear-filters"
                onClick={() => {
                  setSearch('');
                  setFamilyFilter('todos');
                  setStateFilter('todos');
                  setMachineFilter('all');
                  setLocationFilter('all');
                }}
              >
                Limpiar filtros
              </button>
            </div>
          ) : (
            <div className="roll-book__empty">
              <ArrowDownToLine size={21} />
              <b>Aún no hay rollos identificados</b>
              <span>Registra cada unidad física con su metraje real o estimado para comenzar el control.</span>
              {canReceive && (
                <button
                  type="button"
                  className="roll-book__clear-filters"
                  onClick={() => setShowReceive(true)}
                >
                  <Plus size={14} /> Recibir primer rollo
                </button>
              )}
            </div>
          )}
        </section>
      </main>
    </MotionConfig>
  );
}

export default InventoryRollBook;

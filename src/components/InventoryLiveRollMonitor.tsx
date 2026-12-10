import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Disc,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Warehouse,
  Zap,
} from 'lucide-react';
import { supabase } from '../lib/supabaseClient';
import {
  computeMetersForPercent,
  computeRollMetrics,
  normalizeRollTag,
  resolveRollOperationalStatus,
} from '../lib/inventoryRollHelpers.mjs';
import './inventory-live-roll-monitor.css';

export type ActiveRoll = {
  id: string;
  organization_id: string;
  branch_id: string;
  variant_id: string;
  location_code: string;
  machine_name: string;
  material_name: string;
  material_family: 'lona' | 'vinil' | 'papel' | 'otro';
  roll_tag: string;
  standard_length_m: number | null;
  nominal_width_cm?: number | null;
  remaining_m?: number | null;
  remaining_percent: number | null;
  remaining_is_estimate?: boolean;
  roll_state: 'bodega' | 'machine';
  status: 'en_uso' | 'en_espera' | 'agotado' | 'en_bodega';
  operator_name: string;
  notes: string;
  last_measured_at: string;
  created_at: string;
  updated_at: string;
};

export type WarehouseRollOption = {
  variantId: string;
  name: string;
  variant: string;
  sku: string;
  quantity: number;
  unit: string;
  category: string;
  branch: string;
  raw?: any;
};

type InventoryLiveRollMonitorProps = {
  organizationId: string;
  branches: Array<{ id: string; name: string }>;
  canEdit: boolean;
  onNotice?: (msg: string) => void;
  operatorDefaultName?: string;
  inventoryItems?: any[];
  onRefreshInventory?: () => Promise<void> | void;
  availableMachines?: string[];
};

export function InventoryLiveRollMonitor({
  organizationId,
  branches,
  canEdit,
  onNotice,
  operatorDefaultName = '',
  inventoryItems = [],
  onRefreshInventory,
  availableMachines = [
    'Plotter Gran Formato 3.20m',
    'Plotter Impresión y Corte',
    'Plotter Roland 1.60m',
    'Plotter Sublimación / Calandra',
  ],
}: InventoryLiveRollMonitorProps) {
  const [rolls, setRolls] = useState<ActiveRoll[]>([]);
  const [loading, setLoading] = useState(true);
  const [familyFilter, setFamilyFilter] = useState<string>('todos');
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const operationLockRef = useRef(false);
  const [replaceTarget, setReplaceTarget] = useState<ActiveRoll | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedWarehouseRollId, setSelectedWarehouseRollId] = useState('');

  const [newRollForm, setNewRollForm] = useState({
    machineName: availableMachines[0] || 'Plotter Gran Formato 3.20m',
    customMachineName: '',
    operatorName: operatorDefaultName || '',
  });

  const beginOperation = (id: string) => {
    if (operationLockRef.current) return false;
    operationLockRef.current = true;
    setUpdatingId(id);
    return true;
  };
  const endOperation = () => {
    operationLockRef.current = false;
    setUpdatingId(null);
  };

  // Opciones de materiales tipo rollo desde el inventario real de bodega
  const rollInventoryOptions = useMemo<WarehouseRollOption[]>(() => {
    if (!inventoryItems || !Array.isArray(inventoryItems)) return [];
    return inventoryItems
      .filter((item) => {
        if (item.archived) return false;
        const text = `${item.name || ''} ${item.category || ''} ${item.itemType || ''} ${(item.tags || []).join(' ')}`.toLowerCase();
        const unit = String(item.unit || '').toLowerCase();
        return (
          text.includes('lona') ||
          text.includes('vinil') ||
          text.includes('papel') ||
          text.includes('banner') ||
          text.includes('sublimaci') ||
          text.includes('microperforado') ||
          text.includes('canvas') ||
          unit.includes('metro') ||
          unit.includes('rollo') ||
          unit.includes('bobina')
        );
      })
      .map((item) => ({
        variantId: item.variantId || item.id,
        name: item.name,
        variant: item.variant || '',
        sku: item.sku || item.variantSku || '',
        quantity: Number(item.quantity ?? 0),
        unit: item.unit || 'rollo',
        category: item.category || 'Rollos',
        branch: item.branch || '',
        raw: item,
      }));
  }, [inventoryItems]);

  // Encontrar stock de bodega correspondiente al rollo
  const getLinkedWarehouseRoll = (variantId?: string | null, materialName?: string): WarehouseRollOption | null => {
    if (variantId) {
      const match = rollInventoryOptions.find((opt) => opt.variantId === variantId);
      if (match) return match;
    }
    if (materialName) {
      const clean = materialName.toLowerCase().trim();
      const match = rollInventoryOptions.find((opt) => {
        const optName = opt.name.toLowerCase();
        return optName.includes(clean) || clean.includes(optName);
      });
      if (match) return match;
    }
    return null;
  };

  const loadRolls = async () => {
    if (!supabase) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('inventory_active_rolls')
        .select('*')
        .eq('organization_id', organizationId)
        .order('remaining_percent', { ascending: true });

      if (error) {
        console.error('Error cargando rollos en vivo:', error);
      } else if (data) {
        setRolls(data as ActiveRoll[]);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRolls();
  }, [organizationId]);

  const machineRolls = useMemo(() => rolls.filter((roll) => roll.roll_state === 'machine'), [rolls]);
  const warehouseRolls = useMemo(
    () =>
      rolls
        .filter((roll) => roll.roll_state === 'bodega' && roll.status === 'en_bodega' && computeRollMetrics(roll).remainingM > 0)
        .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || a.id.localeCompare(b.id)),
    [rolls]
  );

  const updatePercent = async (roll: ActiveRoll, newPercent: number) => {
    if (!canEdit || !supabase || !beginOperation(roll.id)) return;
    const clamped = Math.max(0, Math.min(100, Math.round(newPercent)));
    try {
      const { error } = await supabase.rpc('update_inventory_roll_remaining', {
        p_roll_id: roll.id,
        p_remaining_m: null,
        p_remaining_percent: clamped,
        p_reason: `Ajuste rápido en vivo: ${clamped}%`,
        p_operator: operatorDefaultName || roll.operator_name || 'Operario de taller',
        p_work_reference: '',
      });
      if (error) throw error;
      const remainingM = computeMetersForPercent(roll.standard_length_m, clamped);
      await Promise.resolve(onRefreshInventory?.()).catch(() => undefined);

      setRolls((prev) =>
        prev.map((r) =>
          r.id === roll.id
            ? {
                ...r,
                remaining_percent: clamped,
                remaining_m: remainingM,
                remaining_is_estimate: true,
                status: clamped === 0 ? 'agotado' : 'en_uso',
                last_measured_at: new Date().toISOString(),
              }
            : r
        )
      );
      onNotice?.(`Rollo “${roll.material_name}” actualizado al ${clamped}%.`);
    } catch (err: any) {
      onNotice?.(`Fallo al guardar: ${err.message}`);
    } finally {
      endOperation();
    }
  };

  const handleReplaceRoll = async () => {
    if (!replaceTarget || !supabase || !beginOperation(replaceTarget.id)) return;
    try {
      const incomingRoll = warehouseRolls.find(
        (roll) => roll.branch_id === replaceTarget.branch_id && roll.variant_id === replaceTarget.variant_id
      );
      if (!incomingRoll) {
        onNotice?.('No hay un rollo recibido de la misma variante en bodega para reemplazar.');
        return;
      }
      const incomingTag = normalizeRollTag(incomingRoll.roll_tag);
      const duplicateTag = incomingTag
        ? rolls.find(
            (roll) =>
              roll.id !== incomingRoll.id &&
              roll.status !== 'agotado' &&
              roll.branch_id === incomingRoll.branch_id &&
              normalizeRollTag(roll.roll_tag) === incomingTag
          )
        : null;
      if (duplicateTag) {
        onNotice?.(`No se puede reemplazar: el lote “${incomingRoll.roll_tag}” también aparece activo en “${duplicateTag.material_name}”.`);
        return;
      }
      const { error } = await supabase.rpc('replace_active_roll', {
        p_roll_id: replaceTarget.id,
        p_consume_warehouse_roll: false,
        p_new_tag: '',
        p_operator: operatorDefaultName || 'Operario de taller',
        p_notes: 'Intercambio físico de rollos registrado en el libro',
      });
      if (error) throw error;
      await loadRolls();
      onNotice?.(`Intercambio registrado: ${replaceTarget.material_name} volvió a bodega y el rollo recibido quedó montado en la misma máquina.`);
      setReplaceTarget(null);
    } catch (err: any) {
      onNotice?.(`Error: ${err.message}`);
    } finally {
      endOperation();
    }
  };

  const handleUnmountRoll = async (roll: ActiveRoll) => {
    if (!canEdit || !supabase) return;
    if (
      !window.confirm(
        `¿Desmontar el rollo “${roll.material_name}” de ${roll.machine_name}? Podrás volver a montarlo cuando se requiera.`
      )
    )
      return;
    if (!beginOperation(roll.id)) return;
    try {
      const { error } = await supabase.rpc('move_inventory_roll', {
        p_roll_id: roll.id,
        p_destination: 'bodega',
        p_machine_name: '',
        p_reason: `Desmontado de ${roll.machine_name || 'máquina'} desde el monitor en vivo`,
        p_operator: operatorDefaultName || roll.operator_name || 'Taller',
        p_work_reference: '',
      });
      if (error) throw error;
      await loadRolls();
      onNotice?.(`Rollo “${roll.material_name}” devuelto a bodega con trazabilidad.`);
    } catch (err: any) {
      onNotice?.(`Error: ${err.message}`);
    } finally {
      endOperation();
    }
  };

  const handleMountRoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !supabase || operationLockRef.current) return;
    const warehouseRoll = warehouseRolls.find((roll) => roll.id === selectedWarehouseRollId);
    if (!warehouseRoll) {
      onNotice?.('Selecciona un rollo recibido y disponible en bodega.');
      return;
    }

    const targetMachine =
      newRollForm.machineName === '__custom__'
        ? newRollForm.customMachineName.trim()
        : newRollForm.machineName.trim();

    if (!targetMachine) {
      onNotice?.('Por favor indica la máquina o puesto de taller.');
      return;
    }

    const selectedTag = normalizeRollTag(warehouseRoll.roll_tag);
    const duplicateTag = selectedTag
      ? rolls.find(
          (roll) =>
            roll.id !== warehouseRoll.id &&
            roll.status !== 'agotado' &&
            roll.branch_id === warehouseRoll.branch_id &&
            normalizeRollTag(roll.roll_tag) === selectedTag
        )
      : null;
    if (duplicateTag) {
      onNotice?.(`No se puede montar: el lote “${warehouseRoll.roll_tag}” también aparece activo en “${duplicateTag.material_name}”.`);
      return;
    }
    if (!beginOperation(warehouseRoll.id)) return;

    try {
      const { error } = await supabase.rpc('move_inventory_roll', {
        p_roll_id: warehouseRoll.id,
        p_destination: 'machine',
        p_machine_name: targetMachine,
        p_reason: `Carga en ${targetMachine} desde el monitor en vivo`,
        p_operator: newRollForm.operatorName.trim() || operatorDefaultName || 'Taller',
        p_work_reference: '',
      });
      if (error) throw error;
      await loadRolls();
      setShowAddModal(false);
      setSelectedWarehouseRollId('');
      onNotice?.(`Rollo “${warehouseRoll.material_name}” (${warehouseRoll.roll_tag || 'sin lote'}) montado en “${targetMachine}” con trazabilidad.`);
    } catch (err: any) {
      onNotice?.(`Error: ${err.message}`);
    } finally {
      endOperation();
    }
  };

  const filteredRolls = useMemo(() => {
    return machineRolls.filter((r) => {
      const metrics = computeRollMetrics(r);
      const health = resolveRollOperationalStatus({ status: r.status, remainingM: metrics.remainingM, percent: metrics.percent });
      if (familyFilter === 'peligro' && health.tier !== 'critical' && health.tier !== 'exhausted') return false;
      if (familyFilter !== 'todos' && familyFilter !== 'peligro' && r.material_family !== familyFilter)
        return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchesName = r.material_name.toLowerCase().includes(q);
        const matchesMachine = r.machine_name.toLowerCase().includes(q);
        const matchesTag = r.roll_tag.toLowerCase().includes(q);
        if (!matchesName && !matchesMachine && !matchesTag) return false;
      }
      return true;
    });
  }, [machineRolls, familyFilter, search]);

  const criticalCount = useMemo(
    () =>
      machineRolls.filter((roll) => {
        const metrics = computeRollMetrics(roll);
        const tier = resolveRollOperationalStatus({ status: roll.status, remainingM: metrics.remainingM, percent: metrics.percent }).tier;
        return tier === 'critical' || tier === 'exhausted';
      }).length,
    [machineRolls]
  );

  return (
    <div className="vc-live-rolls-container">
      {/* Cabecera y Resumen */}
      <div className="vc-live-rolls-header">
        <div className="vc-live-rolls-title-block">
          <div className="vc-live-badge-live">
            <span className="vc-pulse-dot" /> EN VIVO EN MÁQUINA
          </div>
          <h2>Control Diario de Rollos y Bobinas</h2>
          <p>
            Monitorea el porcentaje restante de lonas, viniles y papeles montados en cada plotter.
            Actualiza con 1 toque al terminar el trabajo o jornada. Conectado al stock físico de bodega.
          </p>
        </div>

        <div className="vc-live-rolls-actions">
          {criticalCount > 0 && (
            <div className="vc-live-alert-pill" role="alert">
              <AlertTriangle size={15} />
              <span>
                <b>{criticalCount}</b> {criticalCount === 1 ? 'rollo crítico o terminado' : 'rollos críticos o terminados'}
              </span>
            </div>
          )}
          <button
            type="button"
            className="button button-outline"
            onClick={loadRolls}
            disabled={loading}
            title="Refrescar datos en vivo"
          >
            <RefreshCw size={14} className={loading ? 'vc-spin' : ''} /> Refrescar
          </button>
          {canEdit && (
            <button
              type="button"
              className="button button-dark"
              onClick={() => {
                setSelectedWarehouseRollId('');
                setNewRollForm({
                  machineName: availableMachines[0] || 'Plotter Gran Formato 3.20m',
                  customMachineName: '',
                  operatorName: operatorDefaultName || '',
                });
                setShowAddModal(true);
              }}
              disabled={loading || warehouseRolls.length === 0}
              title={warehouseRolls.length ? 'Montar un rollo ya recibido en bodega' : 'Primero recibe un rollo en el Libro de Rollos'}
            >
              <Plus size={15} /> Montar rollo recibido
            </button>
          )}
        </div>
      </div>

      {/* Barra de Filtros */}
      <div className="vc-live-rolls-filters">
        <div className="vc-live-filter-chips" role="group" aria-label="Filtrar por familia de material">
          <button
            type="button"
            className={familyFilter === 'todos' ? 'is-active' : ''}
            onClick={() => setFamilyFilter('todos')}
          >
            Todos ({machineRolls.length})
          </button>
          <button
            type="button"
            className={familyFilter === 'lona' ? 'is-active' : ''}
            onClick={() => setFamilyFilter('lona')}
          >
            Lonas
          </button>
          <button
            type="button"
            className={familyFilter === 'vinil' ? 'is-active' : ''}
            onClick={() => setFamilyFilter('vinil')}
          >
            Viniles
          </button>
          <button
            type="button"
            className={familyFilter === 'papel' ? 'is-active' : ''}
            onClick={() => setFamilyFilter('papel')}
          >
            Papeles Sublimación
          </button>
          {criticalCount > 0 && (
            <button
              type="button"
              className={`chip-danger ${familyFilter === 'peligro' ? 'is-active' : ''}`}
              onClick={() => setFamilyFilter('peligro')}
            >
              ⚠️ Crítico / terminado ({criticalCount})
            </button>
          )}
        </div>

        <div className="vc-live-search-box">
          <Search size={15} />
          <input
            type="text"
            placeholder="Buscar por material, máquina o lote…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Grid de Rollos Activos */}
      {loading && rolls.length === 0 ? (
        <div className="vc-live-loading">
          <LoaderCircle size={28} className="vc-spin" />
          <p>Conectando con máquinas y rollos activos…</p>
        </div>
      ) : filteredRolls.length === 0 ? (
        <div className="vc-live-empty">
          <Disc size={36} />
          <h3>No se encontraron rollos con este filtro</h3>
          <p>Cambia el filtro o recibe primero el rollo en el Libro de Rollos para poder montarlo aquí.</p>
        </div>
      ) : (
        <div className="vc-live-rolls-grid">
          {filteredRolls.map((roll) => {
            const isBusy = updatingId === roll.id;
            const metrics = computeRollMetrics(roll);
            const { tier, label: healthLabel } = resolveRollOperationalStatus({
              status: roll.status,
              remainingM: metrics.remainingM,
              percent: metrics.percent,
            });
            const percent = metrics.percent;
            const pctClass = tier === 'exhausted' ? 'is-exhausted' : `is-${tier}`;
            const linkedWarehouse = getLinkedWarehouseRoll(roll.variant_id, roll.material_name);

            return (
              <article key={roll.id} className={`vc-roll-card ${pctClass}`}>
                {/* Cabecera de la Tarjeta */}
                <div className="vc-roll-card-head">
                  <div className="vc-roll-card-heading">
                    <span className="vc-roll-machine-badge">{roll.machine_name || 'Plotter de Taller'}</span>
                    <h3 title={roll.material_name}>{roll.material_name}</h3>
                    <div className="vc-roll-meta-line">
                      <span className="vc-roll-family-tag">{roll.material_family.toUpperCase()}</span>
                      {roll.roll_tag && <span className="vc-roll-tag">{roll.roll_tag}</span>}
                      {roll.status === 'en_espera' && (
                        <span className="vc-roll-standby-badge">EN ESPERA</span>
                      )}
                    </div>
                  </div>
                  <div className="vc-roll-status-icon">
                    <Disc size={20} className={metrics.remainingM > 0 ? 'is-spinning' : ''} />
                  </div>
                </div>

                {/* Visualizador 3D de Bobina / Cilindro */}
                <div className="vc-roll-visual-block">
                  <div className="vc-roll-cylinder" title={percent === null ? 'Porcentaje sin largo nominal' : `Nivel restante: ${percent}%`}>
                    <div
                      className="vc-roll-cylinder-fill"
                      style={{ height: `${percent ?? 0}%` }}
                    />
                    <div className="vc-roll-cylinder-core" />
                  </div>

                  <div className="vc-roll-metrics">
                    <span className={`vc-roll-health-badge is-${tier}`}>{healthLabel}</span>
                    <div className="vc-roll-pct-display">
                      <span className="vc-roll-pct-num">{percent === null ? '—' : Math.round(percent)}</span>
                      {percent !== null && <span className="vc-roll-pct-unit">%</span>}
                    </div>
                    <div className="vc-roll-meters-sub">
                      {roll.remaining_is_estimate ? '~' : ''}{metrics.remainingM.toLocaleString('es-EC', { maximumFractionDigits: 3 })} m
                      <span>{metrics.nominalM !== null ? `de ${metrics.nominalM} m` : 'sin largo nominal'}</span>
                    </div>
                    {metrics.areaM2 !== null && (
                      <div className="vc-roll-area-sub">Área restante: {metrics.areaM2.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²</div>
                    )}
                    {tier === 'critical' && (
                      <span className="vc-roll-warning-badge">Pedir nuevo rollo</span>
                    )}
                  </div>
                </div>

                {/* Bloque de Existencia en Bodega */}
                <div className="vc-roll-warehouse-block">
                  {linkedWarehouse ? (
                    <div className="vc-roll-warehouse-info" title={`SKU: ${linkedWarehouse.sku}`}>
                      <div className="vc-roll-warehouse-line">
                        <Boxes size={12} />
                        <span
                          className={`vc-roll-stock-badge ${
                            linkedWarehouse.quantity > 0 ? 'is-in-stock' : 'is-out-of-stock'
                          }`}
                        >
                          Bodega: <b>{linkedWarehouse.quantity}</b> {linkedWarehouse.unit || 'rollos'} en stock
                        </span>
                      </div>
                      {(tier === 'critical' || tier === 'exhausted') && linkedWarehouse.quantity <= 0 && (
                        <small className="vc-roll-stock-alert danger">🚨 Sin bobinas de repuesto en bodega</small>
                      )}
                      {(tier === 'critical' || tier === 'exhausted') && linkedWarehouse.quantity > 0 && (
                        <small className="vc-roll-stock-alert ok">
                          Hay {linkedWarehouse.quantity} rollos para reposición
                        </small>
                      )}
                    </div>
                  ) : (
                    <div className="vc-roll-warehouse-info">
                      <span className="vc-roll-stock-badge is-neutral">Bodega: material sin vincular</span>
                    </div>
                  )}
                </div>

                {/* Controles de Porcentaje Táctiles */}
                {canEdit && (
                  <div className="vc-roll-controls">
                    <span className="vc-control-label">Ajustar porcentaje del día:</span>
                    <div className="vc-roll-quick-buttons" role="group">
                      {[100, 75, 50, 25, 10, 0].map((val) => (
                        <button
                          key={val}
                          type="button"
                          className={Math.round(percent ?? -1) === val ? 'is-selected' : ''}
                          onClick={() => updatePercent(roll, val)}
                          disabled={isBusy}
                        >
                          {val === 0 ? '0%' : `${val}%`}
                        </button>
                      ))}
                    </div>

                    {/* Slider táctil continuo */}
                    <div className="vc-roll-slider-row">
                      <input
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        value={percent ?? 0}
                        disabled={isBusy}
                        onChange={(e) => updatePercent(roll, Number(e.target.value))}
                        aria-label={`Porcentaje restante de ${roll.material_name}`}
                      />
                    </div>
                  </div>
                )}

                {/* Pie y Acciones */}
                <div className="vc-roll-card-footer">
                  <div className="vc-roll-operator-info">
                    <small>
                      Medido:{' '}
                      {new Date(roll.last_measured_at).toLocaleTimeString('es-EC', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {roll.operator_name || 'Taller'}
                    </small>
                  </div>
                  {canEdit && (
                    <div className="vc-roll-footer-actions">
                      <button
                        type="button"
                        className="vc-roll-btn-unmount"
                        onClick={() => handleUnmountRoll(roll)}
                        disabled={isBusy}
                        title="Desmontar este rollo de la máquina"
                      >
                        Desmontar
                      </button>
                      <button
                        type="button"
                        className="vc-roll-btn-replace"
                        onClick={() => setReplaceTarget(roll)}
                        disabled={isBusy}
                      >
                        <Zap size={14} /> Montar nuevo rollo
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal de Reemplazo de Rollo */}
      {replaceTarget && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (!updatingId && event.target === event.currentTarget) setReplaceTarget(null);
          }}
        >
          <div className="vc-live-modal">
            <header>
              <Zap size={22} className="vc-modal-icon-zap" />
              <div>
                <h3>Montar Nuevo Rollo en Máquina</h3>
                <p>
                  {replaceTarget.material_name} · {replaceTarget.machine_name}
                </p>
              </div>
            </header>

            <div className="vc-live-modal-body">
              <p>
                El rollo actual vuelve a bodega y se monta el más antiguo recibido de la misma variante. Se conservan los metros y el lote originales.
              </p>
            </div>

            <footer>
              <button
                type="button"
                className="button button-outline"
                onClick={() => setReplaceTarget(null)}
                disabled={Boolean(updatingId)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="button button-dark"
                onClick={handleReplaceRoll}
                disabled={Boolean(updatingId)}
              >
                {updatingId ? 'Procesando…' : 'Confirmar intercambio'}
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Montar una recepción física existente sin volver a crear el registro */}
      {showAddModal && (
        <div
          className="vc-live-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !updatingId) setShowAddModal(false);
          }}
        >
          <form className="vc-live-modal" onSubmit={handleMountRoll}>
            <header>
              <Warehouse size={22} />
              <div>
                <h3>Montar rollo recibido</h3>
                <p>Elige un registro recibido en el Libro de Rollos. Se moverá con su saldo, lote e historial originales.</p>
              </div>
            </header>

            <div className="vc-live-modal-body vc-form-grid">
              <label className="vc-full-width">
                Rollo disponible en bodega
                <select
                  required
                  value={selectedWarehouseRollId}
                  onChange={(event) => setSelectedWarehouseRollId(event.target.value)}
                  disabled={Boolean(updatingId)}
                >
                  <option value="">Seleccionar lote recibido</option>
                  {warehouseRolls.map((roll) => {
                    const metrics = computeRollMetrics(roll);
                    return (
                      <option key={roll.id} value={roll.id}>
                        {roll.material_name} · {roll.roll_tag || 'Sin lote'} · {metrics.remainingM.toLocaleString('es-EC', { maximumFractionDigits: 3 })} m · {branches.find((branch) => branch.id === roll.branch_id)?.name || 'Sucursal'}
                      </option>
                    );
                  })}
                </select>
              </label>

              {warehouseRolls.length === 0 && (
                <p className="vc-live-empty-note vc-full-width">No hay rollos disponibles en bodega. Registra la recepción en el Libro de Rollos.</p>
              )}

              <label>
                Máquina o puesto de taller
                <select
                  value={newRollForm.machineName}
                  onChange={(event) => setNewRollForm({ ...newRollForm, machineName: event.target.value })}
                  disabled={Boolean(updatingId)}
                >
                  {availableMachines.map((machine) => (
                    <option key={machine} value={machine}>{machine}</option>
                  ))}
                  <option value="__custom__">+ Otra máquina / puesto…</option>
                </select>
              </label>

              {newRollForm.machineName === '__custom__' && (
                <label>
                  Nombre de la máquina
                  <input
                    required
                    type="text"
                    value={newRollForm.customMachineName}
                    onChange={(event) => setNewRollForm({ ...newRollForm, customMachineName: event.target.value })}
                    disabled={Boolean(updatingId)}
                  />
                </label>
              )}

              <label>
                Operario
                <input
                  value={newRollForm.operatorName}
                  onChange={(event) => setNewRollForm({ ...newRollForm, operatorName: event.target.value })}
                  disabled={Boolean(updatingId)}
                />
              </label>
            </div>

            <footer>
              <button
                type="button"
                className="button button-outline"
                onClick={() => setShowAddModal(false)}
                disabled={Boolean(updatingId)}
              >
                Cancelar
              </button>
              <button type="submit" className="button button-dark" disabled={!selectedWarehouseRollId || Boolean(updatingId)}>
                {updatingId ? 'Montando…' : 'Montar en máquina'}
              </button>
            </footer>
          </form>
        </div>
      )}
    </div>
  );
}

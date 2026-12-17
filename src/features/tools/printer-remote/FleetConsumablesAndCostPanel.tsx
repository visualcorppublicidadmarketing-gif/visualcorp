import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Boxes, DollarSign, Plus, RefreshCw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../../../lib/supabaseClient';
import {
  DEFAULT_CONSUMABLES_CATALOG,
  buildMonthlyProductionSummary,
  type ArtQueueLike,
  type ConsumableCatalogItem,
  type FleetPrintSessionLike,
} from './fleetProductionIntel';
import './fleet-production-ops.css';

interface FleetConsumablesAndCostPanelProps {
  organizationId?: string;
  branchId?: string;
  mode?: 'workshop' | 'finance';
  artRows?: ArtQueueLike[];
  onStockChange?: (stockMap: Record<string, ConsumableCatalogItem>) => void;
}

export function FleetConsumablesAndCostPanel({
  organizationId,
  branchId,
  mode = 'workshop',
  artRows: externalArtRows,
  onStockChange,
}: FleetConsumablesAndCostPanelProps) {
  const [items, setItems] = useState<ConsumableCatalogItem[]>(() =>
    DEFAULT_CONSUMABLES_CATALOG.map((c) => ({ ...c, isPersisted: false })),
  );
  const [drafts, setDrafts] = useState<Record<string, { currentQty: number; minThreshold: number; rollWidthCm: number; unitCost: number }>>({});
  const [monthlyArtRows, setMonthlyArtRows] = useState<ArtQueueLike[]>([]);
  const [printSessions, setPrintSessions] = useState<FleetPrintSessionLike[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingKey, setSavingKey] = useState('');
  const [editorExpanded, setEditorExpanded] = useState(mode === 'workshop');

  const stockMap = useMemo(() => {
    const map: Record<string, ConsumableCatalogItem> = {};
    for (const item of items) map[item.itemKey] = item;
    return map;
  }, [items]);

  useEffect(() => {
    onStockChange?.(stockMap);
  }, [stockMap, onStockChange]);

  const refreshData = useCallback(async () => {
    if (!supabase || !organizationId) return;
    setLoading(true);
    try {
      let stockQuery = supabase
        .from('fleet_consumables_stock')
        .select('*')
        .eq('organization_id', organizationId);
      if (branchId) stockQuery = stockQuery.eq('branch_id', branchId);

      const cutoff30dIso = new Date(Date.now() - 30 * 86400_000).toISOString();
      const [stockRes, sessionsRes, artsRes] = await Promise.all([
        stockQuery,
        mode === 'finance'
          ? supabase
              .from('fleet_print_sessions')
              .select('material_code,total_sqm,elapsed_seconds,effective_sqm_per_hour,started_at,completed_at')
              .eq('organization_id', organizationId)
              .gte('started_at', cutoff30dIso)
              .limit(400)
          : Promise.resolve({ data: [], error: null }),
        mode === 'finance' && !externalArtRows
          ? supabase
              .from('fleet_art_queue')
              .select('id,material_code,width_cm,height_cm,copies,total_sqm,status,sale_total,tiff_meta,detected_at,printed_at')
              .eq('organization_id', organizationId)
              .gte('detected_at', cutoff30dIso)
              .limit(500)
          : Promise.resolve({ data: [], error: null }),
      ]);

      const merged = new Map<string, ConsumableCatalogItem>(
        DEFAULT_CONSUMABLES_CATALOG.map((c) => [c.itemKey, { ...c, isPersisted: false }]),
      );
      if (!stockRes.error && Array.isArray(stockRes.data)) {
        for (const r of stockRes.data as Array<Record<string, unknown>>) {
          const key = String(r.item_key || '');
          if (!key) continue;
          const base = merged.get(key);
          merged.set(key, {
            id: String(r.id || ''),
            kind: r.kind === 'ink' || base?.kind === 'ink' ? 'ink' : 'roll',
            itemKey: key,
            label: String(r.label || base?.label || key),
            unit: String(r.unit || base?.unit || 'm²'),
            currentQty: Number(r.current_qty ?? base?.currentQty ?? 0),
            minThreshold: Number(r.min_threshold ?? base?.minThreshold ?? 0),
            rollWidthCm: r.roll_width_cm !== null && r.roll_width_cm !== undefined
              ? Number(r.roll_width_cm)
              : (base?.rollWidthCm ?? null),
            unitCost: Number(r.unit_cost ?? base?.unitCost ?? 0),
            updatedAt: (r.updated_at as string | null) ?? null,
            isPersisted: true,
          });
        }
      }
      const nextItems = Array.from(merged.values());
      setItems(nextItems);
      const nextDrafts: Record<string, { currentQty: number; minThreshold: number; rollWidthCm: number; unitCost: number }> = {};
      for (const it of nextItems) {
        nextDrafts[it.itemKey] = {
          currentQty: it.currentQty,
          minThreshold: it.minThreshold,
          rollWidthCm: it.rollWidthCm ?? 160,
          unitCost: it.unitCost,
        };
      }
      setDrafts(nextDrafts);

      if (mode === 'finance') {
        if (!sessionsRes.error && Array.isArray(sessionsRes.data)) {
          setPrintSessions(sessionsRes.data as FleetPrintSessionLike[]);
        }
        if (!externalArtRows && !artsRes.error && Array.isArray(artsRes.data)) {
          setMonthlyArtRows(artsRes.data as ArtQueueLike[]);
        }
      }
    } catch {
      // Keep default catalog on offline fallback
    } finally {
      setLoading(false);
    }
  }, [organizationId, branchId, mode, externalArtRows]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const effectiveBranchId = useMemo(() => {
    if (branchId) return branchId;
    const hit = items.find((i) => i.isPersisted && i.id);
    return hit ? branchId : undefined;
  }, [branchId, items]);

  const handleSaveRow = async (row: ConsumableCatalogItem, overrideQty?: number) => {
    if (!supabase || !organizationId) return;
    let targetBranch = effectiveBranchId;
    if (!targetBranch) {
      const { data: brData } = await supabase
        .from('branches')
        .select('id')
        .eq('organization_id', organizationId)
        .limit(1)
        .maybeSingle();
      targetBranch = (brData as { id?: string } | null)?.id;
    }
    if (!targetBranch) {
      toast.error('Selecciona una sucursal para guardar stock de insumos.');
      return;
    }

    const d = drafts[row.itemKey] || {
      currentQty: row.currentQty,
      minThreshold: row.minThreshold,
      rollWidthCm: row.rollWidthCm ?? 160,
      unitCost: row.unitCost,
    };
    const nextQty = Math.max(0, Number(overrideQty !== undefined ? overrideQty : d.currentQty) || 0);
    setSavingKey(row.itemKey);
    try {
      const payload = {
        organization_id: organizationId,
        branch_id: targetBranch,
        kind: row.kind,
        item_key: row.itemKey,
        label: row.label,
        unit: row.unit,
        current_qty: nextQty,
        min_threshold: Math.max(0, Number(d.minThreshold) || 0),
        roll_width_cm: row.kind === 'roll' ? Math.max(30, Number(d.rollWidthCm) || 160) : null,
        unit_cost: Math.max(0, Number(d.unitCost) || 0),
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase
        .from('fleet_consumables_stock')
        .upsert(payload, { onConflict: 'organization_id,branch_id,item_key' });
      if (error) throw error;
      toast.success(`Stock de ${row.itemKey} actualizado.`);
      await refreshData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar el consumible.');
    } finally {
      setSavingKey('');
    }
  };

  const lowStockRows = useMemo(
    () => items.filter((r) => r.isPersisted && r.minThreshold > 0 && r.currentQty <= r.minThreshold),
    [items],
  );

  const monthlySummary = useMemo(() => {
    if (mode !== 'finance') return null;
    return buildMonthlyProductionSummary(externalArtRows || monthlyArtRows, printSessions, stockMap);
  }, [mode, externalArtRows, monthlyArtRows, printSessions, stockMap]);

  return (
    <section className="vc-consumables-card panel" aria-label="Stock de Rollos, Tintas CMYK y Rentabilidad del Taller">
      <div className="panel-heading" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <div>
          <span className="eyebrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Boxes size={14} aria-hidden="true" /> VISUAL CORP CONTROL · STOCK &amp; RENTABILIDAD EN VIVO
          </span>
          <h3 style={{ margin: '4px 0 0', fontSize: 16 }}>
            {mode === 'finance'
              ? 'Producción real de taller (30d), stock de rollos y tintas CMYK'
              : 'Inventario vivo de rollos (m²), tintas CMYK (ml) y costo unitario'}
          </h3>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {lowStockRows.length > 0 && (
            <span className="pill" style={{ background: 'rgba(239,68,68,0.16)', color: '#f87171', padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <AlertTriangle size={13} aria-hidden="true" /> {lowStockRows.length} insumo(s) en mínimo
            </span>
          )}
          <button
            type="button"
            className="button button-outline"
            onClick={() => void refreshData()}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} aria-hidden="true" /> Actualizar
          </button>
          {mode === 'finance' && (
            <button
              type="button"
              className="button button-outline"
              onClick={() => setEditorExpanded((v) => !v)}
            >
              <DollarSign size={14} aria-hidden="true" /> {editorExpanded ? 'Ocultar editor stock' : 'Editar stock y costos'}
            </button>
          )}
        </div>
      </div>

      {mode === 'finance' && monthlySummary && (
        <div className="vc-consumables-kpi-grid">
          <article className="vc-consumables-kpi">
            <span>Producción 30 días</span>
            <strong>{monthlySummary.printedSqm.toFixed(2)} m²</strong>
            <small>{monthlySummary.printedJobs} impresos · {monthlySummary.pendingJobs} pendientes</small>
          </article>
          <article className="vc-consumables-kpi">
            <span>Tinta CMYK estimada</span>
            <strong>
              {monthlySummary.totalInkMl >= 1000
                ? `${(monthlySummary.totalInkMl / 1000).toFixed(2)} L`
                : `${monthlySummary.totalInkMl.toFixed(0)} ml`}
            </strong>
            <small>Basado en miniaturas reales WebP</small>
          </article>
          <article className="vc-consumables-kpi">
            <span>Ritmo RIP medido</span>
            <strong>{monthlySummary.avgSpeedSqmPerHour > 0 ? `${monthlySummary.avgSpeedSqmPerHour} m²/h` : '—'}</strong>
            <small>{monthlySummary.sessionCount} sesiones RIP registradas</small>
          </article>
          <article className="vc-consumables-kpi">
            <span>Costo taller configurado</span>
            <strong>
              {monthlySummary.hasConfiguredCosts
                ? `$${monthlySummary.configuredTotalCost.toFixed(2)}`
                : 'Configurar $/u'}
            </strong>
            <small>
              {monthlySummary.linkedSalesTotal > 0
                ? `Ventas POS vinculadas: $${monthlySummary.linkedSalesTotal.toFixed(2)}`
                : 'Materiales + tinta (en $0 por defecto)'}
            </small>
          </article>
        </div>
      )}

      {editorExpanded && (
        <div className="vc-consumables-table-wrap table-wrap">
          <table className="vc-consumables-table">
            <thead>
              <tr>
                <th>Insumo</th>
                <th>Disponible</th>
                <th>Mínimo alerta</th>
                <th>Ancho (cm)</th>
                <th>Costo unit. ($)</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const d = drafts[row.itemKey] || {
                  currentQty: row.currentQty,
                  minThreshold: row.minThreshold,
                  rollWidthCm: row.rollWidthCm ?? 160,
                  unitCost: row.unitCost,
                };
                const isLow = row.isPersisted && row.minThreshold > 0 && row.currentQty <= row.minThreshold;
                const incAmt = row.kind === 'ink' ? 500 : 50;
                return (
                  <tr key={row.itemKey} className={isLow ? 'vc-consumables-row-low' : ''}>
                    <td>
                      <strong>{row.label}</strong>
                      {isLow && <span style={{ color: '#f87171', marginLeft: 6, fontSize: 11 }}>⚠ Stock bajo</span>}
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        step="0.1"
                        className="vc-consumables-input"
                        aria-label={`Disponible ${row.itemKey}`}
                        value={d.currentQty}
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [row.itemKey]: { ...d, currentQty: Number(e.target.value) } }))}
                      />{' '}
                      <small>{row.unit}</small>
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        className="vc-consumables-input"
                        aria-label={`Mínimo ${row.itemKey}`}
                        value={d.minThreshold}
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [row.itemKey]: { ...d, minThreshold: Number(e.target.value) } }))}
                      />
                    </td>
                    <td>
                      {row.kind === 'roll' ? (
                        <input
                          type="number"
                          min={30}
                          step="1"
                          className="vc-consumables-input"
                          aria-label={`Ancho ${row.itemKey}`}
                          value={d.rollWidthCm}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [row.itemKey]: { ...d, rollWidthCm: Number(e.target.value) } }))}
                        />
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        className="vc-consumables-input"
                        aria-label={`Costo ${row.itemKey}`}
                        value={d.unitCost}
                        onChange={(e) => setDrafts((prev) => ({ ...prev, [row.itemKey]: { ...d, unitCost: Number(e.target.value) } }))}
                      />
                    </td>
                    <td style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <button
                        type="button"
                        className="button button-outline"
                        disabled={savingKey === row.itemKey}
                        onClick={() => void handleSaveRow(row, Number((d.currentQty + incAmt).toFixed(2)))}
                      >
                        <Plus size={12} aria-hidden="true" /> {incAmt}{row.unit}
                      </button>
                      <button
                        type="button"
                        className="button button-primary"
                        disabled={savingKey === row.itemKey}
                        onClick={() => void handleSaveRow(row)}
                      >
                        <Save size={12} aria-hidden="true" /> {savingKey === row.itemKey ? '…' : 'Guardar'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

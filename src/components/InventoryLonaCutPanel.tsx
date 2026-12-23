import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Scissors } from 'lucide-react';
import { computeRollMetrics, validateRollCutMeters } from '../lib/inventoryRollHelpers.mjs';
import { supabase } from '../lib/supabaseClient';
import './inventory/rolls/roll-reception.css';

type InventoryRow = {
  id: string;
  name: string;
  sku?: string;
  variantId: string;
  remoteItemId: string;
  variantAttributes?: Record<string, unknown>;
  quantity?: number;
  unit?: string;
  branchId?: string | null;
  location?: string;
  archived?: boolean;
};
type Branch = { id: string; name: string; active?: boolean };
type LocationOption = { id?: string; branchId?: string; code: string; name: string; active?: boolean };

const formatArea = (area: number | null) =>
  area === null ? '—' : `${area.toLocaleString('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m²`;

export function InventoryLonaCutPanel({
  items,
  branches,
  locations,
  canEdit,
  onDone,
  onMessage,
}: {
  items: InventoryRow[];
  branches: Branch[];
  locations?: LocationOption[];
  canEdit: boolean;
  onDone: () => Promise<void>;
  onMessage: (message: string) => void;
}) {
  const [sourceId, setSourceId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [locationCode, setLocationCode] = useState('MAIN');
  const [length, setLength] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [locationsByBranch, setLocationsByBranch] = useState<Record<string, LocationOption[]>>({});
  const savingRef = useRef(false);

  const activeBranches = useMemo(
    () => branches.filter((branch) => branch.active !== false),
    [branches]
  );

  useEffect(() => {
    if (locations !== undefined || !supabase || !branchId || locationsByBranch[branchId]) return;
    let active = true;
    void supabase
      .from('inventory_locations')
      .select('code,name,active,branch_id')
      .eq('branch_id', branchId)
      .eq('active', true)
      .order('name')
      .then(({ data, error }) => {
        if (!active || error) return;
        const loaded = (data || []).map((row: any) => ({
          code: row.code,
          name: row.name,
          active: row.active !== false,
          branchId: row.branch_id || branchId,
        }));
        setLocationsByBranch((prev) => ({ ...prev, [branchId]: loaded }));
      });
    return () => {
      active = false;
    };
  }, [branchId, locations, locationsByBranch]);

  const activeLocations = useMemo(() => {
    if (!branchId) return [];
    if (locations !== undefined) {
      return locations.filter((loc) => loc.active !== false && (!loc.branchId || loc.branchId === branchId));
    }
    return (locationsByBranch[branchId] || []).filter((loc) => loc.active !== false);
  }, [branchId, locations, locationsByBranch]);

  useEffect(() => {
    if (!activeLocations.length) {
      setLocationCode((current) => (current === 'MAIN' ? current : 'MAIN'));
      return;
    }
    setLocationCode((current) => {
      if (activeLocations.some((loc) => loc.code === current)) return current;
      return activeLocations.find((loc) => loc.code === 'MAIN')?.code || activeLocations[0]?.code || 'MAIN';
    });
  }, [branchId, activeLocations]);

  const sources = useMemo(
    () =>
      [...new Map(
        items
          .filter(
            (item) =>
              !item.archived &&
              Number(item.variantAttributes?.width_cm) === 310 &&
              item.variantAttributes?.material_family === 'lona'
          )
          .map((item) => [item.variantId, item])
      ).values()],
    [items]
  );
  const source = sources.find((item) => item.variantId === sourceId);
  const outputs = source
    ? items.filter((item) => !item.archived && item.remoteItemId === source.remoteItemId)
    : [];
  const output107 = outputs.find((item) => Number(item.variantAttributes?.width_cm) === 107);
  const output203 = outputs.find((item) => Number(item.variantAttributes?.width_cm) === 203);
  const cutLength = Number(length);
  const cutPreview = Number.isFinite(cutLength) && cutLength > 0
    ? {
        source: computeRollMetrics({ remaining_m: cutLength, standard_length_m: null, nominal_width_cm: 310 }),
        output107: computeRollMetrics({ remaining_m: cutLength, standard_length_m: null, nominal_width_cm: 107 }),
        output203: computeRollMetrics({ remaining_m: cutLength, standard_length_m: null, nominal_width_cm: 203 }),
      }
    : null;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (savingRef.current) return;
    const meters = Number(length);
    if (!canEdit || !supabase || !source || !output107 || !output203 || !branchId || !activeBranches.some((branch) => branch.id === branchId)) {
      onMessage('Selecciona un rollo, una sucursal y las variantes de salida de 107 cm y 203 cm.');
      return;
    }
    if (!Number.isFinite(meters) || meters <= 0) {
      onMessage('Indica metros a cortar mayores que cero.');
      return;
    }

    savingRef.current = true;
    setBusy(true);
    const targetLocation = locationCode.trim() || 'MAIN';
    try {
      const { data: stock, error: stockError } = await supabase
        .from('inventory_stock')
        .select('quantity,reserved_quantity')
        .eq('variant_id', source.variantId)
        .eq('branch_id', branchId)
        .eq('location_code', targetLocation)
        .maybeSingle();
      if (stockError) throw stockError;

      const availableMeters = stock
        ? Number(stock.quantity || 0) - Number(stock.reserved_quantity || 0)
        : 0;
      const validation = validateRollCutMeters(availableMeters, meters);
      if (!validation.valid) {
        onMessage(validation.message);
        return;
      }

      const { error } = await supabase.rpc('convert_inventory_lona_roll', {
        p_source_variant_id: source.variantId,
        p_output_107_variant_id: output107.variantId,
        p_output_203_variant_id: output203.variantId,
        p_branch_id: branchId,
        p_location_code: targetLocation,
        p_length_m: validation.meters,
        p_reference: reference.trim(),
        p_note: 'Corte longitudinal completo del ancho confirmado por la empresa',
      });
      if (error) throw error;

      setLength('');
      setReference('');
      try {
        await onDone();
        onMessage(`Corte registrado: ${validation.meters} m pasan a la variante de 107 cm y ${validation.meters} m a la de 203 cm. El movimiento quedó enlazado en el historial.`);
      } catch {
        onMessage(`Corte registrado: ${validation.meters} m pasan a la variante de 107 cm y ${validation.meters} m a la de 203 cm. Recarga el inventario para actualizar los saldos visibles.`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String((error as { message?: string })?.message || error);
      onMessage(`No se pudo registrar el corte: ${message}`);
    } finally {
      savingRef.current = false;
      setBusy(false);
    }
  };

  return (
    <form className="inventory-lona-cut panel" onSubmit={submit}>
      <div className="inventory-lona-cut-heading">
        <span className="inventory-event-icon"><Scissors size={16} /></span>
        <div>
          <b>Cortar lona de 310 cm</b>
          <small>Descuenta los metros disponibles y acredita el mismo largo en las variantes de 107 cm y 203 cm.</small>
        </div>
      </div>
      <div className="inventory-lona-cut__grid">
        <label>
          Rollo de origen
          <select required value={sourceId} onChange={(event) => setSourceId(event.target.value)} disabled={busy}>
            <option value="">Seleccionar variante de lona 310 cm</option>
            {sources.map((item) => (
              <option key={item.variantId} value={item.variantId}>{item.name} · {item.sku || item.variantId}</option>
            ))}
          </select>
          <small>El saldo se valida en la sucursal y ubicación antes de registrar el corte.</small>
        </label>
        <label>
          Sucursal
          <select
            required
            value={branchId}
            onChange={(event) => {
              setBranchId(event.target.value);
              setLocationCode('MAIN');
            }}
            disabled={busy}
          >
            <option value="">Seleccionar sucursal</option>
            {activeBranches.map((branch) => (
              <option key={branch.id} value={branch.id}>{branch.name}</option>
            ))}
          </select>
        </label>
        <label>
          Ubicación
          <select required value={locationCode} onChange={(event) => setLocationCode(event.target.value)} disabled={busy}>
            {activeLocations.length ? (
              activeLocations.map((loc) => (
                <option key={loc.code} value={loc.code}>{loc.code} · {loc.name}</option>
              ))
            ) : (
              <option value="MAIN">MAIN · Ubicación principal</option>
            )}
          </select>
        </label>
        <label>
          Metros lineales reales a cortar
          <input required type="number" min="0.001" step="0.001" value={length} onChange={(event) => setLength(event.target.value)} placeholder="Medir el tramo del rollo" disabled={busy} />
        </label>
        <label className="inventory-lona-cut__reference">
          Referencia del rollo / lote
          <input value={reference} onChange={(event) => setReference(event.target.value)} placeholder="Opcional · etiqueta o documento" disabled={busy} />
        </label>
      </div>
      {cutPreview && (
        <div className="inventory-lona-cut__area" aria-live="polite">
          <span>Área equivalente: <b>{formatArea(cutPreview.source.areaM2)}</b></span>
          <span>107 cm: {formatArea(cutPreview.output107.areaM2)}</span>
          <span>203 cm: {formatArea(cutPreview.output203.areaM2)}</span>
        </div>
      )}
      {source && (!output107 || !output203) && (
        <p className="inventory-lona-cut-warning">Faltan las variantes de salida de 107 cm y 203 cm para este artículo. Añádelas primero al catálogo.</p>
      )}
      <button type="submit" className="button button-dark" disabled={!canEdit || busy || !source || !output107 || !output203 || !branchId}>
        {busy ? 'Registrando corte…' : 'Registrar corte 310 → 107 + 203 cm'}
      </button>
    </form>
  );
}

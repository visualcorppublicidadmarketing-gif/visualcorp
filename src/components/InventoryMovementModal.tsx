import React, { useEffect, useId, useRef } from 'react';
import { inventoryUnitIsDiscrete } from '../lib/inventoryProductMetadata.mjs';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Check,
  ChevronDown,
  ClipboardCheck,
  MapPin,
  Minus,
  PackageMinus,
  PackagePlus,
  Plus,
  X,
} from 'lucide-react';

export type MovementForm = {
  itemId: string;
  type: string;
  express?: boolean;
  toBranch?: string;
  toLocation?: string;
  fromLocation?: string;
  quantity: string;
  actor: string;
  reason: string;
  reference: string;
};

export type InventoryItemSummary = {
  id: string;
  name: string;
  variant?: string;
  unit?: string;
  quantity?: number | string | null;
  availableQuantity?: number | string | null;
  reservedQuantity?: number | string | null;
  sourceStatus?: boolean | string | null;
  branch?: string;
  branchId?: string | null;
  location?: string;
  sku?: string;
  variantAttributes?: Record<string, unknown>;
};

type Props = {
  movement: MovementForm;
  item: InventoryItemSummary | undefined;
  branches: string[];
  busy: boolean;
  retryLocked?: boolean;
  error?: string;
  onChange: (next: MovementForm) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  defaultActor?: string;
  currentUserLabel?: string;
  locationsForBranch?: (branchName: string) => Array<{ id: string; code: string; name: string }>;
};

const REASON_PRESETS: Record<string, string[]> = {
  consumo: ['Producción OT', 'Muestra / Prueba', 'Uso en taller', 'Limpieza de cabezales', 'Rotulación en sitio'],
  merma: ['Falla de impresión', 'Material roto / dañado', 'Merma de calibración', 'Material vencido / deteriorado'],
  entrada: ['Compra a proveedor', 'Reposición de stock', 'Devolución de cliente', 'Ingreso inicial'],
  ajuste: ['Conteo físico mensual', 'Cuadre de inventario', 'Corrección de saldo', 'Ajuste inicial'],
  transferencia: ['Reubicación por producción', 'Solicitud de sucursal', 'Equilibrio de stock'],
};

const ACTOR_PRESETS = ['Esteban', 'Taller', 'Impresión', 'Sublimación', 'Diseño', 'Recepción'];
const MAX_EXPRESS_QUANTITY = 99_999_999_999.999;

export function InventoryMovementModal({
  movement,
  item,
  branches,
  busy,
  retryLocked = false,
  error,
  onChange,
  onClose,
  onSubmit,
  defaultActor = 'Esteban',
  currentUserLabel = 'Usuario autenticado',
  locationsForBranch,
}: Props) {
  const titleId = useId();
  const quantityId = useId();
  const retryNoticeId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const quantityRef = useRef<HTMLInputElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const hasItem = Boolean(item);
  const controlsLocked = busy || retryLocked;

  useEffect(() => {
    if (!hasItem) return;
    const trigger = document.activeElement;
    quantityRef.current?.focus({ preventScroll: true });
    return () => {
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [hasItem]);

  useEffect(() => {
    if (busy) formRef.current?.focus({ preventScroll: true });
    else if (retryLocked) submitRef.current?.focus({ preventScroll: true });
  }, [busy, retryLocked]);

  if (!movement || !item) return null;

  const currentStock = Number(item.quantity ?? 0);
  const reservedStock = Number(item.reservedQuantity ?? 0);
  const availableStock = Number(
    item.availableQuantity !== undefined
      ? item.availableQuantity
      : currentStock - reservedStock
  );
  const unit = item.unit || 'unidades';
  const hasMeasuredRoll = movement.type === 'entrada' && Number(item.variantAttributes?.width_cm) > 0;

  const numberFormat = (val: number) =>
    new Intl.NumberFormat('es-EC', { maximumFractionDigits: 3 }).format(val);

  const numQty = movement.quantity === '' ? null : Number(movement.quantity);
  const isCount = movement.type === 'ajuste';
  const isTransfer = movement.type === 'transferencia';
  const isReceipt = movement.type === 'entrada';
  const isWaste = movement.type === 'merma';
  const isConsumption = movement.type === 'consumo';
  const isExpress = Boolean(movement.express && (isReceipt || isConsumption));
  const isDiscrete = inventoryUnitIsDiscrete(unit);
  const quantityLabel = isCount
    ? 'Cantidad física contada (total real en bodega)'
    : hasMeasuredRoll
      ? 'Metros lineales recibidos'
      : isExpress ? `Cantidad (${unit})` : 'Cantidad';

  // Check if requested quantity exceeds available stock (for consumption, waste, or transfer)
  const isReduction = isConsumption || isWaste || isTransfer;
  const isOverAvailable = isReduction && numQty !== null && numQty > availableStock;
  const isNonInteger = isDiscrete && numQty !== null && !Number.isSafeInteger(numQty);
  const exceedsExpressMaximum = isExpress && numQty !== null && numQty > MAX_EXPRESS_QUANTITY;
  const exceedsExpressPrecision = isExpress && !isDiscrete && numQty !== null && Number(numQty.toFixed(3)) !== numQty;
  const isQtyValid = numQty !== null && Number.isFinite(numQty) && numQty >= 0
    && (isCount || numQty > 0) && !isNonInteger && !exceedsExpressMaximum && !exceedsExpressPrecision;

  // Computed resulting stock preview
  const resultingStock = numQty === null
    ? null
    : isCount
      ? numQty
      : isReceipt
        ? currentStock + numQty
        : Math.max(0, currentStock - numQty);

  const countDelta = isCount && numQty !== null ? numQty - currentStock : null;

  // Stepper handlers
  const adjustQty = (delta: number) => {
    const current = numQty === null ? 0 : numQty;
    const stepped = Math.max(0, Number((current + delta).toFixed(3)));
    const next = isExpress && isReduction && delta > 0 ? Math.min(stepped, availableStock) : stepped;
    onChange({ ...movement, quantity: String(next) });
  };

  const setExactQty = (val: number) => {
    onChange({ ...movement, quantity: String(val) });
  };

  const handleTypeChange = (newType: string) => {
    let nextReason = movement.reason;
    // Auto-suggest reason if empty or matches previous preset
    const prevPresets = REASON_PRESETS[movement.type] || [];
    if (!nextReason.trim() || prevPresets.includes(nextReason.trim())) {
      nextReason = REASON_PRESETS[newType]?.[0] || '';
    }
    if (newType === 'transferencia') {
      const availableTargetBranches = branches.filter((branch) => branch !== item.branch);
      const nextToBranch = movement.toBranch && availableTargetBranches.includes(movement.toBranch)
        ? movement.toBranch
        : (availableTargetBranches[0] || '');
      const nextLocs = nextToBranch ? (locationsForBranch?.(nextToBranch) ?? []) : [];
      const nextToLocation = nextToBranch
        ? (movement.toLocation && nextLocs.some((loc) => loc.code === movement.toLocation)
          ? movement.toLocation
          : (nextLocs.find((loc) => loc.code === 'MAIN')?.code || nextLocs[0]?.code || 'MAIN'))
        : '';
      onChange({
        ...movement,
        type: newType,
        reason: nextReason,
        actor: movement.actor || defaultActor,
        fromLocation: movement.fromLocation || item.location || 'MAIN',
        toBranch: nextToBranch,
        toLocation: nextToLocation,
      });
      return;
    }
    onChange({
      ...movement,
      type: newType,
      reason: nextReason,
      actor: movement.actor || defaultActor,
    });
  };

  // Branch & Location resolution for transfers
  const targetLocations = isTransfer && movement.toBranch
    ? locationsForBranch?.(movement.toBranch) ?? []
    : [];

  const handleDialogKeys = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (!controlsLocked) onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary',
    )].filter((element) => element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (!first || active === event.currentTarget || (event.shiftKey ? active === first : active === last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  };

  const modalTitle = isTransfer
    ? 'Traspaso entre sucursales'
    : isReceipt
    ? isExpress ? 'Registrar entrada' : 'Registrar entrada / recepción'
    : isCount
    ? 'Confirmar conteo físico'
    : isWaste
    ? 'Registrar merma o desperdicio'
    : isExpress ? 'Registrar consumo' : 'Registrar consumo interno';

  const notesFields = (
    <>
      <div className="inventory-movement-field">
        <label>
          <span>{isCount ? 'Motivo u observación' : 'Motivo'}</span>
          <input
            required={!isExpress}
            value={movement.reason}
            onChange={(e) => onChange({ ...movement, reason: e.target.value })}
            placeholder={
              isCount
                ? 'Conteo físico, cuadre o área'
                : isReceipt
                ? 'Compra, reposición…'
                : isTransfer
                ? 'Reubicación, solicitud…'
                : 'OT, trabajo, uso o incidencia…'
            }
          />
        </label>
        {!isExpress && (
          <div className="inventory-movement-chips" aria-label="Motivos sugeridos">
            {(REASON_PRESETS[movement.type] || []).map((reason) => (
              <button
                key={reason}
                type="button"
                className={`inventory-chip ${movement.reason === reason ? 'is-selected' : ''}`}
                onClick={() => onChange({ ...movement, reason })}
              >
                {reason}
              </button>
            ))}
          </div>
        )}
      </div>
      <label className="inventory-movement-field inventory-movement-reference">
        <span>
          Referencia o documento {!isExpress && <em>Opcional</em>}
        </span>
        <input
          value={movement.reference}
          onChange={(e) => onChange({ ...movement, reference: e.target.value })}
          placeholder="Número de OT, orden de compra, factura o remisión"
        />
      </label>
    </>
  );

  return (
    <div
      className="inventory-modal-backdrop inventory-movement-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (!controlsLocked && e.target === e.currentTarget) onClose();
      }}
    >
      <form
        ref={formRef}
        className={`inventory-modal inventory-movement-modal${isExpress ? ' is-express' : ''}`}
        onSubmit={onSubmit}
        onKeyDown={handleDialogKeys}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={retryLocked ? retryNoticeId : undefined}
        tabIndex={-1}
      >
        {/* Header */}
        <header className="inventory-movement-header">
          <span className="inventory-movement-icon" aria-hidden="true">
            {isReceipt ? (
              <PackagePlus size={20} />
            ) : isCount ? (
              <ClipboardCheck size={20} />
            ) : isWaste ? (
              <AlertTriangle size={20} />
            ) : isTransfer ? (
              <ArrowLeftRight size={20} />
            ) : (
              <PackageMinus size={20} />
            )}
          </span>
          <div className="inventory-movement-title-wrap">
            {!isExpress && (
              <span className="inventory-movement-eyebrow">
                {isCount ? 'CONCILIACIÓN FÍSICA' : isTransfer ? 'LOGÍSTICA INTERNA' : 'MOVIMIENTO DE INVENTARIO'}
              </span>
            )}
            <h3 id={titleId}>{modalTitle}</h3>
            <p>
              <strong>{item.name}</strong>
              {item.variant ? ` · ${item.variant}` : ''}
              {item.sku ? ` · ${item.sku}` : ''}
            </p>
          </div>
          <button
            type="button"
            className="inventory-movement-close"
            aria-label="Cerrar modal"
            onClick={onClose}
            disabled={controlsLocked}
          >
            <X size={17} />
          </button>
        </header>

        {/* Current Stock Context Badge */}
        <div className={`inventory-movement-current${item.sourceStatus ? ' is-pending' : ''}`}>
          <div className="inventory-movement-current-icon">
            <ClipboardCheck size={16} />
          </div>
          <div className="inventory-movement-current-details">
            <span>{item.sourceStatus ? 'Estado físico' : 'Saldo físico actual'}</span>
            <strong>
              {item.sourceStatus
                ? 'Sin conteo previo'
                : `${numberFormat(currentStock)} ${unit}`}
            </strong>
            {!item.sourceStatus && reservedStock > 0 && (
              <small className="inventory-movement-reserved-hint">
                {isExpress && isConsumption
                  ? `Reservado: ${numberFormat(reservedStock)} ${unit}`
                  : `Disponible: ${numberFormat(availableStock)} ${unit} (${numberFormat(reservedStock)} reservado)`}
              </small>
            )}
          </div>
          <span className="inventory-movement-branch">
            <MapPin size={13} />
            {item.branch || 'Sucursal por asignar'}
            {item.location ? ` · ${item.location}` : ' · MAIN'}
          </span>
        </div>

        {retryLocked && (
          <div className="inventory-movement-retry" id={retryNoticeId} role="status">
            No se pudo confirmar el resultado. Reintenta el mismo movimiento con los datos enviados.
          </div>
        )}

        {/* Segmented Movement Type Tabs */}
        {!isExpress && <div className="inventory-movement-type-nav" role="group" aria-label="Tipo de movimiento">
          <button
            type="button"
            disabled={controlsLocked}
            aria-pressed={isConsumption}
            className={`inventory-movement-tab tab-consumo ${isConsumption ? 'is-active' : ''}`}
            onClick={() => handleTypeChange('consumo')}
          >
            <ArrowUpFromLine size={13} />
            <span>Consumo</span>
          </button>
          <button
            type="button"
            disabled={controlsLocked}
            aria-pressed={isReceipt}
            className={`inventory-movement-tab tab-entrada ${isReceipt ? 'is-active' : ''}`}
            onClick={() => handleTypeChange('entrada')}
          >
            <ArrowDownToLine size={13} />
            <span>Entrada</span>
          </button>
          <button
            type="button"
            disabled={controlsLocked}
            aria-pressed={isCount}
            className={`inventory-movement-tab tab-ajuste ${isCount ? 'is-active' : ''}`}
            onClick={() => handleTypeChange('ajuste')}
          >
            <ClipboardCheck size={13} />
            <span>Conteo</span>
          </button>
          <button
            type="button"
            disabled={controlsLocked}
            aria-pressed={isWaste}
            className={`inventory-movement-tab tab-merma ${isWaste ? 'is-active' : ''}`}
            onClick={() => handleTypeChange('merma')}
          >
            <AlertTriangle size={13} />
            <span>Merma</span>
          </button>
          <button
            type="button"
            disabled={controlsLocked}
            aria-pressed={isTransfer}
            className={`inventory-movement-tab tab-transferencia ${isTransfer ? 'is-active' : ''}`}
            onClick={() => handleTypeChange('transferencia')}
          >
            <ArrowLeftRight size={13} />
            <span>Traspaso</span>
          </button>
        </div>}

        {/* Form Fields */}
        <fieldset className="inventory-movement-fields" disabled={controlsLocked}>
          {/* Quantity Section with Stepper & Quick Presets */}
          <div className="inventory-movement-field inventory-movement-quantity">
            <div className="inventory-movement-label-row">
              <label htmlFor={quantityId}>{quantityLabel}</label>
              {isReduction && (
                <span className="inventory-movement-avail-badge">
                  Disponible: <b>{numberFormat(availableStock)} {unit}</b>
                </span>
              )}
            </div>

            <div className="inventory-movement-stepper-wrap">
              <button
                type="button"
                className="inventory-movement-step-btn"
                onClick={() => adjustQty(-1)}
                disabled={busy || (numQty !== null && numQty <= 0)}
                aria-label="Disminuir 1"
              >
                <Minus size={15} />
              </button>
              <div className="inventory-movement-quantity-input">
                <input
                  ref={quantityRef}
                  id={quantityId}
                  type="number"
                  inputMode={isDiscrete ? 'numeric' : 'decimal'}
                  min="0"
                  max={isReduction ? availableStock : undefined}
                  step={isDiscrete ? '1' : 'any'}
                  required
                  value={movement.quantity}
                  onChange={(e) => onChange({ ...movement, quantity: e.target.value })}
                  placeholder={isCount ? `Total contado en ${unit}` : `Cantidad en ${unit}`}
                  aria-invalid={!retryLocked && (isNonInteger || exceedsExpressMaximum || exceedsExpressPrecision || isOverAvailable) || undefined}
                />
                <em aria-hidden="true">{unit}</em>
              </div>
              <button
                type="button"
                className="inventory-movement-step-btn"
                onClick={() => adjustQty(1)}
                disabled={busy || (isReduction && numQty !== null && numQty >= availableStock)}
                aria-label="Aumentar 1"
              >
                <Plus size={15} />
              </button>
            </div>
            {isNonInteger && <small role="alert">Ingresa un número entero de {unit}.</small>}
            {!retryLocked && exceedsExpressMaximum && (
              <small role="alert">La cantidad máxima es {numberFormat(MAX_EXPRESS_QUANTITY)} {unit}.</small>
            )}
            {!retryLocked && exceedsExpressPrecision && (
              <small role="alert">Ingresa una cantidad con hasta 3 decimales.</small>
            )}

            {/* Quick numeric presets */}
            {!isExpress && <div className="inventory-movement-presets" aria-label="Presets rápidos de cantidad">
              {isConsumption && (
                <>
                  {[1, 2, 5, 10].filter((n) => n <= availableStock).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`inventory-preset-chip ${numQty === n ? 'is-selected' : ''}`}
                      onClick={() => setExactQty(n)}
                    >
                      {n}
                    </button>
                  ))}
                  {availableStock > 0 && (
                    <button
                      type="button"
                      className={`inventory-preset-chip is-highlight ${numQty === availableStock ? 'is-selected' : ''}`}
                      onClick={() => setExactQty(availableStock)}
                    >
                      Todo ({numberFormat(availableStock)})
                    </button>
                  )}
                </>
              )}

              {isReceipt && (
                <>
                  {[1, 2, 5, 10, 25, 50, 100].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="inventory-preset-chip"
                      onClick={() => adjustQty(n)}
                    >
                      +{n}
                    </button>
                  ))}
                </>
              )}

              {isCount && (
                <>
                  <button
                    type="button"
                    className={`inventory-preset-chip ${numQty === 0 ? 'is-selected' : ''}`}
                    onClick={() => setExactQty(0)}
                  >
                    0 (Agotado)
                  </button>
                  {currentStock > 0 && (
                    <button
                      type="button"
                      className={`inventory-preset-chip ${numQty === currentStock ? 'is-selected' : ''}`}
                      onClick={() => setExactQty(currentStock)}
                    >
                      Igual ({numberFormat(currentStock)})
                    </button>
                  )}
                  {[-1, +1, +5, +10].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      className="inventory-preset-chip"
                      onClick={() => adjustQty(delta)}
                    >
                      {delta > 0 ? `+${delta}` : delta}
                    </button>
                  ))}
                </>
              )}

              {isWaste && (
                <>
                  {[0.5, 1, 2, 5].filter((n) => n <= availableStock).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`inventory-preset-chip ${numQty === n ? 'is-selected' : ''}`}
                      onClick={() => setExactQty(n)}
                    >
                      {n}
                    </button>
                  ))}
                  {availableStock > 0 && (
                    <button
                      type="button"
                      className="inventory-preset-chip is-highlight"
                      onClick={() => setExactQty(availableStock)}
                    >
                      Todo ({numberFormat(availableStock)})
                    </button>
                  )}
                </>
              )}

              {isTransfer && (
                <>
                  {[1, 2, 5, 10].filter((n) => n <= availableStock).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`inventory-preset-chip ${numQty === n ? 'is-selected' : ''}`}
                      onClick={() => setExactQty(n)}
                    >
                      {n}
                    </button>
                  ))}
                  {availableStock > 0 && (
                    <button
                      type="button"
                      className="inventory-preset-chip is-highlight"
                      onClick={() => setExactQty(availableStock)}
                    >
                      Todo ({numberFormat(availableStock)})
                    </button>
                  )}
                </>
              )}
            </div>}

            {/* Live Calculation / Validation Preview */}
            {!retryLocked && (isOverAvailable ? (
              <div className="inventory-movement-alert danger" role="alert">
                <AlertTriangle size={15} />
                <span>
                  Cantidad solicitada (<strong>{numberFormat(numQty || 0)} {unit}</strong>) supera el stock disponible (<strong>{numberFormat(availableStock)} {unit}</strong>).
                </span>
              </div>
            ) : resultingStock !== null && (!isExpress || isQtyValid) ? (
              <div className="inventory-count-preview" aria-live="polite">
                <strong>
                  Saldo resultante: {numberFormat(resultingStock)} {unit}
                </strong>
                {!isExpress && <small>
                  {isCount
                    ? countDelta === null
                      ? 'Confirmará el saldo físico inicial.'
                      : `Variación auditada: ${countDelta > 0 ? '+' : ''}${numberFormat(countDelta)} ${unit}.`
                    : isReceipt
                    ? `Ingresarán +${numberFormat(numQty || 0)} ${unit} al stock de bodega.`
                    : isTransfer
                    ? `Quedarán ${numberFormat(resultingStock)} ${unit} en ${item.branch}.`
                    : `Se descontarán −${numberFormat(numQty || 0)} ${unit} de bodega.`}
                </small>}
              </div>
            ) : null)}
          </div>

          {/* Transfer Route Controls */}
          {isTransfer && (
            <div className="inventory-movement-field inventory-movement-transfer-fields">
              <label>
                <span>Sucursal destino</span>
                <select
                  required
                  value={movement.toBranch || ''}
                  onChange={(e) => {
                    const nextBranch = e.target.value;
                    const nextLocs = locationsForBranch ? locationsForBranch(nextBranch) : [];
                    onChange({
                      ...movement,
                      toBranch: nextBranch,
                      toLocation: nextLocs.find((l) => l.code === 'MAIN')?.code || nextLocs[0]?.code || 'MAIN',
                    });
                  }}
                >
                  <option value="" disabled>
                    Selecciona una sucursal destino
                  </option>
                  {branches
                    .filter((b) => b !== item.branch)
                    .map((branch) => (
                      <option key={branch} value={branch}>
                        {branch}
                      </option>
                    ))}
                </select>
              </label>

              {targetLocations.length > 0 && (
                <label>
                  <span>Ubicación destino</span>
                  <select
                    value={movement.toLocation || ''}
                    onChange={(e) => onChange({ ...movement, toLocation: e.target.value })}
                  >
                    {targetLocations.map((loc) => (
                      <option key={loc.id} value={loc.code}>
                        {loc.code} · {loc.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}

          {/* Count authorship comes from the authenticated Supabase user. */}
          {isExpress ? null : isCount ? (
            <p className="inventory-movement-actor-auto" role="status">
              Conteo registrado automáticamente a nombre de <strong>{currentUserLabel}</strong>.
            </p>
          ) : (
            <div className="inventory-movement-field">
              <label>
                Responsable
                <input
                  required
                  value={movement.actor}
                  onChange={(e) => onChange({ ...movement, actor: e.target.value })}
                  placeholder="Quién entrega o utiliza"
                />
              </label>
              <div className="inventory-movement-chips" aria-label="Responsables frecuentes">
                {ACTOR_PRESETS.map((name) => (
                  <button
                    key={name}
                    type="button"
                    className={`inventory-chip ${movement.actor === name ? 'is-selected' : ''}`}
                    onClick={() => onChange({ ...movement, actor: name })}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isExpress ? (
            <details className="inventory-movement-details">
              <summary>
                <span>Motivo y referencia <small>Opcionales</small></span>
                <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <div className="inventory-movement-details-fields">
                {notesFields}
              </div>
            </details>
          ) : notesFields}
        </fieldset>
        {isExpress && !retryLocked && (
          <button
            type="button"
            className="inventory-movement-more-types"
            disabled={busy}
            onClick={() => {
              onChange({ ...movement, express: false });
              quantityRef.current?.focus({ preventScroll: true });
            }}
          >
            Otros movimientos
          </button>
        )}

        {/* Footer */}
        <footer className="inventory-movement-footer">
          {error && (
            <div className="inventory-movement-save-error" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          <button
            type="button"
            className="button button-outline"
            onClick={onClose}
            disabled={controlsLocked}
          >
            Cancelar
          </button>
          <button
            ref={submitRef}
            className="button button-dark"
            type="submit"
            formNoValidate={retryLocked}
            disabled={busy || (!retryLocked && (!isQtyValid || isOverAvailable))}
          >
            <Check size={14} />
            {busy
              ? 'Guardando…'
              : retryLocked
              ? 'Reintentar guardado'
              : isCount
              ? 'Guardar conteo físico'
              : isTransfer
              ? 'Confirmar traspaso'
              : isReceipt
              ? 'Registrar entrada'
              : isWaste
              ? 'Registrar merma'
              : 'Registrar consumo'}
          </button>
        </footer>
      </form>
    </div>
  );
}

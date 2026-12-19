import React, { useRef } from 'react';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Check, History, RotateCcw } from 'lucide-react';
import { Dialog } from './ui/OperationalKit';
import { DocumentImageActions } from './DocumentImageActions';
import './inventory-movement-receipt.css';

export interface InventoryMovementReceiptData {
  type: 'entrada' | 'consumo' | 'ajuste';
  itemName: string;
  location: string;
  quantityLabel: string;
  balanceLabel?: string;
  movementId?: string;
  sku?: string;
  movementLabel?: string;
  recordedAt?: string;
  actor?: string;
  reason?: string;
  reference?: string;
}

export interface InventoryMovementReceiptProps extends InventoryMovementReceiptData {
  onRepeat?: () => void;
  onHistory?: () => void;
  onClose: () => void;
  busy?: boolean;
}

function readableDate(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('es-EC', {
    timeZone: 'America/Guayaquil', dateStyle: 'medium', timeStyle: 'short',
  }).format(date);
}

export function InventoryMovementReceipt({
  type, itemName, location, quantityLabel, balanceLabel, movementId, sku,
  movementLabel, recordedAt, actor, reason, reference, onRepeat, onHistory, onClose, busy = false,
}: InventoryMovementReceiptProps) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const isEntry = type === 'entrada';
  const isAdjustment = type === 'ajuste';
  const MovementIcon = isAdjustment ? ArrowLeftRight : isEntry ? ArrowDownToLine : ArrowUpFromLine;
  const title = isAdjustment ? 'Comprobante de ajuste de inventario' : isEntry ? 'Comprobante de ingreso de inventario' : 'Comprobante de salida de inventario';

  return (
    <Dialog
      open
      onOpenChange={open => { if (!open && !busy) onClose(); }}
      title={onRepeat ? isEntry ? 'Entrada registrada' : 'Salida registrada' : title}
      description={onRepeat ? 'El movimiento se guardó correctamente.' : 'Consulta el movimiento registrado en el historial.'}
      tone="success"
      size="sm"
      busy={busy}
      className="inventory-receipt-dialog"
    >
      <div ref={sheetRef} className="inventory-receipt" role="status">
        <h2 className="inventory-receipt-title">{title}</h2>
        <div className="inventory-receipt-status"><Check size={16} aria-hidden="true" /> Movimiento confirmado</div>
        <div className="inventory-receipt-item">
          <span className="inventory-receipt-icon"><MovementIcon size={22} aria-hidden="true" /></span>
          <div><span className="inventory-receipt-label">Artículo</span><strong>{itemName}</strong></div>
        </div>
        <dl className="inventory-receipt-details">
          {sku && <div><dt>SKU</dt><dd>{sku}</dd></div>}
          <div><dt>Ubicación</dt><dd>{location}</dd></div>
          {movementLabel && <div><dt>Tipo de movimiento</dt><dd>{movementLabel}</dd></div>}
          <div><dt>{isAdjustment ? 'Cantidad ajustada' : isEntry ? 'Cantidad ingresada' : 'Cantidad retirada'}</dt><dd>{quantityLabel}</dd></div>
          {balanceLabel != null && <div className="inventory-receipt-balance"><dt>Saldo posterior</dt><dd>{balanceLabel}</dd></div>}
          {readableDate(recordedAt) && <div><dt>Fecha y hora</dt><dd>{readableDate(recordedAt)}</dd></div>}
          {actor && <div><dt>Registrado por</dt><dd>{actor}</dd></div>}
          {reason && <div><dt>Motivo</dt><dd>{reason}</dd></div>}
          {reference && <div><dt>Referencia</dt><dd>{reference}</dd></div>}
          {movementId && <div><dt>ID de movimiento</dt><dd>{movementId}</dd></div>}
        </dl>
      </div>
      <DocumentImageActions sheetRef={sheetRef} filename={title + '-' + (movementId || itemName)} width={460} disabled={busy}/>
      <div className="inventory-receipt-actions">
        {onRepeat && <button type="button" className="button button-dark" onClick={onRepeat} disabled={busy}>
          <RotateCcw size={16} aria-hidden="true" /> Registrar otro
        </button>}
        {onHistory && <button type="button" className="button button-outline" onClick={onHistory} disabled={busy}>
          <History size={16} aria-hidden="true" /> Ver historial
        </button>}
        <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Cerrar</button>
      </div>
    </Dialog>
  );
}

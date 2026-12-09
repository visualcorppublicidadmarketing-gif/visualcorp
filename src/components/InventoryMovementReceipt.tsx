import React from 'react';
import { ArrowDownToLine, ArrowUpFromLine, Check, History, RotateCcw } from 'lucide-react';
import { Dialog } from './ui/OperationalKit';
import './inventory-movement-receipt.css';

export interface InventoryMovementReceiptProps {
  type: 'entrada' | 'consumo';
  itemName: string;
  location: string;
  quantityLabel: string;
  balanceLabel: string;
  onRepeat: () => void;
  onHistory: () => void;
  onClose: () => void;
  busy?: boolean;
}

export function InventoryMovementReceipt({
  type, itemName, location, quantityLabel, balanceLabel,
  onRepeat, onHistory, onClose, busy = false,
}: InventoryMovementReceiptProps) {
  const isEntry = type === 'entrada';
  const MovementIcon = isEntry ? ArrowDownToLine : ArrowUpFromLine;

  return (
    <Dialog
      open
      onOpenChange={open => { if (!open && !busy) onClose(); }}
      title={isEntry ? 'Entrada registrada' : 'Salida registrada'}
      description="El movimiento se guardó correctamente."
      tone="success"
      size="sm"
      busy={busy}
      className="inventory-receipt-dialog"
    >
      <div className="inventory-receipt" role="status">
        <div className="inventory-receipt-status"><Check size={16} aria-hidden="true" /> Movimiento confirmado</div>
        <div className="inventory-receipt-item">
          <span className="inventory-receipt-icon"><MovementIcon size={22} aria-hidden="true" /></span>
          <div><span className="inventory-receipt-label">Artículo</span><strong>{itemName}</strong></div>
        </div>
        <dl className="inventory-receipt-details">
          <div><dt>Ubicación</dt><dd>{location}</dd></div>
          <div><dt>Cantidad {isEntry ? 'ingresada' : 'consumida'}</dt><dd>{quantityLabel}</dd></div>
          <div className="inventory-receipt-balance"><dt>Saldo</dt><dd>{balanceLabel}</dd></div>
        </dl>
      </div>
      <div className="inventory-receipt-actions">
        <button type="button" className="button button-dark" onClick={onRepeat} disabled={busy}>
          <RotateCcw size={16} aria-hidden="true" /> Registrar otro
        </button>
        <button type="button" className="button button-outline" onClick={onHistory} disabled={busy}>
          <History size={16} aria-hidden="true" /> Ver historial
        </button>
        <button type="button" className="button button-outline" onClick={onClose} disabled={busy}>Cerrar</button>
      </div>
    </Dialog>
  );
}

import { DocumentImageModal } from './DocumentImageModal';

export interface PurchaseOrderDocumentProps {
  code: string;
  status?: string;
  brandName?: string;
  supplier: { name?: string; contact?: string; phone?: string; email?: string; taxId?: string; address?: string };
  branch?: string;
  createdAt?: string;
  expectedDate?: string;
  currency?: string;
  note?: string;
  cancellationReason?: string;
  closureReason?: string;
  lines: Array<{ id: string; description: string; sku?: string; unit?: string; ordered: number; received?: number; unitCost?: number | null }>;
  onClose: () => void;
}

const quantity = (number: number) => new Intl.NumberFormat('es-EC', { maximumFractionDigits: 3 }).format(number);

export function PurchaseOrderDocument({ code, status, brandName, supplier, branch, createdAt, expectedDate, currency = 'USD', note, cancellationReason, closureReason, lines, onClose }: PurchaseOrderDocumentProps) {
  const money = (amount: number) => new Intl.NumberFormat('es-EC', { style: 'currency', currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD' }).format(amount);
  const unknownCosts = lines.filter(line => line.unitCost == null || !Number.isFinite(line.unitCost)).length;
  const knownTotal = lines.reduce((sum, line) => sum + (line.unitCost != null && Number.isFinite(line.unitCost) ? line.ordered * line.unitCost : 0), 0);
  const hasReceived = lines.some(line => line.received != null);
  return (
    <DocumentImageModal title="Orden de compra" code={code} brandName={brandName} onClose={onClose}>
      <dl>
        <div><dt>Proveedor</dt><dd>{supplier.name || 'Proveedor no disponible'}</dd></div>
        {status && <div><dt>Estado</dt><dd>{status}</dd></div>}
        {supplier.contact && <div><dt>Contacto</dt><dd>{supplier.contact}</dd></div>}
        {supplier.taxId && <div><dt>RUC</dt><dd>{supplier.taxId}</dd></div>}
        {supplier.phone && <div><dt>Teléfono</dt><dd>{supplier.phone}</dd></div>}
        {supplier.email && <div><dt>Correo</dt><dd>{supplier.email}</dd></div>}
        {supplier.address && <div><dt>Dirección del proveedor</dt><dd>{supplier.address}</dd></div>}
        {branch && <div><dt>Sucursal</dt><dd>{branch}</dd></div>}
        {createdAt && <div><dt>Fecha de emisión</dt><dd>{createdAt}</dd></div>}
        {expectedDate && <div><dt>Fecha prevista de recepción</dt><dd>{expectedDate}</dd></div>}
      </dl>
      <section>
        <h2>Artículos de la orden</h2>
        <div className="table-wrap purchase-document-table">
          <table>
            <thead><tr><th>Artículo / SKU</th><th>Cantidad solicitada</th>{hasReceived && <th>Recibida / pendiente</th>}<th>Costo unitario</th><th>Importe</th></tr></thead>
            <tbody>{lines.map(line => (
              <tr key={line.id}>
                <td><b>{line.description}</b>{line.sku && <p>{line.sku}</p>}</td>
                <td>{quantity(line.ordered)} {line.unit}</td>
                {hasReceived && <td>{line.received == null ? '—' : <>{quantity(line.received)} / {quantity(Math.max(0, line.ordered - line.received))} {line.unit}</>}</td>}
                <td>{line.unitCost == null || !Number.isFinite(line.unitCost) ? 'Pendiente' : money(line.unitCost)}</td>
                <td>{line.unitCost == null || !Number.isFinite(line.unitCost) ? 'Pendiente' : money(line.ordered * line.unitCost)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {!lines.length && <p>La orden no contiene artículos.</p>}
      </section>
      <p className="doc-total">{unknownCosts ? 'Subtotal con costos registrados' : 'Total de la orden'} · {money(knownTotal)} {currency}</p>
      {unknownCosts > 0 && <p className="doc-footnote">{unknownCosts} {unknownCosts === 1 ? 'artículo tiene' : 'artículos tienen'} costo pendiente de confirmar.</p>}
      {(note || cancellationReason || closureReason) && <section><h2>Notas y condiciones</h2>
        {note && <p>{note}</p>}
        {cancellationReason && <p><b>Motivo de cancelación:</b> {cancellationReason}</p>}
        {closureReason && <p><b>Motivo de cierre parcial:</b> {closureReason}</p>}
      </section>}
    </DocumentImageModal>
  );
}

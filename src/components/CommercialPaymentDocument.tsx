import { formatMoney } from '../app/workspace';
import { DocumentImageModal } from './DocumentImageModal';

interface ReceiptLine { key: string; title: string; description?: string; finishingDetails?: string[]; quantity: number | null; unit: string; lineTotal: number | null }
interface ReceiptPayment { id?: string; date: string; method: string; reference?: string; note?: string; amount: number }
export interface CommercialPaymentDocumentProps {
  code: string;
  customerName: string;
  customerPhone?: string;
  branchName?: string;
  createdAt: string;
  status: string;
  lineRows: ReceiptLine[];
  payments: ReceiptPayment[];
  allPayments: boolean;
  saleTotal: number | null;
  subtotal?: number | null;
  discount?: number | null;
  shipping?: number | null;
  tax?: number | null;
  paid: number;
  balance: number | null;
  onClose: () => void;
}
export function CommercialPaymentDocument({ code, customerName, customerPhone, branchName, createdAt, status, lineRows, payments, allPayments, saleTotal, subtotal, discount, shipping, tax, paid, balance, onClose }: CommercialPaymentDocumentProps) {
  return (
        <DocumentImageModal title="Comprobante de pago" code={code}
          onClose={onClose}>
          <dl>
            <div><dt>Cliente</dt><dd>{customerName}</dd></div>
            <div><dt>Fecha de venta</dt><dd>{createdAt}</dd></div>
            <div><dt>Estado de venta</dt><dd>{status}</dd></div>
            {branchName && <div><dt>Sucursal</dt><dd>{branchName}</dd></div>}
            {customerPhone && <div><dt>Teléfono</dt><dd>{customerPhone}</dd></div>}
          </dl>
          <section>
            <h2>Detalle de la venta</h2>
            <div className="table-wrap"><table><thead><tr><th>Producto / servicio</th><th>Cantidad</th><th>Importe</th></tr></thead><tbody>
              {lineRows.map((line) => <tr key={line.key}><td><b>{line.title}</b>{line.description && line.description !== line.title && <p>{line.description}</p>}{line.finishingDetails?.map((detail,index) => <p key={index}>{detail}</p>)}</td><td>{line.quantity ?? '—'} {line.unit}</td><td>{line.lineTotal === null ? '—' : formatMoney(line.lineTotal)}</td></tr>)}
            </tbody></table></div>
          </section>
          <section>
            <h2>{allPayments ? 'Pagos registrados' : 'Pago seleccionado'}</h2>
            <div className="table-wrap"><table><thead><tr><th>Fecha y método</th><th>Referencia / nota</th><th>Monto</th></tr></thead><tbody>
              {payments.map((payment, index) => (
                <tr key={payment.id || index}><td>{payment.date} · {payment.method}</td><td>{[payment.reference, payment.note].filter(Boolean).join(' · ') || '—'}</td><td>{formatMoney(payment.amount)}</td></tr>
              ))}
            </tbody></table></div>
            {!payments.length && <p>No hay pagos registrados.</p>}
          </section>
          <dl>
            {subtotal != null && <div><dt>Subtotal</dt><dd>{formatMoney(subtotal)}</dd></div>}
            {discount != null && discount > 0 && <div><dt>Descuento</dt><dd>{formatMoney(discount)}</dd></div>}
            {shipping != null && shipping > 0 && <div><dt>Envío</dt><dd>{formatMoney(shipping)}</dd></div>}
            {tax != null && <div><dt>IVA</dt><dd>{formatMoney(tax)}</dd></div>}
            <div><dt>Total de venta</dt><dd>{saleTotal === null ? '—' : formatMoney(saleTotal)}</dd></div>
            <div><dt>Abonado acumulado</dt><dd>{formatMoney(paid)}</dd></div>
            <div><dt>Saldo pendiente</dt><dd>{balance === null ? '—' : formatMoney(balance)}</dd></div>
          </dl>
          <p className="doc-footnote">Comprobante interno de los pagos registrados. No sustituye un comprobante tributario.</p>
        </DocumentImageModal>
  );
}

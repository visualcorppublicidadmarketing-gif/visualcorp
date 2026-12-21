import type { FinancialReportData } from '../../components/FinancialReportDocument';
import type { CashMonitorSessionDetail } from '../../lib/adminCashSalesControl';

export type CashClosureRecord = {
  id: string;
  branch: string;
  register?: string;
  responsible?: string;
  openedAt?: string | null;
  closedAt?: string | null;
  status: string;
  opening?: number | string | null;
  expected?: number | string | null;
  counted?: number | string | null;
  difference?: number | string | null;
  note?: string | null;
};

const dateTime = (value?: string | null) => value
  ? new Intl.DateTimeFormat('es-EC',{timeZone:'America/Guayaquil',dateStyle:'medium',timeStyle:'short'}).format(new Date(value))
  : '—';
const cashMoney = (value?: number | string | null) => value == null || value === '' || !Number.isFinite(Number(value))
  ? '—' : new Intl.NumberFormat('es-EC',{style:'currency',currency:'USD'}).format(Number(value));
const methodLabel = (method: string) => ({cash:'Efectivo',transfer:'Transferencia',card:'Tarjeta',other:'Otro'})[method] || method;

export function cashClosureReport(record: CashClosureRecord, detail?: CashMonitorSessionDetail): FinancialReportData {
  const closed = record.status === 'closed';
  const report: FinancialReportData = {
    title: closed ? 'Cierre de caja' : 'Reporte de turno de caja',
    code: record.id,
    facts: [
      {label:'Sucursal',value:record.branch},
      {label:'Caja',value:record.register || 'Sin asignar'},
      {label:'Estado',value:closed?'Cerrada':'Abierta'},
      {label:'Responsable',value:record.responsible || '—'},
      {label:'Apertura',value:dateTime(record.openedAt)},
      {label:'Cierre',value:dateTime(record.closedAt)},
      {label:'Fondo inicial',value:cashMoney(record.opening)},
      {label:closed?'Efectivo esperado al cierre':'Efectivo esperado al momento',value:cashMoney(record.expected)},
      {label:'Efectivo contado',value:cashMoney(record.counted)},
      {label:'Diferencia',value:cashMoney(record.difference)},
      {label:'Nota de cierre',value:record.note || '—'},
    ],
    notes: ['Diferencia = efectivo contado menos efectivo esperado.'],
  };
  if (detail) {
    const totals = detail.live_totals;
    report.tables = [
      {title:'Detalle de cuadre consultado',columns:['Concepto','Importe'],rows:[
        ['Ventas en efectivo',cashMoney(totals.cash_sales_total)],['Entradas manuales',cashMoney(totals.movements_in)],
        ['Salidas manuales',cashMoney(totals.movements_out)],['Transferencias',cashMoney(totals.transfer_sales_total)],
        ['Tarjetas',cashMoney(totals.card_sales_total)],['Otros medios',cashMoney(totals.other_sales_total)],
        ['Esperado recalculado',cashMoney(totals.expected_cash)],
      ],note:closed?'El esperado registrado al cierre se conserva en el encabezado. El cuadre consultado refleja los movimientos disponibles actualmente.':undefined},
      {title:'Ventas vinculadas',columns:['Venta / estado','Cliente','Asesora','Fecha','Total venta','Efectivo del turno','Otros medios'],rows:detail.linked_sales.map(sale=>[
        [sale.sale_code,sale.status].join(' · '),sale.customer_name,sale.advisor_name,dateTime(sale.created_at),cashMoney(sale.total),cashMoney(sale.cash_in_session),cashMoney(sale.non_cash_total),
      ])},
      {title:'Movimientos manuales',columns:['Fecha','Tipo','Motivo / estado','Responsable','Importe'],rows:detail.movements.map(move=>[
        dateTime(move.created_at),move.direction==='in'?'Entrada':'Salida',[move.reason,move.voided?'Anulado'+(move.void_reason?' · '+move.void_reason:''):'Vigente'].join(' · '),move.created_by_name,cashMoney(move.amount),
      ])},
      {title:'Historial de auditoría',columns:['Fecha','Acción','Motivo','Responsable'],rows:detail.audits.map(audit=>[dateTime(audit.created_at),audit.action,audit.reason,audit.created_by_name])},
    ];
  }
  return report;
}

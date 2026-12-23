import { useMemo, useState } from 'react';
import { AlertTriangle, FileSpreadsheet } from 'lucide-react';
import {
  detectOrderDiscrepancies,
  matchBankTransfers,
  parseBankStatementCsv,
  type OrderDiscrepancyInput,
  type SystemTransferPayment,
} from './financeControlModel';
import './finance-control-panel.css';

const money = (cents: number) => new Intl.NumberFormat('es-EC', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}).format(cents / 100);

type Props = {
  systemTransfers: SystemTransferPayment[];
  discrepancyRecords: OrderDiscrepancyInput[];
};

const MATCH_LABELS: Record<'exact' | 'probable' | 'unmatched', string> = {
  exact: 'Exacta',
  probable: 'Probable',
  unmatched: 'Sin coincidencia',
};

export function FinanceControlPanel({ systemTransfers, discrepancyRecords }: Props) {
  const [tab, setTab] = useState<'transfers' | 'discrepancies'>('transfers');
  const [csvText, setCsvText] = useState('');

  const matchResults = useMemo(() => {
    const bankRows = parseBankStatementCsv(csvText);
    if (!bankRows.length) return [];
    return matchBankTransfers({ bankRows, systemTransfers, dateWindowDays: 3 });
  }, [csvText, systemTransfers]);

  const discrepancies = useMemo(
    () => detectOrderDiscrepancies(discrepancyRecords),
    [discrepancyRecords],
  );

  return (
    <section className="panel fin-ctrl" aria-labelledby="fin-ctrl-title">
      <div className="fin-ctrl-head">
        <div>
          <h2 id="fin-ctrl-title">Control de transferencias y diferencias</h2>
          <p>Las coincidencias bancarias son sugerencias para revisión humana; nunca modifican pagos automáticamente.</p>
        </div>
        <div className="fin-ctrl-tabs" role="tablist" aria-label="Herramientas de control">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'transfers'}
            className={tab === 'transfers' ? 'is-active' : ''}
            onClick={() => setTab('transfers')}
          >
            <FileSpreadsheet size={15} strokeWidth={1.6} aria-hidden="true" />
            Conciliación
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'discrepancies'}
            className={tab === 'discrepancies' ? 'is-active' : ''}
            onClick={() => setTab('discrepancies')}
          >
            <AlertTriangle size={15} strokeWidth={1.6} aria-hidden="true" />
            Diferencias ({discrepancies.length})
          </button>
        </div>
      </div>

      {tab === 'transfers' ? (
        <div className="fin-ctrl-body">
          <label className="fin-ctrl-label" htmlFor="fin-ctrl-csv">
            Pegar extracto CSV autorizado (columnas: fecha, referencia, monto, descripción)
          </label>
          <textarea
            id="fin-ctrl-csv"
            rows={4}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="2026-12-20;TRF-001;125.50;Transferencia cliente"
          />
          {matchResults.length > 0 ? (
            <div className="table-wrap fin-ctrl-table-wrap">
              <table className="fin-ctrl-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Referencia banco</th>
                    <th className="is-num">Importe</th>
                    <th>Estado</th>
                    <th>Sugerencia</th>
                  </tr>
                </thead>
                <tbody>
                  {matchResults.map((res) => (
                    <tr key={res.bankRow.id}>
                      <td className="is-mono">{res.bankRow.date}</td>
                      <td>{res.bankRow.reference || '—'}</td>
                      <td className="is-num">{money(res.bankRow.amountCents)}</td>
                      <td>
                        <span className={`fin-ctrl-badge is-${res.status}`}>
                          {MATCH_LABELS[res.status]}
                        </span>
                      </td>
                      <td>
                        {res.matchedPayment ? `${res.matchedPayment.saleCode} · ${res.reason}` : res.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="fin-ctrl-empty">
              Pega líneas de tu extracto bancario para sugerir coincidencias frente a {systemTransfers.length} transferencias registradas.
            </p>
          )}
        </div>
      ) : (
        <div className="fin-ctrl-body">
          {discrepancies.length > 0 ? (
            <div className="table-wrap fin-ctrl-table-wrap">
              <table className="fin-ctrl-table">
                <thead>
                  <tr>
                    <th>Venta</th>
                    <th>Cliente</th>
                    <th>Detalle</th>
                    <th className="is-num">Diferencia</th>
                  </tr>
                </thead>
                <tbody>
                  {discrepancies.map((item) => (
                    <tr key={item.id}>
                      <td className="is-mono">{item.saleCode}</td>
                      <td>{item.customerName}</td>
                      <td>{item.summary}</td>
                      <td className="is-num is-strong">{money(Math.abs(item.amountDiffCents))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="fin-ctrl-empty">No se detectaron discrepancias en los registros cargados.</p>
          )}
        </div>
      )}
    </section>
  );
}

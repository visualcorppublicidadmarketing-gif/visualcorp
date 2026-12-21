import { useState } from 'react';
import { FileText } from 'lucide-react';
import { DocumentImageModal } from './DocumentImageModal';

type Cell = string | number | null | undefined;
export interface FinancialReportTable {
  title: string;
  columns: string[];
  rows: Cell[][];
  note?: string;
}
export interface FinancialReportData {
  title: string;
  code: string;
  facts?: Array<{ label: string; value: Cell }>;
  tables?: FinancialReportTable[];
  notes?: string[];
}

export function FinancialReportDocument({ report, onClose }: { report: FinancialReportData; onClose: () => void }) {
  // Keep all columns readable in the exported image; the preview scrolls each wide table independently.
  const width = Math.max(860, ...((report.tables || []).map(table => table.columns.length * 104 + 84)));
  return (
    <DocumentImageModal title={report.title} code={report.code} exportWidth={width} onClose={onClose}>
      {!!report.facts?.length && <dl>{report.facts.map((fact, index) => (
        <div key={index}><dt>{fact.label}</dt><dd>{fact.value ?? '—'}</dd></div>
      ))}</dl>}
      {report.tables?.map((table, index) => (
        <section key={index}>
          <h2>{table.title} · {table.rows.length} {table.rows.length === 1 ? 'registro' : 'registros'}</h2>
          {table.note && <p className="doc-footnote">{table.note}</p>}
          {!!table.rows.length ? <div className="table-wrap financial-report-table">
            <table style={{ minWidth: Math.max(400, table.columns.length * 100) }}>
              <thead><tr>{table.columns.map((column, index) => <th key={index} scope="col">{column}</th>)}</tr></thead>
              <tbody>{table.rows.map((row, index) => <tr key={index}>
                {table.columns.map((_, cellIndex) => <td key={cellIndex}>{row[cellIndex] ?? '—'}</td>)}
              </tr>)}</tbody>
            </table>
          </div> : <p>Sin registros para este alcance.</p>}
        </section>
      ))}
      {report.notes?.filter(Boolean).map((note, index) => <p className="doc-footnote" key={index}>{note}</p>)}
    </DocumentImageModal>
  );
}

export function FinancialReportButton({ buildReport, disabled, label = 'Ver reporte', className = 'button button-outline' }: {
  buildReport: () => FinancialReportData;
  disabled?: boolean;
  label?: string;
  className?: string;
}) {
  const [report, setReport] = useState<FinancialReportData | null>(null);
  return <>
    <button type="button" className={className} disabled={disabled} onClick={() => setReport(buildReport())}>
      <FileText size={15} aria-hidden="true"/> {label}
    </button>
    {report && <FinancialReportDocument report={report} onClose={() => setReport(null)} />}
  </>;
}

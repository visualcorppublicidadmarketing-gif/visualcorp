export type BankStatementRow = {
  id: string;
  date: string;
  reference: string;
  amountCents: number;
  description: string;
};

export type SystemTransferPayment = {
  id: string;
  saleCode: string;
  date: string;
  reference: string;
  amountCents: number;
};

export type TransferMatchResult = {
  bankRow: BankStatementRow;
  status: 'exact' | 'probable' | 'unmatched';
  matchedPayment: SystemTransferPayment | null;
  reason: string;
};

export function parseBankStatementCsv(csvText: string): BankStatementRow[] {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const rows: BankStatementRow[] = [];
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const sep = line.includes(';') ? ';' : ',';
    const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 3) continue;

    // Skip header row if detected
    if (idx === 0 && /fecha|date/i.test(cols[0])) continue;

    const date = cols[0].slice(0, 10);
    const reference = cols[1] || '';
    const numeric = Number(cols[2].replace(/\$/g, '').replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(numeric) || numeric <= 0) continue;

    rows.push({
      id: `bank-${idx + 1}`,
      date,
      reference,
      amountCents: Math.round(numeric * 100),
      description: cols[3] || '',
    });
  }

  return rows;
}

function dayDiff(a: string, b: string): number {
  const msA = Date.parse(`${a.slice(0, 10)}T12:00:00Z`);
  const msB = Date.parse(`${b.slice(0, 10)}T12:00:00Z`);
  if (!Number.isFinite(msA) || !Number.isFinite(msB)) return 999;
  return Math.abs(Math.round((msA - msB) / 86_400_000));
}

function normRef(value: string): string {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function matchBankTransfers(params: {
  bankRows: BankStatementRow[];
  systemTransfers: SystemTransferPayment[];
  dateWindowDays?: number;
}): TransferMatchResult[] {
  const windowDays = params.dateWindowDays ?? 3;
  const usedPaymentIds = new Set<string>();

  return params.bankRows.map((bankRow) => {
    const bankRef = normRef(bankRow.reference);

    // 1. Exact match: same amount AND matching non-empty reference
    const exact = bankRef
      ? params.systemTransfers.find((p) => (
        !usedPaymentIds.has(p.id)
        && p.amountCents === bankRow.amountCents
        && normRef(p.reference) !== ''
        && (normRef(p.reference) === bankRef || normRef(p.reference).includes(bankRef) || bankRef.includes(normRef(p.reference)))
      ))
      : undefined;

    if (exact) {
      usedPaymentIds.add(exact.id);
      return {
        bankRow,
        status: 'exact',
        matchedPayment: exact,
        reason: 'Referencia e importe coinciden exactamente',
      };
    }

    // 2. Probable match: same amount within date window
    const probable = params.systemTransfers.find((p) => (
      !usedPaymentIds.has(p.id)
      && p.amountCents === bankRow.amountCents
      && dayDiff(p.date, bankRow.date) <= windowDays
    ));

    if (probable) {
      usedPaymentIds.add(probable.id);
      return {
        bankRow,
        status: 'probable',
        matchedPayment: probable,
        reason: `Mismo importe dentro de ${windowDays} días (verificar referencia)`,
      };
    }

    return {
      bankRow,
      status: 'unmatched',
      matchedPayment: null,
      reason: 'Sin transferencia coincidente registrada en POS/Finanzas',
    };
  });
}

export type OrderDiscrepancyInput = {
  saleId: string;
  saleCode: string;
  customerName: string;
  quoteTotalCents?: number | null;
  saleTotalCents: number;
  collectedNetCents: number;
  delivered?: boolean;
};

export type OrderDiscrepancy = {
  id: string;
  saleId: string;
  saleCode: string;
  customerName: string;
  kind: 'quote_vs_sale' | 'delivered_with_balance' | 'overpaid_credit';
  severity: 'high' | 'medium';
  amountDiffCents: number;
  summary: string;
};

export function detectOrderDiscrepancies(records: OrderDiscrepancyInput[]): OrderDiscrepancy[] {
  const alerts: OrderDiscrepancy[] = [];

  for (const rec of records) {
    const balanceCents = rec.saleTotalCents - rec.collectedNetCents;

    if (rec.quoteTotalCents != null && rec.quoteTotalCents > 0 && Math.abs(rec.saleTotalCents - rec.quoteTotalCents) >= 100) {
      alerts.push({
        id: `qvs:${rec.saleId}`,
        saleId: rec.saleId,
        saleCode: rec.saleCode,
        customerName: rec.customerName,
        kind: 'quote_vs_sale',
        severity: 'high',
        amountDiffCents: rec.saleTotalCents - rec.quoteTotalCents,
        summary: 'El total vendido difiere de la cotización aprobada',
      });
    }

    if (rec.delivered && balanceCents > 0) {
      alerts.push({
        id: `dwb:${rec.saleId}`,
        saleId: rec.saleId,
        saleCode: rec.saleCode,
        customerName: rec.customerName,
        kind: 'delivered_with_balance',
        severity: 'high',
        amountDiffCents: balanceCents,
        summary: 'Trabajo entregado con saldo pendiente por cobrar',
      });
    }

    if (balanceCents < -1) {
      alerts.push({
        id: `ovp:${rec.saleId}`,
        saleId: rec.saleId,
        saleCode: rec.saleCode,
        customerName: rec.customerName,
        kind: 'overpaid_credit',
        severity: 'medium',
        amountDiffCents: Math.abs(balanceCents),
        summary: 'Saldo a favor detectado (revisar devolución o compensación)',
      });
    }
  }

  return alerts.sort((a, b) => {
    const sev = { high: 0, medium: 1 };
    return sev[a.severity] - sev[b.severity] || b.amountDiffCents - a.amountDiffCents || a.saleCode.localeCompare(b.saleCode);
  });
}

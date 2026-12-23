export type QuoteFollowUpInput = {
  id: string;
  amount: number;
  status: string;
  updatedAt: string;
  touchpointsCount?: number;
  clientReplied?: boolean;
};

export function scoreQuoteFollowUp(quote: QuoteFollowUpInput, nowIso?: string): {
  score: number;
  priority: 'alta' | 'media' | 'baja';
  reasons: string[];
  nextAction: string;
} {
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  const updatedMs = Date.parse(quote.updatedAt);
  const daysSinceUpdate = Number.isFinite(updatedMs) && Number.isFinite(nowMs)
    ? Math.max(0, Math.floor((nowMs - updatedMs) / 86400000))
    : 0;

  let score = 20;
  const reasons: string[] = [];

  if (quote.clientReplied) {
    score += 30;
    reasons.push('Cliente respondió');
  }
  const touches = Math.max(0, Number(quote.touchpointsCount) || 0);
  if (touches >= 2) {
    score += 15;
    reasons.push(`${touches} interacciones registradas`);
  }
  if (quote.amount >= 200) {
    score += 20;
    reasons.push('Monto comercial relevante');
  } else if (quote.amount >= 75) {
    score += 10;
  }
  if (daysSinceUpdate <= 2) {
    score += 15;
    reasons.push('Actividad reciente');
  } else if (daysSinceUpdate >= 7) {
    score -= 10;
    reasons.push(`Sin movimiento hace ${daysSinceUpdate} días`);
  }

  const bounded = Math.max(0, Math.min(100, score));
  const priority: 'alta' | 'media' | 'baja' = bounded >= 65 ? 'alta' : bounded >= 40 ? 'media' : 'baja';
  const nextAction = priority === 'alta'
    ? 'Contactar hoy para confirmar cierre o anticipo.'
    : priority === 'media'
      ? 'Enviar seguimiento breve con validez de tarifa.'
      : 'Agendar recordatorio o clasificar motivo si se enfrió.';

  return { score: bounded, priority, reasons, nextAction };
}

export function detectInactiveCustomers(
  customers: readonly Record<string, any>[],
  sales: readonly Record<string, any>[],
  thresholdDays = 45,
  nowIso?: string,
): Array<{ customerId: string; name: string; orderCount: number; daysInactive: number; lastOrderAt: string }> {
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  const byCustomer = new Map<string, { count: number; lastMs: number; lastIso: string }>();

  for (const sale of sales) {
    const cid = String(sale.customer_id || sale.customerId || '').trim();
    if (!cid) continue;
    const status = String(sale.status || '').toLowerCase();
    if (status === 'void' || status === 'cancelled' || status === 'canceled') continue;
    const rawDate = String(sale.created_at || sale.date || '');
    const ms = Date.parse(rawDate);
    if (!Number.isFinite(ms)) continue;
    const current = byCustomer.get(cid);
    if (!current) {
      byCustomer.set(cid, { count: 1, lastMs: ms, lastIso: rawDate });
    } else {
      current.count += 1;
      if (ms > current.lastMs) {
        current.lastMs = ms;
        current.lastIso = rawDate;
      }
    }
  }

  const inactive: Array<{ customerId: string; name: string; orderCount: number; daysInactive: number; lastOrderAt: string }> = [];
  for (const customer of customers) {
    const cid = String(customer.id || '').trim();
    const stats = byCustomer.get(cid);
    if (!stats || stats.count < 2) continue;
    const daysInactive = Math.floor((nowMs - stats.lastMs) / 86400000);
    if (daysInactive >= thresholdDays) {
      inactive.push({
        customerId: cid,
        name: String(customer.full_name || customer.name || 'Cliente'),
        orderCount: stats.count,
        daysInactive,
        lastOrderAt: stats.lastIso,
      });
    }
  }

  return inactive.sort((a, b) => b.daysInactive - a.daysInactive || b.orderCount - a.orderCount);
}

export type LostSaleReasonKey = 'precio' | 'plazo' | 'disponibilidad' | 'seguimiento' | 'otro';

export function summarizeLostSaleReasons(
  lostItems: ReadonlyArray<{ lostReason?: string | null; amount?: number }>,
): {
  totalLostCount: number;
  totalLostAmount: number;
  breakdown: Array<{ reason: LostSaleReasonKey; count: number; amount: number; sharePct: number }>;
  topReason: LostSaleReasonKey | null;
} {
  const counts = new Map<LostSaleReasonKey, { count: number; amount: number }>();
  let totalLostAmount = 0;

  for (const item of lostItems) {
    const raw = String(item.lostReason || '').toLowerCase();
    const key: LostSaleReasonKey = raw.includes('precio') || raw.includes('caro')
      ? 'precio'
      : raw.includes('plazo') || raw.includes('tiempo') || raw.includes('entrega')
        ? 'plazo'
        : raw.includes('stock') || raw.includes('disponib')
          ? 'disponibilidad'
          : raw.includes('seguim') || raw.includes('respuesta')
            ? 'seguimiento'
            : 'otro';
    const amount = Math.max(0, Number(item.amount) || 0);
    totalLostAmount += amount;
    const prev = counts.get(key) || { count: 0, amount: 0 };
    counts.set(key, { count: prev.count + 1, amount: prev.amount + amount });
  }

  const totalLostCount = lostItems.length;
  const breakdown = [...counts.entries()]
    .map(([reason, data]) => ({
      reason,
      count: data.count,
      amount: Math.round((data.amount + Number.EPSILON) * 100) / 100,
      sharePct: totalLostCount > 0 ? Math.round((data.count / totalLostCount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.count - a.count || b.amount - a.amount);

  return {
    totalLostCount,
    totalLostAmount: Math.round((totalLostAmount + Number.EPSILON) * 100) / 100,
    breakdown,
    topReason: breakdown[0]?.reason ?? null,
  };
}

export function evaluateCommercialDiscountException(input: {
  discountPercent: number;
  maxAutoPercent?: number;
  reason?: string;
  approverRole?: string | null;
}): {
  requiresApproval: boolean;
  approved: boolean;
  status: 'auto_approved' | 'approved_by_role' | 'needs_approval' | 'missing_reason';
  message: string;
} {
  const pct = Math.max(0, Number(input.discountPercent) || 0);
  const maxAuto = Math.max(0, input.maxAutoPercent ?? 10);
  const hasReason = String(input.reason || '').trim().length >= 3;
  const role = String(input.approverRole || '').toLowerCase();
  const canApprove = ['owner', 'admin', 'manager'].includes(role);

  if (pct <= maxAuto) {
    return {
      requiresApproval: false,
      approved: true,
      status: 'auto_approved',
      message: 'Dentro del margen automático autorizado.',
    };
  }
  if (!hasReason) {
    return {
      requiresApproval: true,
      approved: false,
      status: 'missing_reason',
      message: 'Indica el motivo del descuento especial antes de solicitar aprobación.',
    };
  }
  if (canApprove) {
    return {
      requiresApproval: true,
      approved: true,
      status: 'approved_by_role',
      message: `Excepción de ${pct}% autorizada por ${role}.`,
    };
  }
  return {
    requiresApproval: true,
    approved: false,
    status: 'needs_approval',
    message: `El descuento de ${pct}% supera el ${maxAuto}% automático y requiere autorización de gerencia.`,
  };
}

const cleanText = (value: unknown) =>
  String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const cleanDigits = (value: unknown) => String(value || '').replace(/\D/g, '');

export function findDuplicateCustomerCandidates(
  candidate: { fullName?: string; phone?: string; email?: string; documentReference?: string },
  existingCustomers: readonly Record<string, any>[],
): Array<{ id: string; name: string; matchedBy: string[] }> {
  const name = cleanText(candidate.fullName);
  const phone = cleanDigits(candidate.phone);
  const email = cleanText(candidate.email);
  const doc = cleanDigits(candidate.documentReference);

  const matches: Array<{ id: string; name: string; matchedBy: string[] }> = [];
  for (const row of existingCustomers) {
    const matchedBy: string[] = [];
    if (doc.length >= 6 && cleanDigits(row.document_reference || row.documentReference) === doc) matchedBy.push('identificación');
    if (phone.length >= 7 && cleanDigits(row.phone).endsWith(phone.slice(-7))) matchedBy.push('teléfono');
    if (email.length >= 5 && cleanText(row.email) === email) matchedBy.push('correo');
    if (name.length >= 5 && cleanText(row.full_name || row.name) === name) matchedBy.push('nombre');
    if (matchedBy.length > 0) {
      matches.push({ id: String(row.id || ''), name: String(row.full_name || row.name || 'Cliente'), matchedBy });
    }
  }
  return matches;
}

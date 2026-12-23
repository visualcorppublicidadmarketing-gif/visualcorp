export interface BatchQuoteDeleteSkippedItem {
  id?: string;
  code?: string | null;
  reason?: string;
}

export interface BatchQuoteDeleteResult {
  deleted_ids?: string[];
  deleted_count?: number;
  skipped?: BatchQuoteDeleteSkippedItem[];
}

export function toggleQuoteSelection(selectedIds: string[], quoteId: string): string[] {
  if (!quoteId) return selectedIds;
  return selectedIds.includes(quoteId)
    ? selectedIds.filter((id) => id !== quoteId)
    : [...selectedIds, quoteId];
}

export function toggleSelectAllQuotes(
  selectedIds: string[],
  visibleIds: string[],
  lockedQuoteId?: string
): string[] {
  const selectable = [...new Set(visibleIds.filter((id) => Boolean(id) && id !== lockedQuoteId))];
  if (!selectable.length) return selectedIds.filter((id) => id !== lockedQuoteId);
  const allSelected = selectable.every((id) => selectedIds.includes(id));
  if (allSelected) {
    const selectableSet = new Set(selectable);
    return selectedIds.filter((id) => !selectableSet.has(id));
  }
  return [...new Set([...selectedIds.filter((id) => id !== lockedQuoteId), ...selectable])];
}

export function summarizeBatchQuoteDeleteResult(result: BatchQuoteDeleteResult | null | undefined): string {
  const deletedCount = Number(result?.deleted_count ?? result?.deleted_ids?.length ?? 0);
  const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
  const skippedCount = skipped.length;

  if (deletedCount > 0 && skippedCount === 0) {
    return deletedCount === 1
      ? 'Cotización eliminada.'
      : `${deletedCount} cotizaciones eliminadas.`;
  }

  if (deletedCount > 0 && skippedCount > 0) {
    const base = deletedCount === 1
      ? '1 cotización eliminada'
      : `${deletedCount} cotizaciones eliminadas`;
    const skippedLabel = skippedCount === 1
      ? '1 omitida por vínculo o permiso.'
      : `${skippedCount} omitidas por vínculo o permiso.`;
    return `${base} · ${skippedLabel}`;
  }

  if (skippedCount > 0) {
    const first = skipped[0];
    const detail = first?.reason ? `: ${first.reason}` : '.';
    return skippedCount === 1
      ? `No se pudo eliminar la cotización seleccionada${detail}`
      : `No se pudieron eliminar las ${skippedCount} cotizaciones seleccionadas${detail}`;
  }

  return 'No se eliminaron cotizaciones.';
}

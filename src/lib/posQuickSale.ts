export function selectPOSQuickAccessItems<T extends {
  id: string;
  confirmed?: boolean;
  published?: boolean;
}>(
  catalog: readonly T[],
  favoriteIds: ReadonlySet<string>,
  isService: (item: T) => boolean,
): T[] {
  const favorites = catalog.filter((item) => favoriteIds.has(item.id));
  if (favorites.length) return favorites;

  return catalog
    .filter((item) => !isService(item) && (item.confirmed || item.published))
    .slice(0, 6);
}

export function prefillPrimaryPaymentAmount<T extends { amount: string }>(
  payments: T[],
  exactTotal: number,
): T[] {
  if (!payments.length || String(payments[0].amount ?? '').trim()) return payments;

  return payments.map((payment, index) => index === 0
    ? { ...payment, amount: exactTotal.toFixed(2) }
    : payment);
}

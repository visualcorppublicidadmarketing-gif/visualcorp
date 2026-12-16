export type RateFilter = 'all' | 'normal' | 'corporativo' | 'instalacion' | 'installationOnly';
type Price = number | string | null;
type Product = {
  price?: Price;
  corporatePrice?: Price;
  installPrice?: Price;
  optionPrices?: { price?: Price }[];
  tiers?: { min_qty?: Price; unit_price?: Price; install_unit_price?: Price; corporate_unit_price?: Price; option_prices?: {price?: Price}[] }[];
};
const positive = (value: Price | undefined) => Number.isFinite(Number(value)) && Number(value) > 0;
export function rateTier(filter: RateFilter) {
  return filter === 'corporativo' ? 'corporativo' : filter === 'instalacion' || filter === 'installationOnly' ? 'instalacion' : 'pvp';
}

export function previewRate(item: Product, filter: RateFilter) {
  const tier = rateTier(filter);
  const base = tier === 'corporativo' ? item.corporatePrice : tier === 'instalacion' ? item.installPrice : item.price;
  if (positive(base)) return { amount: Number(base), scaled: false };
  const prices = (item.tiers ?? []).filter(t => positive(t.min_qty)).flatMap(t =>
    tier === 'corporativo' ? [t.corporate_unit_price] : tier === 'instalacion' ? [t.install_unit_price]
      : [t.unit_price, ...(t.option_prices ?? []).map(o => o.price)]);
  if (tier === 'pvp') prices.push(...(item.optionPrices ?? []).map(o => o.price));
  const amount = Math.min(...prices.filter(positive).map(Number));
  return { amount: Number.isFinite(amount) ? amount : 0, scaled: true };
}

export function matchesRate(item: Product, filter: RateFilter) {
  if (filter === 'all') return true;
  if (!previewRate(item, filter).amount) return false;
  if (filter === 'normal' || filter === 'installationOnly') {
    if (previewRate(item, 'corporativo').amount) return false;
    if (filter === 'normal' && previewRate(item, 'instalacion').amount) return false;
  }
  return true;
}
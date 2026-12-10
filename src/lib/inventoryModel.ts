import { normalizeInventoryIdentityKey } from './inventoryProductMetadata.mjs';

export type InventoryEntry = {
  id: string;
  remoteItemId?: string;
  name: string;
  description?: string;
  variantId?: string;
  variant?: string;
  sku?: string;
  variantSku?: string;
  category?: string;
  itemType?: string;
  tags?: string[];
  referenceImageUrl?: string;
  productImages?: Array<{ path?: string; url?: string; label?: string }>;
  branchId?: string | null;
  branch?: string;
  inventoryGroupId?: string | null;
  area?: string;
  location?: string;
  unit?: string;
  quantity?: number | string | null;
  reservedQuantity?: number | string | null;
  availableQuantity?: number | string | null;
  minimum?: number | string | null;
  minimumConfigured?: boolean;
  sourceStatus?: string;
  archived?: boolean;
  updatedAt?: string;
  consumedLast30Days?: number | null;
  lifetimeConsumed?: number | null;
};

export type InventoryStatus = 'Sin conteo' | 'Por verificar' | 'Sin disponible' | 'Mínimo pendiente' | 'Reponer' | 'En stock';
export type InventoryPriority = 'unavailable' | 'below' | 'minimum' | 'minimum_unconfigured' | 'unverified' | 'healthy';

const numberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '' || typeof value === 'boolean') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export function getInventoryBalance(item: InventoryEntry) {
  const physical = item.sourceStatus || !item.branchId ? null : numberOrNull(item.quantity);
  // Missing metrics are unknown. A physical count alone does not prove that nothing is reserved.
  const available = physical === null ? null : numberOrNull(item.availableQuantity);
  const reserved = available === null ? null : numberOrNull(item.reservedQuantity);
  const minimum = Math.max(0, numberOrNull(item.minimum) ?? 0);
  const minimumConfigured = item.minimumConfigured ?? minimum > 0;
  const toMinimum = available === null ? null : Math.max(0, Number((minimum - available).toFixed(6)));
  return { physical, reserved, available, minimum, minimumConfigured, toMinimum };
}

export function getInventoryStatus(item: InventoryEntry): InventoryStatus {
  const { physical, available, minimum, minimumConfigured } = getInventoryBalance(item);
  if (physical === null) return 'Sin conteo';
  if (available === null) return 'Por verificar';
  if (available <= 0) return 'Sin disponible';
  if (!minimumConfigured) return 'Mínimo pendiente';
  if (available <= minimum) return 'Reponer';
  return 'En stock';
}

export function getInventoryPriority(item: InventoryEntry): InventoryPriority {
  const { available, minimum, minimumConfigured } = getInventoryBalance(item);
  if (available === null) return 'unverified';
  if (available <= 0) return 'unavailable';
  if (!minimumConfigured) return 'minimum_unconfigured';
  if (available < minimum) return 'below';
  if (minimum > 0 && available === minimum) return 'minimum';
  return 'healthy';
}

export const inventoryStatusTone = (item: InventoryEntry) => {
  const priority = getInventoryPriority(item);
  return priority === 'unverified' || priority === 'minimum_unconfigured' ? 'pending' : priority === 'healthy' ? 'ok' : 'low';
};

export const needsInventoryReplenishment = (item: InventoryEntry) => !item.archived && !['healthy', 'unverified'].includes(getInventoryPriority(item));

export const normalizeInventorySearch = normalizeInventoryIdentityKey;

export type InventoryIdentityCandidate = {
  name?: unknown;
  variant?: unknown;
  sku?: unknown;
  variantSku?: unknown;
  branchId?: string | null;
  branch?: string;
  excludeRemoteItemId?: string | null;
  excludeVariantId?: string | null;
};

export type InventoryIdentityConflicts = {
  skuMatches: InventoryEntry[];
  nameVariantMatches: InventoryEntry[];
};

export type InventoryDuplicateGroup =
  | { kind: 'sku'; key: string; value: string; count: number; records: InventoryEntry[] }
  | { kind: 'name-variant'; key: string; name: string; variant: string; branchId: string | null; branch: string; count: number; records: InventoryEntry[] };

const inventoryBranchKey = (item: Pick<InventoryEntry, 'branchId' | 'branch'>) => {
  if (item.branchId) return `id:${String(item.branchId).trim().toLocaleLowerCase('en')}`;
  const branch = normalizeInventoryIdentityKey(item.branch);
  return branch ? `name:${branch}` : '';
};

const inventoryVariantIdentity = (item: InventoryEntry) => String(item.variantId || item.remoteItemId || item.id || '');
const inventoryItemIdentity = (item: InventoryEntry) => String(item.remoteItemId || item.id || '');

function uniqueInventoryBranchVariants(items: InventoryEntry[]) {
  const rows = new Map<string, InventoryEntry>();
  for (const item of items || []) {
    if (!item || item.archived) continue;
    const variant = inventoryVariantIdentity(item);
    const branch = inventoryBranchKey(item);
    const key = `${variant}\u0000${branch}`;
    if (!rows.has(key)) rows.set(key, item);
  }
  return [...rows.values()];
}

export function findInventoryIdentityConflicts(items: InventoryEntry[], candidate: InventoryIdentityCandidate): InventoryIdentityConflicts {
  const rows = uniqueInventoryBranchVariants(items || []);
  const targetCodes = [
    { value: candidate.sku, owner: candidate.excludeRemoteItemId ? `item:${candidate.excludeRemoteItemId}` : '' },
    { value: candidate.variantSku, owner: candidate.excludeVariantId ? `variant:${candidate.excludeVariantId}` : '' },
  ].map(code => ({ ...code, key: normalizeInventoryIdentityKey(code.value) })).filter(code => code.key);
  const skuMatches = new Map<string, InventoryEntry>();

  for (const item of rows) {
    const existingCodes = [
      { value: item.sku, owner: `item:${inventoryItemIdentity(item)}` },
      { value: item.variantSku, owner: `variant:${inventoryVariantIdentity(item)}` },
    ].map(code => ({ ...code, key: normalizeInventoryIdentityKey(code.value) })).filter(code => code.key);
    if (existingCodes.some(existing => targetCodes.some(target => existing.key === target.key && (!target.owner || target.owner !== existing.owner)))) {
      skuMatches.set(`${inventoryVariantIdentity(item)}\u0000${inventoryBranchKey(item)}`, item);
    }
  }

  const nameKey = normalizeInventoryIdentityKey(candidate.name);
  const proposedNameTargets = candidate.excludeRemoteItemId
    ? rows.filter(item => inventoryItemIdentity(item) === candidate.excludeRemoteItemId).map(item => ({
      branch: item.branch,
      branchId: item.branchId,
      variant: item.variantId === candidate.excludeVariantId ? candidate.variant : item.variant,
      excludeVariantId: item.variantId,
    }))
    : [{ branch: candidate.branch, branchId: candidate.branchId, variant: candidate.variant, excludeVariantId: candidate.excludeVariantId }];
  const nameVariantMatchesByOwner = new Map<string, InventoryEntry>();
  for (const target of proposedNameTargets) {
    const targetBranch = inventoryBranchKey(target);
    const variantKey = normalizeInventoryIdentityKey(target.variant);
    if (!nameKey || !targetBranch) continue;
    for (const item of rows) {
      if (inventoryBranchKey(item) !== targetBranch || item.variantId === target.excludeVariantId) continue;
      if (normalizeInventoryIdentityKey(item.name) !== nameKey || normalizeInventoryIdentityKey(item.variant) !== variantKey) continue;
      nameVariantMatchesByOwner.set(`${inventoryVariantIdentity(item)}\u0000${targetBranch}`, item);
    }
  }
  const nameVariantMatches = [...nameVariantMatchesByOwner.values()];

  return { skuMatches: [...skuMatches.values()], nameVariantMatches };
}

export function findInventoryDuplicateGroups(items: InventoryEntry[]): InventoryDuplicateGroup[] {
  const rows = uniqueInventoryBranchVariants(items || []);
  const skuOwners = new Map<string, { value: string; owners: Map<string, InventoryEntry> }>();
  const nameVariantOwners = new Map<string, { name: string; variant: string; branchId: string | null; branch: string; owners: Map<string, InventoryEntry> }>();

  for (const item of rows) {
    for (const code of [
      { value: item.sku, owner: `item:${inventoryItemIdentity(item)}` },
      { value: item.variantSku, owner: `variant:${inventoryVariantIdentity(item)}` },
    ]) {
      const key = normalizeInventoryIdentityKey(code.value);
      if (!key) continue;
      const group = skuOwners.get(key) || { value: String(code.value).trim(), owners: new Map<string, InventoryEntry>() };
      if (!group.owners.has(code.owner)) group.owners.set(code.owner, item);
      skuOwners.set(key, group);
    }

    const branchKey = inventoryBranchKey(item);
    const name = normalizeInventoryIdentityKey(item.name);
    const variant = normalizeInventoryIdentityKey(item.variant);
    if (!branchKey || !name) continue;
    const key = `${branchKey}\u0000${name}\u0000${variant}`;
    const group = nameVariantOwners.get(key) || {
      name: String(item.name || '').trim(),
      variant: String(item.variant || '').trim(),
      branchId: item.branchId || null,
      branch: String(item.branch || 'Sucursal sin nombre'),
      owners: new Map<string, InventoryEntry>(),
    };
    const owner = inventoryVariantIdentity(item);
    if (!group.owners.has(owner)) group.owners.set(owner, item);
    nameVariantOwners.set(key, group);
  }

  const groups: InventoryDuplicateGroup[] = [];
  for (const [key, group] of skuOwners) {
    if (group.owners.size > 1) {
      groups.push({ kind: 'sku', key: `sku:${key}`, value: group.value, count: group.owners.size, records: [...new Set(group.owners.values())] });
    }
  }
  for (const [key, group] of nameVariantOwners) {
    if (group.owners.size > 1) {
      groups.push({ kind: 'name-variant', key: `name-variant:${key}`, name: group.name, variant: group.variant, branchId: group.branchId, branch: group.branch, count: group.owners.size, records: [...group.owners.values()] });
    }
  }
  const label = (group: InventoryDuplicateGroup) => group.kind === 'sku'
    ? group.value
    : `${group.name} ${group.variant} ${group.branch}`;
  return groups.sort((a, b) => a.kind.localeCompare(b.kind, 'es') || label(a).localeCompare(label(b), 'es'));
}

export type CatalogInventoryLinkEntry = {
  id?: string;
  catalog_product_id?: string | null;
  inventory_variant_id?: string | null;
  branch_id?: string | null;
  location_code?: string | null;
  active?: boolean;
};

export type DuplicateCatalogInventoryLinkGroup = {
  key: string;
  catalogProductId: string;
  inventoryVariantId: string;
  branchId: string;
  locationCode: string;
  locationCodes: string[];
  count: number;
  activeCount: number;
  inactiveCount: number;
  records: CatalogInventoryLinkEntry[];
};

export function findDuplicateCatalogInventoryLinkGroups(links: CatalogInventoryLinkEntry[]): DuplicateCatalogInventoryLinkGroup[] {
  const groups = new Map<string, DuplicateCatalogInventoryLinkGroup>();
  for (const link of links || []) {
    if (!link || !link.catalog_product_id || !link.inventory_variant_id || !link.branch_id) continue;
    const locationCode = String(link.location_code || 'MAIN').trim() || 'MAIN';
    // The database unique index is organization + product + variant + branch; location does not make a second link valid.
    const key = [link.catalog_product_id, link.inventory_variant_id, link.branch_id].join('\u0000');
    const group = groups.get(key) || {
      key,
      catalogProductId: String(link.catalog_product_id),
      inventoryVariantId: String(link.inventory_variant_id),
      branchId: String(link.branch_id),
      locationCode,
      locationCodes: [],
      count: 0,
      activeCount: 0,
      inactiveCount: 0,
      records: [],
    };
    if (link.id && group.records.some(record => record.id === link.id)) continue;
    group.records.push(link);
    group.locationCodes = [...new Set([...group.locationCodes, locationCode])];
    group.count = group.records.length;
    if (link.active === false) group.inactiveCount += 1;
    else group.activeCount += 1;
    groups.set(key, group);
  }
  return [...groups.values()].filter(group => group.count > 1);
}

export function matchesInventorySearch(item: InventoryEntry, query: string) {
  const terms = normalizeInventorySearch(query).split(/\s+/).filter(Boolean);
  const text = normalizeInventorySearch([item.name, item.variant, item.sku, item.variantSku, item.category, item.itemType, item.branch, item.area, item.location, ...(item.tags || [])].join(' '));
  return terms.every(term => text.includes(term));
}

export function compareInventoryPriority(a: InventoryEntry, b: InventoryEntry) {
  const rank: Record<InventoryPriority, number> = { unavailable: 0, below: 1, minimum: 2, minimum_unconfigured: 3, unverified: 4, healthy: 5 };
  // Quantities of different materials/units cannot be used as a common priority score.
  return rank[getInventoryPriority(a)] - rank[getInventoryPriority(b)] || a.name.localeCompare(b.name, 'es') || String(a.branch).localeCompare(String(b.branch), 'es') || a.id.localeCompare(b.id);
}

const quantityFormat = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 6 });
export const formatInventoryQuantity = (value: number | null, unit = '') => value === null ? 'Por verificar' : `${quantityFormat.format(value)}${unit ? ` ${unit}` : ''}`;

export function inventoryReplenishmentReason(item: InventoryEntry) {
  const { available, minimum, minimumConfigured } = getInventoryBalance(item);
  if (!item.branchId) return 'Asigna una sucursal y confirma el conteo físico.';
  if (getInventoryBalance(item).physical === null) return 'Confirma el conteo físico antes de calcular una reposición.';
  if (available === null) return 'Falta verificar la disponibilidad y las reservas.';
  if (available <= 0) return minimum > 0 ? 'No hay cantidad disponible para cubrir nuevas salidas.' : 'No hay disponible y el mínimo registrado es 0; revisa la necesidad.';
  if (!minimumConfigured) return 'Define un mínimo de reposición o confirma que no requiere esta alerta.';
  if (available < minimum) return 'La cantidad disponible está por debajo del mínimo registrado.';
  if (minimum > 0 && available === minimum) return 'Está exactamente en el mínimo; no se calcula una cantidad adicional.';
  return minimum > 0 ? 'La cantidad disponible supera el mínimo registrado.' : 'Tiene disponible; el mínimo registrado es 0.';
}

export function inventoryUsageByUnit(items: InventoryEntry[], field: 'consumedLast30Days' | 'lifetimeConsumed') {
  const groups = new Map<string, number>();
  for (const item of items) {
    const quantity = numberOrNull(item[field]);
    if (quantity === null) continue;
    const unit = item.unit || 'Sin unidad';
    groups.set(unit, (groups.get(unit) || 0) + quantity);
  }
  return [...groups].map(([unit, quantity]) => ({ unit, quantity })).sort((a, b) => a.unit.localeCompare(b.unit, 'es'));
}

export function inventoryReplenishmentCsv(items: InventoryEntry[], capturedAt = new Date().toISOString()) {
  const rows: Array<Array<string | number | null>> = [
    ['Fecha de exportación', 'Artículo', 'Variante', 'SKU ficha', 'SKU variante', 'Sucursal', 'Área', 'Ubicación', 'Unidad', 'Estado', 'Físico', 'Reservado', 'Disponible', 'Mínimo de la ficha', 'Mínimo configurado', 'Falta para el mínimo (no es pedido)', 'Motivo', 'Última actualización'],
    ...items.map(item => {
      const balance = getInventoryBalance(item);
      return [capturedAt, item.name, item.variant || '', item.sku || '', item.variantSku || '', item.branch || '', item.area || '', item.location || '', item.unit || '', getInventoryStatus(item), balance.physical, balance.reserved, balance.available, balance.minimum, balance.minimumConfigured ? 'Sí' : 'No', balance.toMinimum, inventoryReplenishmentReason(item), item.updatedAt || ''];
    }),
  ];
  const cell = (value: string | number | null) => {
    if (typeof value === 'number') return String(value);
    const text = value ?? '';
    // Treat user-entered labels as text when the CSV is opened in a spreadsheet.
    const safe = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n');
}

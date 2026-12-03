import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabaseClient';

const emptyStock = { links: [], recipes: [], inventory: [] };

export function useCommercialStock(module: 'sales' | 'quotes', branchId: string, reload = 0) {
  const { organizationId, user, hasPermission } = useAuth();
  const userId = user?.id;
  const allowed = Boolean(userId && organizationId && branchId && hasPermission(module, 'view', branchId));
  const request = useMemo(() => ({ organizationId, branchId, allowed, reload, userId, hasPermission }), [
    organizationId, branchId, allowed, reload, userId, hasPermission,
  ]);
  const [snapshot, setSnapshot] = useState<{
    request: typeof request;
    status: 'ready' | 'error';
    data: { links: any[]; recipes: any[]; inventory: any[] };
  } | null>(null);

  useEffect(() => {
    if (!supabase || !request.allowed) return;
    let active = true;
    void supabase.rpc('list_commercial_stock', {
      p_organization_id: request.organizationId,
      p_branch_id: request.branchId,
    }).then(({ data, error }) => {
      if (!active) return;
      if (error || !Array.isArray(data?.links) || !Array.isArray(data?.recipes) || !Array.isArray(data?.stock)) {
        setSnapshot({ request, status: 'error', data: emptyStock });
        return;
      }
      setSnapshot({ request, status: 'ready', data: {
        links: data.links,
        recipes: data.recipes,
        inventory: data.stock.map((row) => ({
          variantId: row.inventory_variant_id,
          branchId: row.branch_id,
          location: row.location_code,
          sku: row.item_sku,
          variantSku: row.variant_sku,
          name: row.item_name,
          variant: row.variant_label,
          unit: row.unit,
          variantAttributes: row.variant_attributes || {},
          openingBalanceIntentional: row.opening_balance_intentional,
          quantity: row.quantity,
          availableQuantity: row.available_quantity,
          sourceStatus: row.count_pending || row.available_quantity == null ? 'Conteo físico pendiente' : '',
          archived: row.archived,
        })),
      } });
    });
    return () => { active = false; };
  }, [request]);

  if (!allowed || !supabase) return { ...emptyStock, status: 'error' as const };
  if (snapshot?.request !== request) return { ...emptyStock, status: 'checking' as const };
  return { ...snapshot.data, status: snapshot.status };
}

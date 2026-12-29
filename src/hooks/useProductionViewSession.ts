import { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { productionViewKey, productionViewSearch, readProductionView, writeProductionView, type ProductionViewSnapshot } from '../lib/productionViewSession';

type Options = {
  organizationId: string | null | undefined;
  userId: string | null | undefined;
  /** True only once the list and its saved amount of content have loaded. */
  ready: boolean;
};

/**
 * Place once in each production page. A clean PUSH to a previously visited path
 * restores that path's filters and window scroll. Explicit URLs and POP history
 * entries are authoritative. Job, step and ficha parameters are never saved.
 */
export function useProductionViewSession({ organizationId, userId, ready }: Options): void {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const key = productionViewKey({ organizationId, userId, pathname: location.pathname });
  const active = useRef<{
    key: string;
    storage: Storage | null;
    search: string;
    position: ProductionViewSnapshot;
    restore: ProductionViewSnapshot | null;
    awaitingSearch: string | null;
    ready: boolean;
  } | null>(null);

  useLayoutEffect(() => {
    if (!key) { active.current = null; return; }
    let storage: Storage | null = null;
    try { storage = window.sessionStorage; } catch { /* optional */ }
    const saved = readProductionView(storage, key);
    const restore = navigationType !== 'POP' && !location.search && saved ? saved : null;
    const state = {
      key, storage, search: location.search,
      position: saved || { search: '', scrollX: 0, scrollY: 0 },
      restore, awaitingSearch: restore?.search || null, ready: false,
    };
    active.current = state;
    if (restore?.search) {
      navigate({ pathname: location.pathname, search: `?${restore.search}`, hash: location.hash }, { replace: true, state: location.state });
    }
    const savePosition = () => {
      if (!state.ready) return;
      state.position = { search: state.search, scrollX: window.scrollX, scrollY: window.scrollY };
      writeProductionView(state.storage, state.key, state.position);
    };
    window.addEventListener('scroll', savePosition, { passive: true });
    window.addEventListener('pagehide', savePosition);
    return () => {
      savePosition();
      window.removeEventListener('scroll', savePosition);
      window.removeEventListener('pagehide', savePosition);
      if (active.current === state) active.current = null;
    };
    // A query change is part of this same visit, not a new restoration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    const state = active.current;
    if (!state || state.key !== key) return;
    const search = productionViewSearch(location.search);
    if (state.awaitingSearch && search !== state.awaitingSearch) return;
    state.awaitingSearch = null;
    state.search = search;
    writeProductionView(state.storage, state.key, { ...state.position, search });
  }, [key, location.search]);

  useEffect(() => {
    const state = active.current;
    if (!state || state.key !== key || !ready || state.awaitingSearch) return;
    if (state.restore) {
      window.scrollTo({ left: state.restore.scrollX, top: state.restore.scrollY, behavior: 'instant' });
      state.restore = null;
    }
    state.ready = true;
    state.position = { search: state.search, scrollX: window.scrollX, scrollY: window.scrollY };
    writeProductionView(state.storage, state.key, state.position);
  }, [key, location.search, ready]);
}

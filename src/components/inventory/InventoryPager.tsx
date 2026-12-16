import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import './inventory-pager.css';

const sizes = [12, 24, 48];

export function useInventoryPages<T>(rows: T[], filterKey: string, view: string) {
  const preference = 'vc.inventory.pageSize.' + view;
  const [size, setSize] = useState(() => {
    try {
      const saved = Number(sessionStorage.getItem(preference));
      return sizes.includes(saved) ? saved : sizes[0];
    } catch { return sizes[0]; }
  });
  const [cursor, setCursor] = useState({key: filterKey, page: 1});
  const anchor = useRef<HTMLElement>(null);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = cursor.key === filterKey ? Math.min(cursor.page, pages) : 1;
  if (cursor.key !== filterKey || cursor.page !== page) setCursor({key: filterKey, page});
  const start = (page - 1) * size;
  const go = (next: number, nextSize = size) => {
    if (size !== nextSize) {
      try { sessionStorage.setItem(preference, String(nextSize)); } catch { /* Storage is optional. */ }
      setSize(nextSize);
    }
    setCursor({key: filterKey, page: next});
    requestAnimationFrame(() => {
      anchor.current?.focus({preventScroll:true});
      anchor.current?.scrollIntoView({block:'start', behavior:'instant'});
    });
  };
  return {rows: rows.slice(start, start + size), page, size, pages, start, total: rows.length, go, anchor};
}

export function InventoryPager({data, bottom = false, scope = 'inventario', noun = 'registros'}: {
  data: ReturnType<typeof useInventoryPages>;
  bottom?: boolean;
  noun?: string; scope?: string;
}) {
  const {page, pages, size, start, total, go, anchor} = data;
  if (!total || (bottom && pages <= 1)) return null;
  const first = Math.max(1, Math.min(page - 1, pages - 2));
  const numbers = Array.from({length: Math.min(pages, 3)}, (_, i) => first + i);
  return <nav className="iv-pager" ref={bottom ? undefined : anchor} tabIndex={-1}
    aria-label={(bottom ? 'Paginación inferior de ' : 'Paginación de ') + scope}>
    <span className="iv-range" role="status">
      <b>{start + 1}–{Math.min(start + size, total)}</b> de {total} {noun}
    </span>
    {!bottom && <label>Por página
      <select value={size} onChange={e => go(1, Number(e.target.value))}>
        {sizes.map(n => <option key={n}>{n}</option>)}
      </select>
    </label>}
    {pages > 1 && <div className="iv-pages">
      <button type="button" aria-label="Página anterior" disabled={page === 1} onClick={() => go(page - 1)}><ChevronLeft size={17}/></button>
      {first > 1 && <button type="button" aria-label="Primera página" onClick={() => go(1)}>1</button>}
      {first > 2 && <span aria-hidden="true">…</span>}
      {numbers.map(n => <button key={n} type="button" aria-label={'Página ' + n}
        aria-current={page === n ? 'page' : undefined} onClick={() => go(n)}>{n}</button>)}
      {first + 3 < pages && <span aria-hidden="true">…</span>}
      {first + 2 < pages && <button type="button" aria-label={'Última página, ' + pages} onClick={() => go(pages)}>{pages}</button>}
      <button type="button" aria-label="Página siguiente" disabled={page === pages} onClick={() => go(page + 1)}><ChevronRight size={17}/></button>
    </div>}
  </nav>;
}
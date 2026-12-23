import { ProductRateStrip } from './ProductRateStrip';
import { RateSelector } from '../../../components/RateSelector';
import { matchesRate, rateTier, type RateFilter } from '../../../lib/rateFilter';
import React, { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Boxes, CheckCircle2, Link2, Plus, Search, Star, TriangleAlert, X } from 'lucide-react';
import { InventoryPager, useInventoryPages } from '../../../components/inventory/InventoryPager';
import { buildPOSSearchIndex, getPOSSearchResultLabel, rankPOSProducts, shouldApplyPOSQuickFilters, type POSSearchProduct } from '../../../lib/posProductSearch';
import { Kbd } from '../../../components/ui/OperationalKit';

export type POSStockSemanticMeta = {
  tone: 'available' | 'low' | 'shortage' | 'unlinked';
  label: string;
  shortLabel?: string;
  availableQuantity?: number | null;
  unit?: string;
  locationCode?: string;
  linked?: boolean;
};

function POSProductSearchComponent<T extends POSSearchProduct>({
  products, indexProducts, query, onQueryChange, onChoose, onEnter, selectedId, disabled, family, onFamilyChange, families,
  codesByProduct, stockByProduct, stockMetaByProduct = {}, renderImage, favoriteIds = new Set<string>(), onToggleFavorite, onQuickAdd,
  emptyStateTitle, emptyStateDescription, emptyStateAction, resultNoun = 'producto', showInventoryFilters = true,
  inputRef, contextKey, rateFilter, onRateChange,
}: {
  products: T[]; indexProducts: T[]; query: string; onQueryChange: (value: string) => void; onChoose: (product: T) => void;
  onEnter: (query: string, highlighted?: T) => void; selectedId: string; disabled: boolean;
  family: string; onFamilyChange: (value: string) => void; families: string[];
  codesByProduct: Record<string, string[]>; stockByProduct: Record<string, string>;
  stockMetaByProduct?: Record<string, POSStockSemanticMeta>;
  renderImage: (product: T) => React.ReactNode;
  favoriteIds?: Set<string>; onToggleFavorite?: (productId: string) => void;
  onQuickAdd?: (product: T) => void;
  emptyStateTitle?: string; emptyStateDescription?: string; emptyStateAction?: React.ReactNode;
  resultNoun?: string; showInventoryFilters?: boolean;
  contextKey: string; rateFilter: RateFilter; onRateChange: (value: RateFilter) => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}) {
  const listId = useId();
  const inputId = `${listId}-search`;
  const hintId = `${listId}-hint`;
  const countId = `${listId}-count`;
  const localInputRef = useRef<HTMLInputElement>(null);
  const resolvedInputRef = (inputRef as React.RefObject<HTMLInputElement>) || localInputRef;
  const [activeIndex, setActiveIndex] = useState(-1);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'linked'>('all');
  const [filterContextKey, setFilterContextKey] = useState(contextKey);
  const filtersMatchContext = filterContextKey === contextKey;
  const effectiveFavoritesOnly = filtersMatchContext && favoritesOnly;
  const effectiveStockFilter = filtersMatchContext ? stockFilter : 'all';
  const draftQuery = query;
  const changeQuery = onQueryChange;
  const deferredQuery = useDeferredValue(query);
  const applyQuickFilters = shouldApplyPOSQuickFilters(deferredQuery);

  const stockCounts = useMemo(() => {
    let available = 0;
    let linked = 0;
    for (const product of products) {
      const meta = stockMetaByProduct[product.id];
      if (meta?.tone === 'available') available += 1;
      if (meta?.linked) linked += 1;
    }
    return { available, linked };
  }, [products, stockMetaByProduct]);
  const favoriteCount = useMemo(() => products.reduce((count, product) => count + Number(favoriteIds.has(product.id)), 0), [products, favoriteIds]);

  const index = useMemo(() => buildPOSSearchIndex(indexProducts, codesByProduct), [indexProducts, codesByProduct]);
  const candidates = useMemo(() => rankPOSProducts(
    products.filter((product) => {
      if (applyQuickFilters && family !== 'Todas' && product.family !== family) return false;
      if (applyQuickFilters && effectiveFavoritesOnly && !favoriteIds.has(product.id)) return false;
      if (applyQuickFilters && showInventoryFilters && effectiveStockFilter === 'available' && stockMetaByProduct[product.id]?.tone !== 'available') return false;
      if (applyQuickFilters && showInventoryFilters && effectiveStockFilter === 'linked' && !stockMetaByProduct[product.id]?.linked) return false;
      return true;
    }),
    deferredQuery,
    codesByProduct, index,
  ).sort((a, b) => {
    const favoriteRank = Number(favoriteIds.has(b.id)) - Number(favoriteIds.has(a.id));
    return favoriteRank || (deferredQuery.trim() ? 0 : a.name.localeCompare(b.name, 'es'));
  }),
  [index, products, family, deferredQuery, codesByProduct, effectiveFavoritesOnly, favoriteIds, effectiveStockFilter, stockMetaByProduct, showInventoryFilters, applyQuickFilters]);

  const filtered = useMemo(() => candidates.filter(item => matchesRate(item, rateFilter)), [candidates, rateFilter]);
  const pagination = useInventoryPages(filtered, JSON.stringify([rateFilter, contextKey, deferredQuery, family, effectiveStockFilter, effectiveFavoritesOnly]), 'pos');
  const visible = pagination.rows;
  const resultsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setActiveIndex(-1);
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  }, [pagination.page, pagination.size, rateFilter, contextKey, deferredQuery, family, effectiveStockFilter, effectiveFavoritesOnly]);
  useEffect(() => {
    setFilterContextKey(contextKey);
    setFavoritesOnly(false);
    setStockFilter('all');
    setActiveIndex(-1);
  }, [contextKey]);

  useEffect(() => {
    if (activeIndex >= 0) document.getElementById(`${listId}-option-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, listId]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!visible.length) return;
      setActiveIndex((index) => event.key === 'ArrowDown' ? (index + 1) % visible.length : (index <= 0 ? visible.length - 1 : index - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!draftQuery.trim() && activeIndex < 0) return;
      // Scanners can submit before the deferred list catches up. Resolve the
      // current text synchronously instead of selecting a stale result.
      const current = deferredQuery === draftQuery ? visible[activeIndex >= 0 ? activeIndex : 0]
        : rankPOSProducts(indexProducts, draftQuery, codesByProduct, index).find(item => matchesRate(item, rateFilter));
      onEnter(draftQuery, current);
    } else if (event.key === 'Escape') {
      setActiveIndex(-1);
      resolvedInputRef.current?.blur();
    }
  };

  return <div className="pos-product-browser">
    <label htmlFor={inputId}>
      <span>Buscar o escanear SKU</span>
      {!disabled && <span className="pos-search-kbd-hint" title="Atajo para buscar producto"><Kbd>F2</Kbd></span>}
    </label>
    <div className="search-input">
      <Search size={15}/>
      <input
        id={inputId} data-pos-product-search-input="true" ref={resolvedInputRef} type="text" role="searchbox" aria-describedby={`${hintId} ${countId}`}
        value={draftQuery} onChange={(event) => changeQuery(event.target.value)} onFocus={(event) => event.currentTarget.select()}
        onKeyDown={handleKeyDown} disabled={disabled} placeholder={disabled ? 'Cargando sucursal…' : 'Nombre, descripción, código PI001 o SKU de inventario · Enter'}
      />
      {query && <button type="button" className="pos-search-clear-btn" aria-label="Limpiar búsqueda de producto" onClick={() => { changeQuery(''); resolvedInputRef.current?.focus(); }}><X size={14}/></button>}
    </div>

    <div className="pos-filter-pills-row" role="group" aria-label={showInventoryFilters ? 'Filtros rápidos de catálogo e inventario' : 'Filtros rápidos de catálogo'}>
      {onToggleFavorite && <button type="button" className={`pos-favorites-filter${effectiveFavoritesOnly ? ' active' : ''}`} aria-pressed={effectiveFavoritesOnly} onClick={() => { setFilterContextKey(contextKey); setFavoritesOnly(!effectiveFavoritesOnly); setActiveIndex(-1); }}>
        <Star size={13} aria-hidden="true"/> Mis favoritos <span>{favoriteCount}</span>
      </button>}
      {showInventoryFilters&&<>
      <button type="button" className={`pos-stock-filter-pill${effectiveStockFilter === 'all' ? ' active' : ''}`} aria-pressed={effectiveStockFilter === 'all'} onClick={() => { setFilterContextKey(contextKey); setStockFilter('all'); }}>
        <Boxes size={12} aria-hidden="true"/> Todos <span>{products.length}</span>
      </button>
      <button type="button" className={`pos-stock-filter-pill is-available${effectiveStockFilter === 'available' ? ' active' : ''}`} aria-pressed={effectiveStockFilter === 'available'} onClick={() => { setFilterContextKey(contextKey); setStockFilter(effectiveStockFilter === 'available' ? 'all' : 'available'); }}>
        <CheckCircle2 size={12} aria-hidden="true"/> En stock <span>{stockCounts.available}</span>
      </button>
      <button type="button" className={`pos-stock-filter-pill is-linked${effectiveStockFilter === 'linked' ? ' active' : ''}`} aria-pressed={effectiveStockFilter === 'linked'} onClick={() => { setFilterContextKey(contextKey); setStockFilter(effectiveStockFilter === 'linked' ? 'all' : 'linked'); }}>
        <Link2 size={12} aria-hidden="true"/> Con vínculo <span>{stockCounts.linked}</span>
      </button>
      </>}
    </div>

    <label>Familia<select value={family} onChange={(event) => onFamilyChange(event.target.value)}><option>Todas</option>{families.map((item) => <option key={item}>{item}</option>)}</select></label>

    {families.length > 1 && <div className="pos-family-chips" role="group" aria-label="Familias frecuentes">
      <button type="button" className={`pos-family-chip${family === 'Todas' ? ' is-active' : ''}`} onClick={() => onFamilyChange('Todas')}>Todas</button>
      {families.slice(0, 7).map((item) => <button key={item} type="button" className={`pos-family-chip${family === item ? ' is-active' : ''}`} onClick={() => onFamilyChange(family === item ? 'Todas' : item)}>{item}</button>)}
    </div>}

    <RateSelector items={candidates} value={rateFilter} onChange={onRateChange}/>
    <small id={hintId} className="pos-scan-hint">{rateTier(rateFilter) === 'pvp' ? 'Escribe para filtrar.' : 'Al elegir un artículo se preselecciona esta tarifa. Revisa la cantidad y el precio.'} Usa ↑ ↓ y Enter para elegir; el lector de SKU también funciona con Enter.</small>
    <div id={countId} className="pos-catalog-count" aria-live="polite">
      <span>{query.trim() ? 'Todo el catálogo · ' : ''}{filtered.length} {resultNoun}{filtered.length === 1 ? '' : 's'} encontrados{filtered.length > visible.length ? ' · visibles: ' + visible.length : ''}</span>
      {(rateFilter !== 'all' || family !== 'Todas' || effectiveFavoritesOnly || effectiveStockFilter !== 'all' || query.trim()) && <button type="button" className="pos-reset-filters-btn" onClick={() => { onRateChange('all'); onFamilyChange('Todas'); setFilterContextKey(contextKey); setFavoritesOnly(false); setStockFilter('all'); changeQuery(''); }}>Restablecer filtros</button>}
    </div>

    {filtered.length > 12 && <InventoryPager data={pagination} scope="resultados" noun="resultados"/>}
    {visible.length > 0 ? <div ref={resultsRef} id={`${listId}-results`} className="pos-product-grid" role="list" aria-label={resultNoun === 'servicio' ? 'Servicios encontrados' : resultNoun === 'artículo' ? 'Productos y servicios encontrados' : 'Productos encontrados'}>
      {visible.map((product, index) => {
        const meta = stockMetaByProduct[product.id];
        const tone = meta?.tone || 'unlinked';
        const stockLabel = meta?.label || stockByProduct[product.id] || 'Existencia sin confirmar';
        const hasConfirmedPrice = Boolean(product.confirmed || product.published);
        const isStarred = favoriteIds.has(product.id);
        return <article key={product.id} id={`${listId}-option-${index}`} role="listitem"
          className={`pos-product-tile${selectedId === product.id ? ' selected' : ''}${activeIndex === index ? ' is-keyboard-active' : ''} tone-${tone}`}
        >
          <button type="button" className="pos-product-tile-main" onMouseDown={(event) => event.preventDefault()} onClick={() => onChoose(product)}>
          <span className="pos-product-tile-visual-wrap">
            {renderImage(product)}
          </span>
          <span className="pos-product-tile-copy">
            <b>{product.name}</b>
            <small className="pos-product-tile-meta">
              <span className="pos-sku-chip">{getPOSSearchResultLabel(product)}</span>
              <span className="pos-sku-chip">{product.sku || product.id}</span>
              {product.family ? ` · ${product.family}` : ''} · {product.unit || 'unidad'}
              {meta?.locationCode ? ` · Ubic. ${meta.locationCode}` : ''}
            </small>
            <small className={`pos-stock-pill is-${tone}`}>
              {tone === 'available' ? <CheckCircle2 size={11} aria-hidden="true"/> : tone === 'low' || tone === 'shortage' ? <TriangleAlert size={11} aria-hidden="true"/> : <Boxes size={11} aria-hidden="true"/>}
              <span>{stockLabel}</span>
            </small>
          </span>
          </button>
          {onToggleFavorite && <button
            type="button"
            className={`pos-tile-star-btn${isStarred ? ' is-starred' : ''}`}
            aria-label={isStarred ? `Quitar ${product.name} de mis favoritos` : `Marcar ${product.name} como favorito`}
            aria-pressed={isStarred}
            title={isStarred ? 'Quitar de favoritos' : 'Guardar en favoritos'}
            onClick={() => onToggleFavorite(product.id)}
          >
            <Star size={12} fill={isStarred ? 'currentColor' : 'none'}/>
          </button>}
          <div className="pos-product-tile-footer">
            <ProductRateStrip product={product} filter={rateFilter}/>
            {rateTier(rateFilter) === 'pvp' && onQuickAdd && product.mode !== 'area' && getPOSSearchResultLabel(product) !== 'Servicio' && hasConfirmedPrice && <button
                type="button"
                className="pos-tile-quick-add"
                title={`Agregar 1 ${product.unit || 'unidad'} de ${product.name} al carrito`}
                aria-label={`Agregar rápido ${product.name}`}
                onClick={() => onQuickAdd(product)}
              >
                <Plus size={12}/> Agregar
              </button>}
          </div>
        </article>;
      })}

    </div> : <div id={`${listId}-results`} className="pos-catalog-empty" role="status"><Search size={19}/><b>{favoritesOnly && products.length > 0 && favoriteCount === 0 ? 'Aún no tienes favoritos en esta modalidad' : products.length ? `No encontramos ${resultNoun}${resultNoun.endsWith('s') ? '' : 's'}` : emptyStateTitle || 'No hay artículos en esta modalidad'}</b><span>{favoritesOnly && products.length > 0 && favoriteCount === 0 ? 'Marca con la estrella los productos o servicios que usas con frecuencia.' : rateFilter !== 'all' ? 'Cambia la tarifa o restablece los filtros para ampliar la búsqueda.' : products.length ? `Prueba otras palabras o limpia la búsqueda de ${resultNoun}${resultNoun.endsWith('s') ? '' : 's'}.` : emptyStateDescription || 'Pide a administración que complete el catálogo.'}</span>{!products.length&&emptyStateAction}</div>}
    <span className="sr-only" aria-live="polite" aria-atomic="true">{activeIndex >= 0 && visible[activeIndex] ? `${visible[activeIndex].name}, opción ${activeIndex + 1} de ${visible.length}. Presiona Enter para elegir.` : ''}</span>
  </div>;
}

export const POSProductSearch = React.memo(POSProductSearchComponent) as typeof POSProductSearchComponent;

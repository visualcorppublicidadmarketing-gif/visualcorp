import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Search, X } from 'lucide-react';
import { getStorefrontProductSearchText, withStorefrontSearchQuery } from './storefrontCatalog';
import { loadPublicProducts, matchesSearch, type CatalogProduct } from './publicProducts';
import './product-finder.css';

function storePath(term: string) {
  const query = withStorefrontSearchQuery(new URLSearchParams(), term).toString();
  return query ? '/tienda?' + query : '/tienda';
}

export function ProductFinder() {
  const navigate = useNavigate();
  const field = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [items, setItems] = useState<CatalogProduct[] | null>(null);
  const [failed, setFailed] = useState(false);
  const term = value.trim();
  const active = Boolean(term);
  useEffect(() => {
    if (!active || items) return;
    let current = true;
    setFailed(false);
    loadPublicProducts()
      .then(rows => { if (current) setItems(rows); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [active, items]);

  const results = term && items ? items.filter(item => matchesSearch(getStorefrontProductSearchText(item), term)) : [];
  function change(text: string) {
    setValue(text);
    field.current?.focus();
  }
  return <div className="vc-finder">
    <form role="search" aria-label="Productos de la tienda" onSubmit={event => {
      event.preventDefault();
      navigate(storePath(term));
    }}>
      <label>
        <Search size={21} aria-hidden="true"/>
        <input ref={field} aria-label="Buscar productos por nombre o código" placeholder="Busca por nombre o código" value={value}
          onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') change(''); }}/>
      </label>
      {value && <button className="vf-clear" type="button" aria-label="Limpiar búsqueda" onClick={() => change('')}><X size={19}/></button>}
      <button className="vf-submit" type="submit">Ver en tienda <ArrowUpRight size={18} aria-hidden="true"/></button>
    </form>
    <div className="vf-ideas">Prueba con
      {['DTF', 'Lona', 'Jarro', 'Gorra'].map(word =>
        <button type="button" key={word} aria-pressed={term === word} onClick={() => change(word)}>{word}</button>)}
    </div>
    <div role="status">{active && (failed ? 'Vista previa no disponible. Puedes buscar en la tienda.' : !items ? 'Buscando productos…' :
      !results.length ? 'Sin coincidencias. Prueba otra palabra o abre el orientador.' :
      results.length === 1 ? '1 producto encontrado' : results.length > 4 ? '4 de ' + results.length + ' productos' : results.length + ' productos encontrados')}</div>
    {results.length > 0 && <div className="vf-results">
      {results.slice(0, 4).map(item => <Link key={item.id} to={storePath(item.sku || item.name)}>
        {item.image && <img src={item.image} alt="" width="56" height="56"/>}
        <span>{item.name}<small>{item.category} {item.sku}</small></span><ArrowUpRight size={17} aria-hidden="true"/>
      </Link>)}
    </div>}
  </div>;
}

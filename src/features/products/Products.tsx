import './products.css';
import './catalogLayout.css';
import { Experience, Inspiration } from './Experiences';
import { Advisor } from './Advisor';
import { Ideas } from './Ideas';
import { TemplatesLibrary } from './Templates';
import { Rail } from './Rail';
import {
  Showroom,
  Toolbar,
  useShowroom,
  type Catalog,
  variants,
} from './Showroom';
import { CartProvider } from './Cart';
import { EditorialProvider, useEditorial, EditorialDetail } from './Editorial';
import { StudioProvider, StudioHome, StudioDetail } from './Studio';
import { images, Photo } from './ProductPhoto';
import { ProductGuide, Scale, features } from './ProductGuide';
import { guides } from './guides';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  LayoutGrid,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Monitor,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { mapRemoteCatalogProduct } from '../../app/workspace';
import { supabase } from '../../lib/supabaseClient';
import {
  allowed,
  releases,
  normalize,
  type Good,
  type Product,
} from './domain';
import { ProductQuote } from './ProductQuote';

type Line = { sku_snapshot: string; quantity: number; line_total: number };
function Discover({ catalog, orders }: { catalog: Catalog; orders: Line[][] }) {
  const { items: goods } = useEditorial();
  const { recent, favorites } = useShowroom();
  const [metric, setMetric] = useState('Pedidos');
  const top = goods
    .map((g) => ({
      g,
      value: orders.reduce((sum, lines) => {
        const match = lines.filter((line) =>
          g.skus.includes(line.sku_snapshot),
        );
        return (
          sum +
          (metric === 'Pedidos'
            ? Number(match.length > 0)
            : match.reduce(
                (a, l) =>
                  a + Number(metric === 'Importe' ? l.line_total : l.quantity),
                0,
              ))
        );
      }, 0),
    }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value)
    .map((x) => x.g);
  const collections = [
    ...new Set(goods.map((g) => g.collection).filter(Boolean)),
  ];
  const added = (g: Good) =>
    Date.parse(g.createdAt || releases.get(g.slug)?.day || '1970-01-01');

  const [params, set] = useSearchParams();
  const q = params.get('q') || '',
    category = params.get('categoria') || '',
    group = params.get('tipo') || '';
  const categoryDialog = useRef<HTMLDialogElement>(null);
  const [term, findCategory] = useState('');
  const categories = [...new Set(goods.map((g) => g.category))];
  const shortcuts = [...new Set([category, ...categories])]
    .filter(Boolean)
    .slice(0, 4);
  function choose(c: string) {
    categoryDialog.current?.close();
    findCategory('');
    set({ ...(q ? { q } : {}), ...(c ? { categoria: c } : {}) });
  }
  function categoryButton(c: string) {
    const rows = goods.filter((g) => g.category === c);
    const thumb = rows.flatMap(images)[0];
    return (
      <button key={c} aria-pressed={c === category} onClick={() => choose(c)}>
        <Photo id={thumb} />
        <span>{c}</span>
        <small>{rows.length}</small>
      </button>
    );
  }
  const matches = categories.filter((c) =>
    normalize(c).includes(normalize(term)),
  );
  const categoryRows = goods.filter(
    (g) => !category || category === g.category,
  );
  const terms = normalize(q).split(/\s+/);
  const filtered = categoryRows.filter((g) => {
    if (group && g.group !== group) return false;
    const searchText = normalize(
      [
        g.name,
        g.group,
        g.category,
        g.text,
        g.guide,
        ...(guides[g.slug]?.uses || []),
        ...features(g),
        ...variants(g, catalog).flatMap((p) => [
          p.name,
          p.sku,
          ...features(g, p.sku),
        ]),
      ].join(' '),
    );
    return terms.every((term) => searchText.includes(term));
  });

  return (
    <>
      <div className="pc-row pc-head">
        <div>
          <span className="pc-tag">Visual Corp · Equipo</span>
          <h1>Productos</h1>
        </div>
        <label className="pc-search">
          <Search size={21} />
          <input
            type="search"
            aria-label="Buscar productos"
            placeholder="Producto, material o acabado"
            value={q}
            onChange={(e) =>
              set(
                { q: e.target.value, categoria: category, tipo: group },
                { replace: true },
              )
            }
          />
        </label>
      </div>
      <div className="pc-categories">
        <button aria-pressed={!category} onClick={() => choose('')}>
          Todos
        </button>
        {categories.length > 4 && (
          <button
            className="pc-more"
            aria-haspopup="dialog"
            onClick={() => categoryDialog.current?.showModal()}
          >
            <LayoutGrid size={17} />
            Categorías ({categories.length})
          </button>
        )}
        {shortcuts.map(categoryButton)}
      </div>
      <dialog
        ref={categoryDialog}
        className="pc-picker"
        aria-label="Todas las categorías"
        onClose={() => findCategory('')}
      >
        <header className="pc-row">
          <h2>Categorías</h2>
          <button
            aria-label="Cerrar categorías"
            onClick={() => categoryDialog.current?.close()}
          >
            <X size={20} />
          </button>
        </header>
        <input
          type="search"
          autoFocus
          placeholder="Buscar categoría"
          aria-label="Buscar categoría"
          value={term}
          onChange={(e) => findCategory(e.target.value)}
        />
        <div>{matches.map(categoryButton)}</div>
        {!matches.length && <p>Sin coincidencias. Prueba con otro nombre.</p>}
      </dialog>
      {category && (
        <div className="pc-options">
          {[...new Set(categoryRows.map((g) => g.group))].map((t) => (
            <button
              key={t}
              aria-pressed={group === t}
              onClick={() =>
                set({ categoria: category, q, tipo: group === t ? '' : t })
              }
            >
              {t}
            </button>
          ))}
        </div>
      )}
      {category || q || group ? (
        <>
          {filtered.length ? (
            <Rail
              title={group || category || 'Resultados'}
              items={filtered}
              catalog={catalog}
            />
          ) : (
            <p>
              No encontramos productos.{' '}
              <button onClick={() => set({})}>Limpiar filtros</button>
            </p>
          )}
        </>
      ) : (
        <>
          <nav className="xp-nav" aria-label="Secciones de Productos">
            {[
              ['escenarios', 'Escenarios'],
              ['marca', 'Tu marca'],
              ['propuestas', 'Asistente comercial'],
              ['todo', 'Catálogo'],
              ['inspiracion', 'Inspiración'],
              ['plantillas', 'Plantillas'],
              ['referencias', 'Referencias'],
            ].map(([id, label]) => (
              <a
                href={'#' + id}
                key={id}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(id)?.scrollIntoView();
                }}
              >
                {label}
              </a>
            ))}
          </nav>
          <Experience goods={goods} catalog={catalog} />
          <div className="xp-target" id="propuestas">
            <Advisor goods={goods} catalog={catalog} />
          </div>
          <div className="xp-target" id="marca">
            <StudioHome />
          </div>
          <Rail
            title="Destacados"
            items={goods.filter((g) => g.featured)}
            catalog={catalog}
          />
          <Rail
            title="Consultados recientemente"
            items={recent}
            catalog={catalog}
          />
          <Rail title="Mis favoritos" items={favorites} catalog={catalog} />
          {collections.map((name) => (
            <Rail
              key={name}
              title={name}
              items={goods.filter((g) => g.collection === name)}
              catalog={catalog}
            />
          ))}
          {!!orders.length && (
            <div className="pc-options vr-metric" aria-label="Orden de ventas">
              {['Pedidos', 'Unidades', 'Importe'].map((m) => (
                <button
                  key={m}
                  aria-pressed={m === metric}
                  onClick={() => setMetric(m)}
                >
                  {m}
                </button>
              ))}
            </div>
          )}
          <Rail
            title="Más vendidos"
            items={top}
            catalog={catalog}
            note={metric + ' · hasta 500 ventas confirmadas visibles'}
          />
          <Rail
            title="Últimos añadidos"
            items={[...goods]
              .sort(
                (a, b) =>
                  added(b) - added(a) ||
                  (releases.get(b.slug)?.order ?? 0) -
                    (releases.get(a.slug)?.order ?? 0),
              )
              .slice(0, 6)}
            catalog={catalog}
            note="Nuevas fichas de esta guía"
          />
          <Rail
            title="Para ferias y eventos"
            items={goods.filter((g) =>
              [
                'banner-x',
                'roll-up',
                'pines',
                'tripticos',
                'polos',
                'tarjetas',
              ].includes(g.slug),
            )}
            catalog={catalog}
          />
          <div className="xp-target" id="todo">
            <Rail title="Todo el catálogo" items={goods} catalog={catalog} />
          </div>
          <Inspiration goods={goods} catalog={catalog} />
          <div className="xp-target">
            <TemplatesLibrary />
          </div>
          <Ideas catalog={catalog} items={goods} />
        </>
      )}
    </>
  );
}
function Detail({ g, c }: { g: Good; c: Catalog }) {
  const { items: goods } = useEditorial();
  const [hide, setHide] = useState(false);
  const reduced = useReducedMotion();
  const touch = useRef({ x: 0, y: 0 });
  const dialog = useRef<HTMLDialogElement>(null);
  const [show, setShow] = useState(false);
  const [params] = useSearchParams();
  const [index, select] = useState(() =>
    Math.max(
      0,
      variants(g, c).findIndex((p) => p.sku === params.get('sku')),
    ),
  );
  const [photo, pick] = useState(0);
  const list = variants(g, c),
    p = list[index];
  const photos = images(g);
  const current = photos[photo] ?? photos[0];
  useEffect(() => {
    const el = dialog.current!;
    if (show) {
      el.close();
      el.showModal();
      el.scrollTop = 0;
    } else if (!el.open) el.show();
    return () => el.close();
  }, [show]);
  return (
    <>
      <div className="pc-row">
        <Link to={'/productos?categoria=' + encodeURIComponent(g.category)}>
          <ArrowLeft size={16} /> {g.category} / {g.group}
        </Link>
        <button onClick={() => setShow(true)}>
          <Monitor size={17} /> Presentar
        </button>
      </div>
      <dialog
        ref={dialog}
        className="pc-detail"
        aria-label={g.name}
        onCancel={(e) => {
          e.preventDefault();
          setShow(false);
        }}
      >
        {show && (
          <div className="pc-row pc-brand">
            <b>Visual Corp</b>
            <button onClick={() => setHide(!hide)}>
              {hide ? 'Mostrar precios' : 'Ocultar precios'}
            </button>
            <button onClick={() => setShow(false)}>
              <X size={18} /> Salir
            </button>
          </div>
        )}
        <div className="pc-mobile-lead">
          <strong>{g.name}</strong>
          {p && (
            <button
              onClick={() => {
                const el =
                  dialog.current?.querySelector<HTMLInputElement>(
                    '.pc-quote input',
                  );
                el?.focus({ preventScroll: true });
                el?.scrollIntoView({
                  block: 'center',
                  behavior: reduced ? 'instant' : 'smooth',
                });
              }}
            >
              Cotizar ↓
            </button>
          )}
        </div>
        {!show && (
          <nav className="xp-nav" aria-label="Secciones de la ficha">
            {[
              ['.pc-gallery', 'Galería'],
              ['.pc-quote', 'Cotizar'],
              ['.pc-info', 'Guía'],
              ['.pcs-detail', 'Personalizar'],
            ].map(([selector, label]) => (
              <button
                key={label}
                onClick={() =>
                  dialog.current
                    ?.querySelector(selector)
                    ?.scrollIntoView({ block: 'center' })
                }
              >
                {label}
              </button>
            ))}
          </nav>
        )}
        <div className="pc-grid">
          <section className="pc-gallery">
            <div
              className="pc-stage"
              onTouchStart={(e) =>
                (touch.current = {
                  x: e.touches[0].clientX,
                  y: e.touches[0].clientY,
                })
              }
              onTouchEnd={(e) => {
                const dx = e.changedTouches[0].clientX - touch.current.x;
                const dy = e.changedTouches[0].clientY - touch.current.y;
                if (
                  photos.length > 1 &&
                  Math.abs(dx) > Math.max(55, Math.abs(dy))
                )
                  pick(
                    (photo + (dx < 0 ? 1 : -1) + photos.length) % photos.length,
                  );
              }}
            >
              <motion.div
                key={current}
                initial={reduced ? false : { opacity: 0.5, scale: 1.045 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.32 }}
              >
                <Photo id={current} label={g.name} />
              </motion.div>
              <span className="pc-badge">{features(g, p?.sku)[0]}</span>
            </div>
            <div className="pc-row">
              <small>
                {typeof current === 'string'
                  ? 'Fotografía del catálogo'
                  : 'Mockup ilustrativo'}{' '}
                {photos.length
                  ? ' · ' + (photo + 1) + '/' + photos.length
                  : 'Sin imagen'}
              </small>
              <div className="pc-arrows">
                {[-1, 1].map((d) => (
                  <button
                    key={d}
                    aria-label={
                      d === 1 ? 'Imagen siguiente' : 'Imagen anterior'
                    }
                    disabled={photos.length < 2}
                    onClick={() =>
                      pick((photo + d + photos.length) % photos.length)
                    }
                  >
                    {d === 1 ? <ChevronRight /> : <ChevronLeft />}
                  </button>
                ))}
              </div>
            </div>
            <div className="pc-options">
              {photos.map((id, i) => (
                <button
                  key={id}
                  aria-label={'Imagen ' + (i + 1)}
                  aria-pressed={i === photo}
                  onClick={() => pick(i)}
                >
                  <Photo id={id} />
                </button>
              ))}
            </div>
            <Scale key={p?.sku} slug={g.slug} sku={p?.sku} />
          </section>
          <div>
            <span className="pc-tag">
              {g.category} · {g.group}
            </span>
            <h1>{g.name}</h1>
            <div className="pc-specs">
              {features(g, p?.sku).map((v, i) => (
                <div key={v}>
                  <small>
                    {['Formato', 'Material o detalle', 'Opciones'][i]}
                  </small>
                  <b>{v}</b>
                </div>
              ))}
            </div>
            <p>{g.text}</p>
            <h3>Medidas y preparación</h3>
            <p>
              {g.slug === 'roll-up'
                ? g.guide.replace(
                    'Formato estándar de 80 × 200 cm',
                    'Formato seleccionado de ' + features(g, p?.sku)[0],
                  )
                : g.guide}
            </p>
            {p ? (
              <>
                <h3>
                  {list.length === 1
                    ? 'Presentación disponible'
                    : 'Elige la variante'}
                </h3>
                <div className="pc-options">
                  {list.map((item, i) => (
                    <button
                      key={item.sku}
                      aria-pressed={i === index}
                      onClick={() => {
                        select(i);
                        if (g.slug === 'roll-up')
                          pick(['PI001', 'PI005', 'PI006'].indexOf(item.sku));
                        if (g.slug === 'tarjetas')
                          pick(
                            item.sku === 'SV170'
                              ? 3
                              : item.sku === 'PF008'
                                ? 2
                                : 1,
                          );
                      }}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
                {!show && <small>Referencia interna · {p.sku}</small>}
                <div hidden={show && hide}>
                  <ProductQuote
                    key={g.slug}
                    product={p}
                    good={g}
                    presenting={show}
                  />
                </div>
              </>
            ) : (
              <p>Precio pendiente de confirmación.</p>
            )}
            <EditorialDetail good={g} presenting={show} />
            <ProductGuide key={p?.sku} g={g} sku={p?.sku} />
          </div>
        </div>
        <StudioDetail good={g} product={p} presenting={show} />
      </dialog>
      <Rail
        title="También te puede interesar"
        items={goods
          .filter((x) => x !== g)
          .sort(
            (a, b) =>
              Number(b.category === g.category) -
              Number(a.category === g.category),
          )
          .slice(0, 5)}
        catalog={c}
      />
    </>
  );
}
function CatalogPage({ org }: { org: string }) {
  const { slug } = useParams();
  const a = useAuth();
  const [catalog, save] = useState<Catalog>();
  const [orders, setTop] = useState<Line[][]>([]);
  const [retry, refresh] = useState(0);
  const [error, fail] = useState(false);
  const sales = a.hasPermission('sales', 'view');
  const branches = JSON.stringify(a.allowedBranchIds('sales', 'view'));
  useEffect(() => {
    let live = true;
    fail(false);
    async function load() {
      if (!supabase) throw Error();
      const { data, error } = await supabase
        .rpc('list_commercial_catalog', { p_organization_id: org })
        .order('sort_order');
      if (!live) return;
      if (error || !data?.length) throw Error();
      const map: Catalog = new Map();
      for (const row of data)
        if (row.is_published !== false && row.sku)
          map.set(row.sku, mapRemoteCatalogProduct(row));
      if (!map.size) throw Error();
      save(map);
    }
    load().catch(() => {
      if (live) fail(true);
    });
    return () => {
      live = false;
    };
  }, [org, retry]);
  useEffect(() => {
    let live = true;
    setTop([]);
    const ids = JSON.parse(branches);
    if (!sales || !supabase || ids?.length === 0) return;
    let query = supabase
      .from('sales')
      .select('sale_lines(sku_snapshot,quantity,line_total)')
      .eq('organization_id', org)
      .eq('status', 'confirmed')
      .order('created_at', { ascending: false })
      .limit(500);
    if (ids) query = query.in('branch_id', ids);
    void query.then(({ data, error }) => {
      if (live && !error && data)
        setTop(data.map((row) => row.sale_lines || []));
    });
    return () => {
      live = false;
    };
  }, [org, sales, branches]);

  if (error)
    return (
      <p>
        No se pudo abrir el catálogo.{' '}
        <button onClick={() => refresh(retry + 1)}>Reintentar</button>
      </p>
    );
  if (!catalog) return <p role="status">Cargando productos…</p>;
  return (
    <EditorialProvider catalog={catalog}>
      <Ready catalog={catalog} slug={slug} orders={sales ? orders : []} />
    </EditorialProvider>
  );
}
function Ready({
  catalog,
  slug,
  orders,
}: {
  catalog: Catalog;
  slug?: string;
  orders: Line[][];
}) {
  const { items, loading } = useEditorial();
  const g = items.find((x) => x.slug === slug);
  if (loading) return <p role="status">Preparando fichas…</p>;
  return (
    <CartProvider catalog={catalog}>
      <StudioProvider>
        <Showroom catalog={catalog} slug={slug}>
          <Toolbar />
          {g ? (
            <Detail key={g.slug} g={g} c={catalog} />
          ) : slug ? (
            <Navigate replace to="/productos" />
          ) : (
            <Discover catalog={catalog} orders={orders} />
          )}
        </Showroom>
      </StudioProvider>
    </CartProvider>
  );
}
export default function Products() {
  const auth = useAuth();
  if (auth.loading) return null;
  if (!allowed(auth)) return <Navigate replace to="/" />;
  return (
    <div className="pc">
      <CatalogPage
        key={
          auth.user!.id +
          auth.organizationId +
          JSON.stringify(auth.branchScopes)
        }
        org={auth.organizationId!}
      />
    </div>
  );
}

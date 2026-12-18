import third from './photos2.webp';
import { ProductGuide, Scale, features } from './ProductGuide';
import { guides } from './guides';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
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
  goods,
  normalize,
  ranking,
  type Good,
  type Product,
} from './domain';
import { ProductQuote, starting } from './ProductQuote';
import first from './photos0.webp';
import second from './photos1.webp';
import './products.css';

function Photo({ id, label = '' }: { id: number | string; label?: string }) {
  if (typeof id === 'string')
    return (
      <img
        className="pc-photo"
        src={'/images/catalog-real/' + id + '.webp'}
        alt={label}
      />
    );
  return (
    <span
      className="pc-photo"
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      style={{
        backgroundImage:
          'url(' + (id < 12 ? first : id < 24 ? second : third) + ')',
        backgroundPosition:
          ((id % 4) * 100) / 3 + '% ' + Math.floor((id % 12) / 4) * 50 + '%',
      }}
    />
  );
}
type Catalog = Map<string, Product>;
const variants = (g: Good, c: Catalog) =>
  g.skus.map((s) => c.get(s)).filter((p): p is Product => !!p);
function Rail({
  title,
  items,
  catalog,
  note,
}: {
  title: string;
  items: Good[];
  catalog: Catalog;
  note?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  function slide(direction: number) {
    const el = track.current;
    if (el)
      el.scrollBy({
        left: direction * (el.firstElementChild!.clientWidth + 16),
      });
  }
  if (!items.length) return null;
  return (
    <section className="pc-section" aria-label={title}>
      <div className="pc-row">
        <div>
          <h2>{title}</h2>
          {note && <small>{note}</small>}
        </div>
        {items.length > 1 && (
          <div className="pc-arrows">
            {[-1, 1].map((d) => (
              <button
                key={d}
                aria-label={
                  (d === 1 ? 'Siguiente en ' : 'Anterior en ') + title
                }
                onClick={() => slide(d)}
              >
                {d === 1 ? <ChevronRight /> : <ChevronLeft />}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="pc-track" ref={track}>
        {items.map((g) => (
          <Link key={g.slug} to={'/productos/' + g.slug} className="pc-card">
            <Photo id={g.photos[0]} />
            <span className="pc-tag">
              {g.category} · {g.group}
            </span>
            <strong>{g.name}</strong>
            <small>
              {features(g)[0]} · {features(g)[1]}
            </small>
            <span className="pc-row">
              {starting(g, variants(g, catalog)[0])}
              <ArrowUpRight size={18} />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}
function Discover({ catalog, top }: { catalog: Catalog; top: Good[] }) {
  const [params, set] = useSearchParams();
  const q = params.get('q') || '',
    category = params.get('categoria') || '',
    group = params.get('tipo') || '';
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
        ...guides[g.slug].uses,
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
  const featured = goods[0];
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
            placeholder="Busca por producto, material o acabado"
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
        {['', ...new Set(goods.map((g) => g.category))].map((c) => (
          <button
            key={c}
            aria-pressed={category === c}
            onClick={() => set({ categoria: c, q })}
          >
            {c && <Photo id={goods.find((g) => g.category === c)!.photos[0]} />}
            {c || 'Todos'}
          </button>
        ))}
      </div>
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
          <Link to="/productos/tarjetas" className="pc-hero">
            <div>
              <span className="pc-tag">Guía de acabados</span>
              <h2>Tarjetas de presentación</h2>
              <p>Compara mate, brillante y UV selectivo.</p>
              <strong>
                Ver acabados <ArrowUpRight size={18} />
              </strong>
            </div>
            <span className="pc-cover">
              <Photo id={featured.photos[0]} />
            </span>
            <span className="pc-cover">
              <Photo id={10} />
            </span>
          </Link>
          <Rail
            title="Más vendidos"
            items={top}
            catalog={catalog}
            note="Por pedidos · hasta 500 ventas confirmadas visibles"
          />
          <Rail
            title="Últimos añadidos"
            items={goods.slice().reverse().slice(0, 6)}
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
          <Rail title="Todo el catálogo" items={goods} catalog={catalog} />
        </>
      )}
    </>
  );
}
function Detail({ g, c }: { g: Good; c: Catalog }) {
  const reduced = useReducedMotion();
  const touch = useRef({ x: 0, y: 0 });
  const dialog = useRef<HTMLDialogElement>(null);
  const [show, setShow] = useState(false);
  const [index, select] = useState(0);
  const [photo, pick] = useState(0);
  const list = variants(g, c),
    p = list[index];
  const photos: (number | string)[] = g.real ? [...g.photos, g.real] : g.photos;
  const current = photos[photo];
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
                if (Math.abs(dx) > Math.max(55, Math.abs(dy)))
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
                · {photo + 1}/{photos.length}
              </small>
              <div className="pc-arrows">
                {[-1, 1].map((d) => (
                  <button
                    key={d}
                    aria-label={
                      d === 1 ? 'Imagen siguiente' : 'Imagen anterior'
                    }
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
                <ProductQuote key={g.slug} product={p} good={g} />
              </>
            ) : (
              <p>Precio pendiente de confirmación.</p>
            )}
            <ProductGuide key={p?.sku} g={g} sku={p?.sku} />
          </div>
        </div>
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
  const [top, setTop] = useState<Good[]>([]);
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
        .in(
          'sku',
          goods.flatMap((g) => g.skus),
        );
      if (!live) return;
      if (error || !data?.length) throw Error();
      const map: Catalog = new Map();
      for (const row of data)
        if (
          row.is_published !== false &&
          goods.some((g) => g.skus.includes(row.sku))
        )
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
      .select('sale_lines(sku_snapshot)')
      .eq('organization_id', org)
      .eq('status', 'confirmed')
      .order('created_at', { ascending: false })
      .limit(500);
    if (ids) query = query.in('branch_id', ids);
    void query.then(({ data, error }) => {
      if (live && !error && data)
        setTop(
          ranking(
            data.map((row) => row.sale_lines.map((line) => line.sku_snapshot)),
          ),
        );
    });
    return () => {
      live = false;
    };
  }, [org, sales, branches]);
  const g = goods.find((x) => x.slug === slug);
  if (error)
    return (
      <p>
        No se pudo abrir el catálogo.{' '}
        <button onClick={() => refresh(retry + 1)}>Reintentar</button>
      </p>
    );
  if (!catalog) return <p role="status">Cargando productos…</p>;
  return g ? (
    <Detail key={g.slug} g={g} c={catalog} />
  ) : slug ? (
    <Navigate replace to="/productos" />
  ) : (
    <Discover catalog={catalog} top={sales ? top : []} />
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

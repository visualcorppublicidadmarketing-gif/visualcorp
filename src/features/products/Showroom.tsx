import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Heart,
  GalleryHorizontalEnd,
  Eye,
  Scale,
  MonitorPlay,
  X,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Expand,
  ZoomIn,
  Layers,
  Wallet,
  History,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { useAdvisorProductFavorites } from '../../hooks/useAdvisorProductFavorites';
import { amount, type Product, type Good } from './domain';
import { features } from './ProductGuide';
import { images, Photo } from './ProductPhoto';
import { money, starting, ProductQuote } from './ProductQuote';
import { useCart, CartButton } from './Cart';
import { useEditorial, EditorialAdmin } from './Editorial';
import './showroom.css';
export type Catalog = Map<string, Product>;
export const variants = (g: Good, c: Catalog) =>
  g.skus.map((s) => c.get(s)).filter((p): p is Product => !!p);
type Panel =
  | 'quick'
  | 'compare'
  | 'bundle'
  | 'show'
  | 'favorites'
  | 'recent'
  | 'budget'
  | 'portfolio';
type State = {
  favorite: (g: Good) => boolean;
  star: (g: Good) => void;
  compare: (g: Good) => void;
  selected: string[];
  recent: Good[];
  favorites: Good[];
  launch: (name: Panel, g?: Good) => void;
};
export const useShowroom = () => useContext(Context)!;
const Context = createContext<State | null>(null);
const packs: Record<string, string[]> = {
  'Negocio nuevo': ['tarjetas', 'banner-x', 'volantes-a5', 'polos', 'pines'],
  Restaurante: ['volantes-a5', 'dipticos', 'polos', 'jarros', 'gorras-malla'],
  Barbería: [
    'tarjetas',
    'volantes-a6',
    'camisetas',
    'gorras-gabardina',
    'banner-x',
  ],
  Consultorio: ['tarjetas', 'tripticos', 'polos', 'roll-up', 'pines'],
  Graduación: ['camisetas', 'jarros', 'pines', 'tomatodos', 'banner-x'],
  'Feria comercial': ['roll-up', 'tripticos', 'pines', 'polos', 'tarjetas'],
  Empresa: ['polos', 'tarjetas', 'tomatodos', 'dipticos', 'gorras-gabardina'],
};
function minimum(p: Product) {
  const steps = p.tiers
    .map((t) => Number(t.min_qty))
    .filter((n) => n > 0 && Number.isSafeInteger(n));
  return steps.length ? Math.min(...steps) : 1;
}
function Solutions({
  items,
  catalog,
  budgetOnly,
}: {
  items: Good[];
  catalog: Catalog;
  budgetOnly: boolean;
}) {
  const [name, choose] = useState(Object.keys(packs)[0]),
    [tier, level] = useState(1),
    [budget, set] = useState('');
  const [edits, edit] = useState<Record<string, string>>({});
  const cart = useCart();
  const max = budget === '' ? Infinity : Number(budget);
  const options = items.flatMap((g) =>
    variants(g, catalog).flatMap((p) => {
      if (p.mode === 'area') return [];
      const n = minimum(p),
        qty = Number(edits[p.sku] ?? n),
        total = amount(g, p, qty);
      return [{ g, p, qty, total, n }];
    }),
  );
  const lines = budgetOnly
    ? options.filter((l) => l.total && l.total <= max)
    : (packs[name]
        .slice(0, 2 + tier)
        .map((s) => options.find((l) => l.g.slug === s))
        .filter(Boolean) as typeof options);
  const chosen = lines.filter((l) => l.qty > 0 && l.total);
  const sum = chosen.reduce((v, l) => v + Number(l.total), 0);
  return (
    <div className="vr-list">
      {!budgetOnly && (
        <>
          <select
            aria-label="Tipo de negocio"
            value={name}
            onChange={(e) => {
              choose(e.target.value);
              edit({});
            }}
          >
            {Object.keys(packs).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <div className="pc-options">
            {['Esencial', 'Profesional', 'Premium'].map((t, i) => (
              <button
                key={t}
                aria-pressed={tier === i}
                onClick={() => level(i)}
              >
                {t}
              </button>
            ))}
          </div>
        </>
      )}
      <label>
        Presupuesto en USD
        <input
          type="number"
          value={budget}
          min="0"
          placeholder="Sin límite"
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <small>
        {budgetOnly
          ? 'Cada opción se calcula por separado para la primera cantidad cotizable.'
          : 'Selección sugerida sin descuentos. Usa cero para quitar un producto.'}{' '}
        Los trabajos a medida se cotizan desde su ficha.
      </small>
      {!lines.length && <p>No hay opciones disponibles para esta selección.</p>}
      {lines.map(({ g, p, qty, total, n }) => (
        <div className="vr-line" key={p.sku}>
          <Photo id={images(g)[0]} />
          <div>
            <Link to={'/productos/' + g.slug}>{p.name}</Link>
            <small>
              {total
                ? money(total)
                : qty === 0
                  ? 'Fuera del combo'
                  : 'Cantidad sin tarifa'}{' '}
              · {budgetOnly ? n + ' uds.' : 'Desde ' + n + ' uds.'}
            </small>
          </div>
          {budgetOnly ? (
            <button onClick={() => cart.add(g, p, n)}>Añadir</button>
          ) : (
            <input
              type="number"
              min="0"
              aria-label={'Cantidad ' + g.name}
              value={edits[p.sku] ?? n}
              onChange={(e) => edit({ ...edits, [p.sku]: e.target.value })}
            />
          )}
        </div>
      ))}
      {!budgetOnly && (
        <>
          <strong>Subtotal · {money(sum)}</strong>
          {sum > max && <p>Excede el presupuesto por {money(sum - max)}</p>}
          <button
            className="vr-primary"
            disabled={
              !chosen.length || lines.some((l) => l.qty !== 0 && !l.total)
            }
            onClick={() => {
              cart.addMany(chosen);
              cart.open();
            }}
          >
            Añadir selección a la cotización
          </button>
        </>
      )}
    </div>
  );
}
function Compare({ goods, catalog }: { goods: Good[]; catalog: Catalog }) {
  const [qty, set] = useState(''),
    [w, width] = useState(''),
    [h, height] = useState('');
  const [skus, change] = useState<Record<string, string>>({});
  const rows = goods
    .map((g, i) => ({ g, list: variants(g, catalog), i }))
    .filter((x) => x.list.length);
  const entries = rows.flatMap(({ g, list, i }) =>
    (rows.length === 1 ? list : list.slice(0, 1))
      .slice(0, 3)
      .map((base, j) => ({
        g,
        list,
        id: i + '-' + j,
        p: list.find((t) => t.sku === skus[i + '-' + j]) || base,
      })),
  );
  const area = entries.some((x) => x.p.mode === 'area');
  const cart = useCart();
  return (
    <>
      <p>
        Compara hasta tres opciones. Con una ficha puedes contrastar sus
        acabados.
      </p>
      <div className="pc-fields">
        <label>
          Cantidad común
          <input
            type="number"
            value={qty}
            placeholder="Mínimo por opción"
            min={1}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {area && (
          <>
            <label>
              Ancho (cm)
              <input
                type="number"
                min={0}
                value={w}
                onChange={(e) => width(e.target.value)}
              />
            </label>
            <label>
              Alto (cm)
              <input
                type="number"
                min={0}
                value={h}
                onChange={(e) => height(e.target.value)}
              />
            </label>
          </>
        )}
      </div>
      <div className="vr-compare">
        {entries.map(({ g, p, list, id }) => {
          const n = qty ? +qty : minimum(p),
            price = amount(g, p, n, +w, +h);
          return (
            <article key={id}>
              <Photo id={images(g)[0]} />
              <strong>{g.name}</strong>
              <select
                aria-label={'Variante ' + id}
                value={p.sku}
                onChange={(e) => change({ ...skus, [id]: e.target.value })}
              >
                {list.map((t) => (
                  <option key={t.sku} value={t.sku}>
                    {t.name}
                  </option>
                ))}
              </select>
              <span>{p.name}</span>
              <small>{features(g, p.sku).join(' · ')}</small>
              <b>
                {price
                  ? money(price) + ' / ' + n + ' uds.'
                  : 'Sin tarifa para esa selección'}
              </b>
              <button
                disabled={!price}
                onClick={() => cart.add(g, p, n, +w, +h)}
              >
                Añadir
              </button>
            </article>
          );
        })}
      </div>
    </>
  );
}
export function Exhibit({
  proposal,
  rows,
  catalog,
  portfolio,
}: {
  rows: Good[];
  catalog: Catalog;
  portfolio: boolean;
  proposal?: {
    client: string;
    logo?: string;
    total: string;
    lines: { title: string; detail: string; price: string }[];
  };
}) {
  const [i, go] = useState(0),
    [playing, play] = useState(false),
    [prices, display] = useState(false),
    [zoom, magnify] = useState(false);
  const touchStart = useRef(0);
  const slides = proposal
    ? rows.map((g) => ({ g, id: images(g)[0] }))
    : rows.flatMap((g) =>
        (portfolio ? [g.real!] : images(g)).map((id) => ({ g, id })),
      );
  const count = slides.length + (proposal ? 2 : 0);
  const move = (d: number) => {
    go((x) => (x + d + count) % count);
    magnify(false);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') move(-1);
      if (e.key === 'ArrowRight') move(1);
    };
    window.addEventListener('keydown', key);
    const timer = playing ? window.setInterval(() => move(1), 5500) : undefined;
    return () => {
      window.removeEventListener('keydown', key);
      clearInterval(timer);
    };
  }, [playing, count]);
  if (!slides.length) return <p>Sin fotografías disponibles.</p>;
  const cover = proposal && i === 0,
    summary = proposal && i === count - 1;
  const line = proposal?.lines[i - 1];
  const { g, id } =
    slides[
      proposal ? Math.min(slides.length - 1, Math.max(0, i - 1)) : i % count
    ] || slides[0];
  return (
    <div
      className="vr-show"
      onTouchStart={(e) => {
        touchStart.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        const dx = e.changedTouches[0].clientX - touchStart.current;
        if (Math.abs(dx) > 70) move(dx < 0 ? 1 : -1);
      }}
    >
      <button
        className={'vr-screen' + (zoom ? ' zoom' : '')}
        onClick={() => magnify(!zoom)}
        aria-label="Ampliar imagen"
      >
        {cover && proposal?.logo ? (
          <img
            className="xp-logo"
            src={proposal.logo}
            alt="Marca del cliente"
          />
        ) : (
          <Photo key={String(id) + i} id={id} label={g.name} />
        )}
      </button>
      <div className="vr-caption">
        <span className="pc-tag">
          Visual Corp · {i + 1} / {count}
        </span>
        <h2>
          {cover
            ? proposal?.client
            : summary
              ? 'Resumen de inversión'
              : line?.title || g.name}
        </h2>
        <p>
          {cover
            ? 'Propuesta de marca · Visual Corp'
            : summary
              ? 'IVA, instalación, acabados y entrega por confirmar.'
              : g.text}
        </p>
        {line && <b>{line.detail}</b>}
        {summary &&
          proposal?.lines.map((r, n) => (
            <div key={n}>
              {r.title} · {r.detail} {prices && r.price}
            </div>
          ))}
        <small>
          {g.real === id
            ? 'Fotografía del catálogo'
            : typeof id === 'number'
              ? 'Mockup ilustrativo'
              : 'Imagen de referencia'}
        </small>
        {prices && !cover && (
          <strong>
            {summary
              ? proposal?.total
              : line?.price || starting(g, variants(g, catalog)[0])}
          </strong>
        )}
        <div className="pc-options">
          <button aria-label="Anterior" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <button onClick={() => play(!playing)}>
            {playing ? <Pause /> : <Play />}
            {playing ? 'Pausar' : 'Exhibición'}
          </button>
          <button aria-label="Siguiente" onClick={() => move(1)}>
            <ChevronRight />
          </button>
          <button aria-pressed={prices} onClick={() => display(!prices)}>
            {prices ? 'Ocultar precios' : 'Ver precios'}
          </button>
          <button
            aria-label="Pantalla completa"
            onClick={(e) => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else
                void e.currentTarget
                  .closest('.vr-content')
                  ?.requestFullscreen?.()
                  .catch(() => {});
            }}
          >
            <Expand size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
const labels = {
  quick: 'Vista rápida',
  compare: 'Comparar',
  bundle: 'Combos por negocio',
  budget: 'Por presupuesto',
  show: 'Presentación',
  portfolio: 'Fotografías del catálogo',
  favorites: 'Favoritos',
  recent: 'Recientes',
};
export function Toolbar() {
  const { launch, selected } = useShowroom();
  return (
    <div className="vr-tools">
      <CartButton />
      <button onClick={() => launch('compare')}>
        <Scale />
        Comparar ({selected.length})
      </button>
      <button onClick={() => launch('bundle')}>
        <Layers />
        Combos
      </button>
      <button onClick={() => launch('budget')}>
        <Wallet />
        Presupuesto
      </button>
      <button onClick={() => launch('show')}>
        <MonitorPlay />
        Presentación
      </button>
      <button
        title="Favoritos"
        aria-label="Favoritos"
        onClick={() => launch('favorites')}
      >
        <Heart />
      </button>
      <button
        title="Recientes"
        aria-label="Recientes"
        onClick={() => launch('recent')}
      >
        <History />
      </button>
      <button
        title="Fotografías del catálogo"
        aria-label="Fotografías del catálogo"
        onClick={() => launch('portfolio')}
      >
        <GalleryHorizontalEnd />
      </button>
      <EditorialAdmin />
    </div>
  );
}
export function Showroom({
  children,
  catalog,
  slug,
}: {
  children: ReactNode;
  catalog: Catalog;
  slug?: string;
}) {
  const { items, recordView } = useEditorial();
  const auth = useAuth();
  const { favoriteIds, toggleFavorite } = useAdvisorProductFavorites(
    auth.organizationId,
    auth.user?.id,
  );
  const [selected, set] = useState<string[]>([]),
    [panel, open] = useState<Panel>(),
    [quick, view] = useState<Good>(),
    [which, choose] = useState(0);
  const key = 'vc:recent:' + auth.organizationId + ':' + auth.user?.id;
  const [ids, remember] = useState<string[]>(() => {
    try {
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  });
  const location = useLocation();
  const modal = useRef<HTMLDialogElement>(null);
  const last = useRef('');
  useEffect(() => {
    open(undefined);
  }, [location.key]);
  useEffect(() => {
    if (
      slug &&
      items.some((x) => x.slug === slug) &&
      last.current !== location.key
    ) {
      last.current = location.key;
      recordView(slug);
      remember((prev) => {
        const next = [slug, ...prev.filter((x) => x !== slug)].slice(0, 10);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {}
        return next;
      });
    }
  }, [slug, items, location.key]);
  useEffect(() => {
    const el = modal.current!;
    if (panel) {
      if (!el.open) el.showModal();
      el.scrollTop = 0;
    } else el.close();
  }, [panel]);
  const bySlug = (s: string) => items.find((x) => x.slug === s);
  const pick = (list: string[]) => list.map(bySlug).filter(Boolean) as Good[];
  const favId = (g: Good) => variants(g, catalog)[0]?.id;
  const favorite = (g: Good) => favoriteIds.has(favId(g));
  const favorites = items.filter(favorite),
    recent = pick(ids);
  const compare = (g: Good) =>
    set((prev) =>
      prev.includes(g.slug)
        ? prev.filter((s) => s !== g.slug)
        : prev.length < 3
          ? [...prev, g.slug]
          : prev,
    );
  const launch = (name: Panel, g?: Good) => {
    choose(0);
    view(g);
    open(name);
  };
  const list = quick ? variants(quick, catalog) : [];
  return (
    <Context.Provider
      value={{
        selected,
        favorite,
        star: (g) => toggleFavorite(favId(g)),
        compare,
        launch,
        recent,
        favorites,
      }}
    >
      {children}
      <dialog
        ref={modal}
        className="vr-modal"
        aria-label={panel ? labels[panel] : 'Productos'}
        onCancel={() => open(undefined)}
      >
        {panel && (
          <div className="vr-content">
            <header className="pc-row">
              <h2>{labels[panel]}</h2>
              <button aria-label="Cerrar" onClick={() => open(undefined)}>
                <X />
              </button>
            </header>
            {panel === 'quick' && quick && (
              <div className="vr-quick">
                <Photo id={images(quick)[0]} />
                <div>
                  <h2>{quick.name}</h2>
                  <p>{quick.guide}</p>
                  {list.length > 0 && (
                    <>
                      <select
                        aria-label="Variante rápida"
                        value={which}
                        onChange={(e) => choose(Number(e.target.value))}
                      >
                        {list.map((p, i) => (
                          <option key={p.sku} value={i}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <ProductQuote product={list[which]} good={quick} />
                    </>
                  )}
                  <Link to={'/productos/' + quick.slug}>
                    Ver ficha completa →
                  </Link>
                </div>
              </div>
            )}
            {panel === 'compare' && (
              <>
                <div className="pc-options">
                  {pick(selected).map((g) => (
                    <button key={g.slug} onClick={() => compare(g)}>
                      {g.name}
                      <X size={15} />
                    </button>
                  ))}
                  {selected.length < 3 && (
                    <select
                      aria-label="Agregar a comparación"
                      value=""
                      onChange={(e) => {
                        const g = bySlug(e.target.value);
                        if (g) compare(g);
                      }}
                    >
                      <option value="">Añadir producto…</option>
                      {items
                        .filter(
                          (g) =>
                            !selected.includes(g.slug) &&
                            variants(g, catalog).length,
                        )
                        .map((g) => (
                          <option key={g.slug} value={g.slug}>
                            {g.name}
                          </option>
                        ))}
                    </select>
                  )}
                </div>
                {!!selected.length && (
                  <button onClick={() => launch('show')}>
                    Presentar selección
                  </button>
                )}
                <Compare
                  key={selected.join()}
                  goods={pick(selected)}
                  catalog={catalog}
                />
              </>
            )}
            {(panel === 'bundle' || panel === 'budget') && (
              <Solutions
                items={items}
                catalog={catalog}
                budgetOnly={panel === 'budget'}
              />
            )}
            {(panel === 'show' || panel === 'portfolio') && (
              <Exhibit
                rows={
                  panel === 'portfolio'
                    ? items.filter((g) => g.real)
                    : selected.length
                      ? pick(selected)
                      : items
                }
                catalog={catalog}
                portfolio={panel === 'portfolio'}
              />
            )}
            {(panel === 'favorites' || panel === 'recent') && (
              <div className="vr-list">
                {(panel === 'favorites' ? favorites : recent).map((g) => (
                  <Link
                    className="vr-line"
                    key={g.slug}
                    to={'/productos/' + g.slug}
                  >
                    <Photo id={images(g)[0]} />
                    {g.name}
                  </Link>
                ))}
                {!(panel === 'favorites' ? favorites : recent).length && (
                  <p>
                    {panel === 'favorites'
                      ? 'Pulsa el corazón de una ficha para guardarla.'
                      : 'Aquí aparecerán las fichas que visites.'}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </dialog>
    </Context.Provider>
  );
}

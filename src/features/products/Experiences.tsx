import { useState } from 'react';
import {
  ArrowUpRight,
  Plus,
  Bookmark,
  Check,
  ChevronRight,
  ChevronLeft,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthProvider';
import { type Good, normalize } from './domain';
import { useShowroom, variants, type Catalog } from './Showroom';
import { features } from './ProductGuide';
import { starting } from './ProductQuote';
import { Photo } from './ProductPhoto';
import './experiences.css';

type Spot = [string, number, number];
const scenes: { title: string; style: string; spots: Spot[] }[] = [
  {
    title: 'Cafetería',
    style: 'Terracota · Natural',
    spots: [
      ['tarjetas', 69, 87],
      ['vinil', 37, 66],
      ['volantes-a6', 56, 80],
    ],
  },
  {
    title: 'Restaurante',
    style: 'Rojo · Urbano',
    spots: [
      ['volantes-a5', 46, 87],
      ['tarjetas', 65, 88],
      ['vinil', 26, 74],
    ],
  },
  {
    title: 'Barbería',
    style: 'Negro · Clásico',
    spots: [
      ['tarjetas', 66, 83],
      ['vinil', 14, 70],
    ],
  },
  {
    title: 'Consultorio',
    style: 'Turquesa · Minimalista',
    spots: [
      ['tripticos', 17, 65],
      ['tarjetas', 36, 83],
    ],
  },
  {
    title: 'Boutique',
    style: 'Rosa · Minimalista',
    spots: [
      ['volantes-a6', 31, 84],
      ['vinil', 58, 72],
    ],
  },
  {
    title: 'Gimnasio',
    style: 'Verde · Urbano',
    spots: [
      ['tomatodos', 58, 68],
      ['volantes-a5', 37, 84],
    ],
  },
  {
    title: 'Automotriz',
    style: 'Azul · Industrial',
    spots: [
      ['vinil', 18, 51],
      ['tarjetas', 46, 89],
      ['volantes-a5', 21, 73],
    ],
  },
  {
    title: 'Feria',
    style: 'Violeta · Creativo',
    spots: [
      ['gorras-gabardina', 52, 64],
      ['jarros', 33, 66],
      ['tomatodos', 42, 55],
      ['volantes-a5', 46, 81],
    ],
  },
];
const spots = (i: number): Spot[] => [['roll-up', 87, 48], ...scenes[i].spots];
const src = (n: number) => '/products-v4/' + n + '.webp';
type Props = { goods: Good[]; catalog: Catalog };
export function Experience({ goods, catalog }: Props) {
  const [i, change] = useState(0),
    [split, slide] = useState(0),
    [index, pick] = useState(0);
  const { launch } = useShowroom();
  const go = (n: number) => {
    change((n + 8) % 8);
    pick(0);
    slide(0);
  };
  const choices = spots(i).flatMap(([slug, x, y]) => {
    const g = goods.find((g) => g.slug === slug);
    return g ? [{ g, x, y }] : [];
  });
  const current = choices[index]?.g ?? choices[0]?.g;
  return (
    <section className="xp" id="escenarios" aria-label="Imagina tu negocio">
      <div className="xp-main">
        <div className="xp-copy">
          <span className="pc-tag">Estudio visual　/　0{i + 1} — 08</span>
          <h2>
            Imagina <br />
            tu negocio<span>.</span>
          </h2>
          <p>
            Desliza para ver la transformación. Toca los puntos para explorar
            productos relacionados.
          </p>
          <div className="xp-controls">
            <button aria-label="Escenario anterior" onClick={() => go(i - 1)}>
              <ChevronLeft />
            </button>
            <strong aria-live="polite">{scenes[i].title}</strong>
            <button aria-label="Escenario siguiente" onClick={() => go(i + 1)}>
              <ChevronRight />
            </button>
          </div>
          {current && (
            <button
              className="xp-current"
              onClick={() => launch('quick', current)}
            >
              <span>
                {current.name}
                <small>
                  {starting(current, variants(current, catalog)[0])}
                </small>
              </span>
              <ArrowUpRight />
            </button>
          )}
        </div>
        <div>
          <div key={i} className="xp-stage">
            <img
              src={src(i)}
              alt={
                scenes[i].title + ' con identidad gráfica, simulación generada'
              }
            />
            <img
              src={src(i + 8)}
              alt=""
              style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}
            />
            {split > 0 && split < 100 && <i style={{ left: split + '%' }} />}
            {choices.map(
              ({ g, x, y }, j) =>
                x > split + 2 && (
                  <button
                    key={g.slug}
                    title={g.name}
                    aria-label={'Explorar ' + g.name}
                    aria-pressed={j === index}
                    style={{ left: x + '%', top: y + '%' }}
                    onClick={() => {
                      pick(j);
                      launch('quick', g);
                    }}
                  >
                    <Plus size={17} />
                  </button>
                ),
            )}
            <small>Simulación IA</small>
          </div>
          <label className="xp-slider">
            Con marca
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              aria-label="Comparar antes y después"
              onChange={(e) => slide(+e.target.value)}
            />
            Sin marca
          </label>
        </div>
      </div>
      <div className="xp-scenes">
        {scenes.map((s, j) => (
          <button key={j} onClick={() => go(j)} aria-pressed={j === i}>
            <img src={src(j)} alt="" loading="lazy" />
            {s.title}
          </button>
        ))}
      </div>
    </section>
  );
}
type Boards = Record<string, string[]>;
function read(key: string): Boards {
  try {
    return (
      JSON.parse(sessionStorage.getItem(key) || 'null') || {
        'Mi selección': [],
      }
    );
  } catch {
    return { 'Mi selección': [] };
  }
}
export function Inspiration({ goods, catalog }: Props) {
  const auth = useAuth();
  const key = 'vc:boards:' + auth.organizationId + ':' + auth.user?.id;
  const [boards, save] = useState(() => read(key)),
    [board, select] = useState(() => Object.keys(boards)[0]),
    [only, filter] = useState(false),
    [q, search] = useState(''),
    [origin, setOrigin] = useState(''),
    [name, setName] = useState(''),
    [error, warn] = useState(false);
  function update(next: Boards) {
    save(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      warn(true);
    }
  }
  const ids = boards[board] || [];
  const entries = [
    ...scenes.map((s, i) => ({
      id: 'scene' + i,
      title: s.title,
      img: src(i),
      tags: s.style,
      real: false,
      items: goods.filter((g) => spots(i).some(([slug]) => slug === g.slug)),
    })),
    ...goods.flatMap((g) =>
      g.real
        ? [
            {
              id: g.slug,
              title: g.name,
              img: g.real,
              tags: g.category,
              real: true,
              items: [g],
            },
          ]
        : [],
    ),
  ];
  const [tag, setTag] = useState('');
  const [product, setProduct] = useState('');
  const rows = entries.filter(
    (e) =>
      (!only || ids.includes(e.id)) &&
      (!tag || e.tags.split(' · ').includes(tag)) &&
      (!product || e.items.some((g) => g.slug === product)) &&
      (!origin || e.real === (origin === 'real')) &&
      normalize(
        [
          e.title,
          e.tags,
          ...e.items.map((g) =>
            [
              g.name,
              g.category,
              ...features(g),
              starting(g, variants(g, catalog)[0]),
            ].join(' '),
          ),
        ].join(' '),
      ).includes(normalize(q)),
  );
  return (
    <section className="xp-board" id="inspiracion">
      <span className="pc-tag">Colecciones de esta pestaña</span>
      <h2>Ideas para tu próxima propuesta</h2>
      <div className="xp-fields">
        <input
          aria-label="Buscar inspiración"
          placeholder="Negocio, color, estilo, producto…"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Origen de inspiración"
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
        >
          <option value="">Todas las imágenes</option>
          <option value="real">Fotos reales</option>
          <option value="ia">Simulaciones IA</option>
        </select>
        <select
          aria-label="Color o estilo"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
        >
          <option value="">Color o estilo</option>
          {[...new Set(scenes.flatMap((s) => s.style.split(' · ')))].map(
            (t) => (
              <option key={t}>{t}</option>
            ),
          )}
        </select>
        <select
          aria-label="Producto de inspiración"
          value={product}
          onChange={(e) => setProduct(e.target.value)}
        >
          <option value="">Todos los productos</option>
          {goods
            .filter((g) => entries.some((e) => e.items.includes(g)))
            .map((g) => (
              <option key={g.slug} value={g.slug}>
                {g.name}
              </option>
            ))}
        </select>
        <select
          aria-label="Colección activa"
          value={board}
          onChange={(e) => select(e.target.value)}
        >
          {Object.keys(boards).map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <button aria-pressed={only} onClick={() => filter(!only)}>
          Guardadas ({ids.length})
        </button>
      </div>
      <form
        className="xp-fields"
        onSubmit={(e) => {
          e.preventDefault();
          const n = name.trim();
          if (!n) return;
          if (!Object.hasOwn(boards, n)) update({ ...boards, [n]: [] });
          select(n);
          setName('');
          filter(false);
        }}
      >
        <input
          aria-label="Nombre de colección"
          value={name}
          maxLength={50}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nueva colección"
        />
        <button>Crear colección</button>
      </form>
      {error && <p>No se pudo guardar en esta pestaña.</p>}
      {!rows.length && (
        <p>
          Sin coincidencias. Prueba con otro filtro o guarda imágenes en esta
          colección.
        </p>
      )}
      <div className="xp-masonry">
        {rows.map((e) => {
          const marked = ids.includes(e.id);
          return (
            <article key={e.id}>
              <div>
                {e.real ? (
                  <Photo id={e.img} label={e.title} />
                ) : (
                  <img src={e.img} alt={e.title} loading="lazy" />
                )}
                <button
                  aria-label={'Guardar ' + e.title}
                  aria-pressed={marked}
                  onClick={() =>
                    update({
                      ...boards,
                      [board]: marked
                        ? ids.filter((id) => id !== e.id)
                        : [...ids, e.id],
                    })
                  }
                >
                  {marked ? <Check size={18} /> : <Bookmark size={18} />}
                </button>
              </div>
              <small>
                {e.real ? 'Foto real' : 'Simulación IA'} · {e.tags}
              </small>
              <h3>{e.title}</h3>
              {e.items.map((g) => (
                <Link key={g.slug} to={'/productos/' + g.slug}>
                  {g.name} ↗
                </Link>
              ))}
            </article>
          );
        })}
      </div>
    </section>
  );
}

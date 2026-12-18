import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  MessageCircle,
  Printer,
  ShoppingCart,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../auth/AuthProvider';
import { productCartScope } from '../../lib/productCartHandoff';
import { allowed, amount, normalize, type Good, type Product } from './domain';
import { Exhibit, type Catalog } from './Showroom';
import { useStudio } from './Studio';
import { useRef } from 'react';
import { money, openProforma, useCart } from './Cart';
import { guides } from './guides';
import './advisor.css';

const businesses = {
  'Local comercial': ['vinil', 'lonas', 'volantes-a5', 'tarjetas', 'banner-x'],
  'Restaurante y cafetería': [
    'volantes-a5',
    'vinil',
    'dipticos',
    'lonas',
    'polos',
  ],
  'Profesionales y servicios': [
    'tarjetas',
    'tripticos',
    'roll-up',
    'polos',
    'jarros',
  ],
  'Ferias y eventos': [
    'roll-up',
    'banner-x',
    'volantes-a6',
    'camisetas',
    'pines',
  ],
  'Empresa e instituciones': [
    'polos',
    'tarjetas',
    'tomatodos',
    'gorras-gabardina',
    'jarros',
  ],
  'Regalos y emprendimientos': [
    'jarros',
    'tomatodos',
    'pines',
    'camisetas',
    'tarjetas',
  ],
} as const;
const objectives = {
  'Atraer clientes': ['volantes-a5', 'volantes-a6', 'lonas', 'vinil'],
  'Identificar un negocio': ['vinil', 'lonas', 'tarjetas', 'roll-up'],
  'Presentar servicios': ['tarjetas', 'dipticos', 'tripticos', 'roll-up'],
  'Uniformar equipo': [
    'polos',
    'camisetas',
    'gorras-gabardina',
    'gorras-malla',
  ],
  'Regalar y fidelizar': ['jarros', 'tomatodos', 'pines', 'gorras-malla'],
} as const;
type Business = keyof typeof businesses;
type Objective = keyof typeof objectives;
type Brief = {
  business: Business;
  objective: Objective;
  budget: string;
  client: string;
  query: string;
  required: string[];
  width: string;
  height: string;
};
type Row = {
  g: Good;
  p: Product;
  qty: number;
  width?: number;
  height?: number;
  total: number;
};
type Proposal = {
  title: string;
  target: number;
  rows: Row[];
  missing: string[];
  total: number;
};
type Saved = { id: string; brief: Brief; date: string; selected?: number };
const initial: Brief = {
  business: 'Local comercial',
  objective: 'Atraer clientes',
  budget: '100',
  client: '',
  query: '',
  required: [],
  width: '100',
  height: '100',
};
const totalOf = (rows: Row[]) =>
  rows.reduce((sum, r) => sum + Math.round(r.total * 100), 0) / 100;
const detail = (r: Row) =>
  r.qty + ' uds.' + (r.width ? ' · ' + r.width + ' × ' + r.height + ' cm' : '');
function minimum(
  g: Good,
  catalog: Catalog,
  w: number,
  h: number,
): Row | undefined {
  const choices: Row[] = [];
  for (const sku of g.skus) {
    const p = catalog.get(sku);
    if (!p) continue;
    const area = p.mode === 'area';
    if (area && !(w > 0 && h > 0 && Number.isFinite(w * h))) continue;
    const scale = area ? (w * h) / 10000 : 1;
    const quantities = [
      ...new Set([
        1,
        ...(p.tiers || []).map((tier) => Math.ceil(tier.min_qty / scale)),
      ]),
    ].sort((a, b) => a - b);
    for (const qty of quantities) {
      const price = amount(g, p, qty, w, h);
      if (price && Number.isFinite(price)) {
        choices.push({
          g,
          p,
          qty,
          ...(area ? { width: w, height: h } : {}),
          total: price,
        });
      }
    }
  }
  return choices.sort((a, b) => a.total - b.total || a.qty - b.qty)[0];
}
function rank(goods: Good[], brief: Brief) {
  const terms = normalize(brief.query)
    .split(/\s+/)
    .filter((word) => word.length > 3);
  const preferred = new Set<string>([
    ...businesses[brief.business],
    ...objectives[brief.objective],
  ]);
  const score = (g: Good) => {
    const corpus = normalize(
      [
        g.name,
        g.category,
        g.group,
        g.text,
        ...(guides[g.slug]?.uses || []),
      ].join(' '),
    );
    return (
      (preferred.has(g.slug) ? 5 : 0) +
      terms.filter((term) => corpus.includes(term)).length * 9
    );
  };
  return [...goods].sort((a, b) => score(b) - score(a));
}
function proposals(goods: Good[], catalog: Catalog, brief: Brief): Proposal[] {
  const budget = Number(brief.budget);
  if (!(budget > 0 && Number.isFinite(budget))) return [];
  const sorted = rank(goods, brief);
  const rows = sorted
    .map((g) => minimum(g, catalog, Number(brief.width), Number(brief.height)))
    .filter((r): r is Row => Boolean(r));
  const required = brief.required.map((slug) =>
    rows.find((r) => r.g.slug === slug),
  );
  const missing = brief.required.filter((_, i) => !required[i]);
  const essentials = required.filter((r): r is Row => Boolean(r));
  return [
    { title: 'Esencial', factor: 0.55, limit: 2 },
    { title: 'Equilibrada', factor: 0.8, limit: 4 },
    { title: 'Completa', factor: 1, limit: 6 },
  ].map(({ title, factor, limit }) => {
    const target = Math.max(
      budget * factor,
      Math.min(budget, totalOf(essentials)),
    );
    const selected = [...essentials];
    const absent = missing.map(
      (slug) => goods.find((g) => g.slug === slug)?.name || slug,
    );
    if (totalOf(essentials) > budget)
      absent.push('Los imprescindibles exceden el presupuesto.');
    for (const row of rows) {
      if (
        selected.length >= Math.max(limit, essentials.length) ||
        selected.some((r) => r.g.slug === row.g.slug)
      )
        continue;
      if (totalOf([...selected, row]) <= target + 0.00001) selected.push(row);
    }
    return {
      title,
      target,
      rows: selected,
      missing: absent,
      total: totalOf(selected),
    };
  });
}
function readSaved(key: string): Saved[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || '[]');
    return Array.isArray(value)
      ? value
          .filter(
            (s) =>
              s?.id &&
              s?.date &&
              s?.brief &&
              s.brief.business in businesses &&
              s.brief.objective in objectives &&
              Array.isArray(s.brief.required),
          )
          .slice(0, 15)
      : [];
  } catch {
    return [];
  }
}
function ScopedAdvisor({
  goods,
  catalog,
  storageKey,
}: {
  goods: Good[];
  catalog: Catalog;
  storageKey: string;
}) {
  const auth = useAuth();
  const cart = useCart();
  const deck = useRef<HTMLDialogElement>(null);
  const [presenting, display] = useState(false);
  const { logo } = useStudio();
  const [brief, setBrief] = useState<Brief>(initial);
  const [generated, setGenerated] = useState<Brief | null>(null);
  const [selected, select] = useState(1);
  const [saved, setSaved] = useState(() => readSaved(storageKey));
  const [show, setShow] = useState(false);
  const [notice, setNotice] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const result = generated ? proposals(goods, catalog, generated) : [];
  const chosen = result[selected];
  const ranked = rank(goods, brief);
  const patch = (change: Partial<Brief>) =>
    setBrief((previous) => ({ ...previous, ...change }));
  const valid = (p: Proposal) =>
    p.rows.length > 0 &&
    !p.missing.length &&
    p.total <= Number(generated?.budget);
  const sendToCart = (p: Proposal) => {
    if (valid(p) && cart.addMany(p.rows)) {
      setNotice('Propuesta agregada al carrito.');
      cart.open();
    } else
      setNotice('No se pudo agregar. Revisa el presupuesto y las tarifas.');
  };
  const save = () => {
    if (!generated) return;
    const next = [
      {
        id: crypto.randomUUID(),
        brief: generated,
        selected,
        date: new Date().toLocaleString('es-EC'),
      },
      ...saved,
    ].slice(0, 15);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setNotice('Propuesta guardada en esta sesión.');
    } catch {
      setNotice('No se pudo guardar en esta sesión.');
    }
  };
  const respond = (message: string) => {
    if (!message.trim()) return;
    const q = normalize(message);
    const active = rank(goods, { ...brief, query: message });
    const matches = active.filter((g) =>
      normalize(g.name + ' ' + g.group + ' ' + g.text)
        .split(/\W+/)
        .some((w) => w.length > 4 && q.includes(w)),
    );
    if (/car[oa]|precio|econom|presupuesto/.test(q)) {
      setAnswer(
        'Presenta primero la opción esencial, compara el PVP por unidad y confirma cantidades. Reduce complementos antes de quitar imprescindibles. ' +
          (chosen
            ? 'La opción elegida tiene un subtotal de ' +
              money(chosen.total) +
              '.'
            : 'Genera las tres propuestas para comparar importes.'),
      );
    } else if (/urgente|plazo|entrega|tiempo/.test(q)) {
      setAnswer(
        'Pregunta fecha, cantidad, medidas y si el arte está listo. Confirma disponibilidad y tiempos con producción antes de prometer la entrega.',
      );
    } else if (/descuento|mayorista/.test(q)) {
      setAnswer(
        'Consulta los tramos vigentes en la ficha y el carrito. Valida el PVP calculado antes de ofrecer una condición comercial.',
      );
    } else if (matches.length) {
      setAnswer(
        matches
          .slice(0, 2)
          .map((g) => g.name + ' · ' + (guides[g.slug]?.advice || g.text))
          .join('\n'),
      );
    } else {
      setAnswer(
        'Para ' +
          brief.business.toLowerCase() +
          ', con el objetivo de ' +
          brief.objective.toLowerCase() +
          ', considera ' +
          active
            .slice(0, 3)
            .map((g) => g.name)
            .join(', ') +
          '. Confirma el espacio, la cantidad, el uso y la fecha antes de cotizar.',
      );
    }
  };
  const print = () => {
    if (
      chosen &&
      valid(chosen) &&
      !openProforma(
        chosen.rows.map((r) => ({
          name: r.p.name,
          detail: detail(r),
          total: r.total,
        })),
        chosen.total,
        generated?.client,
        'Propuesta · ' + chosen.title,
      )
    ) {
      setNotice('Permite abrir una ventana para guardar el PDF.');
    }
  };
  return (
    <section className="pc-advisor" aria-label="Asistente comercial">
      <button
        type="button"
        className="pc-advisor-toggle"
        aria-expanded={show}
        onClick={() => setShow(!show)}
      >
        <Sparkles size={22} />
        <span>
          <strong>Asistente comercial</strong>
          <small>
            Construye propuestas, compara presupuestos y prepara la
            conversación.
          </small>
        </span>
        <ChevronDown size={20} />
      </button>
      {show && (
        <div className="pc-advisor-body">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setGenerated({ ...brief });
              select(1);
              setNotice('');
            }}
          >
            <div className="pc-advisor-fields">
              <label>
                Cliente
                <input
                  value={brief.client}
                  onChange={(e) => patch({ client: e.target.value })}
                  placeholder="Nombre o negocio"
                />
              </label>
              <label>
                Tipo de negocio
                <select
                  value={brief.business}
                  onChange={(e) =>
                    patch({ business: e.target.value as Business })
                  }
                >
                  {Object.keys(businesses).map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
              </label>
              <label>
                Objetivo
                <select
                  value={brief.objective}
                  onChange={(e) =>
                    patch({ objective: e.target.value as Objective })
                  }
                >
                  {Object.keys(objectives).map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
              <label>
                Presupuesto USD
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={brief.budget}
                  onChange={(e) => patch({ budget: e.target.value })}
                />
              </label>
              <label>
                Ancho orientativo (cm)
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={brief.width}
                  onChange={(e) => patch({ width: e.target.value })}
                />
              </label>
              <label>
                Alto orientativo (cm)
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={brief.height}
                  onChange={(e) => patch({ height: e.target.value })}
                />
              </label>
            </div>
            <label>
              Cuéntame lo que necesitas
              <textarea
                rows={2}
                value={brief.query}
                onChange={(e) => patch({ query: e.target.value })}
                placeholder="Ej. Abro una cafetería, necesito promoción de inauguración y una vitrina atractiva."
              />
            </label>
            <fieldset>
              <legend>Imprescindibles</legend>
              <div className="pc-advisor-chips">
                {goods.map((g) => (
                  <button
                    type="button"
                    key={g.slug}
                    aria-pressed={brief.required.includes(g.slug)}
                    onClick={() =>
                      patch({
                        required: brief.required.includes(g.slug)
                          ? brief.required.filter((s) => s !== g.slug)
                          : [...brief.required, g.slug],
                      })
                    }
                  >
                    {brief.required.includes(g.slug) && <Check size={14} />}{' '}
                    {g.name}
                  </button>
                ))}
              </div>
            </fieldset>
            <button className="pc-advisor-primary" type="submit">
              <Sparkles size={17} /> Generar 3 propuestas
            </button>
          </form>
          {generated && (
            <div className="pc-advisor-results">
              <div className="pc-advisor-title">
                <h3>
                  Propuestas para {generated.client.trim() || 'el cliente'}
                </h3>
                <button type="button" onClick={save}>
                  <Bookmark size={16} /> Guardar en sesión
                </button>
              </div>
              <p>
                Precios vigentes del catálogo · Cantidades mínimas cotizables.
                Las medidas son orientativas y se pueden ajustar en carrito.
              </p>
              <div className="pc-advisor-proposals">
                {result.map((p, i) => (
                  <article
                    className={selected === i ? 'is-selected' : ''}
                    key={p.title}
                  >
                    <div className="pc-advisor-cardhead">
                      <h3>{p.title}</h3>
                      {i === 1 && <small>Intermedia</small>}
                    </div>
                    <strong className="pc-advisor-amount">
                      {money(p.total)}
                    </strong>
                    <small>
                      Objetivo {money(p.target)} ·{' '}
                      {p.total <= Number(generated.budget)
                        ? 'Disponible ' +
                          money(Number(generated.budget) - p.total)
                        : 'Excede el presupuesto'}
                    </small>
                    <ul>
                      {p.rows.map((r) => (
                        <li key={r.g.slug}>
                          <div>
                            <b>{r.p.name}</b>
                            <small>{detail(r)}</small>
                          </div>
                          <span>{money(r.total)}</span>
                        </li>
                      ))}
                    </ul>
                    {!p.rows.length && (
                      <p>Ninguna tarifa disponible dentro del presupuesto.</p>
                    )}
                    {p.missing.length > 0 && (
                      <p role="alert">Pendiente: {p.missing.join(', ')}</p>
                    )}
                    <button
                      type="button"
                      aria-pressed={selected === i}
                      onClick={() => select(i)}
                    >
                      {selected === i ? 'Elegida' : 'Elegir'}{' '}
                      {selected === i && <Check size={16} />}
                    </button>
                    <button
                      type="button"
                      disabled={!valid(p)}
                      onClick={() => sendToCart(p)}
                    >
                      <ShoppingCart size={16} /> Al carrito
                    </button>
                  </article>
                ))}
              </div>
              <p>
                IVA, instalación, terminaciones y entrega sujetos a
                confirmación.
              </p>
              {chosen && (
                <div className="pc-advisor-presentation">
                  <div>
                    <h3>Presentación · {chosen.title}</h3>
                    <p>
                      {generated.client
                        ? 'Preparada para ' + generated.client + ' · '
                        : ''}
                      {generated.business} · {generated.objective}
                    </p>
                  </div>
                  <button
                    disabled={!valid(chosen)}
                    onClick={() => {
                      display(true);
                      deck.current?.showModal();
                    }}
                  >
                    Presentar selección
                  </button>
                  <dialog
                    className="vr-modal"
                    ref={deck}
                    aria-label="Presentación de propuesta"
                    onClose={() => display(false)}
                  >
                    {presenting && (
                      <div className="vr-content">
                        <header className="pc-row">
                          <strong>
                            {chosen.title} ·{' '}
                            {generated.client || generated.business}
                          </strong>
                          <button onClick={() => deck.current?.close()}>
                            Cerrar
                          </button>
                        </header>
                        <Exhibit
                          rows={chosen.rows.map((r) => r.g)}
                          catalog={catalog}
                          portfolio={false}
                          proposal={{
                            client: generated.client || generated.business,
                            logo: logo?.src,
                            total: money(chosen.total),
                            lines: chosen.rows.map((r) => ({
                              title: r.p.name,
                              price: money(r.total),
                              detail: detail(r),
                            })),
                          }}
                        />
                      </div>
                    )}
                  </dialog>
                  <button
                    type="button"
                    disabled={!valid(chosen)}
                    onClick={print}
                  >
                    <Printer size={16} /> Imprimir / PDF
                  </button>
                </div>
              )}
            </div>
          )}
          {saved.length > 0 && (
            <div className="pc-advisor-saved">
              <h3>Guardadas en esta sesión</h3>
              {saved.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setBrief(s.brief);
                    setGenerated(s.brief);
                    select(
                      s.selected === 0 || s.selected === 2 ? s.selected : 1,
                    );
                    setNotice(
                      'Propuesta recuperada y recalculada con los precios actuales.',
                    );
                  }}
                >
                  {s.brief.client || s.brief.business} ·{' '}
                  {money(Number(s.brief.budget))} · {s.date}
                </button>
              ))}
            </div>
          )}
          <div className="pc-advisor-support">
            <div>
              <h3>Asistente de conversación</h3>
              <p>Consulta local de productos, usos y respuestas comerciales.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  respond(question);
                }}
              >
                <label>
                  Consulta
                  <textarea
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="¿Qué recomiendo si el cliente tiene poco presupuesto?"
                  />
                </label>
                <button type="submit">
                  <MessageCircle size={16} /> Consultar
                </button>
              </form>
              <div className="pc-advisor-chips">
                {[
                  'Me parece caro',
                  'Lo necesito urgente',
                  '¿Hay descuento?',
                ].map((q) => (
                  <button
                    type="button"
                    key={q}
                    onClick={() => {
                      setQuestion(q);
                      respond(q);
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
              {answer && (
                <p className="pc-advisor-answer" role="status">
                  {answer}
                </p>
              )}
            </div>
            <div>
              <h3>Argumentos y venta cruzada</h3>
              {(chosen?.rows.map((r) => r.g) || ranked.slice(0, 2))
                .slice(0, 3)
                .map((g) => (
                  <p key={g.slug}>
                    <b>{g.name}</b> · {guides[g.slug]?.advice || g.text}
                  </p>
                ))}
              <h4>Complementos sugeridos</h4>
              <div className="pc-advisor-complements">
                {ranked
                  .filter((g) => !chosen?.rows.some((r) => r.g.slug === g.slug))
                  .slice(0, 3)
                  .map((g) => (
                    <Link to={'/productos/' + g.slug} key={g.slug}>
                      {g.name} <ArrowUpRight size={14} />
                    </Link>
                  ))}
              </div>
              <h4>Antes de confirmar</h4>
              <p>
                Verifica medidas, arte final, existencias, plazo y acabados. Si
                el producto requiere una tarifa especial, consulta la ficha.
              </p>
              <div className="pc-advisor-complements">
                {auth.hasPermission('sales', 'view') && (
                  <Link to="/operaciones/pos">
                    Historial de ventas <ArrowUpRight size={14} />
                  </Link>
                )}
                {auth.hasPermission('inventory', 'view') && (
                  <Link to="/operaciones/inventario">
                    Existencias <ArrowUpRight size={14} />
                  </Link>
                )}
                {auth.hasPermission('finance', 'view') &&
                  auth.hasPermission('inventory_costs', 'view') &&
                  auth.hasPermission('inventory_costs', 'view_costs') && (
                    <Link to="/operaciones/finanzas">
                      Costos y rentabilidad <ArrowUpRight size={14} />
                    </Link>
                  )}
              </div>
            </div>
          </div>
          {notice && (
            <p className="pc-advisor-answer" role="status">
              {notice}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
export function Advisor({
  goods,
  catalog,
}: {
  goods: Good[];
  catalog: Catalog;
}) {
  const auth = useAuth();
  const scope = productCartScope(
    auth.organizationId,
    auth.user?.id,
    auth.branchScopes,
  );
  if (!scope || !allowed(auth)) return null;
  return (
    <ScopedAdvisor
      key={scope}
      storageKey={'visualcorp:advisor:v1:' + scope}
      goods={goods}
      catalog={catalog}
    />
  );
}

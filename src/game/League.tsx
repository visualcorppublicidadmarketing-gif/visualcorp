import { useEffect, useState } from 'react';
import { Trophy, X, Lock, Check, ChevronRight } from 'lucide-react';
import { supabasePublicConfig } from '../lib/supabaseClient';
export const stages = [
  'Horizonte',
  'Frecuencia',
  'Eclipse',
  'Glaciar',
  'Magma',
  'Selva eléctrica',
  'Órbita',
  'Tormenta',
  'Supernova',
];
export const ships = ['Vértice', 'Cometa', 'Manta', 'Espectro', 'Fénix'];
export const costs = [0, 10, 35, 80, 150];
const colors = ['#71fbff', '#ffa138', '#32ffd5', '#de7cff', '#ffe16d'];
export type Run = {
  date: string;
  ship: number;
  moves: [number, number][];
  tick: number;
};
export const raceDate = () =>
  new Date(Date.now() - 18000000).toISOString().slice(0, 10);
type Result = {
  place: number;
  points: number;
  meters: number;
  tag: string;
  mine: boolean;
  ship: number;
};
type Board = { tag: string; rows: Result[] };
let id = '';
function identity() {
  if (!id) {
    try {
      id = localStorage.getItem('rush.pilot.v2') || '';
    } catch {}
    if (!/^[a-f0-9-]{36}$/.test(id)) {
      id = crypto.randomUUID();
      try {
        localStorage.setItem('rush.pilot.v2', id);
      } catch {}
    }
  }
  return id;
}
function alias(tag: string) {
  return (
    ['Orión', 'Nova', 'Astra', 'Lince', 'Cóndor', 'Delta', 'Vega', 'Pulsar'][
      parseInt(tag[0], 16) % 8
    ] +
    ' · ' +
    tag.slice(-5).toUpperCase()
  );
}
async function request(mode: string, run?: Run): Promise<Board> {
  const res = await fetch(
    supabasePublicConfig.url + '/functions/v1/prisma-rush',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabasePublicConfig.key,
      },
      body: JSON.stringify({ mode, id: identity(), ...run }),
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!res.ok) throw Error('ranking');
  return res.json();
}
export function League({ close, run }: { close: () => void; run?: Run }) {
  const [daily, day] = useState(false),
    [board, show] = useState<Board>(),
    [problem, error] = useState(false),
    [retry, again] = useState(0),
    [pending, send] = useState(false),
    [posted, done] = useState(false);
  useEffect(() => {
    let live = true;
    show(undefined);
    error(false);
    request(daily ? 'today' : 'all')
      .then((x) => {
        if (live) show(x);
      })
      .catch(() => {
        if (live) error(true);
      });
    return () => {
      live = false;
    };
  }, [daily, retry]);
  async function submit() {
    if (!run || pending) return;
    send(true);
    error(false);
    try {
      await request('submit', run);
      done(true);
      day(false);
      again((n) => n + 1);
    } catch {
      error(true);
    } finally {
      send(false);
    }
  }
  return (
    <section
      className="rush-overlay league"
      role="dialog"
      aria-modal="true"
      aria-label="Ranking de pilotos"
    >
      <div className="rush-panel">
        <div className="league-row">
          <Trophy />
          <h2>Ranking</h2>
          <button aria-label="Cerrar ranking" onClick={close}>
            <X />
          </button>
        </div>
        {board && <small>Tu piloto · {alias(board.tag)}</small>}
        {run && !posted && (
          <>
            <p>
              Al publicar, compartes tu alias automático, nave y resultado. El
              servidor verifica tus movimientos.
            </p>
            <button className="rush-start" disabled={pending} onClick={submit}>
              {pending ? 'Verificando…' : 'Publicar marca'}
            </button>
          </>
        )}
        {posted && (
          <p role="status">Carrera verificada. Se conserva tu mejor marca.</p>
        )}
        <div className="league-row">
          <button aria-pressed={!daily} onClick={() => day(false)}>
            Histórico
          </button>
          <button aria-pressed={daily} onClick={() => day(true)}>
            Hoy · Ecuador
          </button>
        </div>
        {problem ? (
          <button onClick={() => again((n) => n + 1)}>
            Sin conexión o carrera inválida · Reintentar
          </button>
        ) : !board ? (
          <p>Buscando resultados…</p>
        ) : !board.rows.length ? (
          <p>Aún no hay marcas. ¡Inaugura el podio!</p>
        ) : (
          <ol>
            {board.rows.map((r) => (
              <li key={r.place} className={r.mine ? 'mine' : ''}>
                <b>#{r.place}</b>
                <span>
                  {alias(r.tag)}
                  <small>
                    {ships[r.ship]} · {r.meters} m
                  </small>
                </span>
                <strong>{r.points} pts</strong>
              </li>
            ))}
          </ol>
        )}
        <p>
          Top 25 y tu posición. Un piloto por navegador. Los empates se deciden
          por distancia y orden de llegada.
        </p>
      </div>
    </section>
  );
}
export function Hangar({
  ship,
  crystals,
  select,
  close,
}: {
  ship: number;
  crystals: number;
  select: (n: number) => void;
  close: () => void;
}) {
  const [preview, look] = useState(ship);
  return (
    <div className="rush-dock">
      <small>HANGAR　/　◆ {crystals}</small>
      <h2 style={{ color: colors[preview] }}>{ships[preview]}</h2>
      <div>
        {ships.map((name, i) => (
          <button
            key={i}
            style={{ color: colors[i] }}
            aria-label={name}
            aria-pressed={preview === i}
            onClick={() => {
              look(i);
              select(i);
            }}
          >
            {i + 1}{' '}
            {costs[i] > crystals ? (
              <Lock size={13} />
            ) : i === ship ? (
              <Check size={13} />
            ) : null}
          </button>
        ))}
      </div>
      <p>
        {crystals < costs[preview]
          ? 'Te faltan ' +
            (costs[preview] - crystals) +
            ' cristales de campaña.'
          : 'Disponible · Todas las naves compiten en igualdad.'}
      </p>
      <button onClick={close}>
        {crystals < costs[preview] ? 'Volver' : 'Usar ' + ships[preview]}
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

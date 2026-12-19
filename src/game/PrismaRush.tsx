import { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Trophy,
  Shield,
  Diamond,
  Heart,
  TriangleAlert,
  HelpCircle,
  X,
} from 'lucide-react';
import { createGame, type Frame } from './engine';
import { createAudio } from './audio';
import { createScene } from './scene';
import { flatScene } from './flat';
import './rush.css';

const read = (k: string) => {
  try {
    return localStorage.getItem('prisma.rush.' + k);
  } catch {
    return null;
  }
};
function save(k: string, v: string) {
  try {
    localStorage.setItem('prisma.rush.' + k, v);
  } catch {}
}
import {
  Hangar,
  League,
  raceDate,
  stages,
  ships,
  costs,
  type Run,
} from './League';
import { Orbit, Rocket, Magnet, HeartPulse, Ghost } from 'lucide-react';
import './league.css';
const number = (v: number) => v.toLocaleString('es-EC');
export default function PrismaRush() {
  const root = useRef<HTMLElement>(null),
    surface = useRef<HTMLDivElement>(null);
  const audio = useRef<ReturnType<typeof createAudio> | null>(null);
  const [best, record] = useState(() => Number(read('record')) || 0);
  const [sound, enable] = useState(() => read('sound') !== 'off');
  const [full, screen] = useState(false),
    [help, guide] = useState(false),
    [fresh, mark] = useState(false);
  const [page, panel] = useState<'home' | 'hangar' | 'practice' | 'ranking'>(
    'home',
  );
  const [crystals, bank] = useState(() =>
    Math.max(0, Number(read('crystals')) || 0),
  );
  const balance = useRef(crystals);
  const [ship, equip] = useState(() => {
    const i = Number(read('ship'));
    return costs[i] <= crystals ? i : 0;
  });
  const [sector, stage] = useState(1);
  const [unlocked, unlock] = useState('');
  const practice = useRef(0);
  const run = useRef<Run>({ date: '', ship: 0, moves: [], tick: 0 });
  const [game] = useState<ReturnType<typeof createGame>>(() =>
    createGame((e) => {
      audio.current?.event(e);
      if (e === 'gem' && notice.current) {
        const badge = notice.current;
        badge.textContent = '+' + 10 * Math.min(10, game.state.combo);
        badge.animate?.(
          [
            { opacity: 1, translate: '0 0' },
            { opacity: 0, translate: '0 -32px' },
          ],
          { duration: 650 },
        );
      }
      if (e === 'lost' || e === 'won') {
        audio.current?.play(false);
        run.current.tick = game.state.tick;
        if (practice.current) return;
        const score = game.state.score;
        const prior = balance.current;
        const total = prior + game.state.gems;
        balance.current = total;
        bank(total);
        save('crystals', String(total));
        unlock(
          ships
            .filter((_, i) => prior < costs[i] && total >= costs[i])
            .join(' · '),
        );
        if (score > Number(read('record') || 0)) {
          record(score);
          mark(true);
          save('record', String(score));
        }
      }
    }),
  );
  const [s, sync] = useState<Frame>(() => ({ ...game.state }));
  const notice = useRef<HTMLElement>(null);
  function preview(n: number, level: number) {
    game.state.ship = n;
    game.state.sector = level;
    stage(level);
    sync({ ...game.state });
    window.dispatchEvent(new Event('resize'));
  }
  function home() {
    panel('home');
    practice.current = 0;
    audio.current?.play(false);
    game.start(1, ship, 1);
    game.state.phase = 'menu';
    preview(ship, 1);
  }
  function launch(level: number) {
    mark(false);
    unlock('');
    panel('home');
    practice.current = level;
    const date = raceDate();
    run.current = { date, ship, moves: [], tick: 0 };
    audio.current?.unlock();
    game.start(Number(date.replaceAll('-', '')), ship, level || 1);
    audio.current?.play(true);
    sync({ ...game.state });
  }
  const action = useRef((cmd: string) => {});
  action.current = (cmd) => {
    const phase = game.state.phase;
    if (cmd === 'background') {
      if (phase === 'playing') {
        game.pause();
        audio.current?.play(false);
        sync({ ...game.state });
      }
      return;
    }
    if (page !== 'home' && cmd !== 'sound' && cmd !== 'full') {
      if (cmd === 'pause') {
        if (page === 'ranking') panel('home');
        else home();
      }
      return;
    }
    if (cmd === 'help') {
      guide(!help);
      return;
    }
    if (help) {
      if (cmd === 'pause' || cmd === 'enter') guide(false);
      return;
    }
    audio.current?.unlock();
    if (cmd === 'sound') {
      audio.current?.setEnabled(!sound);
      enable(!sound);
      save('sound', sound ? 'off' : 'on');
      return;
    }
    if (cmd === 'full') {
      if (document.fullscreenElement)
        void document.exitFullscreen().catch(() => {});
      else void root.current?.requestFullscreen?.().catch(() => {});
      return;
    }
    if (cmd === 'left' || cmd === 'right') {
      if (phase !== 'playing') return;
      const old = game.state.x;
      game.move(cmd === 'left' ? -1 : 1);
      if (old !== game.state.x) {
        audio.current?.event('move');
        if (!practice.current)
          run.current.moves.push([game.state.tick, cmd === 'left' ? -1 : 1]);
      }
    } else if (
      (cmd === 'pause' || cmd === 'enter') &&
      (phase === 'playing' || phase === 'paused')
    ) {
      game.pause();
      audio.current?.play(game.state.phase === 'playing');
    } else if (cmd === 'enter' || cmd === 'restart') {
      launch(practice.current);
    }
    sync({ ...game.state });
  };
  useEffect(() => {
    game.state.ship = ship;
    sync({ ...game.state });
    audio.current = createAudio();
    const old = document.title;
    document.title = 'Prisma Rush · Visual Corp';
    const host = surface.current!;
    let canvas = document.createElement('canvas');
    host.append(canvas);
    let view: ReturnType<typeof createScene>;
    const fallback = () => {
      canvas.remove();
      canvas = document.createElement('canvas');
      host.append(canvas);
      return flatScene(canvas);
    };
    try {
      view = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      })
        ? createScene(canvas)
        : fallback();
    } catch {
      view = fallback();
    }
    const lost = (e: Event) => {
      e.preventDefault();
      action.current('background');
      view.dispose();
      view = fallback();
    };
    canvas.addEventListener('webglcontextlost', lost);
    audio.current?.setEnabled(read('sound') !== 'off');
    let last = performance.now(),
      raf = 0,
      lastSync = 0,
      t = 0,
      dirty = true;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const resize = () => {
      dirty = true;
    };
    const loop = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const active = game.state.phase === 'playing';
      if (
        !document.hidden &&
        (dirty || active || (game.state.phase === 'menu' && !reduce.matches))
      ) {
        const lives = game.state.lives,
          oldSector = game.state.sector;
        const oldGhost = game.state.ghost,
          oldMagnet = game.state.magnet;
        if (active || game.state.phase === 'menu') {
          game.step(dt);
          t += dt;
        }
        if (
          active &&
          (game.state.lives > lives ||
            (!oldGhost && game.state.ghost) ||
            (!oldMagnet && game.state.magnet))
        )
          audio.current?.event('shield');
        if (active && game.state.sector !== oldSector)
          audio.current?.event('start');
        view.render(game.state, t);
        dirty = false;
        if (
          active &&
          (now - lastSync >= 50 || game.state.phase !== 'playing')
        ) {
          sync({ ...game.state });
          lastSync = now;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    const background = () => {
      action.current('background');
      last = performance.now();
    };
    const fullscreen = () => {
      screen(!!document.fullscreenElement);
      resize();
    };
    const keys = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const cmd = (
        {
          ArrowLeft: 'left',
          ArrowRight: 'right',
          KeyA: 'left',
          KeyD: 'right',
          KeyP: 'pause',
          Escape: 'pause',
          Space: 'enter',
          Enter: 'enter',
          KeyM: 'sound',
          KeyF: 'full',
        } as Record<string, string>
      )[e.code];
      if (!cmd) return;
      if (
        cmd === 'enter' &&
        e.target instanceof HTMLElement &&
        e.target.closest('button,a') &&
        e.target.matches(':focus-visible')
      )
        return;
      e.preventDefault();
      if (!e.repeat) action.current(cmd);
    };
    window.addEventListener('resize', resize);
    window.addEventListener('keydown', keys);
    window.addEventListener('blur', background);
    document.addEventListener('visibilitychange', background);
    document.addEventListener('fullscreenchange', fullscreen);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('keydown', keys);
      window.removeEventListener('blur', background);
      document.removeEventListener('visibilitychange', background);
      document.removeEventListener('fullscreenchange', fullscreen);
      canvas.removeEventListener('webglcontextlost', lost);
      view.dispose();
      audio.current?.dispose();
      canvas.remove();
      document.title = old;
    };
  }, [game]);
  const start = useRef(0);
  const menu = s.phase === 'menu',
    playing = s.phase === 'playing',
    paused = s.phase === 'paused';
  const control = (cmd: string, label: string, icon: React.ReactNode) => (
    <button
      aria-label={label}
      title={label}
      onClick={(e) => {
        e.currentTarget.blur();
        action.current(cmd);
      }}
    >
      {icon}
    </button>
  );
  return (
    <main ref={root} className="rush" aria-label="Prisma Rush">
      <div
        className="rush-world"
        ref={surface}
        aria-hidden="true"
        onPointerDown={(e) => {
          start.current = e.clientX;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerUp={(e) => {
          const dx = e.clientX - start.current;
          action.current(
            (Math.abs(dx) > 24 ? dx : e.clientX - innerWidth / 2) < 0
              ? 'left'
              : 'right',
          );
        }}
      />
      <div className="rush-vignette" />
      <b ref={notice} className="rush-bonus" />
      <header className="rush-top">
        {playing ? (
          <div className="rush-lives" aria-label={s.lives + ' vidas'}>
            {[1, 2, 3].map((n) => (
              <Heart
                key={n}
                size={20}
                fill={n <= s.lives ? 'currentColor' : 'none'}
              />
            ))}
            {s.shield && <Shield color="#68faff" />}
          </div>
        ) : (
          <a href="/" aria-label="Volver al inicio">
            <ArrowLeft size={18} />
            <span>Visual Corp</span>
          </a>
        )}
        <div>
          {menu &&
            page === 'home' &&
            control('help', 'Cómo jugar', <HelpCircle />)}
          {control(
            'sound',
            sound ? 'Silenciar' : 'Activar sonido',
            sound ? <Volume2 /> : <VolumeX />,
          )}
          {document.fullscreenEnabled &&
            !playing &&
            control(
              'full',
              full ? 'Salir de pantalla completa' : 'Pantalla completa',
              full ? <Minimize /> : <Maximize />,
            )}
          {playing && control('pause', 'Pausa', <Pause />)}
        </div>
      </header>
      {page === 'ranking' && (
        <League
          close={() => panel('home')}
          run={!menu && !paused && !practice.current ? run.current : undefined}
        />
      )}
      {page === 'hangar' && (
        <Hangar
          ship={ship}
          crystals={crystals}
          select={(i) => preview(i, 1)}
          close={() => {
            const n =
              costs[game.state.ship] <= crystals ? game.state.ship : ship;
            equip(n);
            save('ship', String(n));
            preview(n, 1);
            panel('home');
          }}
        />
      )}
      {page === 'practice' && (
        <div className="rush-dock">
          <small>PRÁCTICA · SECTOR {sector} / 9</small>
          <h2>{stages[sector - 1]}</h2>
          <div>
            <button
              aria-label="Sector anterior"
              onClick={() => preview(ship, sector === 1 ? 9 : sector - 1)}
            >
              <ChevronLeft />
            </button>
            <button onClick={() => launch(sector)}>Practicar</button>
            <button
              aria-label="Sector siguiente"
              onClick={() => preview(ship, (sector % 9) + 1)}
            >
              <ChevronRight />
            </button>
          </div>
          <p>Desde aquí hasta la meta. Sin ranking ni desbloqueos.</p>
          <button onClick={home}>Volver al menú</button>
        </div>
      )}
      {menu && !help && page === 'home' && (
        <>
          <div className="rush-title">
            <small>VISUAL CORP　 /　 ARCADE</small>
            <h1>
              PRISMA <em>RUSH</em>
            </h1>
            <b>
              <Trophy size={15} /> RÉCORD　{number(best)}
            </b>
          </div>
          <nav className="rush-hub">
            <button onClick={() => panel('hangar')}>
              <Rocket />
              Hangar
              <small>
                {ships[ship]} · ◆ {crystals}
              </small>
            </button>
            <button onClick={() => panel('practice')}>
              <Orbit />
              Sectores<small>Práctica libre</small>
            </button>
            <button onClick={() => panel('ranking')}>
              <Trophy />
              Ranking<small>Top mundial</small>
            </button>
          </nav>
          <div className="rush-bottom">
            <button
              className="rush-start"
              onClick={() => action.current('enter')}
            >
              JUGAR <ChevronsRight />
            </button>
            <span>9 sectores　·　5.400 m　·　3 vidas</span>
          </div>
        </>
      )}
      {playing && (
        <>
          <div className="rush-stats">
            <span>
              {practice.current ? 'Práctica · ' : ''}
              {s.sector} · {stages[s.sector - 1]}　/　{Math.floor(s.distance)} m
            </span>
            <div>
              <i style={{ width: s.distance / 54 + '%' }} />
            </div>
            <strong>
              {number(s.score)} <small>PTS</small>
            </strong>
          </div>
          <div className="rush-speed">
            <div className="rush-charge" aria-label="Carga del nitro">
              {Array.from({ length: 5 }, (_, i) => (
                <i key={i} data-lit={s.boost > 0 || i < s.combo % 5} />
              ))}
            </div>
            <strong>{Math.round(s.speed * 3.6)}</strong> KM/H{' '}
            <span>
              ◆ {s.gems}　×{Math.max(1, Math.min(10, s.combo))}
            </span>
          </div>
          {s.distance % 600 < 65 && s.sector > 1 && (
            <div className="rush-checkpoint" key={s.sector}>
              0{s.sector}　/　{stages[s.sector - 1]}
            </div>
          )}
          <div className="rush-powers">
            {s.hit > 0 && <b>IMPACTO</b>}
            {s.shield && (
              <b>
                <Shield />
                Escudo
              </b>
            )}
            {s.magnet > 0 && (
              <b>
                <Magnet />
                {Math.ceil(s.magnet * 8)} s
              </b>
            )}
            {s.ghost > 0 && (
              <b>
                <Ghost />
                {Math.ceil(s.ghost * 5)} s
              </b>
            )}
            {s.boost > 0 && <b>Nitro {Math.ceil(s.boost * 4)} s</b>}
          </div>
          <div className="rush-steer">
            {control('left', 'Izquierda', <ChevronLeft />)}
            {control('right', 'Derecha', <ChevronRight />)}
          </div>
          {!s.gems && s.distance < 110 && (
            <p className="rush-hint">
              ←　Cambia de carril　→
              <br />
              Recoge ◆ y evita los muros rojos
            </p>
          )}
        </>
      )}
      {page === 'home' && (help || (!menu && !playing)) && (
        <section className="rush-overlay">
          <div className="rush-panel">
            {help ? (
              <>
                <h2>Cómo jugar</h2>
                <p>
                  Usa ← → o A y D. En móvil, desliza o toca el lado al que
                  quieres ir.
                </p>
                <p>
                  <Diamond /> Suma cristales sin chocar. Cada cinco activan el
                  nitro.
                </p>
                <p>
                  <Shield /> El escudo absorbe un impacto.
                </p>
                <p>
                  <Magnet /> Imán durante 8 s · recoge cristales de los tres
                  carriles.
                </p>
                <p>
                  <Ghost /> Fase durante 5 s · atraviesa los muros.
                </p>
                <p>
                  <HeartPulse /> Reparación · recupera una vida.
                </p>
                <p>
                  <TriangleAlert /> Evita los muros rojos y completa 5.400
                  metros.
                </p>
                <p>P o espacio para pausar · M para sonido</p>
                <button className="rush-start" onClick={() => guide(false)}>
                  Entendido <X />
                </button>
              </>
            ) : (
              <>
                <small>
                  {paused
                    ? 'SECTOR 0' + s.sector
                    : fresh
                      ? 'NUEVO RÉCORD'
                      : 'PRISMA RUSH'}
                </small>
                <h2>
                  {paused
                    ? 'Pausa'
                    : s.phase === 'won'
                      ? '¡Meta alcanzada!'
                      : 'Fin de carrera'}
                </h2>
                <strong>{number(s.score)} PTS</strong>
                {!paused && !!unlocked && <p>Desbloqueo · {unlocked}</p>}
                {!paused && (
                  <p>
                    {practice.current
                      ? 'Práctica libre'
                      : 'Campaña · ◆ ' + crystals + ' acumulados'}
                  </p>
                )}
                <p>
                  {Math.floor(s.distance)} m　·　{s.gems} cristales
                </p>
                <button
                  className="rush-start"
                  onClick={() => action.current('enter')}
                >
                  {paused ? 'Continuar' : 'Otra carrera'}
                  <ChevronsRight />
                </button>
                {paused && (
                  <button onClick={() => action.current('restart')}>
                    Reiniciar
                  </button>
                )}
                {!paused && !practice.current && (
                  <button onClick={() => panel('ranking')}>
                    <Trophy size={16} />
                    Ranking y publicar marca
                  </button>
                )}
                <button onClick={home}>Menú del juego</button>
              </>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

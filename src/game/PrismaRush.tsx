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
const stages = ['Horizonte', 'Frecuencia', 'Eclipse'];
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
        const score = game.state.score;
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
      if (old !== game.state.x) audio.current?.event('move');
    } else if (
      (cmd === 'pause' || cmd === 'enter') &&
      (phase === 'playing' || phase === 'paused')
    ) {
      game.pause();
      audio.current?.play(game.state.phase === 'playing');
    } else if (cmd === 'enter' || cmd === 'restart') {
      mark(false);
      game.start();
      audio.current?.play(true);
    }
    sync({ ...game.state });
  };
  useEffect(() => {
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
        if (active || game.state.phase === 'menu') {
          game.step(dt);
          t += dt;
        }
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
          {menu && control('help', 'Cómo jugar', <HelpCircle />)}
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
      {menu && !help && (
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
          <div className="rush-bottom">
            <button
              className="rush-start"
              onClick={() => action.current('enter')}
            >
              JUGAR <ChevronsRight />
            </button>
            <span>3 sectores　·　2.400 m　·　3 vidas</span>
          </div>
        </>
      )}
      {playing && (
        <>
          <div className="rush-stats">
            <span>
              {stages[s.sector - 1]}　/　{Math.floor(s.distance)} m
            </span>
            <div>
              <i style={{ width: s.distance / 24 + '%' }} />
            </div>
            <strong>
              {number(s.score)} <small>PTS</small>
            </strong>
          </div>
          <div className="rush-speed">
            <strong>{Math.round(s.speed * 3.6)}</strong> KM/H{' '}
            <span>
              ◆ {s.gems}　×{Math.max(1, Math.min(10, s.combo))}
            </span>
          </div>
          {(s.boost > 0 || s.shield || s.hit > 0) && (
            <div className="rush-status">
              {s.hit > 0 ? 'IMPACTO' : s.boost > 0 ? 'NITRO' : 'ESCUDO'}
            </div>
          )}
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
      {(help || (!menu && !playing)) && (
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
                  <TriangleAlert /> Evita los muros rojos y completa 2.400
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
                <a href="/">Volver a Visual Corp</a>
              </>
            )}
          </div>
        </section>
      )}
    </main>
  );
}

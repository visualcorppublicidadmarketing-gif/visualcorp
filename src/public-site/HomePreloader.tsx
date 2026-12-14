import { useEffect, useState } from 'react';
import { prepareServiceKeycaps } from './ServiceKeycap';
import './home-preloader.css';

let shown = false;

export function HomePreloader() {
  const [phase, setPhase] = useState<'loading' | 'leaving' | 'done'>(() => shown ? 'done' : 'loading');

  useEffect(() => {
    if (shown) return;
    shown = true;
    let cancelled = false;
    const started = performance.now();
    let minimumTimer = 0;
    let exitTimer = 0;
    const timeout = new Promise<void>((resolve) => {
      minimumTimer = window.setTimeout(resolve, 2200);
    });
    const ready = Promise.allSettled([
      prepareServiceKeycaps(),
      document.fonts.ready,
    ]);

    void Promise.race([ready, timeout]).then(() => {
      if (cancelled) return;
      const remaining = Math.max(0, 1450 - (performance.now() - started));
      window.clearTimeout(minimumTimer);
      minimumTimer = window.setTimeout(() => {
        if (cancelled) return;
        setPhase('leaving');
        exitTimer = window.setTimeout(() => setPhase('done'), 720);
      }, remaining);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(minimumTimer);
      window.clearTimeout(exitTimer);
      shown = false;
    };
  }, []);

  if (phase === 'done') return null;
  return (
    <div className="vc-home-preloader" data-leaving={phase === 'leaving' || undefined} role="status" aria-live="polite">
      <div className="vc-home-preloader__ambient" aria-hidden="true" />
      <div className="vc-home-preloader__content">
        <div className="vc-home-preloader__mark" aria-hidden="true">
          <span className="vc-home-preloader__halo" />
          <span className="vc-home-preloader__orbit vc-home-preloader__orbit--one" />
          <span className="vc-home-preloader__orbit vc-home-preloader__orbit--two" />
          <span className="vc-home-preloader__orbit vc-home-preloader__orbit--three" />
          <span className="vc-home-preloader__spark vc-home-preloader__spark--one" />
          <span className="vc-home-preloader__spark vc-home-preloader__spark--two" />
          <span className="vc-home-preloader__core">
            <i /><i /><i /><i /><i /><i />
          </span>
        </div>
        <div className="vc-home-preloader__brand">
          <img src="/brand/visualcorp-wordmark-white-original.png" alt="Visual Corp" />
        </div>
        <div className="vc-home-preloader__line" aria-hidden="true"><i /></div>
        <span className="vc-home-preloader__status">Preparando la experiencia</span>
      </div>
    </div>
  );
}

import { useEffect, useState, type RefObject } from 'react';

// Decorative media starts after user interaction or a quiet period. Secondary
// videos also wait until their container approaches the viewport.
export function useDeferredMedia(container?: RefObject<HTMLElement | null>) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let intent = false;
    let visible = !container || typeof IntersectionObserver === 'undefined';
    const start = () => {
      if (intent && visible) setReady(true);
    };
    const onIntent = () => { intent = true; start(); };
    const timer = window.setTimeout(onIntent, 8000);
    const events = ['scroll', 'pointerdown', 'keydown', 'touchstart'] as const;
    events.forEach(event => window.addEventListener(event, onIntent, { passive: true }));
    let observer: IntersectionObserver | undefined;
    if (container?.current && !visible) {
      observer = new IntersectionObserver(entries => {
        visible = entries.some(entry => entry.isIntersecting);
        start();
      }, { rootMargin: '150px' });
      observer.observe(container.current);
    } else if (container && !container.current) {
      visible = true;
    }
    return () => {
      window.clearTimeout(timer);
      events.forEach(event => window.removeEventListener(event, onIntent));
      observer?.disconnect();
    };
  }, [container]);
  return ready;
}

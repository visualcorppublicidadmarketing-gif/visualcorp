import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import './public-pointer.css';

const pointerQuery = '(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';
const nativeControls = 'input, textarea, select, [contenteditable], iframe, canvas, [role="slider"], [draggable="true"], :disabled, [aria-disabled="true"]';
const actionable = 'a[href], button, summary, [role="button"], [role="link"], [role="tab"]';

export function PublicPointer({ pathname }: { pathname: string }) {
  const pointerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const pointer = pointerRef.current;
    if (!pointer) return;

    const media = window.matchMedia(pointerQuery);
    let target: Element | null = null;
    let mode: 'idle' | 'action' | 'native' = 'native';
    let frame = 0;
    let x = 0;
    let y = 0;
    let nextX = 0;
    let nextY = 0;
    let lastFrame = 0;
    let pulse: Animation | undefined;
    const wave = pointer.querySelector<HTMLElement>('.vc-pointer-wave');

    const clearPosition = () => {
      cancelAnimationFrame(frame);
      pulse?.cancel();
      frame = 0;
      lastFrame = 0;
      delete pointer.dataset.visible;
      delete pointer.dataset.mode;
    };

    const hide = () => {
      target = null;
      mode = 'native';
      clearPosition();
    };

    const tick = (time: number) => {
      const elapsed = lastFrame ? time - lastFrame : 16;
      const smoothing = 1 - Math.exp(-elapsed / 38);
      lastFrame = time;
      x += (nextX - x) * smoothing;
      y += (nextY - y) * smoothing;
      const moving = Math.abs(nextX - x) + Math.abs(nextY - y) > 0.35;
      if (!moving) {
        x = nextX;
        y = nextY;
        lastFrame = 0;
      }
      pointer.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      frame = moving ? requestAnimationFrame(tick) : 0;
    };

    const move = (event: PointerEvent) => {
      if (!media.matches || event.pointerType !== 'mouse' || !(event.target instanceof Element)) {
        hide();
        return;
      }
      if (target !== event.target || event.type === 'pointerup') {
        target = event.target;
        const cursor = getComputedStyle(target).cursor;
        const canDecorate = target.closest('.public-site') && !target.closest(nativeControls)
          && ['auto', 'default', 'pointer'].includes(cursor);
        mode = !canDecorate ? 'native' : cursor === 'pointer' || target.closest(actionable) ? 'action' : 'idle';
      }
      if (mode === 'native' || event.buttons !== 0) {
        if (pointer.dataset.visible) clearPosition();
        return;
      }

      nextX = event.clientX;
      nextY = event.clientY;
      pointer.dataset.mode = mode;
      if (!pointer.dataset.visible) {
        x = nextX;
        y = nextY;
        pointer.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        pointer.dataset.visible = 'true';
      } else if (!frame) {
        frame = requestAnimationFrame(tick);
      }
    };

    const press = (event: PointerEvent) => {
      if (!media.matches || event.pointerType !== 'mouse' || event.button !== 0 || !pointer.dataset.visible) return;
      x = nextX = event.clientX;
      y = nextY = event.clientY;
      pointer.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      pulse?.cancel();
      pulse = wave?.animate(
        [{ opacity: 0.8, scale: 0.55 }, { opacity: 0, scale: 1.8 }],
        { duration: 430, easing: 'cubic-bezier(.16,1,.3,1)' },
      );
    };

    document.addEventListener('pointerover', move, { passive: true });
    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerup', move, { passive: true });
    document.addEventListener('pointerdown', press, { passive: true });
    document.addEventListener('pointercancel', hide);
    document.documentElement.addEventListener('pointerleave', hide);
    document.addEventListener('visibilitychange', hide);
    document.addEventListener('keydown', hide);
    window.addEventListener('blur', hide);
    media.addEventListener('change', hide);
    return () => {
      hide();
      document.removeEventListener('pointerover', move);
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', move);
      document.removeEventListener('pointerdown', press);
      document.removeEventListener('pointercancel', hide);
      document.documentElement.removeEventListener('pointerleave', hide);
      document.removeEventListener('visibilitychange', hide);
      document.removeEventListener('keydown', hide);
      window.removeEventListener('blur', hide);
      media.removeEventListener('change', hide);
    };
  }, [pathname]);

  return createPortal(
    <div ref={pointerRef} className="vc-public-pointer" aria-hidden="true">
      <span className="vc-pointer-ring" />
      <span className="vc-pointer-wave" />
    </div>,
    document.body,
  );
}

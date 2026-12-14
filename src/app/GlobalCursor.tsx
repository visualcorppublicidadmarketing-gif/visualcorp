import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import './global-cursor.css';

const desktopMouse = '(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';
const nativeTargets = [
  'input', 'textarea', 'select', '[contenteditable]:not([contenteditable="false"])',
  'iframe', 'object', 'embed', 'canvas', 'video[controls]', '[role="slider"]',
  '[draggable="true"]', ':disabled', '[aria-disabled="true"]', '[data-native-cursor]',
  'dialog:modal', ':popover-open',
].join(', ');

function classify(target: Element) {
  if (target === document.documentElement || target.closest(nativeTargets)) return null;
  const cursor = getComputedStyle(target).cursor;
  if (cursor !== 'auto' && cursor !== 'default' && cursor !== 'pointer') return null;
  if (target.closest('a[href], [role="link"]')) return 'link';
  if (target.closest('button, summary, label[for], [role="button"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"]')) return 'action';
  if (target.closest('video, [data-cursor-media="video"]')) return 'video';
  if (target.closest('img, picture, [role="img"], [data-cursor-media="image"]')) return 'image';
  return cursor === 'pointer' ? 'action' : 'idle';
}

export function GlobalCursor() {
  const { key } = useLocation();
  const cursorRef = useRef<HTMLDivElement>(null);
  const shapeRef = useRef<HTMLSpanElement>(null);
  const pulseRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const cursor = cursorRef.current;
    const shape = shapeRef.current;
    const pulse = pulseRef.current;
    if (!cursor || !shape || !pulse) return;

    const media = matchMedia(desktopMouse);
    const controller = new AbortController();
    const listeners = { capture: true, passive: true, signal: controller.signal };
    let target: Element | null = null;
    let position: { x: number; y: number; time: number } | null = null;
    let pressed: { x: number; y: number } | null = null;
    let dragging = false;
    let frame = 0;
    let lastFrame = 0;
    let lastWheel = -Infinity;
    let retest = false;
    let impulseX = 0;
    let impulseY = 0;
    let stretchX = 0;
    let stretchY = 0;
    let feedback: Animation | undefined;

    const releaseTarget = () => {
      target?.removeAttribute('data-vc-cursor-target');
      target = null;
      delete cursor.dataset.mode;
    };

    const settle = () => {
      lastFrame = 0;
      impulseX = impulseY = stretchX = stretchY = 0;
      shape.style.transform = '';
    };

    const hide = () => {
      releaseTarget();
      cancelAnimationFrame(frame);
      feedback?.cancel();
      frame = 0;
      position = pressed = null;
      dragging = retest = false;
      delete cursor.dataset.press;
      settle();
    };

    const updateTarget = (element: Element | null) => {
      if (element === target && element?.isConnected) return;
      releaseTarget();
      const mode = element && classify(element);
      if (!mode || !element) return;
      target = element;
      cursor.dataset.mode = mode;
      element.setAttribute('data-vc-cursor-target', '');
    };

    const tick = (time: number) => {
      frame = 0;
      if (!position) return;
      if (retest) {
        retest = false;
        updateTarget(document.elementFromPoint(position.x, position.y));
      }
      if (!target) {
        settle();
        return;
      }

      const elapsed = lastFrame ? Math.min(48, time - lastFrame) : 16;
      lastFrame = time;
      const response = 1 - Math.exp(-elapsed / 34);
      stretchX += (impulseX - stretchX) * response;
      stretchY += (impulseY - stretchY) * response;
      const decay = Math.exp(-elapsed / 76);
      impulseX *= decay;
      impulseY *= decay;
      const strength = Math.min(Math.hypot(stretchX, stretchY), 1);
      if (strength < 0.008 && Math.hypot(impulseX, impulseY) < 0.008) {
        settle();
        return;
      }

      // The dot stays on the hit point while the ring stretches and trails behind.
      const angle = Math.atan2(stretchY, stretchX);
      const trail = strength * 4;
      shape.style.transform = `translate3d(${-Math.cos(angle) * trail}px, ${-Math.sin(angle) * trail}px, 0) rotate(${angle}rad) scale(${1 + strength * 0.72}, ${1 - strength * 0.31})`;
      frame = requestAnimationFrame(tick);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const move = (event: PointerEvent) => {
      const element = event.target;
      if (!media.matches || event.pointerType !== 'mouse' || !(element instanceof Element)) {
        hide();
        return;
      }

      const { clientX: x, clientY: y, timeStamp: time } = event;
      if (pressed && event.buttons && Math.hypot(x - pressed.x, y - pressed.y) > 5) dragging = true;
      if (event.buttons && event.type !== 'pointerdown' && (!pressed || dragging || element.hasPointerCapture(event.pointerId))) {
        releaseTarget();
        return;
      }
      if (!event.buttons) {
        pressed = null;
        dragging = false;
        delete cursor.dataset.press;
      }

      const previous = position;
      position = { x, y, time };
      cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      updateTarget(element);
      if (!target || !previous) return;
      const dx = x - previous.x;
      const dy = y - previous.y;
      const distance = Math.hypot(dx, dy);
      if (!distance) return;
      const strength = Math.min(1, distance / Math.max(8, time - previous.time) / 1.15);
      impulseX = dx / distance * strength;
      impulseY = dy / distance * strength;
      schedule();
    };

    const press = (event: PointerEvent) => {
      if (event.button !== 0 && event.button !== 2) return;
      move(event);
      if (!target) return;
      pressed = { x: event.clientX, y: event.clientY };
      const secondary = event.button === 2;
      cursor.dataset.press = secondary ? 'secondary' : 'primary';
      pulse.toggleAttribute('data-secondary', secondary);
      feedback?.cancel();
      feedback = pulse.animate(
        secondary
          ? [{ opacity: 0.95, transform: 'scale(.8) rotate(0deg)' }, { opacity: 0, transform: 'scale(1.65) rotate(85deg)' }]
          : [{ opacity: 0.85, transform: 'scale(.55)' }, { opacity: 0, transform: 'scale(1.9)' }],
        { duration: secondary ? 440 : 360, easing: 'cubic-bezier(.16,1,.3,1)' },
      );
    };

    const wheel = (event: WheelEvent) => {
      if (!position || !target || dragging || event.ctrlKey) return;
      const distance = Math.hypot(event.deltaX, event.deltaY);
      if (!distance) return;
      const pixels = event.deltaMode === 1 ? distance * 16 : event.deltaMode === 2 ? distance * 160 : distance;
      const strength = Math.min(1, 0.24 + pixels / 210);
      impulseX = event.deltaX / distance * strength;
      impulseY = event.deltaY / distance * strength;
      lastWheel = performance.now();
      schedule();
    };

    const scroll = () => {
      if (!position || dragging) return;
      retest = true;
      if (performance.now() - lastWheel > 180) impulseY = 0.38;
      schedule();
    };

    document.addEventListener('pointermove', move, listeners);
    document.addEventListener('pointerup', move, listeners);
    document.addEventListener('pointerdown', press, listeners);
    document.addEventListener('pointercancel', hide, listeners);
    document.addEventListener('gotpointercapture', hide, listeners);
    document.addEventListener('dragstart', hide, listeners);
    document.addEventListener('wheel', wheel, listeners);
    document.addEventListener('scroll', scroll, listeners);
    window.addEventListener('resize', scroll, listeners);
    document.documentElement.addEventListener('pointerleave', hide, { ...listeners, capture: false });
    document.addEventListener('visibilitychange', hide, listeners);
    document.addEventListener('keydown', hide, listeners);
    window.addEventListener('blur', hide, listeners);
    media.addEventListener('change', hide, listeners);

    return () => {
      controller.abort();
      hide();
    };
  }, [key]);

  return createPortal(
    <div ref={cursorRef} className="vc-global-cursor" aria-hidden="true">
      <span ref={pulseRef} className="vc-global-cursor__pulse" />
      <span ref={shapeRef} className="vc-global-cursor__shape">
        <span className="vc-global-cursor__ring" />
      </span>
      <span className="vc-global-cursor__dot" />
    </div>,
    document.body,
  );
}

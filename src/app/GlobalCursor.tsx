import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { CursorOrbit } from './CursorOrbit';
import { cursorIntents, type CursorLabelMode, type CursorMode } from './cursorStates';
import './global-cursor.css';

const desktopMouse = '(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';
const modalSelector = typeof CSS !== 'undefined' && CSS.supports('selector(dialog:modal)') ? 'dialog:modal' : null;
const supportsPopover = typeof CSS !== 'undefined' && CSS.supports('selector(:popover-open)');
const nativeTargets = [
  'input', 'textarea', 'select', '[contenteditable]:not([contenteditable="false"])',
  'iframe', 'object', 'embed', 'canvas', 'video[controls]', '[role="slider"]',
  '[draggable="true"]', ':disabled', '[aria-disabled="true"]', '[data-native-cursor]',
  ...(supportsPopover ? [':popover-open'] : []),
  ...(!modalSelector ? ['dialog[open]'] : []),
].join(', ');

const actionSelector = 'button, summary, label[for], [role="button"], [role="tab"], [role="menuitem"], [role="checkbox"], [role="switch"]';
const actionWords: Array<[RegExp, CursorLabelMode]> = [
  [/^copiar\b/, 'copy'], [/^descargar\b/, 'download'], [/^editar\b/, 'edit'],
  [/^(ampliar|expandir)\b/, 'expand'], [/^guardar\b/, 'save'],
  [/^duplicar\b/, 'duplicate'], [/^(eliminar|borrar)\b/, 'delete'],
];

function classify(target: Element, fast = false): CursorMode | null {
  if (target === document.documentElement || (modalSelector && target.matches(modalSelector)) || target.closest(nativeTargets)) return null;
  const cursor = fast ? 'auto' : getComputedStyle(target).cursor;
  if (cursor === 'copy') return 'copy';
  if (cursor === 'zoom-in') return 'expand';
  if (cursor !== 'auto' && cursor !== 'default' && cursor !== 'pointer') return null;
  const intent = target.closest('[data-cursor-intent]')?.getAttribute('data-cursor-intent');
  if (intent && cursorIntents.has(intent)) return intent as CursorLabelMode;
  const media = target.closest('[data-cursor-media]');
  if (media?.getAttribute('data-cursor-media') === 'video') return 'video';
  if (media?.getAttribute('data-cursor-media') === 'image') return 'image';
  const link = target.closest('a[href], [role="link"]');
  if (link) {
    if (link.hasAttribute('download')) return 'download';
    if (link.getAttribute('target') === '_blank') return 'external';
    return 'link';
  }
  const action = target.closest(actionSelector);
  if (action) {
    const name = (action.getAttribute('aria-label') || action.getAttribute('title') || action.textContent || '')
      .trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const match = actionWords.find(([pattern]) => pattern.test(name));
    if (match) return match[1];
  }
  if (target.closest('video, [data-cursor-media="video"]')) return 'video';
  if (target.closest('img, picture, [role="img"], [data-cursor-media="image"]')) return 'image';
  if (action) return 'action';
  return cursor === 'pointer' ? 'action' : 'idle';
}

export function GlobalCursor({ orbit = true }: { orbit?: boolean }) {
  const { pathname } = useLocation();
  const posMode = /^\/operaciones\/pos(?:\/|$)/.test(pathname);
  return <BrandCursor orbit={!posMode && orbit} posMode={posMode} />;
}

function BrandCursor({ orbit, posMode }: { orbit: boolean; posMode: boolean }) {
  const { key } = useLocation();
  const [portalRoot, setPortalRoot] = useState<HTMLElement>(document.body);
  const cursorRef = useRef<HTMLDivElement>(null);
  const shapeRef = useRef<HTMLSpanElement>(null);
  const pulseRef = useRef<HTMLSpanElement>(null);
  const burstRef = useRef<SVGSVGElement>(null);

  // Native dialogs occupy the browser's top layer. Move the decorative
  // portal into the active dialog while it is open.
  useEffect(() => {
    if (!modalSelector || posMode) return;
    const syncDialog = (preferred?: HTMLDialogElement) => {
      const dialogs = [...document.querySelectorAll<HTMLDialogElement>(modalSelector)];
      setPortalRoot(preferred && dialogs.includes(preferred) ? preferred : dialogs.at(-1) || document.body);
    };
    const observer = new MutationObserver(records => {
      const opened = [...records].reverse().find(record => record.type === 'attributes' &&
        record.target instanceof HTMLDialogElement && record.target.matches(modalSelector));
      const changed = opened || records.some(record =>
        (record.type === 'attributes' && record.target instanceof HTMLDialogElement) ||
        [...record.addedNodes, ...record.removedNodes].some(node =>
          node instanceof Element && (node.matches('dialog') || !!node.querySelector('dialog'))));
      if (changed) syncDialog(opened?.target as HTMLDialogElement | undefined);
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
    syncDialog();
    return () => observer.disconnect();
  }, [posMode]);

  useEffect(() => {
    const cursor = cursorRef.current;
    const shape = shapeRef.current;
    const pulse = pulseRef.current;
    if (!cursor || !shape || !pulse) return;

    const media = matchMedia(desktopMouse);
    const controller = new AbortController();
    const listeners = { capture: true, passive: true, signal: controller.signal };
    let target: Element | null = null;
    let pendingMove: PointerEvent | null = null;
    let position: { x: number; y: number; time: number } | null = null;
    let pressed: { x: number; y: number } | null = null;
    let dragging = false;
    let frame = 0;
    let lastFrame = 0;
    let lastWheel = -Infinity;
    let scrollRetestTimer = 0;
    let retest = false;
    let impulseX = 0;
    let impulseY = 0;
    let stretchX = 0;
    let stretchY = 0;
    let feedback: Animation | undefined;
    let burst: Animation | undefined;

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
      window.clearTimeout(scrollRetestTimer);
      feedback?.cancel();
      burst?.cancel();
      frame = 0;
      pendingMove = null;
      position = pressed = null;
      dragging = retest = false;
      delete cursor.dataset.press;
      settle();
    };

    const updateTarget = (element: Element | null) => {
      if (element === target && element?.isConnected) return;
      target?.removeAttribute('data-vc-cursor-target');
      const inPOS = posMode;
      const mode = element && classify(element, inPOS);
      if (!mode || !element) {
        releaseTarget();
        return;
      }
      target = element;
      if (cursor.dataset.mode !== mode) cursor.dataset.mode = mode;
      if (!inPOS) element.setAttribute('data-vc-cursor-target', '');
    };

    const tick = (time: number) => {
      frame = 0;
      if (pendingMove) {
        const event = pendingMove;
        pendingMove = null;
        updatePosition(event);
      }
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
      const response = 1 - Math.exp(-elapsed / 45);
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

      const length = Math.hypot(stretchX, stretchY);
      if (length > 0) {
        // Stretch along the movement axis without rotating the ring artwork on direction reversals.
        const axisX = stretchX / length;
        const axisY = stretchY / length;
        const squash = 1 - strength * 0.19;
        const deformation = strength * 0.67;
        const shear = deformation * axisX * axisY;
        shape.style.transform = `translate3d(${-axisX * strength * 3}px, ${-axisY * strength * 3}px, 0) matrix(${squash + deformation * axisX ** 2}, ${shear}, ${shear}, ${squash + deformation * axisY ** 2}, 0, 0)`;
      }
      frame = requestAnimationFrame(tick);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const updatePosition = (event: PointerEvent) => {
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
    };

    const move = (event: PointerEvent) => {
      if (!media.matches || event.pointerType !== 'mouse') {
        hide();
        return;
      }
      if (posMode) {
        cursor.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
        position = { x: event.clientX, y: event.clientY, time: event.timeStamp };
        updateTarget(event.target instanceof Element ? event.target : null);
        return;
      }
      pendingMove = event;
      schedule();
    };

    const press = (event: PointerEvent) => {
      if (event.button !== 0 && event.button !== 2) return;
      pendingMove = null;
      updatePosition(event);
      if (!target) return;
      schedule();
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
      if (burstRef.current && cursor.dataset.mode !== 'idle') {
        burst?.cancel();
        burst = burstRef.current.animate(
          [{ opacity: .95, transform: 'translate(-50%, -50%) scale(.65) rotate(0deg)' },
            { opacity: 0, transform: `translate(-50%, -50%) scale(${secondary ? 1.65 : 1.35}) rotate(${secondary ? 65 : 25}deg)` }],
          { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' },
        );
      }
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
      if (posMode) {
        // Hit testing during smooth scrolling forces synchronous layout.
        // Retest once when scrolling settles in the dense POS workspace.
        window.clearTimeout(scrollRetestTimer);
        scrollRetestTimer = window.setTimeout(() => {
          retest = true;
          if (performance.now() - lastWheel > 180) impulseY = 0.38;
          schedule();
        }, 120);
        return;
      }
      retest = true;
      if (performance.now() - lastWheel > 180) impulseY = 0.38;
      schedule();
    };

    document.addEventListener('pointerover', move, listeners);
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
    if (!posMode) document.addEventListener('keydown', hide, listeners);
    window.addEventListener('blur', hide, listeners);
    media.addEventListener('change', hide, listeners);

    return () => {
      controller.abort();
      hide();
    };
  }, [key, portalRoot, posMode]);

  return createPortal(
    <div ref={cursorRef} className="vc-global-cursor" data-orbit={orbit ? 'on' : 'off'} aria-hidden="true">
      <span ref={pulseRef} className="vc-global-cursor__pulse" />
      <span ref={shapeRef} className="vc-global-cursor__shape">
        <span className="vc-global-cursor__ring vc-cursor-brand-ring" />
      </span>
      <CursorOrbit />
      <svg ref={burstRef} className="vc-global-cursor__burst" viewBox="0 0 64 64">
        {Array.from({ length: 12 }, (_, i) =>
          <path key={i} d="M32 3v5" transform={`rotate(${i * 30} 32 32)`} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />)}
      </svg>
      <span className="vc-global-cursor__dot" />
    </div>,
    portalRoot,
  );
}

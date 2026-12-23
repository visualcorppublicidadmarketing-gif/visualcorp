import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { GLOBAL_COMMAND_PALETTE_OPEN_EVENT } from './commandPaletteEvents';

const Palette = lazy(() => import('./GlobalCommandPalette'));

export function CommandPaletteLoader() {
  const { pathname } = useLocation();
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const suite = /^\/(panel|admin|operaciones)(\/|$)/.test(pathname);

  useEffect(() => {
    if (loaded) return;
    const openPalette = () => { setLoaded(true); setOpen(true); };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || (event.shiftKey && !suite)) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"], [role="textbox"]')) return;
      event.preventDefault();
      openPalette();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(GLOBAL_COMMAND_PALETTE_OPEN_EVENT, openPalette);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(GLOBAL_COMMAND_PALETTE_OPEN_EVENT, openPalette);
    };
  }, [loaded, suite]);

  return loaded ? <Suspense fallback={null}><Palette isOpen={open} onOpen={() => setOpen(true)} onClose={() => setOpen(false)}/></Suspense> : null;
}

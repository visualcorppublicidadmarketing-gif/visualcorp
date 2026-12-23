import { Search } from 'lucide-react';
import type { AppNavLink } from '../app/navigation';
import { requestGlobalCommandPaletteOpen } from './ui/commandPaletteEvents';

type Props = { items: AppNavLink[] };

/** Topbar entry point for the shared route and workspace command palette. */
export function AdminCommandPalette({ items }: Props) {
  return (
    <button
      type="button"
      className="admin-command-trigger"
      aria-haspopup="dialog"
      aria-keyshortcuts="Control+K Meta+K"
      onClick={requestGlobalCommandPaletteOpen}
    >
      <Search size={15}/><span>Buscar en la Suite</span><kbd>Ctrl / ⌘ K</kbd>
    </button>
  );
}

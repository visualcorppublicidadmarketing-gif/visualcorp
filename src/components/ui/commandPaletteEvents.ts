export const GLOBAL_COMMAND_PALETTE_OPEN_EVENT = 'vc-open-global-command-palette';

export function requestGlobalCommandPaletteOpen() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(GLOBAL_COMMAND_PALETTE_OPEN_EVENT));
}

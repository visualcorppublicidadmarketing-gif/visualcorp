import type { KeyboardEvent } from 'react';
import type { DesignStatus } from '../../lib/productionHub';

export function useDesignStatusShortcuts(onStatus: (status: DesignStatus) => void) {
  return (event: KeyboardEvent<HTMLElement>) => {
    if (event.defaultPrevented || event.repeat || event.nativeEvent.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !/^[0-4]$/.test(event.key)) return;
    const target = event.target;
    if (!(target instanceof HTMLElement) || !event.currentTarget.contains(target) ||
      target.closest('input, textarea, select, [contenteditable], [role="textbox"], [role="combobox"], [role="spinbutton"]')) return;
    event.preventDefault();
    onStatus(Number(event.key) as DesignStatus);
  };
}

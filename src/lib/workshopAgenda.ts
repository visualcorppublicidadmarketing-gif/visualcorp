export function weekDays(date: string) {
  const start = new Date(date + 'T12:00:00Z');
  if (!Number.isFinite(start.getTime())) return [];
  start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  return Array.from({ length: 7 }, (_, day) => new Date(start.getTime() + day * 86400000).toISOString().slice(0, 10));
}

export function serviceType(installation: boolean, mode?: unknown) {
  if (installation) return 'installation';
  return mode === 'pickup' || mode === 'delivery' ? mode : 'unknown';
}

export function boardColumn(states: string[]) {
  if (states.includes('blocked')) return 'Bloqueado';
  if (states.includes('in_progress')) return 'En proceso';
  if (states.some(state => state === 'waiting' || state === 'ready')) return 'Pendiente';
  return 'Por revisar';
}

export function validateVisit(mode: string, start: string, end: string, finish: string) {
  if (mode === 'window' || mode === 'flexible') {
    if (!start || !end || end <= start) return 'Indica un intervalo de llegada válido.';
  }
  if (finish && (!start || finish <= start)) return 'El límite de montaje debe ser posterior a la llegada.';
  return '';
}

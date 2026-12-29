export type KanbanAction = 'start' | 'complete' | 'block' | 'unblock' | 'return';
export type KanbanTransition = { target: string; action: KanbanAction };

export function getKanbanTransitions(status: string, design = false): KanbanTransition[] {
  if (status === 'ready') return design
    ? [{ target: 'in_progress', action: 'start' }]
    : [{ target: 'in_progress', action: 'start' }, { target: 'blocked', action: 'block' }];
  if (status === 'in_progress') return design
    ? [{ target: 'completed', action: 'complete' }, { target: 'ready', action: 'return' }]
    : [{ target: 'completed', action: 'complete' }, { target: 'blocked', action: 'block' }, { target: 'ready', action: 'return' }];
  if (status === 'blocked' && !design) return [{ target: 'ready', action: 'unblock' }];
  return [];
}
